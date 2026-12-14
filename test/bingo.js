'use strict';
// Bingo: turns, calling, marking, claims, auto-mark, rematch, stats, hidden partner card.
const assert = require('assert');
const os = require('os'); const fs = require('fs'); const path = require('path');
const WebSocket = require('ws');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0; const ok = (n) => { passed++; console.log('  ✓ ' + n); };
class Phone {
  constructor(port) { this.port = port; this.room = null; this.errs = []; }
  connect() { return new Promise((res) => {
    this.ws = new WebSocket('ws://127.0.0.1:' + this.port + '/ws');
    this.ws.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.t === 'room') this.room = m.room; if (m.t === 'joined') { this.code = m.code; this.token = m.token; } if (m.t === 'err') this.errs.push(m.msg); });
    this.ws.on('open', res); }); }
  async send(o) { this.ws.send(JSON.stringify(o)); await sleep(70); }
}
(async () => {
  const app = createApp({ store: fileStore(fs.mkdtempSync(path.join(os.tmpdir(), 'duo-bingo-'))) });
  const port = await app.start(0, '127.0.0.1');
  const A = new Phone(port), B = new Phone(port);
  await A.connect(); await B.connect();
  await A.send({ t: 'create', name: 'Marc', emoji: '🦊', color: '#ff8a7a' });
  await B.send({ t: 'join', code: A.code, name: 'Kit', emoji: '🌸', color: '#b79cff' });
  const ga = () => A.room.bingo, gb = () => B.room.bingo;
  const ranges = [[1, 15], [16, 30], [31, 45], [46, 60], [61, 75]];

  console.log('Cards');
  assert(ga() && ga().card.length === 25 && ga().card[12] === 0 && ga().marks[12] === true); ok('each player has a 5x5 card with a FREE marked centre');
  for (const g of [ga(), gb()]) for (let c = 0; c < 5; c++) { const col = [0, 1, 2, 3, 4].map((r) => g.card[r * 5 + c]).filter((n) => n !== 0); assert(col.every((n) => n >= ranges[c][0] && n <= ranges[c][1]) && new Set(col).size === col.length); }
  ok('columns follow B-I-N-G-O ranges with no repeats');
  assert(JSON.stringify(ga().card) !== JSON.stringify(gb().card)); ok('the two cards are different');
  assert(ga().partnerCard === null && !('partnerCard' in ga() && ga().partnerCard)); ok("your partner's card stays hidden while playing");

  console.log('Calling');
  await B.send({ t: 'bingo.call' }); assert(B.errs.pop() === 'Wait for your turn' && ga().called.length === 0); ok('only the player whose turn it is can call');
  await A.send({ t: 'bingo.call' });
  assert(ga().called.length === 1 && gb().called.length === 1 && ga().last.n === ga().called[0] && 'BINGO'.includes(ga().last.l)); ok('a call draws a number, shows its letter, and reaches both phones');
  assert(ga().turn === 'b' && gb().turn === 'b'); ok('the turn passes to your partner');
  const i0 = ga().card.findIndex((n, i) => i !== 12 && n !== ga().called[0]);
  await A.send({ t: 'bingo.mark', i: i0 }); assert(/hasn’t been called yet/.test(A.errs.pop()) && !ga().marks[i0]); ok("you can't mark a number that hasn't been called");
  await A.send({ t: 'bingo.claim' }); assert(A.errs.pop() === 'Not yet! Keep going 💪' && !ga().winner); ok('a false BINGO! gets a gentle "not yet"');

  console.log('Playing to a win');
  let guard = 0;
  while (!ga().winner && guard++ < 80) {
    const turn = ga().turn; const P = turn === 'a' ? A : B;
    await P.send({ t: 'bingo.call' });
    for (const [Q, g] of [[A, ga], [B, gb]]) for (let i = 0; i < 25; i++) if (i !== 12 && !g().marks[i] && g().called.includes(g().card[i])) await Q.send({ t: 'bingo.mark', i });
    // claim whenever someone has a full line
    for (const [Q, g] of [[A, ga], [B, gb]]) if (!ga().winner) await Q.send({ t: 'bingo.claim' });
    A.errs = A.errs.filter((m) => !/Not yet|You have a line/.test(m)); B.errs = B.errs.filter((m) => !/Not yet|You have a line/.test(m));
  }
  assert(ga().winner && ga().winLine && ga().winLine.length === 5); ok('a valid BINGO! wins, and the winning line is sent for the celebration');
  const w = ga().winner; assert(ga().score[w] === 1 && new Set(ga().called).size === ga().called.length); ok('the win is scored and no number is ever called twice');
  assert(ga().partnerCard && ga().partnerCard.length === 25); ok("after the game both cards are revealed");
  const row = A.room.stats.games.find((x) => x.name === 'Bingo'); assert(row && row.played === 1 && row[w] === 1); ok('Bingo shows up in stats (played and won)');
  await A.send({ t: 'bingo.call' }); assert(A.errs.pop() === 'This game is over. Start a rematch!'); ok("no more calls after a win");

  console.log('Rematch and auto-mark');
  await B.send({ t: 'bingo.again' });
  assert(ga().round === 2 && ga().called.length === 0 && !ga().winner && ga().turn === 'b' && ga().score[w] === 1); ok('rematch deals new cards, keeps the score, and the other player starts');
  await B.send({ t: 'bingo.auto', on: true }); assert(gb().auto === true && ga().auto === false); ok('auto-mark is a per-person setting');
  for (let k = 0; k < 12 && !ga().winner; k++) { const P = ga().turn === 'a' ? B : A; await P.send({ t: 'bingo.call' }); }
  const g2 = gb(); assert(g2.card.every((n, i) => i === 12 || !g2.called.includes(n) || g2.marks[i])); ok('with auto-mark on, called numbers are marked for you');
  console.log('\n' + passed + ' passed'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
