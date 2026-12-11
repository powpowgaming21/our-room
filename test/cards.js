'use strict';
// Cute animal cards + couple level (server side, two fake phones, a fake clock).
const assert = require('assert');
const os = require('os'); const fs = require('fs'); const path = require('path');
const WebSocket = require('ws');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const K = require('../server/cards');
const AN = require('../public/animals');

let passed = 0;
const ok = (name) => { passed++; console.log('  ✓ ' + name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Phone {
  constructor(port) { this.port = port; this.room = null; this.errs = []; this.got = []; this.gifts = []; }
  connect() {
    return new Promise((res) => {
      this.ws = new WebSocket(`ws://127.0.0.1:${this.port}/ws`);
      this.ws.on('message', (d) => {
        const m = JSON.parse(d.toString());
        if (m.t === 'room') this.room = m.room;
        if (m.t === 'joined') { this.code = m.code; this.token = m.token; }
        if (m.t === 'err') this.errs.push(m.msg);
        if (m.t === 'cards.got') this.got.push(m.card);
        if (m.t === 'cards.gift') this.gifts.push(m.id);
      });
      this.ws.on('open', res);
    });
  }
  async send(o) { this.ws.send(JSON.stringify(o)); await sleep(60); }
  close() { this.ws.terminate(); }
}

(async () => {
  console.log('Catalog');
  assert.strictEqual(AN.ANIMALS.length, 36);
  const cnt = {}; AN.ANIMALS.forEach((a) => { cnt[a.r] = (cnt[a.r] || 0) + 1; assert(AN.draw(a.id).startsWith('<img') && AN.draw(a.id).includes('/animals/' + a.id + '.png')); assert(AN.draw(a.id, { silhouette: true }).includes('sil')); assert(require('fs').statSync(require('path').join(__dirname, '..', 'public', 'animals', a.id + '.png')).size > 1000); });
  assert.deepStrictEqual(cnt, { common: 14, rare: 11, epic: 7, legendary: 4 });
  assert.strictEqual(new Set(AN.ANIMALS.map((a) => a.id)).size, 36); ok('36 animals, all have a Noto PNG (and draw as silhouettes), unique ids');
  { const o = K.odds(1); assert.strictEqual(o.common + o.rare + o.epic + o.legendary, 100); assert.strictEqual(o.legendary, 2);
    const o9 = K.odds(99); assert(Math.abs(o9.common + o9.rare + o9.epic + o9.legendary - 100) < 0.01); assert.strictEqual(o9.legendary, 4); assert.strictEqual(o9.epic, 14); ok('odds add to 100%, legendary 2% at level 1, capped at 4% / epic 14%'); }
  { const n = 20000; const c = { common: 0, rare: 0, epic: 0, legendary: 0 }; for (let i = 0; i < n; i++) c[K.rollRarity(1)]++;
    assert(Math.abs(c.legendary / n - 0.02) < 0.006 && Math.abs(c.common / n - 0.62) < 0.02); ok('20k rolls match the odds (legendary ' + (100 * c.legendary / n).toFixed(1) + '%)'); }
  assert.strictEqual(K.levelOf(0).level, 1); assert.strictEqual(K.levelOf(100).level, 2); assert.strictEqual(K.levelOf(300).level, 3); ok('level curve: 100 XP to level 2, +100 more per level');

  let clock = Date.parse('2026-12-10T15:00:00Z');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duo-cards-'));
  let app = createApp({ store: fileStore(dir), now: () => clock });
  let port = await app.start(0, '127.0.0.1');
  const A = new Phone(port), B = new Phone(port);
  await A.connect(); await B.connect();
  await A.send({ t: 'create', name: 'Marc', emoji: '🦊', color: '#ff8a7a' });
  await B.send({ t: 'join', code: A.code, name: 'Kit', emoji: '🌸', color: '#b79cff' });
  await sleep(100);
  console.log('Starting out');
  assert.strictEqual(A.room.lvl.level, 1); assert.strictEqual(A.room.cards.pulls, K.STARTER_PULLS); assert(A.room.cards.freeReady); ok('level 1, 3 starter packs and a free card each');

  console.log('Packs');
  await A.send({ t: 'cards.open' }); assert.strictEqual(A.got.length, 1); const c1 = A.got[0]; assert(AN.BY_ID[c1.id] && c1.isNew && c1.count === 1);
  assert.strictEqual(A.room.cards.pulls, 2); assert.strictEqual(A.room.cards.mine[c1.id], 1); ok('opening a pack gives a real card, marks it new, uses one pack');
  assert.strictEqual(B.room.cards.partner[c1.id], 1); assert(!B.got.length); ok('partner sees it in the shared album but does not get the reveal');
  await A.send({ t: 'cards.free' }); await A.send({ t: 'cards.free' });
  assert.strictEqual(A.got.length, 2); assert(A.got[1].free); assert(/already got today/.test(A.errs.pop())); assert(!A.room.cards.freeReady); ok('free card once a day');
  await A.send({ t: 'cards.open' }); await A.send({ t: 'cards.open' }); await A.send({ t: 'cards.open' });
  assert.strictEqual(A.got.length, 4); assert(/No card packs/.test(A.errs.pop())); ok('cannot open packs you do not have');

  console.log('Earning by chatting');
  const xp0 = A.room.lvl.xp;
  for (let i = 0; i < 5; i++) await A.send({ t: 'chat.send', text: 'spam ' + i }); // same instant: only the first counts
  assert.strictEqual(A.room.lvl.xp, xp0 + 2); ok('rapid-fire messages: only one counts per 4 seconds');
  for (let i = 0; i < 9; i++) { clock += 5000; await A.send({ t: 'chat.send', text: 'hi ' + i }); }
  assert.strictEqual(A.room.lvl.xp, xp0 + 20); assert.strictEqual(A.room.cards.pulls, 1); assert.strictEqual(A.room.cards.pts, 0); ok('10 real messages = 20 XP and a new pack');
  await A.send({ t: 'chat.send', text: '' }); assert.strictEqual(A.room.lvl.xp, xp0 + 20); A.errs.length = 0; ok('empty messages earn nothing');
  // send then unsend: gives it back
  clock += 5000; await A.send({ t: 'chat.send', text: 'oops' }); assert.strictEqual(A.room.lvl.xp, xp0 + 22);
  await A.send({ t: 'chat.load' }); await sleep(80);
  const st = app.rooms()[A.code]; const lastId = st.lastMsgId;
  await A.send({ t: 'chat.unsend', id: lastId }); assert.strictEqual(A.room.lvl.xp, xp0 + 20); assert.strictEqual(A.room.cards.pts, 0); ok('unsending a fresh message takes its XP and point back');

  console.log('Daily cap');
  for (let i = 0; i < 70; i++) { clock += 5000; st.lvl.last.a.chat = 0; K.earn(st, 'a', 'chat', clock); }
  assert.strictEqual(st.lvl.used.a.chat, 50); ok('chat counts at most 50 times a day');
  assert(st.lvl.earnedPulls.a <= K.EARNED_PULLS_DAY); for (let i = 0; i < 40; i++) K.earn(st, 'a', 'game', clock); assert.strictEqual(st.lvl.earnedPulls.a, K.EARNED_PULLS_DAY); assert.strictEqual(st.lvl.used.a.game, 25); ok('at most 6 earned packs and 25 games a day per person');
  clock += 24 * 3600e3; K.earn(st, 'a', 'chat', clock); assert.strictEqual(st.lvl.used.a.chat, 1); assert(st.lvl.earnedPulls.a <= 1); ok('caps reset the next day (Eastern time)');

  console.log('Hearts, daily question, games');
  { const x = st.lvl.xp; await B.send({ t: 'heart' }); await B.send({ t: 'heart' }); await sleep(50); assert.strictEqual(B.room.lvl.xp, x + 1); ok('hearts: one counts per 30 seconds'); }
  { const x = st.lvl.xp; await A.send({ t: 'daily.lock', text: 'pizza' }); assert.strictEqual(A.room.lvl.xp, x + 15); await B.send({ t: 'daily.lock', text: 'tacos' }); assert.strictEqual(B.room.lvl.xp, x + 15 + 15 + 20); ok('daily answer +15 each, +10 each bonus when you both answer'); }
  { const x = st.lvl.xp; await A.send({ t: 'rps.pick', c: 'rock' }); assert.strictEqual(A.room.lvl.xp, x); await B.send({ t: 'rps.pick', c: 'paper' }); await sleep(50);
    assert.strictEqual(A.room.lvl.xp, x + 20, 'rps round'); ok('a finished game round gives XP to the couple (10 each) and points to both'); }
  { const x = st.lvl.xp; await A.send({ t: 'ttt.move', i: 0 }); assert.strictEqual(A.room.lvl.xp, x); ok('game moves that do not finish a round earn nothing'); }

  console.log('Level up');
  { const before = st.lvl.xp; const L0 = K.levelOf(before); const pa = st.cards.a.pulls, pb = st.cards.b.pulls;
    st.lvl.xp = before + (L0.need - L0.into) - 1; st.lvl.last.b.cozy = 0; await B.send({ t: 'surprise' }); await sleep(50);
    assert.strictEqual(A.room.lvl.level, L0.level + 1); assert(A.room.lvl.seen < A.room.lvl.level); assert.strictEqual(st.cards.a.pulls, pa + 1); assert.strictEqual(st.cards.b.pulls, pb + 1 + 0); ok('level up: both get a bonus pack and the celebration flag');
    await A.send({ t: 'lvl.seen' }); assert.strictEqual(A.room.lvl.seen, A.room.lvl.level); assert(B.room.lvl.seen < B.room.lvl.level); ok('each phone dismisses its own celebration'); }

  console.log('Gifts');
  { st.cards.a.owned.kitten = 3; st.cards.b.owned.kitten = 0; delete st.cards.b.owned.kitten;
    await A.send({ t: 'cards.gift', id: 'kitten' }); assert.strictEqual(st.cards.a.owned.kitten, 2); assert.strictEqual(st.cards.b.owned.kitten, 1); assert.deepStrictEqual(B.gifts, ['kitten']); ok('gift a spare to your partner');
    st.cards.a.owned.panda = 1; await A.send({ t: 'cards.gift', id: 'panda' }); assert(/only gift a duplicate/.test(A.errs.pop())); assert.strictEqual(st.cards.a.owned.panda, 1); ok('cannot gift your only copy');
    await A.send({ t: 'cards.gift', id: 'nope' }); assert(A.errs.pop()); ok('unknown cards are refused'); }

  console.log('Pity');
  { const c = st.cards.a; c.pulls = 30; c.sincePity = 0; const rs = []; for (let i = 0; i < 30; i++) { await A.send({ t: 'cards.open' }); rs.push(A.got[A.got.length - 1].r); }
    let run = 0, worst = 0; for (const r of rs) { run = r === 'common' ? run + 1 : 0; worst = Math.max(worst, run); } assert(worst <= 9); ok('never more than 9 commons in a row (longest run ' + worst + ')'); }

  console.log('Restart');
  const snap = JSON.stringify({ cards: st.cards, xp: st.lvl.xp });
  await app.flush(); A.close(); B.close(); await app.close();
  app = createApp({ store: fileStore(dir), now: () => clock }); port = await app.start(0, '127.0.0.1');
  const r2 = app.rooms()[A.code]; assert.strictEqual(JSON.stringify({ cards: r2.cards, xp: r2.lvl.xp }), snap); ok('cards, packs and XP survive a restart');
  await app.close();
  console.log('\nAll ' + passed + ' card / level checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
