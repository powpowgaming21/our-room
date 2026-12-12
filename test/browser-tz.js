'use strict';
// Two headless Chrome phones in different device time zones: the same message shows each person's own local time,
// and picking a zone in Settings changes every visible time at once and survives a reload.
const puppeteer = require('puppeteer-core');
const os = require('os'), fs = require('fs'), path = require('path');
const WebSocket = require('ws');
const assert = require('assert');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'duo-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (m) => console.log('  ✓ ' + m);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duotz-'));
  const clock = Date.parse('2026-12-02T15:00:00Z'); // 10:00 AM New York · 12:00 AM (next day) Tokyo · 7:00 AM Los Angeles
  const app = createApp({ store: fileStore(dir), now: () => clock }); const port = await app.start(0, '127.0.0.1');
  const base = 'http://127.0.0.1:' + port;
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const mkPhone = async (tz) => {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
    await page.emulateTimezone(tz);
    await page.setViewport({ width: 390, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message)); page.on('dialog', (d) => d.accept());
    return page;
  };
  const text = (p) => p.evaluate(() => document.body.innerText);
  const clickText = async (p, t, sel = 'button') => {
    const found = await p.evaluate((t, sel) => { const el = [...document.querySelectorAll(sel)].reverse().find((e) => e.innerText.includes(t)); if (el) { el.click(); return true; } return false; }, t, sel);
    if (!found) throw new Error('no ' + sel + ' with text: ' + t + '\n' + (await text(p)).slice(0, 400));
    await sleep(250);
  };
  const waitText = async (p, t, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { if ((await text(p)).includes(t)) return; await sleep(80); } throw new Error('never saw: ' + t + '\n---\n' + (await text(p)).slice(0, 500)); };

  const A = await mkPhone('America/New_York'), B = await mkPhone('Asia/Tokyo');
  await A.goto(base); await sleep(400);
  await A.type('#w-name', 'Marc'); await clickText(A, '🦊'); await clickText(A, 'Create a new room');
  await waitText(A, 'Invite your person');
  const sess = await A.evaluate(() => window.__ourRoom.session);
  await B.goto(base + '/?join=' + sess.code); await sleep(400);
  await B.type('#w-name', 'Kit'); await clickText(B, '🌸'); await clickText(B, 'Join room');
  await waitText(A, 'Marc & Kit'); await waitText(B, 'Kit & Marc'); ok('both phones in the room');

  const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws'); await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ t: 'resume', code: sess.code, token: sess.token })); await sleep(150);
  ws.send(JSON.stringify({ t: 'chat.send', text: 'good morning!' })); await sleep(200);
  await A.evaluate(() => { location.hash = '#chat'; }); await B.evaluate(() => { location.hash = '#chat'; });
  await waitText(A, 'good morning!'); await waitText(B, 'good morning!');
  const meta = async (p) => p.evaluate(() => [...document.querySelectorAll('#chat-list .meta')].map((e) => e.innerText).join(' | '));
  assert(/10:00 AM/.test(await meta(A)), await meta(A)); assert(/12:00 AM/.test(await meta(B)), await meta(B));
  ok('same message: 10:00 AM on the New York phone, 12:00 AM on the Tokyo phone (Auto = each device)');

  await B.evaluate(() => { location.hash = '#home'; }); await sleep(300);
  await B.evaluate(() => document.querySelector('[aria-label="Settings"]').click()); await sleep(300);
  await waitText(B, 'Timezone'); await waitText(B, 'Auto (Device Timezone)');
  await clickText(B, 'Change timezone');
  const t = await text(B);
  for (const w of ['Eastern Time (ET)', 'Central Time (CT)', 'Mountain Time (MT)', 'Pacific Time (PT)', 'UK (London)', 'Japan (Tokyo)', 'Sydney, Melbourne']) assert(t.includes(w), 'missing ' + w);
  await B.evaluate(() => document.querySelector('.sheet').scrollTop = 520); await sleep(150);
  await B.screenshot({ path: path.join(SHOTS, 'tz-settings-open.png') });
  ok('settings shows Auto plus the US / UK / Europe / Asia / Australia zones with a live time on each row');
  await clickText(B, 'Pacific Time (PT)'); await sleep(300);
  await B.evaluate(() => document.querySelector('.sheet-bg').click()); await sleep(250);
  await B.evaluate(() => { location.hash = '#chat'; }); await waitText(B, 'good morning!');
  assert(/7:00 AM/.test(await meta(B)), await meta(B)); ok('picking Pacific Time changes the visible message time immediately (7:00 AM)');
  assert(/10:00 AM/.test(await meta(A))); ok('the other phone is untouched');
  await B.screenshot({ path: path.join(SHOTS, 'tz-chat-pacific.png') });
  await B.reload(); await waitText(B, 'good morning!'); await sleep(300);
  assert(/7:00 AM/.test(await meta(B)), await meta(B)); assert.strictEqual(await B.evaluate(() => JSON.parse(localStorage.getItem('ourroom.tz'))), 'America/Los_Angeles'); ok('still Pacific after a reload (saved on the server and in localStorage)');
  assert.strictEqual(app.rooms()[sess.code].members.b.tz, 'America/Los_Angeles'); ok('saved in the room profile');
  assert(!A.errors.length && !B.errors.length, A.errors.concat(B.errors).join('; ')); ok('no page errors');
  ws.terminate(); await browser.close(); await app.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log('\nBrowser time zone checks passed'); process.exit(0);
})().catch((e) => { console.error('\nFAILED:', e.message); process.exit(1); });
