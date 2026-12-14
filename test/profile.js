'use strict';
// Profile tab: bio, banner, playtime, message counts, and the comment wall.
const assert = require('assert');
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http');
const WebSocket = require('ws');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0; const ok = (n) => { passed++; console.log('  ✓ ' + n); };
class Phone {
  constructor(port) { this.port = port; this.room = null; this.errs = []; this.stats = null; }
  connect() { return new Promise((res) => {
    this.ws = new WebSocket('ws://127.0.0.1:' + this.port + '/ws');
    this.ws.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.t === 'room') this.room = m.room; if (m.t === 'joined') { this.code = m.code; this.token = m.token; } if (m.t === 'err') this.errs.push(m.msg); if (m.t === 'prof.stats') this.stats = m; });
    this.ws.on('open', res); }); }
  async send(o) { this.ws.send(JSON.stringify(o)); await sleep(80); }
}
const req = (port, method, p, headers = {}, body) => new Promise((resolve, reject) => {
  const r = http.request({ host: '127.0.0.1', port, method, path: p, headers }, (res) => { const c = []; res.on('data', (x) => c.push(x)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c) })); });
  r.on('error', reject); if (body) r.write(body); r.end();
});
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duo-prof-'));
  let clock = 1700000000000;
  const app = createApp({ store: fileStore(dir), now: () => clock });
  const port = await app.start(0, '127.0.0.1');
  const A = new Phone(port), B = new Phone(port);
  await A.connect(); await B.connect();
  await A.send({ t: 'create', name: 'Marc', emoji: '🦊', color: '#ff8a7a' });
  await B.send({ t: 'join', code: A.code, name: 'Kit', emoji: '🌸', color: '#b79cff' });
  const H = (p, extra) => ({ 'X-Room': p.code, 'X-Token': p.token, ...extra });

  console.log('Bio');
  await A.send({ t: 'profile.bio', bio: '  hi <script>alert(1)<\/script>  ' + 'x'.repeat(400) });
  assert(A.room.me.bio.length === 300 && B.room.partner.bio.startsWith('hi <script>')); ok('bio is capped at 300 and reaches your person (shown as text only)');
  assert(A.room.me.since === null && typeof B.room.me.since === 'number'); ok('member-since is recorded for new joiners');

  console.log('Banner');
  let r = await req(port, 'POST', '/api/media', H(A, { 'Content-Type': 'image/jpeg', 'X-Purpose': 'banner' }), Buffer.alloc(5000, 1));
  assert(r.status === 200); const bid = JSON.parse(r.body).id;
  r = await req(port, 'POST', '/api/media', H(A, { 'Content-Type': 'image/jpeg', 'X-Purpose': 'banner', 'Content-Length': String(401 * 1024) }), Buffer.alloc(401 * 1024, 1)); assert(r.status === 413); ok('banners are capped at 400 KB');
  await B.send({ t: 'profile.banner', mediaId: bid }); assert(B.room.me.banner === null && B.errs.length === 1); ok("can't use someone else's upload as a banner");
  await A.send({ t: 'profile.banner', mediaId: bid });
  assert(A.room.me.banner === bid && B.room.partner.banner === bid && !JSON.stringify(B.room).includes('bannerPending')); ok('banner is set and your person sees it live');
  r = await req(port, 'GET', '/api/media/' + bid, H(B)); assert(r.status === 200); ok('your person can load it');
  await A.send({ t: 'profile.banner' }); assert(A.room.me.banner === null); ok('banner can be removed');
  r = await req(port, 'GET', '/api/media/' + bid, H(B)); assert(r.status === 404); ok('and the old file is deleted');

  console.log('Playtime and counts');
  await A.send({ t: 'chat.send', text: 'hello' }); await A.send({ t: 'chat.send', text: 'there' }); await B.send({ t: 'chat.send', text: 'hi' });
  await A.send({ t: 'prof.beat', s: 30, v: 'uno' }); // first beat of a connection is credited up to 45s
  clock += 30000; await A.send({ t: 'prof.beat', s: 30, v: 'chat' });
  clock += 2000; await A.send({ t: 'prof.beat', s: 40, v: 'uno' }); // claims 40s but only 2s passed
  await A.send({ t: 'prof.open' });
  assert(A.stats.msgs.a === 2 && A.stats.msgs.b === 1); ok('messages sent are counted per person');
  assert(A.stats.play.a.t === 62 && A.stats.play.a.g.uno === 32 && A.stats.play.a.g.chat === 30 && A.stats.play.b.t === 0); ok('playtime adds up per person and per screen, and can\'t be inflated');
  await A.send({ t: 'chat.unsend', id: 1 }); await A.send({ t: 'prof.open' }); assert(A.stats.msgs.a === 1); ok('unsent messages stop counting');

  console.log('Comment wall');
  await B.send({ t: 'prof.comment', on: 'a', text: '  <b>love you</b>  ' });
  assert(A.room.pcomments.a.length === 1 && A.room.pcomments.a[0].by === 'b' && B.room.pcomments.a[0].text === '<b>love you</b>'); ok('your person can comment on your profile and you see it live');
  await B.send({ t: 'prof.comment', on: 'a', text: '   ' }); assert(B.errs.pop() === 'Write something first'); ok('empty comments are refused');
  await B.send({ t: 'prof.comment', on: 'a', text: 'y'.repeat(900) }); assert(B.room.pcomments.a[1].text.length === 500); ok('comments are capped at 500');
  await B.send({ t: 'prof.comment', on: 'zzz', text: 'hi' }); assert(B.errs.length > 1); ok('only the two profiles exist');
  const id0 = A.room.pcomments.a[0].id;
  await A.send({ t: 'prof.comment', on: 'b', text: 'mine' }); const idA = A.room.pcomments.b[0].id;
  await B.send({ t: 'prof.del', on: 'b', id: idA }); assert(B.room.pcomments.b.length === 0); ok('the owner of a profile can delete any comment on it');
  await A.send({ t: 'prof.comment', on: 'b', text: 'again' }); const idA2 = A.room.pcomments.b[0].id;
  await A.send({ t: 'prof.del', on: 'b', id: idA2 }); assert(A.room.pcomments.b.length === 0); ok('authors can delete their own');
  await B.send({ t: 'prof.comment', on: 'a', text: 'second by B' }); const idB = B.room.pcomments.a.slice(-1)[0].id;
  await A.send({ t: 'prof.comment', on: 'b', text: 'x' }); const idC = A.room.pcomments.b[0].id;
  await A.send({ t: 'prof.comment', on: 'a', text: 'note to self' }); const idD = A.room.pcomments.a.slice(-1)[0].id;
  await B.send({ t: 'prof.del', on: 'a', id: idD }); assert(B.room.pcomments.a.some((c) => c.id === idD) && B.errs.pop().includes('only delete')); ok("you can't delete a comment that is neither yours nor on your profile");
  await A.send({ t: 'prof.del', on: 'a', id: id0 }); assert(A.room.pcomments.a.every((c) => c.id !== id0)); ok('you can clear comments on your own profile');
  await B.send({ t: 'prof.del', on: 'a', id: idB }); assert(!B.room.pcomments.a.some((c) => c.id === idB)); ok("authors can delete theirs on their partner's profile");
  for (let i = 0; i < 9; i++) await B.send({ t: 'prof.comment', on: 'a', text: 'spam ' + i });
  assert(B.errs.some((m) => /Slow down/.test(m))); ok('comment spam is rate limited');

  console.log('Survives a restart');
  await app.flush && await app.flush();
  await sleep(600);
  const app2 = createApp({ store: fileStore(dir), now: () => clock }); const port2 = await app2.start(0, '127.0.0.1');
  const A2 = new Phone(port2); await A2.connect(); await A2.send({ t: 'resume', code: A.code, token: A.token });
  assert(A2.room && A2.room.me.bio.length === 300 && A2.room.pcomments.a.length > 0); ok('bio and comments are still there');
  await A2.send({ t: 'prof.open' }); assert(A2.stats.play.a.t === 62); ok('playtime is still there');
  console.log('\n' + passed + ' passed'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
