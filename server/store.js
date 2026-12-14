'use strict';
// Saves room data so it survives restarts and sleep.
// - If DATABASE_URL is set: Postgres (rooms + messages tables).
// - Otherwise: JSON files in DATA_DIR (good for local testing).
const fs = require('fs');
const path = require('path');

const { toMs } = require('../public/tz.js');

const CHAT_PAGE = 200;

// Chat messages can be text, an image or a voice note. Media bytes live in their own table
// (Postgres) so they survive restarts on hosts with a wiped disk.
function mapMsg(row) {
  const m = { id: Number(row.id), slot: row.slot, text: row.text != null ? row.text : (row.body || ''), at: toMs(row.at) };
  if (row.kind) { m.kind = row.kind; const mid = row.media_id != null ? row.media_id : row.mediaId; if (mid != null) m.mediaId = Number(mid); if (row.dur != null) m.dur = Number(row.dur); }
  // extra: { re: quoted reply snapshot, rx: { a: emoji, b: emoji }, del: unsent-at }
  const x = row.extra || null;
  if (x) {
    if (x.re) m.re = x.re;
    if (x.rx && Object.keys(x.rx).length) m.rx = x.rx;
    if (x.del) { m.del = x.del; m.text = ''; delete m.kind; delete m.mediaId; delete m.dur; delete m.rx; }
  }
  return m;
}
const cleanExtra = (x) => { if (!x) return null; const o = {}; for (const k of ['re', 'rx', 'del']) if (x[k] && (k !== 'rx' || Object.keys(x[k]).length)) o[k] = x[k]; return Object.keys(o).length ? o : null; };
const SEARCH_MAX = 60;
const MEDIA_MAX_BYTES = 1.5 * 1024 * 1024;

function fileStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'rooms.json');
  const chatFile = path.join(dir, 'messages.json');
  const readRooms = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
  const writeJson = (p, data) => {
    const tmp = p + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, p);
  };
  const readChat = () => { try { return JSON.parse(fs.readFileSync(chatFile, 'utf8')); } catch { return { nextId: 1, rows: [] }; } };
  const mediaDir = path.join(dir, 'media'); fs.mkdirSync(mediaDir, { recursive: true });
  const mediaIndex = path.join(mediaDir, 'index.json');
  const readMedia = () => { try { return JSON.parse(fs.readFileSync(mediaIndex, 'utf8')); } catch { return { nextId: 1, rows: {} }; } };
  return {
    kind: 'file',
    async init() {},
    async loadAll() { return readRooms(); },
    async saveAll(rooms) { writeJson(file, rooms); },
    async saveRoom(code, data) {
      const all = readRooms(); all[code] = data; writeJson(file, all);
    },
    async appendMessage(code, msg) {
      const data = readChat();
      const id = msg.id != null ? Number(msg.id) : data.nextId;
      if (id >= data.nextId) data.nextId = id + 1;
      const row = { id, code, slot: msg.slot, text: msg.text, at: msg.at };
      if (msg.kind) { row.kind = msg.kind; if (msg.mediaId != null) row.media_id = msg.mediaId; if (msg.dur != null) row.dur = msg.dur; }
      const ex = cleanExtra(msg.extra || { re: msg.re, rx: msg.rx, del: msg.del }); if (ex) row.extra = ex;
      const i = data.rows.findIndex((r) => r.id === id);
      if (i >= 0) data.rows[i] = row; else data.rows.push(row);
      writeJson(chatFile, data);
      return mapMsg(row);
    },
    async loadMessages(code, { beforeId, limit } = {}) {
      const n = Math.min(Math.max(limit || CHAT_PAGE, 1), CHAT_PAGE);
      let rows = readChat().rows.filter((r) => r.code === code).sort((a, b) => a.id - b.id);
      if (beforeId) rows = rows.filter((r) => r.id < beforeId);
      const hasMore = rows.length > n;
      rows = rows.slice(Math.max(0, rows.length - n));
      return { messages: rows.map(mapMsg), hasMore };
    },
    async loadAllMessages() {
      return readChat().rows.slice().sort((a, b) => a.id - b.id).map((r) => ({ ...mapMsg(r), code: r.code, extra: r.extra || null }));
    },
    async getMessage(code, id) {
      const r = readChat().rows.find((x) => x.code === code && x.id === id);
      return r ? { ...mapMsg(r), raw: r } : null;
    },
    async setExtra(code, id, extra) {
      const data = readChat(); const r = data.rows.find((x) => x.code === code && x.id === id); if (!r) return null;
      const ex = cleanExtra(extra); if (ex) r.extra = ex; else delete r.extra;
      writeJson(chatFile, data); return mapMsg(r);
    },
    async unsend(code, id, at) {
      const data = readChat(); const r = data.rows.find((x) => x.code === code && x.id === id); if (!r) return null;
      const mediaId = r.media_id; r.text = ''; delete r.kind; delete r.media_id; delete r.dur;
      r.extra = cleanExtra({ ...(r.extra || {}), del: at, rx: null });
      // replies that quoted it now show "unsent"
      for (const x of data.rows) if (x.code === code && x.extra && x.extra.re && x.extra.re.id === id) x.extra.re = { id, slot: x.extra.re.slot, del: true };
      writeJson(chatFile, data);
      if (mediaId != null) { const idx = readMedia(); if (idx.rows[mediaId]) { delete idx.rows[mediaId]; writeJson(mediaIndex, idx); } try { fs.unlinkSync(path.join(mediaDir, mediaId + '.bin')); } catch {} }
      return mapMsg(r);
    },
    async search(code, { q, kind } = {}) {
      let rows = readChat().rows.filter((r) => r.code === code && !(r.extra && r.extra.del));
      if (kind) rows = rows.filter((r) => r.kind === kind || (kind === 'image' && r.kind === 'gif'));
      else { const n = String(q || '').toLowerCase(); rows = rows.filter((r) => !r.kind && n && String(r.text).toLowerCase().includes(n)); }
      return rows.sort((a, b) => b.id - a.id).slice(0, SEARCH_MAX).map(mapMsg);
    },
    async saveMedia(code, slot, mime, buf, at) {
      const idx = readMedia(); const id = idx.nextId++;
      fs.writeFileSync(path.join(mediaDir, id + '.bin'), buf);
      idx.rows[id] = { code, slot, mime, at, size: buf.length }; writeJson(mediaIndex, idx);
      return id;
    },
    async getMedia(id) {
      const r = readMedia().rows[id]; if (!r) return null;
      try { return { ...r, id: Number(id), data: fs.readFileSync(path.join(mediaDir, id + '.bin')) }; } catch { return null; }
    },
    async mediaInfo(id) { const r = readMedia().rows[id]; return r ? { ...r, id: Number(id) } : null; },
    async deleteMedia(code, id) {
      const idx = readMedia(); const r = idx.rows[id];
      if (!r || r.code !== code) return false;
      delete idx.rows[id]; writeJson(mediaIndex, idx);
      try { fs.unlinkSync(path.join(mediaDir, id + '.bin')); } catch {}
      return true;
    },
    async resetMessageSeq() {},
    async countMessages(code) { // messages each person has sent (unsent ones don't count)
      const out = { a: 0, b: 0 };
      for (const r of readChat().rows) if (r.code === code && !(r.extra && r.extra.del) && (r.slot === 'a' || r.slot === 'b')) out[r.slot]++;
      return out;
    },
    async deleteRoom(code) {
      const all = readRooms(); delete all[code]; writeJson(file, all);
      const data = readChat();
      data.rows = data.rows.filter((r) => r.code !== code);
      writeJson(chatFile, data);
      const idx = readMedia();
      for (const [id, r] of Object.entries(idx.rows)) if (r.code === code) { delete idx.rows[id]; try { fs.unlinkSync(path.join(mediaDir, id + '.bin')); } catch {} }
      writeJson(mediaIndex, idx);
    },
    async close() {},
  };
}

function pgStore(url) {
  const { Pool } = require('pg');
  const local = /localhost|127\.0\.0\.1/.test(url);
  const pool = new Pool({
    connectionString: url,
    ssl: local || process.env.PGSSL === 'off' ? false : { rejectUnauthorized: false },
    max: 3,
  });
  return {
    kind: 'postgres',
    async init() {
      await pool.query(`CREATE TABLE IF NOT EXISTS rooms (
        code text PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`);
      await pool.query(`CREATE TABLE IF NOT EXISTS messages (
        id integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        code text NOT NULL,
        slot text NOT NULL,
        body text NOT NULL,
        at bigint NOT NULL)`);
      await pool.query(`CREATE INDEX IF NOT EXISTS messages_code_id_idx ON messages (code, id)`);
      // added for image / voice messages; old rows simply have NULLs here
      await pool.query(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS kind text`);
      await pool.query(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_id integer`);
      await pool.query(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS dur real`);
      // replies, reactions and unsend live here; old rows have NULL
      await pool.query(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS extra jsonb`);
      await pool.query(`CREATE TABLE IF NOT EXISTS media (
        id integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        code text NOT NULL,
        slot text NOT NULL,
        mime text NOT NULL,
        data bytea NOT NULL,
        size integer NOT NULL,
        at bigint NOT NULL)`);
      await pool.query(`CREATE INDEX IF NOT EXISTS media_code_idx ON media (code)`);
    },
    async loadAll() {
      const r = await pool.query('SELECT code, data FROM rooms');
      const out = {};
      for (const row of r.rows) out[row.code] = row.data;
      return out;
    },
    async saveAll() {},
    async saveRoom(code, data) {
      await pool.query(
        `INSERT INTO rooms (code, data, updated_at) VALUES ($1, $2, now())
         ON CONFLICT (code) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
        [code, JSON.stringify(data)]);
    },
    async appendMessage(code, msg) {
      const kind = msg.kind || null, mediaId = msg.kind && msg.mediaId != null ? msg.mediaId : null, dur = msg.kind && msg.dur != null ? msg.dur : null;
      const extra = cleanExtra(msg.extra || { re: msg.re, rx: msg.rx, del: msg.del });
      const ej = extra ? JSON.stringify(extra) : null;
      if (msg.id != null) {
        await pool.query(
          `INSERT INTO messages (id, code, slot, body, at, kind, media_id, dur, extra) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, slot = EXCLUDED.slot, body = EXCLUDED.body, at = EXCLUDED.at,
             kind = EXCLUDED.kind, media_id = EXCLUDED.media_id, dur = EXCLUDED.dur, extra = EXCLUDED.extra`,
          [msg.id, code, msg.slot, msg.text || '', msg.at, kind, mediaId, dur, ej]);
        return mapMsg({ id: msg.id, slot: msg.slot, body: msg.text, at: msg.at, kind, media_id: mediaId, dur, extra });
      }
      const r = await pool.query(
        `INSERT INTO messages (code, slot, body, at, kind, media_id, dur, extra) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, slot, body, at, kind, media_id, dur, extra`,
        [code, msg.slot, msg.text || '', msg.at, kind, mediaId, dur, ej]);
      return mapMsg(r.rows[0]);
    },
    async getMessage(code, id) {
      const r = await pool.query('SELECT id, slot, body, at, kind, media_id, dur, extra FROM messages WHERE code = $1 AND id = $2', [code, id]);
      const row = r.rows[0]; return row ? { ...mapMsg(row), raw: { ...row, text: row.body } } : null;
    },
    async setExtra(code, id, extra) {
      const ex = cleanExtra(extra);
      const r = await pool.query('UPDATE messages SET extra = $3 WHERE code = $1 AND id = $2 RETURNING id, slot, body, at, kind, media_id, dur, extra',
        [code, id, ex ? JSON.stringify(ex) : null]);
      return r.rows[0] ? mapMsg(r.rows[0]) : null;
    },
    async unsend(code, id, at) {
      const cur = await pool.query('SELECT media_id, extra FROM messages WHERE code = $1 AND id = $2', [code, id]);
      if (!cur.rows[0]) return null;
      const ex = cleanExtra({ ...(cur.rows[0].extra || {}), del: at, rx: null });
      const r = await pool.query(`UPDATE messages SET body = '', kind = NULL, media_id = NULL, dur = NULL, extra = $3 WHERE code = $1 AND id = $2
        RETURNING id, slot, body, at, kind, media_id, dur, extra`, [code, id, JSON.stringify(ex)]);
      if (cur.rows[0].media_id != null) await pool.query('DELETE FROM media WHERE id = $1 AND code = $2', [cur.rows[0].media_id, code]);
      await pool.query(`UPDATE messages SET extra = jsonb_set(extra, '{re}', jsonb_build_object('id', $2::int, 'slot', extra->'re'->'slot', 'del', true))
        WHERE code = $1 AND extra IS NOT NULL AND (extra->'re'->>'id')::int = $2`, [code, id]);
      return mapMsg(r.rows[0]);
    },
    async search(code, { q, kind } = {}) {
      const r = kind
        ? await pool.query(`SELECT id, slot, body, at, kind, media_id, dur, extra FROM messages WHERE code = $1 AND (kind = $2 OR ($2 = 'image' AND kind = 'gif')) ORDER BY id DESC LIMIT $3`, [code, kind, SEARCH_MAX])
        : await pool.query(`SELECT id, slot, body, at, kind, media_id, dur, extra FROM messages WHERE code = $1 AND kind IS NULL AND body ILIKE $2 ESCAPE '\\'
            AND (extra IS NULL OR NOT (extra ? 'del')) ORDER BY id DESC LIMIT $3`, [code, '%' + String(q).replace(/[\\%_]/g, (c) => '\\' + c) + '%', SEARCH_MAX]);
      return r.rows.map(mapMsg);
    },
    async loadMessages(code, { beforeId, limit } = {}) {
      const n = Math.min(Math.max(limit || CHAT_PAGE, 1), CHAT_PAGE);
      const r = await pool.query(
        `SELECT id, slot, body, at, kind, media_id, dur, extra FROM messages
         WHERE code = $1 AND ($2::int IS NULL OR id < $2)
         ORDER BY id DESC LIMIT $3`,
        [code, beforeId || null, n]);
      const messages = r.rows.reverse().map(mapMsg);
      return { messages, hasMore: r.rows.length === n };
    },
    async loadAllMessages() {
      const r = await pool.query('SELECT id, code, slot, body, at, kind, media_id, dur, extra FROM messages ORDER BY id');
      return r.rows.map((row) => ({ ...mapMsg(row), code: row.code, extra: row.extra || null }));
    },
    async resetMessageSeq() {
      await pool.query(`SELECT setval(pg_get_serial_sequence('messages', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM messages), 1))`);
    },
    async countMessages(code) { // messages each person has sent (unsent ones don't count)
      const r = await pool.query("SELECT slot, COUNT(*)::int AS n FROM messages WHERE code = $1 AND (extra IS NULL OR extra->>'del' IS NULL) GROUP BY slot", [code]);
      const out = { a: 0, b: 0 }; for (const row of r.rows) if (row.slot === 'a' || row.slot === 'b') out[row.slot] = row.n; return out;
    },
    async saveMedia(code, slot, mime, buf, at) {
      const r = await pool.query('INSERT INTO media (code, slot, mime, data, size, at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
        [code, slot, mime, buf, buf.length, at]);
      return Number(r.rows[0].id);
    },
    async getMedia(id) {
      const r = await pool.query('SELECT id, code, slot, mime, data, size, at FROM media WHERE id = $1', [id]);
      const row = r.rows[0]; return row ? { id: Number(row.id), code: row.code, slot: row.slot, mime: row.mime, data: row.data, size: row.size, at: Number(row.at) } : null;
    },
    async mediaInfo(id) {
      const r = await pool.query('SELECT id, code, slot, mime, size, at FROM media WHERE id = $1', [id]);
      const row = r.rows[0]; return row ? { id: Number(row.id), code: row.code, slot: row.slot, mime: row.mime, size: row.size, at: Number(row.at) } : null;
    },
    async deleteMedia(code, id) {
      const r = await pool.query('DELETE FROM media WHERE id = $1 AND code = $2', [id, code]);
      return r.rowCount > 0;
    },
    async deleteRoom(code) {
      await pool.query('DELETE FROM media WHERE code = $1', [code]);
      await pool.query('DELETE FROM messages WHERE code = $1', [code]);
      await pool.query('DELETE FROM rooms WHERE code = $1', [code]);
    },
    async close() { await pool.end(); },
  };
}

function createStore() {
  if (process.env.DATABASE_URL) return pgStore(process.env.DATABASE_URL);
  return fileStore(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
}

module.exports = { createStore, fileStore, pgStore, mapMsg, CHAT_PAGE, MEDIA_MAX_BYTES };
