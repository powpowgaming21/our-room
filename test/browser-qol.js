'use strict';
// Two headless Chrome phones exercising the quality-of-life features; screenshots go to SHOTS (qol-*.png).
const puppeteer = require('puppeteer-core');
const os = require('os'), fs = require('fs'), path = require('path');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const { createPush } = require('../server/push');
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'duo-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = require('assert');
const ok = (m) => console.log('  ✓ ' + m);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duoq-'));
  const push = createPush({ publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U', privateKey: 'x', sender: async () => {} });
  const app = createApp({ store: fileStore(dir), push }); const port = await app.start(0, '127.0.0.1');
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
  const waitText = async (p, t, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { if ((await text(p)).includes(t)) return; await sleep(80); } throw new Error('never saw: ' + t + '\n---\n' + (await text(p)).slice(0, 500)); };

  const A = await mkPhone(), B = await mkPhone();
  await A.goto(base); await sleep(400);
  await A.type('#w-name', 'Marc'); await clickText(A, '🦊'); await clickText(A, 'Create a new room');
  await waitText(A, 'Invite your person');
  const code = await A.evaluate(() => window.__ourRoom.session.code);
  await B.goto(`${base}/?join=${code}`); await sleep(400);
  await B.type('#w-name', 'Kit'); await clickText(B, '🌸'); await clickText(B, 'Join room');
  await waitText(A, 'Marc & Kit'); await waitText(B, 'Kit & Marc'); ok('both phones in the room');

  // a 4-day streak so far (best 6), today not answered yet
  const room = app.rooms()[code]; const G = require('../server/games'); const today = G.etDate(Date.now());
  const shift = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
  for (const n of [-1, -2, -3, -4, -8, -9, -10, -11, -12, -13]) room.daily[shift(today, n)] = { q: 'Old question', answers: { a: { text: 'a', at: 1 }, b: { text: 'b', at: 1 } } };
  await clickText(B, 'Thinking of you'); await sleep(300);
  await waitText(A, '4-day streak'); assert(/best/i.test(await text(A))); ok('streak card on home: 4-day streak, best 6');
  assert((await text(A)).includes('Add Our Room to your home screen')); ok('install prompt card on home');
  await shot(A, 'qol-home-streak-install');
  await clickText(A, 'Show me how'); await waitText(A, 'Install app'); await shot(A, 'qol-install-sheet'); ok('install sheet with Android steps');
  await A.evaluate(() => document.querySelector('.sheet-bg').click()); await sleep(200);
  await clickText(A, 'Not now'); await sleep(200);
  await waitText(A, 'Know when Kit messages you'); ok('after "Not now", notifications card shows');
  await shot(A, 'qol-home-notifications');
  await A.evaluate(() => document.querySelector('[aria-label="Settings"]').click()); await sleep(300);
  await waitText(A, 'Turn on notifications'); await A.evaluate(() => document.querySelector('.sheet').scrollTop = 420); await sleep(150); await shot(A, 'qol-settings-notifications'); ok('settings has the notifications card');
  await A.evaluate(() => document.querySelector('.sheet-bg').click()); await sleep(200);

  // chat: presence in header, replies, reactions, seen marks
  await clickText(A, 'Chat'); await waitText(A, 'Online now'); ok('chat header shows Kit online');
  await A.type('#c-text', 'Pizza night on Friday? 🍕'); await clickText(A, 'Send'); await sleep(300);
  await A.type('#c-text', 'I found the place we talked about'); await clickText(A, 'Send'); await sleep(300);
  await waitText(A, 'Delivered'); ok('my message shows Delivered while Kit is not in the chat');
  await clickText(B, 'Chat'); await waitText(B, 'Pizza night'); await waitText(A, 'Seen'); ok('turns to Seen when Kit opens the chat');
  await B.evaluate(() => [...document.querySelectorAll('.bubble')].find((b) => b.innerText.includes('Pizza night')).click()); await sleep(250);
  await waitText(B, '↩ Reply'); await shot(B, 'qol-message-menu'); ok('tap a message → reactions + reply menu');
  await B.evaluate(() => document.querySelector('[aria-label="React ❤️"]').click()); await sleep(300);
  await waitText(A, '❤️'); ok('heart reaction shows on Marc’s phone');
  await B.evaluate(() => [...document.querySelectorAll('.bubble')].find((b) => b.innerText.includes('Pizza night')).click()); await sleep(200);
  await clickText(B, '↩ Reply'); await waitText(B, 'Replying to Marc');
  await B.type('#c-text', 'YES. Pepperoni or riot 😤'); await clickText(B, 'Send'); await sleep(400);
  await waitText(A, 'Pepperoni or riot');
  assert(await A.evaluate(() => !!document.querySelector('.bubble .quote'))); ok('reply shows the quoted message');
  await B.type('#c-text', 'typing'); await sleep(300); await waitText(A, 'typing…');
  await shot(A, 'qol-chat-reply-reaction-seen');
  await B.evaluate(() => { const t = document.getElementById('c-text'); t.value = ''; t.dispatchEvent(new Event('input')); }); await sleep(200);

  // unsend
  await A.evaluate(() => [...document.querySelectorAll('.bubble')].find((b) => b.innerText.includes('I found the place')).click()); await sleep(200);
  await clickText(A, 'Unsend'); await waitText(B, 'Marc unsent a message'); await waitText(A, 'You unsent a message'); ok('unsend removes it on both phones');

  // search
  await A.evaluate(() => document.querySelector('[aria-label="Search the chat"]').click()); await sleep(200);
  await A.type('#s-q', 'pizza'); await sleep(700); await waitText(A, 'Pizza night');
  assert(!(await text(A)).includes('I found the place')); await shot(A, 'qol-search'); ok('search finds the message');
  await A.evaluate(() => document.querySelector('.found').click()); await sleep(500);
  assert(await A.evaluate(() => !!document.querySelector('#chat-list'))); ok('tapping a result jumps back into the chat');

  // presence + connection drop
  await B.close(); await sleep(600);
  await waitText(A, 'Last seen'); ok('Kit leaves → "Last seen just now"');
  const cdp = await A.target().createCDPSession();
  await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await sleep(500); await waitText(A, 'offline'); ok('offline banner when the connection drops');
  await A.type('#c-text', 'sending this on the train'); await clickText(A, 'Send'); await sleep(300);
  await waitText(A, 'Waiting for connection'); await shot(A, 'qol-offline-outbox'); ok('message waits in the outbox while offline');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await A.evaluate(() => window.dispatchEvent(new Event('online')));
  const end = Date.now() + 9000; let sent = false;
  while (Date.now() < end) { const ms = await app.rooms()[code] && (await require('../server/store').fileStore(dir).loadMessages(code)).messages; if (ms && ms.some((m) => m.text === 'sending this on the train')) { sent = true; break; } await sleep(300); }
  assert(sent); ok('outbox message sends once back online');

  // instant reopen from cache
  const A2 = await A.browserContext().newPage(); await A2.setViewport({ width: 390, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  A2.errors = []; A2.on('pageerror', (e) => A2.errors.push(e.message));
  await A2.goto(base); await waitText(A2, 'Marc & Kit'); ok('reopening shows the room right away');
  for (const p of [A, A2]) assert.deepStrictEqual(p.errors, [], 'page errors: ' + p.errors.join('\n'));
  ok('no page errors');
  await browser.close(); await app.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log('\nBrowser QoL run passed. Screenshots in ' + SHOTS);
  process.exit(0);
})().catch((e) => { console.error('\nFAILED:', e.message); process.exit(1); });
