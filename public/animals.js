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
  const el = (tag, attrs, inner) => '<' + tag + Object.entries(attrs).map(([k, v]) => ' ' + k + '="' + v + '"').join('') + (inner == null ? '/>' : '>' + inner + '</' + tag + '>');
  const C = (cx, cy, r, fill, x) => el('circle', { cx, cy, r, fill, ...(x || {}) });
  const E = (cx, cy, rx, ry, fill, x) => el('ellipse', { cx, cy, rx, ry, fill, ...(x || {}) });
  const P = (d, fill, x) => el('path', { d, fill, ...(x || {}) });
  const ink = '#3a2a30';

  function draw(id, opt) {
    const a = BY_ID[id]; if (!a) return '';
    const L = a.look; const sil = opt && opt.silhouette;
    const back = [], body = [], head = [], face = [], front = [];
    const hc = L.head;
    // ---- behind everything: tails, wings, mane, spikes ----
    if (L.tails) {
      for (let i = 0; i < L.tails; i++) {
        const ang = -80 + (160 / (L.tails - 1)) * i; const rad = (ang * Math.PI) / 180;
        const x = 60 + Math.sin(rad) * 44, y = 78 - Math.cos(rad) * 40;
        back.push(el('g', { transform: 'rotate(' + ang + ' 60 80)' }, E(60, 44, 9, 26, '#ffffff', { stroke: '#ffd7dc', 'stroke-width': 1.5 }) + E(60, 22, 6, 7, '#ffb3bd')));
        void x; void y;
      }
    }
    if (L.wings) {
      back.push(P('M36 92 C14 80 6 62 12 54 C18 64 24 66 30 64 C26 72 30 80 38 84 Z', L.wings));
      back.push(P('M84 92 C106 80 114 62 108 54 C102 64 96 66 90 64 C94 72 90 80 82 84 Z', L.wings));
    }
    if (L.mane) { for (let i = 0; i < 14; i++) { const t = (i / 14) * Math.PI * 2; back.push(C(60 + Math.cos(t) * 33, 56 + Math.sin(t) * 31, 13, L.mane)); } }
    if (L.spikes) { let d = ''; for (let i = 0; i < 13; i++) { const t = Math.PI + (i / 12) * Math.PI; const t2 = Math.PI + ((i + 0.5) / 12) * Math.PI; d += (i ? 'L' : 'M') + (60 + Math.cos(t) * 33).toFixed(1) + ' ' + (58 + Math.sin(t) * 31).toFixed(1) + ' L' + (60 + Math.cos(t2) * 46).toFixed(1) + ' ' + (58 + Math.sin(t2) * 43).toFixed(1) + ' '; } back.push(P(d + 'L93 70 L27 70 Z', L.spikes)); }
    if (L.gills) { for (const s of [-1, 1]) for (let i = 0; i < 3; i++) back.push(el('g', { transform: 'rotate(' + (s * (60 + i * 25)) + ' 60 58)' }, E(60, 16, 6, 14, L.gills))); }
    if (L.spines) back.push(P('M52 26 L56 14 L60 24 L64 12 L68 26 Z', L.spines));
    // ---- body peeking out at the bottom ----
    const bc = L.body || hc;
    body.push(E(60, 108, 30, 20, bc));
    if (L.belly) body.push(E(60, 110, 18, 13, L.belly));
    else body.push(E(60, 110, 16, 11, L.muz || '#ffffff', { opacity: 0.7 }));
    body.push(E(46, 100, 7, 5, bc, { stroke: 'rgba(0,0,0,.08)' }), E(74, 100, 7, 5, bc, { stroke: 'rgba(0,0,0,.08)' }));
    if (L.scarf) body.push(P('M30 86 Q60 100 90 86 L90 94 Q60 108 30 94 Z', L.scarf), el('rect', { x: 70, y: 92, width: 9, height: 16, rx: 3, fill: L.scarf }));
    if (L.shell) body.push(P('M52 98 Q60 86 68 98 Z', '#ffd3e0', { stroke: '#f49ab5', 'stroke-width': 1.2 }), P('M56 97 L60 90 L64 97', 'none', { stroke: '#f49ab5', 'stroke-width': 1 }));
    if (L.bow) body.push(P('M50 88 L58 92 L50 96 Z M70 88 L62 92 L70 96 Z', L.bow), C(60, 92, 3, L.bow));
    // ---- ears ----
    const ic = L.inner || hc; const ec = L.earc || hc;
    const ears = {
      cat: () => [P('M30 44 L34 14 L54 32 Z', ec), P('M90 44 L86 14 L66 32 Z', ec), P('M35 38 L37 22 L48 32 Z', ic), P('M85 38 L83 22 L72 32 Z', ic)],
      fox: () => [P('M28 46 L30 6 L56 32 Z', ec), P('M92 46 L90 6 L64 32 Z', ec), P('M34 38 L33 16 L48 32 Z', ic), P('M86 38 L87 16 L72 32 Z', ic)],
      round: () => [C(34, 32, 12, ec), C(86, 32, 12, ec), C(34, 32, 6.5, ic), C(86, 32, 6.5, ic)],
      tiny: () => [C(36, 34, 8, ec), C(84, 34, 8, ec), C(36, 34, 4, ic), C(84, 34, 4, ic)],
      mouse: () => [C(30, 30, 17, ec), C(90, 30, 17, ec), C(30, 30, 10, ic), C(90, 30, 10, ic)],
      koala: () => [C(28, 40, 19, ec), C(92, 40, 19, ec), C(28, 40, 12, ic), C(92, 40, 12, ic)],
      bunny: () => [E(46, 14, 8, 24, ec, { transform: 'rotate(-8 46 30)' }), E(74, 14, 8, 24, ec, { transform: 'rotate(8 74 30)' }), E(46, 14, 4, 17, ic, { transform: 'rotate(-8 46 30)' }), E(74, 14, 4, 17, ic, { transform: 'rotate(8 74 30)' })],
      floppy: () => [E(26, 56, 10, 20, ec, { transform: 'rotate(20 26 56)' }), E(94, 56, 10, 20, ec, { transform: 'rotate(-20 94 56)' })],
      lamb: () => [E(22, 50, 13, 7, ec, { transform: 'rotate(20 22 50)' }), E(98, 50, 13, 7, ec, { transform: 'rotate(-20 98 50)' }), E(22, 50, 8, 3.5, ic, { transform: 'rotate(20 22 50)' }), E(98, 50, 8, 3.5, ic, { transform: 'rotate(-20 98 50)' })],
      deer: () => [E(22, 42, 15, 7, ec, { transform: 'rotate(-25 22 42)' }), E(98, 42, 15, 7, ec, { transform: 'rotate(25 98 42)' }), E(22, 42, 9, 3.5, ic, { transform: 'rotate(-25 22 42)' }), E(98, 42, 9, 3.5, ic, { transform: 'rotate(25 98 42)' })],
      pig: () => [P('M32 40 L30 18 L52 30 Z', ec), P('M88 40 L90 18 L68 30 Z', ec), P('M35 35 L34 23 L46 30 Z', ic), P('M85 35 L86 23 L74 30 Z', ic)],
      bat: () => [P('M30 46 L22 6 L54 30 Z', ec), P('M90 46 L98 6 L66 30 Z', ec), P('M34 38 L28 16 L48 31 Z', ic), P('M86 38 L92 16 L72 31 Z', ic)],
      monkey: () => [C(24, 58, 12, ec), C(96, 58, 12, ec), C(24, 58, 7, ic), C(96, 58, 7, ic)],
      redpanda: () => [P('M28 44 Q24 14 50 28 Z', ec), P('M92 44 Q96 14 70 28 Z', ec), P('M32 38 Q31 22 45 30 Z', ic), P('M88 38 Q89 22 75 30 Z', ic)],
      tufts: () => [P('M30 40 L26 14 L48 30 Z', ec), P('M90 40 L94 14 L72 30 Z', ec)],
      none: () => [],
    };
    head.push(...(ears[L.ears] || ears.none)());
    if (L.horns) head.push(P('M40 30 Q34 18 42 14 Q42 24 46 28 Z', L.horns), P('M80 30 Q86 18 78 14 Q78 24 74 28 Z', L.horns));
    if (L.dhorns) head.push(P('M40 32 Q30 18 36 8 Q42 20 48 28 Z', L.dhorns), P('M80 32 Q90 18 84 8 Q78 20 72 28 Z', L.dhorns));
    // ---- head ----
    const hrx = L.wide ? 38 : 34, hry = L.wide ? 29 : 31;
    head.push(E(60, 60, hrx, hry, hc));
    if (L.frog) head.push(C(42, 34, 13, hc), C(78, 34, 13, hc));
    if (L.wool) for (const [x, y, r] of [[40, 34, 10], [52, 28, 11], [66, 28, 11], [79, 34, 10], [60, 34, 9], [32, 44, 7], [88, 44, 7]]) head.push(C(x, y, r, L.wool, { stroke: '#efe3d3', 'stroke-width': 1 }));
    if (L.tuft) head.push(P('M54 31 Q56 20 60 28 Q63 18 66 31 Z', L.tuft));
    // ---- face patterns ----
    const pc = L.patc;
    const pats = {
      tabby: () => [P('M56 32 L58 42 L60 32 Z M62 32 L63 40 L66 32 Z M51 33 L54 40 L55 33 Z', pc)],
      patch: () => [E(76, 52, 12, 10, pc, { opacity: 0.9 })],
      cow: () => [E(42, 42, 11, 8, pc), E(82, 48, 7, 9, pc)],
      panda: () => [E(46, 60, 10, 12, pc, { transform: 'rotate(25 46 60)' }), E(74, 60, 10, 12, pc, { transform: 'rotate(-25 74 60)' })],
      mask: () => [P('M28 58 Q44 48 60 58 Q76 48 92 58 Q88 70 74 68 Q60 64 46 68 Q32 70 28 58 Z', pc)],
      fawn: () => [C(52, 40, 2.6, pc), C(62, 36, 2.2, pc), C(70, 42, 2.6, pc), C(44, 46, 2, pc), C(78, 48, 2, pc)],
      sloth: () => [E(45, 63, 10, 6, pc, { transform: 'rotate(-20 45 63)' }), E(75, 63, 10, 6, pc, { transform: 'rotate(20 75 63)' })],
      redpanda: () => [E(45, 52, 7, 4, pc), E(75, 52, 7, 4, pc), P('M44 68 Q42 80 48 84 Q46 76 50 70 Z M76 68 Q78 80 72 84 Q74 76 70 70 Z', '#8a2e14', { opacity: 0.6 })],
      tiger: () => [P('M56 30 L58 42 L61 30 Z M65 31 L64 40 L69 33 Z M47 34 L52 41 L52 33 Z', pc), P('M27 56 L38 58 L27 62 Z M93 56 L82 58 L93 62 Z M28 66 L37 66 L30 70 Z M92 66 L83 66 L90 70 Z', pc)],
      spots: () => [C(44, 40, 3, pc), C(54, 34, 2.4, pc), C(70, 36, 3, pc), C(80, 44, 2.4, pc), C(34, 52, 2.4, pc), C(88, 56, 2.6, pc), E(62, 44, 2, 1.6, pc)],
    };
    if (L.pat && pats[L.pat]) head.push(...pats[L.pat]());
    if (L.face === 'penguin') head.push(P('M60 50 C50 34 28 42 32 62 C34 80 50 88 60 88 C70 88 86 80 88 62 C92 42 70 34 60 50 Z', '#ffffff'));
    if (L.face === 'monkey') head.push(P('M60 46 C52 36 34 40 36 58 C36 76 48 86 60 86 C72 86 84 76 84 58 C86 40 68 36 60 46 Z', L.muz));
    if (L.mark) head.push(P('M60 32 Q54 40 60 46 Q66 40 60 32 Z', L.mark), P('M36 66 Q40 62 46 64 M74 64 Q80 62 84 66', 'none', { stroke: L.mark, 'stroke-width': 2, 'stroke-linecap': 'round' }));
    if (L.stars) head.push(P('M44 40 l1.2 2.6 2.8.4-2 2 .5 2.8-2.5-1.3-2.5 1.3.5-2.8-2-2 2.8-.4z', '#ffe08a'), C(82, 46, 1.6, '#ffffff'), C(36, 56, 1.2, '#ffffff'), C(86, 66, 1.3, '#ffe08a'));
    if (L.moon) head.push(P('M62 30 A7 7 0 1 0 66 42 A5.5 5.5 0 1 1 62 30 Z', L.moon));
    if (L.rainbow) { const cols = ['#ff8a7a', '#ffc27a', '#f4d35e', '#8fd694', '#7fb5ff', '#b79cff']; cols.forEach((c, i) => head.push(C(78 + i * 2.4, 32 + i * 5.6, 7.5, c))); cols.forEach((c, i) => head.push(C(44 - i * 1.5, 30 + i * 1.2, 5.5, c, { opacity: i < 3 ? 1 : 0 }))); }
    if (L.horn) head.push(P('M54 34 L60 2 L66 34 Z', '#ffe08a', { stroke: '#f5c24a', 'stroke-width': 1.2 }), P('M56 26 L64 22 M57 18 L63 15', 'none', { stroke: '#f5c24a', 'stroke-width': 1.4 }));
    if (L.brows) head.push(E(48, 52, 3.5, 2.2, L.brows), E(72, 52, 3.5, 2.2, L.brows));
    // ---- muzzle ----
    if (L.muz && !L.face) {
      if (L.bigmuz) face.push(E(60, 76, 20, 12, L.muz), C(53, 76, 2.4, '#d98a9a'), C(67, 76, 2.4, '#d98a9a'));
      else if (L.cheekw) face.push(E(48, 72, 13, 10, L.muz), E(72, 72, 13, 10, L.muz), E(60, 77, 10, 8, L.muz));
      else face.push(E(60, 73, 14, 10, L.muz));
    }
    if (L.cheeks) face.push(C(36, 70, 9, '#fff7ec'), C(84, 70, 9, '#fff7ec'));
    // ---- eyes ----
    const ey = L.owl ? 58 : 62; const er = L.bigeyes ? 6 : L.owl ? 6.5 : 4.6;
    const eyec = L.eyec || ink;
    if (L.owl) face.push(C(45, ey, 12, '#f8e7cf'), C(75, ey, 12, '#f8e7cf'));
    if (L.frog) face.push(C(42, 34, 7, '#ffffff'), C(78, 34, 7, '#ffffff'), C(42, 35, 4.5, ink), C(78, 35, 4.5, ink), C(40.5, 33, 1.6, '#ffffff'), C(76.5, 33, 1.6, '#ffffff'));
    else {
      const ex = L.owl ? 45 : 47, ex2 = L.owl ? 75 : 73;
      face.push(C(ex, ey, er, eyec), C(ex2, ey, er, eyec), C(ex - er * 0.3, ey - er * 0.35, er * 0.38, '#ffffff'), C(ex2 - er * 0.3, ey - er * 0.35, er * 0.38, '#ffffff'), C(ex + er * 0.35, ey + er * 0.35, er * 0.16, '#ffffff'), C(ex2 + er * 0.35, ey + er * 0.35, er * 0.16, '#ffffff'));
      if (L.lashes) face.push(P('M' + (ex - 5) + ' ' + (ey - 3) + ' l-3 -2 M' + (ex2 + 5) + ' ' + (ey - 3) + ' l3 -2', 'none', { stroke: ink, 'stroke-width': 1.6, 'stroke-linecap': 'round' }));
    }
    // ---- blush ----
    face.push(E(L.wide ? 34 : 38, 72, 6, 3.6, '#ff8fab', { opacity: 0.55 }), E(L.wide ? 86 : 82, 72, 6, 3.6, '#ff8fab', { opacity: 0.55 }));
    // ---- nose / beak / mouth ----
    const mouth = (y) => P('M54 ' + y + ' q3 3.5 6 0 q3 3.5 6 0', 'none', { stroke: ink, 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    const noses = {
      pink: () => [P('M56.5 68 Q60 66 63.5 68 Q60 73 56.5 68 Z', '#ff8fab'), mouth(71)],
      black: () => [E(60, 69, 4.4, 3.2, ink), C(58.6, 68, 1.1, '#ffffff', { opacity: 0.7 }), mouth(72)],
      brown: () => [P('M55.5 67.5 Q60 65.5 64.5 67.5 Q60 74 55.5 67.5 Z', '#8a4f2a'), mouth(71)],
      koala: () => [E(60, 69, 7, 9, '#3a3440'), C(57.5, 65.5, 1.8, '#ffffff', { opacity: 0.5 }), P('M55 80 q5 3 10 0', 'none', { stroke: ink, 'stroke-width': 1.8, 'stroke-linecap': 'round' })],
      snout: () => [E(60, 72, 11, 8, '#ff9bb8'), E(56, 72, 2, 3, '#d9708f'), E(64, 72, 2, 3, '#d9708f'), P('M55 82 q5 3 10 0', 'none', { stroke: ink, 'stroke-width': 1.8, 'stroke-linecap': 'round' })],
      dots: () => [C(57, 70, 1.4, ink), C(63, 70, 1.4, ink), P('M54 76 q6 5 12 0', 'none', { stroke: ink, 'stroke-width': 1.8, 'stroke-linecap': 'round' })],
      none: () => [],
    };
    if (L.beak === 'chick' || L.beak === 'owl') face.push(P('M54 ' + (L.beak === 'owl' ? 66 : 68) + ' L66 ' + (L.beak === 'owl' ? 66 : 68) + ' L60 ' + (L.beak === 'owl' ? 76 : 76) + ' Z', '#ffa23f', { 'stroke-linejoin': 'round', stroke: '#f28c2e', 'stroke-width': 1.5 }));
    else if (L.beak === 'duck') face.push(E(60, 72, 11, 5.5, '#ff9f43'), P('M51 72 Q60 75 69 72', 'none', { stroke: '#e07f24', 'stroke-width': 1.3 }));
    else face.push(...(noses[L.nose] || noses.none)());
    if (L.smile) face.push(P((L.wide ? 'M40 72 Q60 86 80 72' : 'M48 74 Q60 84 72 74'), 'none', { stroke: ink, 'stroke-width': 2, 'stroke-linecap': 'round' }));
    if (L.tongue) face.push(P('M57 75 Q57 82 60 82 Q63 82 63 75 Z', '#ff7d97'));
    if (L.teeth) face.push(el('rect', { x: 57.8, y: 74.5, width: 4.4, height: 4.5, rx: 1, fill: '#ffffff', stroke: '#e0d6d6', 'stroke-width': 0.8 }));
    if (L.fangs) face.push(P('M55 74 l1.5 4 1.5-4 Z M62 74 l1.5 4 1.5-4 Z', '#ffffff'));
    if (L.whisk) face.push(P('M28 68 L40 70 M28 75 L40 74 M92 68 L80 70 M92 75 L80 74', 'none', { stroke: 'rgba(58,42,48,.45)', 'stroke-width': 1.3, 'stroke-linecap': 'round' }));
    if (L.wings && L.ears === 'bat') { /* bat wings already behind */ }
    let inner = back.join('') + body.join('') + head.join('') + face.join('') + front.join('');
    if (sil) inner = '<g fill="#000" stroke="none" style="filter:none">' + inner.replace(/fill="[^"]*"/g, 'fill="currentColor"').replace(/stroke="[^"]*"/g, 'stroke="none"') + '</g>';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -4 120 132" class="animal-svg' + (sil ? ' sil' : '') + '" aria-hidden="true">' + inner + '</svg>';
  }

  const api = { RARITIES, ANIMALS, BY_ID, draw };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OurRoomAnimals = api;
})(typeof self !== 'undefined' ? self : this);
