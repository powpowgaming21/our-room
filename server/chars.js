'use strict';
// Little characters + crates. Everything is decided here; the phone only asks.
// Crates come from: each couple level-up (both of you), every 5 games you win, and every 7-day daily streak.
const crypto = require('crypto');
const L2 = require('../public/chars');  // old 2D wardrobe: kept for the no-WebGL fallback and for migrating old items
const C = require('../public/chars3d'); // 3D wardrobe (Studio Polyport models)
const STARTER_CRATES = 2;
const WIN_STEP = 5, STREAK_STEP = 7;
const other = (s) => (s === 'a' ? 'b' : 'a');

function blank(wins, s) { return { owned: {}, crates: STARTER_CRATES, shards: 0, look: { ...C.DEFAULT[s === 'b' ? 'F' : 'M'] }, look2d: { ...L2.DEFAULT_LOOK }, v3: 1, winsDone: Math.floor((wins || 0) / WIN_STEP), streakKey: null, opened: 0 }; }
// one-time move from the 2D characters to 3D: additive (the old items and look are kept under legacy/look2d),
// matching items carry over, the rest come back as shards at their shop price, crates and progress stay.
function migrate(c, s) {
  if (c.v3) return false;
  const oldOwned = c.owned || {}; const owned = {}; let refund = 0;
  for (const [id, n] of Object.entries(oldOwned)) {
    const it = L2.BY_ID[id]; if (!it || it.free) continue;
    const to = C.MIGRATE[id];
    if (to) to.forEach((x) => { owned[x] = 1; }); else refund += C.COST[it.r] || 0;
  }
  c.legacy = { owned: oldOwned, look: c.look || null, refund };
  c.look2d = c.look ? { ...c.look } : { ...L2.DEFAULT_LOOK };
  const g = s === 'b' ? 'F' : 'M'; const look = { ...C.DEFAULT[g] };
  const old = c.look || {};
  const keep = (slot, id) => { const to = id && C.MIGRATE[id]; if (to) { const t = to.map((x) => C.BY_ID[x]).find((it) => it && C.fits(it, g)); if (t) look[slot] = t.id; } };
  keep('glasses', old.glasses); keep('beard', g === 'M' ? old.extra : null); keep('bg', old.bg); keep('top', old.top);
  c.owned = owned; c.shards = (c.shards || 0) + refund; c.look = look; c.v3 = 1;
  return true;
}
// first time a room sees this feature: everyone gets starter crates, and old wins don't flood them with crates
function ensure(room, winsOf) {
  if (!room.chars) room.chars = {};
  for (const s of ['a', 'b']) {
    if (room.members[s] && !room.chars[s]) room.chars[s] = blank(winsOf ? winsOf(s) : 0, s);
    else if (room.chars[s] && !room.chars[s].v3) migrate(room.chars[s], s);
  }
  return room.chars;
}
// called after every accepted action: grants crates for new milestones; returns true if anything changed
function tick(room, { level, wins, streak, day }) {
  const ch = ensure(room, wins); let changed = false;
  if (room.charLevel == null) room.charLevel = level;
  if (level > room.charLevel) { for (const s of ['a', 'b']) if (ch[s]) ch[s].crates += level - room.charLevel; room.charLevel = level; changed = true; }
  for (const s of ['a', 'b']) {
    const c = ch[s]; if (!c) continue;
    const w = Math.floor(wins(s) / WIN_STEP);
    if (w > c.winsDone) { c.crates += w - c.winsDone; c.winsDone = w; changed = true; }
  }
  if (streak > 0 && streak % STREAK_STEP === 0) {
    const key = day + ':' + streak;
    for (const s of ['a', 'b']) { const c = ch[s]; if (c && c.streakKey !== key) { c.streakKey = key; c.crates++; changed = true; } }
  }
  return changed;
}
function rollRarity() {
  const tot = C.RARITIES.reduce((n, r) => n + r.w, 0); let x = crypto.randomInt(tot * 10) / 10;
  for (const r of C.RARITIES) { if (x < r.w) return r.k; x -= r.w; }
  return 'common';
}
function open(c) {
  const r = module.exports.rollRarity(); const g = (c.look && c.look.g) === 'F' ? 'F' : 'M';
  let pool = C.ITEMS.filter((i) => i.r === r && !i.free && C.fits(i, g));
  if (!pool.length) pool = C.ITEMS.filter((i) => i.r === r && !i.free);
  const it = pool[crypto.randomInt(pool.length)];
  c.crates--; c.opened++;
  const dup = !!c.owned[it.id];
  c.owned[it.id] = (c.owned[it.id] || 0) + 1;
  let shards = 0; if (dup) { shards = C.SHARDS[r]; c.shards += shards; }
  return { id: it.id, r, dup, shards };
}
function cleanLook(look, owned) {
  const L = look || {}; const g = L.g === 'F' ? 'F' : 'M'; const D = C.DEFAULT[g]; const out = { g };
  for (const k of ['skin', 'face', 'eyes', 'hairColor', 'hair']) out[k] = C.hasBase(k, String(L[k] == null ? '' : L[k]), g) ? String(L[k]) : D[k];
  out.browColor = C.hasBase('hairColor', String(L.browColor == null ? '' : L.browColor), g) ? String(L.browColor) : out.hairColor; // eyebrow colour; older looks without it match their hair
  for (const [slot] of C.SLOTS) {
    const id = L[slot]; const it = id ? C.BY_ID[id] : null;
    if (id && (!it || it.slot !== slot)) return { err: 'That item doesn’t fit there' };
    if (it && !C.fits(it, g)) return { err: it.name + ' doesn’t fit this body type' };
    if (it && !it.free && owned && !owned[id]) return { err: 'You don’t own ' + it.name + ' yet' };
    out[slot] = it ? id : null;
  }
  for (const s of ['top', 'bot', 'shoes']) if (!out[s]) out[s] = D[s];
  return { look: out };
}
function handle(room, slot, msg, ctx) {
  const ch = ensure(room, ctx.wins); const c = ch[slot];
  if (msg.t === 'char.open') {
    if (c.crates < 1) return { e: 'No crates yet. Level up, win games or keep a streak to earn one 🎁' };
    return { got: open(c) };
  }
  if (msg.t === 'char.buy') {
    const it = C.BY_ID[String(msg.id || '')]; if (!it || it.free) return { e: 'That item isn’t for sale' };
    if (c.owned[it.id]) return { e: 'You already have it' };
    const cost = C.COST[it.r]; if (c.shards < cost) return { e: 'You need ' + cost + ' shards for that' };
    c.shards -= cost; c.owned[it.id] = 1; return { bought: it.id };
  }
  if (msg.t === 'char.save') {
    const res = cleanLook(msg.look, c.owned); if (res.err) return { e: res.err };
    c.look = res.look; return {};
  }
  return { e: 'Unknown action' };
}
function view(room, slot) {
  const ch = room.chars || {}; const c = ch[slot]; const p = ch[other(slot)];
  if (!c) return null;
  return { crates: c.crates, shards: c.shards, owned: c.owned, look: c.look, partnerLook: p ? p.look : null, look2d: c.look2d || null, partnerLook2d: p ? p.look2d || null : null, refunded: c.legacy ? c.legacy.refund : 0 };
}

function clean2d(L) {
  const out = {}; const D = L2.DEFAULT_LOOK;
  for (const k of ['skin', 'hair', 'hairColor', 'eyes', 'brows', 'mouth']) out[k] = L2.hasBase(k, L[k]) ? L[k] : D[k];
  for (const [slot] of L2.SLOTS) { const it = L[slot] && L2.BY_ID[L[slot]]; out[slot] = it && it.slot === slot ? it.id : null; }
  if (!out.top) out.top = 'tee';
  return out;
}
// ---------- drawing: DiceBear avataaars, bundled (no outside calls) ----------
let DB = null;
async function dice() {
  if (!DB) { const [core, av] = await Promise.all([import('@dicebear/core'), import('@dicebear/avataaars')]); DB = { createAvatar: core.createAvatar, style: av }; }
  return DB;
}
const svgCache = new Map();
async function svgFor(params) {
  const raw = {}; for (const k of ['skin', 'hair', 'hairColor', 'eyes', 'brows', 'mouth', 'top', 'hat', 'glasses', 'extra', 'bg']) raw[k] = params.get(k) || null;
  const L = clean2d(raw);
  const key = JSON.stringify(L);
  if (svgCache.has(key)) return svgCache.get(key);
  const { createAvatar, style } = await dice();
  const top = L2.BY_ID[L.top].art, hat = L.hat && L2.BY_ID[L.hat].art, gl = L.glasses && L2.BY_ID[L.glasses].art, ex = L.extra && L2.BY_ID[L.extra].art, bg = L.bg && L2.BY_ID[L.bg].art;
  const o = {
    seed: 'our-room', skinColor: [L.skin], top: [hat ? hat.t : L.hair], hairColor: [L.hairColor], hatColor: [hat ? hat.hc : '262e33'],
    eyes: [L.eyes], eyebrows: [L.brows], mouth: [L.mouth], nose: ['default'],
    clothing: [top.c], clothesColor: [top.cc], clothingGraphic: [top.g || 'pizza'], topProbability: 100,
    accessories: [gl ? gl.a : 'round'], accessoriesColor: [gl ? gl.ac : '262e33'], accessoriesProbability: gl ? 100 : 0,
    facialHair: [ex ? ex.f : 'beardLight'], facialHairColor: [ex ? ex.fc : '2c1b18'], facialHairProbability: ex ? 100 : 0,
  };
  if (bg) { o.backgroundColor = bg.b; if (bg.b.length > 1) { o.backgroundType = ['gradientLinear']; o.backgroundRotation = [135]; } }
  const svg = createAvatar(style, o).toString();
  if (svgCache.size > 400) svgCache.delete(svgCache.keys().next().value);
  svgCache.set(key, svg);
  return svg;
}
module.exports = { ensure, tick, handle, view, open, rollRarity, cleanLook, migrate, svgFor, STARTER_CRATES, WIN_STEP, STREAK_STEP };
