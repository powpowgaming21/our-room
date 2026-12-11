'use strict';
// Profile pictures: upload, set, partner sees it, only members can fetch it, change, remove, survives a restart.
const assert = require('assert');
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http');
const WebSocket = require('ws');
const { createApp } = require('../server/server');
const { fileStore } = require('../server/store');

let passed = 0;
const ok = (name) => { passed++; console.log('  ✓ ' + name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Phone {
  constructor(port) { this.port = port; this.room = null; this.errs = []; this.msgs = []; }
  connect() {
    return new Promise((res) => {
      this.ws = new WebSocket(`ws://127.0.0.1:${this.port}/ws`);
      this.ws.on('message', (d) => {
        const m = JSON.parse(d.toString());
        if (m.t === 'room') this.room = m.room;
        if (m.t === 'joined') { this.code = m.code; this.token = m.token; }
        if (m.t === 'err') this.errs.push(m.msg);
        if (m.t === 'chat') this.msgs = m.messages;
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duo-pfp-'));
  let app = createApp({ store: fileStore(dir) });
  let port = await app.start(0, '127.0.0.1');
  const A = new Phone(port), B = new Phone(port);
  await A.connect(); await B.connect();
  await A.send({ t: 'create', name: 'Marc', emoji: '🦊', color: '#ff8a7a' });
  const H = (p, extra) => ({ 'X-Room': p.code, 'X-Token': p.token, ...extra });
  const up = (p, mime, body, purpose = 'avatar') => req(port, 'POST', '/api/media', H(p, { 'Content-Type': mime, ...(purpose ? { 'X-Purpose': purpose } : {}) }), body);
  const pic1 = Buffer.alloc(5000, 1), pic2 = Buffer.alloc(6000, 2);

  console.log('Upload rules');
  let r = await up(A, 'image/jpeg', pic1);
  assert(r.status === 200); const id1 = JSON.parse(r.body).id; ok('you can upload a picture before your person joins');
  await B.send({ t: 'join', code: A.code, name: 'Kit', emoji: '🌸', color: '#b79cff' });
  r = await up(A, 'audio/webm', Buffer.alloc(100, 3)); assert(r.status === 415); ok('only photos can be a profile picture');
  const big = await fetch('http://127.0.0.1:' + port + '/api/media', { method: 'POST', headers: H(A, { 'Content-Type': 'image/jpeg', 'X-Purpose': 'avatar' }), body: Buffer.alloc(301 * 1024, 4) }); assert(big.status === 413); ok('profile pictures are capped at 300 KB');
  r = await req(port, 'POST', '/api/media', { 'X-Room': A.code, 'X-Token': 'nope'.repeat(9), 'Content-Type': 'image/jpeg', 'X-Purpose': 'avatar' }, pic1); assert(r.status === 403); ok('no token → no upload');

  console.log('Setting it');
  assert(A.room.me.pic === null && B.room.partner.pic === null); ok('nobody has a picture to start with');
  await B.send({ t: 'profile.pic', mediaId: id1 }); assert(B.errs.length === 1 && B.room.me.pic === null); ok("can't claim someone else's upload");
  await A.send({ t: 'profile.pic', mediaId: 999999 }); assert(A.errs.length === 1 && A.room.me.pic === null); ok("can't use a file that doesn't exist");
  await A.send({ t: 'profile.pic', mediaId: id1 });
  assert(A.room.me.pic === id1 && B.room.partner.pic === id1 && B.room.me.pic === null); ok('picture is set and your person sees it live');
  assert(JSON.stringify(A.room).includes('"pic":' + id1) && !JSON.stringify(A.room).includes('picPending')); ok('only the picture id is shared, no internals');
  await A.send({ t: 'profile.pic', mediaId: id1 }); assert(A.errs.length === 2); ok('an upload can only be applied once');
  r = await req(port, 'GET', '/api/media/' + id1, H(B)); assert(r.status === 200 && r.headers['content-type'] === 'image/jpeg' && r.body.equals(pic1)); ok('your person can load it');
  r = await req(port, 'GET', '/api/media/' + id1, {}); assert(r.status === 403); ok('anyone else gets nothing');

  // somebody in another room
  const C = new Phone(port); await C.connect(); await C.send({ t: 'create', name: 'Eve', emoji: '🐱', color: '#6fd3d0' });
  r = await req(port, 'GET', '/api/media/' + id1, H(C)); assert(r.status === 404); ok("a different room can't load it");

  console.log('Changing and removing');
  r = await up(A, 'image/png', pic2); const id2 = JSON.parse(r.body).id;
  await A.send({ t: 'profile.pic', mediaId: id2 });
  assert(A.room.me.pic === id2 && B.room.partner.pic === id2); ok('changing it reaches your person');
  r = await req(port, 'GET', '/api/media/' + id1, H(A)); assert(r.status === 404); ok('the old picture is deleted from storage');
  await A.send({ t: 'profile', name: 'Marc2', emoji: '🐻', color: '#8fd694' });
  assert(A.room.me.pic === id2 && B.room.partner.pic === id2 && B.room.partner.name === 'Marc2'); ok('changing name/emoji/colour keeps the picture');
  // chat can't reuse or delete it
  await A.send({ t: 'chat.send', mediaId: id2 }); assert(A.errs.length === 3); ok("a profile picture can't be sent as a chat photo (unsend would delete it)");
  // an abandoned upload is replaced by the next one
  r = await up(A, 'image/jpeg', pic1); const orphan = JSON.parse(r.body).id;
  r = await up(A, 'image/jpeg', pic2); const id3 = JSON.parse(r.body).id;
  r = await req(port, 'GET', '/api/media/' + orphan, H(A)); assert(r.status === 404); ok('an upload that was never saved is cleaned up');
  await A.send({ t: 'profile.pic', mediaId: orphan }); assert(A.room.me.pic === id2); ok("can't apply a thrown-away upload");
  await A.send({ t: 'profile.pic' });
  assert(A.room.me.pic === null && B.room.partner.pic === null); ok('removing goes back to the emoji for both');
  r = await req(port, 'GET', '/api/media/' + id2, H(A)); assert(r.status === 404); ok('removed picture is deleted from storage');
  await A.send({ t: 'profile.pic', mediaId: id3 }); assert(A.room.me.pic === id3); ok('a fresh upload after removing works');

  console.log('Restart');
  await app.flush(); A.close(); B.close(); C.close(); await app.close();
  app = createApp({ store: fileStore(dir) }); port = await app.start(0, '127.0.0.1');
  const A2 = new Phone(port), B2 = new Phone(port); await A2.connect(); await B2.connect();
  await A2.send({ t: 'resume', code: A.code, token: A.token }); await B2.send({ t: 'resume', code: A.code, token: B.token });
  assert(A2.room.me.pic === id3 && B2.room.partner.pic === id3); ok('pictures survive a restart');
  r = await req(port, 'GET', '/api/media/' + id3, H(B)); assert(r.status === 200); ok('and still load');

  A2.close(); B2.close(); await app.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\nAll ${passed} profile picture checks passed`);
  process.exit(0);
})().catch((e) => { console.error('\nFAILED:', e.message, '\n', e.stack.split('\n').slice(1, 4).join('\n')); process.exit(1); });
