'use strict';
// Third batch of games: Emoji riddles, Uno, Two truths and a lie.
// Same pattern as games2.js: state on room.games, every rule runs here, views hide what the other phone must not see.
const other = (s) => (s === 'a' ? 'b' : 'a');
const clamp = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function fresh(len, seen) {
  let pool = [...Array(len).keys()].filter((i) => !seen.includes(i));
  if (!pool.length) { seen.length = 0; pool = [...Array(len).keys()]; }
  const i = pick(pool); seen.push(i); return i;
}

// ================= Emoji riddles =================
// [emoji, category, answer, ...other accepted answers]
const RIDDLES = [
  ['🦁👑', 'Movie', 'The Lion King'], ['❄️👸', 'Movie', 'Frozen'], ['🕷️🧑', 'Movie', 'Spider-Man', 'Spiderman'],
  ['🚢🧊💔', 'Movie', 'Titanic'], ['🧸🤠🚀', 'Movie', 'Toy Story'], ['🐠🔍', 'Movie', 'Finding Nemo'],
  ['🦖🏝️', 'Movie', 'Jurassic Park', 'Jurassic World'], ['👻🚫', 'Movie', 'Ghostbusters'], ['🏠🎈👴', 'Movie', 'Up'],
  ['🧙‍♂️💍🌋', 'Movie', 'The Lord of the Rings', 'Lord of the Rings'], ['⭐⚔️', 'Movie', 'Star Wars'], ['🦇🧔', 'Movie', 'Batman'],
  ['🐀👨‍🍳', 'Movie', 'Ratatouille'], ['🤖❤️🌱', 'Movie', 'WALL-E', 'Wall E', 'Walle'], ['🧜‍♀️🐚', 'Movie', 'The Little Mermaid', 'Little Mermaid'],
  ['🍫🏭', 'Movie', 'Charlie and the Chocolate Factory', 'Willy Wonka', 'Wonka'], ['👽📞🏠', 'Movie', 'E.T.', 'ET'],
  ['🦈🌊', 'Movie', 'Jaws'], ['🏎️⚡', 'Movie', 'Cars'], ['👠🐭🎃', 'Movie', 'Cinderella'], ['🧞‍♂️🪔', 'Movie', 'Aladdin'],
  ['🐼🥋', 'Movie', 'Kung Fu Panda'], ['🟢👹🧅', 'Movie', 'Shrek'], ['👨‍🚀🌽🕳️', 'Movie', 'Interstellar'], ['💊🕶️💻', 'Movie', 'The Matrix', 'Matrix'],
  ['🥊🐯', 'Movie', 'Rocky'], ['🎈🤡', 'Movie', 'It'], ['🌹👹', 'Movie', 'Beauty and the Beast'], ['🍕🐢🥷', 'Movie', 'Teenage Mutant Ninja Turtles', 'Ninja Turtles', 'TMNT'],
  ['☔🎵', 'Song', 'Umbrella'], ['💎☁️', 'Song', 'Diamonds'], ['🔥🔥🔥', 'Song', 'Girl on Fire', 'Fire'], ['👋🌍', 'Song', 'Hello'],
  ['🎤👶👶👶', 'Song', 'Baby'], ['☀️☀️☀️', 'Song', 'Walking on Sunshine', 'Here Comes the Sun'], ['🍉🍬', 'Song', 'Watermelon Sugar'],
  ['💃🏻👑', 'Song', 'Dancing Queen'], ['🐯👁️', 'Song', 'Eye of the Tiger'], ['🚗🚗📜', 'Song', 'Drivers License'],
  ['😊📅', 'Song', 'Happy Birthday'], ['🌧️💜', 'Song', 'Purple Rain'], ['🏠🔥', 'Song', 'Burning Down the House'],
  ['🥶❤️', 'Song', 'Cold Heart'], ['🦋🦋🦋', 'Song', 'Butterflies'], ['🎸🎸🧓', 'Song', 'Old Town Road'],
  ['🍰🧁', 'Phrase', 'Piece of cake'], ['🌧️🐱🐶', 'Phrase', 'Raining cats and dogs'], ['🍎👁️', 'Phrase', 'Apple of my eye'],
  ['⏰💸', 'Phrase', 'Time is money'], ['🐦🐦🪨', 'Phrase', 'Two birds one stone', 'Kill two birds with one stone'], ['🥶🦶', 'Phrase', 'Cold feet'],
  ['🌙🍯', 'Phrase', 'Honeymoon'], ['💔🧩', 'Phrase', 'Broken heart', 'Heartbreak'], ['☁️9️⃣', 'Phrase', 'Cloud nine', 'On cloud nine'],
  ['🐘🏠', 'Phrase', 'Elephant in the room'], ['🔔🔔💍', 'Phrase', 'Wedding bells'], ['💋🌙', 'Phrase', 'Kiss goodnight', 'Goodnight kiss'],
  ['🦋🦋🤰', 'Phrase', 'Butterflies in my stomach', 'Butterflies in your stomach', 'Butterflies'], ['❤️👀1️⃣', 'Phrase', 'Love at first sight'],
  ['🐝🧶', 'Phrase', 'Busy bee', 'Busy as a bee'], ['⏳⏳', 'Phrase', 'Time flies', 'Hourglass'], ['🔥👖', 'Phrase', 'Liar liar pants on fire', 'Pants on fire'],
  ['🌍✈️', 'Phrase', 'Around the world', 'Travel the world'], ['🍕🌙', 'Phrase', 'Late night pizza', 'Pizza night'], ['💌📮', 'Phrase', 'Love letter'],
];
const ER_TRIES = 3;
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9 ]/g, '').replace(/^(the|a|an) /, '').replace(/\s+/g, '');
function newEr(round, prev) {
  const seen = (prev && prev.seen) || [];
  return { round, idx: fresh(RIDDLES.length, seen), seen, guesses: { a: [], b: [] }, solvedAt: { a: 0, b: 0 }, out: { a: false, b: false }, hint: { a: false, b: false }, winner: null, over: false, score: (prev && prev.score) || { a: 0, b: 0, d: 0 } };
}
function erFinish(g) {
  if (!g.over && (g.solvedAt.a || g.out.a) && (g.solvedAt.b || g.out.b)) {
    g.over = true;
    const sa = g.solvedAt.a, sb = g.solvedAt.b;
    g.winner = sa && (!sb || sa < sb) ? 'a' : sb && (!sa || sb < sa) ? 'b' : sa && sb ? 'd' : null;
    if (g.winner) g.score[g.winner]++;
  }
}
function er(room, slot, msg, t) {
  const g = room.games.er;
  if (msg.t === 'er.next') { room.games.er = newEr(g.round + 1, g); return null; } // skipping mid-round scores nobody
  if (g.over) return 'This riddle is done. Tap Next';
  if (g.solvedAt[slot] || g.out[slot]) return 'You are done with this one. Waiting for your partner';
  if (msg.t === 'er.hint') { g.hint[slot] = true; return null; }
  if (msg.t === 'er.giveup') { g.out[slot] = true; erFinish(g); return null; }
  if (msg.t !== 'er.guess') return 'Unknown action';
  const guess = clamp(msg.text, 60); if (!guess) return 'Type a guess';
  const r = RIDDLES[g.idx];
  const right = r.slice(2).some((a) => norm(a) === norm(guess));
  g.guesses[slot].push({ w: guess, ok: right });
  if (right) g.solvedAt[slot] = t || Date.now();
  else if (g.guesses[slot].length >= ER_TRIES) g.out[slot] = true;
  erFinish(g);
  return null;
}
function erView(room, slot) {
  const g = room.games.er; const p = other(slot); const r = RIDDLES[g.idx];
  const hint = r[2].split(' ').map((w) => w[0] + w.slice(1).replace(/[a-z0-9]/gi, '_')).join(' ');
  return {
    round: g.round, emoji: r[0], cat: r[1], tries: ER_TRIES, mine: g.guesses[slot], solved: !!g.solvedAt[slot], out: g.out[slot],
    hint: g.hint[slot] || g.over ? hint : null, words: r[2].split(' ').length,
    partner: { n: g.guesses[p].length, solved: !!g.solvedAt[p], out: g.out[p], guesses: g.over ? g.guesses[p] : null },
    answer: g.over ? r[2] : null, over: g.over, winner: g.winner, score: g.score,
  };
}

// ================= Uno =================
const COLS = ['r', 'y', 'g', 'b'];
function unoDeck() {
  const d = [];
  for (const c of COLS) {
    d.push(c + '0');
    for (let n = 1; n <= 9; n++) d.push(c + n, c + n);
    for (const a of ['S', 'R', 'D']) d.push(c + a, c + a);
  }
  for (let i = 0; i < 4; i++) d.push('W', 'W4');
  return shuffle(d);
}
const isWild = (c) => c === 'W' || c === 'W4';
const val = (c) => (isWild(c) ? c : c.slice(1));
function unoDraw(g, slot, n) {
  for (let i = 0; i < n; i++) {
    if (!g.deck.length) { const top = g.pile.pop(); g.deck = shuffle(g.pile); g.pile = [top]; }
    if (!g.deck.length) return; // every card is in someone's hand
    g.hands[slot].push(g.deck.pop());
  }
}
function newUno(starter, round, score) {
  const g = { round, deck: unoDeck(), pile: [], hands: { a: [], b: [] }, turn: starter, starter, color: null, drew: false, winner: null, last: null, score: score || { a: 0, b: 0 } };
  for (let i = 0; i < 7; i++) { unoDraw(g, 'a', 1); unoDraw(g, 'b', 1); }
  // start on a plain number card
  let i = g.deck.findIndex((c) => /^[rygb]\d$/.test(c)); const first = g.deck.splice(i, 1)[0];
  g.pile.push(first); g.color = first[0];
  return g;
}
function playable(g, c) { return isWild(c) || c[0] === g.color || val(c) === val(g.pile[g.pile.length - 1]); }
function uno(room, slot, msg) {
  let g = room.games.uno; const p = other(slot);
  if (msg.t === 'uno.again') { if (!g.winner) return 'Finish this game first'; room.games.uno = newUno(other(g.starter), g.round + 1, g.score); return null; }
  if (g.winner) return 'Game over. Tap Play again';
  if (g.turn !== slot) return 'It is not your turn';
  if (msg.t === 'uno.draw') {
    if (g.drew) return 'You already drew. Play it or pass';
    unoDraw(g, slot, 1); g.drew = true; g.last = { by: slot, act: 'draw' }; return null;
  }
  if (msg.t === 'uno.pass') {
    if (!g.drew) return 'Draw a card first';
    g.drew = false; g.turn = p; g.last = { by: slot, act: 'pass' }; return null;
  }
  if (msg.t !== 'uno.play') return 'Unknown action';
  const i = msg.i | 0; const c = g.hands[slot][i];
  if (!c) return 'That card is not in your hand';
  if (!playable(g, c)) return 'That card doesn’t match the colour or number';
  if (isWild(c) && !COLS.includes(msg.color)) return 'Choose a colour';
  g.hands[slot].splice(i, 1); g.pile.push(c); g.drew = false;
  g.color = isWild(c) ? msg.color : c[0];
  const v = val(c); let again = false;
  if (v === 'S' || v === 'R') again = true; // with two players, reverse works like skip
  else if (v === 'D') { unoDraw(g, p, 2); again = true; }
  else if (v === 'W4') { unoDraw(g, p, 4); again = true; }
  g.last = { by: slot, act: 'play', card: c, color: g.color };
  if (!g.hands[slot].length) { g.winner = slot; g.score[slot]++; return null; }
  g.turn = again ? slot : p;
  return null;
}
function unoView(room, slot) {
  const g = room.games.uno; const p = other(slot);
  return {
    round: g.round, hand: g.hands[slot], partnerCount: g.hands[p].length, top: g.pile[g.pile.length - 1], color: g.color,
    turn: g.turn, drew: g.turn === slot ? g.drew : false, deckLeft: g.deck.length, winner: g.winner, last: g.last, score: g.score,
    partnerHand: g.winner ? g.hands[p] : null,
  };
}

// ================= Two truths and a lie =================
function newTt(teller, round, prev) {
  return { round, teller, phase: 'write', items: [], lie: null, guess: null,
    fooled: (prev && prev.fooled) || { a: 0, b: 0 }, caught: (prev && prev.caught) || { a: 0, b: 0 } };
}
function tt(room, slot, msg) {
  const g = room.games.tt;
  switch (msg.t) {
    case 'tt.write': {
      if (slot !== g.teller) return 'It is your partner’s turn to write';
      if (g.phase !== 'write') return 'Already sent';
      const t1 = clamp(msg.truths && msg.truths[0], 140), t2 = clamp(msg.truths && msg.truths[1], 140), lie = clamp(msg.lie, 140);
      if (!t1 || !t2 || !lie) return 'Write two truths and one lie';
      const order = shuffle([0, 1, 2]); const src = [t1, t2, lie];
      g.items = order.map((k) => src[k]); g.lie = order.indexOf(2); g.phase = 'guess'; return null;
    }
    case 'tt.guess': {
      if (slot === g.teller) return 'You wrote these. Your partner guesses';
      if (g.phase !== 'guess') return 'Not now';
      const i = msg.i | 0; if (i < 0 || i > 2) return 'Pick one';
      g.guess = i; g.phase = 'done';
      if (i === g.lie) g.caught[slot]++; else g.fooled[g.teller]++;
      return null;
    }
    case 'tt.next': {
      if (g.phase === 'guess') return 'Guess first';
      room.games.tt = newTt(other(g.teller), g.round + 1, g); return null;
    }
  }
  return 'Unknown action';
}
function ttView(room, slot) {
  const g = room.games.tt; const teller = slot === g.teller;
  return { round: g.round, iAmTeller: teller, phase: g.phase, items: g.items, lie: teller || g.phase === 'done' ? g.lie : null, guess: g.guess, fooled: g.fooled, caught: g.caught };
}


// ================= Bingo =================
// 75-ball bingo: each player gets a random 5x5 card (columns B 1-15, I 16-30, N 31-45, G 46-60, O 61-75, FREE centre).
// Players take turns calling a random unused number; a line (row, column or diagonal) of called numbers wins.
const BG_LINES = (() => {
  const L = [];
  for (let r = 0; r < 5; r++) L.push([0, 1, 2, 3, 4].map((c) => r * 5 + c));
  for (let c = 0; c < 5; c++) L.push([0, 1, 2, 3, 4].map((r) => r * 5 + c));
  L.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20]);
  return L;
})();
const bgLetter = (n) => (n <= 15 ? 'B' : n <= 30 ? 'I' : n <= 45 ? 'N' : n <= 60 ? 'G' : 'O');
function bgCard() {
  const card = [];
  for (let c = 0; c < 5; c++) {
    const pool = shuffle([...Array(15).keys()].map((i) => c * 15 + i + 1)).slice(0, 5);
    for (let r = 0; r < 5; r++) card[r * 5 + c] = pool[r];
  }
  card[12] = 0;
  return card;
}
const bgMarks0 = () => { const m = Array(25).fill(false); m[12] = true; return m; };
function newBingo(starter, round, score, auto) {
  return { round, starter, turn: starter, cards: { a: bgCard(), b: bgCard() }, marks: { a: bgMarks0(), b: bgMarks0() },
    called: [], winner: null, winLine: null, score: score || { a: 0, b: 0 }, auto: auto || { a: false, b: false } };
}
const bgCalled = (g, n) => n === 0 || g.called.includes(n);
function bgAuto(g) { // auto-mark: every called number on an auto player's card is marked for them
  for (const s of ['a', 'b']) if (g.auto[s]) g.cards[s].forEach((n, i) => { if (bgCalled(g, n)) g.marks[s][i] = true; });
}
// a line counts when every cell in it holds a called number and is marked on the player's card
function bgWinLine(g, slot) {
  const card = g.cards[slot], marks = g.marks[slot];
  return BG_LINES.find((L) => L.every((i) => marks[i] && bgCalled(g, card[i]))) || null;
}
function bingo(room, slot, msg) {
  const g = room.games.bingo; const p = other(slot);
  switch (msg.t) {
    case 'bingo.call': {
      if (g.winner) return 'This game is over. Start a rematch!';
      if (g.turn !== slot) return 'Wait for your turn';
      const left = []; for (let n = 1; n <= 75; n++) if (!g.called.includes(n)) left.push(n);
      if (!left.length) return 'Every number has been called';
      g.called.push(pick(left)); bgAuto(g); g.turn = p; return null;
    }
    case 'bingo.mark': {
      if (g.winner) return 'This game is over';
      const i = msg.i | 0; if (i < 0 || i > 24 || i === 12) return 'That spot can’t be changed';
      const n = g.cards[slot][i];
      if (!g.called.includes(n)) return bgLetter(n) + '-' + n + ' hasn’t been called yet';
      g.marks[slot][i] = !g.marks[slot][i]; return null;
    }
    case 'bingo.auto': {
      g.auto[slot] = !!msg.on;
      if (g.auto[slot] && !g.winner) bgAuto(g);
      return null;
    }
    case 'bingo.claim': {
      if (g.winner) return 'This game is already over';
      const L = bgWinLine(g, slot);
      if (!L) {
        // gentle hint: is there a line of called numbers that just isn't marked?
        const card = g.cards[slot];
        const unmarked = BG_LINES.some((l) => l.every((i) => bgCalled(g, card[i])));
        return unmarked ? 'You have a line! Tap those numbers to mark them, then press BINGO! 😊' : 'Not yet! Keep going 💪';
      }
      g.winner = slot; g.winLine = L; g.score[slot]++; return null;
    }
    case 'bingo.again': {
      if (!g.winner) return 'Finish this game first';
      room.games.bingo = newBingo(other(g.starter), g.round + 1, g.score, g.auto); return null;
    }
  }
  return 'Unknown action';
}
function bingoView(room, slot) {
  const g = room.games.bingo; const p = other(slot);
  const last = g.called.length ? g.called[g.called.length - 1] : null;
  return {
    round: g.round, turn: g.turn, card: g.cards[slot], marks: g.marks[slot], called: g.called,
    last: last == null ? null : { n: last, l: bgLetter(last) }, left: 75 - g.called.length,
    winner: g.winner, winLine: g.winLine, score: g.score, auto: !!g.auto[slot],
    partnerMarks: g.marks[p], partnerMarked: g.marks[p].filter(Boolean).length,
    partnerCard: g.winner ? g.cards[p] : null,
  };
}

function ensureGames(room) {
  const gm = room.games || (room.games = {});
  if (!gm.er) gm.er = newEr(1, null);
  if (!gm.uno) gm.uno = newUno('a', 1, null);
  if (!gm.tt) gm.tt = newTt('a', 1, null);
  if (!gm.bingo) gm.bingo = newBingo('a', 1, null, null);
}
const PREFIX = { er, uno, tt, bingo };
function handle(room, slot, msg, t) { const fn = PREFIX[msg.t.split('.')[0]]; if (!fn) return undefined; ensureGames(room); return fn(room, slot, msg, t); }
function views(room, slot) { ensureGames(room); return { er: erView(room, slot), uno: unoView(room, slot), tt: ttView(room, slot), bingo: bingoView(room, slot) }; }
module.exports = { ensureGames, handle, views, PREFIX, RIDDLES, unoDeck, playable, norm };
