'use strict';
// Cute animal cards: the catalog (shared by the server and the phone) and the art, drawn as original SVG.
// No outside images, no characters from anywhere else: every animal is built from simple shapes here.
(function (root) {
  const RARITIES = [
    { k: 'common', name: 'Common', w: 62 },
    { k: 'rare', name: 'Rare', w: 27 },
    { k: 'epic', name: 'Epic', w: 9 },
    { k: 'legendary', name: 'Legendary', w: 2 },
  ];
  // id, name, rarity, line on the card, look
  const A = (id, name, r, line, look) => ({ id, name, r, line, look });
  const ANIMALS = [
    A('kitten', 'Kitten', 'common', 'Naps in sunbeams, purrs on cue.', { head: '#f6b26b', muz: '#fff1de', ears: 'cat', inner: '#ffb3b3', nose: 'pink', whisk: 1, pat: 'tabby', patc: '#e08d3c' }),
    A('puppy', 'Puppy', 'common', 'Wags first, asks questions later.', { head: '#e2b07a', muz: '#fff1de', ears: 'floppy', earc: '#9a6038', nose: 'black', tongue: 1, pat: 'patch', patc: '#b97a48' }),
    A('bunny', 'Bunny', 'common', 'Hops into your heart.', { head: '#f7f1f1', muz: '#ffffff', ears: 'bunny', inner: '#ffb7c9', nose: 'pink', teeth: 1, whisk: 1 }),
    A('hamster', 'Hamster', 'common', 'Cheeks full of snacks and love.', { head: '#f2c086', muz: '#fff7ec', ears: 'tiny', inner: '#ffb7c9', nose: 'pink', cheeks: 1, whisk: 1 }),
    A('chick', 'Chick', 'common', 'Small, fluffy and very loud.', { head: '#ffe066', muz: null, ears: 'none', beak: 'chick', tuft: '#ffd23f', body: '#ffe066' }),
    A('duckling', 'Duckling', 'common', 'Follows you everywhere.', { head: '#ffd84d', muz: null, ears: 'none', beak: 'duck', tuft: '#ffc933', body: '#ffd84d', bow: '#7fb5ff' }),
    A('piglet', 'Piglet', 'common', 'Rolls in mud, still adorable.', { head: '#ffb8c8', muz: null, ears: 'pig', inner: '#ff8fae', nose: 'snout' }),
    A('mouse', 'Mouse', 'common', 'Quiet as a whisper, sweet as cheese.', { head: '#cfcfdc', muz: '#f1f1f7', ears: 'mouse', inner: '#ffb7c9', nose: 'pink', whisk: 1 }),
    A('frog', 'Frog', 'common', 'Ribbit means I love you.', { head: '#8fd694', muz: '#c9f2c4', ears: 'none', frog: 1, nose: 'none', smile: 1 }),
    A('hedgehog', 'Hedgehog', 'common', 'Prickly outside, soft inside.', { head: '#f1dcc2', muz: '#fff4e6', ears: 'tiny', inner: '#e6b3a1', nose: 'black', spikes: '#8a5a3c' }),
    A('lamb', 'Lamb', 'common', 'Counts you instead of sheep.', { head: '#fff6ea', muz: '#fff6ea', ears: 'lamb', earc: '#f0d9c0', inner: '#ffc7cf', nose: 'pink', wool: '#ffffff' }),
    A('calf', 'Calf', 'common', 'Moo-ving closer every day.', { head: '#ffffff', muz: '#ffc7cf', bigmuz: 1, ears: 'lamb', earc: '#ffffff', inner: '#ffc7cf', nose: 'none', horns: '#f4d35e', pat: 'cow', patc: '#3a3036' }),
    A('bearcub', 'Bear cub', 'common', 'Professional hugger.', { head: '#b07a4f', muz: '#e9c9a6', ears: 'round', inner: '#e9c9a6', nose: 'black' }),
    A('shiba', 'Shiba pup', 'common', 'Much love. Very cute. Wow.', { head: '#f0a04b', muz: '#fff6ea', ears: 'cat', inner: '#fff1de', nose: 'black', cheekw: 1, brows: '#fff6ea' }),

    A('fox', 'Fox', 'rare', 'Clever, curious, cuddly.', { head: '#f28c3a', muz: '#ffffff', ears: 'fox', inner: '#3a2a2a', nose: 'black', cheekw: 1, whisk: 1 }),
    A('panda', 'Panda', 'rare', 'Black, white and loved all over.', { head: '#ffffff', muz: '#ffffff', ears: 'round', earc: '#2b2b33', inner: '#2b2b33', nose: 'black', pat: 'panda', patc: '#2b2b33', body: '#2b2b33', belly: '#ffffff' }),
    A('koala', 'Koala', 'rare', 'Hangs on to you, always.', { head: '#a9abbb', muz: '#a9abbb', ears: 'koala', inner: '#f3f3f8', nose: 'koala' }),
    A('raccoon', 'Raccoon', 'rare', 'Steals snacks and hearts.', { head: '#9ea0ad', muz: '#f3f3f8', ears: 'cat', inner: '#5c5d6b', nose: 'black', pat: 'mask', patc: '#3e3f4b', whisk: 1 }),
    A('penguin', 'Penguin', 'rare', 'Waddles straight to you.', { head: '#2f3a55', muz: null, ears: 'none', beak: 'chick', face: 'penguin', body: '#2f3a55', belly: '#ffffff' }),
    A('owl', 'Owl', 'rare', 'Up all night thinking of you.', { head: '#a87a55', muz: null, ears: 'tufts', earc: '#8a5f3f', beak: 'owl', owl: 1, body: '#a87a55', belly: '#f3dcc0' }),
    A('otter', 'Otter', 'rare', 'Holds hands so you never drift apart.', { head: '#9c6b4a', muz: '#efd5bd', ears: 'tiny', inner: '#7a5036', nose: 'black', whisk: 1, shell: 1 }),
    A('seal', 'Seal pup', 'rare', 'Big eyes, bigger heart.', { head: '#e6ecf3', muz: '#ffffff', ears: 'none', nose: 'black', whisk: 1, bigeyes: 1, body: '#e6ecf3' }),
    A('fawn', 'Fawn', 'rare', 'Gentle steps, soft heart.', { head: '#cf905e', muz: '#fff1de', ears: 'deer', inner: '#ffd9c2', nose: 'black', pat: 'fawn', patc: '#fff6ea' }),
    A('sloth', 'Sloth', 'rare', 'Takes it slow. Loves you fast.', { head: '#c9ad8a', muz: '#f3e6d2', ears: 'none', nose: 'black', pat: 'sloth', patc: '#6e5440', smile: 1 }),
    A('monkey', 'Monkey', 'rare', 'Bananas about you.', { head: '#9a6541', muz: '#f2d2ae', face: 'monkey', ears: 'monkey', inner: '#f2d2ae', nose: 'dots', tuft: '#9a6541' }),

    A('redpanda', 'Red panda', 'epic', 'Fluffy fire, cozy soul.', { head: '#d9622b', muz: '#ffffff', ears: 'redpanda', inner: '#ffffff', nose: 'black', pat: 'redpanda', patc: '#ffffff', body: '#5a2a1a' }),
    A('tiger', 'Tiger cub', 'epic', 'Tiny roar, huge heart.', { head: '#f28c2e', muz: '#ffffff', ears: 'round', inner: '#ffffff', nose: 'pink', pat: 'tiger', patc: '#3a2626', whisk: 1 }),
    A('lion', 'Lion cub', 'epic', 'King of the cuddles.', { head: '#f1bf63', muz: '#fff1de', ears: 'round', inner: '#d98f3c', nose: 'brown', mane: '#d9822b' }),
    A('polarbear', 'Polar bear', 'epic', 'Warm hugs from the cold north.', { head: '#f4f9ff', muz: '#ffffff', ears: 'round', inner: '#dbe8f5', nose: 'black', scarf: '#ff8a7a' }),
    A('axolotl', 'Axolotl', 'epic', 'Always smiling, never sad.', { head: '#ffb3cf', muz: null, ears: 'none', gills: '#ff6fa6', nose: 'none', smile: 1, wide: 1 }),
    A('snowleopard', 'Snow leopard', 'epic', 'Rare, soft and a little mysterious.', { head: '#e9ecf0', muz: '#ffffff', ears: 'round', inner: '#c7ccd6', nose: 'pink', pat: 'spots', patc: '#5c6270', whisk: 1 }),
    A('bat', 'Bat', 'epic', 'Hangs upside down to see you smile.', { head: '#7d6a9a', muz: '#b7a6d3', ears: 'bat', inner: '#e6a3c7', nose: 'pink', fangs: 1, wings: '#5f4f7d' }),

    A('unicorn', 'Unicorn', 'legendary', 'Magic is real. Look at us.', { head: '#ffffff', muz: '#fff0f6', ears: 'cat', inner: '#ffc7dd', nose: 'none', horn: 1, rainbow: 1, lashes: 1 }),
    A('dragon', 'Baby dragon', 'legendary', 'Breathes tiny heart-shaped flames.', { head: '#8fe0b8', muz: '#e9fff3', ears: 'none', dhorns: '#ffe08a', nose: 'dots', wings: '#5fbf93', spines: '#ff9bb3', belly: '#fff3c4', body: '#8fe0b8' }),
    A('kitsune', 'Kitsune', 'legendary', 'Nine tails, one true love.', { head: '#ffffff', muz: '#ffffff', ears: 'fox', inner: '#ff6f7d', nose: 'pink', tails: 9, mark: '#ff6f7d', lashes: 1 }),
    A('moonkitty', 'Moon kitty', 'legendary', 'Born from a wish on a shooting star.', { head: '#3c4a8a', muz: '#5868ad', ears: 'cat', inner: '#ffd3f0', nose: 'pink', stars: 1, moon: '#ffe08a', whisk: 1, eyec: '#ffe08a' }),
  ];
  const BY_ID = Object.fromEntries(ANIMALS.map((a) => [a.id, a]));

  // ---------- art ----------
  // Every animal is drawn from simple original shapes: soft gradients, a gentle outline in a darker tint of its own colour,
  // glossy eyes, little paws holding a heart, and a small tail where the animal has one. No filters or images, so it stays light on a phone.
  const el = (tag, attrs, inner) => '<' + tag + Object.entries(attrs).map(([k, v]) => ' ' + k + '="' + v + '"').join('') + (inner == null ? '/>' : '>' + inner + '</' + tag + '>');
  const C = (cx, cy, r, fill, x) => el('circle', { cx, cy, r, fill, ...(x || {}) });
  const E = (cx, cy, rx, ry, fill, x) => el('ellipse', { cx, cy, rx, ry, fill, ...(x || {}) });
  const P = (d, fill, x) => el('path', { d, fill, ...(x || {}) });
  const ink = '#3a2a30';
  const hex = (c) => { c = String(c).replace('#', ''); if (c.length === 3) c = c.replace(/./g, '$&$&'); return [0, 2, 4].map((i) => parseInt(c.substr(i, 2), 16)); };
  const toHex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (c, d, t) => { const a = hex(c), b = hex(d); return toHex(a.map((v, i) => v + (b[i] - v) * t)); };
  const lum = (c) => { const [r, g, b] = hex(c); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  const star4 = (x, y, s, fill, x2) => P('M' + x + ' ' + (y - s) + ' Q' + x + ' ' + y + ' ' + (x + s) + ' ' + y + ' Q' + x + ' ' + y + ' ' + x + ' ' + (y + s) + ' Q' + x + ' ' + y + ' ' + (x - s) + ' ' + y + ' Q' + x + ' ' + y + ' ' + x + ' ' + (y - s) + ' Z', fill, x2);
  const HEART = 'M60 113 C48 105 50 96 56 97 C58.6 97.3 60 99.3 60 100.6 C60 99.3 61.4 97.3 64 97 C70 96 72 105 60 113 Z';

  // little tails that peek out beside the body (drawn behind it)
  const TAILS = {
    kitten: (T) => T.rope('M84 114 C106 114 110 92 98 84', '#f6b26b', 8, '#e08d3c'),
    puppy: (T) => T.rope('M85 113 C100 110 104 100 100 90', '#e2b07a', 7),
    shiba: (T) => T.rope('M85 114 C110 116 108 86 92 92', '#f0a04b', 9, '#fff6ea'),
    fox: (T) => [T.blob(100, 100, 10, 22, '#f28c3a', 32), T.blob(110, 84, 6, 9, '#ffffff', 32)],
    raccoon: (T) => T.rope('M85 114 C108 116 112 96 100 88', '#9ea0ad', 9, '#3e3f4b'),
    mouse: (T) => T.rope('M86 118 C106 122 110 102 100 96', '#ffb7c9', 3),
    tiger: (T) => T.rope('M85 114 C108 114 112 94 98 86', '#f28c2e', 8, '#3a2626'),
    lion: (T) => [T.rope('M85 116 C104 118 110 100 102 90', '#f1bf63', 5), T.blob(102, 88, 6.5, 8, '#d9822b', 20)],
    bunny: () => [],
    redpanda: (T) => T.rope('M85 114 C110 116 112 92 98 86', '#d9622b', 11, '#5a2a1a'),
    snowleopard: (T) => T.rope('M85 114 C112 118 114 92 98 86', '#e9ecf0', 10, '#5c6270'),
    moonkitty: (T) => [T.rope('M84 114 C106 116 110 92 98 82', '#3c4a8a', 8), star4(99, 80, 6, '#ffe08a')],
    unicorn: (T) => ['#b79cff', '#ff9bd2', '#7fd0ff'].map((c, i) => T.rope('M85 ' + (112 + i * 2) + ' C112 ' + (114 + i * 3) + ' 114 ' + (88 + i * 3) + ' 98 ' + (84 + i * 3), c, 5)),
    dragon: (T) => [T.rope('M85 116 C108 120 114 104 108 94', '#8fe0b8', 8), P('M108 86 L114 98 L102 96 Z', '#ff9bb3', T.ol('#ff9bb3'))],
    otter: (T) => T.rope('M85 118 C106 124 112 112 108 102', '#9c6b4a', 9),
    monkey: (T) => T.rope('M85 117 C112 122 114 92 96 96', '#9a6541', 6),
    fawn: (T) => [T.blob(91, 113, 6, 4, '#fff6ea', -20)],
    axolotl: (T) => [T.blob(96, 114, 14, 6, '#ffb3cf', -18), T.blob(98, 112, 8, 3, '#ff6fa6', -18)],
    piglet: (T) => [P('M87 113 q12 -2 8 -10 q-6 -4 -9 3', 'none', { stroke: '#e07a98', 'stroke-width': 3, 'stroke-linecap': 'round' })],
    panda: (T) => [T.blob(92, 114, 5, 5, '#ffffff', 0)],
    calf: (T) => [T.rope('M85 116 C104 118 108 102 102 94', '#ffffff', 4, '#3a3036'), T.blob(102, 92, 4, 6, '#3a3036', 20)],
    hamster: () => [], lamb: (T) => [T.blob(91, 114, 7, 6, '#fff6ea', 0)],
    sloth: (T) => [T.blob(92, 114, 6, 5, '#c9ad8a', 0)],
    bearcub: (T) => [T.blob(92, 114, 5, 5, '#b07a4f', 0)],
    polarbear: (T) => [T.blob(92, 114, 5, 5, '#f4f9ff', 0)],
  };
  const FEET = { penguin: '#ffa23f', chick: '#ffa23f', duckling: '#ff9f43', owl: '#e8a13f', frog: '#7fcf86' };
  const SPARK = { epic: ['#ffffff', '#d9b8ff'], legendary: ['#fff6c8', '#ffffff', '#ffd1ec', '#ffe08a'] };

  const CACHE = {};
  function draw(id, opt) {
    const a = BY_ID[id]; if (!a) return '';
    const sil = !!(opt && opt.silhouette);
    const ck = id + (sil ? '~' : ''); if (CACHE[ck]) return CACHE[ck];
    const L = a.look; const hc = L.head;
    const defs = [], gm = {};
    const grad = (c) => {
      if (sil || !/^#/.test(c)) return c;
      if (gm[c]) return 'url(#' + gm[c] + ')';
      const gid = 'g' + id + defs.length; gm[c] = gid;
      defs.push('<radialGradient id="' + gid + '" cx=".36" cy=".26" r=".92"><stop offset="0" stop-color="' + mix(c, '#ffffff', 0.4) + '"/><stop offset=".5" stop-color="' + c + '"/><stop offset="1" stop-color="' + mix(c, '#5a2a3c', 0.2) + '"/></radialGradient>');
      return 'url(#' + gid + ')';
    };
    const edge = (c) => (lum(c) > 0.8 ? mix(c, '#7a4a66', 0.34) : mix(c, '#2a1220', 0.4));
    const ol = (c, w) => (sil ? {} : { stroke: edge(c), 'stroke-width': w || 1.6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
    const Co = (cx, cy, r, c, x) => C(cx, cy, r, grad(c), { ...ol(c), ...x });
    const Eo = (cx, cy, rx, ry, c, x) => E(cx, cy, rx, ry, grad(c), { ...ol(c), ...x });
    const Po = (d, c, x) => P(d, grad(c), { ...ol(c), ...x });
    const rope = (d, c, w, ring) => (sil ? [P(d, 'none', { stroke: c, 'stroke-width': w })] : [
      P(d, 'none', { stroke: edge(c), 'stroke-width': w + 3, 'stroke-linecap': 'round' }),
      P(d, 'none', { stroke: c, 'stroke-width': w, 'stroke-linecap': 'round' }),
      ...(ring ? [P(d, 'none', { stroke: ring, 'stroke-width': w, 'stroke-dasharray': '3.5 6.5', 'stroke-linecap': 'butt', opacity: 0.85 })] : []),
    ]).join('');
    const blob = (cx, cy, rx, ry, c, rot) => Eo(cx, cy, rx, ry, c, { transform: 'rotate(' + rot + ' ' + cx + ' ' + cy + ')' });
    const back = [], body = [], head = [], face = [], front = [], fx = [];

    // ---- behind everything: tails, wings, mane, spikes ----
    if (TAILS[id]) { const t = TAILS[id]({ rope, blob, ol }); back.push(...[].concat(t)); }
    if (L.tails) {
      for (let i = 0; i < L.tails; i++) {
        const ang = -82 + (164 / (L.tails - 1)) * i;
        const g = (inner) => el('g', { transform: 'rotate(' + ang + ' 60 82)' }, inner);
        back.push(g(Eo(60, 44, 10, 28, '#ffffff', { stroke: '#e9b4c2' }) + (sil ? '' : E(60, 46, 4.2, 18, '#fff0f4', { opacity: 0.9 }) + E(60, 22, 7, 8, '#ff9fb0'))));
      }
    }
    if (L.wings) {
      const wc = L.wings, wl = mix(wc, '#ffffff', 0.25);
      const wing = (m) => { const X = (x) => (m ? 120 - x : x); return Po('M' + X(36) + ' 92 C' + X(12) + ' 82 ' + X(2) + ' 62 ' + X(10) + ' 48 C' + X(14) + ' 58 ' + X(20) + ' 60 ' + X(26) + ' 58 C' + X(24) + ' 68 ' + X(30) + ' 78 ' + X(40) + ' 82 Z', wc) + (sil ? '' : P('M' + X(36) + ' 90 L' + X(12) + ' 54 M' + X(36) + ' 90 L' + X(22) + ' 66', 'none', { stroke: wl, 'stroke-width': 1.3, 'stroke-linecap': 'round', opacity: 0.7 })); };
      back.push(wing(0), wing(1));
    }
    if (L.mane) {
      for (let i = 0; i < 14; i++) { const t = (i / 14) * Math.PI * 2; back.push(Co(60 + Math.cos(t) * 33, 56 + Math.sin(t) * 31, 13, L.mane)); }
      if (!sil) for (let i = 0; i < 9; i++) { const t = (i / 9) * Math.PI * 2 + 0.3; back.push(C(60 + Math.cos(t) * 31, 57 + Math.sin(t) * 29, 8, mix(L.mane, '#ffd89a', 0.35), { opacity: 0.8 })); }
    }
    if (L.spikes) {
      let d = ''; for (let i = 0; i < 13; i++) { const t = Math.PI + (i / 12) * Math.PI; const t2 = Math.PI + ((i + 0.5) / 12) * Math.PI; d += (i ? 'L' : 'M') + (60 + Math.cos(t) * 33).toFixed(1) + ' ' + (58 + Math.sin(t) * 31).toFixed(1) + ' L' + (60 + Math.cos(t2) * 47).toFixed(1) + ' ' + (58 + Math.sin(t2) * 44).toFixed(1) + ' ';
      }
      back.push(Po(d + 'L93 70 L27 70 Z', L.spikes));
      if (!sil) { let q = ''; for (let i = 0; i < 9; i++) { const t2 = Math.PI + ((i + 1.1) / 12) * Math.PI; q += 'M' + (60 + Math.cos(t2) * 38).toFixed(1) + ' ' + (58 + Math.sin(t2) * 35).toFixed(1) + ' L' + (60 + Math.cos(t2) * 45).toFixed(1) + ' ' + (58 + Math.sin(t2) * 42).toFixed(1) + ' '; } back.push(P(q, 'none', { stroke: mix(L.spikes, '#ffffff', 0.45), 'stroke-width': 1, 'stroke-linecap': 'round' })); }
    }
    if (L.gills) { for (const s of [-1, 1]) for (let i = 0; i < 3; i++) back.push(el('g', { transform: 'rotate(' + (s * (62 + i * 24)) + ' 60 58)' }, Eo(60, 16, 6, 15, L.gills) + (sil ? '' : E(60, 14, 2.4, 9, mix(L.gills, '#ffffff', 0.5), { opacity: 0.7 })))); }
    if (L.spines) back.push(Po('M50 28 L54 13 L58 25 L62 11 L66 25 L70 13 L72 29 Z', L.spines));
    if (L.rainbow) { ['#ff8a7a', '#ffc27a', '#f4d35e', '#8fd694', '#7fb5ff', '#b79cff'].forEach((c, i, arr) => { const k = arr.length - 1 - i; back.push(P('M' + (62 + k * 3.4) + ' 26 C' + (92 + k * 3) + ' 20 ' + (108 + k * 2.2) + ' 52 ' + (100 + k * 3.4) + ' 86', 'none', { stroke: c, 'stroke-width': 7.5, 'stroke-linecap': 'round' })); }); }

    // ---- body, arms holding a heart, feet ----
    const bc = L.body || hc;
    const fc = FEET[id] || bc;
    if (!sil) fx.push(E(60, 126.5, 33, 3.4, '#2a1220', { opacity: 0.16 }));
    body.push(Eo(45, 124, 9.5, 5.4, fc), Eo(75, 124, 9.5, 5.4, fc));
    if (!sil && !FEET[id]) body.push(E(45, 125.4, 4.4, 2.6, '#ffb6c8', { opacity: 0.8 }), E(75, 125.4, 4.4, 2.6, '#ffb6c8', { opacity: 0.8 }));
    body.push(Po('M30 112 C28 92 42 84 60 84 C78 84 92 92 90 112 C89 123 76 126 60 126 C44 126 31 123 30 112 Z', bc));
    const bel = L.belly || mix(L.muz || '#ffffff', '#ffffff', 0.5);
    if (!sil) body.push(E(60, 108, 17, 15, grad(bel), { opacity: L.belly ? 1 : 0.75 }));
    if (L.shell) body.push(Po('M52 100 Q60 86 68 100 Z', '#ffd3e0'), sil ? '' : P('M56 99 L60 91 L64 99', 'none', { stroke: '#f49ab5', 'stroke-width': 1 }));
    else if (!L.scarf && !L.bow && !sil) body.push(P(HEART, '#ff6f8e', { stroke: '#c93a60', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }), P('M54 100 Q55 98.5 57 99', 'none', { stroke: '#ffd0dc', 'stroke-width': 1.3, 'stroke-linecap': 'round' }));
    // arms
    body.push(Eo(40.5, 104, 6.4, 9.6, bc, { transform: 'rotate(-26 40.5 104)' }), Eo(79.5, 104, 6.4, 9.6, bc, { transform: 'rotate(26 79.5 104)' }));
    if (!sil) body.push(P('M42.5 108.4 l0 2.4 M45.6 107.2 l0 2.4 M77.5 108.4 l0 2.4 M74.4 107.2 l0 2.4', 'none', { stroke: mix(bc, '#2a1220', 0.34), 'stroke-width': 1, 'stroke-linecap': 'round' }));
    if (L.scarf) {
      body.push(Po('M31 86 Q60 100 89 86 L90 95 Q60 109 30 95 Z', L.scarf), Po('M69 94 L78 96 L76 114 L66 111 Z', L.scarf));
      if (!sil) body.push(P('M44 94 l4 5 M54 97 l3 5 M66 97 l-1 5 M76 94 l-3 5 M71 101 l5 1.4 M70 106 l5 1.6', 'none', { stroke: mix(L.scarf, '#ffffff', 0.6), 'stroke-width': 1.5, 'stroke-linecap': 'round' }));
    }
    if (L.bow) body.push(Po('M50 88 L58 92 L50 97 Z M70 88 L62 92 L70 97 Z', L.bow), Co(60, 92.4, 3.2, L.bow));

    // ---- ears ----
    const ic = L.inner || hc; const ec = L.earc || hc;
    const inn = (d, c) => P(d, sil ? c : grad(c));
    const ears = {
      cat: () => [Po('M30 46 L33 13 L55 33 Z', ec), Po('M90 46 L87 13 L65 33 Z', ec), inn('M35.5 38 L37 21.5 L48.5 32 Z', ic), inn('M84.5 38 L83 21.5 L71.5 32 Z', ic)],
      fox: () => [Po('M27 48 L30 4 L57 33 Z', ec), Po('M93 48 L90 4 L63 33 Z', ec), inn('M34 39 L33 15.5 L49 32 Z', ic), inn('M86 39 L87 15.5 L71 32 Z', ic)],
      round: () => [Co(34, 32, 12.5, ec), Co(86, 32, 12.5, ec), inn('M34 38.5 a6.5 6.5 0 1 1 .01 0Z', ic), inn('M86 38.5 a6.5 6.5 0 1 1 .01 0Z', ic)],
      tiny: () => [Co(36, 35, 8.5, ec), Co(84, 35, 8.5, ec), C(36, 35, 4.2, grad(ic)), C(84, 35, 4.2, grad(ic))],
      mouse: () => [Co(30, 30, 17.5, ec), Co(90, 30, 17.5, ec), C(30, 30, 10.5, grad(ic)), C(90, 30, 10.5, grad(ic))],
      koala: () => [Co(27, 40, 19.5, ec), Co(93, 40, 19.5, ec), C(27, 40, 12, grad(ic)), C(93, 40, 12, grad(ic))],
      bunny: () => [Eo(45, 14, 8.5, 25, ec, { transform: 'rotate(-8 45 30)' }), Eo(75, 14, 8.5, 25, ec, { transform: 'rotate(8 75 30)' }), E(45, 15, 4.2, 18, grad(ic), { transform: 'rotate(-8 45 30)' }), E(75, 15, 4.2, 18, grad(ic), { transform: 'rotate(8 75 30)' })],
      floppy: () => [Eo(25, 56, 10.5, 21, ec, { transform: 'rotate(20 25 56)' }), Eo(95, 56, 10.5, 21, ec, { transform: 'rotate(-20 95 56)' })],
      lamb: () => [Eo(21, 50, 13.5, 7.4, ec, { transform: 'rotate(20 21 50)' }), Eo(99, 50, 13.5, 7.4, ec, { transform: 'rotate(-20 99 50)' }), E(21, 50, 8, 3.6, grad(ic), { transform: 'rotate(20 21 50)' }), E(99, 50, 8, 3.6, grad(ic), { transform: 'rotate(-20 99 50)' })],
      deer: () => [Eo(21, 42, 15.5, 7.4, ec, { transform: 'rotate(-25 21 42)' }), Eo(99, 42, 15.5, 7.4, ec, { transform: 'rotate(25 99 42)' }), E(21, 42, 9, 3.6, grad(ic), { transform: 'rotate(-25 21 42)' }), E(99, 42, 9, 3.6, grad(ic), { transform: 'rotate(25 99 42)' })],
      pig: () => [Po('M31 42 L29 17 L53 30 Z', ec), Po('M89 42 L91 17 L67 30 Z', ec), inn('M34.5 36 L33.5 22.5 L46 30 Z', ic), inn('M85.5 36 L86.5 22.5 L74 30 Z', ic)],
      bat: () => [Po('M30 48 L20 4 L55 31 Z', ec), Po('M90 48 L100 4 L65 31 Z', ec), inn('M34 39 L27 15 L49 31 Z', ic), inn('M86 39 L93 15 L71 31 Z', ic)],
      monkey: () => [Co(23, 58, 12.5, ec), Co(97, 58, 12.5, ec), C(23, 58, 7.2, grad(ic)), C(97, 58, 7.2, grad(ic))],
      redpanda: () => [Po('M28 46 Q22 12 52 28 Z', ec), Po('M92 46 Q98 12 68 28 Z', ec), inn('M32 39 Q30 21 46 30 Z', ic), inn('M88 39 Q90 21 74 30 Z', ic)],
      tufts: () => [Po('M30 42 L25 12 L49 30 Z', ec), Po('M90 42 L95 12 L71 30 Z', ec)],
      none: () => [],
    };
    head.push(...(ears[L.ears] || ears.none)());
    if (L.horns) head.push(Po('M40 31 Q33 18 42 12 Q41 23 47 28 Z', L.horns), Po('M80 31 Q87 18 78 12 Q79 23 73 28 Z', L.horns));
    if (L.dhorns) head.push(Po('M40 32 Q29 18 35 6 Q43 19 49 28 Z', L.dhorns), Po('M80 32 Q91 18 85 6 Q77 19 71 28 Z', L.dhorns));
    if (L.cheekw) head.push(Po('M29 60 L15 63 L26 69 L17 77 L34 76 Z', hc), Po('M91 60 L105 63 L94 69 L103 77 L86 76 Z', hc));
    // ---- head ----
    const hrx = L.wide ? 38 : 34, hry = L.wide ? 29 : 31;
    if (L.frog) head.push(Co(42, 35, 13.5, hc), Co(78, 35, 13.5, hc));
    head.push(Eo(60, 60, hrx, hry, hc));
    if (!sil) head.push(P('M37 47 Q44 34 61 32', 'none', { stroke: '#ffffff', 'stroke-width': 3.2, 'stroke-linecap': 'round', opacity: lum(hc) > 0.85 ? 0.7 : 0.32 }));
    if (L.wool) for (const [x, y, r] of [[38, 36, 10.5], [51, 29, 11.5], [66, 29, 11.5], [80, 36, 10.5], [60, 35, 9], [31, 46, 7.5], [89, 46, 7.5]]) head.push(Co(x, y, r, L.wool, { stroke: '#e3d2bc' }));
    if (L.tuft) head.push(Po('M53 32 Q55 19 60 28 Q63 16 67 32 Z', L.tuft));
    // ---- face patterns (flat shapes on the fur) ----
    const pc = L.patc;
    const pats = {
      tabby: () => [P('M56 31.5 L58 43 L60.5 31.5 Z M62 32 L63.4 41 L66.4 32 Z M50.6 33 L53.6 41 L55 33 Z', pc, { opacity: 0.9 })],
      patch: () => [E(77, 52, 12.5, 10.5, pc, { opacity: 0.9 })],
      cow: () => [E(42, 42, 11.5, 8.5, pc), E(82, 48, 7.5, 9.5, pc)],
      panda: () => [E(45.5, 60, 10.5, 12.5, pc, { transform: 'rotate(25 45.5 60)' }), E(74.5, 60, 10.5, 12.5, pc, { transform: 'rotate(-25 74.5 60)' })],
      mask: () => [P('M27 58 Q44 47 60 58 Q76 47 93 58 Q89 71 74 68.5 Q60 64 46 68.5 Q31 71 27 58 Z', pc)],
      fawn: () => [C(52, 40, 2.8, pc), C(62, 36, 2.4, pc), C(70, 42, 2.8, pc), C(44, 46, 2.2, pc), C(78, 48, 2.2, pc), C(58, 45, 1.8, pc)],
      sloth: () => [E(45, 63, 10.5, 6.4, pc, { transform: 'rotate(-20 45 63)' }), E(75, 63, 10.5, 6.4, pc, { transform: 'rotate(20 75 63)' })],
      redpanda: () => [E(45, 52, 7.5, 4.4, pc), E(75, 52, 7.5, 4.4, pc), P('M43 69 Q41 81 48 85 Q46 77 50 71 Z M77 69 Q79 81 72 85 Q74 77 70 71 Z', '#8a2e14', { opacity: 0.55 })],
      tiger: () => [P('M56 30 L58 43 L61 30 Z M65 31 L64 41 L69.5 33 Z M46.5 34 L52 42 L52 33 Z', pc), P('M26 56 L38 58 L26 63 Z M94 56 L82 58 L94 63 Z M27 66 L37 66 L29 71 Z M93 66 L83 66 L91 71 Z', pc)],
      spots: () => [C(44, 40, 3.2, pc), C(54, 34, 2.6, pc), C(70, 36, 3.2, pc), C(80, 44, 2.6, pc), C(34, 52, 2.6, pc), C(88, 56, 2.8, pc), E(62, 44, 2.2, 1.7, pc), C(38, 62, 2, pc)],
    };
    if (L.pat && pats[L.pat] && !sil) head.push(...pats[L.pat]());
    if (L.face === 'penguin') head.push(P('M60 50 C50 34 28 42 32 62 C34 80 50 88 60 88 C70 88 86 80 88 62 C92 42 70 34 60 50 Z', grad('#ffffff'), { stroke: '#cfc3cf', 'stroke-width': 1 }));
    if (L.face === 'monkey') head.push(P('M60 46 C52 36 34 40 36 58 C36 76 48 86 60 86 C72 86 84 76 84 58 C86 40 68 36 60 46 Z', grad(L.muz), { stroke: mix(L.muz, '#7a4a30', 0.3), 'stroke-width': 1 }));
    if (L.mark && !sil) head.push(P('M60 31 Q53 40 60 47 Q67 40 60 31 Z', L.mark), P('M34 66 Q39 61 46 64 M74 64 Q81 61 86 66', 'none', { stroke: L.mark, 'stroke-width': 2.4, 'stroke-linecap': 'round' }));
    if (L.stars && !sil) head.push(star4(44, 42, 4, '#ffe08a'), C(82, 46, 1.6, '#ffffff'), C(36, 56, 1.2, '#ffffff'), star4(86, 64, 2.6, '#ffe08a'));
    if (L.moon && !sil) head.push(P('M61 29 A8 8 0 1 0 66 43 A6.4 6.4 0 1 1 61 29 Z', L.moon, { stroke: '#d9a93a', 'stroke-width': 0.8 }));
    if (L.horn) head.push(Po('M53.5 36 L60 -1 L66.5 36 Z', '#ffe08a', { stroke: '#e0a22c' }), sil ? '' : P('M55.6 27 L64 23 M56.6 19 L63.2 15.4 M57.8 11 L62.2 8.6', 'none', { stroke: '#e0a22c', 'stroke-width': 1.3, 'stroke-linecap': 'round' }));
    if (L.brows && !sil) head.push(E(48, 52, 3.8, 2.4, L.brows), E(72, 52, 3.8, 2.4, L.brows));
    if (L.forelock && !sil) head.push(P('M46 36 C38 38 34 46 38 56', 'none', { stroke: '#ff9bd2', 'stroke-width': 5, 'stroke-linecap': 'round' }));
    // ---- muzzle ----
    if (L.muz && !L.face && !sil) {
      const mz = grad(L.muz); const ms = { stroke: mix(L.muz, hc, 0.4), 'stroke-width': 0.8, opacity: 1 };
      if (L.bigmuz) face.push(E(60, 76, 20.5, 12.5, mz, ms), C(53, 76, 2.5, '#d98a9a'), C(67, 76, 2.5, '#d98a9a'));
      else if (L.cheekw) face.push(E(47.5, 72, 13.5, 10.5, mz, ms), E(72.5, 72, 13.5, 10.5, mz, ms), E(60, 77, 10.5, 8.5, mz));
      else face.push(E(60, 73, 14.5, 10.5, mz, ms));
    }
    if (L.cheeks && !sil) face.push(Co(35, 70, 9.5, '#fff7ec', { 'stroke-width': 1 }), Co(85, 70, 9.5, '#fff7ec', { 'stroke-width': 1 }));
    // ---- eyes ----
    const ey = L.owl ? 58 : 62; const er = L.bigeyes ? 6.2 : L.owl ? 6.6 : 4.8;
    const eye = (cx, cy, r) => {
      const o = [E(cx, cy, r, r * 1.15, ink)];
      if (L.eyec) o.push(E(cx, cy + 0.3, r * 0.88, r * 1.02, L.eyec), E(cx, cy + 0.6, r * 0.46, r * 0.66, '#1a1020'));
      else o.push(E(cx, cy + r * 0.45, r * 0.62, r * 0.46, '#8a6076', { opacity: 0.5 }));
      o.push(C(cx - r * 0.32, cy - r * 0.42, r * 0.42, '#ffffff'), C(cx + r * 0.36, cy + r * 0.4, r * 0.17, '#ffffff', { opacity: 0.9 }));
      return o;
    };
    if (!sil) {
      if (L.owl) face.push(Co(45, ey, 12.4, '#f8e7cf', { stroke: '#d9b48c', 'stroke-width': 1.4 }), Co(75, ey, 12.4, '#f8e7cf', { stroke: '#d9b48c', 'stroke-width': 1.4 }));
      if (L.frog) {
        for (const x of [42, 78]) face.push(C(x, 35, 7.4, '#ffffff', { stroke: '#4e9a58', 'stroke-width': 1 }), C(x, 35.6, 4.6, ink), C(x - 1.6, 33.4, 1.7, '#ffffff'), C(x + 1.8, 37, 0.8, '#ffffff'));
      } else {
        const ex = L.owl ? 45 : 47, ex2 = L.owl ? 75 : 73;
        face.push(...eye(ex, ey, er), ...eye(ex2, ey, er));
        if (L.lashes) face.push(P('M' + (ex - 5.4) + ' ' + (ey - 3) + ' l-3.4 -2.2 M' + (ex - 4.6) + ' ' + (ey - 5) + ' l-2.2 -3 M' + (ex2 + 5.4) + ' ' + (ey - 3) + ' l3.4 -2.2 M' + (ex2 + 4.6) + ' ' + (ey - 5) + ' l2.2 -3', 'none', { stroke: ink, 'stroke-width': 1.5, 'stroke-linecap': 'round' }));
      }
      face.push(E(L.wide ? 33 : 37.5, 72, 6.4, 3.9, '#ff8fab', { opacity: 0.55 }), E(L.wide ? 87 : 82.5, 72, 6.4, 3.9, '#ff8fab', { opacity: 0.55 }));
      const mouth = (y) => P('M54 ' + y + ' q3 3.6 6 0 q3 3.6 6 0', 'none', { stroke: ink, 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      const noses = {
        pink: () => [P('M56.4 67.8 Q60 65.6 63.6 67.8 Q60 73.4 56.4 67.8 Z', '#ff8fab', { stroke: '#e0607f', 'stroke-width': 0.8 }), C(58.8, 67.4, 0.9, '#fff', { opacity: 0.8 }), mouth(71.4)],
        black: () => [E(60, 69, 4.6, 3.3, ink), E(58.4, 67.9, 1.5, 0.9, '#ffffff', { opacity: 0.75 }), mouth(72.4)],
        brown: () => [P('M55.4 67.4 Q60 65.2 64.6 67.4 Q60 74.2 55.4 67.4 Z', '#8a4f2a'), C(58.6, 67.2, 0.9, '#fff', { opacity: 0.6 }), mouth(71.4)],
        koala: () => [E(60, 69, 7.2, 9.4, '#3a3440'), E(57.6, 65.2, 2, 1.2, '#ffffff', { opacity: 0.5 }), P('M55 80 q5 3 10 0', 'none', { stroke: ink, 'stroke-width': 1.8, 'stroke-linecap': 'round' })],
        snout: () => [E(60, 72, 11.4, 8.4, '#ff9bb8', { stroke: '#e07a98', 'stroke-width': 0.9 }), E(56, 72, 2, 3.1, '#d9708f'), E(64, 72, 2, 3.1, '#d9708f'), P('M55 82 q5 3 10 0', 'none', { stroke: ink, 'stroke-width': 1.8, 'stroke-linecap': 'round' })],
        dots: () => [C(57, 70, 1.5, ink), C(63, 70, 1.5, ink), P('M54 76 q6 5 12 0', 'none', { stroke: ink, 'stroke-width': 1.8, 'stroke-linecap': 'round' })],
        none: () => [],
      };
      if (L.beak === 'chick' || L.beak === 'owl') { const y = L.beak === 'owl' ? 66 : 68; face.push(P('M54 ' + y + ' L66 ' + y + ' L60 76 Z', grad('#ffb04a'), { 'stroke-linejoin': 'round', stroke: '#e8872a', 'stroke-width': 1.3 })); }
      else if (L.beak === 'duck') face.push(E(60, 72, 11.5, 6, grad('#ffa84f'), { stroke: '#e07f24', 'stroke-width': 1.1 }), P('M51 72 Q60 75.2 69 72', 'none', { stroke: '#e07f24', 'stroke-width': 1.2 }), C(56, 70.6, 1, '#c9631a'), C(64, 70.6, 1, '#c9631a'));
      else face.push(...(noses[L.nose] || noses.none)());
      if (L.smile) face.push(P(L.wide ? 'M40 72 Q60 87 80 72' : 'M48 74 Q60 85 72 74', 'none', { stroke: ink, 'stroke-width': 2, 'stroke-linecap': 'round' }));
      if (L.tongue) face.push(P('M56.6 75 Q56.6 83 60 83 Q63.4 83 63.4 75 Z', '#ff7d97', { stroke: '#d9506f', 'stroke-width': 0.8 }), P('M60 76 L60 80', 'none', { stroke: '#d9506f', 'stroke-width': 0.8 }));
      if (L.teeth) face.push(el('rect', { x: 57.6, y: 74.4, width: 4.8, height: 5, rx: 1.2, fill: '#ffffff', stroke: '#d9c8c8', 'stroke-width': 0.8 }));
      if (L.fangs) face.push(P('M55 74 l1.6 4.4 1.6-4.4 Z M62 74 l1.6 4.4 1.6-4.4 Z', '#ffffff', { stroke: '#d9c8d6', 'stroke-width': 0.6 }));
      if (L.whisk) face.push(P('M27 67 L40 69.6 M27 74.5 L40 73.6 M93 67 L80 69.6 M93 74.5 L80 73.6', 'none', { stroke: 'rgba(58,42,48,.5)', 'stroke-width': 1.3, 'stroke-linecap': 'round' }));
    }
    // ---- sparkles for the shinier cards, and a little something extra for the legends ----
    if (!sil) {
      const sp = SPARK[a.r];
      if (sp) { const pos = a.r === 'legendary' ? [[14, 22, 6], [106, 20, 5], [10, 78, 4], [110, 70, 6]] : [[12, 24, 4.5], [108, 22, 4]]; pos.forEach((p, i) => front.push(star4(p[0], p[1], p[2], sp[i % sp.length], { opacity: 0.95 }))); }
      if (id === 'kitsune') front.push(P('M18 52 C10 62 16 72 22 72 C28 72 30 62 22 52 C21 56 20 54 18 52 Z', grad('#9fe8ff'), { stroke: '#4fb7d8', 'stroke-width': 1 }), C(20.6, 66, 2.2, '#ffffff', { opacity: 0.8 }));
      if (id === 'dragon') front.push(P('M98 92 C90 84 96 78 100 82 C104 78 110 84 102 92 Z', '#ff8a6b', { stroke: '#e0503a', 'stroke-width': 1 }), P('M100 90 C97 86 100 84 100 86 C101 84 103 87 100 90 Z', '#ffd36b'));
      if (id === 'moonkitty') for (const [x, y, r] of [[40, 114, 1.5], [78, 118, 1.2], [48, 96, 1.1], [74, 100, 1.4]]) front.push(C(x, y, r, '#ffe08a', { opacity: 0.9 }));
    }
    let inner = back.join('') + fx.join('') + body.join('') + head.join('') + face.join('') + front.join('');
    if (sil) inner = '<g fill="currentColor" stroke="none">' + inner.replace(/ fill="(?!none)[^"]*"/g, ' fill="currentColor"').replace(/ stroke="[^"]*"/g, ' stroke="none"') + '</g>';
    const out = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -4 120 132" class="animal-svg' + (sil ? ' sil' : '') + '" aria-hidden="true" focusable="false">' + (defs.length ? '<defs>' + defs.join('') + '</defs>' : '') + inner + '</svg>';
    CACHE[ck] = out; return out;
  }

  // ---------- card details (shared by the album, the info sheet and the pack reveal) ----------
  const HABITAT = {
    kitten: ['🏡', 'Cozy home'], puppy: ['🌳', 'Backyard'], bunny: ['🌼', 'Meadow'], hamster: ['🌻', 'Snack stash'], chick: ['🐣', 'Farmyard'], duckling: ['🪺', 'Pond edge'],
    piglet: ['🌾', 'Farm'], mouse: ['🧀', 'Pantry'], frog: ['🪷', 'Lily pond'], hedgehog: ['🍂', 'Autumn woods'], lamb: ['☁️', 'Hilltop'], calf: ['🍀', 'Green pasture'],
    bearcub: ['🌲', 'Pine forest'], shiba: ['⛩️', 'Hill shrine'], fox: ['🍁', 'Maple woods'], panda: ['🎋', 'Bamboo grove'], koala: ['🌿', 'Gum tree'], raccoon: ['🌙', 'Night alley'],
    penguin: ['🧊', 'Ice floe'], owl: ['🌕', 'Moonlit oak'], otter: ['🌊', 'River bend'], seal: ['❄️', 'Arctic shore'], fawn: ['🌷', 'Spring glade'], sloth: ['🍃', 'Rainforest'],
    monkey: ['🍌', 'Jungle'], redpanda: ['⛰️', 'Misty mountains'], tiger: ['🌴', 'Tall grass'], lion: ['☀️', 'Golden savanna'], polarbear: ['🏔️', 'Snowy north'], axolotl: ['💧', 'Crystal lake'],
    snowleopard: ['🗻', 'High peaks'], bat: ['🌌', 'Twilight cave'], unicorn: ['🌈', 'Rainbow sky'], dragon: ['🔥', 'Ember cave'], kitsune: ['⛩️', 'Spirit shrine'], moonkitty: ['🌙', 'Starlit sky'],
  };
  const STAT_NAMES = ['Cuddles', 'Charm', 'Zoomies'];
  const hashOf = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
  // three little 1-5 heart scores, the same for everyone and every time (they never change, so nothing saved is affected)
  function stats(id) {
    const a = BY_ID[id]; const base = { common: 2, rare: 3, epic: 3, legendary: 4 }[a.r]; const h = hashOf(id);
    return STAT_NAMES.map((n, i) => { let v = base + (((h >> (i * 3)) % 3) - 1) + (a.r === 'epic' || a.r === 'legendary' ? 1 : 0); v = Math.max(1, Math.min(5, v)); if (a.r === 'legendary') v = Math.max(4, v); return [n, v]; });
  }
  const STARS = { common: 1, rare: 2, epic: 3, legendary: 4 };
  const RN = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };
  const numOf = (id) => String(ANIMALS.findIndex((x) => x.id === id) + 1).padStart(2, '0') + '/' + ANIMALS.length;
  // the inside of a card as HTML text (names and lines come from the catalogue above, never from a player)
  function cardInner(id, o) {
    const a = BY_ID[id]; if (!a) return ''; o = o || {};
    const has = !!o.show; const n = STARS[a.r];
    const stars = '<span class="stars" aria-hidden="true">' + '★'.repeat(n) + '<i>' + '★'.repeat(4 - n) + '</i></span>';
    let h = '<div class="acard-in"><div class="c-top"><span class="rar">' + RN[a.r] + '</span><span class="num">' + numOf(id) + '</span></div>' +
      '<div class="art-win"><div class="art">' + draw(id, { silhouette: !has }) + '</div></div>' +
      '<b class="an">' + (has ? a.name : '???') + '</b>' + stars;
    if (o.big && has) {
      const hb = HABITAT[id] || ['✨', 'Somewhere cozy'];
      h += '<span class="hab"><em>' + hb[0] + '</em>' + hb[1] + '</span><span class="aline">' + a.line + '</span><div class="stats">' +
        stats(id).map(([nm, v]) => '<div><span>' + nm + '</span><b>' + '♥'.repeat(v) + '<i>' + '♥'.repeat(5 - v) + '</i></b></div>').join('') + '</div>';
    }
    return h + '</div>';
  }

  const api = { RARITIES, ANIMALS, BY_ID, draw, cardInner, stats, HABITAT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OurRoomAnimals = api;
})(typeof self !== 'undefined' ? self : this);
