'use strict';
// The second batch of games. Same pattern as games.js: state lives on room.games, every rule runs here,
// and each *View() hides whatever the other phone must not see yet.
const P = require('./prompts');

const other = (s) => (s === 'a' ? 'b' : 'a');
const clamp = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sc3 = () => ({ a: 0, b: 0, d: 0 });
// pick an index we have not used recently; resets once everything has been seen
function fresh(len, seen) {
  let pool = [...Array(len).keys()].filter((i) => !seen.includes(i));
  if (!pool.length) { seen.length = 0; pool = [...Array(len).keys()]; }
  const i = pick(pool); seen.push(i); return i;
}

// ================= Wordle duel =================
const WD_MAX = 6;
function newWd(round, score, seen) {
  seen = seen || []; const i = fresh(P.WORDS5.length, seen);
  return { round, word: P.WORDS5[i], seen, guesses: { a: [], b: [] }, done: { a: false, b: false }, result: null, score };
}
function wdScore(guess, word) {
  const res = Array(5).fill('b'); const left = {};
  for (let i = 0; i < 5; i++) { if (guess[i] === word[i]) res[i] = 'g'; else left[word[i]] = (left[word[i]] || 0) + 1; }
  for (let i = 0; i < 5; i++) if (res[i] !== 'g' && left[guess[i]]) { res[i] = 'y'; left[guess[i]]--; }
  return res.join('');
}
function wd(room, slot, msg) {
  const g = room.games.wd;
  if (msg.t === 'wd.next') { if (g.result) room.games.wd = newWd(g.round + 1, g.score, g.seen); return null; }
  if (msg.t !== 'wd.guess') return 'Unknown action';
  if (g.result) return 'This round is over';
  if (g.done[slot]) return 'You are done this round. Waiting for your partner';
  const w = String(msg.word || '').toLowerCase().replace(/[^a-z]/g, '');
  if (w.length !== 5) return 'Guesses need 5 letters';
  const pat = wdScore(w, g.word);
  g.guesses[slot].push({ w, p: pat });
  if (pat === 'ggggg' || g.guesses[slot].length >= WD_MAX) g.done[slot] = true;
  if (g.done.a && g.done.b) {
    const n = (s) => { const gs = g.guesses[s]; return gs.length && gs[gs.length - 1].p === 'ggggg' ? gs.length : 99; };
    const na = n('a'), nb = n('b');
    g.result = na === nb ? 'd' : na < nb ? 'a' : 'b';
    g.score[g.result]++;
  }
  return null;
}
function wdView(room, slot) {
  const g = room.games.wd; const p = other(slot); const over = !!g.result;
  return {
    round: g.round, max: WD_MAX, mine: g.guesses[slot], myDone: g.done[slot], partnerDone: g.done[p],
    // partner's colours only (never their letters) until the round is over
    partner: g.guesses[p].map((x) => (over ? x : { w: null, p: x.p })),
    word: over ? g.word : null, result: g.result, score: g.score,
  };
}

// ================= Hangman =================
const HM_MAX = 6;
function newHm(setter, round, score) { return { round, setter, phase: 'setup', secret: '', guessed: [], wrong: 0, outcome: null, score }; }
function hmSolved(g) { return [...g.secret].every((ch) => !/[a-z]/.test(ch) || g.guessed.includes(ch)); }
function hm(room, slot, msg) {
  const g = room.games.hm; const guesser = other(g.setter);
  switch (msg.t) {
    case 'hm.set': {
      if (slot !== g.setter || g.phase !== 'setup') return 'Not now';
      const s = clamp(msg.text, 30).toLowerCase().replace(/[^a-z' -]/g, '');
      if ((s.match(/[a-z]/g) || []).length < 2) return 'Use at least 2 letters (a–z)';
      g.secret = s; g.phase = 'play'; return null;
    }
    case 'hm.guess': {
      if (slot !== guesser || g.phase !== 'play') return 'Not now';
      const l = String(msg.l || '').toLowerCase();
      if (!/^[a-z]$/.test(l)) return 'Pick a letter';
      if (g.guessed.includes(l)) return 'Already tried that one';
      g.guessed.push(l);
      if (!g.secret.includes(l)) g.wrong++;
      if (hmSolved(g)) { g.phase = 'done'; g.outcome = 'guesser'; g.score[guesser]++; }
      else if (g.wrong >= HM_MAX) { g.phase = 'done'; g.outcome = 'setter'; g.score[g.setter]++; }
      return null;
    }
    case 'hm.next': { if (g.phase === 'done') room.games.hm = newHm(guesser, g.round + 1, g.score); return null; }
  }
  return 'Unknown action';
}
function hmView(room, slot) {
  const g = room.games.hm; const show = slot === g.setter || g.phase === 'done';
  return {
    round: g.round, iAmSetter: slot === g.setter, phase: g.phase, max: HM_MAX, wrong: g.wrong, guessed: g.guessed,
    masked: g.phase === 'setup' ? '' : [...g.secret].map((ch) => (/[a-z]/.test(ch) && !g.guessed.includes(ch) ? '_' : ch)).join(''),
    secret: show ? g.secret : null, outcome: g.outcome, score: g.score,
  };
}

// ================= Memory match =================
function newMm(starter, round, totals) {
  const faces = shuffle(P.MEMORY_FACES).slice(0, 8);
  return { round, deck: shuffle([...faces, ...faces]), matched: Array(16).fill(null), open: [], turn: starter, starter, pairs: { a: 0, b: 0 }, winner: null, score: totals };
}
function mm(room, slot, msg) {
  const g = room.games.mm;
  if (msg.t === 'mm.again') { if (g.winner) room.games.mm = newMm(other(g.starter), g.round + 1, g.score); return null; }
  if (msg.t !== 'mm.flip') return 'Unknown action';
  if (g.winner) return 'Game is over';
  if (g.turn !== slot) return 'Not your turn';
  const i = msg.i | 0; if (i < 0 || i >= 16) return 'Bad card';
  if (g.open.length === 2) g.open = []; // the last miss stays face-up until the next flip
  if (g.matched[i] || g.open.includes(i)) return 'Pick a face-down card';
  g.open.push(i);
  if (g.open.length === 2) {
    const [x, y] = g.open;
    if (g.deck[x] === g.deck[y]) {
      g.matched[x] = g.matched[y] = slot; g.pairs[slot]++; g.open = [];
      if (g.matched.every(Boolean)) {
        g.winner = g.pairs.a === g.pairs.b ? 'draw' : g.pairs.a > g.pairs.b ? 'a' : 'b';
        g.score[g.winner === 'draw' ? 'd' : g.winner]++;
      }
    } else g.turn = other(slot);
  }
  return null;
}
function mmView(room) {
  const g = room.games.mm;
  return {
    round: g.round, turn: g.turn, pairs: g.pairs, winner: g.winner, score: g.score, open: g.open,
    miss: g.open.length === 2,
    cards: g.deck.map((f, i) => ({ face: g.matched[i] || g.open.includes(i) ? f : null, by: g.matched[i] })),
  };
}

// ================= Battleship =================
const BS_N = 7, BS_SHIPS = [4, 3, 3, 2];
function bsPlace() {
  for (;;) {
    const used = new Set(); const ships = [];
    let ok = true;
    for (const len of BS_SHIPS) {
      let placed = false;
      for (let tries = 0; tries < 200 && !placed; tries++) {
        const horiz = Math.random() < 0.5;
        const r = Math.floor(Math.random() * (horiz ? BS_N : BS_N - len + 1));
        const c = Math.floor(Math.random() * (horiz ? BS_N - len + 1 : BS_N));
        const cells = Array.from({ length: len }, (_, k) => (horiz ? r * BS_N + c + k : (r + k) * BS_N + c));
        if (cells.some((x) => used.has(x))) continue;
        cells.forEach((x) => used.add(x)); ships.push(cells); placed = true;
      }
      if (!placed) { ok = false; break; }
    }
    if (ok) return ships;
  }
}
function newBs(starter, round, score) {
  return { round, phase: 'setup', ships: { a: bsPlace(), b: bsPlace() }, shots: { a: [], b: [] }, ready: { a: false, b: false }, turn: starter, starter, winner: null, last: null, score };
}
const bsAllCells = (ships) => ships.flat();
function bs(room, slot, msg) {
  const g = room.games.bs; const p = other(slot);
  switch (msg.t) {
    case 'bs.shuffle': if (g.phase !== 'setup' || g.ready[slot]) return 'Not now'; g.ships[slot] = bsPlace(); return null;
    case 'bs.ready': if (g.phase !== 'setup') return null; g.ready[slot] = true; if (g.ready.a && g.ready.b) g.phase = 'play'; return null;
    case 'bs.again': if (g.phase === 'done') room.games.bs = newBs(other(g.starter), g.round + 1, g.score); return null;
    case 'bs.fire': {
      if (g.phase !== 'play') return 'Not now';
      if (g.turn !== slot) return 'Not your turn';
      const i = msg.i | 0; if (i < 0 || i >= BS_N * BS_N) return 'Bad square';
      if (g.shots[slot].includes(i)) return 'You already fired there';
      g.shots[slot].push(i);
      const hit = bsAllCells(g.ships[p]).includes(i);
      g.last = { by: slot, i, hit };
      if (bsAllCells(g.ships[p]).every((x) => g.shots[slot].includes(x))) { g.phase = 'done'; g.winner = slot; g.score[slot]++; }
      else g.turn = p;
      return null;
    }
  }
  return 'Unknown action';
}
function bsView(room, slot) {
  const g = room.games.bs; const p = other(slot); const done = g.phase === 'done';
  const theirCells = bsAllCells(g.ships[p]); const myCells = bsAllCells(g.ships[slot]);
  const sunk = (ships, shots) => ships.filter((s) => s.every((x) => shots.includes(x)));
  return {
    n: BS_N, ships: BS_SHIPS, round: g.round, phase: g.phase, turn: g.turn, winner: g.winner, score: g.score,
    myReady: g.ready[slot], partnerReady: g.ready[p], last: g.last,
    myShips: g.ships[slot],
    theirShots: g.shots[p].map((i) => ({ i, hit: myCells.includes(i) })),
    myShots: g.shots[slot].map((i) => ({ i, hit: theirCells.includes(i) })),
    // only ships you have fully sunk are shown, unless the game is over
    theirShipsShown: done ? g.ships[p] : sunk(g.ships[p], g.shots[slot]),
    left: { me: BS_SHIPS.length - sunk(g.ships[slot], g.shots[p]).length, them: BS_SHIPS.length - sunk(g.ships[p], g.shots[slot]).length },
  };
}

// ================= Dots and Boxes =================
const DB_N = 4; // boxes per side
function newDb(starter, round, score) {
  return { round, h: Array((DB_N + 1) * DB_N).fill(null), v: Array(DB_N * (DB_N + 1)).fill(null), boxes: Array(DB_N * DB_N).fill(null), turn: starter, starter, count: { a: 0, b: 0 }, winner: null, last: null, score };
}
function dbSides(r, c) { return [['h', r * DB_N + c], ['h', (r + 1) * DB_N + c], ['v', r * (DB_N + 1) + c], ['v', r * (DB_N + 1) + c + 1]]; }
function db(room, slot, msg) {
  const g = room.games.db;
  if (msg.t === 'db.again') { if (g.winner) room.games.db = newDb(other(g.starter), g.round + 1, g.score); return null; }
  if (msg.t !== 'db.line') return 'Unknown action';
  if (g.winner) return 'Game is over';
  if (g.turn !== slot) return 'Not your turn';
  const k = msg.k === 'v' ? 'v' : msg.k === 'h' ? 'h' : null; const i = msg.i | 0;
  if (!k || i < 0 || i >= g[k].length) return 'Bad line';
  if (g[k][i]) return 'That line is taken';
  g[k][i] = slot; g.last = { k, i };
  let claimed = 0;
  for (let r = 0; r < DB_N; r++) for (let c = 0; c < DB_N; c++) {
    const b = r * DB_N + c;
    if (!g.boxes[b] && dbSides(r, c).every(([kk, ii]) => g[kk][ii])) { g.boxes[b] = slot; g.count[slot]++; claimed++; }
  }
  if (g.boxes.every(Boolean)) {
    g.winner = g.count.a === g.count.b ? 'draw' : g.count.a > g.count.b ? 'a' : 'b';
    g.score[g.winner === 'draw' ? 'd' : g.winner]++;
  } else if (!claimed) g.turn = other(slot);
  return null;
}

// ================= Checkers =================
// 8x8, index r*8+c. 'a' starts at the bottom (rows 5-7) moving up, 'b' at the top moving down.
// Upper case = king. Captures are mandatory and multi-jumps must be finished (standard rules).
function newCk(starter, round, score) {
  const board = Array(64).fill(null);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) { if (r < 3) board[r * 8 + c] = 'b'; else if (r > 4) board[r * 8 + c] = 'a'; }
  return { round, board, turn: starter, starter, chain: null, winner: null, last: null, score };
}
const ckOwner = (x) => (x ? x.toLowerCase() : null);
function ckMoves(board, slot, only) {
  const steps = [], jumps = [];
  for (let i = 0; i < 64; i++) {
    const x = board[i]; if (ckOwner(x) !== slot || (only != null && i !== only)) continue;
    const r = Math.floor(i / 8), c = i % 8; const king = x !== x.toLowerCase();
    const dirs = king ? [-1, 1] : [slot === 'a' ? -1 : 1];
    for (const dr of dirs) for (const dc of [-1, 1]) {
      const r1 = r + dr, c1 = c + dc; if (r1 < 0 || r1 > 7 || c1 < 0 || c1 > 7) continue;
      const mid = board[r1 * 8 + c1];
      if (!mid) steps.push([i, r1 * 8 + c1]);
      else if (ckOwner(mid) === other(slot)) {
        const r2 = r + 2 * dr, c2 = c + 2 * dc;
        if (r2 >= 0 && r2 <= 7 && c2 >= 0 && c2 <= 7 && !board[r2 * 8 + c2]) jumps.push([i, r2 * 8 + c2]);
      }
    }
  }
  return jumps.length ? jumps : (only != null ? [] : steps);
}
function ckLegal(g) { return g.winner ? [] : ckMoves(g.board, g.turn, g.chain); }
function ck(room, slot, msg) {
  const g = room.games.ck;
  if (msg.t === 'ck.again') { if (g.winner) room.games.ck = newCk(other(g.starter), g.round + 1, g.score); return null; }
  if (msg.t === 'ck.resign') { if (g.winner) return null; g.winner = other(slot); g.score[g.winner]++; g.resigned = slot; return null; }
  if (msg.t !== 'ck.move') return 'Unknown action';
  if (g.winner) return 'Game is over';
  if (g.turn !== slot) return 'Not your turn';
  const from = msg.from | 0, to = msg.to | 0;
  const legal = ckLegal(g);
  if (!legal.some(([f, t]) => f === from && t === to)) return legal.some(([f, t]) => Math.abs(t - f) > 9) ? 'You have to jump when you can' : 'That move is not allowed';
  const piece = g.board[from]; g.board[from] = null; g.board[to] = piece;
  const jumped = Math.abs(to - from) > 9;
  if (jumped) g.board[(from + to) / 2] = null;
  const toRow = Math.floor(to / 8);
  let crowned = false;
  if (piece === slot && ((slot === 'a' && toRow === 0) || (slot === 'b' && toRow === 7))) { g.board[to] = slot.toUpperCase(); crowned = true; }
  g.last = { from, to };
  if (jumped && !crowned && ckMoves(g.board, slot, to).length) { g.chain = to; return null; }
  g.chain = null; g.turn = other(slot);
  if (!ckMoves(g.board, g.turn, null).length) { g.winner = slot; g.score[slot]++; }
  return null;
}
function ckView(room) { const g = room.games.ck; return { ...g, moves: ckLegal(g) }; }

// ================= Draw and guess =================
const DG_MAX_STROKES = 250, DG_MAX_POINTS = 24000;
const DG_COLORS = ['#fff3ea', '#ff8a7a', '#ffc27a', '#f4d35e', '#8fd694', '#7fb5ff', '#b79cff', '#ff8fc7', '#1b1216'];
function newDg(drawer, round, score, seen) {
  seen = seen || []; const i = fresh(P.DRAW_WORDS.length, seen);
  return { round, drawer, word: P.DRAW_WORDS[i], seen, strokes: [], points: 0, guesses: [], phase: 'draw', outcome: null, score };
}
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
function dg(room, slot, msg) {
  const g = room.games.dg; const guesser = other(g.drawer);
  switch (msg.t) {
    case 'dg.stroke': {
      if (slot !== g.drawer || g.phase !== 'draw') return 'Not now';
      const pts = Array.isArray(msg.pts) ? msg.pts.slice(0, 600).map((n) => Math.max(0, Math.min(1000, n | 0))) : [];
      if (pts.length < 2 || pts.length % 2) return 'Bad stroke';
      if (g.strokes.length >= DG_MAX_STROKES || g.points + pts.length > DG_MAX_POINTS) return 'The canvas is full. Clear it to keep drawing';
      const c = DG_COLORS.includes(msg.c) ? msg.c : DG_COLORS[0];
      const w = [4, 8, 16, 32].includes(msg.w) ? msg.w : 8;
      g.strokes.push({ c, w, pts }); g.points += pts.length; return null;
    }
    case 'dg.undo': if (slot === g.drawer && g.phase === 'draw' && g.strokes.length) { const s = g.strokes.pop(); g.points -= s.pts.length; } return null;
    case 'dg.clear': if (slot === g.drawer && g.phase === 'draw') { g.strokes = []; g.points = 0; } return null;
    case 'dg.skip': {
      if (slot !== g.drawer || g.phase !== 'draw') return 'Not now';
      g.word = P.DRAW_WORDS[fresh(P.DRAW_WORDS.length, g.seen)]; g.strokes = []; g.points = 0; g.guesses = []; return null;
    }
    case 'dg.guess': {
      if (slot !== guesser || g.phase !== 'draw') return 'Not now';
      const t = clamp(msg.text, 40); if (!t) return 'Type a guess';
      const right = norm(t) === norm(g.word) || norm(t) === norm(g.word) + 's';
      g.guesses.push({ text: t, ok: right });
      if (g.guesses.length > 30) g.guesses.shift();
      if (right) { g.phase = 'done'; g.outcome = 'got'; g.score[guesser]++; }
      return null;
    }
    case 'dg.giveup': if (g.phase === 'draw') { g.phase = 'done'; g.outcome = 'missed'; } return null;
    case 'dg.next': if (g.phase === 'done') room.games.dg = newDg(guesser, g.round + 1, g.score, g.seen); return null;
  }
  return 'Unknown action';
}
function dgView(room, slot) {
  const g = room.games.dg;
  return {
    round: g.round, iAmDrawer: slot === g.drawer, drawer: g.drawer, phase: g.phase,
    word: slot === g.drawer || g.phase === 'done' ? g.word : null,
    hint: g.word.replace(/[a-z]/gi, '_ ').trim(), strokes: g.strokes, guesses: g.guesses, outcome: g.outcome, score: g.score,
    colors: DG_COLORS,
  };
}

// ================= Trivia about each other =================
function newTv(subject, round, prev) {
  const seen = (prev && prev.seen) || [];
  return { round, subject, q: P.TRIVIA[fresh(P.TRIVIA.length, seen)], seen, answers: {}, judged: null,
    score: (prev && prev.score) || { a: 0, b: 0 }, asked: (prev && prev.asked) || { a: 0, b: 0 } };
}
function tv(room, slot, msg) {
  const g = room.games.tv;
  switch (msg.t) {
    case 'tv.answer': {
      if (g.answers[slot]) return 'You already locked in';
      const t = clamp(msg.text, 120); if (!t) return 'Type an answer';
      g.answers[slot] = t; return null;
    }
    case 'tv.judge': {
      if (slot !== g.subject) return 'Only the person it is about can judge';
      if (!(g.answers.a && g.answers.b) || g.judged != null) return 'Not now';
      g.judged = !!msg.ok; const guesser = other(g.subject);
      g.asked[guesser]++; if (g.judged) g.score[guesser]++;
      return null;
    }
    case 'tv.next': {
      if (g.answers.a && g.answers.b && g.judged == null) return 'Judge the answers first';
      room.games.tv = newTv(other(g.subject), g.round + 1, g); return null;
    }
  }
  return 'Unknown action';
}
function tvView(room, slot) {
  const g = room.games.tv; const p = other(slot); const both = !!(g.answers.a && g.answers.b);
  return {
    round: g.round, q: g.q, aboutMe: slot === g.subject, subject: g.subject,
    mine: g.answers[slot] || null, partnerLocked: !!g.answers[p], both,
    partnerAnswer: both ? g.answers[p] : null, judged: g.judged, score: g.score, asked: g.asked,
  };
}

// ================= Truth or dare =================
// No-repeat decks: each room keeps, per kind (truth / dare), a shuffled deck of prompt TEXTS (not
// indices, so adding prompts never shifts anything). A card is dealt from the top; nothing repeats
// until the whole pool has been played. When the deck runs out it reshuffles, and the cards played
// most recently are pushed to the bottom so a new round never starts with something just seen.
const TD_KINDS = ['truth', 'dare'];
const tdPool = (kind) => (kind === 'dare' ? P.DARES : P.TRUTHS);
const tdGap = (n) => Math.min(10, Math.floor(n / 3)); // how many recent cards stay away after a reshuffle
function tdNewDeck(g) { return { truth: { left: [], played: [], hist: [] }, dare: { left: [], played: [], hist: [] } }; }
// Make sure g.deck exists and matches the current pools. Old rooms only had g.seen (pool indices);
// those are translated to prompt texts as already-played cards, so nothing they saw recently comes back early.
function tdEnsureDeck(g) {
  if (!g.deck || typeof g.deck !== 'object') {
    g.deck = tdNewDeck(g);
    for (const kind of TD_KINDS) {
      const pool = tdPool(kind); const d = g.deck[kind];
      const old = g.seen && Array.isArray(g.seen[kind]) ? g.seen[kind] : [];
      for (const i of old) if (Number.isInteger(i) && i >= 0 && i < pool.length && !d.played.includes(pool[i])) d.played.push(pool[i]);
      d.hist = d.played.slice(-tdGap(pool.length));
      d.left = shuffle(pool.filter((t) => !d.played.includes(t)));
    }
    return true;
  }
  let changed = false;
  for (const kind of TD_KINDS) {
    const pool = tdPool(kind); let d = g.deck[kind];
    if (!d || !Array.isArray(d.left) || !Array.isArray(d.played)) { d = g.deck[kind] = { left: [], played: [], hist: [] }; changed = true; }
    if (!Array.isArray(d.hist)) { d.hist = d.played.slice(-tdGap(pool.length)); changed = true; }
    const inPool = new Set(pool);
    const left = d.left.filter((t) => inPool.has(t)); const played = d.played.filter((t) => inPool.has(t));
    if (left.length !== d.left.length || played.length !== d.played.length) changed = true;
    d.left = left; d.played = played; d.hist = d.hist.filter((t) => inPool.has(t));
    // prompts added since the deck was built join the rest of this round, in random spots
    const known = new Set([...d.left, ...d.played]);
    const added = pool.filter((t) => !known.has(t));
    for (const t of shuffle(added)) { d.left.splice(Math.floor(Math.random() * (d.left.length + 1)), 0, t); changed = true; }
  }
  return changed;
}
function tdReshuffle(d, pool) {
  const gap = tdGap(pool.length);
  const recent = new Set(d.hist.slice(-gap));
  const deck = shuffle(pool);
  // keep recently played cards out of the top of the new deck (they go to the bottom, shuffled)
  const top = deck.filter((t) => !recent.has(t)); const bottom = deck.filter((t) => recent.has(t));
  d.left = top.concat(shuffle(bottom)); d.played = [];
}
function tdDraw(g, kind) {
  tdEnsureDeck(g);
  const pool = tdPool(kind); const d = g.deck[kind];
  if (!d.left.length) tdReshuffle(d, pool);
  // never deal the card that is on the table right now (e.g. after a swap)
  if (g.card && d.left.length > 1 && d.left[0] === g.card.text) d.left.push(d.left.shift());
  const text = d.left.shift();
  d.played.push(text); d.hist.push(text);
  if (d.hist.length > 40) d.hist = d.hist.slice(-40);
  return text;
}
function td(room, slot, msg) {
  const g = room.games.td;
  switch (msg.t) {
    case 'td.pick': {
      if (g.turn !== slot) return 'It is not your turn to pick';
      if (g.card) return 'Finish this one first';
      const kind = msg.kind === 'dare' ? 'dare' : 'truth';
      g.card = { kind, text: tdDraw(g, kind), for: slot }; return null;
    }
    case 'td.swap': {
      if (!g.card || g.card.for !== slot) return 'Not now';
      g.card.text = tdDraw(g, g.card.kind); g.swaps[slot]++; return null;
    }
    case 'td.done': {
      if (!g.card) return null;
      g.count[g.card.for][g.card.kind]++; g.turn = other(g.card.for); g.card = null; return null;
    }
  }
  return 'Unknown action';
}
// Phones only need the table state, not the decks.
function tdView(room) { const g = room.games.td; return { turn: g.turn, card: g.card, count: g.count, swaps: g.swaps }; }

// ================= Who's most likely to =================
function newMlPrompt(g) { g.idx = fresh(P.LIKELY.length, g.seen); g.picks = {}; }
function ml(room, slot, msg) {
  const g = room.games.ml;
  if (msg.t === 'ml.next') { newMlPrompt(g); return null; }
  if (msg.t !== 'ml.pick') return 'Unknown action';
  if (g.picks[slot]) return 'You already picked';
  const who = msg.who === 'me' ? slot : msg.who === 'them' ? other(slot) : null;
  if (!who) return 'Pick one of you';
  g.picks[slot] = who;
  if (g.picks.a && g.picks.b) { g.total++; if (g.picks.a === g.picks.b) g.agreed++; g.named[g.picks.a]++; g.named[g.picks.b]++; }
  return null;
}
function mlView(room, slot) {
  const g = room.games.ml; const p = other(slot); const revealed = !!(g.picks.a && g.picks.b);
  return {
    prompt: P.LIKELY[g.idx], mine: g.picks[slot] || null, partnerPicked: !!g.picks[p], revealed,
    partnerPick: revealed ? g.picks[p] : null, agreed: revealed ? g.picks.a === g.picks.b : null,
    stats: { agreed: g.agreed, total: g.total },
  };
}

// ================= setup / migration =================
// Rooms saved before these games existed get them added on load, without touching anything else.
function ensureGames(room) {
  const gm = room.games || (room.games = {});
  let added = false;
  const add = (k, mk) => { if (!gm[k]) { gm[k] = mk(); added = true; } };
  add('wd', () => newWd(1, sc3()));
  add('hm', () => newHm('a', 1, { a: 0, b: 0 }));
  add('mm', () => newMm('a', 1, sc3()));
  add('bs', () => newBs('a', 1, { a: 0, b: 0 }));
  add('db', () => newDb('a', 1, sc3()));
  add('ck', () => newCk('a', 1, { a: 0, b: 0 }));
  add('dg', () => newDg('a', 1, { a: 0, b: 0 }));
  add('tv', () => newTv('a', 1, null));
  add('td', () => ({ turn: 'a', card: null, seen: { truth: [], dare: [] }, deck: tdNewDeck(), count: { a: { truth: 0, dare: 0 }, b: { truth: 0, dare: 0 } }, swaps: { a: 0, b: 0 } }));
  add('ml', () => { const g = { idx: 0, seen: [], picks: {}, agreed: 0, total: 0, named: { a: 0, b: 0 } }; newMlPrompt(g); return g; });
  if (gm.td && tdEnsureDeck(gm.td)) added = true;
  return added;
}

const PREFIX = { wd, hm, mm, bs, db, ck, dg, tv, td, ml };
function handle(room, slot, msg) {
  const fn = PREFIX[msg.t.split('.')[0]]; if (!fn) return undefined;
  ensureGames(room);
  return fn(room, slot, msg);
}
function views(room, slot) {
  ensureGames(room);
  const g = room.games;
  return {
    wd: wdView(room, slot), hm: hmView(room, slot), mm: mmView(room), bs: bsView(room, slot), db: g.db, ck: ckView(room),
    dg: dgView(room, slot), tv: tvView(room, slot), td: tdView(room), ml: mlView(room, slot),
  };
}

// ================= stats =================
// Only counts the app really keeps. Older games (tic tac toe etc.) already kept full scores, so
// "played" for those is simply wins + losses + draws.
function stats(room) {
  ensureGames(room);
  const g = room.games; const row = (name, e, sc, extra) => ({ name, e, played: sc.a + sc.b + (sc.d || 0), a: sc.a, b: sc.b, d: sc.d || 0, ...(extra || {}) });
  const daily = Object.values(room.daily || {});
  return {
    since: room.created || null,
    hearts: { a: room.hearts.sent.a, b: room.hearts.sent.b },
    daily: { a: daily.filter((r) => r.answers && r.answers.a).length, b: daily.filter((r) => r.answers && r.answers.b).length, both: daily.filter((r) => r.answers && r.answers.a && r.answers.b).length },
    games: [
      row('Tic tac toe', '❌', g.ttt.score),
      row('Connect 4', '🔴', g.c4.score),
      row('Rock paper scissors', '✂️', { a: g.rps.score.a, b: g.rps.score.b, d: g.rps.score.t }),
      row('21 Questions', '❓', g.q21.score),
      row('Wordle duel', '🟩', g.wd.score),
      row('Hangman', '🪢', g.hm.score),
      row('Memory match', '🃏', g.mm.score),
      row('Battleship', '🚢', g.bs.score),
      row('Dots and boxes', '🔲', g.db.score),
      row('Checkers', '🏁', g.ck.score),
    ],
    together: {
      wyr: { matched: g.wyr.matched, total: g.wyr.total },
      ml: { agreed: g.ml.agreed, total: g.ml.total },
      drawGuessed: { a: g.dg.score.a, b: g.dg.score.b },
      trivia: { a: g.tv.score.a, b: g.tv.score.b, askedA: g.tv.asked.a, askedB: g.tv.asked.b },
      truths: { a: g.td.count.a.truth, b: g.td.count.b.truth },
      dares: { a: g.td.count.a.dare, b: g.td.count.b.dare },
    },
  };
}

module.exports = { ensureGames, handle, views, stats, tdDraw, tdEnsureDeck, wdScore, ckMoves, bsPlace, BS_N, BS_SHIPS, DB_N, PREFIX };
