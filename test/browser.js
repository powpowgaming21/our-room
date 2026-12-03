'use strict';
// Two real (headless Chrome) phones talking to the real server. Takes screenshots into SHOTS dir.
const puppeteer = require('puppeteer-core');
const os = require('os'), fs = require('fs'), path = require('path');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'duo-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = require('assert');
let n = 0; const ok = (m) => console.log('  ✓ ' + m);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duob-'));
  const app = createApp({ store: fileStore(dir) }); const port = await app.start(0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const mkPhone = async () => {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
    await page.setViewport({ width: 390, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
    return page;
  };
  const text = (p) => p.evaluate(() => document.body.innerText);
  const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name + '.png') });
  const clickText = async (p, t, sel = 'button') => {
    const ok = await p.evaluate((t, sel) => { const el = [...document.querySelectorAll(sel)].find((e) => e.innerText.includes(t)); if (el) { el.click(); return true; } return false; }, t, sel);
    if (!ok) throw new Error('no button with text: ' + t + '\n' + (await text(p)).slice(0, 300));
    await sleep(250);
  };
  const waitText = async (p, t, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { if ((await text(p)).includes(t)) return; await sleep(80); } throw new Error('never saw: ' + t + '\n---\n' + (await text(p)).slice(0, 400)); };

  const A = await mkPhone(), B = await mkPhone();
  await A.goto(base); await sleep(400);
  await shot(A, '01-welcome');
  await A.type('#w-name', 'Marc'); await clickText(A, '🦊'); await clickText(A, 'Create a new room');
  await waitText(A, 'Invite your person'); await shot(A, '02-lobby');
  const code = await A.evaluate(() => window.__ourRoom.session.code); assert(code.length === 6); ok('A created room ' + code);

  await B.goto(`${base}/?join=${code}`); await sleep(400);
  assert((await text(B)).includes('invited you')); ok('invite link shows invite banner');
  await B.type('#w-name', 'Kit'); await clickText(B, '🌸');
  assert(await B.evaluate(() => document.getElementById('w-code').value) === code); ok('invite link prefilled the code');
  await clickText(B, 'Join room');
  await waitText(B, 'Kit & Marc'); await waitText(A, 'Marc & Kit'); ok('both phones land on home');
  await shot(A, '03-home'); 

  // daily
  await clickText(A, 'Today’s question'); await waitText(A, 'Lock in');
  await clickText(B, 'Today’s question'); await waitText(B, 'Lock in');
  await B.type('#d-ans', 'Kit secret answer 4242'); await clickText(B, 'Lock in');
  await waitText(A, 'has locked in'); 
  assert(!(await A.content()).includes('Kit secret answer 4242')); ok('A’s page has no trace of B’s answer yet');
  await shot(A, '04-daily-partner-locked');
  await A.type('#d-ans', 'Marc says hi 💜'); await clickText(A, 'Lock in');
  await waitText(A, 'Kit secret answer 4242'); await waitText(B, 'Marc says hi'); ok('both answers revealed on both phones');
  await shot(B, '05-daily-revealed');

  // typing is not disturbed by incoming updates (21Q)
  await clickText(A, '←'); await clickText(B, '←');
  await clickText(A, '21 Questions'); await clickText(B, '21 Questions');
  await waitText(A, 'Think of something'); await A.type('#q-secret', 'The moon'); await shot(A, '06-21q-setup');
  await clickText(A, 'I’m ready'); await waitText(B, 'Question 1 of 21');
  await B.focus('#q-ask'); await B.keyboard.type('Is it big');
  await A.evaluate(() => {}); // nothing
  await clickText(B, 'Ask', 'button'); await waitText(A, 'Is it big');
  await shot(A, '07-21q-answer');
  await clickText(A, 'Yes'); await waitText(B, 'Yes');
  await B.focus('#q-ask'); await B.keyboard.type('half-typed ');
  const t0 = await B.evaluate(() => window.__ourRoom.room.serverTime);
  await A.reload(); await sleep(1200); // A leaves and returns: B gets live presence updates while typing
  assert(await B.evaluate((t0) => window.__ourRoom.room.serverTime > t0, t0));
  assert(await B.evaluate(() => document.activeElement.id === 'q-ask' && document.activeElement.value === 'half-typed ')); ok('B keeps focus + half-typed text while live updates arrive');
  assert(!(await B.content()).includes('The moon')); ok('guesser’s page never contains the secret');
  await B.evaluate(() => { document.getElementById('q-ask').value=''; document.getElementById('q-ask').dispatchEvent(new Event('input')); });
  await shot(B, '08-21q-guesser');
  await B.type('#q-guess', 'the moon'); await clickText(B, 'Make my guess'); await waitText(A, 'Correct');
  await clickText(A, 'Correct'); await waitText(B, 'got it'); await shot(B, '09-21q-done'); ok('21Q full round via UI');

  // tic tac toe
  await clickText(A, '←'); await clickText(B, '←');
  await clickText(A, 'Tic tac toe'); await clickText(B, 'Tic tac toe');
  await waitText(A, 'Your turn'); // A starts
  const cell = async (p, i) => { await p.evaluate((i) => document.querySelectorAll('.cell')[i].click(), i); await sleep(150); };
  await cell(A, 0); await cell(B, 3); await cell(A, 1); await cell(B, 4); await cell(A, 2);
  await waitText(B, 'Marc wins'); await shot(B, '10-ttt-win'); ok('tic tac toe win shown to both');

  // connect 4 + rps + wyr screenshots
  await clickText(A, '←'); await clickText(B, '←');
  await clickText(A, 'Connect 4'); await clickText(B, 'Connect 4');
  const col = async (p, c) => { await p.evaluate((c) => document.querySelectorAll('.c4 .col')[c].click(), c); await sleep(150); };
  await col(A, 3); await col(B, 3); await col(A, 2); await col(B, 4); await shot(A, '11-c4'); 
  await clickText(A, '←'); await clickText(A, 'Would you rather'); await clickText(B, '←'); await clickText(B, 'Would you rather');
  await clickText(A, 'Would you rather', '.opt'); await sleep(100); 
  await clickText(B, 'Would you rather', '.opt'); await sleep(300); await shot(A, '12-wyr-reveal');
  await clickText(A, '←'); await clickText(A, 'Rock paper'); await clickText(B, '←'); await clickText(B, 'Rock paper');
  await A.evaluate(() => document.querySelector('.rps button').click()); await B.evaluate(() => document.querySelectorAll('.rps button')[1].click()); await sleep(300); await shot(A, '13-rps');
  ok('c4, wyr, rps screens rendered');

  // hearts
  await clickText(B, '←'); await clickText(A, '←');
  const before = await A.evaluate(() => window.__ourRoom.room.hearts.received);
  await clickText(B, 'Thinking of you'); await sleep(500);
  assert(await A.evaluate(() => document.querySelectorAll('.fl').length) > 0 || (await text(A)).includes('thinking of you')); ok('heart appears on A’s phone');
  await shot(A, '14-heart');

  // chat
  await clickText(A, 'Chat');
  await waitText(A, 'No messages yet');
  await A.type('#c-text', 'hello from Marc 👋');
  await clickText(A, 'Send');
  await waitText(A, 'hello from Marc');
  assert(await B.evaluate(() => window.__ourRoom.room.chat.unread) === 1); ok('B sees an unread chat badge on home');
  await shot(B, '17-chat-badge');
  await clickText(B, 'Chat');
  await waitText(B, 'hello from Marc');
  assert(await B.evaluate(() => document.querySelector('#chat-list').innerText.includes('hello from Marc 👋'))); ok('B sees the live message');
  await B.type('#c-text', '<img src=x onerror=alert(1)><b>not html</b>');
  await clickText(B, 'Send');
  await waitText(A, '<b>not html</b>');
  assert(await A.evaluate(() => document.querySelectorAll('#chat-list img, #chat-list b, #chat-list script').length === 0)); ok('chat HTML is escaped (plain text only)');
  const timeOk = await A.evaluate(() => /[0-9]/.test(document.querySelector('.bubble .meta').textContent));
  assert(timeOk); ok('bubbles show a sent time');
  await shot(A, '18-chat');
  const errs = [...A.errors, ...B.errors]; assert(errs.length === 0, 'page errors: ' + errs.join(' | ')); ok('no console/page errors');
  await clickText(B, '←'); await clickText(A, '←');
  // reload resumes
  await B.reload(); await waitText(B, 'Kit & Marc'); ok('reload drops B straight back into the room');
  await shot(B, '15-home-after-reload');
  await clickText(B, '⚙️'); await sleep(300); await shot(B, '16-settings'); await clickText(B, '✕'); await B.reload(); await sleep(400);
  await B.evaluate(() => { localStorage.clear(); }); const W = await mkPhone(); await W.goto(base); await sleep(400); await shot(W, '01b-welcome');
  // service worker + manifest
  const mf = await (await fetch(base + '/manifest.webmanifest')).json(); assert(mf.icons.length === 3); ok('manifest valid');
  await browser.close(); await app.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log('\nBrowser checks passed. Screenshots in ' + SHOTS); process.exit(0);
})().catch((e) => { console.error('\nFAILED:', e.message); process.exit(1); });
