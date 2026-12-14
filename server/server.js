'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const OT = require('../public/tz.js');
const toMs = OT.toMs;
const G = require('./games');
const G2 = require('./games2');
const G3 = require('./games3');
const X = require('./extras');
const K = require('./cards');
const CH = require('./chars');
const { createStore, MEDIA_MAX_BYTES } = require('./store');
const { createPush } = require('./push');
const zlib = require('zlib');
const REACTIONS = ['❤️', '😂', '😮', '😢', '👍', '🔥'];
const AVATAR_MAX_BYTES = 300 * 1024;
const GIF_MAX_BYTES = 3 * 1024 * 1024;
const BANNER_MAX_BYTES = 400 * 1024;
const BIO_MAX = 300, COMMENT_MAX = 500, PC_KEEP = 100, PC_SHOW = 50;
// screens whose time is tracked on the profile (games, chat, the rest)
const PLAY_KEYS = ['home','games','stats','pet','notes','watch','daily','wyr','q21','ttt','c4','rps','chat','wd','hm','mm','bs','db','ck','dg','tv','td','ml','er','uno','tt','bingo','cards','profile'];
const PIN_MAX = 20;
// built-in sticker pack: public/stickers/<key>.svg (drawn by tools/make-stickers.js)
const STICKERS = ['love-you', 'miss-you', 'hug', 'kiss', 'heart-eyes', 'big-heart', 'good-morning', 'good-night', 'thinking-of-you', 'coffee', 'sorry', 'yay', 'hmph', 'call-me', 'counting-days', 'lol'];
const kindWord = (k) => (k === 'image' ? 'photo' : k === 'voice' ? 'voice note' : k === 'gif' ? 'GIF' : k === 'sticker' ? 'sticker' : 'message');
function pinSnap(m) { // what the pinned bar needs, even when the message itself isn't loaded on the phone
  const o = { id: m.id, slot: m.slot, kind: m.kind || null, text: String(m.text || '').slice(0, 120) };
  if (m.mediaId) o.mediaId = m.mediaId; if (m.dur != null) o.dur = m.dur;
  return o;
}
const MEDIA_TYPES = { image: ['image/jpeg', 'image/png', 'image/webp'], gif: ['image/gif'], voice: ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/aac', 'audio/mpeg'] };

const PUBLIC = path.join(__dirname, '..', 'public');
const EMOJIS = ['🌸','🦊','🐻','🐱','🐶','🐰','🐼','🦋','🌙','⭐','🍓','🍑','🍒','🌻','🐙','🦄','🐸','🍄','🌈','🔥','🐧','🦉','🫧','🍉'];
const COLORS = ['#ff8a7a','#ffb36b','#f4d35e','#8fd694','#6fd3d0','#7fb5ff','#b79cff','#ff8fc7'];
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

function newCode(rooms) {
  for (;;) {
    let c = ''; for (let i = 0; i < 6; i++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
    if (!rooms[c]) return c;
  }
}

function createApp(opts = {}) {
  const store = opts.store || createStore();
  const push = opts.push || createPush();
  const now = opts.now || (() => Date.now());
  let rooms = {};
  const sockets = new Map(); // ws -> {code, slot}
  const dirty = new Set();
  let saveTimer = null;
  const hits = new Map(); // rate limiting: key -> [timestamps]
  // one-time "move to another device" codes: transferCode -> { code, token, expiresAt } (in memory only)
  const TRANSFER_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const TRANSFER_TTL = 10 * 60 * 1000;
  const transfers = new Map();
  function pruneTransfers() { const t = Date.now(); for (const [k, v] of transfers) if (v.expiresAt <= t) transfers.delete(k); }

  function limited(key, max, windowMs) {
    const t = Date.now(); const arr = (hits.get(key) || []).filter((x) => t - x < windowMs);
    arr.push(t); hits.set(key, arr);
    return arr.length > max;
  }

  // ---------- typing in chat (live only, never saved) ----------
  const TYPING_TTL = opts.typingTtl || 5000;
  const typingOn = new Set(); // "code:slot" that are typing right now
  const typingTimers = new Map();
  const toSlot = (code, slot, obj) => { for (const [sock, c] of socketsFor(code)) if (c.slot === slot) send(sock, obj); };
  function setTyping(code, slot, on) {
    const key = code + ':' + slot;
    clearTimeout(typingTimers.get(key)); typingTimers.delete(key);
    const was = typingOn.has(key);
    if (on) {
      typingOn.add(key);
      const tm = setTimeout(() => setTyping(code, slot, false), TYPING_TTL); tm.unref(); typingTimers.set(key, tm);
    } else typingOn.delete(key);
    // tell the partner only when it changes; "still typing" pings just keep the timer alive
    if (was !== on) toSlot(code, G.other(slot), { t: 'typing', on });
  }

  // ---------- saving ----------
  function markDirty(code) {
    dirty.add(code);
    if (!saveTimer) saveTimer = setTimeout(() => { saveTimer = null; flush().catch((e) => console.error('save failed', e.message)); }, 400);
  }
  async function flush() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    const codes = [...dirty]; dirty.clear();
    if (!codes.length) return;
    try {
      if (store.kind === 'file') await store.saveAll(rooms);
      else for (const c of codes) if (rooms[c]) await store.saveRoom(c, rooms[c]);
    } catch (e) { codes.forEach((c) => dirty.add(c)); throw e; }
  }

  // ---------- views ----------
  const socketsFor = (code) => [...sockets].filter(([, c]) => c.code === code);
  // "online" = the app is open and on screen on at least one of their phones
  const isOnline = (code, slot) => socketsFor(code).some(([ws, c]) => c.slot === slot && ws.readyState === 1 && c.visible !== false);
  const isConnected = (code, slot) => socketsFor(code).some(([ws, c]) => c.slot === slot && ws.readyState === 1);
  function marks(room) {
    if (!room.chatMarks) room.chatMarks = { read: { a: 0, b: 0 }, dlv: { a: 0, b: 0 }, init: false };
    return room.chatMarks;
  }
  // push to the partner only when none of their phones has the app on screen
  const pushGate = new Map();
  function notifyPartner(room, slot, payload, gateKey, gateMs) {
    const p = G.other(slot);
    if (!push.enabled || !room.members[p] || isOnline(room.code, p) || !push.has(room, p)) return;
    if (gateKey) { const k = room.code + p + gateKey; const last = pushGate.get(k) || 0; if (Date.now() - last < gateMs) return; pushGate.set(k, Date.now()); }
    const me = room.members[slot];
    push.notify(room, p, { title: me.emoji + ' ' + me.name, ...payload }, () => markDirty(room.code)).catch(() => {});
  }
  const pub = (m, online) => ({ name: m.name, emoji: m.emoji, color: m.color, pic: m.pic || null, banner: m.banner || null, bio: m.bio || '', since: m.joined || null, online, lastSeen: toMs(m.lastSeen), tz: OT.cleanPref(m.tz) || 'auto' });

  function statsOf(room) {
    const st = G2.stats(room); const gm = room.games; const row = (name, e, sc) => ({ name, e, played: sc.a + sc.b + (sc.d || 0), a: sc.a, b: sc.b, d: sc.d || 0 });
    st.games.push(row('Uno', '🎴', gm.uno.score), row('Emoji riddles', '🧩', gm.er.score), row('Bingo', '🎱', gm.bingo.score));
    st.together.tt = { fooled: gm.tt.fooled, caught: gm.tt.caught };
    return st;
  }
  const winsOf = (room, s) => statsOf(room).games.reduce((n, g) => n + (g[s] || 0), 0);
  // crates for characters: couple level-ups, every 5 wins, every 7-day streak (server-side only)
  function charTick(room, t) {
    if (!room.members.b) return false;
    const st = statsOf(room); const wins = (s) => st.games.reduce((n, g) => n + (g[s] || 0), 0);
    const d = G.dailyView(room, 'a', t); const streak = d.streak || 0;
    const end = d.streakToday ? G.etDate(t) : G.shiftDate(G.etDate(t), -1);
    return CH.tick(room, { level: K.levelOf((room.lvl && room.lvl.xp) || 0).level, wins, streak, day: G.shiftDate(end, -(Math.max(1, streak) - 1)) });
  }
  function viewFor(room, slot) {
    const p = G.other(slot);
    const t = now();
    const v = {
      code: room.code, slot,
      me: pub(room.members[slot], true),
      partner: room.members[p] ? pub(room.members[p], isOnline(room.code, p)) : null,
      hearts: { sent: room.hearts.sent[slot], received: room.hearts.sent[p], unseen: room.hearts.unseen[slot] },
      serverTime: t,
    };
    if (room.members[p]) {
      v.daily = G.dailyView(room, slot, t);
      v.wyr = G.wyrView(room, slot);
      v.q21 = G.q21View(room, slot);
      v.ttt = room.games.ttt;
      v.c4 = room.games.c4;
      v.rps = G.rpsView(room, slot);
      Object.assign(v, G2.views(room, slot));
      Object.assign(v, G3.views(room, slot));
      v.stats = statsOf(room);
      CH.ensure(room, (s2) => winsOf(room, s2)); v.chars = CH.view(room, slot);
      Object.assign(v, X.views(room, slot, t));
      Object.assign(v, K.view(room, slot, t));
      const mk = marks(room);
      v.chat = { unread: (room.chatUnseen && room.chatUnseen[slot]) || 0, partnerRead: mk.read[p] || 0, partnerDelivered: Math.max(mk.dlv[p] || 0, mk.read[p] || 0) };
      v.push = { on: push.has(room, slot), available: push.enabled };
      v.pins = room.pins || [];
      { const pc = room.pcomments || {}; v.pcomments = { a: (pc.a || []).slice(-PC_SHOW), b: (pc.b || []).slice(-PC_SHOW) }; }
    }
    return v;
  }
  const send = (ws, obj) => { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); };
  function broadcast(room) {
    for (const [ws, c] of socketsFor(room.code)) send(ws, { t: 'room', room: viewFor(room, c.slot) });
  }

  // ---------- profile helpers ----------
  function cleanProfile(m, takenEmoji, takenColor, current) {
    const name = G.clamp(m.name, 20) || (current ? current.name : 'Me');
    let emoji = EMOJIS.includes(m.emoji) ? m.emoji : (current ? current.emoji : EMOJIS[0]);
    let color = COLORS.includes(m.color) ? m.color : (current ? current.color : COLORS[0]);
    if (emoji === takenEmoji) emoji = EMOJIS.find((e) => e !== takenEmoji);
    if (color === takenColor) color = COLORS.find((c) => c !== takenColor);
    return { name, emoji, color };
  }

  // ---------- message handling ----------
  async function handle(ws, ip, msg) {
    const ctx = sockets.get(ws) || null;
    const err = (m) => send(ws, { t: 'err', msg: m });
    if (!msg || typeof msg.t !== 'string') return;
    if (msg.t === 'ping') return send(ws, { t: 'pong' });

    if (msg.t === 'create') {
      if (limited('create:' + ip, 12, 3600e3)) return err('Too many new rooms. Try again later.');
      if (Object.keys(rooms).length >= 2000) return err('Server is full right now');
      const code = newCode(rooms);
      const prof = cleanProfile(msg, null, null, null);
      const token = crypto.randomBytes(18).toString('hex');
      const t = now();
      const room = rooms[code] = {
        code, created: t, startDate: G.etDate(t),
        members: { a: { token, ...prof, lastSeen: t }, b: null },
        hearts: { sent: { a: 0, b: 0 }, unseen: { a: 0, b: 0 } },
        daily: {}, games: G.initGames('a'), chatUnseen: { a: 0, b: 0 },
      };
      G2.ensureGames(room);
      attach(ws, room, 'a');
      send(ws, { t: 'joined', code, token });
      markDirty(code); broadcast(room); return;
    }

    if (msg.t === 'join') {
      if (limited('join:' + ip, 30, 600e3)) return err('Too many tries. Wait a few minutes.');
      const code = G.clamp(msg.code, 8).toUpperCase().replace(/[^A-Z0-9]/g, '');
      const room = rooms[code];
      if (!room) return err("Hmm, that code doesn't match a room. Check the letters?");
      if (room.members.b) return err('That room already has two people in it.');
      const prof = cleanProfile(msg, room.members.a.emoji, room.members.a.color, null);
      const token = crypto.randomBytes(18).toString('hex');
      room.members.b = { token, ...prof, lastSeen: now(), joined: now() };
      attach(ws, room, 'b');
      send(ws, { t: 'joined', code, token });
      markDirty(code); broadcast(room); return;
    }

    if (msg.t === 'transfer_code') { // signed-in member makes a one-time code to sign in on another device / the installed app
      if (!ctx) return err('Not in a room');
      const rm = rooms[ctx.code]; if (!rm) return err('Room not found');
      if (limited('transfer:' + rm.code + ctx.slot, 10, 600e3)) return err('Lots of codes! Wait a few minutes.');
      pruneTransfers();
      const forPartner = msg.forPartner === true; // make a code for your person's slot (e.g. they signed out everywhere)
      const otherSlot = ctx.slot === 'a' ? 'b' : 'a';
      const target = forPartner ? rm.members[otherSlot] : rm.members[ctx.slot];
      if (!target) return err("Your partner hasn't joined this room yet.");
      const tok = target.token;
      for (const [k, v] of transfers) if (v.code === rm.code && v.token === tok) transfers.delete(k); // one live code per person
      let tc = '';
      do { tc = ''; for (let i = 0; i < 6; i++) tc += TRANSFER_CHARS[crypto.randomInt(TRANSFER_CHARS.length)]; } while (transfers.has(tc));
      transfers.set(tc, { code: rm.code, token: tok, expiresAt: Date.now() + TRANSFER_TTL });
      return send(ws, forPartner ? { t: 'transfer_code', transferCode: tc, expiresInSec: 600, forPartner: true, targetName: target.name } : { t: 'transfer_code', transferCode: tc, expiresInSec: 600 });
    }

    if (msg.t === 'claim_transfer') { // another device / the installed app signs into the existing slot with that code
      const bad = () => err('That transfer code is invalid or expired. Generate a fresh one in Settings.');
      if (limited('claim:' + ip, 20, 600e3)) return err('Too many tries. Wait a few minutes.');
      const tc = String(msg.transferCode || '').toUpperCase().replace(/[\s-]/g, '');
      if (!/^[A-Z0-9]{6}$/.test(tc)) return bad();
      pruneTransfers();
      const ent = transfers.get(tc);
      if (!ent) return bad();
      transfers.delete(tc); // one-time use
      const rm = rooms[ent.code];
      let slot = null;
      if (rm) for (const s2 of ['a', 'b']) {
        const m = rm.members[s2];
        if (m && m.token.length === ent.token.length && crypto.timingSafeEqual(Buffer.from(m.token), Buffer.from(ent.token))) slot = s2;
      }
      if (!slot) return bad();
      attach(ws, rm, slot); // same as resume: several phones can share one slot, the old tab stays signed in too
      if (msg.hidden) sockets.get(ws).visible = false;
      rm.members[slot].lastSeen = now();
      { const mk = marks(rm); if (rm.lastMsgId) mk.dlv[slot] = Math.max(mk.dlv[slot] || 0, rm.lastMsgId); }
      send(ws, { t: 'joined', code: rm.code, token: ent.token });
      markDirty(rm.code); broadcast(rm); return;
    }

    if (msg.t === 'resume') {
      if (limited('resume:' + ip, 60, 600e3)) return err('Too many tries');
      const code = G.clamp(msg.code, 8).toUpperCase();
      const room = rooms[code];
      const token = String(msg.token || '');
      let slot = null;
      if (room) for (const s of ['a', 'b']) {
        const m = room.members[s];
        if (m && m.token.length === token.length && crypto.timingSafeEqual(Buffer.from(m.token), Buffer.from(token))) slot = s;
      }
      if (!slot) return send(ws, { t: 'gone' });
      attach(ws, room, slot);
      if (msg.hidden) sockets.get(ws).visible = false;
      room.members[slot].lastSeen = now();
      { const mk = marks(room); if (room.lastMsgId) mk.dlv[slot] = Math.max(mk.dlv[slot] || 0, room.lastMsgId); }
      markDirty(code); broadcast(room); return;
    }

    if (!ctx) return err('Not in a room');
    const room = rooms[ctx.code]; if (!room) return err('Room not found');
    const slot = ctx.slot; const t = now();
    room.members[slot].lastSeen = t;
    if (msg.t === 'vis') { // app went to the background / came back: drives "online" and push
      const was = isOnline(room.code, slot); ctx.visible = !!msg.on;
      if (was !== isOnline(room.code, slot)) { markDirty(room.code); broadcast(room); }
      return;
    }
    let e = null; let changed = true;

    switch (msg.t.split('.')[0]) {
      case 'profile': {
        if (msg.t === 'profile.pic') { // set (mediaId) or remove (no mediaId) the profile picture; bytes were uploaded over HTTP
          const me = room.members[slot]; const old = me.pic || null;
          if (msg.mediaId == null) { me.pic = null; }
          else {
            const info = await store.mediaInfo(msg.mediaId | 0);
            if (!info || info.code !== room.code || info.slot !== slot || !MEDIA_TYPES.image.includes(info.mime) || info.size > AVATAR_MAX_BYTES || (me.picPending || 0) !== info.id) { e = 'That picture did not upload. Try again'; break; }
            me.pic = info.id; me.picPending = null;
          }
          if (old && old !== me.pic) await store.deleteMedia(room.code, old).catch(() => {});
          break;
        }
        if (msg.t === 'profile.banner') { // same idea as the picture, for the wide banner on your profile
          const me = room.members[slot]; const old = me.banner || null;
          if (msg.mediaId == null) { me.banner = null; }
          else {
            const info = await store.mediaInfo(msg.mediaId | 0);
            if (!info || info.code !== room.code || info.slot !== slot || !MEDIA_TYPES.image.includes(info.mime) || info.size > BANNER_MAX_BYTES || (me.bannerPending || 0) !== info.id) { e = 'That banner did not upload. Try again'; break; }
            me.banner = info.id; me.bannerPending = null;
          }
          if (old && old !== me.banner) await store.deleteMedia(room.code, old).catch(() => {});
          break;
        }
        if (msg.t === 'profile.bio') { room.members[slot].bio = G.clampMulti(msg.bio, BIO_MAX); break; }
        if (msg.t === 'profile.tz') { // each person picks the time zone their own times are shown in ('auto' = this device's)
          const tz = OT.cleanPref(msg.tz);
          if (tz == null) { e = 'That time zone is not recognised'; break; }
          room.members[slot].tz = tz;
          break;
        }
        const o = room.members[G.other(slot)];
        Object.assign(room.members[slot], cleanProfile(msg, o && o.emoji, o && o.color, room.members[slot]));
        break;
      }
      case 'heart':
        if (!room.members[G.other(slot)]) { e = 'Your person has not joined yet'; break; }
        if (msg.t === 'heart') {
          room.hearts.sent[slot]++; room.hearts.unseen[G.other(slot)]++;
          K.earn(room, slot, 'heart', t);
          notifyPartner(room, slot, { body: 'is thinking of you 💗', tag: 'heart', url: '/' }, 'heart', 20000);
        } else if (msg.t === 'heart.seen') room.hearts.unseen[slot] = 0;
        break;
      case 'chat': {
        if (!room.members[G.other(slot)]) { e = 'Your person has not joined yet'; break; }
        if (!room.chatUnseen) room.chatUnseen = { a: 0, b: 0 };
        if (msg.t === 'chat.seen') {
          room.chatUnseen[slot] = 0;
          const c = sockets.get(ws); if (c) c.watching = true;
          const mk = marks(room); const upTo = Math.min(msg.upTo | 0, room.lastMsgId || (msg.upTo | 0));
          if (upTo > (mk.read[slot] || 0)) mk.read[slot] = upTo;
          if (room.lastMsgId && !msg.upTo) mk.read[slot] = room.lastMsgId;
          mk.dlv[slot] = Math.max(mk.dlv[slot] || 0, mk.read[slot]);
        } else if (msg.t === 'chat.away') {
          const c = sockets.get(ws); if (c) c.watching = false;
          changed = false;
        } else if (msg.t === 'chat.load') {
          const beforeId = msg.before ? (msg.before | 0) : null;
          const hist = await store.loadMessages(room.code, { beforeId, limit: 200 });
          send(ws, { t: 'chat', messages: hist.messages, hasMore: hist.hasMore, prepend: !!beforeId });
          changed = false;
          if (!beforeId && hist.messages.length) {
            const last = hist.messages[hist.messages.length - 1].id; const mk = marks(room);
            if (!mk.init) { // first time on this version: whatever was already "seen" counts as read
              mk.init = true; room.lastMsgId = Math.max(room.lastMsgId || 0, last);
              for (const s of ['a', 'b']) if (room.chatUnseen && room.chatUnseen[s] === 0) { mk.read[s] = Math.max(mk.read[s] || 0, room.lastMsgId); mk.dlv[s] = Math.max(mk.dlv[s] || 0, room.lastMsgId); }
            }
            if (last > (mk.dlv[slot] || 0)) { mk.dlv[slot] = last; changed = true; }
          }
        } else if (msg.t === 'chat.react') {
          changed = false;
          const id = msg.id | 0; const e2 = String(msg.e || '');
          if (e2 && !REACTIONS.includes(e2)) { e = 'Pick one of the reactions'; break; }
          const m = await store.getMessage(room.code, id);
          if (!m || m.del) { e = 'That message is gone'; break; }
          const ex = { ...(m.raw.extra || {}) }; const rx = { ...(ex.rx || {}) };
          if (!e2 || rx[slot] === e2) delete rx[slot]; else rx[slot] = e2;
          ex.rx = rx;
          const upd = await store.setExtra(room.code, id, ex);
          for (const [sock] of socketsFor(room.code)) send(sock, { t: 'chat.upd', message: upd });
          if (rx[slot] && m.slot !== slot) notifyPartner(room, slot, { body: 'Reacted ' + rx[slot] + ' to ' + (m.kind ? 'your ' + kindWord(m.kind) : '“' + String(m.text).slice(0, 60) + '”'), tag: 'react', url: '/#chat' }, 'react', 15000);
        } else if (msg.t === 'chat.unsend') {
          changed = false;
          const id = msg.id | 0; const m = await store.getMessage(room.code, id);
          if (!m || m.slot !== slot) { e = 'You can only unsend your own messages'; break; }
          if (m.del) break;
          const upd = await store.unsend(room.code, id, t);
          for (const [sock] of socketsFor(room.code)) send(sock, { t: 'chat.upd', message: upd });
          if (room.pins && room.pins.some((x) => x.id === id)) { room.pins = room.pins.filter((x) => x.id !== id); changed = true; }
          K.revoke(room, slot, 'm' + id, t); changed = true;
        } else if (msg.t === 'chat.pin') { // pin / unpin any message; both phones see the bar change through the room view
          const id = msg.id | 0; if (!room.pins) room.pins = [];
          const has = room.pins.some((x) => x.id === id);
          if (msg.on === false) { if (!has) changed = false; room.pins = room.pins.filter((x) => x.id !== id); break; }
          if (has) { changed = false; break; }
          const m = await store.getMessage(room.code, id);
          if (!m || m.del) { e = 'That message is gone'; break; }
          if (room.pins.length >= PIN_MAX) { e = 'You can pin up to ' + PIN_MAX + ' messages. Unpin one first 📌'; break; }
          room.pins.push({ ...pinSnap(m), by: slot, at: t });
        } else if (msg.t === 'chat.search') {
          changed = false;
          if (limited('search:' + room.code + slot, 30, 60e3)) { e = 'Searching a lot! Wait a moment'; break; }
          const kind = ['image', 'voice', 'gif', 'sticker'].includes(msg.kind) ? msg.kind : null;
          const q = G.clamp(msg.q, 60);
          if (!kind && q.length < 2) { send(ws, { t: 'chat.found', q, kind, results: [] }); break; }
          const results = await store.search(room.code, { q, kind });
          send(ws, { t: 'chat.found', q, kind, results });
        } else if (msg.t === 'chat.typing') {
          setTyping(room.code, slot, !!msg.on);
          changed = false;
        } else if (msg.t === 'chat.send') {
          setTyping(room.code, slot, false); // a sent message means they stopped typing
          if (limited('chat:' + room.code + slot, 40, 60e3)) { e = 'Slow down a little 💌'; break; }
          const text = G.clampMulti(msg.text, 800);
          let media = null;
          if (msg.mediaId != null) {
            const info = await store.mediaInfo(msg.mediaId | 0);
            const me0 = room.members[slot];
            if (!info || info.code !== room.code || info.slot !== slot || info.id === me0.pic || info.id === me0.picPending || info.id === me0.banner || info.id === me0.bannerPending) { e = 'That file did not upload. Try again'; break; }
            const kind = info.mime === 'image/gif' ? 'gif' : info.mime.startsWith('image/') ? 'image' : 'voice';
            media = { kind, mediaId: info.id };
            if (kind === 'voice') media.dur = Math.max(0, Math.min(60, Number(msg.dur) || 0));
          }
          if (msg.sticker != null) {
            if (!STICKERS.includes(String(msg.sticker))) { e = 'That sticker isn’t in the pack'; break; }
            media = { kind: 'sticker', sticker: String(msg.sticker) };
          }
          if (!text && !media) { e = 'Type a message first'; break; }
          let re = null;
          if (msg.replyTo != null) {
            const q = await store.getMessage(room.code, msg.replyTo | 0);
            if (!q || q.del) { e = 'That message was unsent'; break; }
            re = { id: q.id, slot: q.slot, text: String(q.text || '').slice(0, 120), kind: q.kind || null };
            if (q.kind === 'gif' || q.kind === 'image') re.text = '';
          }
          const body = media ? (media.kind === 'sticker' ? media.sticker : '') : text;
          if (media && media.kind === 'sticker') delete media.sticker;
          const row = await store.appendMessage(room.code, { slot, text: body, at: t, ...(media || {}), ...(re ? { re } : {}) });
          if (msg.cid) row.cid = String(msg.cid).slice(0, 40); // lets the sender swap its "waiting" bubble for the real one
          const other = G.other(slot);
          const watching = socketsFor(room.code).some(([sock, c]) => c.slot === other && c.watching && c.visible !== false && sock.readyState === 1);
          if (!watching) room.chatUnseen[other]++;
          room.lastMsgId = Math.max(room.lastMsgId || 0, row.id);
          const mk = marks(room); mk.init = true;
          mk.read[slot] = Math.max(mk.read[slot] || 0, row.id); mk.dlv[slot] = mk.read[slot];
          if (isConnected(room.code, other)) mk.dlv[other] = Math.max(mk.dlv[other] || 0, row.id);
          if (watching) mk.read[other] = Math.max(mk.read[other] || 0, row.id);
          for (const [sock] of socketsFor(room.code)) send(sock, { t: 'chat.msg', message: row });
          K.earn(room, slot, 'chat', t, 'm' + row.id);
          notifyPartner(room, slot, { body: media ? ({ image: '📷 Sent you a photo', voice: '🎤 Sent you a voice note', gif: '🎞️ Sent you a GIF', sticker: '💝 Sent you a sticker' })[media.kind] : text.slice(0, 140), tag: 'chat', url: '/#chat' });
        } else { e = 'Unknown action'; changed = false; }
        break;
      }
      case 'prof': { // playtime heartbeat, profile stats, and the comment wall
        if (msg.t === 'prof.beat') { // the app was on screen: add the seconds (never more than the real time since the last beat)
          changed = false;
          const prev = ctx.beatAt || 0; ctx.beatAt = t;
          const el = prev ? (t - prev) / 1000 : 45; const s = Math.min(Number(msg.s) || 0, el, 45);
          if (s >= 1) { const me = room.members[slot]; if (!me.play) me.play = { t: 0, g: {} }; me.play.t += s; const k = PLAY_KEYS.includes(msg.v) ? msg.v : 'home'; me.play.g[k] = (me.play.g[k] || 0) + s; markDirty(room.code); }
          break;
        }
        if (msg.t === 'prof.open') { // numbers that aren't part of the normal room view
          changed = false;
          if (limited('profopen:' + room.code + slot, 40, 60e3)) break;
          const c = await store.countMessages(room.code).catch(() => ({ a: 0, b: 0 }));
          const pl = (s2) => { const p2 = room.members[s2] && room.members[s2].play; return p2 ? { t: Math.round(p2.t), g: Object.fromEntries(Object.entries(p2.g).map(([k, v2]) => [k, Math.round(v2)])) } : { t: 0, g: {} }; };
          send(ws, { t: 'prof.stats', msgs: c, play: { a: pl('a'), b: pl('b') } });
          break;
        }
        if (!room.members.b) { e = 'Waiting for your person to join'; break; }
        if (!room.pcomments) room.pcomments = { a: [], b: [] };
        if (msg.t === 'prof.comment') {
          const on = msg.on === 'a' || msg.on === 'b' ? msg.on : null; if (!on) { e = 'Whose profile?'; break; }
          if (limited('pcomment:' + room.code + slot, 8, 60e3)) { e = 'Slow down a little 💌'; break; }
          const text = G.clampMulti(msg.text, COMMENT_MAX); if (!text) { e = 'Write something first'; break; }
          if (!room.pcSeq) room.pcSeq = 1;
          const arr = room.pcomments[on] || (room.pcomments[on] = []);
          arr.push({ id: room.pcSeq++, by: slot, text, at: t });
          if (arr.length > PC_KEEP) arr.splice(0, arr.length - PC_KEEP);
          if (on !== slot) notifyPartner(room, slot, { body: '📝 Wrote on your profile: ' + text.slice(0, 100), tag: 'pcomment', url: '/#profile' }, 'pcomment', 10000);
        } else if (msg.t === 'prof.del') { // the author, or the owner of that profile, can remove a comment
          const on = msg.on === 'a' || msg.on === 'b' ? msg.on : null; if (!on) { e = 'Whose profile?'; break; }
          const arr = room.pcomments[on] || []; const c = arr.find((x) => x.id === (msg.id | 0));
          if (!c) { changed = false; break; }
          if (c.by !== slot && on !== slot) { e = 'You can only delete your own comments or comments on your profile'; break; }
          room.pcomments[on] = arr.filter((x) => x.id !== c.id);
        } else { e = 'Unknown action'; changed = false; }
        break;
      }
      case 'char': { // character wardrobe + crates
        if (!room.members.b) { e = 'Waiting for your person to join'; break; }
        if (msg.t === 'char.open' && limited('crate:' + room.code + slot, 30, 60e3)) { e = 'Slow down a little 🎁'; break; }
        const res = CH.handle(room, slot, msg, { wins: (s2) => winsOf(room, s2) });
        if (res.e) { e = res.e; break; }
        if (res.got) send(ws, { t: 'char.got', item: res.got });
        break;
      }
      case 'sync': break;
      default: {
        if (!room.members.b) { e = 'Waiting for your person to join'; break; }
        const sig0 = K.playSig(room);
        if (K.PREFIX[msg.t.split('.')[0]]) {
          const res = K.handle(room, slot, msg, t); e = res.e || null;
          if (res.got) send(ws, { t: 'cards.got', card: res.got });
          if (res.gift) for (const [sock, c] of socketsFor(room.code)) if (c.slot !== slot) send(sock, { t: 'cards.gift', id: res.gift.id });
        }
        else if (X.PREFIX[msg.t.split('.')[0]]) {
          e = X.handle(room, slot, msg, t);
          if (!e && msg.t === 'surprise') { const q = room.surprises[G.other(slot)]; const s2 = q[q.length - 1]; notifyPartner(room, slot, { body: s2.e + ' ' + s2.text, tag: 'surprise', url: '/' }); }
          if (!e && msg.t === 'note.send') { const n = room.notes[room.notes.length - 1]; notifyPartner(room, slot, { body: n.openAt ? '💌 Left you a sealed love note' : '💌 Left you a love note', tag: 'note', url: '/#notes' }); }
        }
        else if (msg.t === 'daily.lock') {
          e = G.dailyLock(room, slot, msg, t);
          if (!e) { K.earn(room, slot, 'daily', t); const rec = room.daily[G.etDate(t)]; if (rec && rec.answers.a && rec.answers.b) for (const s2 of ['a', 'b']) K.earn(room, s2, 'dailyBoth', t); }
        }
        else if (msg.t === 'wyr.pick') e = G.wyrPick(room, slot, msg);
        else if (msg.t === 'wyr.next') G.wyrNext(room.games.wyr);
        else if (msg.t.startsWith('q21.')) e = G.q21(room, slot, msg);
        else if (msg.t.startsWith('ttt.')) e = G.ttt(room, slot, msg);
        else if (msg.t.startsWith('c4.')) e = G.c4(room, slot, msg);
        else if (msg.t.startsWith('rps.')) e = G.rps(room, slot, msg);
        else if (G2.PREFIX[msg.t.split('.')[0]]) e = G2.handle(room, slot, msg);
        else if (G3.PREFIX[msg.t.split('.')[0]]) e = G3.handle(room, slot, msg, t);
        else { e = 'Unknown action'; changed = false; }
        // a finished game round (a win, a draw, a reveal) counts for both of you; cozy extras count for whoever did them
        if (!e) {
          const done = K.playSig(room) - sig0;
          if (done > 0) for (const s2 of ['a', 'b']) K.earn(room, s2, 'game', t);
          if (msg.t === 'surprise' || msg.t === 'note.send' || /^pet\.(feed|play|cuddle)$/.test(msg.t)) K.earn(room, slot, 'cozy', t);
        }
      }
    }
    if (e) { err(e); send(ws, { t: 'room', room: viewFor(room, slot) }); return; }
    if (changed) { charTick(room, t); markDirty(room.code); broadcast(room); }
  }

  function attach(ws, room, slot) {
    sockets.set(ws, { code: room.code, slot });
  }

  // ---------- photos + voice notes (HTTP, because WebSocket messages are capped at 8 KB) ----------
  // Auth = the same room code + secret token the phone already keeps; sent as headers, never in the URL.
  function json(res, code, obj) { if (res.headersSent) return; res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }
  function authed(req) {
    const code = String(req.headers['x-room'] || '').toUpperCase(); const token = String(req.headers['x-token'] || '');
    const room = rooms[code]; if (!room || !token) return null;
    for (const s of ['a', 'b']) {
      const m = room.members[s];
      if (m && m.token.length === token.length && crypto.timingSafeEqual(Buffer.from(m.token), Buffer.from(token))) return { room, slot: s };
    }
    return null;
  }
  function readJson(req, max) {
    return new Promise((resolve) => {
      const chunks = []; let size = 0;
      req.on('data', (c) => { size += c.length; if (size > max) { req.destroy(); resolve(null); } else chunks.push(c); });
      req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { resolve(null); } });
      req.on('error', () => resolve(null));
    });
  }
  async function pushApi(req, res, url) {
    if (req.method === 'GET' && url.pathname === '/api/push/key') return json(res, 200, { key: push.publicKey });
    const who = authed(req); if (!who) return json(res, 403, { error: 'Not in this room' });
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
    if (limited('push:' + who.room.code + who.slot, 20, 600e3)) return json(res, 429, { error: 'Too many tries' });
    const body = await readJson(req, 4096); if (!body) return json(res, 400, { error: 'Bad request' });
    if (url.pathname === '/api/push/subscribe') {
      if (!push.enabled) return json(res, 503, { error: 'Notifications are not set up on the server yet' });
      if (!push.subscribe(who.room, who.slot, body.sub, now())) return json(res, 400, { error: 'Bad subscription' });
      markDirty(who.room.code); broadcast(who.room); return json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/push/unsubscribe') {
      push.unsubscribe(who.room, who.slot, String(body.endpoint || '')); markDirty(who.room.code); broadcast(who.room); return json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/push/test') {
      const n = await push.notify(who.room, who.slot, { title: 'Our Room 💞', body: 'Notifications are on! You’ll hear from ' + ((who.room.members[G.other(who.slot)] || {}).name || 'your person') + ' here.', tag: 'test', url: '/' }, () => markDirty(who.room.code));
      return json(res, 200, { sent: n });
    }
    return json(res, 404, { error: 'Not found' });
  }
  async function media(req, res, url) {
    const who = authed(req); if (!who) return json(res, 403, { error: 'Not in this room' });
    if (req.method === 'POST' && url.pathname === '/api/media') {
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      if (limited('media:' + who.room.code + who.slot, 30, 600e3) || limited('mediaip:' + ip, 60, 600e3)) return json(res, 429, { error: 'Lots of uploads. Wait a few minutes' });
      const purpose = String(req.headers['x-purpose'] || '');
      const banner = purpose === 'banner'; const avatar = purpose === 'avatar' || banner; // both are single photos for your own profile
      if (!avatar && !who.room.members.b) return json(res, 400, { error: 'Your person has not joined yet' });
      const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (avatar ? !MEDIA_TYPES.image.includes(mime) : ![...MEDIA_TYPES.image, ...MEDIA_TYPES.gif, ...MEDIA_TYPES.voice].includes(mime)) return json(res, 415, { error: avatar ? 'Only photos' : 'Only photos, GIFs and voice notes' });
      const isGif = mime === 'image/gif';
      const limit = banner ? BANNER_MAX_BYTES : avatar ? AVATAR_MAX_BYTES : isGif ? GIF_MAX_BYTES : mime.startsWith('image/') ? 900 * 1024 : MEDIA_MAX_BYTES;
      const bigMsg = isGif ? 'That GIF is too big. GIFs can be up to 3 MB' : 'That file is too big';
      if (Number(req.headers['content-length'] || 0) > limit) { req.resume(); return json(res, 413, { error: bigMsg }); }
      const chunks = []; let size = 0; let tooBig = false;
      await new Promise((resolve, reject) => {
        req.on('data', (c) => { size += c.length; if (size > limit) { tooBig = true; req.destroy(); resolve(); } else chunks.push(c); });
        req.on('end', resolve); req.on('error', reject);
      }).catch(() => {});
      if (tooBig) return json(res, 413, { error: bigMsg });
      if (!size) return json(res, 400, { error: 'Empty file' });
      if (isGif && !/^GIF8[79]a/.test(Buffer.concat(chunks).subarray(0, 6).toString('latin1'))) return json(res, 415, { error: 'That doesn’t look like a GIF' });
      const id = await store.saveMedia(who.room.code, who.slot, mime, Buffer.concat(chunks), now());
      if (avatar) { // remember it as "not yet chosen"; an earlier unused upload is thrown away
        const me = who.room.members[who.slot]; const pk = banner ? 'bannerPending' : 'picPending'; const cur = banner ? 'banner' : 'pic';
        if (me[pk] && me[pk] !== me[cur]) await store.deleteMedia(who.room.code, me[pk]).catch(() => {});
        me[pk] = id; markDirty(who.room.code);
      }
      return json(res, 200, { id });
    }
    const m = url.pathname.match(/^\/api\/media\/(\d+)$/);
    if (req.method === 'GET' && m) {
      const row = await store.getMedia(Number(m[1]));
      if (!row || row.code !== who.room.code) return json(res, 404, { error: 'Not found' });
      res.writeHead(200, { 'Content-Type': row.mime, 'Content-Length': row.data.length, 'Cache-Control': 'private, max-age=604800', 'X-Content-Type-Options': 'nosniff' });
      return res.end(row.data);
    }
    return json(res, 404, { error: 'Not found' });
  }

  // ---------- static files: read once, compressed once, ETag for cheap re-checks ----------
  const assets = new Map();
  function asset(f) {
    if (assets.has(f)) return assets.get(f);
    let buf; try { buf = fs.readFileSync(f); } catch { return null; }
    const ext = path.extname(f);
    const zip = ['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.txt'].includes(ext) && buf.length > 512;
    const a = {
      buf, etag: '"' + crypto.createHash('sha1').update(buf).digest('base64url').slice(0, 20) + '"',
      gz: zip ? zlib.gzipSync(buf, { level: 9 }) : null,
      br: zip ? zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }) : null,
    };
    if (!opts.noAssetCache) assets.set(f, a);
    return a;
  }

  // ---------- http ----------
  const server = http.createServer((req, res) => {
    const headers = {
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data: blob:; media-src 'self' blob:; frame-src https://www.youtube-nocookie.com https://open.spotify.com; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; manifest-src 'self'; frame-ancestors 'none'",
      'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
    };
    let url; try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
    if (url.pathname === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
    if (url.pathname.startsWith('/api/push/')) { pushApi(req, res, url).catch((e) => { console.error('push api error', e.message); json(res, 500, { error: 'Something went wrong' }); }); return; }
    if (url.pathname === '/api/char.svg' && req.method === 'GET') { // character drawing from whitelisted parts only (no room data)
      CH.svgFor(url.searchParams).then((svg) => { res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=2592000, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" }); res.end(svg); })
        .catch((e) => { console.error('char error', e.message); json(res, 500, { error: 'Something went wrong' }); });
      return;
    }
    if (url.pathname.startsWith('/api/media')) { media(req, res, url).catch((e) => { console.error('media error', e.message); json(res, 500, { error: 'Something went wrong' }); }); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    let p = decodeURIComponent(url.pathname);
    if (p === '/') p = '/index.html';
    const file = path.normalize(path.join(PUBLIC, p));
    if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
    const serve = (f) => {
      const a = asset(f); if (!a) return false;
      const ext = path.extname(f);
      // app files: always re-check, but a 304 costs almost nothing; icons: cache for a week
      const noCache = ext === '.html' || ext === '.js' || ext === '.css' || ext === '.webmanifest';
      const h2 = { ...headers, 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': noCache ? 'no-cache' : 'public, max-age=604800', ETag: a.etag, Vary: 'Accept-Encoding' };
      if (req.headers['if-none-match'] === a.etag) { res.writeHead(304, h2); return res.end(), true; }
      const ae = String(req.headers['accept-encoding'] || '');
      let body = a.buf;
      if (a.br && /\bbr\b/.test(ae)) { body = a.br; h2['Content-Encoding'] = 'br'; } else if (a.gz && /\bgzip\b/.test(ae)) { body = a.gz; h2['Content-Encoding'] = 'gzip'; }
      h2['Content-Length'] = body.length;
      res.writeHead(200, h2); res.end(req.method === 'HEAD' ? undefined : body); return true;
    };
    if (!serve(file) && !serve(path.join(PUBLIC, 'index.html'))) { res.writeHead(404); res.end('Not found'); } // single-page app: unknown paths open the app
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8 * 1024 });
  wss.on('connection', (ws, req) => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', async (data) => {
      let msg; try { msg = JSON.parse(data.toString()); } catch { return; }
      try { await handle(ws, ip, msg); } catch (e) { console.error('handler error', e); send(ws, { t: 'err', msg: 'Something went wrong' }); }
    });
    ws.on('close', () => {
      const c = sockets.get(ws); sockets.delete(ws);
      if (c && rooms[c.code]) {
        const room = rooms[c.code];
        if (!isOnline(c.code, c.slot)) { room.members[c.slot].lastSeen = now(); setTyping(c.code, c.slot, false); }
        markDirty(c.code); broadcast(room);
      }
    });
    ws.on('error', () => {});
  });
  const hb = setInterval(() => {
    for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; try { ws.ping(); } catch {} }
  }, 25000);
  hb.unref();

  return {
    server, rooms: () => rooms, flush,
    push,
    async start(port, host) {
      if (process.env.MIGRATE_TO && process.env.DATABASE_URL) {
        const { migrate, deleteSmokeRooms } = require('../tools/migrate');
        const result = await migrate(process.env.DATABASE_URL, process.env.MIGRATE_TO);
        const match = result.rooms === result.destRooms && result.messages === result.destMessages;
        console.log('migrate: source rooms=' + result.rooms + ' messages=' + result.messages);
        console.log('migrate: dest rooms=' + result.destRooms + ' messages=' + result.destMessages + ' counts_match=' + match);
        const smoke = result.summaries.filter((x) => x.smoke).length;
        const kept = result.summaries.length - smoke;
        console.log('migrate: rooms_kept=' + kept + ' smoke_rooms=' + smoke);
        if (!match) throw new Error('migrate count mismatch');
        if (process.env.MIGRATE_CLEAN_SMOKE === '1') {
          const removed = await deleteSmokeRooms(process.env.MIGRATE_TO);
          console.log('migrate: removed ' + removed + ' smoke test room(s) from destination');
        }
      } else if (process.env.MIGRATE_CLEAN_SMOKE === '1' && process.env.DATABASE_URL) {
        const { deleteSmokeRooms } = require('../tools/migrate');
        const removed = await deleteSmokeRooms(process.env.DATABASE_URL);
        console.log('migrate: removed ' + removed + ' smoke test room(s) from the active database');
      }
      await store.init();
      rooms = await store.loadAll();
      for (const r of Object.values(rooms)) { if (!r.chatUnseen) r.chatUnseen = { a: 0, b: 0 }; G2.ensureGames(r); G3.ensureGames(r); }
      await new Promise((r) => server.listen(port, host, r));
      return server.address().port;
    },
    async close() {
      clearInterval(hb);
      for (const ws of wss.clients) ws.terminate();
      await new Promise((r) => server.close(r));
      await flush().catch(() => {});
      await store.close();
    },
    storeKind: store.kind,
  };
}

module.exports = { createApp, EMOJIS, COLORS, STICKERS };

if (require.main === module) {
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;
  app.start(port, '0.0.0.0').then((p) => {
    let where = app.storeKind;
    if (process.env.DATABASE_URL) {
      try {
        const host = new URL(process.env.DATABASE_URL).hostname;
        if (host.endsWith('neon.tech')) where = 'postgres (neon.tech)';
        else if (host.includes('render.com') || /^dpg-/.test(host)) where = 'postgres (render)';
      } catch {}
    }
    console.log(`Our Room running on port ${p} (storage: ${where})`);
  });
  const bye = async () => { try { await app.close(); } finally { process.exit(0); } };
  process.on('SIGTERM', bye); process.on('SIGINT', bye);
}
