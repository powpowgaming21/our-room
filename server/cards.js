'use strict';
// Cute animal cards + the couple's level. State lives on the room (saved with the room in Postgres).
// Points and XP only come from real, finished actions the server already accepted, and every source has a daily cap.
const crypto = require('crypto');
const { RARITIES, ANIMALS, BY_ID } = require('../public/animals');
const { etDate } = require('./games');

const other = (s) => (s === 'a' ? 'b' : 'a');
const PTS_PER_PULL = 10;      // card points needed for one pull
const EARNED_PULLS_DAY = 6;   // pulls you can earn from points per person per day (free daily + level-up bonuses are extra)
const PITY = 10;              // every 10th pull is Rare or better
const STARTER_PULLS = 3;
const GIFT_DAY = 5;
// per person per day: xp each, card points each, daily cap, minimum gap between counted actions
const SOURCES = {
  chat:     { xp: 2,  pts: 1, cap: 50, gap: 4000,  label: 'Chatting' },
  heart:    { xp: 1,  pts: 0, cap: 15, gap: 30000, label: 'Hearts' },
  daily:    { xp: 15, pts: 5, cap: 1,  gap: 0,     label: 'Daily question' },
  dailyBoth:{ xp: 10, pts: 2, cap: 1,  gap: 0,     label: 'Both answered' },
  game:     { xp: 10, pts: 4, cap: 25, gap: 0,     label: 'Games' },
  cozy:     { xp: 3,  pts: 1, cap: 12, gap: 20000, label: 'Surprises, notes & pet' },
};
const TITLES = ['New in town', 'Pen pals', 'Crushing', 'Sweethearts', 'Lovebirds', 'Cuddle buddies', 'Two peas', 'Soulmates', 'Star-crossed', 'Forever & always'];
const xpFor = (L) => 100 * L; // XP to go from level L to L+1
function levelOf(xp) { let L = 1, left = xp; while (left >= xpFor(L)) { left -= xpFor(L); L++; } return { level: L, into: left, need: xpFor(L) }; }
const titleOf = (L) => TITLES[Math.min(TITLES.length - 1, L - 1)];
// gentle: +0.3% epic and +0.1% legendary per level above 1, at most epic 14% / legendary 4%, taken from common
function odds(level) {
  const up = Math.max(0, level - 1);
  const leg = Math.min(4, 2 + 0.1 * up), epic = Math.min(14, 9 + 0.3 * up);
  const rare = 27; return { common: +(100 - rare - epic - leg).toFixed(1), rare, epic: +epic.toFixed(1), legendary: +leg.toFixed(1) };
}

function blank() { return { owned: {}, pulls: STARTER_PULLS, pts: 0, freeDay: null, total: 0, sincePity: 0, firstAt: {}, gifts: { day: null, n: 0 } }; }
function ensure(room) {
  if (!room.cards) room.cards = { a: blank(), b: blank() };
  if (!room.lvl) room.lvl = { xp: 0, seen: { a: 1, b: 1 }, day: null, used: { a: {}, b: {} }, last: { a: {}, b: {} }, earnedPulls: { a: 0, b: 0 }, recent: [] };
  return room;
}
function rollDay(room, t) {
  const d = etDate(t); const L = room.lvl;
  if (L.day !== d) { L.day = d; L.used = { a: {}, b: {} }; L.earnedPulls = { a: 0, b: 0 }; }
}
function addXp(room, n) {
  const before = levelOf(room.lvl.xp).level;
  room.lvl.xp += n;
  const after = levelOf(room.lvl.xp).level;
  if (after > before) { for (const s of ['a', 'b']) room.cards[s].pulls += after - before; room.lvl.lastUp = { level: after, at: Date.now() }; }
  return after - before;
}
function addPts(room, slot, n) {
  const c = room.cards[slot]; c.pts += n;
  while (c.pts >= PTS_PER_PULL && room.lvl.earnedPulls[slot] < EARNED_PULLS_DAY) { c.pts -= PTS_PER_PULL; c.pulls++; room.lvl.earnedPulls[slot]++; }
  if (room.lvl.earnedPulls[slot] >= EARNED_PULLS_DAY) c.pts = Math.min(c.pts, PTS_PER_PULL - 1);
}
// count one real action; returns true when it counted (not capped / too soon)
function earn(room, slot, src, t, ref) {
  ensure(room); rollDay(room, t);
  const s = SOURCES[src]; if (!s) return false;
  const L = room.lvl; const used = L.used[slot];
  if ((used[src] || 0) >= s.cap) return false;
  if (s.gap && t - (L.last[slot][src] || 0) < s.gap) return false;
  used[src] = (used[src] || 0) + 1; L.last[slot][src] = t;
  addXp(room, s.xp); if (s.pts) addPts(room, slot, s.pts);
  if (ref) { L.recent.push({ ref, slot, src, t }); if (L.recent.length > 60) L.recent.shift(); }
  return true;
}
// a chat message that earned something and is unsent within 10 minutes gives it back (no send/unsend farming)
function revoke(room, slot, ref, t) {
  ensure(room); const L = room.lvl; const i = L.recent.findIndex((x) => x.ref === ref && x.slot === slot);
  if (i < 0) return; const it = L.recent[i]; L.recent.splice(i, 1);
  if (t - it.t > 10 * 60e3) return;
  const s = SOURCES[it.src]; L.xp = Math.max(levelXpFloor(L.xp), L.xp - s.xp); // never drops you a level
  const c = room.cards[slot]; c.pts = Math.max(0, c.pts - s.pts);
}
function levelXpFloor(xp) { const { into } = levelOf(xp); return xp - into; }

function rollRarity(level, forceRare) {
  const o = odds(level); const keys = ['common', 'rare', 'epic', 'legendary'];
  let pool = keys.map((k) => [k, o[k]]); if (forceRare) pool = pool.filter(([k]) => k !== 'common');
  const tot = pool.reduce((n, [, w]) => n + w, 0); let x = (crypto.randomInt(1e9) / 1e9) * tot;
  for (const [k, w] of pool) { if ((x -= w) < 0) return k; }
  return pool[pool.length - 1][0];
}
function pull(room, slot, t) {
  const c = room.cards[slot]; const level = levelOf(room.lvl.xp).level;
  const forced = c.sincePity >= PITY - 1;
  const r = module.exports.rollRarity(level, forced); // looked up on exports so a test can force a rarity
  const list = ANIMALS.filter((a) => a.r === r); const a = list[crypto.randomInt(list.length)];
  const isNew = !c.owned[a.id];
  c.owned[a.id] = (c.owned[a.id] || 0) + 1; c.total++;
  if (isNew) c.firstAt[a.id] = t;
  c.sincePity = r === 'common' ? c.sincePity + 1 : 0;
  return { id: a.id, r, isNew, count: c.owned[a.id] };
}

// actions from the phone: cards.open, cards.free, cards.gift, lvl.seen
function handle(room, slot, msg, t) {
  ensure(room); rollDay(room, t);
  const c = room.cards[slot];
  if (msg.t === 'cards.free') {
    if (c.freeDay === room.lvl.day) return { e: 'You already got today’s free card. Come back tomorrow 🌙' };
    c.freeDay = room.lvl.day; const got = pull(room, slot, t); got.free = true; return { got };
  }
  if (msg.t === 'cards.open') {
    if (c.pulls <= 0) return { e: 'No card packs yet. Chat, play and answer the daily question to earn more 💞' };
    c.pulls--; return { got: pull(room, slot, t) };
  }
  if (msg.t === 'cards.gift') { // give a spare copy (duplicate) to your partner
    const id = String(msg.id || ''); if (!BY_ID[id]) return { e: 'That card isn’t real' };
    if ((c.owned[id] || 0) < 2) return { e: 'You can only gift a duplicate' };
    if (c.gifts.day !== room.lvl.day) c.gifts = { day: room.lvl.day, n: 0 };
    if (c.gifts.n >= GIFT_DAY) return { e: 'You can gift ' + GIFT_DAY + ' cards a day' };
    c.gifts.n++; c.owned[id]--;
    const o = room.cards[other(slot)]; const isNew = !o.owned[id]; o.owned[id] = (o.owned[id] || 0) + 1; if (isNew) o.firstAt[id] = t;
    o.giftIn = { id, at: t, isNew };
    return { gift: { id } };
  }
  if (msg.t === 'cards.giftseen') { c.giftIn = null; return {}; }
  if (msg.t === 'lvl.seen') { room.lvl.seen[slot] = Math.max(room.lvl.seen[slot] || 1, levelOf(room.lvl.xp).level); return {}; }
  return { e: 'Unknown action' };
}
const PREFIX = { cards: 1, lvl: 1 };

function view(room, slot, t) {
  ensure(room); rollDay(room, t);
  const L = room.lvl; const lv = levelOf(L.xp); const c = room.cards[slot]; const o = room.cards[other(slot)];
  const today = {}; for (const k of Object.keys(SOURCES)) today[k] = { used: L.used[slot][k] || 0, cap: SOURCES[k].cap };
  return {
    lvl: { xp: L.xp, level: lv.level, into: lv.into, need: lv.need, title: titleOf(lv.level), seen: L.seen[slot] || 1, odds: odds(lv.level), today },
    cards: {
      mine: c.owned, partner: o.owned, pulls: c.pulls, pts: c.pts, ptsPer: PTS_PER_PULL,
      freeReady: c.freeDay !== L.day, earnedToday: L.earnedPulls[slot], earnedCap: EARNED_PULLS_DAY,
      pity: PITY - 1 - c.sincePity, total: c.total, giftsLeft: GIFT_DAY - (c.gifts.day === L.day ? c.gifts.n : 0),
      giftIn: c.giftIn || null,
    },
  };
}

// a number that goes up whenever any game round finishes (wins, draws, reveals, guesses)
function playSig(room) {
  const g = room.games || {}; let n = 0;
  const sc = (x) => (x ? (x.a || 0) + (x.b || 0) + (x.d || 0) + (x.t || 0) : 0);
  for (const k of ['ttt', 'c4', 'rps', 'q21', 'wd', 'hm', 'mm', 'bs', 'db', 'ck', 'uno', 'er', 'bingo']) n += sc(g[k] && g[k].score);
  if (g.wyr) n += g.wyr.total || 0; if (g.ml) n += g.ml.total || 0;
  if (g.dg) n += sc(g.dg.score); if (g.tv) n += sc(g.tv.asked);
  if (g.td) n += ['a', 'b'].reduce((s, k) => s + ((g.td.count[k] || {}).truth || 0) + ((g.td.count[k] || {}).dare || 0), 0);
  if (g.tt) n += sc(g.tt.fooled) + sc(g.tt.caught);
  return n;
}

module.exports = { ensure, earn, revoke, handle, view, playSig, levelOf, odds, PREFIX, SOURCES, PTS_PER_PULL, EARNED_PULLS_DAY, PITY, STARTER_PULLS, xpFor, titleOf, rollRarity };
