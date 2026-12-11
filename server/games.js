'use strict';
// Game rules. Everything here runs on the server, so a phone can never cheat or peek.
const { DAILY, WYR } = require('./questions');

const other = (s) => (s === 'a' ? 'b' : 'a');
const clamp = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
const clampMulti = (s, n) => String(s == null ? '' : s).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);

// ---------- date helpers (Eastern Time) ----------
function etDate(ms) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(ms));
}
function dayNumber(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}
function shiftDate(dateStr, delta) {
  const n = dayNumber(dateStr) + delta;
  return new Date(n * 86400000).toISOString().slice(0, 10);
}

// ---------- seeded shuffle so each room has its own question order ----------
function hashStr(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function permutation(n, seedStr) {
  const r = rng(hashStr(seedStr)); const p = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  return p;
}
function dailyQuestionFor(room, dateStr) {
  const perm = permutation(DAILY.length, 'daily:' + room.code);
  // days since the room's own start date, so a new room always starts at its own first question
  const start = dayNumber(room.startDate || dateStr);
  const k = Math.max(0, dayNumber(dateStr) - start) % DAILY.length;
  return DAILY[perm[k]];
}

// ---------- initial states ----------
function initGames(slotA) {
  return {
    wyr: { idx: null, picks: {}, matched: 0, total: 0, seen: [], last: null },
    q21: { round: 1, thinker: slotA, phase: 'setup', secret: '', qs: [], guesses: [], pending: null, outcome: null, score: { a: 0, b: 0 } },
    ttt: newTtt('a', { a: 0, b: 0, d: 0 }),
    c4: newC4('a', { a: 0, b: 0, d: 0 }),
    rps: { picks: {}, score: { a: 0, b: 0, t: 0 }, rounds: 0, last: null },
  };
}

// ---------- Daily question ----------
function dailyEnsureRecord(room, now) {
  const date = etDate(now);
  room.daily = room.daily || {};
  if (!room.daily[date]) room.daily[date] = { q: dailyQuestionFor(room, date), answers: {} };
  return { date, rec: room.daily[date] };
}
function dailyLock(room, slot, msg, now) {
  const text = clampMulti(msg.text, 600);
  if (!text) return 'Type something first';
  const { rec } = dailyEnsureRecord(room, now);
  if (rec.answers[slot]) return 'You already locked in today';
  rec.answers[slot] = { text, at: now };
  return null;
}
function dailyView(room, slot, now) {
  const date = etDate(now);
  const rec = (room.daily && room.daily[date]) || null;
  const q = rec ? rec.q : dailyQuestionFor(room, date);
  const p = other(slot);
  const mine = rec && rec.answers[slot] ? rec.answers[slot].text : null;
  const theirLocked = !!(rec && rec.answers[p]);
  const both = !!(mine !== null && theirLocked);
  const out = {
    date, q,
    mine,
    partnerLocked: theirLocked,
    both,
    // The partner's words are only included once BOTH of you have locked in.
    partnerText: both ? rec.answers[p].text : null,
  };
  // streak: consecutive days (ending today or yesterday) where both locked in
  const bothOn = (d) => { const r = room.daily && room.daily[d]; return !!(r && r.answers.a && r.answers.b); };
  let d = bothOn(date) ? date : shiftDate(date, -1), streak = 0;
  while (bothOn(d)) { streak++; d = shiftDate(d, -1); }
  out.streak = streak;
  // best ever run + whether today already counts, for the streak card on the home screen
  let best = 0, run = 0, prev = null;
  for (const k of Object.keys(room.daily || {}).filter(bothOn).sort()) {
    run = prev && shiftDate(prev, 1) === k ? run + 1 : 1; prev = k; if (run > best) best = run;
  }
  out.bestStreak = Math.max(best, streak);
  out.streakToday = bothOn(date);
  out.history = Object.keys(room.daily || {}).filter((k) => k !== date).sort().reverse().slice(0, 120).map((k) => {
    const r = room.daily[k];
    const m = r.answers[slot] ? r.answers[slot].text : null;
    const bothDone = !!(r.answers.a && r.answers.b);
    return {
      date: k, q: r.q, mine: m, partnerLocked: !!r.answers[p], both: bothDone,
      partnerText: bothDone ? r.answers[p].text : null,
    };
  });
  return out;
}

// ---------- Would You Rather ----------
function wyrCurrentIdx(w) {
  if (w.idx == null) wyrNext(w, true);
  return w.idx;
}
function wyrNext(w, silent) {
  const bothPicked = !!(w.picks.a && w.picks.b);
  if (!silent && !bothPicked) { /* skipping an unfinished question is fine, it just doesn't count */ }
  let pool = [...Array(WYR.length).keys()].filter((i) => !w.seen.includes(i));
  if (!pool.length) { w.seen = []; pool = [...Array(WYR.length).keys()]; }
  w.idx = pool[Math.floor(Math.random() * pool.length)];
  w.seen.push(w.idx);
  w.picks = {};
  w.last = null;
}
function wyrPick(room, slot, msg) {
  const w = room.games.wyr; wyrCurrentIdx(w);
  if (msg.c !== 'A' && msg.c !== 'B') return 'Pick A or B';
  if (w.picks[slot]) return 'You already picked';
  w.picks[slot] = msg.c;
  if (w.picks.a && w.picks.b) { w.total++; if (w.picks.a === w.picks.b) w.matched++; }
  return null;
}
function wyrView(room, slot) {
  const w = room.games.wyr; const idx = wyrCurrentIdx(w);
  const p = other(slot);
  const revealed = !!(w.picks.a && w.picks.b);
  return {
    a: WYR[idx][0], b: WYR[idx][1],
    mine: w.picks[slot] || null,
    partnerPicked: !!w.picks[p],
    revealed,
    partnerPick: revealed ? w.picks[p] : null,
    matched: revealed ? w.picks.a === w.picks.b : null,
    stats: { matched: w.matched, total: w.total },
  };
}

// ---------- 21 Questions ----------
function q21Start(g, thinker, round, score) {
  return { round, thinker, phase: 'setup', secret: '', qs: [], guesses: [], pending: null, outcome: null, score };
}
function q21(room, slot, msg) {
  const g = room.games.q21; const t = g.thinker; const guesser = other(t);
  switch (msg.t) {
    case 'q21.setSecret': {
      if (slot !== t || g.phase !== 'setup') return 'Not now';
      const s = clamp(msg.text, 60); if (!s) return 'Type what you are thinking of';
      g.secret = s; g.phase = 'ask'; return null;
    }
    case 'q21.ask': {
      if (slot !== guesser || g.phase !== 'ask') return 'Not now';
      if (g.qs.length >= 21) return 'No questions left. Time to guess!';
      if (g.qs.length && g.qs[g.qs.length - 1].a == null) return 'Wait for the answer first';
      const q = clamp(msg.text, 140); if (!q) return 'Type a question';
      g.qs.push({ q, a: null }); return null;
    }
    case 'q21.answer': {
      if (slot !== t || g.phase !== 'ask') return 'Not now';
      const last = g.qs[g.qs.length - 1];
      if (!last || last.a != null) return 'No question waiting';
      if (!['yes', 'no', 'sometimes'].includes(msg.a)) return 'Yes, no or sometimes';
      last.a = msg.a; return null;
    }
    case 'q21.guess': {
      if (slot !== guesser || g.phase !== 'ask') return 'Not now';
      if (g.qs.length && g.qs[g.qs.length - 1].a == null) return 'Wait for the answer first';
      const s = clamp(msg.text, 60); if (!s) return 'Type your guess';
      g.pending = s; g.phase = 'judge'; return null;
    }
    case 'q21.judge': {
      if (slot !== t || g.phase !== 'judge') return 'Not now';
      const ok = !!msg.correct;
      g.guesses.push({ text: g.pending, ok }); g.pending = null;
      if (ok) { g.phase = 'done'; g.outcome = 'guesser'; g.score[guesser]++; }
      else if (g.qs.length >= 21) { g.phase = 'done'; g.outcome = 'thinker'; g.score[t]++; }
      else g.phase = 'ask';
      return null;
    }
    case 'q21.giveup': {
      if (slot !== guesser || g.phase !== 'ask') return 'Not now';
      g.phase = 'done'; g.outcome = 'thinker'; g.score[t]++; return null;
    }
    case 'q21.next': {
      if (g.phase !== 'done') return null; // second tap is harmless
      room.games.q21 = q21Start(g, guesser, g.round + 1, g.score); return null;
    }
  }
  return 'Unknown action';
}
function q21View(room, slot) {
  const g = room.games.q21; const t = g.thinker;
  const done = g.phase === 'done';
  return {
    round: g.round, thinker: t, iAmThinker: slot === t, phase: g.phase,
    // Only the thinker sees the secret until the round is over.
    secret: slot === t || done ? g.secret : null,
    qs: g.qs, left: 21 - g.qs.length, guesses: g.guesses, pending: g.pending,
    outcome: g.outcome, score: g.score,
  };
}

// ---------- Tic tac toe ----------
function newTtt(starter, score) { return { board: Array(9).fill(null), turn: starter, starter, winner: null, line: null, score, round: 1 }; }
const TTT_LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function ttt(room, slot, msg) {
  const g = room.games.ttt;
  if (msg.t === 'ttt.again') {
    if (!g.winner) return null;
    room.games.ttt = Object.assign(newTtt(other(g.starter), g.score), { round: g.round + 1 }); return null;
  }
  if (g.winner) return 'Game is over';
  if (g.turn !== slot) return 'Not your turn';
  const i = msg.i | 0; if (i < 0 || i > 8 || g.board[i]) return 'That square is taken';
  g.board[i] = slot;
  const line = TTT_LINES.find((l) => l.every((k) => g.board[k] === slot));
  if (line) { g.winner = slot; g.line = line; g.score[slot]++; }
  else if (g.board.every(Boolean)) { g.winner = 'draw'; g.score.d++; }
  else g.turn = other(slot);
  return null;
}

// ---------- Connect 4 ----------
const C4_R = 6, C4_C = 7;
function newC4(starter, score) { return { board: Array(C4_R * C4_C).fill(null), turn: starter, starter, winner: null, line: null, score, last: null, round: 1 }; }
function c4Win(b, slot) {
  const at = (r, c) => (r >= 0 && r < C4_R && c >= 0 && c < C4_C ? b[r * C4_C + c] : null);
  for (let r = 0; r < C4_R; r++) for (let c = 0; c < C4_C; c++) {
    for (const [dr, dc] of [[0,1],[1,0],[1,1],[1,-1]]) {
      const cells = [0,1,2,3].map((k) => [r + dr * k, c + dc * k]);
      if (cells.every(([rr, cc]) => at(rr, cc) === slot)) return cells.map(([rr, cc]) => rr * C4_C + cc);
    }
  }
  return null;
}
function c4(room, slot, msg) {
  const g = room.games.c4;
  if (msg.t === 'c4.again') {
    if (!g.winner) return null;
    room.games.c4 = Object.assign(newC4(other(g.starter), g.score), { round: g.round + 1 }); return null;
  }
  if (g.winner) return 'Game is over';
  if (g.turn !== slot) return 'Not your turn';
  const c = msg.c | 0; if (c < 0 || c >= C4_C) return 'Bad column';
  let r = C4_R - 1; while (r >= 0 && g.board[r * C4_C + c]) r--;
  if (r < 0) return 'That column is full';
  g.board[r * C4_C + c] = slot; g.last = r * C4_C + c;
  const line = c4Win(g.board, slot);
  if (line) { g.winner = slot; g.line = line; g.score[slot]++; }
  else if (g.board.every(Boolean)) { g.winner = 'draw'; g.score.d++; }
  else g.turn = other(slot);
  return null;
}

// ---------- Rock Paper Scissors ----------
const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
function rps(room, slot, msg) {
  const g = room.games.rps;
  if (msg.t === 'rps.next') { if (g.picks.a && g.picks.b) g.picks = {}; return null; }
  if (!BEATS[msg.c]) return 'Rock, paper or scissors';
  if (g.picks[slot]) return 'You already picked';
  g.picks[slot] = msg.c;
  if (g.picks.a && g.picks.b) {
    g.rounds++;
    if (g.picks.a === g.picks.b) { g.score.t++; g.last = 'tie'; }
    else if (BEATS[g.picks.a] === g.picks.b) { g.score.a++; g.last = 'a'; }
    else { g.score.b++; g.last = 'b'; }
  }
  return null;
}
function rpsView(room, slot) {
  const g = room.games.rps; const p = other(slot);
  const revealed = !!(g.picks.a && g.picks.b);
  return {
    mine: g.picks[slot] || null, partnerPicked: !!g.picks[p], revealed,
    partnerPick: revealed ? g.picks[p] : null,
    result: revealed ? g.last : null, score: g.score, rounds: g.rounds,
  };
}

module.exports = {
  other, clamp, clampMulti, etDate, shiftDate, dayNumber, initGames,
  dailyLock, dailyView, wyrPick, wyrNext, wyrView, q21, q21View, ttt, c4, rps, rpsView,
  dailyQuestionFor,
};
