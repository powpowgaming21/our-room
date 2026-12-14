'use strict';
// Little characters + crates. Everything is decided here; the phone only asks.
// Crates come from: each couple level-up (both of you), every 5 games you win, and every 7-day daily streak.
const crypto = require('crypto');
const C = require('../public/chars');
const STARTER_CRATES = 2;
const WIN_STEP = 5, STREAK_STEP = 7;
const other = (s) => (s === 'a' ? 'b' : 'a');

function blank(wins) { return { owned: { tee: 1 }, crates: STARTER_CRATES, shards: 0, look: { ...C.DEFAULT_LOOK }, winsDone: Math.floor((wins || 0) / WIN_STEP), streakKey: null, opened: 0 }; }
// first time a room sees this feature: everyone gets starter crates, and old wins don't flood them with crates
function ensure(room, winsOf) {
  if (!room.chars) room.chars = {};
  for (const s of ['a', 'b']) if (room.members[s] && !room.chars[s]) room.chars[s] = blank(winsOf ? winsOf(s) : 0);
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
  const r = module.exports.rollRarity();
  const pool = C.ITEMS.filter((i) => i.r === r && !i.free);
  const it = pool[crypto.randomInt(pool.length)];
  c.crates--; c.opened++;
  const dup = !!c.owned[it.id];
  c.owned[it.id] = (c.owned[it.id] || 0) + 1;
  let shards = 0; if (dup) { shards = C.SHARDS[r]; c.shards += shards; }
  return { id: it.id, r, dup, shards };
}
function cleanLook(look, owned) {
  const L = look || {}; const out = {};
  out.skin = C.hasBase('skin', L.skin) ? L.skin : C.DEFAULT_LOOK.skin;
  out.hair = C.hasBase('hair', L.hair) ? L.hair : C.DEFAULT_LOOK.hair;
  out.hairColor = C.hasBase('hairColor', L.hairColor) ? L.hairColor : C.DEFAULT_LOOK.hairColor;
  out.eyes = C.hasBase('eyes', L.eyes) ? L.eyes : C.DEFAULT_LOOK.eyes;
  out.brows = C.hasBase('brows', L.brows) ? L.brows : C.DEFAULT_LOOK.brows;
  out.mouth = C.hasBase('mouth', L.mouth) ? L.mouth : C.DEFAULT_LOOK.mouth;
  for (const [slot] of C.SLOTS) {
    const id = L[slot]; const it = id ? C.BY_ID[id] : null;
    if (id && (!it || it.slot !== slot)) return { err: 'That item doesn’t fit there' };
    if (it && !it.free && owned && !owned[id]) return { err: 'You don’t own ' + it.name + ' yet' };
    out[slot] = it ? id : null;
  }
  if (!out.top) out.top = 'tee';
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
  return { crates: c.crates, shards: c.shards, owned: c.owned, look: c.look, partnerLook: p ? p.look : null };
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
  const L = cleanLook(raw, null).look || { ...C.DEFAULT_LOOK };
  const key = JSON.stringify(L);
  if (svgCache.has(key)) return svgCache.get(key);
  const { createAvatar, style } = await dice();
  const top = C.BY_ID[L.top].art, hat = L.hat && C.BY_ID[L.hat].art, gl = L.glasses && C.BY_ID[L.glasses].art, ex = L.extra && C.BY_ID[L.extra].art, bg = L.bg && C.BY_ID[L.bg].art;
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
module.exports = { ensure, tick, handle, view, open, rollRarity, cleanLook, svgFor, STARTER_CRATES, WIN_STEP, STREAK_STEP };
