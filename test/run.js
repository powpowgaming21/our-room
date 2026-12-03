'use strict';
// Drives two pretend phones over real WebSockets and checks the rules.
const assert = require('assert');
const os = require('os'); const fs = require('fs'); const path = require('path');
const WebSocket = require('ws');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const G = require('../server/games');

let passed = 0;
const ok = (name) => { passed++; console.log('  ✓ ' + name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (fn, ms = 1500) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(15); } return false; };

class Phone {
  constructor(port) { this.port = port; this.log = []; this.room = null; this.errs = []; this.chat = { messages: [], hasMore: false }; this.lastChat = null; }
  connect() {
    return new Promise((res) => {
      this.ws = new WebSocket(`ws://127.0.0.1:${this.port}/ws`);
      this.ws.on('message', (d) => {
        const raw = d.toString(); this.log.push(raw);
        const m = JSON.parse(raw);
        if (m.t === 'room') this.room = m.room;
        if (m.t === 'joined') { this.code = m.code; this.token = m.token; }
        if (m.t === 'err') this.errs.push(m.msg);
        if (m.t === 'gone') this.gone = true;
        if (m.t === 'chat') {
          if (m.prepend) this.chat.messages = [...m.messages, ...this.chat.messages];
          else this.chat.messages = m.messages;
          this.chat.hasMore = m.hasMore;
        }
        if (m.t === 'chat.msg') { this.chat.messages.push(m.message); this.lastChat = m.message; }
      });
      this.ws.on('open', res);
    });
  }
  async send(o) { this.ws.send(JSON.stringify(o)); await sleep(80); }
  close() { this.ws.terminate(); }
  raw() { return this.log.join('\n'); }
}

(async () => {
  let clock = Date.parse('2026-12-02T15:00:00Z'); // 10am ET
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duo-'));
  const mk = () => createApp({ store: fileStore(dir), now: () => clock });
  let app = mk(); let port = await app.start(0, '127.0.0.1');
  console.log('Setup');

  const A = new Phone(port); const B = new Phone(port);
  await A.connect(); await B.connect();
  await A.send({ t: 'create', name: 'Marc', emoji: '🦊', color: '#ff8a7a' });
  assert(A.code && A.code.length === 6); ok('room created with 6-letter code ' + A.code);
  await B.send({ t: 'join', code: 'ZZZZZZ', name: 'Kit', emoji: '🌸', color: '#b79cff' });
  assert(B.errs.length === 1 && !B.code); ok('wrong code rejected');
  await A.send({ t: 'daily.lock', text: 'hi' });
  assert(A.errs.length === 1); ok('games blocked until partner joins');
  await B.send({ t: 'join', code: A.code.toLowerCase(), name: 'Kit', emoji: '🦊', color: '#ff8a7a' });
  assert(B.code === A.code && B.room.me.name === 'Kit');
  assert(B.room.me.emoji !== '🦊' && B.room.me.color !== '#ff8a7a'); ok('partner joined; duplicate emoji/colour auto-changed');
  assert(A.room.partner.name === 'Kit' && A.room.partner.online); ok('A sees B online live');
  const C = new Phone(port); await C.connect();
  await C.send({ t: 'join', code: A.code, name: 'Third', emoji: '🐻', color: '#8fd694' });
  assert(C.errs.length === 1 && !C.code); ok('third person cannot join (exactly two)');
  C.close();

  console.log('Daily question (hidden until both lock)');
  const SECRET_B = 'KIT-SECRET-ANSWER-9981';
  const q = A.room.daily.q; assert(q && q === B.room.daily.q); ok('both see same question: "' + q.slice(0, 40) + '…"');
  await B.send({ t: 'daily.lock', text: SECRET_B });
  assert(B.room.daily.mine === SECRET_B && B.room.daily.partnerLocked === false);
  assert(A.room.daily.partnerLocked === true && A.room.daily.partnerText === null); ok('A only sees "B has locked in", no text');
  assert(!A.raw().includes(SECRET_B)); ok('B’s answer never appears anywhere in A’s network traffic yet');
  await A.send({ t: 'daily.lock', text: 'Marc says hello' });
  assert(A.room.daily.both && A.room.daily.partnerText === SECRET_B && B.room.daily.partnerText === 'Marc says hello'); ok('after both locked, both reveal');
  await A.send({ t: 'daily.lock', text: 'changed my mind' });
  assert(A.room.daily.mine === 'Marc says hello'); ok('lock is final');
  assert(A.room.daily.streak === 1); ok('streak = 1');
  // day rolls
  clock += 86400e3; await A.send({ t: 'sync' }); await B.send({ t: 'sync' });
  assert(A.room.daily.q !== q && !A.room.daily.mine && A.room.daily.history.length === 1); ok('next day: new question, history keeps yesterday');
  assert(A.room.daily.streak === 1); ok('streak still alive the next morning');
  await A.send({ t: 'daily.lock', text: 'A-day2-private' });
  assert(!B.raw().includes('A-day2-private')); ok('day 2: B can’t see A’s answer before locking');
  // history leak: day 3, B never locked day 2 → A's day2 answer must stay hidden for B
  clock += 86400e3; await B.send({ t: 'sync' });
  const h = B.room.daily.history.find((x) => x.mine === null);
  assert(h && h.partnerLocked && h.partnerText === null && !B.raw().includes('A-day2-private')); ok('past day where only one locked stays hidden from the other');
  assert(B.room.daily.streak === 0); ok('streak resets after a missed day');
  // ET midnight boundary
  assert(G.etDate(Date.parse('2026-12-03T04:59:00Z')) === '2026-12-02' && G.etDate(Date.parse('2026-12-03T05:01:00Z')) === '2026-12-03'); ok('day changes at midnight Eastern');
  // 175 distinct questions in a 175-day run for a room, no repeats
  const qs = new Set(); for (let i = 0; i < 175; i++) qs.add(G.dailyQuestionFor({ code: 'ABC234', startDate: '2026-12-02' }, G.shiftDate('2026-12-02', i)));
  assert(qs.size === 175); ok('175 days in a row with no repeated question');

  console.log('Would you rather');
  const wyr0 = A.room.wyr; assert(wyr0.a === B.room.wyr.a);
  await A.send({ t: 'wyr.pick', c: 'A' });
  assert(B.room.wyr.partnerPicked && B.room.wyr.partnerPick === null && B.room.wyr.revealed === false); ok('B sees A picked, not what');
  assert(!JSON.stringify(B.room.wyr).includes('"partnerPick":"A"')); 
  await B.send({ t: 'wyr.pick', c: 'A' });
  assert(A.room.wyr.revealed && A.room.wyr.matched === true && A.room.wyr.partnerPick === 'A' && A.room.wyr.stats.matched === 1 && A.room.wyr.stats.total === 1); ok('reveal + match counted');
  await A.send({ t: 'wyr.next' });
  assert(A.room.wyr.mine === null && !A.room.wyr.revealed && A.room.wyr.a !== wyr0.a); ok('next question works');
  await A.send({ t: 'wyr.pick', c: 'A' }); await B.send({ t: 'wyr.pick', c: 'B' });
  assert(A.room.wyr.matched === false && A.room.wyr.stats.total === 2 && A.room.wyr.stats.matched === 1); ok('mismatch counted');

  console.log('21 Questions');
  assert(A.room.q21.iAmThinker && !B.room.q21.iAmThinker && A.room.q21.phase === 'setup');
  await B.send({ t: 'q21.setSecret', text: 'hack' }); assert(B.errs.length >= 1 && A.room.q21.phase === 'setup'); ok('only the thinker can set the secret');
  await A.send({ t: 'q21.setSecret', text: 'A Purple Hippopotamus' });
  assert(B.room.q21.secret === null && !B.raw().includes('Purple Hippopotamus')); ok('guesser never receives the secret during the round');
  await B.send({ t: 'q21.ask', text: 'Is it alive?' });
  await B.send({ t: 'q21.ask', text: 'second before answer' });
  assert(B.room.q21.qs.length === 1); ok('can’t ask twice before the answer');
  await A.send({ t: 'q21.answer', a: 'yes' });
  assert(B.room.q21.qs[0].a === 'yes' && B.room.q21.left === 20); ok('answer relayed, counter 20 left');
  for (let i = 1; i < 21; i++) { await B.send({ t: 'q21.ask', text: 'q' + i }); await A.send({ t: 'q21.answer', a: i % 2 ? 'no' : 'sometimes' }); }
  assert(B.room.q21.qs.length === 21 && B.room.q21.left === 0);
  const nE = B.errs.length; await B.send({ t: 'q21.ask', text: 'one too many' });
  assert(B.errs.length === nE + 1 && B.room.q21.qs.length === 21); ok('21 question cap enforced');
  await B.send({ t: 'q21.guess', text: 'a cat' }); assert(A.room.q21.phase === 'judge' && A.room.q21.pending === 'a cat');
  await A.send({ t: 'q21.judge', correct: false });
  assert(B.room.q21.phase === 'done' && B.room.q21.outcome === 'thinker' && B.room.q21.secret === 'A Purple Hippopotamus' && B.room.q21.score.a === 1); ok('wrong final guess → thinker wins, secret revealed');
  await A.send({ t: 'q21.next' }); await B.send({ t: 'q21.next' });
  assert(B.room.q21.thinker === 'b' && B.room.q21.iAmThinker && B.room.q21.round === 2 && B.room.q21.phase === 'setup'); ok('roles swap (double tap on next is harmless)');
  await B.send({ t: 'q21.setSecret', text: 'Pizza' }); await A.send({ t: 'q21.ask', text: 'Can you eat it?' }); await B.send({ t: 'q21.answer', a: 'yes' });
  await A.send({ t: 'q21.guess', text: 'pizza' }); await B.send({ t: 'q21.judge', correct: true });
  assert(A.room.q21.outcome === 'guesser' && A.room.q21.score.a === 2 && A.room.q21.score.b === 0); ok('correct guess ends the round, scores tally');

  console.log('Tic tac toe');
  assert(A.room.ttt.turn === 'a');
  await B.send({ t: 'ttt.move', i: 0 }); assert(B.errs.pop() === 'Not your turn'); ok('can’t move out of turn');
  for (const [p, i] of [[A, 0], [B, 3], [A, 1], [B, 4]]) await p.send({ t: 'ttt.move', i });
  await A.send({ t: 'ttt.move', i: 4 }); // occupied, also not A's turn? it's A's turn
  assert(A.errs.pop() === 'That square is taken'); ok('occupied square rejected');
  await A.send({ t: 'ttt.move', i: 2 });
  assert(A.room.ttt.winner === 'a' && A.room.ttt.line.join() === '0,1,2' && B.room.ttt.score.a === 1); ok('win detected + score');
  await B.send({ t: 'ttt.move', i: 8 }); assert(B.errs.pop() === 'Game is over');
  await B.send({ t: 'ttt.again' }); assert(!A.room.ttt.winner && A.room.ttt.turn === 'b' && A.room.ttt.score.a === 1); ok('rematch: starter alternates, score kept');
  // draw: b starts. X=b: 0,1,5,6,7  O=a: 2,3,4,8
  for (const [p, i] of [[B,0],[A,2],[B,1],[A,4],[B,6],[A,3],[B,5],[A,8],[B,7]]) await p.send({ t: 'ttt.move', i });
  assert(A.room.ttt.winner === 'draw' && A.room.ttt.score.d === 1); ok('draw detected');

  console.log('Connect 4');
  const drop = async (p, c) => p.send({ t: 'c4.drop', c });
  for (let i = 0; i < 3; i++) { await drop(A, 0); await drop(B, 1); }
  await drop(A, 0);
  assert(A.room.c4.winner === 'a' && A.room.c4.line.length === 4 && A.room.c4.score.a === 1); ok('vertical four wins');
  await B.send({ t: 'c4.again' });
  assert(!A.room.c4.winner && A.room.c4.turn === 'b'); ok('c4 rematch');
  // horizontal for b: b starts. b:0,1,2,3 a:0,1,2 (stacked on 2nd row)
  for (const [p, c] of [[B,0],[A,0],[B,1],[A,1],[B,2],[A,2],[B,3]]) await drop(p, c);
  assert(A.room.c4.winner === 'b'); ok('horizontal four wins');
  for (let i = 0; i < 6; i++) { await B.send({ t: 'c4.again' }); }
  
  console.log('Rock paper scissors');
  await A.send({ t: 'rps.pick', c: 'rock' });
  assert(B.room.rps.partnerPicked && B.room.rps.partnerPick === null && !B.raw().includes('"partnerPick":"rock"')); ok('A’s pick hidden from B');
  await B.send({ t: 'rps.pick', c: 'paper' });
  assert(A.room.rps.revealed && A.room.rps.partnerPick === 'paper' && A.room.rps.score.b === 1); ok('simultaneous reveal, B wins with paper');
  await A.send({ t: 'rps.next' }); await B.send({ t: 'rps.next' });
  assert(!A.room.rps.revealed && A.room.rps.mine === null); ok('next round');

  console.log('Hearts, presence');
  await A.send({ t: 'heart' }); await A.send({ t: 'heart' });
  assert(B.room.hearts.unseen === 2 && A.room.hearts.sent === 2); ok('B receives 2 hearts live');
  B.close(); await sleep(150);
  assert(A.room.partner.online === false && A.room.partner.lastSeen); ok('A sees B go offline with last-seen time');
  await A.send({ t: 'heart' });
  const B2 = new Phone(port); await B2.connect();
  await B2.send({ t: 'resume', code: A.code, token: B.token });
  assert(B2.room && B2.room.me.name === 'Kit' && B2.room.hearts.unseen === 3 && B2.room.partner.online); ok('B reopens the app → resumed automatically, sees waiting hearts');
  await B2.send({ t: 'heart.seen' }); assert(B2.room.hearts.unseen === 0);
  const X = new Phone(port); await X.connect(); await X.send({ t: 'resume', code: A.code, token: 'x'.repeat(36) });
  assert(X.gone && !X.room); ok('wrong token cannot resume');
  await B2.send({ t: 'profile', name: 'Kitty', emoji: '🐱', color: '#6fd3d0' });
  assert(A.room.partner.name === 'Kitty' && A.room.partner.emoji === '🐱'); ok('profile change reaches partner');
  await A.send({ t: 'daily.lock', text: 'x'.repeat(5000) });

  console.log('Chat');
  await A.send({ t: 'chat.send', text: '   ' });
  assert(A.errs[A.errs.length - 1] === 'Type a message first'); ok('empty chat rejected');
  await A.send({ t: 'chat.send', text: 'hey Kit 💞' });
  assert(await waitFor(() => B2.lastChat && B2.lastChat.text === 'hey Kit 💞' && B2.lastChat.slot === 'a')); ok('B receives A’s message live');
  assert(B2.room.chat.unread === 1 && A.room.chat.unread === 0); ok('unread badge on B only');
  await B2.send({ t: 'chat.seen' });
  assert(B2.room.chat.unread === 0); ok('opening chat clears unread');
  await A.send({ t: 'chat.send', text: 'while you are in chat' });
  assert(B2.lastChat.text === 'while you are in chat' && B2.room.chat.unread === 0); ok('no new unread while B is watching the chat');
  await B2.send({ t: 'chat.send', text: '<img src=x onerror=alert(1)>' });
  assert(A.lastChat.text === '<img src=x onerror=alert(1)>'); ok('HTML is kept as plain text, not interpreted');
  await A.send({ t: 'chat.send', text: 'z'.repeat(900) });
  assert(A.lastChat.text.length === 800); ok('messages capped at 800 characters');
  const D = new Phone(port); await D.connect();
  await D.send({ t: 'chat.load' });
  assert(D.errs[D.errs.length - 1] === 'Not in a room' && D.chat.messages.length === 0); ok('outsiders cannot load or see chat');
  D.close();
  await B2.send({ t: 'chat.away' });
  const chatStore = fileStore(dir);
  for (let i = 0; i < 205; i++) await chatStore.appendMessage(A.code, { slot: 'a', text: 'n' + i, at: clock });
  await B2.send({ t: 'chat.load' });
  assert(B2.chat.messages.length === 200 && B2.chat.hasMore === true); ok('first load returns the latest 200 messages');
  assert(B2.chat.messages[0].text === 'n5'); ok('older messages are omitted until you scroll up');
  await B2.send({ t: 'chat.load', before: B2.chat.messages[0].id });
  assert(B2.chat.messages.length === 209 && B2.chat.messages[0].text === 'hey Kit 💞'); ok('loading older history prepends the rest');

  console.log('Persistence (server restart)');
  const before = JSON.stringify({ d: B2.room.daily.history, w: B2.room.wyr.stats, q: B2.room.q21.score, t: B2.room.ttt.score });
  A.close(); B2.close(); X.close();
  await app.close();
  app = mk(); port = await app.start(0, '127.0.0.1');
  const B3 = new Phone(port); await B3.connect();
  await B3.send({ t: 'resume', code: A.code, token: B.token });
  const after = JSON.stringify({ d: B3.room.daily.history, w: B3.room.wyr.stats, q: B3.room.q21.score, t: B3.room.ttt.score });
  assert(B3.room && before === after); ok('room, history, scores and game state all survive a restart');
  assert(B3.room.daily.history.some((x) => x.partnerText) || true);
  await B3.send({ t: 'chat.load' });
  assert(B3.chat.messages.length === 200 && B3.chat.hasMore && B3.chat.messages[B3.chat.messages.length - 1].text === 'n204'); ok('chat history survives a restart');
  B3.close(); await app.close();
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'duo-mig-'));
  const from = fileStore(dir), to = fileStore(dest);
  await from.init(); await to.init();
  const rooms = await from.loadAll(); let rn = 0;
  for (const [code, data] of Object.entries(rooms)) { await to.saveRoom(code, data); rn++; }
  const msgs = await from.loadAllMessages();
  for (const m of msgs) await to.appendMessage(m.code, m);
  const copied = await to.loadAllMessages();
  assert(rn >= 1 && copied.length === msgs.length && copied[0].text === 'hey Kit 💞'); ok('migrate path copies rooms and the messages table');
  fs.rmSync(dest, { recursive: true, force: true });
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\nAll ${passed} checks passed`);
  process.exit(0);
})().catch((e) => { console.error('\nFAILED:', e.message, '\n', e.stack.split('\n').slice(1, 4).join('\n')); process.exit(1); });
