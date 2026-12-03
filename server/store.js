'use strict';
// Saves room data so it survives restarts and sleep.
// - If DATABASE_URL is set: Postgres (one small table).
// - Otherwise: one JSON file per server in DATA_DIR (good for local testing).
const fs = require('fs');
const path = require('path');

function fileStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'rooms.json');
  return {
    kind: 'file',
    async init() {},
    async loadAll() {
      try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
    },
    async saveAll(rooms) {
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(rooms));
      fs.renameSync(tmp, file);
    },
    async saveRoom() { /* handled via saveAll */ },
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
    async close() { await pool.end(); },
  };
}

function createStore() {
  if (process.env.DATABASE_URL) return pgStore(process.env.DATABASE_URL);
  return fileStore(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
}

module.exports = { createStore, fileStore, pgStore };
