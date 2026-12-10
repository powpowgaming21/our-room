'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const G = require('./games');
const G2 = require('./games2');
const X = require('./extras');
const { createStore, MEDIA_MAX_BYTES } = require('./store');
const MEDIA_TYPES = { image: ['image/jpeg', 'image/png', 'image/webp'], voice: ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/aac', 'audio/mpeg'] };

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
  const now = opts.now || (() => Date.now());
  let rooms = {};
  const sockets = new Map(); // ws -> {code, slot}
  const dirty = new Set();
  let saveTimer = null;
  const hits = new Map(); // rate limiting: key -> [timestamps]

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
  const isOnline = (code, slot) => socketsFor(code).some(([ws, c]) => c.slot === slot && ws.readyState === 1);
  const pub = (m, online) => ({ name: m.name, emoji: m.emoji, color: m.color, online, lastSeen: m.lastSeen });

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
      v.stats = G2.stats(room);
      Object.assign(v, X.views(room, slot, t));
      v.chat = { unread: (room.chatUnseen && room.chatUnseen[slot]) || 0 };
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
      room.members.b = { token, ...prof, lastSeen: now() };
      attach(ws, room, 'b');
      send(ws, { t: 'joined', code, token });
      markDirty(code); broadcast(room); return;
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
      room.members[slot].lastSeen = now();
      markDirty(code); broadcast(room); return;
    }

    if (!ctx) return err('Not in a room');
    const room = rooms[ctx.code]; if (!room) return err('Room not found');
    const slot = ctx.slot; const t = now();
    room.members[slot].lastSeen = t;
    let e = null; let changed = true;

    switch (msg.t.split('.')[0]) {
      case 'profile': {
        const o = room.members[G.other(slot)];
        Object.assign(room.members[slot], cleanProfile(msg, o && o.emoji, o && o.color, room.members[slot]));
        break;
      }
      case 'heart':
        if (!room.members[G.other(slot)]) { e = 'Your person has not joined yet'; break; }
        if (msg.t === 'heart') {
          room.hearts.sent[slot]++; room.hearts.unseen[G.other(slot)]++;
        } else if (msg.t === 'heart.seen') room.hearts.unseen[slot] = 0;
        break;
      case 'chat': {
        if (!room.members[G.other(slot)]) { e = 'Your person has not joined yet'; break; }
        if (!room.chatUnseen) room.chatUnseen = { a: 0, b: 0 };
        if (msg.t === 'chat.seen') {
          room.chatUnseen[slot] = 0;
          const c = sockets.get(ws); if (c) c.watching = true;
        } else if (msg.t === 'chat.away') {
          const c = sockets.get(ws); if (c) c.watching = false;
          changed = false;
        } else if (msg.t === 'chat.load') {
          const beforeId = msg.before ? (msg.before | 0) : null;
          const hist = await store.loadMessages(room.code, { beforeId, limit: 200 });
          send(ws, { t: 'chat', messages: hist.messages, hasMore: hist.hasMore, prepend: !!beforeId });
          changed = false;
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
            if (!info || info.code !== room.code || info.slot !== slot) { e = 'That file did not upload. Try again'; break; }
            const kind = info.mime.startsWith('image/') ? 'image' : 'voice';
            media = { kind, mediaId: info.id };
            if (kind === 'voice') media.dur = Math.max(0, Math.min(60, Number(msg.dur) || 0));
          }
          if (!text && !media) { e = 'Type a message first'; break; }
          const row = await store.appendMessage(room.code, { slot, text: media ? '' : text, at: t, ...(media || {}) });
          const other = G.other(slot);
          const watching = socketsFor(room.code).some(([sock, c]) => c.slot === other && c.watching && sock.readyState === 1);
          if (!watching) room.chatUnseen[other]++;
          for (const [sock] of socketsFor(room.code)) send(sock, { t: 'chat.msg', message: row });
        } else { e = 'Unknown action'; changed = false; }
        break;
      }
      case 'sync': break;
      default: {
        if (!room.members.b) { e = 'Waiting for your person to join'; break; }
        if (X.PREFIX[msg.t.split('.')[0]]) e = X.handle(room, slot, msg, t);
        else if (msg.t === 'daily.lock') e = G.dailyLock(room, slot, msg, t);
        else if (msg.t === 'wyr.pick') e = G.wyrPick(room, slot, msg);
        else if (msg.t === 'wyr.next') G.wyrNext(room.games.wyr);
        else if (msg.t.startsWith('q21.')) e = G.q21(room, slot, msg);
        else if (msg.t.startsWith('ttt.')) e = G.ttt(room, slot, msg);
        else if (msg.t.startsWith('c4.')) e = G.c4(room, slot, msg);
        else if (msg.t.startsWith('rps.')) e = G.rps(room, slot, msg);
        else if (G2.PREFIX[msg.t.split('.')[0]]) e = G2.handle(room, slot, msg);
        else { e = 'Unknown action'; changed = false; }
      }
    }
    if (e) { err(e); send(ws, { t: 'room', room: viewFor(room, slot) }); return; }
    if (changed) { markDirty(room.code); broadcast(room); }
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
  async function media(req, res, url) {
    const who = authed(req); if (!who) return json(res, 403, { error: 'Not in this room' });
    if (req.method === 'POST' && url.pathname === '/api/media') {
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      if (limited('media:' + who.room.code + who.slot, 30, 600e3) || limited('mediaip:' + ip, 60, 600e3)) return json(res, 429, { error: 'Lots of uploads. Wait a few minutes' });
      if (!who.room.members.b) return json(res, 400, { error: 'Your person has not joined yet' });
      const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (![...MEDIA_TYPES.image, ...MEDIA_TYPES.voice].includes(mime)) return json(res, 415, { error: 'Only photos and voice notes' });
      const limit = mime.startsWith('image/') ? 900 * 1024 : MEDIA_MAX_BYTES;
      if (Number(req.headers['content-length'] || 0) > limit) { req.resume(); return json(res, 413, { error: 'That file is too big' }); }
      const chunks = []; let size = 0; let tooBig = false;
      await new Promise((resolve, reject) => {
        req.on('data', (c) => { size += c.length; if (size > limit) { tooBig = true; req.destroy(); resolve(); } else chunks.push(c); });
        req.on('end', resolve); req.on('error', reject);
      }).catch(() => {});
      if (tooBig) return json(res, 413, { error: 'That file is too big' });
      if (!size) return json(res, 400, { error: 'Empty file' });
      const id = await store.saveMedia(who.room.code, who.slot, mime, Buffer.concat(chunks), now());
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

  // ---------- http ----------
  const server = http.createServer((req, res) => {
    const headers = {
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data: blob:; media-src 'self' blob:; frame-src https://www.youtube-nocookie.com https://open.spotify.com; style-src 'self' 'unsafe-inline'; script-src 'self'; manifest-src 'self'; frame-ancestors 'none'",
      'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
    };
    let url; try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
    if (url.pathname === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
    if (url.pathname.startsWith('/api/media')) { media(req, res, url).catch((e) => { console.error('media error', e.message); json(res, 500, { error: 'Something went wrong' }); }); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    let p = decodeURIComponent(url.pathname);
    if (p === '/') p = '/index.html';
    const file = path.normalize(path.join(PUBLIC, p));
    if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, buf) => {
      if (err) { // single-page app: any unknown path opens the app
        return fs.readFile(path.join(PUBLIC, 'index.html'), (e2, b2) => {
          if (e2) { res.writeHead(404); return res.end('Not found'); }
          res.writeHead(200, { ...headers, 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' }); res.end(b2);
        });
      }
      const ext = path.extname(file);
      const noCache = ext === '.html' || path.basename(file) === 'sw.js' || ext === '.js' || ext === '.css' || ext === '.webmanifest';
      res.writeHead(200, { ...headers, 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': noCache ? 'no-cache' : 'public, max-age=86400' });
      res.end(req.method === 'HEAD' ? undefined : buf);
    });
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
      for (const r of Object.values(rooms)) { if (!r.chatUnseen) r.chatUnseen = { a: 0, b: 0 }; G2.ensureGames(r); }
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

module.exports = { createApp, EMOJIS, COLORS };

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
