'use strict';
// Copy every room from one Postgres to another:  node tools/migrate.js "<from url>" "<to url>"
const { pgStore } = require('../server/store');
(async () => {
  const [from, to] = process.argv.slice(2);
  if (!from || !to) { console.log('usage: node tools/migrate.js "<from url>" "<to url>"'); process.exit(1); }
  const a = pgStore(from), b = pgStore(to);
  await a.init(); await b.init();
  const rooms = await a.loadAll(); let n = 0;
  for (const [code, data] of Object.entries(rooms)) { await b.saveRoom(code, data); n++; }
  console.log('copied ' + n + ' room(s)');
  await a.close(); await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
