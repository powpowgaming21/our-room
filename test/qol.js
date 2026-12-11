'use strict';
// Quality-of-life checks: replies, reactions, unsend, seen/delivered, search, presence, push, streak, static caching.
const assert = require('assert');
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http');
const WebSocket = require('ws');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const { createPush } = require('../server/push');

let passed = 0;
const ok = (name) => { passed++; console.log('  ✓ ' + name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Phone {
  constructor(port) { this.port = port; this.room = null; this.errs = []; this.msgs = []; this.upd = []; this.found = null; }
  connect() {
    return new Promise((res) => {
      this.ws = new WebSocket(`ws://127.0.0.1:${this.port}/ws`);
      this.ws.on('message', (d) => {
        const m = JSON.parse(d.toString());
        if (m.t === 'room') this.room = m.room;
        if (m.t === 'joined') { this.code = m.code; this.token = m.token; }
        if (m.t === 'err') this.errs.push(m.msg);
        if (m.t === 'chat') this.msgs = m.messages;
        if (m.t === 'chat.msg') { this.msgs.push(m.message); this.last = m.message; }
        if (m.t === 'chat.upd') { this.upd.push(m.message); this.msgs = this.msgs.map((x) => (x.id === m.message.id ? m.message : x)); }
        if (m.t === 'chat.found') this.found = m;
      });
      this.ws.on('open', res);
    });
  }
  async send(o) { this.ws.send(JSON.stringify(o)); await sleep(80); }
  close() { this.ws.terminate(); }
}
const req = (port, method, p, headers = {}, body) => new Promise((resolve, reject) => {
  const r = http.request({ host: '127.0.0.1', port, method, path: p, headers }, (res) => { const c = []; res.on('data', (x) => c.push(x)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) })); });
  r.on('error', reject); if (body) r.write(body); r.end();
});

(async () => {
  let clock = Date.parse('2026-12-02T15:00:00Z');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duo-qol-'));
  const pushed = [];
  const push = createPush({ publicKey: 'BTestPublicKey', privateKey: 'test-private', sender: async (sub, body) => { if (sub.endpoint.includes('gone')) { const e = new Error('gone'); e.statusCode = 410; throw e; } pushed.push({ sub, body: JSON.parse(body) }); } });
  const app = createApp({ store: fileStore(dir), now: () => clock, push });
  const port = await app.start(0, '127.0.0.1');
  const A = new Phone(port), B = new Phone(port);
  await A.connect(); await B.connect();
  await A.send({ t: 'create', name: 'Marc', emoji: '🦊', color: '#ff8a7a' });
  await B.send({ t: 'join', code: A.code, name: 'Kit', emoji: '🌸', color: '#b79cff' });
  const H = (p) => ({ 'X-Room': p.code, 'X-Token': p.token, 'Content-Type': 'application/json' });

  console.log('Replies, reactions, unsend');
  await A.send({ t: 'chat.send', text: 'first message', cid: 'abc' });
  const m1 = A.last; assert(m1.cid === 'abc' && B.last.text === 'first message'); ok('sender gets its client id back (outbox can drop the waiting bubble)');
  await B.send({ t: 'chat.send', text: 'a reply', replyTo: m1.id });
  assert(B.last.re && B.last.re.id === m1.id && B.last.re.text === 'first message' && A.last.re.slot === 'a'); ok('reply quotes the original message');
  await B.send({ t: 'chat.react', id: m1.id, e: '❤️' });
  assert(A.upd.pop().rx.b === '❤️'); ok('reaction reaches both phones');
  await A.send({ t: 'chat.react', id: m1.id, e: '😂' });
  let u = B.upd.pop(); assert(u.rx.a === '😂' && u.rx.b === '❤️'); ok('each person has their own reaction');
  await B.send({ t: 'chat.react', id: m1.id, e: '❤️' });
  u = A.upd.pop(); assert(!u.rx || !u.rx.b); ok('tapping the same reaction again removes it');
  await A.send({ t: 'chat.react', id: m1.id, e: '💩' }); assert(/reactions/.test(A.errs.pop())); ok('only the allowed reactions');
  await B.send({ t: 'chat.unsend', id: m1.id }); assert(/only unsend your own/.test(B.errs.pop())); ok('can’t unsend the other person’s message');
  await A.send({ t: 'chat.unsend', id: m1.id });
  u = B.upd.pop(); assert(u.del && u.text === '' && !u.rx); ok('unsend wipes the text for both phones');
  await B.send({ t: 'chat.load' });
  const again = B.msgs.find((x) => x.id === m1.id); const rep = B.msgs.find((x) => x.text === 'a reply');
  assert(again.del && again.text === '' && rep.re.del && !rep.re.text); ok('unsent message and its quotes stay gone after reload');
  assert(!fs.readFileSync(path.join(dir, 'messages.json'), 'utf8').includes('first message')); ok('unsent text is removed from storage');
  await B.send({ t: 'chat.send', text: 'reply to gone', replyTo: m1.id }); assert(/unsent/.test(B.errs.pop())); ok('can’t reply to an unsent message');
  const up = await req(port, 'POST', '/api/media', { 'X-Room': A.code, 'X-Token': A.token, 'Content-Type': 'image/png' }, Buffer.alloc(200, 1));
  const mid = JSON.parse(up.body).id;
  await A.send({ t: 'chat.send', mediaId: mid }); const photo = A.last;
  await A.send({ t: 'chat.unsend', id: photo.id });
  const gone = await req(port, 'GET', '/api/media/' + mid, { 'X-Room': B.code, 'X-Token': B.token });
  assert(gone.status === 404); ok('unsending a photo deletes the file too');

  console.log('Seen and delivered');
  await A.send({ t: 'chat.send', text: 'are you there?' }); const m3 = A.last;
  assert(A.room.chat.partnerDelivered >= m3.id && A.room.chat.partnerRead < m3.id); ok('delivered when their phone is connected, not yet seen');
  await B.send({ t: 'chat.seen', upTo: m3.id });
  assert(A.room.chat.partnerRead >= m3.id); ok('seen once they open the chat');
  await A.send({ t: 'chat.send', text: 'still watching?' });
  assert(A.room.chat.partnerRead >= A.last.id); ok('seen right away while they have the chat open');
  await B.send({ t: 'chat.away' });
  B.close(); await sleep(100);
  await A.send({ t: 'chat.send', text: 'while you are gone' }); const m5 = A.last;
  assert(A.room.chat.partnerDelivered < m5.id); ok('not delivered while their phone is offline');
  const B2 = new Phone(port); await B2.connect(); await B2.send({ t: 'resume', code: A.code, token: B.token }); B2.code = A.code; B2.token = B.token;
  assert(A.room.chat.partnerDelivered >= m5.id && A.room.chat.partnerRead < m5.id); ok('delivered when they come back, seen only when they read');

  console.log('Presence');
  await B2.send({ t: 'vis', on: false });
  assert(A.room.partner.online === false); ok('app in the background counts as away');
  await B2.send({ t: 'vis', on: true });
  assert(A.room.partner.online === true); ok('back on screen shows online again');

  console.log('Search');
  await A.send({ t: 'chat.send', text: 'Pizza night on Friday 🍕' });
  await B2.send({ t: 'chat.search', q: 'pizza' });
  assert(B2.found.results.length === 1 && B2.found.results[0].text.includes('Pizza')); ok('search finds old messages (any case)');
  await B2.send({ t: 'chat.search', q: 'first' }); assert(B2.found.results.length === 0); ok('unsent messages never show in search');
  await B2.send({ t: 'chat.search', q: '100%_' }); assert(B2.found.results.length === 0); ok('special characters are safe');
  const up2 = await req(port, 'POST', '/api/media', { 'X-Room': A.code, 'X-Token': A.token, 'Content-Type': 'image/jpeg' }, Buffer.alloc(300, 2));
  await A.send({ t: 'chat.send', mediaId: JSON.parse(up2.body).id });
  await B2.send({ t: 'chat.search', kind: 'image' }); assert(B2.found.results.length === 1 && B2.found.results[0].kind === 'image'); ok('photos tab lists photos');
  await B2.send({ t: 'chat.search', kind: 'voice' }); assert(B2.found.results.length === 0); ok('voice tab lists voice notes');

  console.log('Push notifications');
  let r = await req(port, 'GET', '/api/push/key'); assert(JSON.parse(r.body).key === 'BTestPublicKey'); ok('public key is served');
  r = await req(port, 'POST', '/api/push/subscribe', { 'Content-Type': 'application/json' }, JSON.stringify({ sub: {} })); assert(r.status === 403); ok('subscribe needs the room token');
  r = await req(port, 'POST', '/api/push/subscribe', H(A), JSON.stringify({ sub: { endpoint: 'javascript:alert(1)', keys: { p256dh: 'x', auth: 'y' } } })); assert(r.status === 400); ok('bad subscriptions rejected');
  r = await req(port, 'POST', '/api/push/subscribe', H(A), JSON.stringify({ sub: { endpoint: 'https://push.example.com/marc-phone-123', keys: { p256dh: 'pkey', auth: 'akey' } } }));
  assert(r.status === 200 && A.room.push.on && !B2.room.push.on); ok('Marc’s phone subscribed');
  assert(!JSON.stringify(B2.room).includes('marc-phone') && !JSON.stringify(A.room).includes('pkey')); ok('subscription details never sent to any phone');
  pushed.length = 0;
  await B2.send({ t: 'chat.send', text: 'miss you' }); await sleep(50);
  assert(pushed.length === 0); ok('no push while Marc has the app on screen');
  await A.send({ t: 'vis', on: false });
  await B2.send({ t: 'chat.send', text: 'miss you more' }); await sleep(50);
  assert(pushed.length === 1 && pushed[0].body.body === 'miss you more' && pushed[0].body.title.includes('Kit') && pushed[0].body.url === '/#chat'); ok('chat message pushes when the app is in the background');
  await B2.send({ t: 'heart' }); await B2.send({ t: 'heart' }); await B2.send({ t: 'heart' }); await sleep(50);
  assert(pushed.filter((p) => p.body.tag === 'heart').length === 1); ok('hearts push, but a burst of taps only buzzes once');
  await B2.send({ t: 'surprise' }); await sleep(50); assert(pushed.some((p) => p.body.tag === 'surprise')); ok('surprise pushes');
  await B2.send({ t: 'note.send', text: 'for later', openAt: clock + 86400e3 }); await sleep(50);
  assert(pushed.some((p) => p.body.tag === 'note' && /sealed/.test(p.body.body) && !p.body.body.includes('for later'))); ok('love note pushes without giving away the text');
  A.close(); await sleep(100);
  const before = pushed.length; await B2.send({ t: 'chat.send', text: 'you closed it' }); await sleep(50);
  assert(pushed.length === before + 1); ok('push when the app is fully closed');
  r = await req(port, 'POST', '/api/push/subscribe', H(B2), JSON.stringify({ sub: { endpoint: 'https://push.example.com/gone-1', keys: { p256dh: 'p', auth: 'a' } } }));
  const A2 = new Phone(port); await A2.connect(); await A2.send({ t: 'resume', code: A.code, token: A.token }); await A2.send({ t: 'vis', on: true });
  B2.close(); await sleep(100);
  await A2.send({ t: 'chat.send', text: 'hello?' }); await sleep(80);
  assert(!app.rooms()[A.code].push.b.length); ok('expired subscriptions are cleaned up');
  r = await req(port, 'POST', '/api/push/unsubscribe', H(A), JSON.stringify({ endpoint: 'https://push.example.com/marc-phone-123' }));
  assert(!app.rooms()[A.code].push.a.length); ok('turning notifications off removes the phone');

  console.log('Streak');
  const room = app.rooms()[A.code];
  room.daily = {};
  const day = (d, both) => { room.daily[d] = { q: 'q', answers: { a: { text: 'x' }, ...(both ? { b: { text: 'y' } } : {}) } }; };
  ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23'].forEach((d) => day(d, true)); day('2026-11-24', false);
  ['2026-11-30', '2026-12-01'].forEach((d) => day(d, true));
  await A2.send({ t: 'sync' });
  assert(A2.room.daily.streak === 2 && A2.room.daily.bestStreak === 4 && A2.room.daily.streakToday === false); ok('streak 2, best 4, today not done yet');
  day('2026-12-02', true); await A2.send({ t: 'sync' });
  assert(A2.room.daily.streak === 3 && A2.room.daily.streakToday === true); ok('answering today extends the streak');

  console.log('Faster loading');
  r = await req(port, 'GET', '/app.js', { 'Accept-Encoding': 'br, gzip' });
  const raw = fs.statSync(path.join(__dirname, '..', 'public', 'app.js')).size;
  assert(r.headers['content-encoding'] === 'br' && r.body.length < raw / 3 && r.headers.etag); ok('app.js is compressed (' + Math.round(raw / 1024) + ' KB → ' + Math.round(r.body.length / 1024) + ' KB)');
  const r304 = await req(port, 'GET', '/app.js', { 'If-None-Match': r.headers.etag }); assert(r304.status === 304 && r304.body.length === 0); ok('unchanged files answer 304 (nothing re-downloaded)');
  r = await req(port, 'GET', '/style.css', { 'Accept-Encoding': 'gzip' }); assert(r.headers['content-encoding'] === 'gzip'); ok('gzip for older browsers');
  r = await req(port, 'GET', '/some/deep/link'); assert(r.status === 200 && r.body.toString().includes('<div id="app">')); ok('unknown paths still open the app');
  r = await req(port, 'GET', '/../server/server.js'); assert(r.status !== 200 || !r.body.toString().includes('createApp')); ok('no path escape');

  A2.close(); await app.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\nAll ${passed} QoL checks passed`);
  process.exit(0);
})().catch((e) => { console.error('\nFAILED:', e.message, '\n', e.stack.split('\n').slice(1, 4).join('\n')); process.exit(1); });
