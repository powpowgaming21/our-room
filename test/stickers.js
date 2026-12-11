'use strict';
// Stickers, GIFs, pinned messages, and the Uno / Emoji riddles / Two truths games (server side, two fake phones).
const assert = require('assert');
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http');
const WebSocket = require('ws');
const { createApp, STICKERS } = require('../server/server');
const { fileStore } = require('../server/store');
const G3 = require('../server/games3');
const P = require('../server/prompts');

let passed = 0;
const ok = (name) => { passed++; console.log('  ✓ ' + name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Phone {
  constructor(port) { this.port = port; this.room = null; this.errs = []; this.msgs = []; this.upd = []; this.found = null; }
  connect() {
    return new Promise((res) => {
      this.ws = new WebSocket(`ws://127.0.0.1:${this.port}/ws`);
      this.ws.on('message', (d) => {
        const m = JSON.parse(d.toString());
        if (m.t === 'room') this.room = m.room;
        if (m.t === 'joined') { this.code = m.code; this.token = m.token; }
        if (m.t === 'err') this.errs.push(m.msg);
        if (m.t === 'chat') this.msgs = m.messages;
        if (m.t === 'chat.msg') this.msgs.push(m.message);
        if (m.t === 'chat.upd') { this.upd.push(m.message); this.msgs = this.msgs.map((x) => (x.id === m.message.id ? m.message : x)); }
        if (m.t === 'chat.found') this.found = m.results;
      });
      this.ws.on('open', res);
    });
  }
  async send(o) { this.ws.send(JSON.stringify(o)); await sleep(70); }
  last() { return this.msgs[this.msgs.length - 1]; }
  close() { this.ws.terminate(); }
}
const req = (port, method, p, headers = {}, body) => new Promise((resolve, reject) => {
  const r = http.request({ host: '127.0.0.1', port, method, path: p, headers }, (res) => { const c = []; res.on('data', (x) => c.push(x)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) })); });
  r.on('error', reject); if (body) r.write(body); r.end();
});
const gif = (n) => Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(n - 6, 7)]);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duo-stk-'));
  let app = createApp({ store: fileStore(dir) });
  let port = await app.start(0, '127.0.0.1');
  const A = new Phone(port), B = new Phone(port);
  await A.connect(); await B.connect();
  await A.send({ t: 'create', name: 'Marc', emoji: '🦊', color: '#ff8a7a' });
  await B.send({ t: 'join', code: A.code, name: 'Kit', emoji: '🌸', color: '#b79cff' });
  await A.send({ t: 'chat.load' }); await B.send({ t: 'chat.load' });
  const H = (p, extra) => ({ 'X-Room': p.code, 'X-Token': p.token, ...extra });

  console.log('Stickers');
  for (const k of STICKERS) assert(fs.existsSync(path.join(__dirname, '..', 'public', 'stickers', k + '.svg')), k);
  ok('all ' + STICKERS.length + ' sticker files exist');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'public', 'sw.js'), 'utf8'); assert(sw.includes("'our-room-v13'")); ok('service worker cache is v13');
  let r = await req(port, 'GET', '/stickers/hug.svg'); assert(r.status === 200 && r.headers['content-type'] === 'image/svg+xml'); ok('sticker files are served as SVG');
  await A.send({ t: 'chat.send', sticker: 'hug' });
  assert(B.last().kind === 'sticker' && B.last().text === 'hug' && B.last().mediaId === undefined); ok('a sticker reaches your person (no file upload needed)');
  await A.send({ t: 'chat.send', sticker: 'not-a-sticker' }); assert(A.errs.pop().includes('sticker')); ok('only stickers from the pack');
  const stkId = B.last().id;
  await B.send({ t: 'chat.send', text: 'aww', replyTo: stkId }); assert(A.last().re && A.last().re.kind === 'sticker'); ok('you can reply to a sticker');
  await B.send({ t: 'chat.react', id: stkId, e: '❤️' }); assert(A.upd.pop().rx.b === '❤️'); ok('you can react to a sticker');

  console.log('GIFs');
  r = await req(port, 'POST', '/api/media', H(A, { 'Content-Type': 'image/gif' }), gif(200 * 1024));
  assert(r.status === 200); const gid = JSON.parse(r.body).id; ok('a 200 KB GIF uploads (bigger than the 900 KB photo cap is allowed too)');
  r = await req(port, 'POST', '/api/media', H(A, { 'Content-Type': 'image/gif' }), gif(1200 * 1024)); assert(r.status === 200); ok('a 1.2 MB GIF is fine');
  const big = await fetch('http://127.0.0.1:' + port + '/api/media', { method: 'POST', headers: H(A, { 'Content-Type': 'image/gif' }), body: gif(3 * 1024 * 1024 + 10) });
  assert(big.status === 413 && (await big.json()).error.includes('3 MB')); ok('GIFs over 3 MB get a clear “too big” error');
  r = await req(port, 'POST', '/api/media', H(A, { 'Content-Type': 'image/gif' }), Buffer.alloc(500, 1)); assert(r.status === 415); ok('a fake GIF is refused');
  r = await req(port, 'POST', '/api/media', H(A, { 'Content-Type': 'image/gif', 'X-Purpose': 'avatar' }), gif(1000)); assert(r.status === 415); ok('GIFs can’t be profile pictures');
  await A.send({ t: 'chat.send', mediaId: gid });
  assert(B.last().kind === 'gif' && B.last().mediaId === gid); ok('the GIF message reaches your person');
  r = await req(port, 'GET', '/api/media/' + gid, H(B)); assert(r.status === 200 && r.headers['content-type'] === 'image/gif' && r.body.subarray(0, 6).toString() === 'GIF89a' && r.body.length === 200 * 1024);
  ok('it downloads byte-for-byte as image/gif (so it stays animated)');
  await B.send({ t: 'chat.search', kind: 'image' }); assert(B.found.some((m) => m.id === B.last().id)); ok('GIFs show up under Photos & GIFs in search');
  const gifMsg = B.last().id;

  console.log('Pinned messages');
  await A.send({ t: 'chat.send', text: 'pin me please' }); const txtId = A.last().id;
  await B.send({ t: 'chat.pin', id: txtId });
  assert(A.room.pins.length === 1 && A.room.pins[0].id === txtId && A.room.pins[0].text === 'pin me please' && A.room.pins[0].by === 'b'); ok('Kit pins a text; Marc sees it live');
  await A.send({ t: 'chat.pin', id: gifMsg }); await A.send({ t: 'chat.pin', id: stkId });
  assert(B.room.pins.length === 3 && B.room.pins[1].kind === 'gif' && B.room.pins[1].mediaId === gid && B.room.pins[2].kind === 'sticker' && B.room.pins[2].text === 'hug'); ok('GIFs and stickers can be pinned too');
  await A.send({ t: 'chat.pin', id: gifMsg }); assert(A.room.pins.length === 3 && !A.errs.length); ok('pinning twice does nothing');
  await A.send({ t: 'chat.pin', id: 99999 }); assert(A.errs.pop() === 'That message is gone'); ok('can’t pin a message that doesn’t exist');
  await A.send({ t: 'chat.pin', id: stkId, on: false }); assert(B.room.pins.length === 2 && !B.room.pins.some((x) => x.id === stkId)); ok('unpinning works and reaches your person');
  await A.send({ t: 'chat.unsend', id: gifMsg }); assert(B.room.pins.length === 1 && B.room.pins[0].id === txtId); ok('unsending a pinned GIF removes it from the pins');
  r = await req(port, 'GET', '/api/media/' + gid, H(B)); assert(r.status === 404); ok('and deletes the GIF file');
  await A.send({ t: 'chat.unsend', id: stkId }); await B.send({ t: 'chat.pin', id: stkId }); assert(B.errs.pop() === 'That message is gone'); ok('can’t pin an unsent message');
  for (let i = 0; i < 20; i++) await A.send({ t: 'chat.send', text: 'm' + i });
  const ids = A.msgs.slice(-20).map((m) => m.id);
  for (const id of ids) await A.send({ t: 'chat.pin', id }); assert(A.room.pins.length === 20 && A.errs.pop().includes('up to 20')); ok('pins are capped at 20 with a clear message');

  console.log('Uno');
  const d = G3.unoDeck(); assert(d.length === 108 && d.filter((c) => c === 'W4').length === 4 && d.filter((c) => c === 'rD').length === 2); ok('108-card deck with +2, +4, wilds');
  assert(A.room.uno.hand.length === 7 && B.room.uno.hand.length === 7 && A.room.uno.partnerCount === 7); ok('each player gets 7 cards');
  assert(!JSON.stringify(A.room.uno).includes(JSON.stringify(B.room.uno.hand)) && A.room.uno.partnerHand === null); ok('you only see your own hand');
  const room = app.rooms()[A.code]; const g = room.games.uno;
  g.hands.a = ['r5', 'rS', 'W4', 'bD', 'W', 'g1']; g.hands.b = ['y2', 'y3', 'b9']; g.pile = ['r1']; g.color = 'r'; g.turn = 'a'; g.drew = false;
  await B.send({ t: 'uno.play', i: 0 }); assert(B.errs.pop() === 'It is not your turn'); ok('can’t play out of turn');
  await A.send({ t: 'uno.play', i: 3 }); assert(A.errs.pop().includes('match')); ok('must match colour or number');
  await A.send({ t: 'uno.play', i: 1 }); assert(A.room.uno.turn === 'a' && A.room.uno.top === 'rS'); ok('skip: you go again');
  await A.send({ t: 'uno.play', i: 1 }); assert(A.errs.pop() === 'Choose a colour'); ok('a wild needs a colour');
  await A.send({ t: 'uno.play', i: 1, color: 'b' }); assert(B.room.uno.hand.length === 7 && A.room.uno.color === 'b' && A.room.uno.turn === 'a'); ok('+4: partner draws four, colour changes, you go again');
  await A.send({ t: 'uno.play', i: 1 }); assert(B.room.uno.hand.length === 9 && A.room.uno.turn === 'a'); ok('+2: partner draws two');
  await A.send({ t: 'uno.play', i: 1, color: 'g' }); assert(A.room.uno.turn === 'b' && A.room.uno.color === 'g'); ok('wild: pick a colour, turn passes');
  g.hands.b = ['y2', 'y3']; g.hands.a = ['g7'];
  await B.send({ t: 'uno.pass' }); assert(B.errs.pop() === 'Draw a card first'); ok('can’t pass without drawing');
  await B.send({ t: 'uno.draw' }); assert(B.room.uno.hand.length === 3 && B.room.uno.drew); await B.send({ t: 'uno.draw' }); assert(B.errs.pop().includes('already drew')); ok('draw one card per turn');
  await B.send({ t: 'uno.pass' }); assert(A.room.uno.turn === 'a'); ok('pass after drawing');
  await A.send({ t: 'uno.play', i: 0 }); assert(A.room.uno.winner === 'a' && A.room.uno.score.a === 1 && B.room.uno.partnerHand.length === 0 && A.room.uno.partnerHand.length === 3); ok('empty hand wins; loser’s hand shown at the end');
  g.hands = g.hands; await B.send({ t: 'uno.again' }); assert(A.room.uno.round === 2 && A.room.uno.hand.length === 7 && A.room.uno.turn === 'b'); ok('play again deals a new round, other player starts');
  { const t = room.games.uno; t.deck = ['r1']; t.pile = ['b1', 'g2', 'y3', 'b4']; t.turn = 'b'; t.drew = false; await B.send({ t: 'uno.draw' }); await B.send({ t: 'uno.pass' }); t.turn = 'b'; await B.send({ t: 'uno.draw' }); assert(t.pile.length === 1 && t.deck.length === 2); ok('empty draw pile reshuffles the discards'); }

  console.log('Emoji riddles');
  assert(G3.RIDDLES.length >= 60); ok(G3.RIDDLES.length + ' riddles in the bank');
  const er = room.games.er; er.idx = G3.RIDDLES.findIndex((x) => x[2] === 'Titanic');
  assert(A.room.er.answer === null && !JSON.stringify(A.room.er).includes('Titanic')); await A.send({ t: 'sync' });
  assert(A.room.er.emoji === '🚢🧊💔' && !JSON.stringify(A.room.er).includes('Titanic')); ok('answer is hidden while playing');
  await A.send({ t: 'er.guess', text: 'Iceberg' }); assert(B.room.er.partner.n === 1 && B.room.er.partner.guesses === null); ok('your person sees how many guesses, not what');
  await A.send({ t: 'er.hint' }); assert(A.room.er.hint === 'T______' && B.room.er.hint === null); ok('hint shows first letters, just for you');
  await B.send({ t: 'er.guess', text: 'the TITANIC!' }); assert(B.room.er.solved && A.room.er.partner.solved); ok('guesses ignore case, punctuation and “the”');
  await A.send({ t: 'er.guess', text: 'titanic' }); assert(A.room.er.over && A.room.er.winner === 'b' && A.room.er.score.b === 1 && A.room.er.answer === 'Titanic'); ok('first to solve wins the point; answer revealed');
  await A.send({ t: 'er.next' }); assert(A.room.er.round === 2 && !A.room.er.over); ok('next riddle');
  await A.send({ t: 'er.guess', text: 'x' }); await A.send({ t: 'er.guess', text: 'y' }); await A.send({ t: 'er.guess', text: 'z' }); assert(A.room.er.out); await B.send({ t: 'er.giveup' });
  assert(A.room.er.over && A.room.er.winner === null); ok('three wrong guesses or giving up ends it with no winner');

  console.log('Two truths and a lie');
  await B.send({ t: 'tt.write', truths: ['a', 'b'], lie: 'c' }); assert(B.errs.pop().includes('partner')); ok('only the writer can write');
  await A.send({ t: 'tt.write', truths: ['I have been to Paris', 'I can juggle'], lie: '' }); assert(A.errs.pop().includes('two truths')); ok('needs all three');
  await A.send({ t: 'tt.write', truths: ['I have been to Paris', 'I can juggle'], lie: 'I hate pizza' });
  assert(B.room.tt.phase === 'guess' && B.room.tt.items.length === 3 && B.room.tt.lie === null && A.room.tt.items[A.room.tt.lie] === 'I hate pizza'); ok('guesser sees 3 shuffled lines but not which is the lie');
  const lieIdx = A.room.tt.lie;
  await A.send({ t: 'tt.guess', i: 0 }); assert(A.errs.pop().includes('You wrote')); ok('writer can’t guess');
  await B.send({ t: 'tt.guess', i: lieIdx }); assert(A.room.tt.phase === 'done' && B.room.tt.lie === lieIdx && B.room.tt.caught.b === 1); ok('caught the lie; result shown to both');
  await B.send({ t: 'tt.next' }); assert(B.room.tt.iAmTeller && B.room.tt.phase === 'write'); ok('roles swap');
  await B.send({ t: 'tt.write', truths: ['x1', 'x2'], lie: 'x3' }); const li = B.room.tt.lie; await A.send({ t: 'tt.guess', i: (li + 1) % 3 }); assert(B.room.tt.fooled.b === 1); ok('fooling your person is counted');
  assert(A.room.stats.games.some((x) => x.name === 'Uno' && x.a === 1) && A.room.stats.together.tt.caught.b === 1); ok('stats include Uno, Emoji riddles and Two truths');

  console.log('Truth or dare prompts');
  const norm = (x) => x.toLowerCase().replace(/[^a-z]/g, '');
  assert(P.TRUTHS.length >= 60 && P.DARES.length >= 60 && new Set(P.TRUTHS.map(norm)).size === P.TRUTHS.length && new Set(P.DARES.map(norm)).size === P.DARES.length); ok(P.TRUTHS.length + ' truths and ' + P.DARES.length + ' dares, no duplicates');
  assert(P.TRUTHS[0] === 'What was your very first impression of me?' && P.DARES[0] === 'Send me the most flattering selfie you can take right now.'); ok('original prompts kept in place');

  console.log('Restart');
  await app.flush(); A.close(); B.close(); await app.close();
  app = createApp({ store: fileStore(dir) }); port = await app.start(0, '127.0.0.1');
  const A2 = new Phone(port); await A2.connect(); await A2.send({ t: 'resume', code: A.code, token: A.token });
  assert(A2.room.pins.length === 20 && A2.room.uno.round === 2 && A2.room.tt.round === 2); ok('pins and games survive a restart');
  await A2.send({ t: 'chat.load' }); assert(A2.msgs.some((m) => m.kind === 'sticker' && m.text === 'hug') || A2.msgs.some((m) => m.id === stkId && m.del)); ok('chat history with stickers reloads');
  A2.close(); await app.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\nAll ${passed} sticker / GIF / pin / new-game checks passed`);
  process.exit(0);
})().catch((e) => { console.error('\nFAILED:', e.message, '\n', e.stack.split('\n').slice(1, 4).join('\n')); process.exit(1); });
