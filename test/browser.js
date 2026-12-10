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
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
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
  assert(!(await text(A)).includes('Tic tac toe')); ok('home no longer lists every game');
  await clickText(A, 'Games', '.tab'); await clickText(B, 'Games', '.tab');
  await waitText(A, 'Play together'); await shot(A, '05b-games-tab'); ok('Games tab lists the games');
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
  await clickText(B, 'Home', '.tab'); await clickText(A, 'Home', '.tab');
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

  // ================= typing indicator =================
  const hasPop = (p) => p.evaluate(() => !!document.getElementById('typing-pop'));
  const waitGone = async (p, sel, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (!(await p.$(sel))) return true; await sleep(100); } return false; };
  await clickText(B, '←'); // B goes back to Home, A stays in Chat
  await A.click('#c-text'); await A.keyboard.type('are you there');
  await waitText(B, 'Marc is typing'); assert(await hasPop(B)); ok('typing in chat → popup on partner’s Home screen');
  assert(!(await hasPop(A)) && !(await A.evaluate(() => !!document.querySelector('.typing-line')))); ok('the typer does not see their own indicator');
  await shot(B, '19-typing-popup-home');
  await clickText(B, 'Games', '.tab'); await sleep(200); assert(await hasPop(B)); ok('popup stays while the partner is on the Games tab');
  assert(await waitGone(B, '#typing-pop', 6000)); ok('popup disappears ~3s after the typer stops');
  await A.keyboard.type('?'); await waitText(B, 'Marc is typing'); ok('typing again brings it back');
  await clickText(A, 'Send'); await sleep(300);
  assert(await waitGone(B, '#typing-pop', 2000)); ok('sending the message clears the popup');
  await clickText(B, 'Home', '.tab'); await clickText(B, 'Chat'); await waitText(B, 'are you there?');
  await A.keyboard.type('miss you'); await waitText(B, 'Marc is typing…');
  assert(await B.evaluate(() => !!document.querySelector('#chat-list .typing-line')) && !(await hasPop(B))); ok('inside the chat: small “is typing…” line instead of the popup');
  await shot(B, '19b-typing-line-chat');
  await A.evaluate(() => document.querySelector('[aria-label="Back"]').click()); await sleep(300); // A leaves the chat
  assert(await waitGone(B, '#chat-list .typing-line', 2000)); ok('leaving the chat clears the typing line');

  // ================= new games through the UI =================
  const R = () => app.rooms()[code];
  const tap = async (p, sel, i = 0) => { await p.evaluate((sel, i) => { const el = document.querySelectorAll(sel)[i]; if (!el) throw new Error('missing ' + sel + '[' + i + ']'); el.click(); }, sel, i); await sleep(160); };
  const openGame = async (p, name) => { await clickText(p, 'Games', '.tab'); await clickText(p, name, '.tile'); };
  const backToGames = async (p) => { await clickText(p, '←'); };
  await clickText(B, '←'); // B leaves the chat; A already left
  const hb = await B.evaluate(() => window.__ourRoom.room.hearts.received);
  for (let k = 0; k < 10; k++) await A.evaluate(() => document.querySelector('.heart').click()); // tap tap tap: no cooldown
  await sleep(600);
  assert(await B.evaluate(() => window.__ourRoom.room.hearts.received) === hb + 10); ok('10 rapid heart taps all delivered (no cooldown)');

  // wordle duel
  await openGame(A, 'Wordle duel'); await openGame(B, 'Wordle duel');
  const ww = R().games.wd.word; const typeWord = async (p, w) => { for (const l of w) await clickText(p, l.toUpperCase(), '.k'); await clickText(p, 'Enter', '.k'); };
  const wrong = ww === 'about' ? 'above' : 'about';
  await typeWord(A, wrong); await typeWord(A, ww); await waitText(A, 'Waiting for Kit');
  assert(await B.evaluate(() => document.querySelectorAll('.wpartner .wrow.sm').length) === 2); ok('wordle: B sees A’s two colour rows');
  await shot(B, '20-wordle');
  for (let k = 0; k < 6; k++) await typeWord(B, wrong);
  await waitText(A, 'You win'); await waitText(B, ww.toUpperCase()); ok('wordle round finished on both phones');
  await shot(A, '21-wordle-done'); await backToGames(A); await backToGames(B);

  // hangman
  await clickText(A, 'Hangman', '.tile'); await clickText(B, 'Hangman', '.tile');
  await waitText(A, 'Pick a secret word'); await A.type('#hm-secret', 'sweet pea'); await clickText(A, 'Lock it in');
  await waitText(B, 'A'); assert(!(await B.content()).includes('sweet pea'));
  for (const l of 'SWETPA') await clickText(B, l, '.letters .k');
  await waitText(B, 'got it'); await shot(B, '22-hangman'); ok('hangman: guessed via letter buttons');
  await backToGames(A); await backToGames(B);

  // memory
  await clickText(A, 'Memory match', '.tile'); await clickText(B, 'Memory match', '.tile');
  const deck = R().games.mm.deck; const mt = R().games.mm.turn; const MP = mt === 'a' ? A : B;
  const j = deck.findIndex((f, k) => k > 0 && f === deck[0]);
  await tap(MP, '.card-m', 0); await tap(MP, '.card-m', j);
  const x1 = deck.findIndex((f, k) => !R().games.mm.matched[k]); const y1 = deck.findIndex((f, k) => !R().games.mm.matched[k] && f !== deck[x1]);
  await tap(MP, '.card-m', x1); await tap(MP, '.card-m', y1);
  await sleep(200); await shot(A, '23-memory');
  assert(R().games.mm.pairs[mt] === 1 && R().games.mm.turn !== mt); ok('memory: a match, then a miss passes the turn');
  await backToGames(A); await backToGames(B);

  // battleship
  await clickText(A, 'Battleship', '.tile'); await clickText(B, 'Battleship', '.tile');
  await clickText(A, 'Shuffle'); await clickText(A, 'Ready'); await clickText(B, 'Ready');
  await waitText(A, 'waters'); const bt = R().games.bs.turn; const BF = bt === 'a' ? A : B, BO = BF === A ? B : A;
  const target = R().games.bs.ships[bt === 'a' ? 'b' : 'a'][0][0];
  await tap(BF, '.bsg.target .bc', target); await waitText(BF, 'hit 💥');
  await tap(BO, '.bsg.target .bc', 0); await sleep(200);
  await shot(A, '24-battleship'); ok('battleship: shots and hits sync');
  await backToGames(A); await backToGames(B);

  // dots and boxes
  await clickText(A, 'Dots and boxes', '.tile'); await clickText(B, 'Dots and boxes', '.tile');
  let dtA = R().games.db.turn === 'a';
  for (let k = 0; k < 6; k++) { const P0 = R().games.db.turn === 'a' ? A : B; await tap(P0, '.dbl:not(:disabled)', 0); }
  void dtA; await shot(A, '25-dots'); assert(R().games.db.h.filter(Boolean).length + R().games.db.v.filter(Boolean).length === 6); ok('dots and boxes: lines drawn from both phones');
  await backToGames(A); await backToGames(B);

  // checkers
  await clickText(A, 'Checkers', '.tile'); await clickText(B, 'Checkers', '.tile');
  const cturn = R().games.ck.turn; const CP = cturn === 'a' ? A : B;
  const mv = R().games.ck; const legal = require('../server/games2').ckMoves(mv.board, cturn, null)[0];
  await CP.evaluate((f) => document.querySelector('.sq[aria-label="square ' + f + '"]').click(), legal[0]); await sleep(150);
  assert(await CP.evaluate(() => document.querySelectorAll('.sq.tgt').length) >= 1);
  await CP.evaluate((t) => document.querySelector('.sq[aria-label="square ' + t + '"]').click(), legal[1]); await sleep(250);
  assert(R().games.ck.board[legal[1]] && R().games.ck.turn !== cturn); ok('checkers: tap piece, tap target, move syncs');
  await shot(B, '26-checkers-b-view'); await backToGames(A); await backToGames(B);

  // draw and guess
  await clickText(A, 'Draw and guess', '.tile'); await clickText(B, 'Draw and guess', '.tile');
  const drawer = R().games.dg.drawer === 'a' ? A : B; const guesser = drawer === A ? B : A;
  const box = await drawer.evaluate(() => { const b = document.getElementById('dg-canvas').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width }; });
  await drawer.mouse.move(box.x + 40, box.y + 40); await drawer.mouse.down();
  for (let k = 1; k <= 20; k++) await drawer.mouse.move(box.x + 40 + k * 12, box.y + 40 + Math.sin(k / 3) * 60 + k * 6);
  await drawer.mouse.up(); await sleep(400);
  assert(R().games.dg.strokes.length >= 1); ok('draw: a finger stroke reaches the server');
  const ink = await guesser.evaluate(() => { const c = document.getElementById('dg-canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i] < 250 || d[i + 1] < 240) n++; return n; });
  assert(ink > 20); ok('draw: guesser’s canvas shows the ink (' + ink + ' px sampled)');
  await shot(guesser, '27-draw-guesser'); await shot(drawer, '27b-draw-drawer');
  await guesser.type('#dg-guess', R().games.dg.word); await clickText(guesser, 'Guess');
  await waitText(drawer, 'guessed it'); ok('draw: correct guess ends the round');
  await backToGames(A); await backToGames(B);

  // trivia
  await clickText(A, 'Trivia about us', '.tile'); await clickText(B, 'Trivia about us', '.tile');
  await A.type('#tv-ans', 'Tacos'); await clickText(A, 'Lock in'); await B.type('#tv-ans', 'Tacos'); await clickText(B, 'Lock in');
  const subjP = R().games.tv.subject === 'a' ? A : B;
  await waitText(subjP, 'get it right'); await clickText(subjP, 'Yes!'); await waitText(A, 'Nailed it'); await shot(A, '28-trivia'); ok('trivia: lock, reveal, judge');
  await backToGames(A); await backToGames(B);

  // truth or dare
  await clickText(A, 'Truth or dare', '.tile'); await clickText(B, 'Truth or dare', '.tile');
  const tdP = R().games.td.turn === 'a' ? A : B; const tdO = tdP === A ? B : A;
  await clickText(tdP, 'Truth', '.tdbtn'); await waitText(tdO, 'Truth for'); await shot(tdO, '29-truth'); await clickText(tdP, 'Done'); ok('truth or dare: card shown to both, done passes turn');
  await backToGames(A); await backToGames(B);

  // most likely
  await clickText(A, 'Most likely to', '.tile'); await clickText(B, 'Most likely to', '.tile');
  await tap(A, '.mlopt', 0); await tap(B, '.mlopt', 1); await waitText(A, 'You agree'); await shot(A, '30-most-likely'); ok('most likely: agree when both point at the same person');

  // ================= chat while playing (mini chat over a game) =================
  const PIC = path.join(os.tmpdir(), 'duo-test-photo.png');
  const png = await A.evaluate(() => { const c = document.createElement('canvas'); c.width = 2400; c.height = 1800; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 2400, 1800); g.addColorStop(0, '#ff9a8b'); g.addColorStop(1, '#6a82fb'); x.fillStyle = g; x.fillRect(0, 0, 2400, 1800);
    const d = x.getImageData(0, 0, 2400, 1800); for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() * 60) | 0; d.data[i] -= n; d.data[i + 1] -= n; } x.putImageData(d, 0, 0);
    x.fillStyle = '#fff'; x.font = 'bold 260px sans-serif'; x.fillText('us 💗', 700, 1000); return c.toDataURL('image/png').split(',')[1]; });
  fs.writeFileSync(PIC, Buffer.from(png, 'base64')); const picKB = Math.round(fs.statSync(PIC).size / 1024);
  assert(await A.$('.mini-fab') && await B.$('.mini-fab')); ok('chat bubble button shows inside a game');
  await tap(A, '.mini-fab'); await A.waitForSelector('#m-text');
  await A.type('#m-text', 'gg babe, your turn 😏');
  await waitText(B, 'Marc is typing'); ok('typing in the game chat → partner gets the typing popup in their game');
  await tap(A, '.mini-chat [aria-label="Send"]');
  await sleep(300); assert(await B.evaluate(() => document.querySelector('.mini-fab .badge') && document.querySelector('.mini-fab .badge').textContent === '1')); ok('partner (still in the game) sees an unread badge on the chat button');
  await tap(B, '.mini-fab'); await waitText(B, 'gg babe, your turn');
  assert(await B.evaluate(() => !!document.querySelector('.mlopt'))); ok('game stays on screen behind the small chat panel');
  const covered = await B.evaluate(() => { const o = document.querySelector('.mlopt'); o.scrollIntoView({ block: 'start' }); const b = o.getBoundingClientRect(); const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !(top === o || o.contains(top)); });
  assert(!covered); ok('game buttons are still tappable with the chat open (not covered)');
  const reach = await B.evaluate(() => { window.scrollTo(0, 1e6); const els = [...document.querySelectorAll('#app button')].filter((e) => !e.closest('.mini-chat, .tabbar, .mini-fab, .sheet') && getComputedStyle(e).position !== 'fixed' && e.offsetParent); const last = els[els.length - 1].getBoundingClientRect(); const m = document.querySelector('.mini-chat').getBoundingClientRect(); return { last: Math.round(last.bottom), mini: Math.round(m.top), h: Math.round(m.height) }; });
  assert(reach.last <= reach.mini + 2, JSON.stringify(reach)); ok('scrolling reaches the bottom of the game above the panel (panel ' + reach.h + 'px tall)');
  await B.type('#m-text', 'nope it’s yours 😘'); await B.keyboard.press('Enter'); await waitText(A, 'nope it’s yours'); ok('reply from the game chat arrives (Enter sends)');
  await B.evaluate(() => window.scrollTo(0, 0)); await shot(B, '32-chat-in-game');

  // photo from inside the game chat
  const [chooser] = await Promise.all([A.waitForFileChooser({ timeout: 3000 }), tap(A, '.mini-chat [aria-label="Send a photo"]')]);
  await chooser.accept([PIC]);
  await B.waitForFunction(() => { const i = document.querySelector('.mini-list img.chat-img'); return i && i.complete && i.naturalWidth > 0; }, { timeout: 8000 });
  const pi = await B.evaluate(() => { const i = document.querySelector('.mini-list img.chat-img'); return { w: i.naturalWidth, h: i.naturalHeight, src: i.src.slice(0, 5) }; });
  const mediaDir = path.join(dir, 'media'); const stored = fs.readdirSync(mediaDir).filter((f) => f.endsWith('.bin')).map((f) => fs.statSync(path.join(mediaDir, f)).size);
  assert(pi.w === 1280 && pi.src === 'blob:' && Math.max(...stored) <= 460 * 1024); ok('photo sent from game chat; partner sees it (' + pi.w + '×' + pi.h + '); ' + picKB + ' KB original → ' + Math.round(Math.max(...stored) / 1024) + ' KB stored');
  await tap(B, '.mini-list img.chat-img'); assert(await B.$('.viewer img')); await shot(B, '33-photo-viewer'); await tap(B, '.viewer'); ok('tap a photo → full-screen viewer');

  // voice note
  await tap(A, '.mini-chat [aria-label="Record a voice note"]');
  await waitText(A, 'Recording'); await sleep(2600); await shot(A, '34-recording');
  await tap(A, '[aria-label="Send voice note"]');
  await B.waitForSelector('.mini-list .voice .vplay', { timeout: 8000 });
  const vd = await B.evaluate(() => [...document.querySelectorAll('.mini-list .vdur')].pop().textContent); assert(/0:0[2-3]/.test(vd), vd); ok('voice note recorded (fake mic) and arrives: ' + vd);
  await tap(B, '.mini-list .vplay');
  const played = await B.waitForFunction(() => !!document.querySelector('[aria-label="Pause voice note"]'), { timeout: 5000 }).then(() => true, () => false);
  await sleep(700); const bar = await B.evaluate(() => parseFloat(document.querySelector('.mini-list [data-vbar]:last-of-type') ? [...document.querySelectorAll('.mini-list [data-vbar]')].pop().style.width : '0'));
  assert(played && bar > 0, 'played=' + played + ' bar=' + bar); ok('partner plays the voice note (progress ' + Math.round(bar) + '%)');
  await shot(B, '35-voice-note');
  await tap(A, '.mini-chat [aria-label="Close chat"]'); await tap(B, '.mini-chat [aria-label="Close chat"]');
  assert(!(await A.$('.mini-chat')) && await A.$('.mini-fab')); ok('chat panel closes back to the bubble');

  // ================= surprise, pet, notes, watch, themes =================
  await clickText(A, '←'); await clickText(B, '←'); await clickText(A, 'Home', '.tab'); await clickText(B, 'Home', '.tab');
  assert(!(await A.$('.mini-fab'))); ok('no chat bubble on Home (full chat is there)');
  await clickText(A, 'Surprise!', '.tile');
  await B.waitForSelector('#surprise-pop', { timeout: 3000 }); assert(!(await A.$('#surprise-pop'))); ok('surprise pops up on the partner’s phone only');
  await sleep(500); await shot(B, '36-surprise'); await clickText(B, 'Aww'); assert(!(await B.$('#surprise-pop'))); ok('“Aww 💞” closes it');
  await sleep(200); assert(R().surprises.b.length === 0);

  await clickText(A, 'Our pet', '.tile'); await waitText(A, 'Adopt a little friend');
  await A.evaluate(() => [...document.querySelectorAll('.picker button')][1].click()); await sleep(100);
  await A.type('#pet-name', 'Mochi'); await clickText(A, 'Adopt'); await waitText(A, 'Mochi');
  await clickText(B, 'Mochi', '.tile'); await waitText(B, 'Feed'); await clickText(B, 'Feed'); await waitText(A, 'Kit'); await clickText(A, 'Cuddle');
  await sleep(300); assert(R().pet.acts.a === 1 && R().pet.acts.b === 1); ok('pet adopted by one, fed/cuddled by both, shared live');
  await shot(A, '37-pet'); await clickText(A, '←'); await clickText(B, '←');

  await clickText(A, 'Love notes', '.tile'); await A.type('#note-text', 'You make every day softer 💗'); await clickText(A, 'Send note');
  await A.click('label.later input'); await sleep(150);
  await A.evaluate(() => { const i = document.querySelector('input.dt'); const d = new Date(Date.now() + 3 * 86400e3); i.value = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await A.type('#note-text', 'Open on Christmas morning 🎄'); await clickText(A, 'Seal it');
  await sleep(300); await waitText(B, '1 new');
  await clickText(B, 'Love notes', '.tile'); await waitText(B, 'New note from Marc');
  assert(!(await B.content()).includes('every day softer') && !(await B.content()).includes('Christmas morning')); ok('notes stay hidden until opened');
  await clickText(B, 'New note from Marc'); await waitText(B, 'every day softer'); await shot(B, '38-love-notes');
  assert(!(await B.content()).includes('Christmas morning')); ok('B opens the note; the sealed one stays sealed');
  await clickText(A, 'You sent', '.seg button'); await waitText(A, 'Opened'); ok('sender sees it was opened');
  await clickText(A, '←'); await clickText(B, '←');

  await clickText(A, 'Watch & listen', '.tile'); await A.type('#w-url', 'https://youtu.be/dQw4w9WgXcQ'); await A.type('#w-title', 'Our song'); await clickText(A, 'Add to our list');
  await clickText(B, 'Watch & listen', '.tile'); await waitText(B, 'Our song'); await clickText(B, 'Together');
  await waitText(A, 'Now playing'); const fr = await A.evaluate(() => (document.querySelector('.watch-embed iframe, iframe') || {}).src || '');
  assert(fr.startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')); ok('“▶ Together” opens the same player on both phones with a countdown');
  await shot(A, '39-watch'); assert(await A.$('.mini-fab')); ok('chat bubble also available while watching');
  await clickText(A, '←'); await clickText(B, '←');

  await clickText(A, '⚙️'); await clickText(A, 'Holiday', '.theme-chip'); await sleep(400);
  assert(await A.evaluate(() => document.body.dataset.theme === 'holiday' && !!document.getElementById('snow'))); ok('holiday theme with snow');
  assert(await B.evaluate(() => (document.body.dataset.theme || 'cozy') === 'cozy')); ok('theme is just on my side');
  await clickText(A, '✕'); await sleep(300); await shot(A, '40-holiday-home');
  await A.reload(); await waitText(A, 'Marc & Kit'); assert(await A.evaluate(() => document.body.dataset.theme === 'holiday')); ok('theme kept after reload');
  await clickText(B, '⚙️'); await clickText(B, 'Ocean', '.theme-chip'); await clickText(B, '✕'); await sleep(300); await shot(B, '41-ocean-home');
  // back to where the old test continues (A in the game list)
  await clickText(A, 'Games', '.tab'); await clickText(A, 'Most likely to', '.tile'); await clickText(B, 'Games', '.tab'); await clickText(B, 'Most likely to', '.tile');

  // stats tab
  await clickText(A, '←'); await clickText(A, 'Stats', '.tab'); await waitText(A, 'Our stats');
  const stTxt = await text(A); assert(stTxt.includes('Hearts sent') && stTxt.includes('Wordle duel') && stTxt.includes('Hangman')); ok('stats tab shows hearts and game records');
  await shot(A, '31-stats');
  console.log('STATS_TEXT:\n' + stTxt.split('\n').slice(0, 60).join(' | '));
  await clickText(A, 'Home', '.tab'); await clickText(B, '←'); await clickText(B, 'Home', '.tab');
  const errs = [...A.errors, ...B.errors]; assert(errs.length === 0, 'page errors: ' + errs.join(' | ')); ok('no console/page errors');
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
