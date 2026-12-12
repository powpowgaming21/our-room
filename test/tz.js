'use strict';
// Time zone checks: UTC normalising, formatting in different zones, and saving the time zone setting.
const assert = require('assert');
const os = require('os'); const fs = require('fs'); const path = require('path');
const WebSocket = require('ws');
const OT = require('../public/tz.js');
const { createApp } = require('../server/server');
const { fileStore, mapMsg } = require('../server/store');

let passed = 0;
const ok = (name) => { passed++; console.log('  ✓ ' + name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Phone {
  constructor(port) { this.port = port; this.room = null; this.errs = []; }
  connect() {
    return new Promise((res) => {
      this.ws = new WebSocket('ws://127.0.0.1:' + this.port + '/ws');
      this.ws.on('message', (d) => {
        const m = JSON.parse(d.toString());
        if (m.t === 'room') this.room = m.room;
        if (m.t === 'joined') { this.code = m.code; this.token = m.token; }
        if (m.t === 'err') this.errs.push(m.msg);
      });
      this.ws.on('open', res);
    });
  }
  async send(o) { this.ws.send(JSON.stringify(o)); await sleep(80); }
  close() { this.ws.terminate(); }
}

(async () => {
  const T0 = Date.parse('2026-12-02T15:00:00Z'); // 10:00 AM in New York, 7:00 AM in Los Angeles

  console.log('UTC normalising');
  for (const v of [T0, String(T0), new Date(T0), '2026-12-02T15:00:00Z', '2026-12-02T15:00:00.000Z', '2026-12-02 15:00:00', '2026-12-02T15:00:00', '2026-12-02 15:00:00+00', '2026-12-02 10:00:00-05', '2026-12-02T16:00:00+01:00', BigInt(T0)]) {
    assert.strictEqual(OT.toMs(v), T0, 'toMs(' + String(v) + ')');
  }
  ok('numbers, bigint strings, Dates, ISO with Z, offsets and Postgres-style timestamps all become the same UTC moment');
  assert.strictEqual(OT.toMs('2026-12-02 15:00:00'), OT.toMs('2026-12-02 15:00:00Z')); ok('a timestamp with no zone is read as UTC, never as the phone’s local time');
  assert.strictEqual(OT.toIso('2026-12-02 15:00:00'), '2026-12-02T15:00:00.000Z'); assert(OT.toIso(T0).endsWith('Z')); ok('ISO output always ends in Z');
  assert(OT.toMs('nonsense') === null && OT.toMs(null) === null && OT.toMs('') === null && OT.toMs({}) === null); ok('junk gives null instead of a wrong time');
  const row = { id: '7', slot: 'a', body: 'hi', at: String(T0), extra: null };
  assert.strictEqual(mapMsg(row).at, T0); assert.strictEqual(mapMsg({ ...row, at: '2026-12-02 15:00:00+00' }).at, T0); assert.strictEqual(mapMsg({ ...row, at: new Date(T0) }).at, T0);
  ok('messages loaded from the database always carry numeric UTC milliseconds (pg returns bigint as text)');

  console.log('Formatting in different zones');
  assert.strictEqual(OT.fmtTime(T0, 'America/New_York'), '10:00 AM');
  assert.strictEqual(OT.fmtTime(T0, 'America/Los_Angeles'), '7:00 AM');
  assert.strictEqual(OT.fmtTime(T0, 'UTC'), '3:00 PM');
  assert.strictEqual(OT.fmtTime(T0, 'Asia/Tokyo'), '12:00 AM');
  assert.strictEqual(OT.fmtTime(T0, 'Asia/Kolkata'), '8:30 PM'); ok('same moment shows 10:00 AM / 7:00 AM / 3:00 PM / 12:00 AM / 8:30 PM in NY / LA / UTC / Tokyo / India');
  const summer = Date.parse('2026-07-01T16:00:00Z');
  assert.strictEqual(OT.fmtTime(summer, 'America/New_York'), '12:00 PM'); assert.strictEqual(OT.fmtTime(summer, 'America/Los_Angeles'), '9:00 AM'); ok('daylight saving is handled (EDT/PDT in July)');
  assert.strictEqual(OT.fmtTime(T0, 'Not/AZone'), OT.fmtTime(T0, 'auto')); assert.strictEqual(OT.resolveZone('auto'), OT.deviceZone()); ok('auto and unknown zones fall back to the device zone');
  const late = Date.parse('2026-12-03T03:00:00Z'); const now = Date.parse('2026-12-03T15:00:00Z');
  assert.strictEqual(OT.fmtChatTime(late, now, 'America/New_York'), 'Yesterday · 10:00 PM');
  assert.strictEqual(OT.fmtChatTime(late, now, 'America/Los_Angeles'), 'Yesterday · 7:00 PM');
  assert.strictEqual(OT.fmtChatTime(late, now, 'UTC'), '3:00 AM');
  assert.strictEqual(OT.fmtChatTime(late, now, 'Pacific/Auckland'), 'Yesterday · 4:00 PM'); ok('"today" and "yesterday" follow each person’s own zone');
  assert.strictEqual(OT.fmtChatTime(Date.parse('2026-11-20T15:00:00Z'), now, 'America/New_York'), 'Nov 20 · 10:00 AM');
  assert.strictEqual(OT.fmtChatTime(Date.parse('2025-11-20T15:00:00Z'), now, 'America/New_York'), 'Nov 20, 2025 · 10:00 AM'); ok('older messages show the date (and the year when it is not this year)');
  assert.strictEqual(OT.dayKey(Date.parse('2026-12-03T03:00:00Z'), 'America/New_York'), '2026-12-02'); assert.strictEqual(OT.dayKey(Date.parse('2026-12-03T03:00:00Z'), 'UTC'), '2026-12-03'); ok('day keys (for date dividers) differ by zone');
  assert(/GMT-5/.test(OT.gmtLabel('America/New_York', T0)) && /GMT-8/.test(OT.gmtLabel('America/Los_Angeles', T0))); ok('zone offset labels');
  assert.strictEqual(new Date(OT.wallToMs('2026-12-24T18:30', 'America/New_York')).toISOString(), '2026-12-24T23:30:00.000Z');
  assert.strictEqual(new Date(OT.wallToMs('2026-12-24T18:30', 'America/Los_Angeles')).toISOString(), '2026-12-25T02:30:00.000Z');
  assert.strictEqual(new Date(OT.wallToMs('2026-12-24T18:30', 'UTC')).toISOString(), '2026-12-24T18:30:00.000Z');
  assert.strictEqual(new Date(OT.wallToMs('2026-07-04T09:00', 'America/New_York')).toISOString(), '2026-07-04T13:00:00.000Z');
  assert(Number.isFinite(OT.wallToMs('2026-03-08T02:30', 'America/New_York'))); ok('a "open at" time typed in the picker is read in the person’s chosen zone (also across DST)');
  for (const [, list] of OT.ZONES) for (const [id] of list) assert(OT.isValidZone(id), id); ok('every zone in the picker is a real IANA zone');
  assert(OT.cleanPref('auto') === 'auto' && OT.cleanPref('') === 'auto' && OT.cleanPref('Europe/London') === 'Europe/London' && OT.cleanPref('Mars/Base') === null && OT.cleanPref('x'.repeat(100)) === null); ok('only valid zones can be saved');

  console.log('Saving the time zone setting');
  let clock = T0;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duo-tz-'));
  let app = createApp({ store: fileStore(dir), now: () => clock });
  let port = await app.start(0, '127.0.0.1');
  const A = new Phone(port), B = new Phone(port);
  await A.connect(); await B.connect();
  await A.send({ t: 'create', name: 'Marc', emoji: '🦊', color: '#ff8a7a' });
  await B.send({ t: 'join', code: A.code, name: 'Kit', emoji: '🌸', color: '#b79cff' });
  assert(A.room.me.tz === 'auto' && B.room.me.tz === 'auto'); ok('new people start on Auto (device zone)');
  await A.send({ t: 'profile.tz', tz: 'America/New_York' });
  assert.strictEqual(A.room.me.tz, 'America/New_York'); assert.strictEqual(B.room.partner.tz, 'America/New_York'); assert.strictEqual(B.room.me.tz, 'auto'); ok('each person has their own zone; changing yours does not change theirs');
  await B.send({ t: 'profile.tz', tz: 'Europe/London' }); assert.strictEqual(B.room.me.tz, 'Europe/London');
  await B.send({ t: 'profile.tz', tz: 'Mars/Base' }); assert(/not recognised/.test(B.errs.pop()) && B.room.me.tz === 'Europe/London'); ok('an invalid zone is refused and the old one stays');
  await B.send({ t: 'profile.tz', tz: 'auto' }); assert.strictEqual(B.room.me.tz, 'auto'); ok('switching back to Auto works');
  await A.send({ t: 'profile', name: 'Marc P', emoji: '🐻', color: '#ff8a7a' }); assert.strictEqual(A.room.me.tz, 'America/New_York'); assert.strictEqual(A.room.me.name, 'Marc P'); ok('saving name / emoji / colour keeps the time zone');
  await A.send({ t: 'chat.send', text: 'hello' }); await A.send({ t: 'chat.load' });
  await app.flush(); const code = A.code; A.close(); B.close(); await app.close();
  app = createApp({ store: fileStore(dir), now: () => clock }); port = await app.start(0, '127.0.0.1');
  const rm = app.rooms()[code]; assert.strictEqual(rm.members.a.tz, 'America/New_York'); ok('the time zone survives a server restart');
  const A2 = new Phone(port); await A2.connect(); await A2.send({ t: 'resume', code, token: rm.members.a.token });
  assert.strictEqual(A2.room.me.tz, 'America/New_York'); assert(Number.isFinite(A2.room.me.lastSeen) && Number.isFinite(A2.room.partner.lastSeen)); ok('a fresh phone signing in gets the saved zone and numeric last-seen times');
  A2.close(); await app.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log('\nAll ' + passed + ' time zone checks passed');
  process.exit(0);
})().catch((e) => { console.error('\nFAILED:', e.message, '\n', e.stack.split('\n').slice(1, 4).join('\n')); process.exit(1); });
