'use strict';
// Web push: alerts a phone when the partner sends something while Our Room is closed.
// Keys come only from the environment (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY on Render). Without them push is just off.
// Subscriptions are saved on the room (server side only, never sent to the other phone).
let webpush = null;
try { webpush = require('web-push'); } catch {}

function createPush(opts = {}) {
  const pub = opts.publicKey !== undefined ? opts.publicKey : process.env.VAPID_PUBLIC_KEY;
  const priv = opts.privateKey !== undefined ? opts.privateKey : process.env.VAPID_PRIVATE_KEY;
  const subject = opts.subject || process.env.VAPID_SUBJECT || 'mailto:ourroom@example.com';
  const sender = opts.sender || (webpush && pub && priv ? (sub, payload) => webpush.sendNotification(sub, payload, {
    vapidDetails: { subject, publicKey: pub, privateKey: priv }, TTL: 6 * 3600, urgency: 'high',
  }) : null);
  const enabled = !!(pub && sender);

  function clean(sub) {
    if (!sub || typeof sub !== 'object') return null;
    const endpoint = String(sub.endpoint || '');
    if (!/^https:\/\/[^\s]{10,800}$/.test(endpoint)) return null;
    const k = sub.keys || {};
    if (typeof k.p256dh !== 'string' || typeof k.auth !== 'string' || k.p256dh.length > 200 || k.auth.length > 100) return null;
    return { endpoint, keys: { p256dh: k.p256dh, auth: k.auth } };
  }
  function subscribe(room, slot, raw, now) {
    const sub = clean(raw); if (!sub) return false;
    room.push = room.push || { a: [], b: [] };
    for (const s of ['a', 'b']) room.push[s] = (room.push[s] || []).filter((x) => x.endpoint !== sub.endpoint);
    room.push[slot].push({ ...sub, at: now });
    if (room.push[slot].length > 5) room.push[slot].splice(0, room.push[slot].length - 5); // a few phones/browsers each
    return true;
  }
  function unsubscribe(room, slot, endpoint) {
    if (!room.push || !room.push[slot]) return;
    room.push[slot] = room.push[slot].filter((x) => x.endpoint !== endpoint);
  }
  const has = (room, slot) => !!(room.push && room.push[slot] && room.push[slot].length);

  // returns a promise; drops subscriptions the push service says are gone (404/410)
  async function notify(room, slot, payload, onChange) {
    if (!enabled || !has(room, slot)) return 0;
    const body = JSON.stringify(payload);
    let sent = 0, dropped = false;
    await Promise.all(room.push[slot].slice().map(async (sub) => {
      try { await sender({ endpoint: sub.endpoint, keys: sub.keys }, body); sent++; }
      catch (e) {
        const code = e && e.statusCode;
        if (code === 404 || code === 410) { unsubscribe(room, slot, sub.endpoint); dropped = true; }
        else console.error('push failed', code || (e && e.message));
      }
    }));
    if (dropped && onChange) onChange();
    return sent;
  }
  return { enabled, publicKey: enabled ? pub : null, subscribe, unsubscribe, notify, has };
}

module.exports = { createPush };
