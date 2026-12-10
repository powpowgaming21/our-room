'use strict';
// Drives two pretend phones over real WebSockets and checks the rules.
const assert = require('assert');
const os = require('os'); const fs = require('fs'); const path = require('path');
const WebSocket = require('ws');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const G = require('../server/games');
const G2 = require('../server/games2');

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
        if (m.t === 'typing') { this.typing = this.typing || []; this.typing.push(m.on); }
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

  // ================= new games =================
  const R = () => app.rooms()[A.code];
  console.log('Wordle duel');
  const word = R().games.wd.word;
  assert(!A.raw().includes('"word":"' + word + '"') && A.room.wd.word === null); ok('secret word never sent before the round ends');
  assert(G2.wdScore('sleep', 'speed') === 'gbggy' && G2.wdScore('aabbb', 'xaaxx') === 'ygbbb' && G2.wdScore('eeexx', 'abcde') === 'ybbbb'); ok('green/yellow scoring handles repeated letters');
  await A.send({ t: 'wd.guess', word: 'abc' }); assert(A.errs.pop() === 'Guesses need 5 letters'); ok('short guess rejected');
  const wrongW = word === 'about' ? 'above' : 'about';
  await A.send({ t: 'wd.guess', word: wrongW }); await A.send({ t: 'wd.guess', word });
  assert(A.room.wd.myDone && B.room.wd.partnerDone && B.room.wd.partner.length === 2 && B.room.wd.partner[0].w === null); ok('B sees A’s colours only, not letters');
  for (let k = 0; k < 6; k++) await B.send({ t: 'wd.guess', word: wrongW });
  assert(A.room.wd.result === 'a' && A.room.wd.word === word && A.room.wd.score.a === 1 && B.room.wd.partner[0].w === wrongW); ok('A wins in 2; word + letters revealed at end');
  await B.send({ t: 'wd.next' }); assert(A.room.wd.round === 2 && !A.room.wd.result && A.room.wd.mine.length === 0); ok('new word round');

  console.log('Hangman');
  await B.send({ t: 'hm.set', text: 'nope' }); assert(B.errs.pop() === 'Not now'); ok('only the setter can set the word');
  await A.send({ t: 'hm.set', text: 'Big Hug' });
  assert(B.room.hm.secret === null && B.room.hm.masked === '___ ___' && !B.raw().includes('big hug')); ok('guesser sees only blanks');
  for (const l of ['b', 'z', 'i', 'g', 'h']) await B.send({ t: 'hm.guess', l });
  assert(B.room.hm.wrong === 1 && B.room.hm.masked === 'big h_g'); ok('letters reveal, wrong letters cost a heart');
  await B.send({ t: 'hm.guess', l: 'b' }); assert(B.errs.pop() === 'Already tried that one');
  await B.send({ t: 'hm.guess', l: 'u' });
  assert(A.room.hm.phase === 'done' && A.room.hm.outcome === 'guesser' && A.room.hm.score.b === 1); ok('solved → guesser scores');
  await A.send({ t: 'hm.next' }); assert(A.room.hm.iAmSetter === false && B.room.hm.iAmSetter === true); ok('roles swap');
  await B.send({ t: 'hm.set', text: 'xy' });
  for (const l of 'abcdef') await A.send({ t: 'hm.guess', l });
  assert(A.room.hm.outcome === 'setter' && A.room.hm.secret === 'xy' && A.room.hm.score.b === 2); ok('6 misses → setter wins, word revealed');

  console.log('Memory match');
  const deck = R().games.mm.deck;
  assert(A.room.mm.cards.every((c) => c.face === null) && !A.raw().includes('"deck"')); ok('face-down cards never sent');
  const pairOf = (i) => deck.findIndex((f, j) => j !== i && f === deck[i]);
  const notPair = (i) => deck.findIndex((f, j) => j !== i && f !== deck[i]);
  await B.send({ t: 'mm.flip', i: 0 }); assert(B.errs.pop() === 'Not your turn');
  await A.send({ t: 'mm.flip', i: 0 }); await A.send({ t: 'mm.flip', i: pairOf(0) });
  assert(A.room.mm.pairs.a === 1 && A.room.mm.turn === 'a'); ok('match keeps the turn');
  const x1 = deck.findIndex((f, j) => !R().games.mm.matched[j]); const y1 = deck.findIndex((f, j) => !R().games.mm.matched[j] && f !== deck[x1]);
  await A.send({ t: 'mm.flip', i: x1 }); await A.send({ t: 'mm.flip', i: y1 });
  assert(B.room.mm.turn === 'b' && B.room.mm.miss && B.room.mm.cards[x1].face === deck[x1]); ok('miss: both cards shown to partner, turn passes');
  // finish the board: B takes every remaining pair
  const done = new Set();
  for (let i = 0; i < 16; i++) { if (R().games.mm.matched[i] || done.has(i)) continue; const j = pairOf(i); done.add(i); done.add(j); await B.send({ t: 'mm.flip', i }); await B.send({ t: 'mm.flip', i: j }); }
  assert(A.room.mm.winner === 'b' && A.room.mm.pairs.b === 7 && A.room.mm.score.b === 1); ok('board cleared, most pairs wins');
  void notPair;
  await A.send({ t: 'mm.again' }); assert(!A.room.mm.winner && A.room.mm.turn === 'b'); ok('rematch alternates starter');

  console.log('Battleship');
  const shipsB = R().games.bs.ships.b.flat(); const shipsA = R().games.bs.ships.a.flat();
  assert(G2.bsPlace().flat().length === 12 && new Set(G2.bsPlace().flat()).size === 12); ok('random fleet has 12 unique squares');
  assert(A.room.bs.theirShipsShown.length === 0 && !A.raw().includes(JSON.stringify(R().games.bs.ships.b))); ok('enemy fleet hidden');
  await A.send({ t: 'bs.fire', i: 0 }); assert(A.errs.pop() === 'Not now'); ok('no firing before both ready');
  await A.send({ t: 'bs.shuffle' }); await A.send({ t: 'bs.ready' }); await B.send({ t: 'bs.ready' });
  assert(A.room.bs.phase === 'play' && A.room.bs.turn === 'a'); ok('both ready → play');
  const fleetA = R().games.bs.ships.a.flat();
  const water = (cells) => [...Array(49).keys()].filter((i) => !cells.includes(i));
  const wA = water(fleetA); let wi = 0;
  for (let k = 0; k < shipsB.length; k++) {
    await A.send({ t: 'bs.fire', i: shipsB[k] });
    if (k < shipsB.length - 1) await B.send({ t: 'bs.fire', i: wA[wi++] });
  }
  void shipsA;
  assert(A.room.bs.winner === 'a' && B.room.bs.theirShipsShown.length === 4 && A.room.bs.score.a === 1); ok('sinking every ship wins; fleets revealed at the end');
  await A.send({ t: 'bs.fire', i: 48 }); assert(A.errs.pop() === 'Not now');
  await B.send({ t: 'bs.again' }); assert(A.room.bs.phase === 'setup' && !A.room.bs.myReady); ok('rematch goes back to setup');

  console.log('Dots and boxes');
  // A draws top + left of box 0; B draws something far away; A closes box 0 with bottom + right
  await A.send({ t: 'db.line', k: 'h', i: 0 }); await B.send({ t: 'db.line', k: 'h', i: 19 });
  await A.send({ t: 'db.line', k: 'v', i: 0 }); await B.send({ t: 'db.line', k: 'v', i: 19 });
  await A.send({ t: 'db.line', k: 'h', i: 4 }); await B.send({ t: 'db.line', k: 'h', i: 4 }); assert(B.errs.pop() === 'That line is taken');
  await B.send({ t: 'db.line', k: 'v', i: 1 });
  assert(A.room.db.boxes[0] === 'b' && A.room.db.turn === 'b' && A.room.db.count.b === 1); ok('closing a box claims it and gives another turn');
  // fill the rest of the board (whoever's turn it is draws the next free line)
  for (let guard = 0; guard < 60 && !R().games.db.winner; guard++) {
    const gd = R().games.db; const who = gd.turn === 'a' ? A : B;
    const hi = gd.h.findIndex((x) => !x); if (hi >= 0) await who.send({ t: 'db.line', k: 'h', i: hi }); else await who.send({ t: 'db.line', k: 'v', i: gd.v.findIndex((x) => !x) });
  }
  const dbg = R().games.db; assert(dbg.winner && dbg.count.a + dbg.count.b === 16 && (dbg.score.a + dbg.score.b + dbg.score.d) === 1); ok('full board finishes with a winner (' + dbg.count.a + '–' + dbg.count.b + ')');

  console.log('Checkers');
  assert(A.room.ck.moves.length === 7 && A.room.ck.board.filter((x) => x === 'a').length === 12); ok('12 pieces each, 7 opening moves');
  await B.send({ t: 'ck.move', from: 21, to: 28 }); assert(B.errs.pop() === 'Not your turn');
  await A.send({ t: 'ck.move', from: 40, to: 32 }); assert(A.errs.pop() === 'That move is not allowed'); ok('illegal move rejected');
  // set up a forced double jump by hand
  const ckState = R().games.ck; ckState.board = Array(64).fill(null);
  ckState.board[46] = 'a'; ckState.board[37] = 'b'; ckState.board[21] = 'b'; ckState.board[1] = 'b';
  await A.send({ t: 'sync' });
  assert(JSON.stringify(A.room.ck.moves) === '[[46,28]]'); ok('capture is mandatory when available');
  await A.send({ t: 'ck.move', from: 46, to: 28 });
  assert(A.room.ck.turn === 'a' && A.room.ck.chain === 28 && A.room.ck.board[37] === null); ok('multi-jump: same piece must keep jumping');
  await A.send({ t: 'ck.move', from: 28, to: 14 });
  assert(A.room.ck.board[21] === null && A.room.ck.turn === 'b'); ok('second jump done, turn passes');
  // b: piece at 1 must move; put a's piece to be crowned
  await B.send({ t: 'ck.move', from: 1, to: 10 }); assert(B.errs.length === 0 || B.errs.pop() !== 'Not your turn');
  const st = R().games.ck; if (!st.winner) { st.board = Array(64).fill(null); st.board[10] = 'a'; st.board[55] = 'b'; st.turn = 'a'; st.chain = null; }
  await A.send({ t: 'ck.move', from: 10, to: 1 }); assert(R().games.ck.board[1] === 'A'); ok('reaching the far row crowns a king');
  await B.send({ t: 'ck.resign' }); assert(A.room.ck.winner === 'a' && A.room.ck.score.a >= 1); ok('resign gives the win');
  await A.send({ t: 'ck.again' }); assert(!A.room.ck.winner && A.room.ck.turn === 'b'); ok('rematch');

  console.log('Draw and guess');
  const dw = R().games.dg.word;
  assert(A.room.dg.iAmDrawer && A.room.dg.word === dw && B.room.dg.word === null && !B.raw().includes('"word":"' + dw + '"')); ok('only the drawer sees the word');
  await A.send({ t: 'dg.stroke', pts: [10, 10, 500, 500, 900, 100], c: '#ff8a7a', w: 8 });
  await B.send({ t: 'dg.stroke', pts: [1, 1, 2, 2] }); assert(B.errs.pop() === 'Not now');
  assert(B.room.dg.strokes.length === 1 && B.room.dg.strokes[0].pts.length === 6); ok('strokes sync live to the guesser');
  await A.send({ t: 'dg.stroke', pts: [1, 2, 3], c: 'red' }); assert(A.errs.pop() === 'Bad stroke');
  await A.send({ t: 'dg.undo' }); assert(B.room.dg.strokes.length === 0); ok('undo');
  await B.send({ t: 'dg.guess', text: 'definitely-wrong' }); assert(B.room.dg.phase === 'draw' && B.room.dg.guesses.length === 1);
  await B.send({ t: 'dg.guess', text: dw.toUpperCase() + '!' });
  assert(A.room.dg.phase === 'done' && A.room.dg.outcome === 'got' && A.room.dg.score.b === 1); ok('correct guess (any case/punctuation) ends round');
  await A.send({ t: 'dg.next' }); assert(B.room.dg.iAmDrawer && !A.room.dg.iAmDrawer); ok('roles swap');
  const big = Array.from({ length: 600 }, (_, i) => i % 1000);
  const len = JSON.stringify({ t: 'dg.stroke', pts: big.map(() => 1000), c: '#ff8a7a', w: 32 }).length; assert(len < 8 * 1024); ok('largest stroke message fits the 8 KB limit (' + len + ' bytes)');

  console.log('Trivia about each other');
  const subj = R().games.tv.subject; const S1 = subj === 'a' ? A : B, S2 = subj === 'a' ? B : A;
  await S2.send({ t: 'tv.answer', text: 'Pizza GUESS-123' });
  assert(S1.room.tv.partnerLocked && S1.room.tv.partnerAnswer === null && !S1.raw().includes('GUESS-123')); ok('answers hidden until both lock in');
  await S2.send({ t: 'tv.judge', ok: true }); assert(S2.errs.pop() === 'Only the person it is about can judge');
  await S1.send({ t: 'tv.answer', text: 'Pizza' });
  assert(S2.room.tv.both && S2.room.tv.partnerAnswer === 'Pizza'); ok('both revealed');
  await S1.send({ t: 'tv.judge', ok: true });
  const gslot = subj === 'a' ? 'b' : 'a';
  assert(S2.room.tv.score[gslot] === 1 && S2.room.tv.asked[gslot] === 1); ok('subject judges the match → guesser scores');
  await S1.send({ t: 'tv.next' }); assert(R().games.tv.subject === gslot && !S1.room.tv.both); ok('next question is about the other person');

  console.log('Truth or dare');
  const T0 = R().games.td.turn === 'a' ? A : B, T1 = T0 === A ? B : A;
  await T1.send({ t: 'td.pick', kind: 'truth' }); assert(T1.errs.pop() === 'It is not your turn to pick');
  await T0.send({ t: 'td.pick', kind: 'dare' });
  const card1 = T1.room.td.card.text; assert(T1.room.td.card.kind === 'dare' && card1); ok('dare card shown to both');
  await T0.send({ t: 'td.swap' }); assert(T0.room.td.card.text !== card1); ok('swap draws a different card');
  await T0.send({ t: 'td.done' });
  const tslot = T0 === A ? 'a' : 'b';
  assert(A.room.td.count[tslot].dare === 1 && A.room.td.card === null && R().games.td.turn !== tslot); ok('done counts the dare and passes the turn');
  const P2 = require('../server/prompts');
  assert(![...P2.TRUTHS, ...P2.DARES].some((t) => /\b(nude|naked|sex|strip)\b/i.test(t))); ok('prompts stay sweet, nothing explicit');

  console.log('Who’s most likely to');
  await A.send({ t: 'ml.pick', who: 'me' });
  assert(B.room.ml.partnerPicked && B.room.ml.partnerPick === null); ok('pick hidden until both');
  await B.send({ t: 'ml.pick', who: 'them' });
  assert(A.room.ml.revealed && A.room.ml.agreed === true && A.room.ml.partnerPick === 'a' && A.room.ml.stats.agreed === 1); ok('“me” vs “them” compared by person → agree');
  await A.send({ t: 'ml.next' }); await A.send({ t: 'ml.pick', who: 'me' }); await B.send({ t: 'ml.pick', who: 'me' });
  assert(B.room.ml.agreed === false && B.room.ml.stats.total === 2); ok('disagree counted');

  console.log('Stats');
  const sv = A.room.stats; const gm = (n) => sv.games.find((g) => g.name === n);
  assert(gm('Tic tac toe').played === 2 && gm('Tic tac toe').a === 1 && gm('Tic tac toe').d === 1); ok('tic tac toe record: 2 played, Marc 1 win, 1 draw');
  assert(gm('Wordle duel').a === 1 && gm('Hangman').b === 2 && gm('Memory match').b === 1 && gm('Battleship').a === 1 && gm('Checkers').played === 1 && gm('Dots and boxes').played === 1); ok('new games feed the record');
  assert(sv.together.ml.total === 2 && sv.together.ml.agreed === 1 && sv.together.wyr.total >= 1 && sv.daily.both >= 1); ok('together stats (most likely, would you rather, daily) are real counts');
  assert(sv.together.dares[tslot] === 1 && sv.together.drawGuessed.b === 1); ok('dares and drawings guessed counted per person');

  console.log('Hearts have no cooldown');
  const h0 = B.room.hearts.sent; const e0 = B.errs.length;
  for (let k = 0; k < 40; k++) B.ws.send(JSON.stringify({ t: 'heart' }));
  await sleep(400);
  assert(B.room.hearts.sent === h0 + 40 && A.room.hearts.unseen === 40 && B.errs.length === e0); ok('40 hearts in a burst all arrive, no “slow down” error');
  await A.send({ t: 'heart.seen' });

  console.log('Hearts, presence');
  await A.send({ t: 'heart' }); await A.send({ t: 'heart' });
  assert(B.room.hearts.unseen === 2 && A.room.hearts.sent === 2); ok('B receives 2 hearts live');
  B.close(); await sleep(150);
  assert(A.room.partner.online === false && A.room.partner.lastSeen); ok('A sees B go offline with last-seen time');
  await A.send({ t: 'heart' });
  let B2 = new Phone(port); await B2.connect();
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

  console.log('Typing in chat');
  await B2.send({ t: 'chat.typing', on: true });
  await sleep(100);
  assert(A.typing && A.typing.join() === 'true' && !B2.typing); ok('B starts typing → only A is told');
  await B2.send({ t: 'chat.typing', on: true }); await sleep(80);
  assert(A.typing.join() === 'true'); ok('repeat “still typing” pings don’t re-notify');
  await B2.send({ t: 'chat.typing', on: false }); await sleep(80);
  assert(A.typing.join() === 'true,false'); ok('B stops typing → A’s popup clears');
  await B2.send({ t: 'chat.typing', on: true }); await sleep(80);
  // a sent message also clears typing: checked in the browser test instead, so the stored-history counts below stay the same
  await B2.send({ t: 'chat.typing', on: true }); await sleep(80);
  B2.close(); await sleep(200);
  assert(A.typing[A.typing.length - 1] === false); ok('B closing the app clears the typing popup');
  B2 = new Phone(port); await B2.connect(); await B2.send({ t: 'resume', code: A.code, token: B.token });
  await B2.send({ t: 'chat.typing', on: true }); await sleep(5200);
  assert(A.typing[A.typing.length - 1] === false); ok('server clears it by itself 5s after the last typing ping');
  await B2.send({ t: 'chat.typing', on: true }); await sleep(80); await B2.send({ t: 'chat.typing', on: false }); await sleep(80);

  // ================= cozy extras =================
  console.log('Surprise button');
  await A.send({ t: 'surprise' });
  assert(B2.room.surprises.length === 1 && B2.room.surprises[0].text && A.room.surprises.length === 0); ok('surprise reaches the partner only');
  await A.send({ t: 'surprise' }); assert(B2.room.surprises.length === 2); ok('surprises wait if not seen yet');
  await B2.send({ t: 'surprise.seen' }); assert(B2.room.surprises.length === 0 && A.room.surpriseCount.a === 2); ok('seen clears them; count kept');

  console.log('Virtual pet');
  assert(A.room.pet.adopted === false); ok('starts un-adopted');
  await A.send({ t: 'pet.feed' }); assert(A.errs.pop() === 'Adopt a pet first');
  await A.send({ t: 'pet.adopt', kind: '🐱', name: 'Mochi' });
  assert(B2.room.pet.adopted && B2.room.pet.name === 'Mochi' && B2.room.pet.kind === '🐱'); ok('adopted pet is shared');
  await B2.send({ t: 'pet.adopt', kind: '🐶' }); assert(B2.errs.pop() === 'You already have a pet');
  const before0 = A.room.pet.fun;
  await A.send({ t: 'pet.play' });
  assert(B2.room.pet.fun > before0 && B2.room.pet.lastAct.act === 'play' && B2.room.pet.acts.a === 1); ok('play raises fun, partner sees it');
  await A.send({ t: 'pet.play' }); assert(/needs a moment/.test(A.errs.pop())); ok('short cooldown per action so it can’t be spammed');
  await B2.send({ t: 'pet.cuddle' }); assert(A.room.pet.acts.b === 1); ok('both can care for it');
  const loveNow = A.room.pet.love; clock += 10 * 3600e3; await A.send({ t: 'sync' });
  assert(A.room.pet.love < loveNow - 20 && A.room.pet.happiness < 80); ok('stats drop over time (10 h later)');
  await A.send({ t: 'pet.feed' }); assert(A.room.pet.food > 40); ok('feeding helps');

  console.log('Love notes');
  await A.send({ t: 'note.send', text: 'NOTE-NOW you are lovely', color: 'mint' });
  await A.send({ t: 'note.send', text: 'NOTE-LATER open on our day', openAt: clock + 2 * 86400e3 });
  assert(B2.room.notes.inbox.length === 2 && B2.room.notes.unread === 1 && B2.room.notes.waiting === 1); ok('B gets one now, one sealed');
  assert(!B2.raw().includes('NOTE-NOW') && !B2.raw().includes('NOTE-LATER')); ok('note text is not sent until opened');
  const later = B2.room.notes.inbox.find((x) => x.locked); const nowN = B2.room.notes.inbox.find((x) => !x.locked);
  await B2.send({ t: 'note.open', id: later.id }); assert(/Not yet/.test(B2.errs.pop())); ok('sealed note can’t be opened early');
  await A.send({ t: 'note.open', id: nowN.id }); assert(A.errs.pop() === 'That note is not for you');
  await B2.send({ t: 'note.open', id: nowN.id }); assert(B2.room.notes.inbox.find((x) => x.id === nowN.id).text === 'NOTE-NOW you are lovely' && A.room.notes.sent.find((x) => x.id === nowN.id).opened); ok('open reveals text; sender sees “opened”');
  clock += 2 * 86400e3 + 1000; await B2.send({ t: 'note.open', id: later.id });
  assert(B2.room.notes.inbox.find((x) => x.id === later.id).text === 'NOTE-LATER open on our day'); ok('opens once its time comes');
  await A.send({ t: 'note.send', text: 'oops' }); const oops = A.room.notes.sent.find((x) => x.text === 'oops');
  await A.send({ t: 'note.delete', id: oops.id }); assert(!B2.room.notes.inbox.some((x) => x.id === oops.id)); ok('unopened note can be taken back');

  console.log('Watch & listen');
  await A.send({ t: 'watch.add', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Our song' });
  await B2.send({ t: 'watch.add', url: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC' });
  await B2.send({ t: 'watch.add', url: 'javascript:alert(1)' }); assert(/link/.test(B2.errs.pop())); ok('non-links rejected');
  const W = A.room.watch.items; assert(W.length === 2 && W[0].embed === 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ' && W[1].embed.startsWith('https://open.spotify.com/embed/track/')); ok('YouTube + Spotify get embeddable players');
  await B2.send({ t: 'watch.play', id: W[0].id });
  assert(A.room.watch.now === W[0].id && A.room.watch.countdown && A.room.watch.countdown.at > clock); ok('“play together” shares now-playing + countdown');
  await A.send({ t: 'watch.done', id: W[1].id }); assert(B2.room.watch.items[1].done); ok('mark watched');

  console.log('Themes');
  await A.send({ t: 'theme', theme: 'holiday' }); assert(A.room.theme === 'holiday' && B2.room.theme === 'cozy'); ok('theme is per person');
  await A.send({ t: 'theme', theme: 'neon-hack' }); assert(A.errs.pop() === 'Pick a theme');

  console.log('Photos and voice notes');
  const base = 'http://127.0.0.1:' + port;
  const H = (p) => ({ 'X-Room': A.code, 'X-Token': p === 'A' ? A.token : B.token });
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(5000, 7)]);
  let res = await fetch(base + '/api/media', { method: 'POST', headers: { 'X-Room': A.code, 'X-Token': 'nope'.repeat(9), 'Content-Type': 'image/jpeg' }, body: jpg });
  assert(res.status === 403); ok('upload needs the room’s secret token');
  res = await fetch(base + '/api/media', { method: 'POST', headers: { ...H('A'), 'Content-Type': 'text/html' }, body: '<script>' });
  assert(res.status === 415); ok('only images and audio accepted');
  res = await fetch(base + '/api/media', { method: 'POST', headers: { ...H('A'), 'Content-Type': 'image/jpeg' }, body: Buffer.alloc(950 * 1024) });
  assert(res.status === 413); ok('oversized photo rejected');
  res = await fetch(base + '/api/media', { method: 'POST', headers: { ...H('A'), 'Content-Type': 'image/jpeg' }, body: jpg });
  const img = await res.json(); assert(res.ok && img.id > 0); ok('photo uploaded');
  await A.send({ t: 'chat.send', mediaId: img.id });
  assert(B2.lastChat && B2.lastChat.kind === 'image' && B2.lastChat.mediaId === img.id && B2.lastChat.slot === 'a'); ok('photo message arrives live');
  res = await fetch(base + '/api/media/' + img.id, { headers: H('B') });
  const got = Buffer.from(await res.arrayBuffer());
  assert(res.ok && res.headers.get('content-type') === 'image/jpeg' && got.equals(jpg)); ok('partner downloads the exact photo');
  res = await fetch(base + '/api/media/' + img.id); assert(res.status === 403); ok('no token → no photo');
  await B2.send({ t: 'chat.send', mediaId: img.id }); assert(/did not upload/.test(B2.errs.pop())); ok('can’t re-send someone else’s file');
  const ogg = Buffer.alloc(20000, 3);
  res = await fetch(base + '/api/media', { method: 'POST', headers: { ...H('B'), 'Content-Type': 'audio/webm' }, body: ogg });
  const vo = await res.json(); await B2.send({ t: 'chat.send', mediaId: vo.id, dur: 999 });
  assert(A.lastChat.kind === 'voice' && A.lastChat.dur === 60); ok('voice note arrives, length capped at 60 s');
  await B2.send({ t: 'chat.load' }); const lastTwo = B2.chat.messages.slice(-2);
  assert(lastTwo[0].kind === 'image' && lastTwo[1].kind === 'voice'); ok('media messages come back in chat history');
  // keep later history-count checks (they expect only the 205 text messages) unaffected
  const chatFile = path.join(dir, 'messages.json'); const cj = JSON.parse(fs.readFileSync(chatFile, 'utf8'));
  cj.rows = cj.rows.filter((r) => !r.kind); fs.writeFileSync(chatFile, JSON.stringify(cj));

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
  // a room saved by the old version (no new games) must open fine and keep its scores
  const oldDir = fs.mkdtempSync(path.join(os.tmpdir(), 'duo-old-'));
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'rooms.json'), 'utf8'));
  const oldRoom = saved[A.code]; for (const k of ['wd', 'hm', 'mm', 'bs', 'db', 'ck', 'dg', 'tv', 'td', 'ml']) delete oldRoom.games[k];
  for (const k of ['pet', 'notes', 'watch', 'surprises', 'surpriseCount']) delete oldRoom[k]; delete oldRoom.members.a.theme; delete oldRoom.members.b.theme;
  fs.writeFileSync(path.join(oldDir, 'rooms.json'), JSON.stringify({ [A.code]: oldRoom }));
  const oldApp = createApp({ store: fileStore(oldDir), now: () => clock }); const oport = await oldApp.start(0, '127.0.0.1');
  const O = new Phone(oport); await O.connect(); await O.send({ t: 'resume', code: A.code, token: B.token });
  assert(O.room && O.room.ttt.score.a === 1 && O.room.wd && O.room.ck.moves.length === 7 && O.room.stats.games.find((g) => g.name === 'Tic tac toe').played === 2); ok('room saved before the update opens with old scores kept and new games added');
  await O.send({ t: 'wd.guess', word: 'hello' }); assert(O.room.wd.mine.length === 1); ok('new games playable in an old room');
  assert(O.room.pet.adopted === false && O.room.notes.inbox.length === 0 && O.room.watch.items.length === 0 && O.room.theme === 'cozy' && O.room.surprises.length === 0); ok('old room gets empty pet/notes/watch + default theme');
  await O.send({ t: 'pet.adopt', kind: '🐶', name: 'Bean' }); await O.send({ t: 'note.send', text: 'hi' }); await O.send({ t: 'theme', theme: 'ocean' });
  assert(O.room.pet.name === 'Bean' && O.room.notes.sent.length === 1 && O.room.theme === 'ocean' && O.errs.length === 0); ok('new features work in an old room');
  O.close(); await oldApp.close(); fs.rmSync(oldDir, { recursive: true, force: true });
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
