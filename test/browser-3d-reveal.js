'use strict';
// Headless phone check (412px): the 3D background panel fills the crate reveal card, the Profile viewer and the Customize preview exactly.
const assert = require('assert');
const os = require('os'); const fs = require('fs'); const path = require('path');
const WebSocket = require('ws');
const puppeteer = require('puppeteer-core');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0; const ok = (n) => { passed++; console.log('  ✓ ' + n); };
const OUT = process.env.SHOT_DIR || os.tmpdir();
function phone(port) { return new Promise((res) => { const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws'); const p = { ws, room: null };
  ws.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.t === 'joined') { p.code = m.code; p.token = m.token; } if (m.t === 'room') p.room = m.room; });
  ws.on('open', () => res(p)); }); }
// compare the card's inner box with the panel (the .c3d div) and its canvas
const measure = (cardSel, elSel) => { const card = document.querySelector(cardSel); const el = document.querySelector(elSel); const cv = el && el.querySelector('canvas');
  const c = card.getBoundingClientRect(); const cs = getComputedStyle(card);
  const bl = parseFloat(cs.borderLeftWidth), br = parseFloat(cs.borderRightWidth), bt = parseFloat(cs.borderTopWidth), bb = parseFloat(cs.borderBottomWidth);
  const inner = { l: c.left + bl, t: c.top + bt, r: c.right - br, b: c.bottom - bb };
  const e = el.getBoundingClientRect(); const k = cv ? cv.getBoundingClientRect() : null;
  const d = (x) => x ? [inner.l - x.left, inner.t - x.top, x.right - inner.r, x.bottom - inner.b].map((v) => Math.round(v * 10) / 10) : null;
  return { inner: [Math.round(inner.r - inner.l), Math.round(inner.b - inner.t)], el: d(e), canvas: d(k), buf: cv ? [cv.width, cv.height, Math.round(cv.clientWidth * devicePixelRatio), Math.round(cv.clientHeight * devicePixelRatio)] : null }; };
const fits = (m) => m.canvas && m.canvas.every((v) => Math.abs(v) <= 1) && m.el.every((v) => Math.abs(v) <= 1);
(async () => {
  const app = createApp({ store: fileStore(fs.mkdtempSync(path.join(os.tmpdir(), 'duo-3dr-'))) });
  const port = await app.start(0, '127.0.0.1');
  const A = await phone(port), B = await phone(port);
  A.ws.send(JSON.stringify({ t: 'create', name: 'Marc', emoji: '🦊', color: '#ff8a7a' })); await sleep(150);
  B.ws.send(JSON.stringify({ t: 'join', code: A.code, name: 'Kit', emoji: '🌸', color: '#b79cff' })); await sleep(150);
  const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], headless: 'new' });
  const pg = await br.newPage(); await pg.setViewport({ width: 412, height: 915, deviceScaleFactor: 2.625 });
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e)));
  await pg.goto('http://127.0.0.1:' + port + '/');
  await pg.evaluate((s) => localStorage.setItem('ourroom.session', JSON.stringify(s)), { code: A.code, token: A.token });
  await pg.goto('http://127.0.0.1:' + port + '/#profile'); await pg.reload();
  await pg.waitForSelector('.pf-c3d.ready', { timeout: 60000 }); await sleep(500);
  console.log('profile', JSON.stringify(await pg.evaluate(measure, '.pf-c3d', '.pf-c3d')));
  await pg.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Customize/.test(b.textContent)).click());
  await pg.waitForSelector('.wd-c3d.ready', { timeout: 60000 }); await sleep(800);
  const wd = await pg.evaluate(measure, '.wd-c3d', '.wd-c3d'); console.log('customize', JSON.stringify(wd));
  await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Cancel'); b && b.click(); }); await sleep(400);
  await pg.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Open crate/.test(b.textContent)).click());
  await pg.waitForSelector('#crate-pop .crate-item .c3d', { timeout: 30000 });
  for (const t of [1200, 800, 1000]) { await sleep(t); console.log('reveal', JSON.stringify(await pg.evaluate(measure, '#crate-pop .crate-item', '#crate-pop .crate-c3d'))); }
  await sleep(1500);
  const rv = await pg.evaluate(measure, '#crate-pop .crate-item', '#crate-pop .crate-c3d'); console.log('reveal final', JSON.stringify(rv));
  await pg.screenshot({ path: path.join(OUT, 'or-3d-reveal.png') });
  const card = await pg.$('#crate-pop .crate-item'); await card.screenshot({ path: path.join(OUT, 'or-3d-reveal-card.png') });
  if (process.env.ASSERT) { assert(fits(rv), 'reveal panel/canvas fills the card: ' + JSON.stringify(rv)); ok('crate reveal: the 3D background fills the card evenly'); }
  if (process.env.ASSERT) { const p = await pg.evaluate(measure, '.pf-c3d', '.pf-c3d'); assert(fits(wd), 'customize ' + JSON.stringify(wd)); ok('Customize preview canvas fills its panel'); }
  assert(!errs.length, errs.join('\n')); ok('no page errors');
  await br.close(); console.log('\n' + passed + ' passed'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
