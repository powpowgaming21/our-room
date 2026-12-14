'use strict';
// Character wardrobe for Our Room. Shared by the server (rules) and the app (names, colours).
// Art: "Avataaars" by Pablo Stanley (avataaars.com), free for personal and commercial use,
// drawn by the DiceBear avataaars style (MIT, Florian Körner), bundled and rendered on our own server.
(function (root) {
  // free base looks: anyone can pick these
  const BASE = {
    skin: [['614335', 'Deep'], ['ae5d29', 'Brown'], ['d08b5b', 'Tan'], ['edb98a', 'Light'], ['ffdbb4', 'Pale'], ['fd9841', 'Orange'], ['f8d25c', 'Yellow']],
    hair: [['shortFlat', 'Short'], ['shortWaved', 'Waved'], ['shortCurly', 'Short curly'], ['shortRound', 'Round'], ['theCaesar', 'Caesar'], ['theCaesarAndSidePart', 'Side part'], ['sides', 'Sides'], ['shavedSides', 'Shaved sides'], ['frizzle', 'Frizzle'], ['shaggy', 'Shaggy'], ['shaggyMullet', 'Mullet'], ['dreads01', 'Dreads'], ['dreads02', 'Dreads 2'], ['fro', 'Fro'], ['froBand', 'Fro + band'], ['bob', 'Bob'], ['bun', 'Bun'], ['curly', 'Curly'], ['curvy', 'Curvy'], ['bigHair', 'Big hair'], ['longButNotTooLong', 'Long'], ['miaWallace', 'Mia'], ['straight01', 'Straight'], ['straight02', 'Straight 2'], ['straightAndStrand', 'Strand'], ['frida', 'Frida'], ['dreads', 'Long dreads']],
    hairColor: [['2c1b18', 'Black'], ['4a312c', 'Dark brown'], ['724133', 'Brown'], ['a55728', 'Auburn'], ['b58143', 'Light brown'], ['d6b370', 'Blonde'], ['ecdcbf', 'Platinum'], ['c93305', 'Red'], ['f59797', 'Pink'], ['e8e1e1', 'Silver']],
    eyes: [['default', 'Normal'], ['happy', 'Happy'], ['wink', 'Wink'], ['hearts', 'Hearts'], ['squint', 'Squint'], ['side', 'Side-eye'], ['surprised', 'Surprised'], ['closed', 'Sleepy'], ['winkWacky', 'Wacky'], ['eyeRoll', 'Eye roll']],
    brows: [['defaultNatural', 'Natural'], ['raisedExcitedNatural', 'Excited'], ['flatNatural', 'Flat'], ['upDownNatural', 'Curious'], ['sadConcernedNatural', 'Worried'], ['angryNatural', 'Grumpy'], ['frownNatural', 'Frown']],
    mouth: [['smile', 'Smile'], ['default', 'Calm'], ['twinkle', 'Twinkle'], ['tongue', 'Tongue'], ['serious', 'Serious'], ['eating', 'Munching'], ['disbelief', 'Huh?'], ['concerned', 'Oh no']],
  };
  const DEFAULT_LOOK = { skin: 'edb98a', hair: 'shortFlat', hairColor: '2c1b18', eyes: 'happy', brows: 'defaultNatural', mouth: 'smile', top: 'tee', hat: null, glasses: null, extra: null, bg: null };
  const SLOTS = [['top', 'Tops', '👕'], ['hat', 'Hats', '🎩'], ['glasses', 'Glasses', '🕶️'], ['extra', 'Extras', '🥸'], ['bg', 'Backgrounds', '🎨']];
  // [id, slot, name, rarity, art]   art: top {c: clothing, cc: colour, g: graphic} · hat {t, hc} · glasses {a, ac} · extra {f, fc} · bg {b: [colours]}
  const I = (id, slot, name, r, art, free) => ({ id, slot, name, r, art, free: !!free });
  const ITEMS = [
    I('tee', 'top', 'Plain tee', 'common', { c: 'shirtCrewNeck', cc: '929598' }, true),
    // tops
    I('vneck_blue', 'top', 'Blue V-neck', 'common', { c: 'shirtVNeck', cc: '5199e4' }),
    I('scoop_pink', 'top', 'Pink scoop tee', 'common', { c: 'shirtScoopNeck', cc: 'ffafb9' }),
    I('hoodie_grey', 'top', 'Cozy grey hoodie', 'common', { c: 'hoodie', cc: '929598' }),
    I('sweater_navy', 'top', 'Navy sweater', 'common', { c: 'collarAndSweater', cc: '25557c' }),
    I('tee_mint', 'top', 'Mint tee', 'common', { c: 'shirtCrewNeck', cc: 'a7ffc4' }),
    I('hoodie_red', 'top', 'Red hoodie', 'rare', { c: 'hoodie', cc: 'ff5c5c' }),
    I('overalls', 'top', 'Denim overalls', 'rare', { c: 'overall', cc: '5199e4' }),
    I('tee_pizza', 'top', 'Pizza tee', 'rare', { c: 'graphicShirt', cc: 'ffffb1', g: 'pizza' }),
    I('tee_bear', 'top', 'Bear tee', 'rare', { c: 'graphicShirt', cc: 'b1e2ff', g: 'bear' }),
    I('blazer_black', 'top', 'Date-night blazer', 'rare', { c: 'blazerAndShirt', cc: '262e33' }),
    I('blazer_pink', 'top', 'Pink blazer & sweater', 'epic', { c: 'blazerAndSweater', cc: 'ff488e' }),
    I('tee_diamond', 'top', 'Diamond tee', 'epic', { c: 'graphicShirt', cc: '65c9ff', g: 'diamond' }),
    I('tee_bat', 'top', 'Bat tee', 'epic', { c: 'graphicShirt', cc: '262e33', g: 'bat' }),
    I('tee_deer', 'top', 'Deer tee', 'epic', { c: 'graphicShirt', cc: 'a7ffc4', g: 'deer' }),
    I('tee_skull', 'top', 'Skull tee', 'legendary', { c: 'graphicShirt', cc: 'ff488e', g: 'skull' }),
    I('blazer_gold', 'top', 'Golden blazer', 'legendary', { c: 'blazerAndSweater', cc: 'ffffb1' }),
    // hats
    I('beanie_grey', 'hat', 'Grey beanie', 'common', { t: 'winterHat1', hc: '929598' }),
    I('cap_black', 'hat', 'Black hat', 'common', { t: 'hat', hc: '262e33' }),
    I('beanie_blue', 'hat', 'Blue winter hat', 'common', { t: 'winterHat1', hc: '5199e4' }),
    I('earflap_red', 'hat', 'Red earflap hat', 'rare', { t: 'winterHat02', hc: 'ff5c5c' }),
    I('pompom_blue', 'hat', 'Pom-pom hat', 'rare', { t: 'winterHat03', hc: '65c9ff' }),
    I('turban', 'hat', 'Turban', 'rare', { t: 'turban', hc: '3c4f5c' }),
    I('cat_ears', 'hat', 'Kitty-ear hat', 'epic', { t: 'winterHat04', hc: 'ff488e' }),
    I('hijab_rose', 'hat', 'Rose hijab', 'epic', { t: 'hijab', hc: 'ffafb9' }),
    I('cat_gold', 'hat', 'Golden kitty hat', 'legendary', { t: 'winterHat04', hc: 'ffffb1' }),
    // glasses
    I('specs', 'glasses', 'Reading specs', 'common', { a: 'prescription01', ac: '262e33' }),
    I('round', 'glasses', 'Round glasses', 'common', { a: 'round', ac: '262e33' }),
    I('specs_blue', 'glasses', 'Blue specs', 'rare', { a: 'prescription02', ac: '5199e4' }),
    I('kurt', 'glasses', 'Retro shades', 'rare', { a: 'kurt', ac: '262e33' }),
    I('wayfarers', 'glasses', 'Wayfarers', 'epic', { a: 'wayfarers', ac: '262e33' }),
    I('sunnies_pink', 'glasses', 'Pink sunnies', 'epic', { a: 'sunglasses', ac: 'ff488e' }),
    I('eyepatch', 'glasses', 'Pirate eyepatch', 'legendary', { a: 'eyepatch', ac: '262e33' }),
    // extras
    I('stache', 'extra', 'Fancy moustache', 'common', { f: 'moustacheFancy', fc: '2c1b18' }),
    I('beard_light', 'extra', 'Light beard', 'common', { f: 'beardLight', fc: '4a312c' }),
    I('beard_med', 'extra', 'Full beard', 'rare', { f: 'beardMedium', fc: '4a312c' }),
    I('magnum', 'extra', 'Magnum moustache', 'epic', { f: 'moustacheMagnum', fc: '2c1b18' }),
    I('beard_majestic', 'extra', 'Majestic beard', 'legendary', { f: 'beardMajestic', fc: 'c93305' }),
    // backgrounds
    I('bg_sky', 'bg', 'Sky blue', 'common', { b: ['b1e2ff'] }),
    I('bg_blush', 'bg', 'Blush', 'common', { b: ['ffd5dc'] }),
    I('bg_mint', 'bg', 'Mint', 'common', { b: ['c2f5dd'] }),
    I('bg_lemon', 'bg', 'Lemon', 'common', { b: ['ffffb1'] }),
    I('bg_lilac', 'bg', 'Lilac', 'rare', { b: ['d9c6ff'] }),
    I('bg_peach', 'bg', 'Peach', 'rare', { b: ['ffc9a8'] }),
    I('bg_sunset', 'bg', 'Sunset', 'epic', { b: ['ff8a7a', 'ffd27a'] }),
    I('bg_ocean', 'bg', 'Ocean', 'epic', { b: ['5cc8ff', '7a5cff'] }),
    I('bg_galaxy', 'bg', 'Galaxy', 'legendary', { b: ['2b1055', 'd53a9d'] }),
  ];
  const BY_ID = {}; ITEMS.forEach((x) => { BY_ID[x.id] = x; });
  // same tiers, names and weights as the animal cards
  const RARITIES = [{ k: 'common', name: 'Common', w: 62 }, { k: 'rare', name: 'Rare', w: 27 }, { k: 'epic', name: 'Epic', w: 9 }, { k: 'legendary', name: 'Legendary', w: 2 }];
  const SHARDS = { common: 1, rare: 3, epic: 8, legendary: 20 };   // what a duplicate turns into
  const COST = { common: 6, rare: 18, epic: 45, legendary: 120 };  // what it costs to buy an item with shards
  const hasBase = (k, v) => BASE[k].some((x) => x[0] === v);
  // a look -> query string for /api/char.svg (the server checks every value again)
  function query(look) {
    const L = look || DEFAULT_LOOK; const p = new URLSearchParams();
    for (const k of ['skin', 'hair', 'hairColor', 'eyes', 'brows', 'mouth', 'top', 'hat', 'glasses', 'extra', 'bg']) if (L[k]) p.set(k, L[k]);
    return '/api/char.svg?' + p.toString();
  }
  const api = { BASE, DEFAULT_LOOK, SLOTS, ITEMS, BY_ID, RARITIES, SHARDS, COST, hasBase, query,
    CREDIT: 'Character art: “Avataaars” by Pablo Stanley (avataaars.com), free for personal and commercial use. Drawn with the DiceBear avataaars style (MIT).' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OurRoomChars = api;
})(typeof self !== 'undefined' ? self : this);
