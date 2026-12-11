'use strict';
// Two headless Chrome phones: level card on home, card album, pack reveal (common + legendary), level-up, gifting, Uno subtitle.
// Screenshots: SHOTS/cards-*.png
const puppeteer = require('puppeteer-core');
const os = require('os'), fs = require('fs'), path = require('path');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const K = require('../server/cards');
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'duo-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = require('assert');
const ok = (m) => console.log('  ✓ ' + m);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duoc-'));
  const store = fileStore(dir); const app = createApp({ store }); const port = await app.start(0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const mkPhone = async () => {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
    await page.setViewport({ width: 390, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|net::|Failed to load resource/.test(m.text())) page.errors.push(m.text()); });
    page.on('dialog', (d) => d.accept());
    return page;
  };
  const text = (p) => p.evaluate(() => document.body.innerText);
  const shot = (p, name, full) => p.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: !!full });
  const clickText = async (p, t, sel = 'button') => {
    const found = await p.evaluate((t, sel) => { const el = [...document.querySelectorAll(sel)].reverse().find((e) => e.innerText.includes(t) && !e.disabled); if (el) { el.click(); return true; } return false; }, t, sel);
    if (!found) throw new Error('no ' + sel + ' with text: ' + t + '\n' + (await text(p)).slice(0, 400));
    await sleep(250);
  };
  const waitText = async (p, t, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if ((await text(p)).includes(t)) return; await sleep(80); } throw new Error('never saw: ' + t + '\n---\n' + (await text(p)).slice(0, 500)); };
  const waitFor = async (p, fn, what, arg, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await p.evaluate(fn, arg)) return; await sleep(100); } throw new Error('timed out: ' + what); };
  const go = async (p, v) => { await p.evaluate((v) => { location.hash = '#' + v; }, v); await sleep(400); };

  const A = await mkPhone(), B = await mkPhone();
  await A.goto(base); await sleep(400);
  await A.type('#w-name', 'Marc'); await clickText(A, '🦊'); await clickText(A, 'Create a new room');
  await waitText(A, 'Invite your person');
  const code = await A.evaluate(() => window.__ourRoom.session.code);
  await B.goto(`${base}/?join=${code}`); await sleep(400);
  await B.type('#w-name', 'Kit'); await clickText(B, '🌸'); await clickText(B, 'Join room');
  await waitText(A, 'Marc & Kit'); ok('both phones in the room');
  const sw = await A.evaluate(async () => { const r = await fetch('/sw.js'); return r.text(); }); assert(sw.includes('our-room-v12') && sw.includes('/animals.js')); ok('serves cache v12 with animals.js');
  const st = app.rooms()[code];

  // ---- home level card ----
  await waitFor(A, () => !!document.querySelector('.lvl-card'), 'level card');
  await waitText(A, 'New in town'); await waitText(A, '100 XP to level 2');
  await shot(A, 'cards-1-home-level'); ok('home shows level 1, title and XP to next level');
  await go(A, 'games'); await waitText(A, 'Match colours, skips & wilds'); assert(!(await text(A)).includes('stack +4s')); ok('Uno tile no longer claims stacking'); await go(A, 'home');

  // ---- chat earns XP ----
  await go(A, 'chat'); await A.type('#c-text', 'good morning 🌞'); await clickText(A, 'Send'); await sleep(300);
  await go(A, 'home'); await waitText(A, '98 XP to level 2'); ok('sending a message moves the bar (+2 XP)');

  // ---- album + reveal ----
  await clickText(A, 'Card album'); await waitText(A, 'Our card album'); await waitText(A, '3 card packs to open');
  assert.strictEqual(await A.evaluate(() => document.querySelectorAll('.album .acard.locked').length), 36); await shot(A, 'cards-2-album-empty'); ok('empty album: 36 locked silhouettes');
  // freeze the reveal animation at fixed moments so the screenshots are repeatable: foil pack shaking, then the card turning over
  const freezeAt = async (p, ms) => p.evaluate((ms) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = ms; }), ms);
  const resume = async (p) => p.evaluate(() => document.getAnimations().forEach((a) => a.play()));
  await clickText(A, 'Open a pack'); await waitFor(A, () => !!document.querySelector('#cards-pop .acard'), 'reveal');
  await freezeAt(A, 450); await shot(A, 'cards-3-reveal-pack'); await freezeAt(A, 1300); await shot(A, 'cards-3b-reveal-flip'); await resume(A); await sleep(2300);
  await shot(A, 'cards-4-reveal'); const t1 = await text(A); assert(/New friend/.test(t1)); ok('pack opens with a reveal: ' + t1.match(/New friend: ([^!]+)/)[1]);
  await clickText(A, 'Later'); await waitFor(A, () => !document.getElementById('cards-pop'), 'reveal closed');
  // forced legendary
  K.rollRarity = ((orig) => { const f = () => 'legendary'; f.orig = orig; return f; })(K.rollRarity);
  await clickText(A, 'Open a pack'); await waitFor(A, () => !!document.querySelector('#cards-pop.rv-legendary'), 'legendary reveal'); await freezeAt(A, 1250); await shot(A, 'cards-5b-reveal-legendary-flip'); await resume(A); await sleep(2300);
  await shot(A, 'cards-5-reveal-legendary'); ok('legendary reveal with gold rays');
  K.rollRarity = K.rollRarity.orig;
  await clickText(A, 'Open another'); await waitFor(A, () => !!document.querySelector('#cards-pop .acard'), 'third'); await sleep(2200); await clickText(A, 'Yay'); 
  await clickText(A, 'Today’s free card'); await waitFor(A, () => !!document.querySelector('#cards-pop .acard'), 'free'); await sleep(2100); await clickText(A, 'Yay');
  await waitText(A, 'Free card collected today'); ok('3 starter packs + free daily card opened');
  assert.strictEqual(Object.values(st.cards.a.owned).reduce((x, y) => x + y, 0), 4);

  // ---- fill both albums a bit so the shared album looks lived in ----
  const AN = require('../public/animals');
  AN.ANIMALS.forEach((a, i) => { if (i % 3 !== 2) st.cards.a.owned[a.id] = (st.cards.a.owned[a.id] || 0) + (i % 4 === 0 ? 2 : 1); if (i % 2 === 0 || a.r === 'legendary') st.cards.b.owned[a.id] = 1; });
  delete st.cards.a.owned.moonkitty; delete st.cards.b.owned.moonkitty; st.cards.a.owned.kitten = 3;
  // any action re-broadcasts the room; send a heart from Kit
  await go(B, 'home'); await clickText(B, 'Thinking of you'); await sleep(400); await go(B, 'cards');
  await waitFor(A, () => document.querySelectorAll('.album .acard:not(.locked)').length >= 28, 'filled album');
  await shot(A, 'cards-6-album', true); ok('shared album: both collections, duplicates counted, partner-only cards marked');
  await clickText(A, 'Missing'); await shot(A, 'cards-7-missing'); await clickText(A, 'All');
  // card info + gift
  await A.evaluate(() => document.querySelector('.album [data-card="kitten"]').click()); await sleep(300);
  await waitText(A, 'You have 3 copies'); await shot(A, 'cards-8-card-detail'); await clickText(A, 'Gift a spare');
  await waitFor(B, () => /gifted you a Kitten/.test(document.getElementById('toast').textContent), 'gift toast on Kit');
  assert.strictEqual(st.cards.a.owned.kitten, 2); ok('gifting a duplicate shows on Kit’s phone');

  // ---- level up ----
  st.lvl.xp = 99; st.lvl.last.b.chat = 0;
  await go(B, 'chat'); await B.type('#c-text', 'love you!'); await clickText(B, 'Send');
  await waitFor(A, () => !!document.querySelector('.levelup'), 'level-up on Marc');
  assert(await B.evaluate(() => !document.querySelector('.levelup'))); ok('no celebration over the chat while Kit is typing');
  await go(B, 'home'); await waitFor(B, () => !!document.querySelector('.levelup'), 'level-up on Kit once back home');
  await sleep(900); await shot(A, 'cards-9-level-up'); ok('level-up celebration on both phones');
  await clickText(A, 'Yay us'); await waitFor(A, () => !document.querySelector('.levelup'), 'closed'); await sleep(300);
  await go(A, 'home'); await waitText(A, 'Pen pals'); await shot(A, 'cards-10-home-level2'); ok('home shows level 2 after the celebration');
  assert(await B.evaluate(() => !!document.querySelector('.levelup'))); ok('Kit still sees their own celebration until they tap it');

  for (const p of [A, B]) assert.deepStrictEqual(p.errors, []);
  ok('no page errors');
  await browser.close(); await app.close();
  console.log('\nBrowser card checks passed. Screenshots in ' + SHOTS);
})().catch((e) => { console.error(e); process.exit(1); });
