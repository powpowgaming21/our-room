'use strict';
// Headless phone check: the 3D character renders on the Profile tab, the Customize sheet opens with a 3D preview.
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
(async () => {
  const app = createApp({ store: fileStore(fs.mkdtempSync(path.join(os.tmpdir(), 'duo-3d-'))) });
  const port = await app.start(0, '127.0.0.1');
  const A = await phone(port), B = await phone(port);
  A.ws.send(JSON.stringify({ t: 'create', name: 'Marc', emoji: '🦊', color: '#ff8a7a' })); await sleep(150);
  B.ws.send(JSON.stringify({ t: 'join', code: A.code, name: 'Kit', emoji: '🌸', color: '#b79cff' })); await sleep(150);
  B.ws.send(JSON.stringify({ t: 'char.save', look: { g: 'F', skin: '3', face: '1', eyes: '2', hair: 'F_hair_bun2_CL', hairColor: '6b4226', top: 'F_top_tshirt1.base', bot: 'F_bot_pants1.base', shoes: 'F_shoes_sneakers_LH.base' } })); await sleep(150);
  const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], headless: 'new' });
  const pg = await br.newPage(); await pg.setViewport({ width: 393, height: 851, deviceScaleFactor: 2 });
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e))); if (process.env.DBG) { pg.on('console', (m) => console.log('C', m.text().slice(0, 300))); pg.on('response', (x) => { if (x.status() >= 400) console.log('HTTP', x.status(), x.url()); }); pg.on('pageerror', (e) => console.log('PE', String(e).slice(0,300))); }
  await pg.goto('http://127.0.0.1:' + port + '/');
  await pg.evaluate((s) => localStorage.setItem('ourroom.session', JSON.stringify(s)), { code: A.code, token: A.token });
  await pg.goto('http://127.0.0.1:' + port + '/#profile'); await pg.reload();
  await pg.waitForSelector('.pf-c3d.ready', { timeout: +(process.env.T3D || 60000) }).catch(async (e) => { await pg.screenshot({ path: path.join(OUT, 'or-3d-fail.png') }); console.log(await pg.evaluate(() => [...document.querySelectorAll('[data-c3d]')].map((e) => e.className + ' ' + e.children.length).join(' | '))); throw e; });
  const n = await pg.$$eval('.pf-c3d canvas', (x) => x.length); assert(n >= 1); ok('my character renders in 3D on the Profile tab');
  const el = await pg.$('.pf-c3d'); const s1 = await el.screenshot({ encoding: 'base64' }); await sleep(1500); const s2 = await el.screenshot({ encoding: 'base64' });
  assert(s1 !== s2); ok('the idle animation is playing');
  await pg.screenshot({ path: path.join(OUT, 'or-3d-profile.png') });
  await pg.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Customize/.test(b.textContent)).click());
  await pg.waitForSelector('.wd-c3d.ready', { timeout: 60000 }); ok('Customize opens with a big 3D preview');
  await pg.evaluate(() => [...document.querySelectorAll('.wd-tabs button')].find((b) => /Tops/.test(b.textContent)).click()); await sleep(300);
  const tiles = await pg.$$eval('.wd-item', (x) => x.length); const locked = await pg.$$eval('.wd-item.locked', (x) => x.length);
  assert(tiles > 20 && locked > 10); ok('tops tab lists ' + tiles + ' items with locked ones showing shard prices');
  assert(await pg.$eval('.sheet', (e) => /Studio Polyport/.test(e.textContent))); ok('credit line is shown');
  await pg.screenshot({ path: path.join(OUT, 'or-3d-customize.png') });
  assert(!errs.length, errs.join('\n')); ok('no page errors');
  await br.close(); console.log('\n' + passed + ' passed'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
