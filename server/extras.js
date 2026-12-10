'use strict';
// Cozy extras: surprise button, shared pet, love notes, watch/listen list, per-person themes.
// Same pattern as the games: state on the room, rules here, *View() hides what the other phone must not see.
const other = (s) => (s === 'a' ? 'b' : 'a');
const clamp = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
const clampMulti = (s, n) => String(s == null ? '' : s).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ---------- surprise ----------
const SURPRISES = [
  ['💌', 'Just a reminder: you are my favourite person.'], ['🌷', 'You make ordinary days feel like a holiday.'],
  ['🧸', 'Sending you the biggest long-distance hug.'], ['✨', 'You are cuter than you think. Fact.'],
  ['🍫', 'If I could, I would bring you your favourite snack right now.'], ['🌙', 'Thinking about you under the same moon.'],
  ['☕', 'Wish we were sharing a warm drink together right now.'], ['😘', 'Here is a surprise kiss. Catch it!'],
  ['🌈', 'You make my whole day brighter.'], ['🎶', 'Our song is playing in my head again.'],
  ['💞', 'Counting down the days until I see you.'], ['🦋', 'You still give me butterflies.'],
  ['🍓', 'You are sweeter than strawberries.'], ['🫶', 'I am so proud of you.'], ['🐻', 'Bear hug incoming!'],
  ['🌻', 'You are my sunshine, even on cloudy days.'], ['🥰', 'I smiled just thinking about you.'],
  ['🏡', 'Home is wherever you are.'], ['⭐', 'You are my favourite notification.'], ['💗', 'Love you more than yesterday.'],
];
const ANIMS = ['hearts', 'kisses', 'sparkles', 'flowers'];
function surprise(room, slot) {
  room.surprises = room.surprises || { a: [], b: [] };
  const [e, text] = pick(SURPRISES);
  const s = { e, text, anim: pick(ANIMS), at: Date.now(), from: slot };
  const q = room.surprises[other(slot)]; q.push(s); if (q.length > 20) q.shift();
  room.surpriseCount = room.surpriseCount || { a: 0, b: 0 }; room.surpriseCount[slot]++;
  return s;
}

// ---------- virtual pet ----------
const PET_KINDS = ['🐱', '🐶', '🐰', '🐻', '🐼', '🦊', '🐧', '🐹', '🐥', '🐲'];
const DECAY = { food: 4, fun: 5, love: 3 }; // points lost per hour
function newPet() { return { name: '', kind: null, food: 80, fun: 80, love: 80, xp: 0, born: null, last: Date.now(), acts: { a: 0, b: 0 }, log: [], cd: {} }; }
function petTick(p, now) {
  const hrs = Math.max(0, (now - (p.last || now)) / 3600e3);
  for (const k of Object.keys(DECAY)) p[k] = Math.max(0, p[k] - DECAY[k] * hrs);
  p.last = now;
}
const PET_ACTS = {
  feed: { stat: 'food', amt: 25, fun: 3, love: 2, xp: 5, cd: 20e3, say: ['nom nom 🍪', 'yummy!', 'so full 🥰'], items: ['🍪', '🍓', '🍙', '🥕', '🍰', '🐟'] },
  play: { stat: 'fun', amt: 25, food: -4, love: 3, xp: 6, cd: 20e3, say: ['wheee!', 'again! again!', 'best day ever 🎈'], items: ['⚽', '🧶', '🎈', '🪀', '🎾'] },
  cuddle: { stat: 'love', amt: 25, fun: 2, xp: 4, cd: 15e3, say: ['purr… 💞', 'so cozy', 'love you both!'], items: ['💗', '🤗', '💕'] },
};
function petMood(p) {
  const h = Math.round((p.food + p.fun + p.love) / 3);
  const face = h >= 80 ? 'ecstatic' : h >= 60 ? 'happy' : h >= 40 ? 'okay' : h >= 20 ? 'sad' : 'miserable';
  return { happiness: h, mood: face };
}
function pet(room, slot, msg, now) {
  const p = room.pet || (room.pet = newPet());
  petTick(p, now);
  if (msg.t === 'pet.adopt') {
    if (p.kind) return 'You already have a pet';
    if (!PET_KINDS.includes(msg.kind)) return 'Pick a pet';
    p.kind = msg.kind; p.name = clamp(msg.name, 20) || 'Bean'; p.born = now; p.food = p.fun = p.love = 80; p.last = now;
    p.log.unshift({ slot, text: 'adopted ' + p.name, at: now }); return null;
  }
  if (!p.kind) return 'Adopt a pet first';
  if (msg.t === 'pet.rename') { const n = clamp(msg.name, 20); if (!n) return 'Type a name'; p.name = n; return null; }
  const a = PET_ACTS[msg.t.split('.')[1]];
  if (!a) return 'Unknown action';
  const key = msg.t + ':' + slot;
  if (p.cd[key] && now - p.cd[key] < a.cd) return p.name + ' needs a moment. Try again in a few seconds 💤';
  if (msg.t === 'pet.feed' && p.food >= 98) return p.name + ' is too full right now 😋';
  p.cd[key] = now;
  p[a.stat] = Math.min(100, p[a.stat] + a.amt);
  for (const k of ['food', 'fun', 'love']) if (k !== a.stat && a[k]) p[k] = Math.max(0, Math.min(100, p[k] + a[k]));
  p.xp += a.xp; p.acts[slot] = (p.acts[slot] || 0) + 1;
  p.lastAct = { slot, act: msg.t.split('.')[1], item: pick(a.items), say: pick(a.say), at: now };
  p.log.unshift({ slot, text: msg.t.split('.')[1], at: now }); if (p.log.length > 12) p.log.length = 12;
  return null;
}
function petView(room, now) {
  const p = room.pet || (room.pet = newPet());
  const c = { ...p, food: p.food, fun: p.fun, love: p.love }; petTick(c, now);
  const level = 1 + Math.floor(Math.sqrt(c.xp / 20));
  return {
    adopted: !!c.kind, kind: c.kind, name: c.name, food: Math.round(c.food), fun: Math.round(c.fun), love: Math.round(c.love),
    xp: c.xp, level, nextAt: 20 * level * level, ...petMood(c), acts: c.acts, lastAct: c.lastAct || null, log: c.log, born: c.born, kinds: PET_KINDS,
  };
}

// ---------- love notes ----------
const NOTE_COLORS = ['pink', 'peach', 'lilac', 'mint', 'sky'];
function notes(room, slot, msg, now) {
  room.notes = room.notes || [];
  if (msg.t === 'note.send') {
    const text = clampMulti(msg.text, 1000); if (!text) return 'Write something sweet first';
    let openAt = null;
    if (msg.openAt != null) {
      openAt = Number(msg.openAt);
      if (!Number.isFinite(openAt) || openAt <= now) openAt = null;
      else if (openAt > now + 366 * 86400e3) return 'Pick a date within a year';
    }
    const mine = room.notes.filter((n) => n.from === slot && !n.opened).length;
    if (mine >= 100) return 'Your partner has lots of unopened notes already 💌';
    room.nextNoteId = (room.nextNoteId || 0) + 1;
    room.notes.push({ id: room.nextNoteId, from: slot, text, at: now, openAt, opened: null, color: NOTE_COLORS.includes(msg.color) ? msg.color : 'pink' });
    if (room.notes.length > 400) room.notes.splice(0, room.notes.length - 400);
    return null;
  }
  if (msg.t === 'note.open') {
    const n = room.notes.find((x) => x.id === (msg.id | 0));
    if (!n || n.from === slot) return 'That note is not for you';
    if (n.openAt && n.openAt > now) return 'Not yet! This one opens later ⏳';
    if (!n.opened) n.opened = now; return null;
  }
  if (msg.t === 'note.delete') {
    const i = room.notes.findIndex((x) => x.id === (msg.id | 0) && x.from === slot && !x.opened);
    if (i < 0) return 'You can only take back notes that are not opened yet';
    room.notes.splice(i, 1); return null;
  }
  return 'Unknown action';
}
function notesView(room, slot, now) {
  const all = room.notes || [];
  const inbox = all.filter((n) => n.from !== slot).map((n) => {
    const locked = !!(n.openAt && n.openAt > now);
    // text is only sent once the note is opened by you
    return { id: n.id, at: n.at, openAt: n.openAt, locked, opened: n.opened, color: n.color, text: n.opened ? n.text : null };
  }).reverse();
  const sent = all.filter((n) => n.from === slot).map((n) => ({ id: n.id, at: n.at, openAt: n.openAt, opened: n.opened, color: n.color, text: n.text })).reverse();
  return { inbox, sent, unread: inbox.filter((n) => !n.opened && !n.locked).length, waiting: inbox.filter((n) => n.locked).length };
}

// ---------- watch / listen together ----------
function parseLink(raw) {
  let u; try { u = new URL(String(raw || '').trim()); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^www\.|^m\.|^music\./, '');
  let embed = null, kind = 'link', src = host;
  if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    let id = host === 'youtu.be' ? u.pathname.slice(1) : u.searchParams.get('v');
    const m = u.pathname.match(/^\/(shorts|embed|live)\/([\w-]{6,20})/); if (m) id = m[2];
    if (id && /^[\w-]{6,20}$/.test(id)) { embed = 'https://www.youtube-nocookie.com/embed/' + id; kind = 'video'; src = 'YouTube'; }
  } else if (host === 'open.spotify.com') {
    const m = u.pathname.match(/^\/(?:intl-[a-z]+\/)?(track|album|playlist|episode|show)\/([A-Za-z0-9]{10,40})/);
    if (m) { embed = 'https://open.spotify.com/embed/' + m[1] + '/' + m[2]; kind = 'music'; src = 'Spotify'; }
  } else if (host === 'soundcloud.com') { kind = 'music'; src = 'SoundCloud'; }
  else if (host === 'twitch.tv' || host === 'netflix.com' || host === 'vimeo.com' || host === 'tiktok.com' || host === 'disneyplus.com' || host === 'hulu.com') kind = 'video';
  else if (host === 'music.apple.com' || host === 'deezer.com' || host === 'tidal.com') kind = 'music';
  return { url: u.toString().slice(0, 500), embed, kind, src };
}
function watch(room, slot, msg, now) {
  const w = room.watch || (room.watch = { items: [], nextId: 0, now: null, countdown: null });
  if (msg.t === 'watch.add') {
    const link = parseLink(msg.url); if (!link) return 'That doesn’t look like a link (it should start with https://)';
    if (w.items.length >= 100) return 'The list is full. Remove a few first';
    w.nextId++; w.items.push({ id: w.nextId, ...link, title: clamp(msg.title, 80) || null, by: slot, at: now, done: false });
    return null;
  }
  const it = w.items.find((x) => x.id === (msg.id | 0));
  if (msg.t === 'watch.remove') { if (!it) return 'Not found'; w.items = w.items.filter((x) => x !== it); if (w.now === it.id) w.now = null; return null; }
  if (msg.t === 'watch.done') { if (!it) return 'Not found'; it.done = !it.done; return null; }
  if (msg.t === 'watch.play') {
    if (!it) return 'Not found';
    // a shared "now playing" + 3-2-1 countdown so you can both press play at the same moment
    w.now = it.id; w.countdown = { id: it.id, at: now + 3500, by: slot }; return null;
  }
  if (msg.t === 'watch.stop') { w.now = null; w.countdown = null; return null; }
  return 'Unknown action';
}

// ---------- themes (per person) ----------
const THEMES = ['cozy', 'holiday', 'rose', 'ocean', 'lavender', 'mint'];
function setTheme(room, slot, msg) {
  if (!THEMES.includes(msg.theme)) return 'Pick a theme';
  room.members[slot].theme = msg.theme; return null;
}

function handle(room, slot, msg, now) {
  const k = msg.t.split('.')[0];
  if (k === 'pet') return pet(room, slot, msg, now);
  if (k === 'note') return notes(room, slot, msg, now);
  if (k === 'watch') return watch(room, slot, msg, now);
  if (k === 'theme') return setTheme(room, slot, msg);
  if (msg.t === 'surprise') { surprise(room, slot); return null; }
  if (msg.t === 'surprise.seen') { if (room.surprises) room.surprises[slot] = []; return null; }
  return undefined;
}
const PREFIX = { pet: 1, note: 1, watch: 1, theme: 1, surprise: 1 };
function views(room, slot, now) {
  const w = room.watch || { items: [], now: null, countdown: null };
  return {
    pet: petView(room, now),
    notes: notesView(room, slot, now),
    watch: { items: w.items, now: w.now, countdown: w.countdown && w.countdown.at > now - 4000 ? w.countdown : null },
    surprises: (room.surprises && room.surprises[slot]) || [],
    surpriseCount: room.surpriseCount || { a: 0, b: 0 },
    theme: room.members[slot].theme || 'cozy',
  };
}

module.exports = { handle, views, PREFIX, parseLink, THEMES, PET_KINDS, SURPRISES, petTick, petView };
