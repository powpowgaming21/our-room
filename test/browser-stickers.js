'use strict';
// Two headless Chrome phones: stickers, a phone-picked animated GIF, pinned bar, and the new games (Uno, Emoji riddles, Two truths).
// Screenshots: SHOTS/stickers-*.png and SHOTS/games-*.png
const puppeteer = require('puppeteer-core');
const os = require('os'), fs = require('fs'), path = require('path');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'duo-shots');
const PHOTOS = path.join(__dirname, 'photos');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = require('assert');
const ok = (m) => console.log('  ✓ ' + m);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duos-'));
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
  const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name + '.png') });
  const clickText = async (p, t, sel = 'button') => {
    const found = await p.evaluate((t, sel) => { const el = [...document.querySelectorAll(sel)].reverse().find((e) => e.innerText.includes(t) && !e.disabled); if (el) { el.click(); return true; } return false; }, t, sel);
    if (!found) throw new Error('no ' + sel + ' with text: ' + t + '\n' + (await text(p)).slice(0, 400));
    await sleep(250);
  };
  const click = async (p, sel) => { const f = await p.evaluate((sel) => { const el = document.querySelector(sel); if (el) el.click(); return !!el; }, sel); if (!f) throw new Error('no ' + sel); await sleep(250); };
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
  const sw = await A.evaluate(async () => { const r = await fetch('/sw.js'); return r.text(); }); assert(sw.includes('our-room-v15')); ok('serves cache v15');

  // ---- stickers ----
  await go(A, 'chat'); await go(B, 'chat');
  await A.type('#c-text', 'hey you 💕'); await clickText(A, 'Send'); await waitText(B, 'hey you');
  await click(A, '[aria-label="Stickers and GIFs"]'); await waitFor(A, () => document.querySelectorAll('.sticker-grid .stk img').length === 16, 'sticker grid');
  await waitFor(A, () => [...document.querySelectorAll('.sticker-grid img')].every((i) => i.complete && i.naturalWidth > 0), 'sticker images loaded');
  await shot(A, 'stickers-1-picker'); ok('sticker picker opens with 16 stickers');
  await click(A, '[aria-label="Send sticker hugs"]');
  await waitFor(B, () => { const i = document.querySelector('#chat-list .sticker-img'); return i && i.complete && i.naturalWidth > 0; }, 'sticker shows on Kit');
  assert(await A.evaluate(() => !document.querySelector('.picker-panel'))); ok('sending a sticker closes the picker and it shows on Kit’s phone');
  await click(B, '[aria-label="Stickers and GIFs"]'); await click(B, '[aria-label="Send sticker love you"]'); await waitFor(A, () => document.querySelectorAll('#chat-list .sticker-img').length === 2, 'Kit sticker on Marc');
  await shot(B, 'stickers-2-in-chat'); ok('Kit replies with a sticker');

  // ---- GIF from the phone ----
  await click(A, '[aria-label="Stickers and GIFs"]'); await clickText(A, '🎞️ GIFs'); await waitText(A, 'Pick a GIF from your phone'); await shot(A, 'stickers-3-gif-tab');
  // too big first
  { const [ch] = await Promise.all([A.waitForFileChooser({ timeout: 5000 }), clickText(A, 'Pick a GIF from your phone')]); await ch.accept(['/tmp/huge.gif']); }
  await waitFor(A, () => /GIFs can be up to 3 MB/.test(document.getElementById('toast').textContent), 'too-big toast'); ok('a GIF over 3 MB shows a clear error');
  { const [ch] = await Promise.all([A.waitForFileChooser({ timeout: 5000 }), clickText(A, 'Pick a GIF from your phone')]); await ch.accept([path.join(PHOTOS, 'dance.gif')]); }
  await waitFor(B, () => { const i = document.querySelector('#chat-list img.chat-img.gif'); return i && i.complete && i.naturalWidth > 0; }, 'GIF arrives on Kit', null, 8000);
  const frame = (p) => p.evaluate(() => { const im = document.querySelector('#chat-list img.chat-img.gif'); const c = document.createElement('canvas'); c.width = 60; c.height = 45; const g = c.getContext('2d'); g.drawImage(im, 0, 0, 60, 45); return Array.from(g.getImageData(0, 0, 60, 45).data).join(','); });
  await B.bringToFront(); await sleep(200);
  const el = await B.$('#chat-list img.chat-img.gif'); await el.scrollIntoView();
  const f1 = (await el.screenshot()).toString('base64'); await sleep(450); const f2 = (await el.screenshot()).toString('base64');
  assert(f1 !== f2); ok('the GIF is still animated on Kit’s phone (frames change)');
  const row = await (async () => { const m = (await store.loadMessages(code)).messages.find((x) => x.kind === 'gif'); const media = await store.getMedia(m.mediaId); return { mime: media.mime, same: media.data.equals(fs.readFileSync(path.join(PHOTOS, 'dance.gif'))) }; })();
  assert(row.mime === 'image/gif' && row.same); ok('stored byte-for-byte as image/gif');
  await sleep(300); await shot(B, 'stickers-4-gif-in-chat');

  // ---- pins ----
  const textId = await B.evaluate(() => window.__ourRoom.chat.messages.find((m) => m.text === 'hey you 💕').id);
  await B.evaluate((id) => document.querySelector('[data-mid="' + id + '"] .bubble').click(), textId); await sleep(200);
  await clickText(B, '📌 Pin');
  await waitFor(A, () => !!document.querySelector('#pinned-bar'), 'pinned bar on Marc'); await waitText(A, 'hey you 💕');
  ok('Kit pins a message; Marc sees the pinned bar live');
  const gifId = await A.evaluate(() => window.__ourRoom.chat.messages.find((m) => m.kind === 'gif').id);
  await A.evaluate((id) => document.querySelector('[data-mid="' + id + '"] .bubble .meta').click(), gifId); await sleep(200); await clickText(A, '📌 Pin');
  const stkId = await A.evaluate(() => window.__ourRoom.chat.messages.find((m) => m.kind === 'sticker').id);
  await A.evaluate((id) => document.querySelector('[data-mid="' + id + '"] .bubble .meta').click(), stkId); await sleep(200); await clickText(A, '📌 Pin');
  await waitFor(B, () => (window.__ourRoom.room.pins || []).length === 3, 'three pins on Kit');
  await waitFor(B, () => /3 ▾/.test(document.getElementById('pinned-bar').innerText), 'count shown');
  await shot(B, 'stickers-5-pinned-bar'); ok('GIF and sticker pinned too; bar shows newest + count');
  // send a lot so the first message scrolls away, then jump
  for (let i = 0; i < 18; i++) { await A.type('#c-text', 'filler ' + i); await A.keyboard.press('Enter'); await sleep(60); }
  await waitText(B, 'filler 17');
  await click(B, '.pin-more'); await waitText(B, 'Pinned (3)'); await shot(B, 'stickers-6-pins-open');
  await B.evaluate(() => { const rows = [...document.querySelectorAll('.pin-list .pin-go')]; rows.find((r) => r.innerText.includes('hey you')).click(); }); await sleep(700);
  const inView = await B.evaluate((id) => { const el = document.querySelector('[data-mid="' + id + '"]'); const r = el.getBoundingClientRect(); const L = document.getElementById('chat-list').getBoundingClientRect(); return r.top >= L.top - 5 && r.bottom <= L.bottom + 5 && !!el.querySelector('.flash'); }, textId);
  assert(inView); ok('tapping a pin jumps to the message and highlights it');
  await shot(B, 'stickers-7-jumped');
  await click(B, '.pinned-bar .pin-more'); await click(B, '.pin-list .pin-row:first-child .pin-x');
  await waitFor(A, () => (window.__ourRoom.room.pins || []).length === 2, 'unpin reaches Marc'); ok('unpin from the list reaches Marc');
  await click(B, '.pinned-bar .pin-more').catch(() => {});
  // unsend a pinned GIF -> removed
  await A.evaluate((id) => { document.querySelector('[data-mid="' + id + '"]').scrollIntoView(); document.querySelector('[data-mid="' + id + '"] .bubble .meta').click(); }, gifId); await sleep(200);
  await clickText(A, 'Unsend');
  await waitFor(B, (id) => !(window.__ourRoom.room.pins || []).some((x) => x.id === id), 'unsent GIF unpinned on Kit', gifId);
  await waitFor(B, () => (window.__ourRoom.room.pins || []).length === 1, 'one pin left'); ok('unsending a pinned GIF removes it from the bar');
  await shot(A, 'stickers-8-after-unsend');

  // ---- typing popup + reply still work ----
  await go(A, 'home'); await B.type('#c-text', 'typing…'); await waitFor(A, () => !!document.getElementById('typing-pop'), 'typing popup'); ok('typing popup still works');
  await B.evaluate(() => { document.getElementById('c-text').value = ''; }); await B.evaluate(() => { window.__ourRoom.draft['c-text'] = ''; });

  // ---- games ----
  await go(A, 'games'); await waitText(A, 'Uno'); await waitText(A, 'Emoji riddles'); await waitText(A, 'Two truths'); await shot(A, 'games-1-tab'); ok('Games tab lists Uno, Emoji riddles, Two truths & a lie');
  // Uno: set a known hand so the screenshot shows a playable game
  const room = app.rooms()[code]; const u = room.games.uno;
  u.hands.a = ['r5', 'rS', 'W4', 'bD', 'W', 'g1', 'y7']; u.hands.b = ['y2', 'b3', 'g9', 'r8', 'W', 'gR', 'y4']; u.pile = ['r1']; u.color = 'r'; u.turn = 'a'; u.drew = false;
  await A.evaluate(() => {}); await go(A, 'uno'); await go(B, 'uno'); await A.reload(); await B.reload(); await go(A, 'uno'); await go(B, 'uno'); await waitText(A, 'Your turn');
  assert(await A.evaluate(() => document.querySelectorAll('.uno-hand .uno-card').length === 7)); await shot(A, 'games-2-uno');
  await click(A, '[aria-label="Wild draw four"]'); await waitText(A, 'Choose a colour'); await shot(A, 'games-3-uno-wild');
  await click(A, '.uno-pick [aria-label="Blue"]');
  await waitFor(B, () => window.__ourRoom.room.uno.hand.length === 11, 'Kit drew 4'); await waitText(B, 'Wild draw four → Blue');
  await shot(B, 'games-4-uno-kit'); ok('Uno: +4 with colour choice; Kit draws 4 and only sees her own hand');
  assert(await B.evaluate(() => document.querySelectorAll('.uno-hand .uno-card').length === 11 && /7 cards|6 cards/.test(document.querySelector('.uno-opp').innerText)));
  // Emoji riddles
  room.games.er.idx = require('../server/games3').RIDDLES.findIndex((x) => x[2] === 'Finding Nemo');
  await go(A, 'er'); await go(B, 'er'); await A.reload(); await B.reload(); await go(A, 'er'); await go(B, 'er');
  await waitText(A, 'Emoji riddles'); await A.type('#er-g', 'shark tale'); await clickText(A, 'Guess (3 left)'); await clickText(A, '💡 Hint');
  await waitText(B, 'Marc has guessed 1 time'); await shot(A, 'games-5-emoji-riddle');
  await B.type('#er-g', 'finding nemo'); await clickText(B, 'Guess'); await waitText(B, 'You got it');
  await A.type('#er-g', 'Finding Nemo'); await clickText(A, 'Guess'); await waitText(A, 'It was “Finding Nemo”'); await shot(A, 'games-6-emoji-result'); ok('Emoji riddles: guesses, hint, Kit solves first and wins');
  // Two truths and a lie
  await go(A, 'tt'); await go(B, 'tt');
  await waitText(A, 'write about yourself'); await A.type('#tt-1', 'I once won a karaoke contest'); await A.type('#tt-2', 'I have never broken a bone'); await A.type('#tt-l', 'I hate chocolate'); await shot(A, 'games-7-two-truths-write');
  await clickText(A, 'Shuffle & send'); await waitText(B, 'Which one is Marc’s lie?'); await shot(B, 'games-8-two-truths-guess');
  await B.evaluate(() => [...document.querySelectorAll('.tt-opt')].find((b) => b.innerText.includes('chocolate')).click()); await waitText(A, 'Kit caught your lie');
  await shot(B, 'games-9-two-truths-result'); ok('Two truths: write, guess, result on both');
  await clickText(B, 'Swap'); await waitText(B, 'write about yourself'); ok('roles swap');
  // Truth or dare still works
  await go(A, 'td'); await waitText(A, 'Truth or dare'); ok('Truth or dare still opens');

  assert(!A.errors.length && !B.errors.length, 'page errors: ' + JSON.stringify([A.errors, B.errors])); ok('no page errors');
  await browser.close(); await app.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log('\nBrowser stickers / pins / games run passed'); process.exit(0);
})().catch((e) => { console.error('\nFAILED:', e.message); process.exit(1); });
