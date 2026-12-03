'use strict';
// Copy every room and chat message from one Postgres to another:
//   node tools/migrate.js "<from url>" "<to url>"
// Copies the `rooms` table and the `messages` table (chat history), then
// resets the messages id sequence on the destination so new chats keep going.
const { pgStore } = require('../server/store');

function isSmokeName(n) {
  n = String(n || '').toLowerCase();
  return n === 'smoke-a' || n === 'smoke-b' || n.startsWith('smoke-');
}

async function migrate(fromUrl, toUrl) {
  const a = pgStore(fromUrl), b = pgStore(toUrl);
  await a.init(); await b.init();
  const rooms = await a.loadAll();
  let n = 0;
  for (const [code, data] of Object.entries(rooms)) { await b.saveRoom(code, data); n++; }
  const msgs = await a.loadAllMessages();
  for (const m of msgs) await b.appendMessage(m.code, m);
  await b.resetMessageSeq();
  const destRooms = await b.loadAll();
  const destMsgs = await b.loadAllMessages();
  const summaries = Object.entries(rooms).map(([code, data]) => {
    const aName = data && data.members && data.members.a && data.members.a.name;
    const bName = data && data.members && data.members.b && data.members.b.name;
    return {
      smoke: isSmokeName(aName) || isSmokeName(bName),
      members: (data && data.members && data.members.b) ? 2 : 1,
      messages: msgs.filter((m) => m.code === code).length,
    };
  });
  await a.close(); await b.close();
  return {
    rooms: n,
    messages: msgs.length,
    destRooms: Object.keys(destRooms).length,
    destMessages: destMsgs.length,
    summaries,
  };
}

async function deleteSmokeRooms(url) {
  const s = pgStore(url);
  await s.init();
  const rooms = await s.loadAll();
  let removed = 0;
  for (const [code, data] of Object.entries(rooms)) {
    const aName = data && data.members && data.members.a && data.members.a.name;
    const bName = data && data.members && data.members.b && data.members.b.name;
    if (isSmokeName(aName) || isSmokeName(bName)) {
      await s.deleteRoom(code);
      removed++;
    }
  }
  await s.close();
  return removed;
}

module.exports = { migrate, deleteSmokeRooms, isSmokeName };

if (require.main === module) {
  (async () => {
    const [from, to] = process.argv.slice(2);
    if (!from || !to) { console.log('usage: node tools/migrate.js "<from url>" "<to url>"'); process.exit(1); }
    const r = await migrate(from, to);
    console.log('copied ' + r.rooms + ' room(s) and ' + r.messages + ' message(s)');
    if (r.rooms !== r.destRooms || r.messages !== r.destMessages) {
      console.error('count mismatch dest rooms=' + r.destRooms + ' messages=' + r.destMessages);
      process.exit(1);
    }
  })().catch((e) => { console.error(e.message); process.exit(1); });
}
