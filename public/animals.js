'use strict';
// Cute animal cards: the catalog (shared by the server and the phone) and the card art (Google Noto Emoji 3D animals).
(function (root) {
  const RARITIES = [
    { k: 'common', name: 'Common', w: 62 },
    { k: 'rare', name: 'Rare', w: 27 },
    { k: 'epic', name: 'Epic', w: 9 },
    { k: 'legendary', name: 'Legendary', w: 2 },
  ];
  // id, name, rarity, line on the card
  const A = (id, name, r, line) => ({ id, name, r, line });
  const ANIMALS = [
    A('kitten', 'Kitten', 'common', 'Naps in sunbeams, purrs on cue.'),
    A('puppy', 'Puppy', 'common', 'Wags first, asks questions later.'),
    A('bunny', 'Bunny', 'common', 'Hops into your heart.'),
    A('hamster', 'Hamster', 'common', 'Cheeks full of snacks and love.'),
    A('chick', 'Chick', 'common', 'Small, fluffy and very loud.'),
    A('duckling', 'Duckling', 'common', 'Follows you everywhere.'),
    A('piglet', 'Piglet', 'common', 'Rolls in mud, still adorable.'),
    A('mouse', 'Mouse', 'common', 'Quiet as a whisper, sweet as cheese.'),
    A('frog', 'Frog', 'common', 'Ribbit means I love you.'),
    A('hedgehog', 'Hedgehog', 'common', 'Prickly outside, soft inside.'),
    A('lamb', 'Lamb', 'common', 'Counts you instead of sheep.'),
    A('calf', 'Calf', 'common', 'Moo-ving closer every day.'),
    A('bearcub', 'Bear cub', 'common', 'Professional hugger.'),
    A('shiba', 'Shiba pup', 'common', 'Much love. Very cute. Wow.'),

    A('fox', 'Fox', 'rare', 'Clever, curious, cuddly.'),
    A('panda', 'Panda', 'rare', 'Black, white and loved all over.'),
    A('koala', 'Koala', 'rare', 'Hangs on to you, always.'),
    A('raccoon', 'Raccoon', 'rare', 'Steals snacks and hearts.'),
    A('penguin', 'Penguin', 'rare', 'Waddles straight to you.'),
    A('owl', 'Owl', 'rare', 'Up all night thinking of you.'),
    A('otter', 'Otter', 'rare', 'Holds hands so you never drift apart.'),
    A('seal', 'Seal pup', 'rare', 'Big eyes, bigger heart.'),
    A('fawn', 'Fawn', 'rare', 'Gentle steps, soft heart.'),
    A('sloth', 'Sloth', 'rare', 'Takes it slow. Loves you fast.'),
    A('monkey', 'Monkey', 'rare', 'Bananas about you.'),

    A('redpanda', 'Red panda', 'epic', 'Fluffy fire, cozy soul.'),
    A('tiger', 'Tiger cub', 'epic', 'Tiny roar, huge heart.'),
    A('lion', 'Lion cub', 'epic', 'King of the cuddles.'),
    A('polarbear', 'Polar bear', 'epic', 'Warm hugs from the cold north.'),
    A('axolotl', 'Axolotl', 'epic', 'Always smiling, never sad.'),
    A('snowleopard', 'Snow leopard', 'epic', 'Rare, soft and a little mysterious.'),
    A('bat', 'Bat', 'epic', 'Hangs upside down to see you smile.'),

    A('unicorn', 'Unicorn', 'legendary', 'Magic is real. Look at us.'),
    A('dragon', 'Baby dragon', 'legendary', 'Breathes tiny heart-shaped flames.'),
    A('kitsune', 'Kitsune', 'legendary', 'Nine tails, one true love.'),
    A('moonkitty', 'Moon kitty', 'legendary', 'Born from a wish on a shooting star.'),
  ];
  const BY_ID = Object.fromEntries(ANIMALS.map((a) => [a.id, a]));

  // ---------- art ----------
  // The animals are Google’s Noto Emoji 3D pictures (public/animals/<id>.png, 384px, transparent). Noto has no red panda, axolotl, snow leopard,
  // kitsune or moon kitty, so those five are recoloured Noto animals (see tools/noto-variants.py). The card frames, backgrounds and rarity styling are ours (style.css).
  const CREDIT = 'Animal art: Google Noto Emoji';
  const draw = (id, opt) => (BY_ID[id] ? '<img class="animal-img' + (opt && opt.silhouette ? ' sil' : '') + '" src="/animals/' + id + '.png" alt="" width="384" height="384" draggable="false" decoding="async">' : '');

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

  const api = { RARITIES, ANIMALS, BY_ID, draw, cardInner, stats, HABITAT, CREDIT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OurRoomAnimals = api;
})(typeof self !== 'undefined' ? self : this);
