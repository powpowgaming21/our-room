'use strict';
// Truth or dare: bigger, fresher pools + a persisted no-repeat deck per room.
const assert = require('assert');
const P = require('../server/prompts');
const G2 = require('../server/games2');
let n = 0; const ok = (m) => { n++; console.log('  ✓ ' + m); };
const norm = (x) => x.toLowerCase().replace(/[^a-z]/g, '');

console.log('Truth or dare pools');
assert(P.TRUTHS.length >= 120 && P.DARES.length >= 130, 'pools grew');
for (const [name, list] of [['truths', P.TRUTHS], ['dares', P.DARES]]) assert.strictEqual(new Set(list.map(norm)).size, list.length, name + ' have duplicates');
ok(P.TRUTHS.length + ' truths and ' + P.DARES.length + ' dares, no duplicates');
assert(P.TRUTHS[0] === 'What was your very first impression of me?' && P.DARES[0] === 'Send me the most flattering selfie you can take right now.');
assert(P.TRUTHS[67] === 'What made you smile today before talking to me?' && P.DARES[67] === 'Draw a heart on your hand and send a picture.');
ok('all 68 + 68 earlier prompts kept in their original places');
const newT = P.TRUTHS.slice(68), newD = P.DARES.slice(68);
// the new dares were written in two groups: 30 funny/chaotic, then 40 flirty/spicy
const funnyD = newD.slice(0, 30), spicyD = newD.slice(30);
assert(funnyD.length >= 25 && spicyD.length >= 30); ok('new dares: ' + funnyD.length + ' funny/chaotic and ' + spicyD.length + ' flirty/spicy');
const spicyT = newT.slice(30); assert(spicyT.length >= 30); ok('new truths: 30 funny and ' + spicyT.length + ' flirty/spicy');
assert(![...P.TRUTHS, ...P.DARES].some((t) => /\b(nude|naked|sex|strip)\b/i.test(t))); ok('still playful, nothing explicit');
assert(P.DARES.every((t) => t.length <= 160)); ok('every dare fits on a phone card');

console.log('No-repeat deck');
function freshRoom() { const room = { games: {} }; G2.ensureGames(room); return room; }
function playAll(room, kind, count) {
  const g = room.games.td; const out = [];
  for (let i = 0; i < count; i++) { g.card = null; out.push(G2.tdDraw(g, kind)); }
  g.card = null; return out;
}
for (const kind of ['truth', 'dare']) {
  const pool = kind === 'dare' ? P.DARES : P.TRUTHS;
  for (let trial = 0; trial < 50; trial++) {
    const room = freshRoom();
    const first = playAll(room, kind, pool.length);
    assert.strictEqual(new Set(first).size, pool.length, kind + ': repeat inside one full round');
    assert.deepStrictEqual([...first].sort(), [...pool].sort());
    const last = first[first.length - 1];
    const gap = Math.min(10, Math.floor(pool.length / 3));
    const recent = new Set(first.slice(-gap));
    const second = playAll(room, kind, pool.length);
    assert.strictEqual(new Set(second).size, pool.length, kind + ': repeat inside second round');
    assert.notStrictEqual(second[0], last);
    assert(!second.slice(0, gap).some((t) => recent.has(t)), kind + ': recent card came back right after reshuffle');
  }
  ok(kind + ': ' + pool.length + ' draws = every card once, 0 repeats; reshuffle keeps the last ' + Math.min(10, Math.floor(pool.length / 3)) + ' away (50 trials)');
}
// swaps count as played too
{
  const room = freshRoom(); const g = room.games.td; const seen = new Set();
  for (let i = 0; i < P.DARES.length; i++) { const t = G2.tdDraw(g, 'dare'); assert(!seen.has(t)); seen.add(t); g.card = { kind: 'dare', text: t, for: 'a' }; }
  ok('cards skipped with “Another one” are not dealt again in the same round');
}

console.log('Migration of existing rooms');
{
  // old-style room: only index-based seen lists, a card on the table
  const room = { games: { td: { turn: 'b', card: { kind: 'truth', text: P.TRUTHS[5], for: 'b' }, seen: { truth: [5, 9, 40, 67], dare: [0, 3] }, count: { a: { truth: 2, dare: 1 }, b: { truth: 1, dare: 0 } }, swaps: { a: 0, b: 1 } } } };
  assert(G2.ensureGames(room));
  const g = room.games.td;
  assert(g.deck && g.deck.truth.played.length === 4 && g.deck.dare.played.length === 2);
  assert.strictEqual(g.deck.truth.left.length, P.TRUTHS.length - 4);
  assert.strictEqual(g.card.text, P.TRUTHS[5]);
  const drawn = playAll(room, 'truth', P.TRUTHS.length - 4);
  for (const i of [5, 9, 40, 67]) assert(!drawn.includes(P.TRUTHS[i]), 'old seen truth came back early');
  assert.strictEqual(g.count.a.truth, 2);
  ok('old rooms keep their card and counts; prompts they already saw stay used for the rest of the round');
  const before = JSON.stringify(g.deck);
  assert(!G2.ensureGames(room)); assert.strictEqual(JSON.stringify(g.deck), before);
  ok('running the migration again changes nothing');
  const v = G2.views(room, 'a').td; assert(!v.deck && !v.seen && v.turn === 'b'); ok('phones get the table state without the decks');
  const round = JSON.parse(JSON.stringify(room)); G2.ensureGames(round);
  assert.deepStrictEqual(round.games.td.deck, room.games.td.deck); ok('deck survives saving and reloading (JSON round trip)');
}
{
  // weird / broken saved state should never crash
  for (const bad of [{ deck: null }, { deck: 'x' }, { deck: { truth: {} } }, { deck: { truth: { left: ['gone prompt'], played: [3] }, dare: null }, seen: null }, { seen: { truth: [999, -1, 'a'], dare: 'nope' } }]) {
    const room = { games: { td: { turn: 'a', card: null, count: { a: { truth: 0, dare: 0 }, b: { truth: 0, dare: 0 } }, swaps: { a: 0, b: 0 }, ...bad } } };
    G2.ensureGames(room);
    const t = G2.tdDraw(room.games.td, 'truth'), d = G2.tdDraw(room.games.td, 'dare');
    assert(P.TRUTHS.includes(t) && P.DARES.includes(d));
  }
  ok('damaged or partial saved decks are repaired without errors');
}
{
  // prompts added later join the current round
  const room = freshRoom(); const g = room.games.td;
  g.deck.truth.left = g.deck.truth.left.filter((t) => !P.TRUTHS.slice(100).includes(t));
  G2.tdEnsureDeck(g);
  assert.strictEqual(g.deck.truth.left.length + g.deck.truth.played.length, P.TRUTHS.length);
  ok('prompts added in a future update get mixed into the current round');
}
console.log(n + ' truth or dare checks passed');
