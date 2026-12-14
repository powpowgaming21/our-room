'use strict';
// Characters + crates: starter crates, opening, odds, duplicates -> shards, buying, equip rules, milestone grants, drawing.
const assert = require('assert');
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http');
const WebSocket = require('ws');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const CH = require('../server/chars'); const C = require('../public/chars3d'); const L2 = require('../public/chars');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0; const ok = (n) => { passed++; console.log('  ✓ ' + n); };
class Phone {
  constructor(port) { this.port = port; this.room = null; this.errs = []; this.got = []; }
  connect() { return new Promise((res) => {
    this.ws = new WebSocket('ws://127.0.0.1:' + this.port + '/ws');
    this.ws.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.t === 'room') this.room = m.room; if (m.t === 'joined') { this.code = m.code; this.token = m.token; } if (m.t === 'err') this.errs.push(m.msg); if (m.t === 'char.got') this.got.push(m.item); });
    this.ws.on('open', res); }); }
  async send(o) { this.ws.send(JSON.stringify(o)); await sleep(70); }
}
const get = (port, p) => new Promise((resolve, reject) => { http.get({ host: '127.0.0.1', port, path: p }, (res) => { const c = []; res.on('data', (x) => c.push(x)); res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], body: Buffer.concat(c).toString() })); }).on('error', reject); });
(async () => {
  console.log('Odds and grants (unit)');
  const n = 20000; const cnt = { common: 0, rare: 0, epic: 0, legendary: 0 };
  for (let i = 0; i < n; i++) cnt[CH.rollRarity()]++;
  const pct = (k) => (100 * cnt[k]) / n;
  assert(Math.abs(pct('common') - 62) < 2 && Math.abs(pct('rare') - 27) < 2 && Math.abs(pct('epic') - 9) < 1.2 && Math.abs(pct('legendary') - 2) < 0.6); ok('rarity odds match the animal cards (62 / 27 / 9 / 2)');
  const room = { members: { a: { name: 'A' }, b: { name: 'B' } } };
  let wins = { a: 12, b: 3 }; const W = (s) => wins[s];
  CH.tick(room, { level: 3, wins: W, streak: 0, day: 'x' });
  assert(room.chars.a.crates === 2 && room.chars.b.crates === 2); ok('everyone starts with 2 crates, and old wins don’t flood them');
  CH.tick(room, { level: 5, wins: W, streak: 0, day: 'x' }); assert(room.chars.a.crates === 4 && room.chars.b.crates === 4); ok('each couple level-up gives you both a crate');
  wins = { a: 15, b: 4 }; CH.tick(room, { level: 5, wins: W, streak: 0, day: 'x' }); assert(room.chars.a.crates === 5 && room.chars.b.crates === 4); ok('every 5 games you win gives you a crate');
  CH.tick(room, { level: 5, wins: W, streak: 7, day: 'd1' }); CH.tick(room, { level: 5, wins: W, streak: 7, day: 'd1' });
  assert(room.chars.a.crates === 6 && room.chars.b.crates === 5); ok('a 7-day streak gives you both one crate (only once)');
  assert(CH.cleanLook({ top: 'hat_nope' }, room.chars.a.owned).err && CH.cleanLook({ hat: 'M_top_tshirt1.base' }, room.chars.a.owned).err); ok('unknown items or items in the wrong slot are refused');
  assert(CH.cleanLook({ g: 'M', beard: 'M_beard_beard1' }, null).look.beard && CH.cleanLook({ g: 'F', beard: 'M_beard_beard1' }, null).err); ok('gendered items only fit their body type');
  console.log('Moving from 2D to 3D (migration)');
  const old = { members: { a: { name: 'A' }, b: { name: 'B' } }, chars: {
    a: { owned: { tee: 1, specs: 1, hoodie_red: 2, cat_gold: 1, bg_galaxy: 1, tee_skull: 1 }, crates: 3, shards: 5, look: { ...L2.DEFAULT_LOOK, glasses: 'specs', bg: 'bg_galaxy', top: 'hoodie_red' }, winsDone: 2, streakKey: 'k', opened: 4 },
    b: { owned: { tee: 1 }, crates: 0, shards: 0, look: { ...L2.DEFAULT_LOOK }, winsDone: 0, streakKey: null, opened: 0 } } };
  CH.ensure(old, () => 0); const ma = old.chars.a;
  assert(ma.v3 && ma.crates === 3 && ma.winsDone === 2 && ma.opened === 4 && ma.streakKey === 'k'); ok('crates and progress stay after the move to 3D');
  assert(ma.owned.C_glass_glass1 && ma.owned['M_top_hoodie_LS.cozy_winter'] && ma.owned['F_top_hoodie_LS.warm_autumn'] && ma.owned.bg_galaxy); ok('matching items carry over (glasses, hoodies, stage colours)');
  assert(ma.shards === 5 + C.COST.legendary + C.COST.legendary); ok('items with no 3D match come back as shards');
  assert(ma.legacy.owned.cat_gold && ma.look2d.glasses === 'specs' && ma.look.glasses === 'C_glass_glass1' && ma.look.bg === 'bg_galaxy' && ma.look.top === 'M_top_hoodie_LS.cozy_winter'); ok('old items and look are kept (nothing deleted) and the outfit carries over');
  const before = JSON.stringify(old.chars); CH.ensure(old, () => 0); assert(JSON.stringify(old.chars) === before); ok('the move only happens once');
  assert(CH.cleanLook(ma.look, ma.owned).look); ok('the moved look is valid');

  console.log('Live room');
  const app = createApp({ store: fileStore(fs.mkdtempSync(path.join(os.tmpdir(), 'duo-chars-'))) });
  const port = await app.start(0, '127.0.0.1');
  const A = new Phone(port), B = new Phone(port);
  await A.connect(); await B.connect();
  await A.send({ t: 'create', name: 'Marc', emoji: '🦊', color: '#ff8a7a' });
  await B.send({ t: 'join', code: A.code, name: 'Kit', emoji: '🌸', color: '#b79cff' });
  assert(A.room.chars.crates === 2 && A.room.chars.look.top === 'M_top_tshirt1.base' && B.room.chars.look.g === 'F'); ok('a room starts with 2 crates each and a basic outfit');
  const locked = C.ITEMS.find((i) => !i.free && i.slot === 'glasses');
  await A.send({ t: 'char.save', look: { ...A.room.chars.look, glasses: locked.id } }); assert(/don’t own/.test(A.errs.pop()) && !A.room.chars.look.glasses); ok("you can't wear something you don't own");
  await A.send({ t: 'char.save', look: { g: 'M', skin: '5', face: '2', eyes: '3', hair: 'M_hair_hair7', hairColor: 'b5332e' } });
  assert(A.room.chars.look.hair === 'M_hair_hair7' && B.room.chars.partnerLook.hair === 'M_hair_hair7' && B.room.chars.partnerLook.skin === '5'); ok('base look is free and your partner sees it live');
  await A.send({ t: 'char.save', look: { ...A.room.chars.look, skin: '<script>', hair: 'F_hair_bun1' } }); assert(A.room.chars.look.skin === C.DEFAULT.M.skin && A.room.chars.look.hair === C.DEFAULT.M.hair); ok('bad base values fall back to defaults');
  await A.send({ t: 'char.open' }); await A.send({ t: 'char.open' });
  assert(A.got.length === 2 && A.room.chars.crates === 0 && A.got.every((g) => C.BY_ID[g.id] && !C.BY_ID[g.id].free)); ok('opening crates gives real items and uses them up');
  await A.send({ t: 'char.open' }); assert(/No crates/.test(A.errs.pop())); ok('no crates, no opening');
  const g0 = C.BY_ID[A.got[0].id];
  await A.send({ t: 'char.save', look: { ...A.room.chars.look, [g0.slot]: g0.id } }); assert(A.room.chars.look[g0.slot] === g0.id && B.room.chars.partnerLook[g0.slot] === g0.id); ok('you can wear what you won');
  await B.send({ t: 'char.buy', id: locked.id }); assert(/shards/.test(B.errs.pop())); ok('buying needs enough shards');
  console.log('Duplicates');
  const c = { owned: {}, crates: 40, shards: 0, opened: 0, look: { g: 'F' } }; const orig = CH.rollRarity;
  for (let i = 0; i < 40; i++) CH.open(c);
  const dups = Object.values(c.owned).reduce((s, v) => s + v - 1, 0) - 0;
  assert(c.crates === 0 && c.shards > 0 && dups > 0); ok('duplicates turn into shards');
  assert(Object.keys(c.owned).every((id) => C.fits(C.BY_ID[id], 'F'))); ok('crates drop items that fit your body type');
  console.log('Drawing');
  let r = await get(port, '/api/char.svg?hair=bun&hat=cat_gold&glasses=eyepatch&bg=bg_galaxy');
  assert(r.status === 200 && r.type === 'image/svg+xml' && r.body.startsWith('<svg') && !/<script/i.test(r.body)); ok('the old 2D look is still drawn on our server (no-WebGL fallback)');
  r = await get(port, '/api/char.svg?skin=%3Cscript%3E&top=%22%3E'); assert(r.status === 200 && !r.body.includes('<script')); ok('junk values are ignored when drawing');
  console.log('\n' + passed + ' passed'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
