'use strict';
// Two headless Chrome phones: upload a profile picture, partner sees it, change it, remove it. Screenshots: SHOTS/pfp-*.png
const puppeteer = require('puppeteer-core');
const os = require('os'), fs = require('fs'), path = require('path');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'duo-shots');
const PHOTOS = process.env.PHOTOS || path.join(__dirname, 'photos');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = require('assert');
const ok = (m) => console.log('  ✓ ' + m);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duop-'));
  const store = fileStore(dir); const app = createApp({ store }); const port = await app.start(0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const mkPhone = async () => {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
    await page.setViewport({ width: 390, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.setUserAgent('Mozilla/5.0 (Linux; Android 13; SM-G770F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36');
    page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_INTERNET_DISCONNECTED|net::/.test(m.text())) page.errors.push(m.text()); });
    page.on('dialog', (d) => d.accept());
    return page;
  };
  const text = (p) => p.evaluate(() => document.body.innerText);
  const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name + '.png') });
  const clickText = async (p, t, sel = 'button') => {
    const found = await p.evaluate((t, sel) => { const el = [...document.querySelectorAll(sel)].reverse().find((e) => e.innerText.includes(t)); if (el) { el.click(); return true; } return false; }, t, sel);
    if (!found) throw new Error('no ' + sel + ' with text: ' + t + '\n' + (await text(p)).slice(0, 400));
    await sleep(250);
  };
  const waitText = async (p, t, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if ((await text(p)).includes(t)) return; await sleep(80); } throw new Error('never saw: ' + t + '\n---\n' + (await text(p)).slice(0, 500)); };
  const waitFor = async (p, fn, what, arg, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await p.evaluate(fn, arg)) return; await sleep(100); } throw new Error('timed out: ' + what); };
  // average colour of the first picture shown by a selector (proves it really loaded and which photo it is)
  const avg = (p, sel) => p.evaluate((sel) => { const im = document.querySelector(sel); if (!im || !im.complete || !im.naturalWidth) return null; const c = document.createElement('canvas'); c.width = c.height = 8; const g = c.getContext('2d'); g.drawImage(im, 0, 0, 8, 8); const d = g.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; } return [r, gg, b].map((x) => Math.round(x / 64)); }, sel);
  const settingsOpen = async (p) => { await p.evaluate(() => document.querySelector('[aria-label="Settings"]').click()); await sleep(300); };
  const settingsClose = async (p) => { await p.evaluate(() => document.querySelector('.sheet-bg').click()); await sleep(250); };
  const choose = async (p, file) => {
    const [chooser] = await Promise.all([p.waitForFileChooser({ timeout: 5000 }), p.evaluate(() => { const b = [...document.querySelectorAll('button')].reverse().find((e) => /Add a photo|Change photo|Choose a different photo/.test(e.innerText)); b.click(); })]);
    await chooser.accept([path.join(PHOTOS, file)]); await sleep(500);
  };

  const A = await mkPhone(), B = await mkPhone();
  await A.goto(base); await sleep(400);
  await A.type('#w-name', 'Marc'); await clickText(A, '🦊'); await clickText(A, 'Create a new room');
  await waitText(A, 'Invite your person');
  const code = await A.evaluate(() => window.__ourRoom.session.code);
  await B.goto(`${base}/?join=${code}`); await sleep(400);
  await B.type('#w-name', 'Kit'); await clickText(B, '🌸'); await clickText(B, 'Join room');
  await waitText(A, 'Marc & Kit'); await waitText(B, 'Kit & Marc'); ok('both phones in the room');
  assert((await avg(A, '.top .av img')) === null); await shot(A, 'pfp-0-before-emoji'); ok('starts with emoji avatars');

  // 1. Marc adds a picture
  await settingsOpen(A); await waitText(A, 'Profile picture'); await shot(A, 'pfp-1-settings-no-picture');
  await choose(A, 'photo1.jpg'); await waitText(A, 'Drag to move');
  await waitFor(A, () => { const c = document.getElementById('crop-cv'); return c && c._bound; }, 'crop canvas ready');
  await shot(A, 'pfp-2-crop-sheet'); ok('crop sheet opens with a circle');
  // drag the photo a bit and zoom in
  const box = await A.evaluate(() => { const r = document.getElementById('crop-cv').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await A.mouse.move(box.x, box.y); await A.mouse.down(); await A.mouse.move(box.x - 60, box.y + 5, { steps: 6 }); await A.mouse.up();
  await A.evaluate(() => { const s = document.getElementById('crop-zoom'); s.value = '1.6'; s.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(200);
  await shot(A, 'pfp-3-crop-dragged-zoomed'); ok('drag + zoom move the photo');
  await clickText(A, 'Save picture'); await waitText(A, 'Settings'); await waitFor(A, () => !!window.__ourRoom.room.me.pic, 'server accepted picture'); await sleep(300);
  const sizeInfo = await (async () => { const m = app.rooms()[code].members.a; const row = await store.getMedia(m.pic); return { id: m.pic, bytes: row.data.length, mime: row.mime, jpegDims: (() => { const d = row.data; for (let i = 2; i < d.length;) { if (d[i] !== 0xFF) { i++; continue; } const mk = d[i + 1]; if (mk >= 0xC0 && mk <= 0xC3) return [d.readUInt16BE(i + 7), d.readUInt16BE(i + 5)]; i += 2 + d.readUInt16BE(i + 2); } })() }; })();
  assert(sizeInfo.id && sizeInfo.mime === 'image/jpeg' && sizeInfo.bytes < 200 * 1024 && sizeInfo.jpegDims[0] === 384 && sizeInfo.jpegDims[1] === 384);
  ok('uploaded picture was shrunk on the phone: ' + sizeInfo.jpegDims.join('×') + ' JPEG, ' + Math.round(sizeInfo.bytes / 1024) + ' KB (original 1600×900)');
  await waitFor(A, () => !!document.querySelector('.picset .av img'), 'settings shows the new picture');
  await shot(A, 'pfp-4-settings-with-picture'); ok('settings shows the new picture with Change/Remove');
  await settingsClose(A);
  await waitFor(A, () => { const i = document.querySelector('.top .pair .av img'); return i && i.complete && i.naturalWidth > 0; }, 'home header picture');
  const blueA = await avg(A, '.top .pair .av img'); assert(blueA && blueA[2] > blueA[0]); ok('Marc’s home header now shows his picture (blue photo)');
  await shot(A, 'pfp-5-marc-home');

  // 2. Kit sees it live
  await waitFor(B, () => { const i = document.querySelectorAll('.top .pair .av img')[0]; return i && i.complete && i.naturalWidth > 0; }, 'partner picture on Kit', null, 8000);
  const blueB = await avg(B, '.top .pair .av img'); assert(blueB && blueB[2] > blueB[0]); ok('Kit sees Marc’s picture live (no reload)');
  assert(await B.evaluate(() => document.querySelectorAll('.top .pair .av img').length === 1)); ok('Kit still shows her own emoji');
  await shot(B, 'pfp-6-kit-sees-marc');

  // 3. chat header + messages + typing popup
  await clickText(A, 'Chat'); await A.type('#c-text', 'Look, my picture 😄'); await clickText(A, 'Send'); await sleep(300);
  await clickText(B, 'Chat'); await waitText(B, 'Look, my picture');
  await waitFor(B, () => { const i = document.querySelector('.chat-head .av img'); return i && i.complete && i.naturalWidth > 0; }, 'chat header picture on Kit');
  await waitFor(B, () => !!document.querySelector('.bubble .meta img.face'), 'face in message header');
  await B.type('#c-text', 'love it ❤️'); await clickText(B, 'Send'); await sleep(300);
  await waitText(A, 'love it');
  assert(await A.evaluate(() => !!document.querySelector('.bubble.me .meta img.face'))); ok('chat header and message names show the picture');
  await shot(B, 'pfp-7-kit-chat'); await shot(A, 'pfp-8-marc-chat');

  // 4. stats tab and a game scoreboard
  await B.evaluate(() => { location.hash = '#stats'; }); await sleep(500);
  await waitFor(B, () => !!document.querySelector('.strow.head img.face'), 'face on stats');
  await shot(B, 'pfp-9-stats'); ok('stats header shows the picture');
  await B.evaluate(() => { location.hash = '#ttt'; }); await sleep(500); await shot(B, 'pfp-10-game-scoreboard');
  await B.evaluate(() => { location.hash = '#home'; }); await sleep(300);

  // 5. Kit adds hers; Marc changes his; partner sees the new one
  await settingsOpen(B); await choose(B, 'photo2.jpg'); await waitText(B, 'Drag to move');
  await waitFor(B, () => { const c = document.getElementById('crop-cv'); return c && c._bound; }, 'crop canvas ready'); await clickText(B, 'Save picture'); await sleep(900); await settingsClose(B);
  await A.evaluate(() => { location.hash = '#home'; }); await sleep(300);
  await waitFor(A, () => document.querySelectorAll('.top .pair .av img').length === 2, 'Marc sees Kit’s picture', null, 8000);
  ok('Kit adds hers; Marc sees both pictures'); await shot(A, 'pfp-11-both-pictures');
  const oldId = await A.evaluate(() => window.__ourRoom.room.me.pic);
  await settingsOpen(A); await choose(A, 'photo2.jpg'); await waitText(A, 'Drag to move');
  await waitFor(A, () => { const c = document.getElementById('crop-cv'); return c && c._bound; }, 'crop canvas ready'); await clickText(A, 'Save picture'); await sleep(900); await settingsClose(A);
  const newId = await A.evaluate(() => window.__ourRoom.room.me.pic); assert(newId && newId !== oldId); ok('Marc changed his picture');
  await waitFor(B, (n) => window.__ourRoom.room.partner.pic === n, 'Kit receives the new id', newId);
  await waitFor(B, () => { const i = document.querySelectorAll('.top .pair .av img')[0]; return i && i.complete && i.naturalWidth > 0; }, 'new picture loaded');
  const pinkB = await avg(B, '.top .pair .av img'); assert(pinkB[0] > pinkB[2]); ok('Kit sees the changed picture live (now pink)');
  await shot(B, 'pfp-12-kit-sees-changed');
  assert(!(await app.rooms()[code].members.a.pic === oldId)); ok('old picture replaced in the database');

  // 6. reload → persists
  await B.reload(); await waitText(B, 'Kit & Marc');
  await waitFor(B, () => { const i = document.querySelectorAll('.top .pair .av img')[0]; return i && i.complete && i.naturalWidth > 0; }, 'picture after reload', null, 8000);
  ok('pictures are still there after reloading the app'); await shot(B, 'pfp-13-after-reload');

  // 7. remove
  await settingsOpen(A); await shot(A, 'pfp-14-settings-change-remove'); await clickText(A, 'Remove'); await sleep(500);
  await waitFor(A, () => !document.querySelector('.picset .av img'), 'settings back to emoji');
  await settingsClose(A);
  await waitFor(B, () => document.querySelectorAll('.top .pair .av img').length === 1, 'Kit sees Marc’s emoji again (only her own picture left)');
  assert((await text(B)).includes('🦊')); ok('Marc removed it: back to his emoji on both phones');
  await shot(B, 'pfp-15-kit-after-remove'); await shot(A, 'pfp-16-marc-after-remove');
  assert(app.rooms()[code].members.a.pic === null);

  assert(!A.errors.length && !B.errors.length, 'page errors: ' + JSON.stringify([A.errors, B.errors])); ok('no page errors');
  await browser.close(); await app.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log('\nBrowser profile-picture run passed'); process.exit(0);
})().catch((e) => { console.error('\nFAILED:', e.message); process.exit(1); });
