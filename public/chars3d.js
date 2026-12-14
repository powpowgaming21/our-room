'use strict';
// 3D characters for Our Room (shared by the server rules and the app).
// Models: "Stylized Modular Characters - Modern Life" by Studio Polyport (licensed; only the converted, optimized
// GLBs the app needs are served — the original files are not redistributed).
(function (root) {
  const PALS = [['classic_cozy', 'Classic', '#7d8fb3'], ['pastal', 'Pastel', '#f3b7c6'], ['sunny', 'Sunny', '#f2c14e'], ['dreamy', 'Dreamy', '#b9a2e8'],
    ['nature', 'Nature', '#7fae6e'], ['cozy_winter', 'Winter', '#5b7fa6'], ['warm_autumn', 'Autumn', '#c9784a']];
  const PAL_NAME = {}; PALS.forEach(([k, n]) => { PAL_NAME[k] = n; });
  const BASE = {
    g: [['M', 'Guy'], ['F', 'Girl']],
    skin: [['1', 'Light'], ['2', 'Fair'], ['3', 'Tan'], ['4', 'Brown'], ['5', 'Deep']],
    face: [['1', 'Face 1'], ['2', 'Face 2']],
    eyes: [['1', 'Blue'], ['2', 'Green'], ['3', 'Hazel'], ['4', 'Brown'], ['5', 'Grey']],
    hairColor: [['1f1612', 'Black'], ['3b2416', 'Dark brown'], ['6b4226', 'Brown'], ['a0522d', 'Auburn'], ['c8a165', 'Blonde'], ['ecdcbf', 'Platinum'], ['b5332e', 'Red'], ['f29bb8', 'Pink'], ['7aa7e8', 'Blue'], ['d0d0d8', 'Silver']],
    hairM: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].map((n) => ['M_hair_hair' + n, 'Style ' + n]),
    hairF: [['F_hair_short1', 'Short 1'], ['F_hair_short2', 'Short 2'], ['F_hair_short3', 'Short 3'], ['F_hair_short4', 'Short 4'], ['F_hair_short5', 'Short 5'],
      ['F_hair_long1_CL', 'Long + band'], ['F_hair_long2', 'Long 2'], ['F_hair_long3', 'Long 3'], ['F_hair_long4', 'Long 4'], ['F_hair_long5', 'Long 5'], ['F_hair_long6_CL', 'Long + clip'],
      ['F_hair_bun1', 'Bun 1'], ['F_hair_bun2_CL', 'Bun + scrunchie'], ['F_hair_bun3', 'Bun 3'], ['F_hair_braid_CL', 'Braid'], ['F_hair_pony1_CL', 'Ponytail 1'], ['F_hair_pony2_CL', 'Ponytail 2']],
  };
  const SLOTS = [['top', 'Tops', '👕'], ['bot', 'Bottoms', '👖'], ['shoes', 'Shoes', '👟'], ['hat', 'Caps', '🧢'], ['glasses', 'Glasses', '👓'], ['ear', 'Earrings', '💎'], ['watch', 'Watches', '⌚'], ['beard', 'Beards', '🧔'], ['bg', 'Stage', '🎨']];
  // [mesh, name, body parts it hides]
  const TOPS = {
    M: [['M_top_tshirt1', 'Tee', 'chestShoulders lowerBelly upperArm upperBelly upperChest'], ['M_top_tshirt2_LS_TU', 'Long-sleeve tee', 'chestShoulders lowerArm lowerBelly upperArm upperBelly upperChest elbow'],
      ['M_top_tshirt3_LS', 'Henley', 'chestShoulders lowerBelly upperArm upperBelly upperChest elbow'], ['M_top_tshirt4_TU', 'Tucked tee', 'chestShoulders lowerBelly upperArm upperBelly upperChest'],
      ['M_top_casual1', 'Relaxed shirt', 'chestShoulders lowerBelly upperArm upperBelly'], ['M_top_casual2', 'Camp shirt', 'chestShoulders lowerBelly upperArm upperBelly'],
      ['M_top_hoodie_LS', 'Hoodie', 'chestShoulders lowerBelly upperArm upperBelly elbow'], ['M_top_jacket_LS', 'Jacket', 'chestShoulders lowerBelly upperArm upperBelly elbow'],
      ['M_top_blazer_LS', 'Blazer', 'chestShoulders lowerArm lowerBelly upperArm upperBelly upperChest elbow'], ['M_top_shirt_LS_TU', 'Dress shirt', 'chestShoulders lowerArm lowerBelly upperArm upperBelly upperChest elbow'],
      ['M_top_shirt1_LS_TU', 'Rolled shirt', 'chestShoulders lowerArm upperArm upperBelly elbow'], ['M_top_shirt2_TU', 'Polo', 'chestShoulders lowerBelly upperArm upperBelly upperChest'],
      ['M_top_shirt3_TU', 'Short-sleeve shirt', 'chestShoulders lowerBelly upperArm upperBelly upperChest elbow'], ['M_top_shirt4_LS_TU', 'Oxford shirt', 'chestShoulders lowerArm lowerBelly upperArm upperBelly upperChest elbow']],
    F: [['F_top_tshirt1', 'Tee', 'bra chestShoulders upperBelly upperChest'], ['F_top_tshirt2', 'Crop tee', 'bra upperBelly'], ['F_top_tshirt3', 'Tank', 'bra chestShoulders'],
      ['F_top_tshirt4_LS', 'Long-sleeve tee', 'bra chestShoulders lowerArm upperArm upperBelly upperChest'], ['F_top_tshirt5_TU', 'Tucked tee', 'bra chestShoulders upperBelly'],
      ['F_top_tshirt6', 'Boxy tee', 'bra chestShoulders upperBelly upperChest'], ['F_top_tshirt7', 'Baby tee', 'bra chestShoulders upperBelly upperChest'], ['F_top_tshirt8', 'Long tee', 'bra chestShoulders lowerBelly upperBelly upperChest'],
      ['F_top_tshirt9', 'Off-shoulder top', 'bra chestShoulders upperChest'], ['F_top_tshirt10_TU', 'Fitted tee', 'bra chestShoulders upperBelly upperChest'], ['F_top_tshirt11_LS', 'Wrap top', 'bra chestShoulders lowerArm upperArm upperBelly'],
      ['F_top_tshirt12', 'Ruffle top', 'bra chestShoulders upperBelly'], ['F_top_tshirt13_TU', 'Cami', 'bra upperBelly'], ['F_top_tshirt14', 'Halter', 'chestShoulders upperBelly'],
      ['F_top_shirt1_TU', 'Blouse', 'bra chestShoulders upperArm upperBelly'], ['F_top_shirt2_TU', 'Button shirt', 'bra chestShoulders upperArm upperBelly'],
      ['F_top_sweater_LS_TU', 'Sweater', 'bra chestShoulders lowerArm upperArm upperBelly upperChest'], ['F_top_hoodie_LS', 'Hoodie', 'bra chestShoulders lowerArm lowerBelly upperArm upperBelly'],
      ['F_top_blazer_LS', 'Blazer', 'bra chestShoulders lowerArm lowerBelly upperArm upperBelly']],
  };
  const BOTS = {
    M: [['M_bot_pant5', 'Chinos', 'hip knee lowerLeg'], ['M_bot_pant1', 'Belted jeans', 'hip knee lowerLeg'], ['M_bot_pant4', 'Belted slacks', 'hip knee lowerLeg'], ['M_bot_pant7', 'Joggers', 'hip knee lowerLeg'],
      ['M_bot_pant8', 'Cargo pants', 'hip knee lowerLeg'], ['M_bot_pant9', 'Wide jeans', 'hip knee lowerLeg'], ['M_bot_pant6', 'Cropped pants', 'hip knee'], ['M_bot_pant2_BT', 'Boot jeans', 'hip knee'],
      ['M_bot_pant3_BT', 'Tucked cargos', 'hip knee'], ['M_bot_short1', 'Shorts', 'hip'], ['M_bot_short2', 'Board shorts', 'hip']],
    F: [['F_bot_pants1', 'Wide pants', 'hip knee lowerLeg'], ['F_bot_pants2', 'Jeans', 'hip knee lowerLeg'], ['F_bot_pants3', 'Flares', 'hip knee lowerLeg'], ['F_bot_pants4', 'Joggers', 'hip knee lowerLeg'],
      ['F_bot_pants5', 'Cargo pants', 'hip knee lowerLeg'], ['F_bot_pants6', 'Leggings', 'hip knee lowerLeg'], ['F_bot_pants7', 'Mom jeans', 'hip knee lowerLeg'], ['F_bot_pants8', 'Trousers', 'hip knee lowerLeg'],
      ['F_bot_pants3_BT', 'Tucked flares', 'hip knee'], ['F_bot_pants6_BT', 'Tucked leggings', 'hip knee'], ['F_bot_pants8_BT', 'Tucked trousers', 'hip knee'],
      ['F_bot_short1', 'Shorts', 'hip'], ['F_bot_short2', 'Denim shorts', 'hip'], ['F_bot_short3', 'Bike shorts', 'hip'], ['F_bot_skirt1', 'Skirt', 'hip'], ['F_bot_skirt2', 'Mini skirt', 'hip']],
  };
  // shoes: [mesh, name, feet to show ('' = covered)]
  const SHOES = {
    M: [['M_shoes_sneakers', 'Sneakers', ''], ['M_shoes_boots_BT', 'Boots', ''], ['M_shoes_office', 'Loafers', ''], ['M_shoes_sandles', 'Sandals', 'feet_LH'], ['M_shoes_flipflop', 'Flip-flops', 'feet_LH']],
    F: [['F_shoes_sneakers_LH', 'Sneakers', ''], ['F_shoes_boots1_BT_LH', 'Ankle boots', ''], ['F_shoes_boots2_BT_HH', 'Heeled boots', ''], ['F_shoes_boots3_BT_LH', 'Tall boots', ''],
      ['F_shoes_sandles_LH', 'Sandals', 'feet_LH'], ['F_shoes_flipflop_LH', 'Flip-flops', 'feet_LH'], ['F_shoes_heels1_HH', 'Heels', 'feet_HH'], ['F_shoes_heels2_HH', 'Strappy heels', 'feet_HH']],
  };
  const R3 = ['common', 'rare', 'epic'];
  const I = (o) => Object.assign({ g: '*', free: false, pal: null, fx: null, hide: '', feet: '' }, o);
  const ITEMS = [];
  const FREE = { M_top_tshirt1: 1, M_bot_pant5: 1, M_shoes_sneakers: 1, F_top_tshirt1: 1, F_bot_pants1: 1, F_shoes_sneakers_LH: 1 };
  const HERO = { M_top_hoodie_LS: 1, F_top_hoodie_LS: 1, M_top_jacket_LS: 1, M_top_blazer_LS: 1, F_top_blazer_LS: 1, M_shoes_sneakers: 1, F_shoes_sneakers_LH: 1, M_shoes_boots_BT: 1, F_shoes_boots2_BT_HH: 1, M_bot_pant7: 1, F_bot_skirt1: 1 };
  function clothes(slot, lists) {
    for (const g of ['M', 'F']) lists[g].forEach(([mesh, name, extra], i) => {
      const hide = slot === 'shoes' ? '' : extra; const feet = slot === 'shoes' ? extra : '';
      const pals = [PALS[i % 2][0], PALS[2 + (i % 3)][0], PALS[5 + (i % 2)][0]];
      pals.forEach((p, k) => ITEMS.push(I({ id: mesh + '.' + p, slot, g, mesh, pal: p, name: PAL_NAME[p] + ' ' + name.toLowerCase(), r: R3[k], hide, feet })));
      if (FREE[mesh]) ITEMS.push(I({ id: mesh + '.base', slot, g, mesh, pal: 'classic_cozy', name: 'Basic ' + name.toLowerCase(), r: 'common', free: true, hide, feet }));
      if (HERO[mesh]) {
        ITEMS.push(I({ id: mesh + '.gold', slot, g, mesh, fx: 'gold', name: 'Golden ' + name.toLowerCase(), r: 'legendary', hide, feet }));
        ITEMS.push(I({ id: mesh + '.neon', slot, g, mesh, fx: 'neon', name: 'Neon ' + name.toLowerCase(), r: 'legendary', hide, feet }));
      }
    });
  }
  clothes('top', TOPS); clothes('bot', BOTS); clothes('shoes', SHOES);
  // patterned shirt (its own print textures)
  PALS.forEach(([p, n], k) => ITEMS.push(I({ id: 'M_top_casual3_TX.' + p, slot: 'top', g: 'M', mesh: 'M_top_casual3_TX', tx: p, name: n + ' print shirt', r: k < 4 ? 'epic' : 'legendary', hide: 'chestShoulders lowerBelly upperArm upperBelly' })));
  // caps (hair with a cap, uses the cloth palette)
  [['F_hair_shortcap_CL', 'Cap + short hair'], ['F_hair_longcap_CL', 'Cap + long hair']].forEach(([mesh, name], i) =>
    [PALS[i][0], PALS[3 + i][0], PALS[5 + i][0]].forEach((p, k) => ITEMS.push(I({ id: mesh + '.' + p, slot: 'hat', g: 'F', mesh, pal: p, name: PAL_NAME[p] + ' ' + name.toLowerCase(), r: ['rare', 'rare', 'epic'][k] }))));
  ITEMS.push(I({ id: 'F_hair_shortcap_CL.neon', slot: 'hat', g: 'F', mesh: 'F_hair_shortcap_CL', fx: 'neon', name: 'Neon cap', r: 'legendary' }));
  // glasses + jewellery (shared or gendered)
  ITEMS.push(I({ id: 'C_glass_glass1', slot: 'glasses', mesh: 'C_glass_glass1', name: 'Round glasses', r: 'common' }));
  ITEMS.push(I({ id: 'C_glass_glass2', slot: 'glasses', mesh: 'C_glass_glass2', name: 'Square glasses', r: 'rare' }));
  ITEMS.push(I({ id: 'C_glass_glass2.shade', slot: 'glasses', mesh: 'C_glass_glass2', fx: 'shade', name: 'Sunglasses', r: 'epic' }));
  ITEMS.push(I({ id: 'C_glass_glass1.gold', slot: 'glasses', mesh: 'C_glass_glass1', fx: 'gold', name: 'Gold-rim glasses', r: 'legendary' }));
  for (let n = 1; n <= 14; n++) ITEMS.push(I({ id: 'F_ear_earing' + n, slot: 'ear', g: 'F', mesh: 'F_ear_earing' + n, name: 'Earrings ' + n, r: n <= 6 ? 'common' : n <= 11 ? 'rare' : 'epic' }));
  ITEMS.push(I({ id: 'F_ear_earing12.gold', slot: 'ear', g: 'F', mesh: 'F_ear_earing12', fx: 'gold', name: 'Gold hoops', r: 'legendary' }));
  for (const g of ['M', 'F']) {
    ITEMS.push(I({ id: g + '_watch_watch1', slot: 'watch', g, mesh: g + '_watch_watch1', name: 'Watch', r: 'rare' }));
    ITEMS.push(I({ id: g + '_watch_watch1.gold', slot: 'watch', g, mesh: g + '_watch_watch1', fx: 'gold', name: 'Gold watch', r: 'legendary' }));
  }
  for (let n = 1; n <= 10; n++) ITEMS.push(I({ id: 'M_beard_beard' + n, slot: 'beard', g: 'M', mesh: 'M_beard_beard' + n, name: 'Beard ' + n, r: n <= 5 ? 'common' : n <= 9 ? 'rare' : 'epic' }));
  // stage colours (same ids as the old 2D backgrounds, so they carry over)
  [['bg_sky', 'Sky blue', 'common', ['b1e2ff']], ['bg_blush', 'Blush', 'common', ['ffd5dc']], ['bg_mint', 'Mint', 'common', ['c2f5dd']], ['bg_lemon', 'Lemon', 'common', ['ffffb1']],
    ['bg_lilac', 'Lilac', 'rare', ['d9c6ff']], ['bg_peach', 'Peach', 'rare', ['ffc9a8']], ['bg_sunset', 'Sunset', 'epic', ['ff8a7a', 'ffd27a']], ['bg_ocean', 'Ocean', 'epic', ['5cc8ff', '7a5cff']],
    ['bg_galaxy', 'Galaxy', 'legendary', ['2b1055', 'd53a9d']]].forEach(([id, name, r, b]) => ITEMS.push(I({ id, slot: 'bg', name, r, b })));
  const BY_ID = {}; ITEMS.forEach((x) => { BY_ID[x.id] = x; });
  const RARITIES = [{ k: 'common', name: 'Common', w: 62 }, { k: 'rare', name: 'Rare', w: 27 }, { k: 'epic', name: 'Epic', w: 9 }, { k: 'legendary', name: 'Legendary', w: 2 }];
  const SHARDS = { common: 1, rare: 3, epic: 8, legendary: 20 };
  const COST = { common: 6, rare: 18, epic: 45, legendary: 120 };
  const DEFAULT = {
    M: { g: 'M', skin: '2', face: '1', eyes: '4', hair: 'M_hair_hair7', hairColor: '3b2416', top: 'M_top_tshirt1.base', bot: 'M_bot_pant5.base', shoes: 'M_shoes_sneakers.base', hat: null, glasses: null, ear: null, watch: null, beard: null, bg: null },
    F: { g: 'F', skin: '2', face: '1', eyes: '1', hair: 'F_hair_long2', hairColor: '3b2416', top: 'F_top_tshirt1.base', bot: 'F_bot_pants1.base', shoes: 'F_shoes_sneakers_LH.base', hat: null, glasses: null, ear: null, watch: null, beard: null, bg: null },
  };
  const hasBase = (k, v, g) => (k === 'hair' ? BASE[g === 'F' ? 'hairF' : 'hairM'] : BASE[k] || []).some((x) => x[0] === v);
  const fits = (it, g) => it.g === '*' || it.g === g;
  // old 2D items -> 3D items (owned ones carry over; anything without a match is refunded as shards)
  const MIGRATE = {
    hoodie_grey: ['M_top_hoodie_LS.classic_cozy', 'F_top_hoodie_LS.pastal'], hoodie_red: ['M_top_hoodie_LS.cozy_winter', 'F_top_hoodie_LS.warm_autumn'],
    blazer_black: ['M_top_blazer_LS.classic_cozy', 'F_top_blazer_LS.classic_cozy'], blazer_pink: ['M_top_blazer_LS.cozy_winter', 'F_top_blazer_LS.cozy_winter'], blazer_gold: ['M_top_blazer_LS.gold', 'F_top_blazer_LS.gold'],
    specs: ['C_glass_glass1'], round: ['C_glass_glass1'], specs_blue: ['C_glass_glass2'], kurt: ['C_glass_glass2.shade'], wayfarers: ['C_glass_glass2.shade'], sunnies_pink: ['C_glass_glass2.shade'], eyepatch: ['C_glass_glass1.gold'],
    beard_light: ['M_beard_beard1'], stache: ['M_beard_beard6'], beard_med: ['M_beard_beard3'], magnum: ['M_beard_beard7'], beard_majestic: ['M_beard_beard10'],
    bg_sky: ['bg_sky'], bg_blush: ['bg_blush'], bg_mint: ['bg_mint'], bg_lemon: ['bg_lemon'], bg_lilac: ['bg_lilac'], bg_peach: ['bg_peach'], bg_sunset: ['bg_sunset'], bg_ocean: ['bg_ocean'], bg_galaxy: ['bg_galaxy'],
  };
  const api = { PALS, BASE, SLOTS, ITEMS, BY_ID, RARITIES, SHARDS, COST, DEFAULT, MIGRATE, hasBase, fits,
    CREDIT: '3D characters by Studio Polyport (“Stylized Modular Characters – Modern Life”).' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OurRoom3D = api;
})(typeof self !== 'undefined' ? self : this);
