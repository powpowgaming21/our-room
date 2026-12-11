'use strict';
// Composer layout (mic on the left, Send always on the right) + chat order/scroll after a reload of the newest page.
// Screenshots: SHOTS/mic-*.png and SHOTS/chat-jump-*.png
const puppeteer = require('puppeteer-core');
const os = require('os'), fs = require('fs'), path = require('path');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'duo-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = require('assert');
const ok = (m) => console.log('  ✓ ' + m);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duom-'));
  let app = createApp({ store: fileStore(dir) }); const port = await app.start(0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const mkPhone = async (w = 390, hgt = 800) => {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
    await page.setViewport({ width: w, height: hgt, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
    return page;
  };
  const text = (p) => p.evaluate(() => document.body.innerText);
  const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name + '.png') });
  const clickText = async (p, t, sel = 'button') => {
    const f = await p.evaluate((t, sel) => { const el = [...document.querySelectorAll(sel)].reverse().find((e) => e.innerText.includes(t) && !e.disabled); if (el) { el.click(); return true; } return false; }, t, sel);
    if (!f) throw new Error('no ' + sel + ' with text: ' + t + '\n' + (await text(p)).slice(0, 400));
    await sleep(250);
  };
  const click = async (p, sel) => { const f = await p.evaluate((sel) => { const el = document.querySelector(sel); if (el) el.click(); return !!el; }, sel); if (!f) throw new Error('no ' + sel); await sleep(250); };
  const waitText = async (p, t, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if ((await text(p)).includes(t)) return; await sleep(80); } throw new Error('never saw: ' + t + '\n---\n' + (await text(p)).slice(0, 500)); };
  const waitFor = async (p, fn, what, arg, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await p.evaluate(fn, arg)) return; await sleep(100); } throw new Error('timed out: ' + what); };
  const go = async (p, v) => { await p.evaluate((v) => { location.hash = '#' + v; }, v); await sleep(400); };

  const A = await mkPhone(), B = await mkPhone();
  const drop = async () => { await app.close(); await sleep(1500); app = createApp({ store: fileStore(dir) }); await app.start(port, '127.0.0.1'); await waitFor(A, () => window.__ourRoom.conn === 'online', 'back online', null, 20000); return; await A.cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await sleep(2500); await A.cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); };
  await A.goto(base); await sleep(400);
  await A.type('#w-name', 'Marc'); await clickText(A, '🦊'); await clickText(A, 'Create a new room');
  await waitText(A, 'Invite your person');
  const code = await A.evaluate(() => window.__ourRoom.session.code);
  await B.goto(`${base}/?join=${code}`); await sleep(400);
  await B.type('#w-name', 'Kit'); await clickText(B, '🌸'); await clickText(B, 'Join room');
  await waitText(A, 'Marc & Kit'); ok('both phones in the room');

  // ---- composer layout ----
  const layout = (p, scope) => p.evaluate((scope) => {
    const c = document.querySelector(scope + ' .chat-compose'); const kids = [...c.children];
    const label = (e) => e.getAttribute('aria-label') || e.tagName;
    const inp = c.querySelector('.chat-input'); const send = c.querySelector('[aria-label="Send"]');
    return { order: kids.map(label), last: label(kids[kids.length - 1]), mic: kids.indexOf(c.querySelector('.mic')), input: kids.indexOf(inp),
      sendDisabled: send ? send.disabled : null, inputW: Math.round(inp.getBoundingClientRect().width), micRight: Math.round(c.querySelector('.mic') ? c.querySelector('.mic').getBoundingClientRect().right : 0),
      inputLeft: Math.round(inp.getBoundingClientRect().left), overflow: document.documentElement.scrollWidth > window.innerWidth };
  }, scope);
  await go(A, 'chat'); await go(B, 'chat');
  let L = await layout(A, '.chat-screen');
  assert.deepStrictEqual(L.order, ['Send a photo', 'Stickers and GIFs', 'Record a voice note', 'TEXTAREA', 'Send'], JSON.stringify(L));
  assert(L.sendDisabled === true); await shot(A, 'mic-1-empty');
  ok('empty box: 📷 😊 🎤 then text box, Send last on the right and disabled');
  // tapping the right-hand spot with an empty box must not start recording
  await click(A, '.chat-screen [aria-label="Send"]'); await sleep(300);
  assert(!(await A.$('.chat-compose.rec'))); ok('tapping the disabled Send does nothing (no recording)');
  await A.type('#c-text', 'hi babe, miss you 💕'); await sleep(200);
  L = await layout(A, '.chat-screen');
  assert.strictEqual(L.last, 'Send'); assert(L.sendDisabled === false && L.mic < L.input); await shot(A, 'mic-2-typing');
  ok('while typing: same layout, Send enabled');
  await click(A, '.chat-screen [aria-label="Send"]'); await waitText(B, 'hi babe, miss you');
  L = await layout(A, '.chat-screen'); assert.strictEqual(L.last, 'Send'); assert(L.sendDisabled === true); assert(!(await A.$('.chat-compose.rec')));
  ok('after sending: right button is still Send (disabled), nothing recorded');
  await A.type('#c-text', '   '); await sleep(150); L = await layout(A, '.chat-screen'); assert(L.sendDisabled === true); ok('spaces only → Send stays disabled');
  await A.evaluate(() => { const t = document.querySelector('#c-text'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(150);

  // narrow phones
  for (const w of [360, 320]) {
    await A.setViewport({ width: w, height: 740, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await sleep(200);
    const N = await layout(A, '.chat-screen');
    assert(!N.overflow && N.inputW >= 90, w + 'px: ' + JSON.stringify(N)); ok(w + 'px wide phone: no overflow, text box ' + N.inputW + 'px wide');
    if (w === 320) await shot(A, 'mic-3-narrow-320');
  }
  await A.setViewport({ width: 390, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await sleep(200);

  // voice note from the left mic + recording bar
  await click(A, '.chat-screen [aria-label="Record a voice note"]'); await waitText(A, 'Recording'); await sleep(1800);
  assert(await A.$('[aria-label="Cancel recording"]') && await A.$('[aria-label="Send voice note"]')); await shot(A, 'mic-4-recording');
  await click(A, '[aria-label="Cancel recording"]'); await sleep(400); assert(!(await A.$('.chat-compose.rec'))); ok('recording bar cancel works');
  await click(A, '.chat-screen [aria-label="Record a voice note"]'); await waitText(A, 'Recording'); await sleep(2200);
  await click(A, '[aria-label="Send voice note"]');
  await B.waitForSelector('#chat-list .voice .vplay', { timeout: 8000 }); ok('left mic records and the voice note reaches the partner');

  // ---- mini chat in a game ----
  await go(A, 'games'); await clickText(A, 'Tic', '.tile').catch(async () => { await A.evaluate(() => document.querySelector('.tile').click()); }); await sleep(400);
  await click(A, '.mini-fab'); await A.waitForSelector('#m-text');
  let M = await layout(A, '.mini-chat'); assert.deepStrictEqual(M.order, ['Send a photo', 'Stickers and GIFs', 'Record a voice note', 'TEXTAREA', 'Send'], JSON.stringify(M)); assert(M.sendDisabled === true);
  await shot(A, 'mic-5-mini-empty');
  await A.type('#m-text', 'your move 😏'); await sleep(200); M = await layout(A, '.mini-chat'); assert(M.sendDisabled === false && M.last === 'Send');
  await shot(A, 'mic-6-mini-typing'); ok('mini chat in a game: same layout, Send disabled when empty and enabled when typing');
  await click(A, '.mini-chat [aria-label="Send"]'); await waitText(B, 'your move'); ok('mini chat Send works');
  await click(A, '.mini-chat [aria-label="Record a voice note"]'); await waitText(A, 'Recording'); await sleep(1500); await click(A, '[aria-label="Send voice note"]'); await sleep(800); ok('mini chat mic records');
  await click(A, '[aria-label="Close chat"]');

  // ---- chat order after reloading the newest page ----
  // seed 450 messages spread over the last 9 days
  const now = Date.now(); const rows = [];
  for (let i = 1; i <= 450; i++) rows.push({ id: i, code, slot: i % 2 ? 'a' : 'b', text: 'msg #' + i, at: now - (450 - i) * 30 * 60000 });
  fs.writeFileSync(path.join(dir, 'messages.json'), JSON.stringify({ nextId: 451, rows }));
  await A.evaluate(() => localStorage.removeItem('ourroom.chatCache'));
  await A.reload(); await sleep(800); await go(A, 'chat');
  await waitFor(A, () => document.querySelectorAll('#chat-list [data-mid]').length >= 200, 'newest page');
  const state = (p) => p.evaluate(() => {
    const list = document.querySelector('#chat-list'); const ids = [...list.querySelectorAll('[data-mid]')].map((e) => +e.getAttribute('data-mid'));
    const top = list.getBoundingClientRect().top; let first = null;
    for (const el of list.querySelectorAll('[data-mid]')) { const r = el.getBoundingClientRect(); if (r.bottom > top + 1) { first = { id: +el.getAttribute('data-mid'), meta: el.querySelector('.meta').innerText.replace(/\s+/g, ' ') }; break; } }
    const sorted = ids.every((x, i) => i === 0 || x > ids[i - 1]);
    return { n: ids.length, sorted, uniq: new Set(ids).size === ids.length, first, atBottom: list.scrollHeight - list.scrollTop - list.clientHeight < 80, top: Math.round(list.scrollTop) };
  });
  // load older pages
  for (let k = 0; k < 3; k++) { await A.evaluate(() => { const b = [...document.querySelectorAll('#chat-list button')].find((e) => e.innerText.includes('Load earlier')); if (b) b.click(); }); await sleep(600); }
  await waitFor(A, () => document.querySelectorAll('#chat-list [data-mid]').length > 450 - 1 && document.querySelector('#chat-list [data-mid="1"]'), 'all older pages');
  // scroll to the middle (around message #150)
  await A.evaluate(() => { const el = document.querySelector('#chat-list [data-mid="150"]'); el.scrollIntoView({ block: 'start' }); }); await sleep(300);
  let s0 = await state(A); assert(s0.sorted && s0.uniq && !s0.atBottom); ok('loaded all ' + s0.n + ' messages in order, scrolled up to ' + s0.first.meta);
  await shot(A, 'chat-jump-1-before-reconnect');
  // reconnect (what happens when the phone wakes / the connection drops / the server restarts)
  await drop();
  await waitFor(A, () => window.__ourRoom.conn === 'online' && window.__ourRoom.chat.loaded, 'reconnected + reloaded'); await sleep(800);
  const s1 = await state(A);
  await shot(A, 'chat-jump-2-after-reconnect');
  assert(s1.sorted, 'messages out of order after reconnect: ' + JSON.stringify(s1)); assert(s1.uniq, 'duplicates'); assert(s1.n === 450, 'count ' + s1.n);
  assert(s1.first.id === s0.first.id, 'view moved from ' + s0.first.meta + ' to ' + s1.first.meta);
  ok('after reconnect: still ' + s1.n + ' messages in order, no duplicates, still looking at ' + s1.first.meta);

  // at the bottom: stays at the bottom after reconnect
  await A.evaluate(() => { const l = document.querySelector('#chat-list'); l.scrollTop = l.scrollHeight; }); await sleep(300);
  await drop();
  await waitFor(A, () => window.__ourRoom.conn === 'online' && window.__ourRoom.chat.loaded, 'reconnected'); await sleep(800);
  const s2 = await state(A); assert(s2.atBottom && s2.sorted && s2.n === 450, JSON.stringify(s2)); ok('when at the bottom, reconnect keeps the chat at the newest message');

  assert(!A.errors.length && !B.errors.length, 'page errors: ' + JSON.stringify([A.errors, B.errors])); ok('no page errors');
  await browser.close(); await app.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log('\nMic layout / chat order run passed'); process.exit(0);
})().catch((e) => { console.error('\nFAILED:', e && e.stack || e); process.exit(1); });
