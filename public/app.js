'use strict';
(() => {
  // ---------- tiny helpers ----------
  const EMOJIS = ['🌸','🦊','🐻','🐱','🐶','🐰','🐼','🦋','🌙','⭐','🍓','🍑','🍒','🌻','🐙','🦄','🐸','🍄','🌈','🔥','🐧','🦉','🫧','🍉'];
  const COLORS = ['#ff8a7a','#ffb36b','#f4d35e','#8fd694','#6fd3d0','#7fb5ff','#b79cff','#ff8fc7'];
  const VIEWS = ['home', 'games', 'stats', 'pet', 'notes', 'watch', 'daily', 'wyr', 'q21', 'ttt', 'c4', 'rps', 'chat', 'wd', 'hm', 'mm', 'bs', 'db', 'ck', 'dg', 'tv', 'td', 'ml', 'er', 'uno', 'tt', 'bingo', 'cards', 'profile'];
  const GAME_VIEWS = ['wyr', 'q21', 'ttt', 'c4', 'rps', 'wd', 'hm', 'mm', 'bs', 'db', 'ck', 'dg', 'tv', 'td', 'ml', 'er', 'uno', 'tt', 'bingo'];

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el[k] = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    const add = (c) => {
      if (c == null || c === false) return;
      if (Array.isArray(c)) return c.forEach(add);
      el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    };
    kids.forEach(add);
    return el;
  }
  const $ = (id) => document.getElementById(id);
  const ls = {
    get(k, d) { try { const v = localStorage.getItem('ourroom.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('ourroom.' + k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem('ourroom.' + k); } catch {} },
  };

  // ---------- time zone ----------
  // Your own choice ('auto' = this device's zone). The server copy wins; localStorage covers the moments before the room loads.
  const T = window.OurTime;
  const tzPref = () => (S.room && S.room.me && S.room.me.tz) || ls.get('tz', 'auto');

  // ---------- state ----------
  const S = {
    conn: 'connecting', room: null, session: ls.get('session', null),
    profile: ls.get('profile', { name: '', emoji: EMOJIS[0], color: COLORS[0] }),
    joinCode: '', resuming: false, notice: '', draft: {}, sheet: null, skew: 0, installEvt: null, tries: 0, busy: false,
    chat: { messages: [], hasMore: false, loaded: false, loading: false, prepend: false, stickBottom: false },
    partnerTyping: false, transfer: null, moveOpen: false, moveErr: '',
    outbox: ls.get('outbox', []), replyTo: null, menu: null, search: null, pushLocal: null, update: false, picker: null, pinsOpen: false,
  };
  // last known room + recent chat, so the app paints instantly while the free server wakes up
  { const c = ls.get('roomCache', null); if (S.session && c && c.code === S.session.code) { S.room = c; S.stale = true; }
    const cc = ls.get('chatCache', null); if (S.session && cc && cc.code === S.session.code && Array.isArray(cc.messages)) S.chat.messages = sortChat(cc.messages); }
  let cacheT = null;
  function saveCaches() {
    clearTimeout(cacheT);
    cacheT = setTimeout(() => {
      if (!S.session || !S.room) return;
      ls.set('roomCache', S.room);
      ls.set('chatCache', { code: S.session.code, messages: S.chat.messages.filter((m) => m.id && !m.pending).slice(-40) });
    }, 600);
  }
  const clearCaches = () => { ls.del('roomCache'); ls.del('chatCache'); ls.del('outbox'); S.outbox = []; };
  const qp = new URLSearchParams(location.search);
  if (qp.get('join')) S.joinCode = qp.get('join').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (S.joinCode) S.draft['w-code'] = S.joinCode;
  if (S.session) S.resuming = true;
  const view = () => { const v = location.hash.slice(1); return VIEWS.includes(v) ? v : 'home'; };
  const emptyChat = () => ({ messages: [], hasMore: false, loaded: false, loading: false, prepend: false, stickBottom: false });
  const lastId = () => { const m = S.chat.messages; for (let i = m.length - 1; i >= 0; i--) if (m[i].id) return m[i].id; return 0; };
  // chat stays in id order (pending "sending…" bubbles last); a reload of the newest page must never
  // put already-loaded older messages after the newest ones
  function sortChat(list) {
    const ids = new Set(), out = [], pend = [];
    for (const x of list || []) { if (!x) continue; if (x.id) { if (!ids.has(x.id)) { ids.add(x.id); out.push(x); } } else if (x.pending) pend.push(x); }
    out.sort((a, b) => a.id - b.id);
    return out.concat(pend);
  }
  function mergeChat(live, page) {
    const fresh = new Map(page.filter((x) => x && x.id).map((x) => [x.id, x]));
    const kept = live.filter((x) => !(x && x.id && fresh.has(x.id))); // the server copy wins (reactions, unsend)
    return sortChat([...page, ...kept]);
  }
  function enterChat() {
    if (!S.chat) S.chat = emptyChat();
    if (!S.chat.loaded && !S.chat.loading) { S.chat.loading = true; if (!chatListEl()) S.chat.stickBottom = true; tx({ t: 'chat.load' }); }
    tx({ t: 'chat.seen', upTo: lastId() });
  }
  function leaveChat() { tx({ t: 'chat.away' }); stopTyping(); S.menu = null; S.search = null; S.picker = null; S.pinsOpen = false; }
  // tell the partner we're typing: one "on" per 2s while keys are pressed, "off" 3s after the last key, on send or on leaving
  const TY = { on: false, lastSent: 0, idle: null };
  function typing(on) {
    if (on) {
      const t = Date.now();
      if (!TY.on || t - TY.lastSent > 2000) { tx({ t: 'chat.typing', on: true }); TY.lastSent = t; TY.on = true; }
      clearTimeout(TY.idle); TY.idle = setTimeout(() => typing(false), 3000);
    } else {
      clearTimeout(TY.idle);
      if (TY.on) { TY.on = false; tx({ t: 'chat.typing', on: false }); }
    }
  }
  function stopTyping() { typing(false); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') stopTyping(); tx({ t: 'vis', on: document.visibilityState === 'visible' }); });
  const go = (v) => {
    const from = view();
    if (S.mini && !MINI_VIEWS().includes(v)) { S.mini = false; if (v !== 'chat') leaveChat(); }
    if (v === 'chat' && from !== 'chat') enterChat();
    if (v !== 'chat' && from === 'chat') leaveChat();
    if (v === 'home') { history.replaceState(null, '', location.pathname); render(); }
    else location.hash = v;
  };
  let lastView = view();
  window.addEventListener('hashchange', () => {
    if (lastView === 'chat' && view() !== 'chat') { tx({ t: 'chat.away' }); stopTyping(); } // phone's back button
    if (S.mini && !MINI_VIEWS().includes(view())) { S.mini = false; if (view() !== 'chat') { tx({ t: 'chat.away' }); stopTyping(); } }
    if (view() === 'chat' && lastView !== 'chat') enterChat();
    if (view() === 'profile' && lastView !== 'profile') profOpen();
    lastView = view(); render();
  });

  // ---------- connection ----------
  let ws = null, retry = null, beat = null, lastMsg = 0;
  function connect() {
    clearTimeout(retry);
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
    S.conn = S.tries > 0 ? 'offline' : 'connecting';
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    try { ws = new WebSocket(proto + location.host + '/ws'); } catch { return scheduleRetry(); }
    const mine = ws;
    ws.onopen = () => {
      if (S.lostAt && Date.now() - S.lostAt > 2500 && S.room) toast('Back online ✓');
      S.lostAt = 0;
      S.conn = 'online'; S.tries = 0; lastMsg = Date.now();
      if (S.session) { S.resuming = true; tx({ t: 'resume', code: S.session.code, token: S.session.token, hidden: document.visibilityState !== 'visible' }); if (view() === 'chat' || S.mini) { S.chat.loaded = false; S.chat.loading = false; enterChat(); } }
      render();
    };
    ws.onmessage = (e) => { lastMsg = Date.now(); let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
    ws.onclose = () => { if (mine !== ws) return; if (S.conn === 'online') S.lostAt = Date.now(); S.conn = 'offline'; S.partnerTyping = false; TY.on = false; S.tries++; scheduleRetry(); render(); };
    ws.onerror = () => {};
    clearInterval(beat);
    beat = setInterval(() => {
      if (!ws || ws.readyState !== 1) return;
      if (Date.now() - lastMsg > 55000) { try { ws.close(); } catch {} return; }
      tx({ t: 'ping' });
    }, 20000);
  }
  function scheduleRetry() { clearTimeout(retry); retry = setTimeout(connect, Math.min(800 * 2 ** Math.min(S.tries, 3), 6000)); }
  function tx(o) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; }
  function act(o) { if (!tx(o)) toast('Reconnecting… try again in a second'); }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (!ws || ws.readyState > 1) { S.tries = 0; connect(); } else tx({ t: 'sync' });
    checkHearts();
  });
  window.addEventListener('online', () => { S.tries = 0; connect(); render(); });
  window.addEventListener('offline', () => render());
  setInterval(() => { if (document.visibilityState === 'visible') { tx({ t: 'sync' }); } }, 5 * 60 * 1000);
  setInterval(() => { if (document.visibilityState === 'visible' && S.room) render(); }, 30000);

  function onMsg(m) {
    if (m.t === 'joined') {
      S.session = { code: m.code, token: m.token }; ls.set('session', S.session); S.busy = false; S.notice = '';
      S.moveOpen = false; S.moveErr = ''; S.draft['w-transfer'] = '';
    } else if (m.t === 'transfer_code') {
      S.transfer = { code: m.transferCode, until: Date.now() + (m.expiresInSec || 600) * 1000, forPartner: !!m.forPartner, targetName: m.targetName || '' }; render();
    } else if (m.t === 'room') {
      S.resuming = false; S.busy = false; S.skew = m.room.serverTime - Date.now();
      const first = S.stale || !S.room; S.stale = false;
      S.room = m.room; if (m.room.theme) applyTheme(m.room.theme);
      if (m.room.me && m.room.me.tz && m.room.me.tz !== ls.get('tz', 'auto')) ls.set('tz', m.room.me.tz); // your choice follows you to every phone
      if (first) { flushOutbox(); if (view() === 'profile') profOpen(); }
      syncPush(); saveCaches(); render(); checkHearts();
    } else if (m.t === 'chat') {
      const live = S.chat.messages;
      // a reload of the newest page (reconnect, resume, server waking) while older pages are already loaded:
      // those older messages stay above it, and "has more" keeps describing what is above the oldest loaded one
      const reloadedNewest = !m.prepend && m.messages.length && live.some((x) => x.id && x.id < m.messages[0].id);
      const wasHasMore = S.chat.hasMore;
      if (m.prepend) S.chat.prepend = true;
      S.chat.messages = mergeChat(live.filter((x) => !x.pending || S.outbox.some((o) => o.cid === x.cid)), m.messages);
      S.chat.hasMore = reloadedNewest ? wasHasMore : m.hasMore; S.chat.loaded = true; S.chat.loading = false;
      if (S.chat.jump) continueJump();
      if (view() === 'chat' || S.mini) tx({ t: 'chat.seen', upTo: lastId() });
      saveCaches(); render();
    } else if (m.t === 'chat.msg') {
      if (m.message.cid) { S.outbox = S.outbox.filter((o) => o.cid !== m.message.cid); ls.set('outbox', S.outbox); S.chat.messages = S.chat.messages.filter((x) => x.cid !== m.message.cid || !x.pending); }
      if (!S.chat.messages.some((x) => x.id === m.message.id)) S.chat.messages = sortChat([...S.chat.messages, m.message]);
      if ((view() === 'chat' || S.mini) && document.visibilityState === 'visible') { tx({ t: 'chat.seen', upTo: m.message.id }); S.chat.stickBottom = true; }
      saveCaches(); render();
    } else if (m.t === 'chat.upd') {
      const u = m.message;
      S.chat.messages = S.chat.messages.map((x) => (x.id === u.id ? u : (u.del && x.re && x.re.id === u.id ? { ...x, re: { id: u.id, slot: x.re.slot, del: true } } : x)));
      if (u.del && S.replyTo && S.replyTo.id === u.id) S.replyTo = null;
      if (S.search && S.search.results) S.search.results = S.search.results.filter((x) => !(u.del && x.id === u.id));
      saveCaches(); render();
    } else if (m.t === 'chat.found') {
      if (S.search && (S.search.kind || null) === (m.kind || null) && (m.kind || S.search.q.trim() === m.q)) { S.search.results = m.results; S.search.loading = false; render(); }
    } else if (m.t === 'prof.stats') {
      S.profStats = m; render();
    } else if (m.t === 'typing') {
      S.partnerTyping = !!m.on; render();
    } else if (m.t === 'gone') {
      S.partnerTyping = false;
      S.session = null; ls.del('session'); S.room = null; S.resuming = false; S.stale = false; S.chat = emptyChat(); clearCaches();
      S.notice = 'That room is not available any more. You can start a fresh one.'; render();
    } else if (m.t === 'char.got') {
      S.crate = { item: m.item, n: Date.now(), left: S.room && S.room.chars ? S.room.chars.crates - 1 : 0 }; render();
    } else if (m.t === 'cards.got') {
      if (S.room && S.room.cards) { if (m.card.free) S.room.cards.freeReady = false; else S.room.cards.pulls = Math.max(0, S.room.cards.pulls - 1); }
      S.reveal = { card: m.card, n: Date.now() }; render();
    } else if (m.t === 'cards.gift') {
      const a = AN.BY_ID[m.id]; if (a && S.room) { floatHearts(8, '🎴'); toast(S.room.partner.name + ' gifted you a ' + a.name + ' card 💝'); tx({ t: 'cards.giftseen' }); }
    } else if (m.t === 'err') {
      S.busy = false; if (S.reveal && S.reveal.waiting) S.reveal = null; if (S.crate && S.crate.waiting) S.crate = null;
      if (S.moveOpen && !S.session && /transfer code/.test(m.msg || '')) S.moveErr = m.msg;
      toast(m.msg); render();
    }
  }

  // ---------- small UI bits ----------
  let toastT = null;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
  function floatHearts(n, emoji) {
    const layer = $('layer');
    for (let i = 0; i < n; i++) {
      const s = h('span', { class: 'fl' }, emoji || ['💗', '💖', '💞', '💕'][i % 4]);
      s.style.left = (8 + Math.random() * 84) + '%'; s.style.setProperty('--rot', (Math.random() * 60 - 30) + 'deg');
      s.style.animationDelay = (i * 0.12) + 's';
      layer.appendChild(s); setTimeout(() => s.remove(), 3600);
    }
  }
  let shownUnseen = 0;
  function checkHearts() {
    const r = S.room; if (!r || document.visibilityState !== 'visible') return;
    const n = r.hearts.unseen;
    if (n > 0 && n !== shownUnseen) {
      shownUnseen = n;
      floatHearts(Math.min(n * 3, 18));
      toast(r.partner.name + (n === 1 ? ' is thinking of you 💗' : ' sent you ' + n + ' hearts 💗'));
      if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
      tx({ t: 'heart.seen' });
    } else if (n === 0) shownUnseen = 0;
  }
  function ago(ts) {
    const s = Math.max(0, Math.round((Date.now() + S.skew - ts) / 1000));
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) { const x = Math.round(s / 3600); return x + (x === 1 ? ' hour ago' : ' hours ago'); }
    const d = Math.round(s / 86400); return d + (d === 1 ? ' day ago' : ' days ago');
  }
  // 'Last seen': relative for the last day, then the real date and time in your time zone
  function seenAt(ts) { return (Date.now() + S.skew - T.toMs(ts)) < 86400000 ? ago(ts) : T.fmtChatTime(ts, Date.now() + S.skew, tzPref()).replace(/^Yesterday · /, 'yesterday at ').replace(/ · /, ' at '); }
  // profile picture if they have one (loaded with the room's secret headers), otherwise their emoji
  function picOf(p) { return p && p.pic ? mediaUrl(p.pic) : null; }
  const avatar = (p, cls) => { const u = picOf(p); return h('div', { class: 'av ' + (cls || '') + (u ? ' haspic' : ''), style: '--c:' + p.color }, u ? h('img', { src: u, alt: p.name, draggable: 'false' }) : p.emoji, p.online === undefined ? null : h('i', { class: 'dot' + (p.online ? ' on' : '') })); };
  // tiny round face for next to a name
  const face = (p) => { const u = picOf(p); return u ? h('img', { class: 'face', src: u, alt: '' }) : h('span', { class: 'face e' }, p.emoji); };
  const nameTag = (p) => [face(p), ' ', p.name];
  const back = (title, to) => h('div', { class: 'top' }, h('button', { class: 'iconbtn', 'aria-label': 'Back', onclick: () => go(to || (GAME_VIEWS.includes(view()) ? 'games' : 'home')) }, '←'), h('div', { class: 'title' }, title));
  function field(id, o) {
    const el = h(o.multiline ? 'textarea' : 'input', {
      id, type: o.multiline ? null : 'text', placeholder: o.placeholder || '', maxlength: o.max || 100,
      autocomplete: 'off', autocapitalize: o.caps || 'sentences', enterkeyhint: o.enter || null, class: o.cls || null,
      oninput: (e) => { const v = e.target.value; S.draft[id] = v; if (o.persist) ls.set(o.persist, v); if (o.oninput) o.oninput(v); },
      onkeydown: (e) => { if (e.key === 'Enter' && o.onEnter && (!o.multiline || !e.shiftKey)) { e.preventDefault(); o.onEnter(); } },
    });
    el.value = S.draft[id] != null ? S.draft[id] : (o.persist ? ls.get(o.persist, '') : '');
    return el;
  }
  const draft = (id) => (S.draft[id] || '').trim();
  const clearDraft = (id, persist) => { S.draft[id] = ''; if (persist) ls.del(persist); };

  // ---------- profile form ----------
  function profileForm(prefix) {
    const p = S.profile;
    return h('div', { class: 'stack' },
      h('div', null, h('label', { class: 'lbl' }, 'Your name'),
        field(prefix + '-name', { placeholder: 'What should they call you?', max: 20, oninput: (v) => { S.profile.name = v; } })),
      h('div', null, h('label', { class: 'lbl' }, 'Your emoji'),
        h('div', { class: 'picker' }, EMOJIS.map((e) => h('button', { class: e === p.emoji ? 'sel' : '', onclick: () => { S.profile.emoji = e; render(); } }, e)))),
      h('div', null, h('label', { class: 'lbl' }, 'Your colour'),
        h('div', { class: 'colors' }, COLORS.map((c) => h('button', { class: c === p.color ? 'sel' : '', style: '--c:' + c, 'aria-label': 'colour ' + c, onclick: () => { S.profile.color = c; render(); } })))));
  }
  function prof() {
    const name = (S.draft['w-name'] || S.profile.name || '').trim();
    return { name, emoji: S.profile.emoji, color: S.profile.color };
  }

  // ---------- screens ----------
  function loading(msg, sub) { return h('div', { class: 'stack center', style: 'padding-top:30vh' }, h('div', { class: 'spin' }), h('p', null, msg), sub ? h('p', { class: 'muted small' }, sub) : null); }

  function welcome() {
    const joining = !!S.joinCode;
    const create = () => {
      const p = prof(); if (!p.name) return toast('Add your name first 🙂');
      ls.set('profile', S.profile); S.busy = true; render(); act({ t: 'create', ...p });
    };
    const join = () => {
      const p = prof(); if (!p.name) return toast('Add your name first 🙂');
      const code = (S.draft['w-code'] || S.joinCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length < 6) return toast('The code has 6 letters or numbers');
      ls.set('profile', S.profile); S.busy = true; render(); act({ t: 'join', code, ...p });
    };
    return h('div', { class: 'stack' },
      h('div', { class: 'hello' }, '💞'),
      h('div', { class: 'center' }, h('h1', null, 'Our Room'), h('p', { class: 'muted' }, 'A cozy little room for two, however far apart.')),
      S.notice ? h('p', { class: 'err' }, S.notice) : null,
      h('div', { class: 'card stack' }, profileForm('w')),
      joining ? h('div', { class: 'banner warm' }, 'Someone invited you to a room 💌') : null,
      h('div', { class: 'card stack' },
        h('h2', null, 'Join my person'),
        field('w-code', { placeholder: 'ABC123', max: 6, caps: 'characters', cls: 'code-input', enter: 'go', onEnter: join, oninput: (v) => { S.draft['w-code'] = v.toUpperCase(); } }),
        h('button', { class: 'btn ' + (joining ? 'primary' : ''), disabled: S.busy, onclick: join }, 'Join room')),
      h('div', { class: 'or' }, 'or'),
      h('button', { class: 'btn ' + (joining ? '' : 'primary'), disabled: S.busy, onclick: create }, '✨ Create a new room'),
      moveSection(),
      h('p', { class: 'muted small center' }, 'Private. No ads, no tracking. Just the two of you.'));
  }

  // sign into your existing spot from another device or the installed app, with a one-time code from Settings
  function moveSection() {
    if (!S.moveOpen) return h('button', { class: 'btn ghost', onclick: () => { S.moveOpen = true; S.moveErr = ''; render(); setTimeout(() => { const el = $('w-transfer'); if (el) el.focus(); }, 50); } }, 'Already in a room? Move to this app');
    const claim = () => {
      const tc = (S.draft['w-transfer'] || '').toUpperCase().replace(/[\s-]/g, '');
      if (tc.length !== 6) { S.moveErr = 'The transfer code has 6 letters or numbers'; return render(); }
      S.moveErr = ''; S.busy = true; render(); act({ t: 'claim_transfer', transferCode: tc, hidden: document.visibilityState !== 'visible' });
    };
    return h('div', { class: 'card stack' },
      h('h2', null, '📲 Move to this app'),
      h('p', { class: 'muted small' }, 'Already signed in somewhere else (like your browser)? Open Settings there, tap “Get transfer code”, and type that code here. Your chat and cards come with you.'),
      field('w-transfer', { placeholder: 'ABC123', max: 10, caps: 'characters', cls: 'code-input', enter: 'go', onEnter: claim, oninput: (v) => { S.draft['w-transfer'] = v.toUpperCase(); if (S.moveErr) S.moveErr = ''; } }),
      S.moveErr ? h('p', { class: 'err' }, S.moveErr) : null,
      h('button', { class: 'btn primary', disabled: S.busy, onclick: claim }, 'Move into my room'),
      h('button', { class: 'btn ghost', onclick: () => { S.moveOpen = false; S.moveErr = ''; render(); } }, 'Back'));
  }

  const inviteUrl = (code) => location.origin + '/?join=' + code;
  async function share(code) {
    const text = 'Come join me in our room 💞 Open this link, or use the code ' + code;
    try {
      if (navigator.share) { await navigator.share({ title: 'Our Room', text, url: inviteUrl(code) }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    copy(text + '\n' + inviteUrl(code), 'Invite copied. Paste it in a message 💌');
  }
  async function copy(text, okMsg) {
    try { await navigator.clipboard.writeText(text); toast(okMsg || 'Copied'); }
    catch { window.prompt('Copy this:', text); }
  }

  function lobby(r) {
    return h('div', { class: 'stack' },
      topBar(r),
      h('div', { class: 'card stack center' },
        h('div', { style: 'font-size:54px' }, '💌'),
        h('h2', null, 'Invite your person'),
        h('p', { class: 'muted' }, 'Send them this code. When they join, your room opens.'),
        h('div', { class: 'codebox' }, [...r.code].map((c) => h('span', null, c))),
        h('button', { class: 'btn primary', onclick: () => share(r.code) }, '💞 Share invite'),
        h('button', { class: 'btn soft', onclick: () => copy(r.code, 'Code copied') }, 'Copy the code')),
      h('p', { class: 'wait' }, 'Waiting for them to join…'),
      h('p', { class: 'muted small center' }, 'You can close the app. We will drop you back into this room.'));
  }

  function topBar(r) {
    const p = r.partner;
    return h('div', { class: 'top' },
      h('div', { class: 'pair grow' },
        h('div', { style: 'display:flex' }, avatar(r.me), p ? h('div', { style: 'margin-left:-14px' }, avatar(p)) : null),
        h('div', { class: 'who' },
          h('b', null, p ? r.me.name + ' & ' + p.name : r.me.name + ' & …'),
          !p ? h('span', { class: 'muted small' }, 'Waiting for your person') : h('span', { class: 'presence' + (p.online ? ' on' : '') }, h('i'), p.online ? p.name + ' is here now' : p.name + ' was here ' + seenAt(p.lastSeen)))),
      h('button', { class: 'iconbtn', 'aria-label': 'Settings', onclick: () => { S.sheet = 'settings'; render(); } }, '⚙️'));
  }

  function home(r) {
    const d = r.daily; const p = r.partner;
    let dailyMsg, dailyBadge = null;
    if (d.both) dailyMsg = 'You both answered. Go see! 💞';
    else if (d.mine && !d.partnerLocked) dailyMsg = 'Locked in 🔒 Waiting for ' + p.name + '…';
    else if (!d.mine && d.partnerLocked) { dailyMsg = p.name + ' already locked in. Your turn! 💌'; dailyBadge = 'Your turn'; }
    else dailyMsg = 'One question a day. Answers stay hidden until you both lock in.';
    const turns = gameTiles(r).filter((t) => t.b).length;
    return h('div', { class: 'stack' },
      topBar(r),
      levelCard(r),
      h('button', { class: 'heart', onclick: sendHeart },
        h('span', { class: 'big pulse' }, '💗'),
        h('span', null, h('b', null, 'Thinking of you'), h('span', { class: 'muted small' }, 'Tap to send ' + p.name + ' a heart · ' + r.hearts.sent + ' sent, ' + r.hearts.received + ' received'))),
      h('button', { class: 'chat-entry', onclick: () => go('chat') },
        h('span', { class: 'e' }, '💬'),
        h('span', { class: 'grow' }, h('b', null, 'Chat'), h('span', { class: 'muted small' }, 'Just the two of you')),
        (r.chat && r.chat.unread) ? h('span', { class: 'badge' }, r.chat.unread > 99 ? '99+' : String(r.chat.unread)) : null,
        h('span', { class: 'chev' }, '›')),
      h('button', { class: 'hero', onclick: () => go('daily') },
        dailyBadge ? h('span', { class: 'badge' }, dailyBadge) : null,
        h('div', { class: 'row' }, h('span', { style: 'font-size:26px' }, '🌅'), h('b', null, 'Today’s question'),
          d.streak > 0 ? h('span', { class: 'streak' }, '🔥 ' + d.streak + (d.streak === 1 ? ' day' : ' days')) : null),
        h('div', { class: 'q' }, d.q),
        h('div', { class: 'muted small' }, dailyMsg)),
      streakCard(r),
      setupCard(r),
      h('button', { class: 'chat-entry games-entry', onclick: () => go('games') },
        h('span', { class: 'e' }, '🎮'),
        h('span', { class: 'grow' }, h('b', null, 'Games'), h('span', { class: 'muted small' }, turns ? turns + (turns === 1 ? ' game is' : ' games are') + ' waiting on you' : '15 games to play together')),
        turns ? h('span', { class: 'badge' }, String(turns)) : null,
        h('span', { class: 'chev' }, '›')),
      h('h2', null, 'Just us'),
      h('div', { class: 'grid2' }, cozyTiles(r).map((t) => h('button', { class: 'tile cozy-' + t.v, onclick: t.on || (() => go(t.v)) },
        t.b ? h('span', { class: 'badge' }, t.b) : (t.n ? h('span', { class: 'badge calm' }, 'New') : null), h('span', { class: 'e' }, t.e), h('b', null, t.t), h('span', { class: 'd' }, t.d)))),
      tabbar(r));
  }
  function streakCard(r) {
    const d = r.daily; const p = r.partner;
    const n = d.streak || 0, best = Math.max(d.bestStreak || 0, n);
    let sub;
    if (d.streakToday) sub = 'You both answered today ✓ See you tomorrow!';
    else if (d.mine && !d.partnerLocked) sub = 'Waiting for ' + p.name + ' to answer today';
    else if (!d.mine && d.partnerLocked) sub = p.name + ' answered. Your turn to keep it going!';
    else sub = n ? 'Answer today’s question together to keep it going' : 'Answer the daily question together to start one';
    return h('button', { class: 'streak-card' + (n ? ' lit' : ''), onclick: () => go('daily') },
      h('span', { class: 'flame' }, n ? '🔥' : '🕯️'),
      h('span', { class: 'grow' }, h('b', null, n ? n + '-day streak' : 'No streak yet'), h('span', { class: 'muted small' }, sub)),
      best > 1 ? h('span', { class: 'best' }, h('small', null, 'Best'), String(best)) : null);
  }
  // ----- install + notifications set-up -----
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSamsung = () => /SamsungBrowser/i.test(navigator.userAgent);
  const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const snoozed = (k) => Date.now() < ls.get('snooze.' + k, 0);
  const snooze = (k, days) => { ls.set('snooze.' + k, Date.now() + days * 86400e3); render(); };
  function setupCard(r) {
    if (!isStandalone() && !snoozed('install')) {
      return h('div', { class: 'setup-card' },
        h('div', { class: 'row' }, h('span', { class: 'e' }, '📲'), h('div', { class: 'grow' }, h('b', null, 'Add Our Room to your home screen'),
          h('span', { class: 'muted small' }, 'Opens like a real app, faster and full screen' + (isIOS() ? ', and it’s needed for notifications on iPhone.' : '. Notifications work best from there too.')))),
        h('div', { class: 'row' },
          S.installEvt ? h('button', { class: 'btn primary small', onclick: doInstall }, 'Install') : h('button', { class: 'btn primary small', onclick: () => { S.sheet = 'install'; render(); } }, 'Show me how'),
          h('button', { class: 'btn ghost small', onclick: () => snooze('install', 7) }, 'Not now')));
    }
    if (r.push && r.push.available && pushSupported() && S.pushLocal === false && !snoozed('push') && Notification.permission !== 'denied') {
      return h('div', { class: 'setup-card' },
        h('div', { class: 'row' }, h('span', { class: 'e' }, '🔔'), h('div', { class: 'grow' }, h('b', null, 'Know when ' + r.partner.name + ' messages you'),
          h('span', { class: 'muted small' }, 'Get a notification for messages, hearts, surprises and love notes, even when the app is closed.'))),
        h('div', { class: 'row' }, h('button', { class: 'btn primary small', onclick: enablePush }, 'Turn on'), h('button', { class: 'btn ghost small', onclick: () => snooze('push', 7) }, 'Not now')));
    }
    return null;
  }
  async function doInstall() {
    const e = S.installEvt; if (!e) { S.sheet = 'install'; render(); return; }
    e.prompt(); const c = await e.userChoice.catch(() => null); S.installEvt = null;
    if (c && c.outcome === 'accepted') toast('Installed 💞 Open it from your home screen');
    render();
  }
  function installSheet() {
    const close = () => { S.sheet = null; render(); };
    const step = (n, t) => h('div', { class: 'row step' }, h('span', { class: 'n' }, String(n)), h('span', null, t));
    let steps;
    if (isIOS()) steps = [step(1, 'Open this page in Safari'), step(2, 'Tap the Share button (the square with an arrow ↑)'), step(3, 'Scroll down and tap “Add to Home Screen”, then “Add”'), step(4, 'Open Our Room from your home screen and turn on notifications')];
    else if (isSamsung()) steps = [step(1, 'Tap the menu ☰ at the bottom right'), step(2, 'Tap “Add page to”, then “Home screen”'), step(3, 'Open Our Room from your home screen')];
    else steps = [step(1, 'Open this page in Chrome'), step(2, 'Tap ⋮ at the top right'), step(3, 'Tap “Install app” or “Add to Home screen”'), step(4, 'Open Our Room from your home screen')];
    return h('div', { class: 'sheet-bg', onclick: (e) => { if (e.target.classList.contains('sheet-bg')) close(); } },
      h('div', { class: 'sheet stack' },
        h('div', { class: 'row' }, h('h2', { class: 'grow' }, '📲 Add to home screen'), h('button', { class: 'iconbtn', onclick: close, 'aria-label': 'Close' }, '✕')),
        S.installEvt ? h('button', { class: 'btn primary', onclick: doInstall }, 'Install Our Room') : null,
        h('div', { class: 'stack', style: 'gap:10px' }, steps),
        h('p', { class: 'muted small' }, 'On Samsung and other Android phones, notifications work best once Our Room is on your home screen. On iPhone they only work from the home screen app.')));
  }
  // web push: the server only pushes when none of your phones has the app on screen
  const b64u = (s2) => { const p = '='.repeat((4 - (s2.length % 4)) % 4); const raw = atob((s2 + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...raw].map((c) => c.charCodeAt(0))); };
  async function swReg() { if (!('serviceWorker' in navigator)) return null; return navigator.serviceWorker.ready; }
  async function postPush(path, body) {
    const r = await fetch('/api/push/' + path, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j;
  }
  let pushChecked = false;
  async function syncPush() {
    if (!pushSupported()) { S.pushLocal = null; return; }
    if (pushChecked || !S.session) return;
    pushChecked = true;
    try {
      const reg = await swReg(); const sub = await reg.pushManager.getSubscription();
      S.pushLocal = !!(sub && Notification.permission === 'granted');
      // the server forgot this phone: quietly hand it the subscription again
      if (S.pushLocal && S.room && S.room.push && S.room.push.available && !S.room.push.on) await postPush('subscribe', { sub: sub.toJSON() }).catch(() => {});
    } catch { S.pushLocal = false; }
    render();
  }
  async function enablePush() {
    if (isIOS() && !isStandalone()) { S.sheet = 'install'; render(); return toast('On iPhone, add Our Room to your home screen first'); }
    if (!pushSupported()) return toast('This browser can’t show notifications. Try Chrome or the home screen app');
    try {
      const { key } = await (await fetch('/api/push/key')).json();
      if (!key) return toast('Notifications aren’t set up on the server yet');
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { render(); return toast(perm === 'denied' ? 'Notifications are blocked. Allow them in your browser’s site settings' : 'Notifications not turned on'); }
      const reg = await swReg();
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) });
      await postPush('subscribe', { sub: sub.toJSON() });
      S.pushLocal = true; render(); toast('Notifications on 🔔');
      postPush('test').catch(() => {});
    } catch (e) { toast('Couldn’t turn on notifications: ' + (e.message || 'try again')); }
  }
  async function disablePush() {
    try {
      const reg = await swReg(); const sub = await reg.pushManager.getSubscription();
      if (sub) { await postPush('unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
      S.pushLocal = false; render(); toast('Notifications off on this phone');
    } catch { toast('Couldn’t turn them off. Try again'); }
  }
  function pushSettings(r) {
    let body;
    if (!r.push || !r.push.available) body = h('p', { class: 'muted small' }, 'Notifications aren’t switched on on the server yet.');
    else if (!pushSupported()) body = h('p', { class: 'muted small' }, isIOS() ? 'On iPhone, add Our Room to your home screen first, then open it from there.' : 'This browser can’t show notifications. Try Chrome, or add Our Room to your home screen.');
    else if (Notification.permission === 'denied') body = h('p', { class: 'muted small' }, 'Notifications are blocked for this site. Allow them in your browser settings (Site settings → Notifications), then come back.');
    else if (S.pushLocal) body = [h('p', { class: 'muted small' }, '✅ On for this phone. You’ll get messages, hearts, surprises and love notes while the app is closed.'),
      h('div', { class: 'row' }, h('button', { class: 'btn soft small', onclick: () => postPush('test').then(() => toast('Test sent 🔔')).catch((e) => toast(e.message)) }, 'Send a test'), h('button', { class: 'btn ghost small', onclick: disablePush }, 'Turn off'))];
    else body = [h('p', { class: 'muted small' }, 'Get alerted when ' + r.partner.name + ' sends a message, heart, surprise or love note, even when the app is closed.' + (isStandalone() ? '' : ' Works best once Our Room is on your home screen.')),
      h('button', { class: 'btn primary', onclick: enablePush }, '🔔 Turn on notifications')];
    return h('div', { class: 'card stack' }, h('b', null, '🔔 Notifications'), body);
  }
  function cozyTiles(r) {
    const g = r.pet; const n = r.notes; const w = r.watch;
    return [
      { v: 'cards', e: '🎴', t: 'Card album', d: r.cards ? Object.keys(r.cards.mine).length + ' / ' + AN.ANIMALS.length + ' cute animals' : 'Collect cute animals', b: r.cards && (r.cards.pulls || r.cards.freeReady) ? (r.cards.pulls + (r.cards.freeReady ? 1 : 0)) + ' to open' : null, n: !r.cards || !Object.keys(r.cards.mine).length },
      { v: 'surprise', e: '🎁', t: 'Surprise!', d: 'Send ' + r.partner.name + ' something cute', on: sendSurprise },
      { v: 'pet', e: g.adopted ? g.kind : '🥚', t: g.adopted ? g.name : 'Our pet', d: g.adopted ? (MOOD[g.mood] || MOOD.okay)[1] + ' ' + g.happiness + '% happy' : 'Adopt a little friend', b: g.adopted && g.happiness < 40 ? 'Needs you' : (!g.adopted ? 'New' : null) },
      { v: 'notes', e: '💌', t: 'Love notes', d: n.waiting ? n.waiting + ' sealed for later' : 'Leave a sweet note', b: n.unread ? n.unread + ' new' : null },
      { v: 'watch', e: '🍿', t: 'Watch & listen', d: w.items.length ? w.items.length + ' on our list' : 'Songs and videos to share', b: w.countdown ? 'Playing!' : null },
    ];
  }
  function q21Badge(r) {
    const g = r.q21; const p = r.partner.name;
    if (g.phase === 'setup' && g.iAmThinker) return 'Pick something';
    if (g.phase === 'ask' && g.iAmThinker && g.qs.length && g.qs[g.qs.length - 1].a == null) return 'Answer ' + p;
    if (g.phase === 'judge' && g.iAmThinker) return p + ' guessed';
    return null;
  }
  function sendHeart() {
    // no cooldown: every tap sends a heart
    act({ t: 'heart' }); floatHearts(6); if (navigator.vibrate) navigator.vibrate(30);
    toast('Sent 💗 ' + S.room.partner.name + ' will feel it');
  }

  // ----- daily question -----
  function daily(r) {
    const d = r.daily; const p = r.partner;
    const lock = () => {
      const text = draft('d-ans'); if (!text) return toast('Type your answer first');
      act({ t: 'daily.lock', text }); clearDraft('d-ans', 'draft.' + d.date);
    };
    let body;
    if (d.both) {
      body = [
        h('div', { class: 'banner good pop' }, 'You both locked in. Here they are 💞'),
        ans(r.me, d.mine), ans(p, d.partnerText)];
    } else if (d.mine) {
      body = [ans(r.me, d.mine), h('div', { class: 'ans locked' }, '🔒 ' + p.name + ' hasn’t answered yet'),
        h('p', { class: 'wait' }, 'Waiting for ' + p.name + '. This page updates by itself.')];
    } else {
      body = [
        d.partnerLocked ? h('div', { class: 'banner warm' }, p.name + ' has locked in 💌 Your turn!') : null,
        field('d-ans', { multiline: true, placeholder: 'Take your time. Be honest, be silly, be you.', max: 600, persist: 'draft.' + d.date }),
        h('button', { class: 'btn primary', onclick: lock }, 'Lock in 🔒'),
        h('p', { class: 'muted small center' }, 'Once you lock in, you can’t change it. ' + p.name + '’s answer stays hidden until you both have.')];
    }
    return h('div', { class: 'stack' }, back('Today’s question'),
      h('div', { class: 'qcard' }, h('div', { class: 'row' }, h('span', { class: 'muted small grow' }, prettyDate(d.date)),
        d.streak > 0 ? h('span', { class: 'streak' }, '🔥 ' + d.streak) : null), h('div', { class: 'q', style: 'margin-top:10px' }, d.q)),
      body,
      d.history.length ? h('div', { class: 'stack' }, h('h2', { style: 'margin-top:10px' }, 'Past days'), d.history.map((x) => histItem(r, x))) : null);
  }
  const ans = (who, text) => h('div', { class: 'ans pop', style: '--c:' + who.color }, h('div', { class: 'nm' }, nameTag(who)), text);
  function histItem(r, x) {
    return h('div', { class: 'card hist' }, h('div', { class: 'd' }, prettyDate(x.date)), h('div', { class: 'hq' }, x.q),
      x.mine ? ans(r.me, x.mine) : h('div', { class: 'ans locked' }, 'You skipped this one'),
      x.both ? ans(r.partner, x.partnerText) : h('div', { class: 'ans locked' }, x.partnerLocked ? '🔒 ' + r.partner.name + ' answered (hidden until you both do)' : r.partner.name + ' skipped'));
  }
  function prettyDate(s) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  }

  // ----- would you rather -----
  function wyr(r) {
    const w = r.wyr; const p = r.partner;
    const pickers = (c) => !w.revealed ? null : h('div', { class: 'who' },
      w.mine === c ? avatar(r.me, 'sm') : null, w.partnerPick === c ? avatar(p, 'sm') : null);
    const opt = (c, text) => h('button', { class: 'opt' + (w.mine === c ? ' mine' : '') + (w.revealed && w.matched && w.mine === c ? ' win' : ''), disabled: !!w.mine,
      onclick: () => act({ t: 'wyr.pick', c }) }, h('span', { class: 'l' }, c), h('span', { class: 'grow' }, 'Would you rather ' + text + '?', pickers(c)));
    let status;
    if (w.revealed) status = w.matched ? h('div', { class: 'banner good pop' }, 'You matched! 💞') : h('div', { class: 'banner warm pop' }, 'Different picks. Tell each other why! 😄');
    else if (w.mine) status = h('p', { class: 'wait' }, 'Locked in. Waiting for ' + p.name + '…');
    else status = h('p', { class: 'muted center small' }, w.partnerPicked ? p.name + ' has picked 👀 Your turn!' : 'Pick one. ' + p.name + ' won’t see it until you both do.');
    return h('div', { class: 'stack' }, back('Would you rather'),
      h('p', { class: 'center muted small' }, 'Matched ' + w.stats.matched + ' of ' + w.stats.total),
      opt('A', w.a), h('div', { class: 'or' }, '— or —'), opt('B', w.b), status,
      h('button', { class: 'btn ' + (w.revealed ? 'primary' : 'soft'), onclick: () => act({ t: 'wyr.next' }) }, w.revealed ? 'Next question →' : 'Skip this one'));
  }

  // ----- 21 questions -----
  function q21(r) {
    const g = r.q21; const p = r.partner;
    const thinker = g.iAmThinker ? r.me : p; const guesser = g.iAmThinker ? p : r.me;
    const parts = [back('21 Questions'),
      h('div', { class: 'score' }, [r.me, p].map((x, i) => h('div', { class: 's', style: '--c:' + x.color }, h('b', null, g.score[i === 0 ? r.slot : (r.slot === 'a' ? 'b' : 'a')]), h('span', null, x.name))))];
    const list = () => g.qs.length ? h('div', { class: 'stack', style: 'gap:8px' }, g.qs.map((x, i) => h('div', { class: 'qa' },
      h('span', { class: 'n' }, (i + 1) + '.'), h('span', { class: 't' }, x.q),
      h('span', { class: 'a ' + (x.a || '') }, x.a === 'yes' ? '✅ Yes' : x.a === 'no' ? '❌ No' : x.a === 'sometimes' ? '🤷 Sometimes' : '…')))) : null;
    const wrong = () => g.guesses.filter((x) => !x.ok).length ? h('p', { class: 'muted small center' }, 'Wrong guesses: ' + g.guesses.filter((x) => !x.ok).map((x) => x.text).join(', ')) : null;
    const dots = () => h('div', { class: 'card row' }, h('div', { class: 'dots grow' }, Array.from({ length: 21 }, (_, i) => h('i', { class: i < g.qs.length ? 'u' : '' }))),
      h('b', null, g.left + ' left'));

    if (g.phase === 'setup') {
      if (g.iAmThinker) {
        const ready = () => { const t = draft('q-secret'); if (!t) return toast('Type what you’re thinking of'); act({ t: 'q21.setSecret', text: t }); clearDraft('q-secret'); };
        parts.push(h('div', { class: 'card stack' }, h('h2', null, 'Think of something 🤫'),
          h('p', { class: 'muted' }, 'A person, a place, an animal or a thing. Type it here. Only you can see it. ' + guesser.name + ' gets 21 yes or no questions.'),
          field('q-secret', { placeholder: 'e.g. The Eiffel Tower', max: 60, enter: 'go', onEnter: ready }),
          h('button', { class: 'btn primary', onclick: ready }, 'I’m ready!')));
      } else parts.push(h('div', { class: 'card stack center' }, h('div', { style: 'font-size:48px' }, '🤔'), h('h2', null, thinker.name + ' is thinking of something…'), h('p', { class: 'wait' }, 'Get your questions ready.')));
    } else if (g.phase === 'ask' || g.phase === 'judge') {
      const pendingQ = g.qs.length && g.qs[g.qs.length - 1].a == null;
      if (g.iAmThinker) parts.push(h('div', { class: 'secret' }, '🤫 You’re thinking of: ' + g.secret));
      parts.push(dots(), list(), wrong());
      if (g.phase === 'judge') {
        if (g.iAmThinker) parts.push(h('div', { class: 'card stack center' }, h('h2', null, guesser.name + ' guesses:'), h('div', { class: 'qcard' }, h('div', { class: 'q' }, g.pending)),
          h('div', { class: 'three', style: 'grid-template-columns:1fr 1fr' }, h('button', { class: 'btn good', onclick: () => act({ t: 'q21.judge', correct: true }) }, '✅ Correct!'), h('button', { class: 'btn bad', onclick: () => act({ t: 'q21.judge', correct: false }) }, '❌ Nope'))));
        else parts.push(h('div', { class: 'card stack center' }, h('h2', null, 'Your guess: ' + g.pending), h('p', { class: 'wait' }, 'Waiting for ' + thinker.name + '…')));
      } else if (g.iAmThinker) {
        if (pendingQ) parts.push(h('div', { class: 'card stack' }, h('h2', null, 'Question ' + g.qs.length + ': ' + g.qs[g.qs.length - 1].q),
          h('div', { class: 'three' }, [['yes', '✅ Yes'], ['no', '❌ No'], ['sometimes', '🤷 Maybe']].map(([a, l]) => h('button', { class: 'btn', onclick: () => act({ t: 'q21.answer', a }) }, l)))));
        else parts.push(h('p', { class: 'wait' }, 'Waiting for ' + guesser.name + '’s ' + (g.left ? 'next question' : 'final guess') + '…'));
      } else {
        const ask = () => { const t = draft('q-ask'); if (!t) return toast('Type a yes or no question'); act({ t: 'q21.ask', text: t }); clearDraft('q-ask'); };
        const guess = () => { const t = draft('q-guess'); if (!t) return toast('Type your guess'); act({ t: 'q21.guess', text: t }); clearDraft('q-guess'); };
        if (pendingQ) parts.push(h('p', { class: 'wait' }, 'Waiting for ' + thinker.name + ' to answer…'));
        else {
          if (g.left > 0) parts.push(h('div', { class: 'card stack' }, h('b', null, 'Question ' + (g.qs.length + 1) + ' of 21'),
            field('q-ask', { placeholder: 'Ask a yes or no question…', max: 140, enter: 'send', onEnter: ask }), h('button', { class: 'btn primary', onclick: ask }, 'Ask')));
          else parts.push(h('div', { class: 'banner warm' }, 'No questions left! Time for your final guess 🎯'));
          parts.push(h('div', { class: 'card stack' }, h('b', null, 'Ready to guess?'),
            field('q-guess', { placeholder: 'I think it’s…', max: 60, enter: 'go', onEnter: guess }), h('button', { class: 'btn', onclick: guess }, 'Make my guess 🎯')));
          parts.push(h('button', { class: 'btn ghost', onclick: () => { if (confirm('Give up and see the answer?')) act({ t: 'q21.giveup' }); } }, 'I give up'));
        }
      }
    } else {
      const won = g.outcome === 'guesser';
      parts.push(h('div', { class: 'card stack center pop' }, h('div', { style: 'font-size:56px' }, won ? '🎉' : '😏'),
        h('h2', null, won ? guesser.name + ' got it!' : thinker.name + ' wins this one!'),
        h('p', { class: 'muted' }, 'It was'), h('div', { class: 'qcard' }, h('div', { class: 'q' }, g.secret)),
        h('p', { class: 'muted small' }, g.qs.length + ' questions used')), list(),
        h('button', { class: 'btn primary', onclick: () => act({ t: 'q21.next' }) }, 'Play again · swap roles 🔁'));
    }
    return h('div', { class: 'stack' }, parts);
  }

  // ----- scoreboard / tic tac toe / connect 4 -----
  function scoreboard(r, sc) {
    const me = r.slot, them = me === 'a' ? 'b' : 'a';
    return h('div', { class: 'score' },
      h('div', { class: 's', style: '--c:' + r.me.color }, h('b', null, sc[me]), h('span', null, nameTag(r.me))),
      h('div', { class: 's' }, h('b', null, sc.d), h('span', null, 'Draws')),
      h('div', { class: 's', style: '--c:' + r.partner.color }, h('b', null, sc[them]), h('span', null, nameTag(r.partner))));
  }
  function turnLine(r, g) {
    if (g.winner === 'draw') return h('div', { class: 'banner warm pop' }, 'A draw. Good game! 🤝');
    if (g.winner) return h('div', { class: 'banner good pop' }, g.winner === r.slot ? 'You win! 🎉' : r.partner.name + ' wins! 🎉');
    return h('div', { class: 'banner' }, g.turn === r.slot ? 'Your turn ✨' : 'Waiting for ' + r.partner.name + '…');
  }
  function ttt(r) {
    const g = r.ttt; const who = (s) => (s === r.slot ? r.me : r.partner);
    return h('div', { class: 'stack' }, back('Tic tac toe'), scoreboard(r, g.score),
      h('div', { class: 'ttt' }, g.board.map((c, i) => h('button', { class: 'cell' + (g.line && g.line.includes(i) ? ' win' : ''), 'aria-label': 'square ' + (i + 1),
        disabled: !!c || !!g.winner || g.turn !== r.slot, onclick: () => act({ t: 'ttt.move', i }) }, c ? who(c).emoji : ''))),
      turnLine(r, g),
      g.winner ? h('button', { class: 'btn primary', onclick: () => act({ t: 'ttt.again' }) }, 'Play again 🔁') : null);
  }
  function c4(r) {
    const g = r.c4; const who = (s) => (s === r.slot ? r.me : r.partner);
    const cols = Array.from({ length: 7 }, (_, c) => h('button', { class: 'col', 'aria-label': 'drop in column ' + (c + 1), disabled: !!g.winner || g.turn !== r.slot || !!g.board[c], onclick: () => act({ t: 'c4.drop', c }) },
      Array.from({ length: 6 }, (_, rr) => { const i = rr * 7 + c; const v = g.board[i]; return h('div', { class: 'disc' + (v ? ' f' : '') + (g.line && g.line.includes(i) ? ' win' : '') + (g.last === i && !g.winner ? ' last' : ''), style: v ? '--c:' + who(v).color : null }, v ? who(v).emoji : ''); })));
    return h('div', { class: 'stack' }, back('Connect 4'), scoreboard(r, g.score), h('div', { class: 'c4' }, cols), turnLine(r, g),
      g.winner ? h('button', { class: 'btn primary', onclick: () => act({ t: 'c4.again' }) }, 'Play again 🔁') : null);
  }

  // ----- rock paper scissors -----
  const RPS = { rock: '✊', paper: '✋', scissors: '✌️' };
  function rps(r) {
    const g = r.rps; const p = r.partner;
    const sc = g.score; const me = r.slot, them = me === 'a' ? 'b' : 'a';
    let mid;
    if (g.revealed) {
      const res = g.result === 'tie' ? h('div', { class: 'banner warm pop' }, 'Same pick! Tie 🤝') : h('div', { class: 'banner good pop' }, g.result === r.slot ? 'You win this round! 🎉' : p.name + ' wins this round!');
      mid = [h('div', { class: 'vs pop' }, h('div', null, RPS[g.mine], h('small', null, r.me.name)), h('div', { style: 'font-size:28px' }, 'vs'), h('div', null, RPS[g.partnerPick], h('small', null, p.name))), res,
        h('button', { class: 'btn primary', onclick: () => act({ t: 'rps.next' }) }, 'Next round →')];
    } else {
      mid = [h('div', { class: 'rps' }, Object.keys(RPS).map((c) => h('button', { class: g.mine === c ? 'sel' : '', 'aria-label': c, disabled: !!g.mine, onclick: () => act({ t: 'rps.pick', c }) }, RPS[c]))),
        g.mine ? h('p', { class: 'wait' }, 'Locked in. Waiting for ' + p.name + '…') : h('p', { class: 'muted small center' }, g.partnerPicked ? p.name + ' has picked 👀' : 'Choose! Nobody sees it until you both have.')];
    }
    return h('div', { class: 'stack' }, back('Rock paper scissors'),
      h('div', { class: 'score' },
        h('div', { class: 's', style: '--c:' + r.me.color }, h('b', null, sc[me]), h('span', null, r.me.name)),
        h('div', { class: 's' }, h('b', null, sc.t), h('span', null, 'Ties')),
        h('div', { class: 's', style: '--c:' + p.color }, h('b', null, sc[them]), h('span', null, p.name))), mid);
  }

  // ----- games tab, stats, tab bar -----
  function gameTiles(r) {
    const p = r.partner; const mine = (s) => s === r.slot;
    const td0 = r.td || {}; const dg0 = r.dg || {};
    return [
      { v: 'bingo', e: '🎱', t: 'Bingo', d: 'Call numbers, get a line, shout BINGO!', b: r.bingo && !r.bingo.winner && r.bingo.turn === r.slot ? 'Your turn' : null, n: true },
      { v: 'uno', e: '🎴', t: 'Uno', d: 'Match colours, skips & wilds', b: r.uno && !r.uno.winner && mine(r.uno.turn) ? 'Your turn' : null, n: true },
      { v: 'er', e: '🧩', t: 'Emoji riddles', d: 'Guess the movie, song or phrase', b: r.er && !r.er.over && !r.er.solved && !r.er.out ? (r.er.partner.solved ? p.name + ' got it' : null) : null, n: true },
      { v: 'tt', e: '🤥', t: 'Two truths & a lie', d: 'Spot the fib', b: r.tt && ((r.tt.phase === 'write' && r.tt.iAmTeller) || (r.tt.phase === 'guess' && !r.tt.iAmTeller)) ? 'Your turn' : null, n: true },
      { v: 'wyr', e: '🤔', t: 'Would you rather', d: 'Pick in secret, then reveal', b: r.wyr.partnerPicked && !r.wyr.mine ? p.name + ' picked' : null },
      { v: 'ml', e: '👉', t: 'Most likely to', d: 'Point at each other', b: r.ml && r.ml.partnerPicked && !r.ml.mine ? p.name + ' picked' : null },
      { v: 'tv', e: '💭', t: 'Trivia about us', d: 'How well do you know them?', b: r.tv && r.tv.partnerLocked && !r.tv.mine ? 'Your turn' : (r.tv && r.tv.both && r.tv.aboutMe && r.tv.judged == null ? 'Judge' : null) },
      { v: 'td', e: '😘', t: 'Truth or dare', d: 'Funny, flirty and a little spicy', b: !td0.card && mine(td0.turn) ? 'Your pick' : (td0.card && mine(td0.card.for) ? 'Your turn' : null) },
      { v: 'dg', e: '🎨', t: 'Draw and guess', d: 'One draws, one guesses', b: dg0.phase === 'draw' && dg0.iAmDrawer && !dg0.strokes.length ? 'Draw!' : null },
      { v: 'wd', e: '🟩', t: 'Wordle duel', d: 'Same word, fewest guesses', b: r.wd && !r.wd.myDone && !r.wd.result ? (r.wd.partnerDone ? p.name + ' finished' : null) : null },
      { v: 'q21', e: '❓', t: '21 Questions', d: 'Guess what they are thinking', b: q21Badge(r) },
      { v: 'hm', e: '🪢', t: 'Hangman', d: 'Guess their secret word', b: r.hm && ((r.hm.phase === 'setup' && r.hm.iAmSetter) || (r.hm.phase === 'play' && !r.hm.iAmSetter)) ? 'Your turn' : null },
      { v: 'mm', e: '🃏', t: 'Memory match', d: 'Find the pairs', b: r.mm && !r.mm.winner && mine(r.mm.turn) ? 'Your turn' : null },
      { v: 'ttt', e: '❌', t: 'Tic tac toe', d: 'Classic, live', b: !r.ttt.winner && mine(r.ttt.turn) ? 'Your turn' : null },
      { v: 'c4', e: '🔴', t: 'Connect 4', d: 'Drop, line up four', b: !r.c4.winner && mine(r.c4.turn) ? 'Your turn' : null },
      { v: 'db', e: '🔲', t: 'Dots and boxes', d: 'Close a box, go again', b: r.db && !r.db.winner && mine(r.db.turn) ? 'Your turn' : null },
      { v: 'ck', e: '🏁', t: 'Checkers', d: 'Jump, crown, win', b: r.ck && !r.ck.winner && mine(r.ck.turn) ? 'Your turn' : null },
      { v: 'bs', e: '🚢', t: 'Battleship', d: 'Sink their fleet', b: r.bs && ((r.bs.phase === 'setup' && !r.bs.myReady) || (r.bs.phase === 'play' && mine(r.bs.turn))) ? 'Your turn' : null },
      { v: 'rps', e: '✂️', t: 'Rock paper scissors', d: 'Shoot together', b: r.rps.partnerPicked && !r.rps.mine ? p.name + ' picked' : null },
    ];
  }
  function tabbar(r) {
    const v = view();
    const tab = (to, e, label, badge) => h('button', { class: 'tab' + (v === to ? ' on' : ''), onclick: () => go(to) }, h('span', { class: 'te' }, e), h('span', null, label), badge ? h('i', { class: 'tb' }, badge) : null);
    const turns = gameTiles(r).filter((t) => t.b).length;
    return h('nav', { class: 'tabbar' }, tab('home', '🏠', 'Home'), tab('games', '🎮', 'Games', turns ? String(turns) : null), tab('stats', '📊', 'Stats'), tab('profile', '👤', 'Profile'));
  }
  function games(r) {
    return h('div', { class: 'stack' }, topBar(r),
      h('h2', null, 'Play together'),
      h('div', { class: 'grid2' }, gameTiles(r).map((t) => h('button', { class: 'tile', onclick: () => go(t.v) },
        t.b ? h('span', { class: 'badge' }, t.b) : (t.n ? h('span', { class: 'badge calm' }, 'New') : null), h('span', { class: 'e' }, t.e), h('b', null, t.t), h('span', { class: 'd' }, t.d)))),
      tabbar(r));
  }
  function stats(r) {
    const st = r.stats; const me = r.slot, them = me === 'a' ? 'b' : 'a'; const p = r.partner;
    const head = h('div', { class: 'strow head' }, h('span', null, ''), h('span', { style: '--c:' + r.me.color }, nameTag(r.me)), h('span', { style: '--c:' + p.color }, nameTag(p)));
    const line = (label, x, y) => h('div', { class: 'strow' }, h('span', null, label), h('b', null, String(x)), h('b', null, String(y)));
    const days = st.since ? Math.max(0, Math.floor((Date.now() + S.skew - st.since) / 86400000)) : null;
    const played = st.games.filter((g) => g.played);
    const tw = st.together;
    return h('div', { class: 'stack' }, topBar(r),
      h('h2', null, 'Our stats'),
      days != null ? h('p', { class: 'muted small' }, days === 0 ? 'Your room opened today' : 'Your room opened ' + days + (days === 1 ? ' day' : ' days') + ' ago') : null,
      h('div', { class: 'card stack stats' }, head,
        line('💗 Hearts sent', st.hearts[me], st.hearts[them]),
        line('🌅 Daily answers', st.daily[me], st.daily[them]),
        line('🏆 Total wins', st.games.reduce((n, g) => n + g[me], 0), st.games.reduce((n, g) => n + g[them], 0)),
        line('🎨 Drawings guessed', tw.drawGuessed[me], tw.drawGuessed[them]),
        line('💭 Trivia right', tw.trivia[me] + ' / ' + tw.trivia['asked' + me.toUpperCase()], tw.trivia[them] + ' / ' + tw.trivia['asked' + them.toUpperCase()]),
        line('🙊 Truths told', tw.truths[me], tw.truths[them]),
        line('😈 Dares done', tw.dares[me], tw.dares[them])),
      h('div', { class: 'card stack stats' }, h('b', null, 'Together'),
        h('div', { class: 'strow two' }, h('span', null, '🌅 Days you both answered'), h('b', null, String(st.daily.both))),
        h('div', { class: 'strow two' }, h('span', null, '🤔 Would you rather matches'), h('b', null, tw.wyr.matched + ' / ' + tw.wyr.total)),
        h('div', { class: 'strow two' }, h('span', null, '👉 Most likely to: agreed'), h('b', null, tw.ml.agreed + ' / ' + tw.ml.total))),
      tw.tt ? h('div', { class: 'card stack stats' }, h('b', null, '🤥 Two truths & a lie'), head,
        line('Lies caught', tw.tt.caught[me], tw.tt.caught[them]), line('Fooled the other', tw.tt.fooled[me], tw.tt.fooled[them])) : null,
      h('div', { class: 'card stack stats' }, h('b', null, 'Game record'),
        played.length ? [h('div', { class: 'strow four head' }, h('span', null, 'Game'), h('span', null, 'Played'), h('span', { style: '--c:' + r.me.color }, r.me.name), h('span', { style: '--c:' + p.color }, p.name)),
          played.map((g) => h('div', { class: 'strow four' }, h('span', null, g.e + ' ' + g.name), h('b', null, String(g.played)), h('b', null, String(g[me])), h('b', null, String(g[them]))))]
          : h('p', { class: 'muted small' }, 'No finished games yet. Play one and your record shows up here.')),
      h('p', { class: 'muted small center' }, 'Counts start from when each game was added to Our Room.'),
      tabbar(r));
  }
  const whoOf = (r, s) => (s === r.slot ? r.me : r.partner);
  function simpleScore(r, sc, drawLabel) {
    const me = r.slot, them = me === 'a' ? 'b' : 'a';
    return h('div', { class: 'score' },
      h('div', { class: 's', style: '--c:' + r.me.color }, h('b', null, sc[me]), h('span', null, nameTag(r.me))),
      sc.d != null ? h('div', { class: 's' }, h('b', null, sc.d), h('span', null, drawLabel || 'Draws')) : null,
      h('div', { class: 's', style: '--c:' + r.partner.color }, h('b', null, sc[them]), h('span', null, nameTag(r.partner))));
  }

  // ----- wordle duel -----
  const KB_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  function wd(r) {
    const g = r.wd; const p = r.partner;
    if (S.wdRound !== g.round) { S.wdRound = g.round; S.wdDraft = ''; }
    const cur = S.wdDraft || '';
    const row = (x) => h('div', { class: 'wrow' }, Array.from({ length: 5 }, (_, i) => h('span', { class: 'wt ' + (x && x.p ? x.p[i] : '') }, x && x.w ? x.w[i].toUpperCase() : '')));
    const rows = [];
    for (let i = 0; i < g.max; i++) {
      if (i < g.mine.length) rows.push(row(g.mine[i]));
      else if (i === g.mine.length && !g.myDone) rows.push(h('div', { class: 'wrow' }, Array.from({ length: 5 }, (_, k) => h('span', { class: 'wt typing' }, (cur[k] || '').toUpperCase()))));
      else rows.push(row(null));
    }
    const rank = { b: 1, y: 2, g: 3 }; const best = {};
    for (const x of g.mine) for (let i = 0; i < 5; i++) { const l = x.w[i], v = x.p[i]; if (!best[l] || rank[v] > rank[best[l]]) best[l] = v; }
    const press = (k) => {
      if (g.myDone || g.result) return;
      if (k === 'enter') { if (cur.length !== 5) return toast('Guesses need 5 letters'); act({ t: 'wd.guess', word: cur }); S.wdDraft = ''; render(); return; }
      if (k === 'del') S.wdDraft = cur.slice(0, -1); else if (cur.length < 5) S.wdDraft = cur + k;
      render();
    };
    const kb = h('div', { class: 'kb' }, KB_ROWS.map((rw, ri) => h('div', { class: 'kbr' },
      ri === 2 ? h('button', { class: 'k wide', onclick: () => press('enter') }, 'Enter') : null,
      [...rw].map((l) => h('button', { class: 'k ' + (best[l] || ''), onclick: () => press(l) }, l.toUpperCase())),
      ri === 2 ? h('button', { class: 'k wide', 'aria-label': 'Delete', onclick: () => press('del') }, '⌫') : null)));
    let status;
    if (g.result) {
      status = [h('div', { class: 'banner ' + (g.result === 'd' ? 'warm' : 'good') + ' pop' }, g.result === 'd' ? 'Tie! The word was ' + g.word.toUpperCase() : (g.result === r.slot ? 'You win! ' : p.name + ' wins! ') + 'The word was ' + g.word.toUpperCase()),
        h('div', { class: 'card stack' }, h('b', null, p.name + '’s guesses'), h('div', { class: 'wmini' }, g.partner.map(row))),
        h('button', { class: 'btn primary', onclick: () => act({ t: 'wd.next' }) }, 'New word 🔁')];
    } else if (g.myDone) status = h('p', { class: 'wait' }, 'You’re done. Waiting for ' + p.name + '…');
    else status = kb;
    return h('div', { class: 'stack' }, back('Wordle duel'), simpleScore(r, g.score, 'Ties'),
      h('p', { class: 'muted small center' }, 'Same secret word for both of you. Fewest guesses wins.'),
      h('div', { class: 'wgrid' }, rows),
      !g.result ? h('div', { class: 'row wpartner' }, h('span', { class: 'muted small' }, p.name + ':'), h('div', { class: 'wmini row' }, g.partner.length ? g.partner.map((x) => h('div', { class: 'wrow sm' }, [...x.p].map((c) => h('span', { class: 'wt ' + c })))) : h('span', { class: 'muted small' }, 'no guesses yet')), g.partnerDone ? h('b', { class: 'small' }, '✅ done') : null) : null,
      status);
  }

  // ----- hangman -----
  function hm(r) {
    const g = r.hm; const p = r.partner;
    const lives = h('div', { class: 'lives' }, Array.from({ length: g.max }, (_, i) => h('span', { class: i < g.max - g.wrong ? '' : 'lost' }, i < g.max - g.wrong ? '❤️' : '🖤')));
    const word = h('div', { class: 'hmword' }, [...(g.phase === 'done' ? g.secret : g.masked)].map((ch) => h('span', { class: ch === ' ' ? 'sp' : '' }, ch === '_' ? '' : ch.toUpperCase())));
    const parts = [back('Hangman'), simpleScore(r, g.score)];
    if (g.phase === 'setup') {
      if (g.iAmSetter) {
        const set = () => { const t = draft('hm-secret'); if (!t) return toast('Type a word or short phrase'); act({ t: 'hm.set', text: t }); clearDraft('hm-secret'); };
        parts.push(h('div', { class: 'card stack' }, h('h2', null, 'Pick a secret word 🤫'), h('p', { class: 'muted' }, 'A word or short phrase, letters only. ' + p.name + ' guesses one letter at a time and has 6 hearts to lose.'),
          field('hm-secret', { placeholder: 'e.g. sunflower', max: 30, caps: 'none', enter: 'go', onEnter: set }), h('button', { class: 'btn primary', onclick: set }, 'Lock it in')));
      } else parts.push(h('div', { class: 'card stack center' }, h('div', { style: 'font-size:48px' }, '🤫'), h('h2', null, p.name + ' is picking a word…'), h('p', { class: 'wait' }, 'Get ready to guess.')));
    } else if (g.phase === 'play') {
      if (g.iAmSetter) parts.push(h('div', { class: 'secret' }, '🤫 Your word: ' + g.secret));
      parts.push(lives, word);
      if (g.iAmSetter) parts.push(h('p', { class: 'wait' }, p.name + ' is guessing…'));
      else parts.push(h('div', { class: 'letters' }, [...'abcdefghijklmnopqrstuvwxyz'].map((l) => h('button', { class: 'k ' + (g.guessed.includes(l) ? (g.masked.includes(l) ? 'g' : 'b') : ''), disabled: g.guessed.includes(l), onclick: () => act({ t: 'hm.guess', l }) }, l.toUpperCase()))));
    } else {
      const guesserWon = g.outcome === 'guesser'; const guesserName = g.iAmSetter ? p.name : r.me.name;
      parts.push(lives, word, h('div', { class: 'banner ' + (guesserWon ? 'good' : 'warm') + ' pop' }, guesserWon ? guesserName + ' got it! 🎉' : 'Out of hearts! It was “' + g.secret + '”'),
        h('button', { class: 'btn primary', onclick: () => act({ t: 'hm.next' }) }, 'Play again · swap roles 🔁'));
    }
    return h('div', { class: 'stack' }, parts);
  }

  // ----- memory match -----
  function mm(r) {
    const g = r.mm; const p = r.partner;
    const myTurn = g.turn === r.slot && !g.winner;
    const cards = h('div', { class: 'mm' }, g.cards.map((c, i) => h('button', {
      class: 'card-m' + (c.face ? ' up' : '') + (c.by ? ' got' : '') + (g.open.includes(i) && g.miss ? ' miss' : ''), style: c.by ? '--c:' + whoOf(r, c.by).color : null,
      'aria-label': 'card ' + (i + 1), disabled: !myTurn || !!c.by || (g.open.includes(i) && !g.miss), onclick: () => act({ t: 'mm.flip', i }) }, c.face || '💞')));
    let line;
    if (g.winner) line = h('div', { class: 'banner ' + (g.winner === 'draw' ? 'warm' : 'good') + ' pop' }, g.winner === 'draw' ? 'Same number of pairs. Tie! 🤝' : (g.winner === r.slot ? 'You win! 🎉' : p.name + ' wins! 🎉'));
    else line = h('div', { class: 'banner' }, myTurn ? (g.miss ? 'No match for ' + p.name + '. Your turn ✨' : 'Your turn ✨ Flip two cards') : (g.miss && g.turn !== r.slot ? 'No match. ' : '') + 'Waiting for ' + p.name + '…');
    return h('div', { class: 'stack' }, back('Memory match'), simpleScore(r, g.score),
      h('p', { class: 'center muted small' }, 'Pairs this game: you ' + g.pairs[r.slot] + ' · ' + p.name + ' ' + g.pairs[r.slot === 'a' ? 'b' : 'a']),
      cards, line, g.winner ? h('button', { class: 'btn primary', onclick: () => act({ t: 'mm.again' }) }, 'Play again 🔁') : null);
  }

  // ----- battleship -----
  function bs(r) {
    const g = r.bs; const p = r.partner; const N = g.n;
    const mine = new Set(g.myShips.flat()); const theirShots = new Map(g.theirShots.map((x) => [x.i, x.hit]));
    const myShots = new Map(g.myShots.map((x) => [x.i, x.hit])); const shown = new Set(g.theirShipsShown.flat());
    const myBoard = h('div', { class: 'bsg', style: '--n:' + N }, Array.from({ length: N * N }, (_, i) => h('div', { class: 'bc' + (mine.has(i) ? ' ship' : '') + (theirShots.has(i) ? (theirShots.get(i) ? ' hit' : ' miss') : '') }, theirShots.has(i) ? (theirShots.get(i) ? '💥' : '·') : '')));
    const canFire = g.phase === 'play' && g.turn === r.slot;
    const theirBoard = h('div', { class: 'bsg target', style: '--n:' + N }, Array.from({ length: N * N }, (_, i) => h('button', {
      class: 'bc' + (shown.has(i) ? ' ship sunk' : '') + (myShots.has(i) ? (myShots.get(i) ? ' hit' : ' miss') : ''), 'aria-label': 'fire at ' + (i + 1),
      disabled: !canFire || myShots.has(i), onclick: () => act({ t: 'bs.fire', i }) }, myShots.has(i) ? (myShots.get(i) ? '💥' : '·') : '')));
    const parts = [back('Battleship'), simpleScore(r, g.score)];
    if (g.phase === 'setup') {
      parts.push(h('p', { class: 'muted center' }, 'Your fleet: ' + g.ships.join(', ') + '-square ships. Shuffle until you like it, then tap Ready.'), myBoard);
      if (g.myReady) parts.push(h('p', { class: 'wait' }, g.partnerReady ? 'Starting…' : 'Ready! Waiting for ' + p.name + '…'));
      else parts.push(h('div', { class: 'three', style: 'grid-template-columns:1fr 1fr' }, h('button', { class: 'btn soft', onclick: () => act({ t: 'bs.shuffle' }) }, '🔀 Shuffle'), h('button', { class: 'btn primary', onclick: () => act({ t: 'bs.ready' }) }, 'Ready ⚓')),
        g.partnerReady ? h('p', { class: 'muted small center' }, p.name + ' is ready 👀') : null);
    } else {
      let line;
      if (g.winner) line = h('div', { class: 'banner good pop' }, g.winner === r.slot ? 'You sank the whole fleet! 🎉' : p.name + ' sank your fleet! 🎉');
      else line = h('div', { class: 'banner' }, canFire ? 'Your turn ✨ Tap a square to fire' : 'Waiting for ' + p.name + '…');
      const lastTxt = g.last && !g.winner ? (g.last.by === r.slot ? 'Your last shot: ' : p.name + '’s last shot: ') + (g.last.hit ? 'hit 💥' : 'miss 🌊') : null;
      parts.push(line, lastTxt ? h('p', { class: 'center small muted' }, lastTxt) : null,
        h('b', null, p.name + '’s waters · ' + g.left.them + ' ships left'), theirBoard,
        h('b', null, 'Your fleet · ' + g.left.me + ' ships left'), myBoard,
        g.winner ? h('button', { class: 'btn primary', onclick: () => act({ t: 'bs.again' }) }, 'Play again 🔁') : null);
    }
    return h('div', { class: 'stack' }, parts);
  }

  // ----- dots and boxes -----
  function db(r) {
    const g = r.db; const p = r.partner; const N = 4; const myTurn = !g.winner && g.turn === r.slot;
    const cells = [];
    for (let y = 0; y <= 2 * N; y++) for (let x = 0; x <= 2 * N; x++) {
      if (y % 2 === 0 && x % 2 === 0) cells.push(h('i', { class: 'dbd' }));
      else if (y % 2 === 0) { const i = (y / 2) * N + (x - 1) / 2; const o = g.h[i]; const last = g.last && g.last.k === 'h' && g.last.i === i;
        cells.push(h('button', { class: 'dbl h' + (o ? ' on' : '') + (last ? ' last' : ''), style: o ? '--c:' + whoOf(r, o).color : null, 'aria-label': 'line', disabled: !!o || !myTurn, onclick: () => act({ t: 'db.line', k: 'h', i }) })); }
      else if (x % 2 === 0) { const i = ((y - 1) / 2) * (N + 1) + x / 2; const o = g.v[i]; const last = g.last && g.last.k === 'v' && g.last.i === i;
        cells.push(h('button', { class: 'dbl v' + (o ? ' on' : '') + (last ? ' last' : ''), style: o ? '--c:' + whoOf(r, o).color : null, 'aria-label': 'line', disabled: !!o || !myTurn, onclick: () => act({ t: 'db.line', k: 'v', i }) })); }
      else { const b = g.boxes[((y - 1) / 2) * N + (x - 1) / 2]; cells.push(h('div', { class: 'dbb' + (b ? ' on' : ''), style: b ? '--c:' + whoOf(r, b).color : null }, b ? whoOf(r, b).emoji : '')); }
    }
    let line;
    if (g.winner) line = h('div', { class: 'banner ' + (g.winner === 'draw' ? 'warm' : 'good') + ' pop' }, g.winner === 'draw' ? 'Tie! 🤝' : (g.winner === r.slot ? 'You win! 🎉' : p.name + ' wins! 🎉'));
    else line = h('div', { class: 'banner' }, myTurn ? 'Your turn ✨ Tap a line between two dots' : 'Waiting for ' + p.name + '…');
    return h('div', { class: 'stack' }, back('Dots and boxes'), simpleScore(r, g.score),
      h('p', { class: 'center muted small' }, 'Boxes: you ' + g.count[r.slot] + ' · ' + p.name + ' ' + g.count[r.slot === 'a' ? 'b' : 'a'] + '. Close a box and you go again.'),
      h('div', { class: 'dbg' }, cells), line,
      g.winner ? h('button', { class: 'btn primary', onclick: () => act({ t: 'db.again' }) }, 'Play again 🔁') : null);
  }

  // ----- checkers -----
  function ck(r) {
    const g = r.ck; const p = r.partner; const myTurn = !g.winner && g.turn === r.slot;
    const flip = r.slot === 'b'; // your pieces always at the bottom
    const moves = myTurn ? g.moves : [];
    if (S.ckSel != null && !moves.some(([f]) => f === S.ckSel)) S.ckSel = null;
    if (g.chain != null && myTurn) S.ckSel = g.chain;
    const targets = new Set(moves.filter(([f]) => f === S.ckSel).map(([, t]) => t));
    const movable = new Set(moves.map(([f]) => f));
    const squares = [];
    for (let k = 0; k < 64; k++) {
      const i = flip ? 63 - k : k; const rr = Math.floor(i / 8), cc = i % 8; const dark = (rr + cc) % 2 === 1;
      const x = g.board[i]; const owner = x ? x.toLowerCase() : null; const king = x && x !== owner;
      const tap = () => {
        if (!myTurn) return;
        if (targets.has(i)) { act({ t: 'ck.move', from: S.ckSel, to: i }); S.ckSel = null; return; }
        if (movable.has(i)) { S.ckSel = i; render(); return; }
        if (owner === r.slot && moves.length) toast(moves.some(([f, t]) => Math.abs(t - f) > 9) ? 'You have to jump when you can' : 'That piece can’t move');
      };
      squares.push(h('button', { class: 'sq' + (dark ? ' dk' : '') + (S.ckSel === i ? ' sel' : '') + (targets.has(i) ? ' tgt' : '') + (g.last && (g.last.from === i || g.last.to === i) ? ' last' : ''), 'aria-label': 'square ' + i, disabled: !dark, onclick: tap },
        x ? h('span', { class: 'pc' + (king ? ' king' : '') + (movable.has(i) ? ' can' : ''), style: '--c:' + whoOf(r, owner).color }, king ? '👑' : whoOf(r, owner).emoji) : null));
    }
    let line;
    if (g.winner) line = h('div', { class: 'banner good pop' }, g.resigned ? (g.resigned === r.slot ? 'You resigned. ' + p.name + ' wins.' : p.name + ' resigned. You win! 🎉') : (g.winner === r.slot ? 'You win! 🎉' : p.name + ' wins! 🎉'));
    else line = h('div', { class: 'banner' }, myTurn ? (g.chain != null ? 'Keep jumping! ✨' : 'Your turn ✨ Tap a piece, then where it goes') : 'Waiting for ' + p.name + '…');
    return h('div', { class: 'stack' }, back('Checkers'), simpleScore(r, g.score), h('div', { class: 'ckb' }, squares), line,
      g.winner ? h('button', { class: 'btn primary', onclick: () => act({ t: 'ck.again' }) }, 'Play again 🔁')
        : h('button', { class: 'btn ghost', onclick: () => { if (confirm('Resign this game?')) act({ t: 'ck.resign' }); } }, 'Resign'));
  }

  // ----- draw and guess -----
  const DG = { cur: null, color: null, w: 8 };
  function dg(r) {
    const g = r.dg; const p = r.partner;
    if (!DG.color) DG.color = g.colors[1];
    const parts = [back('Draw and guess'), simpleScore(r, g.score, null)];
    const canvas = h('canvas', { id: 'dg-canvas', class: 'dgc' + (g.iAmDrawer && g.phase === 'draw' ? ' live' : '') });
    if (g.phase === 'draw') {
      if (g.iAmDrawer) {
        parts.push(h('div', { class: 'secret' }, '🎨 Draw: ' + g.word), canvas,
          h('div', { class: 'swatches' }, g.colors.map((c) => h('button', { class: 'sw' + (DG.color === c ? ' sel' : ''), style: '--c:' + c, 'aria-label': 'colour', onclick: () => { DG.color = c; render(); } })),
            [4, 8, 16, 32].map((w) => h('button', { class: 'szb' + (DG.w === w ? ' sel' : ''), 'aria-label': 'size ' + w, onclick: () => { DG.w = w; render(); } }, h('i', { style: 'width:' + Math.max(4, w / 2) + 'px;height:' + Math.max(4, w / 2) + 'px' })))),
          h('div', { class: 'three' }, h('button', { class: 'btn soft small', onclick: () => act({ t: 'dg.undo' }) }, '↩️ Undo'), h('button', { class: 'btn soft small', onclick: () => { if (confirm('Clear the whole drawing?')) act({ t: 'dg.clear' }); } }, '🧽 Clear'), h('button', { class: 'btn soft small', onclick: () => act({ t: 'dg.skip' }) }, '🔀 New word')),
          g.guesses.length ? h('p', { class: 'muted small center' }, p.name + ' guessed: ' + g.guesses.map((x) => x.text).join(', ')) : h('p', { class: 'wait' }, p.name + ' is watching you draw…'));
      } else {
        const guess = () => { const t = draft('dg-guess'); if (!t) return toast('Type a guess'); act({ t: 'dg.guess', text: t }); clearDraft('dg-guess'); };
        parts.push(h('p', { class: 'center' }, p.name + ' is drawing… ', h('b', { class: 'hint' }, g.hint)), canvas,
          h('div', { class: 'row' }, field('dg-guess', { placeholder: 'Your guess…', max: 40, enter: 'send', onEnter: guess }), h('button', { class: 'btn primary small', onclick: guess }, 'Guess')),
          g.guesses.length ? h('p', { class: 'muted small center' }, 'Tried: ' + g.guesses.map((x) => x.text).join(', ')) : null,
          h('button', { class: 'btn ghost', onclick: () => { if (confirm('Give up and see the word?')) act({ t: 'dg.giveup' }); } }, 'I give up'));
      }
    } else {
      const guesser = g.iAmDrawer ? p : r.me;
      parts.push(canvas, h('div', { class: 'banner ' + (g.outcome === 'got' ? 'good' : 'warm') + ' pop' }, g.outcome === 'got' ? guesser.name + ' guessed it: ' + g.word + ' 🎉' : 'It was “' + g.word + '”'),
        h('button', { class: 'btn primary', onclick: () => act({ t: 'dg.next' }) }, 'Next round · swap roles 🔁'));
    }
    return h('div', { class: 'stack' }, parts);
  }
  function drawStroke(ctx, s, W) {
    const k = W / 1000; ctx.strokeStyle = s.c; ctx.fillStyle = s.c; ctx.lineWidth = s.w * k * 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const pts = s.pts; ctx.beginPath(); ctx.moveTo(pts[0] * k, pts[1] * k);
    if (pts.length === 2) { ctx.arc(pts[0] * k, pts[1] * k, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill(); return; }
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i] * k, pts[i + 1] * k);
    ctx.stroke();
  }
  function redrawCanvas() {
    const cv = $('dg-canvas'); if (!cv || !S.room || !S.room.dg) return;
    const dpr = window.devicePixelRatio || 1; const W = Math.round(cv.clientWidth * dpr);
    if (cv.width !== W) { cv.width = W; cv.height = W; }
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fffaf5'; ctx.fillRect(0, 0, W, W);
    for (const s of S.room.dg.strokes) drawStroke(ctx, s, W);
    if (DG.cur && DG.cur.pts.length >= 2) drawStroke(ctx, DG.cur, W);
  }
  function wireCanvas() {
    const cv = $('dg-canvas'); if (!cv) return;
    redrawCanvas();
    if (cv._wired) return; cv._wired = true;
    const pos = (e) => { const b = cv.getBoundingClientRect(); return [Math.round(Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * 1000), Math.round(Math.max(0, Math.min(1, (e.clientY - b.top) / b.height)) * 1000)]; };
    const canDraw = () => S.room && S.room.dg && S.room.dg.iAmDrawer && S.room.dg.phase === 'draw';
    const flush = (final) => {
      if (!DG.cur) return;
      const pts = DG.cur.pts;
      if (pts.length >= 2 && (final || pts.length >= 400)) {
        act({ t: 'dg.stroke', pts, c: DG.cur.c, w: DG.cur.w });
        S.room.dg.strokes.push({ c: DG.cur.c, w: DG.cur.w, pts }); // show it right away; the server copy replaces it
        DG.cur = final ? null : { c: DG.cur.c, w: DG.cur.w, pts: pts.slice(-2) };
      } else if (final) DG.cur = null;
    };
    cv.addEventListener('pointerdown', (e) => { if (!canDraw()) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); DG.cur = { c: DG.color, w: DG.w, pts: pos(e) }; redrawCanvas(); });
    cv.addEventListener('pointermove', (e) => {
      if (!DG.cur) return; e.preventDefault();
      const [x, y] = pos(e); const n = DG.cur.pts.length; const dx = x - DG.cur.pts[n - 2], dy = y - DG.cur.pts[n - 1];
      if (dx * dx + dy * dy < 25) return;
      DG.cur.pts.push(x, y); flush(false); redrawCanvas();
    });
    const end = () => { flush(true); redrawCanvas(); };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  }
  window.addEventListener('resize', () => redrawCanvas());
  function afterRender() { if (view() === 'dg') wireCanvas(); }

  // ----- trivia about each other -----
  function tv(r) {
    const g = r.tv; const p = r.partner;
    const subj = g.aboutMe ? r.me : p;
    const lock = () => { const t = draft('tv-ans'); if (!t) return toast('Type your answer first'); act({ t: 'tv.answer', text: t }); clearDraft('tv-ans'); };
    const parts = [back('Trivia about us'),
      h('div', { class: 'score' }, [r.me, p].map((x, i) => { const s = i === 0 ? r.slot : (r.slot === 'a' ? 'b' : 'a'); return h('div', { class: 's', style: '--c:' + x.color }, h('b', null, g.score[s] + '/' + g.asked[s]), h('span', null, x.name + ' guessed right')); })),
      h('div', { class: 'qcard' }, h('div', { class: 'muted small' }, g.aboutMe ? 'About you · ' + p.name + ' guesses' : 'About ' + p.name + ' · you guess'), h('div', { class: 'q', style: 'margin-top:8px' }, g.aboutMe ? 'Your ' + g.q.charAt(0).toLowerCase() + g.q.slice(1) + '?' : p.name + '’s ' + g.q.charAt(0).toLowerCase() + g.q.slice(1) + '?'))];
    if (g.both) {
      const guesser = g.aboutMe ? p : r.me;
      const ansOf = (who) => (who === r.me ? g.mine : g.partnerAnswer);
      parts.push(ans(subj, ansOf(subj)), ans(guesser, ansOf(guesser)));
      if (g.judged == null) {
        if (g.aboutMe) parts.push(h('div', { class: 'card stack center' }, h('b', null, 'Did ' + p.name + ' get it right?'),
          h('div', { class: 'three', style: 'grid-template-columns:1fr 1fr' }, h('button', { class: 'btn good', onclick: () => act({ t: 'tv.judge', ok: true }) }, '✅ Yes!'), h('button', { class: 'btn bad', onclick: () => act({ t: 'tv.judge', ok: false }) }, '❌ Not quite'))));
        else parts.push(h('p', { class: 'wait' }, p.name + ' is deciding if you got it…'));
      } else parts.push(h('div', { class: 'banner ' + (g.judged ? 'good' : 'warm') + ' pop' }, g.judged ? 'Nailed it! 💞' : 'Not quite. Now you know! 😄'),
        h('button', { class: 'btn primary', onclick: () => act({ t: 'tv.next' }) }, 'Next question →'));
    } else if (g.mine) parts.push(ans(r.me, g.mine), h('p', { class: 'wait' }, 'Locked in. Waiting for ' + p.name + '…'));
    else parts.push(g.partnerLocked ? h('div', { class: 'banner warm' }, p.name + ' has answered 💌 Your turn!') : null,
      field('tv-ans', { placeholder: g.aboutMe ? 'The real answer…' : 'What would ' + p.name + ' say?', max: 120, enter: 'go', onEnter: lock }),
      h('button', { class: 'btn primary', onclick: lock }, 'Lock in 🔒'),
      h('p', { class: 'muted small center' }, 'Answers stay hidden until you both lock in.'));
    if (!g.both) parts.push(h('button', { class: 'btn ghost', onclick: () => act({ t: 'tv.next' }) }, 'Skip this one'));
    return h('div', { class: 'stack' }, parts);
  }

  // ----- truth or dare -----
  function td(r) {
    const g = r.td; const p = r.partner; const me = r.slot, them = me === 'a' ? 'b' : 'a';
    const parts = [back('Truth or dare'),
      h('div', { class: 'score' }, [[r.me, me], [p, them]].map(([x, s]) => h('div', { class: 's', style: '--c:' + x.color }, h('b', null, g.count[s].truth + ' · ' + g.count[s].dare), h('span', null, x.name + ': truths · dares'))))];
    if (!g.card) {
      if (g.turn === me) parts.push(h('h2', { class: 'center' }, 'Your turn. Truth or dare?'),
        h('div', { class: 'three', style: 'grid-template-columns:1fr 1fr' },
          h('button', { class: 'tdbtn truth', onclick: () => act({ t: 'td.pick', kind: 'truth' }) }, h('span', null, '🙊'), 'Truth'),
          h('button', { class: 'tdbtn dare', onclick: () => act({ t: 'td.pick', kind: 'dare' }) }, h('span', null, '😈'), 'Dare')));
      else parts.push(h('div', { class: 'card stack center' }, h('div', { style: 'font-size:48px' }, '🤭'), h('h2', null, p.name + ' is choosing…'), h('p', { class: 'wait' }, 'Truth or dare?')));
    } else {
      const forMe = g.card.for === me;
      parts.push(h('div', { class: 'qcard pop tdcard ' + g.card.kind }, h('div', { class: 'muted small' }, (g.card.kind === 'dare' ? '😈 Dare for ' : '🙊 Truth for ') + (forMe ? 'you' : p.name)), h('div', { class: 'q', style: 'margin-top:8px' }, g.card.text)));
      if (forMe) parts.push(h('p', { class: 'muted small center' }, g.card.kind === 'dare' ? 'Do it, then tap Done.' : 'Answer in chat or out loud, then tap Done.'),
        h('div', { class: 'three', style: 'grid-template-columns:1fr 1fr' }, h('button', { class: 'btn soft', onclick: () => act({ t: 'td.swap' }) }, '🔀 Another one'), h('button', { class: 'btn primary', onclick: () => act({ t: 'td.done' }) }, 'Done ✅')));
      else parts.push(h('p', { class: 'wait' }, 'Waiting for ' + p.name + '…'), h('button', { class: 'btn soft', onclick: () => act({ t: 'td.done' }) }, 'They did it ✅'));
    }
    return h('div', { class: 'stack' }, parts);
  }

  // ----- emoji riddles -----
  function er(r) {
    const g = r.er; const p = r.partner; const me = r.slot, them = me === 'a' ? 'b' : 'a';
    const go2 = () => { const t = draft('er-g'); if (!t) return toast('Type a guess'); act({ t: 'er.guess', text: t }); clearDraft('er-g'); };
    const parts = [back('Emoji riddles'), scoreboard(r, g.score),
      h('div', { class: 'qcard er-card' }, h('div', { class: 'muted small' }, 'Round ' + g.round + ' · ' + g.cat + ' · ' + g.words + (g.words === 1 ? ' word' : ' words')), h('div', { class: 'er-emoji' }, g.emoji),
        g.hint ? h('div', { class: 'er-hint' }, g.hint) : null)];
    const list = (arr) => arr && arr.length ? h('div', { class: 'er-guesses' }, arr.map((x) => h('span', { class: 'er-g ' + (x.ok ? 'ok' : 'no') }, (x.ok ? '✅ ' : '❌ ') + x.w))) : null;
    if (g.over) {
      parts.push(h('div', { class: 'banner ' + (g.winner === me ? 'good' : 'warm') + ' pop' }, 'It was “' + g.answer + '”. ' + (g.winner === 'd' ? 'You both got it at once! 🤝' : g.winner === me ? 'You got it first! 🎉' : g.winner === them ? p.name + ' got it first!' : 'Nobody got it this time 😅')),
        h('div', { class: 'ans', style: '--c:' + r.me.color }, h('div', { class: 'nm' }, nameTag(r.me)), list(g.mine) || h('span', { class: 'muted small' }, 'Gave up')),
        h('div', { class: 'ans', style: '--c:' + p.color }, h('div', { class: 'nm' }, nameTag(p)), list(g.partner.guesses) || h('span', { class: 'muted small' }, 'Gave up')),
        h('button', { class: 'btn primary', onclick: () => act({ t: 'er.next' }) }, 'Next riddle →'));
    } else {
      parts.push(list(g.mine));
      if (g.solved) parts.push(h('div', { class: 'banner good pop' }, 'You got it! 🎉'), h('p', { class: 'wait' }, 'Waiting for ' + p.name + '…'));
      else if (g.out) parts.push(h('div', { class: 'banner warm' }, 'Out of guesses'), h('p', { class: 'wait' }, 'Waiting for ' + p.name + '…'));
      else parts.push(field('er-g', { placeholder: 'Your guess…', max: 60, enter: 'go', onEnter: go2 }),
        h('button', { class: 'btn primary', onclick: go2 }, 'Guess (' + (g.tries - g.mine.length) + ' left)'),
        h('div', { class: 'three', style: 'grid-template-columns:1fr 1fr' },
          h('button', { class: 'btn soft', disabled: !!g.hint, onclick: () => act({ t: 'er.hint' }) }, '💡 Hint'),
          h('button', { class: 'btn ghost', onclick: () => act({ t: 'er.giveup' }) }, 'Give up')));
      parts.push(h('p', { class: 'muted small center' }, g.partner.solved ? p.name + ' solved it 👀' : g.partner.out ? p.name + ' is out of guesses' : g.partner.n ? p.name + ' has guessed ' + g.partner.n + (g.partner.n === 1 ? ' time' : ' times') : p.name + ' hasn’t guessed yet'),
        h('button', { class: 'btn ghost', onclick: () => act({ t: 'er.next' }) }, 'Skip this one'));
    }
    return h('div', { class: 'stack' }, parts);
  }

  // ----- uno -----
  const UNO_COL = { r: '#e8454f', y: '#f2c230', g: '#3fae5a', b: '#3b7de0' };
  const UNO_NAME = { r: 'Red', y: 'Yellow', g: 'Green', b: 'Blue' };
  const unoFace = (c) => { if (c === 'W') return '🌈'; if (c === 'W4') return '+4'; const v = c.slice(1); return v === 'S' ? '⊘' : v === 'R' ? '⇄' : v === 'D' ? '+2' : v; };
  const unoLabel = (c) => (c === 'W' ? 'Wild' : c === 'W4' ? 'Wild draw four' : UNO_NAME[c[0]] + ' ' + ({ S: 'skip', R: 'reverse', D: 'draw two' }[c.slice(1)] || c.slice(1)));
  function unoCard(c, o = {}) {
    const wild = c === 'W' || c === 'W4';
    return h(o.onclick ? 'button' : 'div', { class: 'uno-card' + (wild ? ' wild' : '') + (o.dim ? ' dim' : '') + (o.big ? ' big' : '') + (o.sel ? ' sel' : ''), style: wild ? null : '--uc:' + UNO_COL[c[0]], 'aria-label': unoLabel(c), onclick: o.onclick || null },
      h('span', { class: 'uc-in' }, unoFace(c)));
  }
  function unoPlayable(g, c) { const v = (x) => (x === 'W' || x === 'W4' ? x : x.slice(1)); return c === 'W' || c === 'W4' || c[0] === g.color || v(c) === v(g.top); }
  function uno(r) {
    const g = r.uno; const p = r.partner; const me = r.slot; const myTurn = g.turn === me && !g.winner;
    const U = S.uno || (S.uno = { wild: null });
    if (U.wild != null && (!myTurn || !g.hand[U.wild] || !/^W/.test(g.hand[U.wild]))) U.wild = null;
    const play = (i) => { const c = g.hand[i]; if (c === 'W' || c === 'W4') { U.wild = i; render(); return; } act({ t: 'uno.play', i }); };
    const lastTxt = (() => { const l = g.last; if (!l) return null; const who = l.by === me ? 'You' : p.name;
      if (l.act === 'draw') return who + ' drew a card'; if (l.act === 'pass') return who + ' passed';
      const c = l.card; const v = c === 'W' || c === 'W4' ? c : c.slice(1);
      return who + ' played ' + unoLabel(c) + (c === 'W' || c === 'W4' ? ' → ' + UNO_NAME[l.color] : '') + (v === 'D' || v === 'W4' || v === 'S' || v === 'R' ? (l.by === me ? ' · you go again' : ' · ' + p.name + ' goes again') : ''); })();
    const sorted = g.hand.map((c, i) => [c, i]).sort((x, y) => (x[0][0] + x[0]).localeCompare(y[0][0] + y[0]));
    const parts = [back('Uno'), simpleScore(r, g.score),
      h('div', { class: 'uno-opp' }, avatar(p, 'sm'), h('div', { class: 'uno-backs' }, Array.from({ length: Math.min(g.partnerCount, 14) }, () => h('i', { class: 'uno-back' }))), h('b', null, g.partnerCount + (g.partnerCount === 1 ? ' card · UNO!' : ' cards'))),
      h('div', { class: 'uno-table' },
        h('button', { class: 'uno-deck', 'aria-label': 'Draw a card', disabled: !myTurn || g.drew, onclick: () => act({ t: 'uno.draw' }) }, h('span', null, 'UNO'), h('small', null, 'Draw · ' + g.deckLeft)),
        unoCard(g.top, { big: true }),
        h('div', { class: 'uno-color', style: '--uc:' + UNO_COL[g.color] }, h('i'), UNO_NAME[g.color])),
      lastTxt ? h('p', { class: 'muted small center' }, lastTxt) : null];
    if (g.winner) parts.push(h('div', { class: 'banner ' + (g.winner === me ? 'good' : 'warm') + ' pop' }, g.winner === me ? 'UNO! You win! 🎉' : p.name + ' wins this one!'), h('button', { class: 'btn primary', onclick: () => act({ t: 'uno.again' }) }, 'Play again 🔁'));
    else parts.push(h('div', { class: 'banner' + (myTurn ? ' good' : '') }, myTurn ? (g.drew ? 'Play a card or pass' : 'Your turn ✨ Play a matching card or draw') : 'Waiting for ' + p.name + '…'));
    if (U.wild != null) parts.push(h('div', { class: 'card stack center pop' }, h('b', null, 'Choose a colour'), h('div', { class: 'uno-pick' }, ['r', 'y', 'g', 'b'].map((c) => h('button', { style: '--uc:' + UNO_COL[c], 'aria-label': UNO_NAME[c], onclick: () => { const i = U.wild; U.wild = null; act({ t: 'uno.play', i, color: c }); } }, UNO_NAME[c]))),
      h('button', { class: 'btn ghost small', onclick: () => { U.wild = null; render(); } }, 'Cancel')));
    parts.push(h('div', { class: 'uno-hand' }, sorted.map(([c, i]) => { const ok = myTurn && unoPlayable(g, c); return unoCard(c, { onclick: () => (ok ? play(i) : toast(myTurn ? 'That card doesn’t match' : 'Wait for your turn')), dim: myTurn && !ok, sel: U.wild === i }); })));
    if (myTurn && g.drew) parts.push(h('button', { class: 'btn soft', onclick: () => act({ t: 'uno.pass' }) }, 'Pass →'));
    if (g.winner && g.partnerHand && g.partnerHand.length) parts.push(h('p', { class: 'muted small center' }, p.name + ' still had: ' + g.partnerHand.map(unoLabel).join(', ')));
    parts.push(h('p', { class: 'muted small center' }, 'Only you can see your cards. Skip, reverse, +2 and +4 give you another turn.'));
    return h('div', { class: 'stack' }, parts);
  }


  // ----- bingo -----
  const BG_COL = ['#5cc8ff', '#ff7d7d', '#f4d35e', '#8fd694', '#c39bff'];
  const bgLetter = (n) => (n <= 15 ? 'B' : n <= 30 ? 'I' : n <= 45 ? 'N' : n <= 60 ? 'G' : 'O');
  function bingo(r) {
    const g = r.bingo; const p = r.partner; const me = r.slot; const them = me === 'a' ? 'b' : 'a';
    const myTurn = g.turn === me && !g.winner;
    const called = new Set(g.called);
    const win = new Set(g.winner ? g.winLine || [] : []);
    const cell = (i) => {
      const n = g.card[i]; const free = i === 12; const marked = g.marks[i]; const isCalled = free || called.has(n);
      return h('button', { class: 'bg-cell' + (marked ? ' on' : '') + (!marked && isCalled && !g.winner ? ' ready' : '') + (win.has(i) ? ' win' : '') + (free ? ' free' : ''),
        'aria-label': free ? 'Free space' : bgLetter(n) + ' ' + n + (marked ? ', marked' : ''), disabled: !!g.winner || free,
        onclick: () => { if (!isCalled) return toast(bgLetter(n) + '-' + n + ' hasn’t been called yet'); act({ t: 'bingo.mark', i }); } }, free ? '★' : String(n));
    };
    const parts = [back('Bingo'),
      h('div', { class: 'score' },
        h('div', { class: 's', style: '--c:' + r.me.color }, h('b', null, g.score[me]), h('span', null, r.me.name)),
        h('div', { class: 's' }, h('b', null, 'Game ' + g.round), h('span', null, g.left + ' left')),
        h('div', { class: 's', style: '--c:' + p.color }, h('b', null, g.score[them]), h('span', null, p.name)))];
    if (g.winner) {
      parts.push(h('div', { class: 'banner ' + (g.winner === me ? 'good' : 'warm') + ' pop' }, g.winner === me ? 'BINGO! You win! 🎉' : 'BINGO! ' + p.name + ' wins this one! 🎉'));
      parts.push(h('button', { class: 'btn primary', onclick: () => act({ t: 'bingo.again' }) }, 'Rematch 🔁'));
    } else {
      parts.push(h('div', { class: 'banner' + (myTurn ? ' good' : '') }, myTurn ? 'Your turn to call a number' : 'Waiting for ' + p.name + ' to call…'));
    }
    parts.push(h('div', { class: 'bg-call' },
      g.last ? h('div', { class: 'bg-ball', style: '--bc:' + BG_COL['BINGO'.indexOf(g.last.l)] }, h('small', null, g.last.l), h('b', null, String(g.last.n))) : h('div', { class: 'bg-ball empty' }, h('small', null, '🎱'), h('b', null, '?')),
      h('div', { class: 'bg-call-side' },
        h('span', { class: 'muted small' }, g.last ? 'Last number called' : 'No numbers yet'),
        !g.winner ? h('button', { class: 'btn primary', disabled: !myTurn, onclick: () => act({ t: 'bingo.call' }) }, myTurn ? '🎱 Call number' : p.name + '’s turn') : null)));
    parts.push(h('div', { class: 'bg-card' }, h('div', { class: 'bg-head' }, [...'BINGO'].map((l, k) => h('span', { style: '--bc:' + BG_COL[k] }, l))), h('div', { class: 'bg-grid' }, [...Array(25).keys()].map(cell))));
    if (!g.winner) parts.push(
      h('button', { class: 'btn bg-bingo', onclick: () => act({ t: 'bingo.claim' }) }, 'BINGO! 🎉'),
      h('button', { class: 'btn ghost small bg-auto' + (g.auto ? ' on' : ''), onclick: () => act({ t: 'bingo.auto', on: !g.auto }) }, (g.auto ? '☑️' : '⬜') + ' Auto-mark called numbers'));
    parts.push(h('div', { class: 'card bg-partner' },
      h('div', { class: 'bg-mini' }, [...Array(25).keys()].map((i) => h('i', { class: g.partnerMarks[i] ? 'on' : '' }))),
      h('div', { class: 'grow' }, h('b', null, p.name + '’s card'), h('div', { class: 'muted small' }, g.partnerMarked + ' of 25 marked'))));
    if (g.called.length) parts.push(h('div', { class: 'card stack' }, h('b', null, 'Called numbers (' + g.called.length + ')'),
      h('div', { class: 'bg-hist' }, g.called.slice().reverse().map((n, k) => h('span', { class: 'bg-chip' + (k === 0 ? ' last' : ''), style: '--bc:' + BG_COL['BINGO'.indexOf(bgLetter(n))] }, h('small', null, bgLetter(n)), String(n))))));
    parts.push(h('p', { class: 'muted small center' }, 'Take turns calling numbers. Tap a number on your card once it’s been called. Get a full row, column or diagonal, then press BINGO!'));
    return h('div', { class: 'stack' }, parts);
  }

  // ----- two truths and a lie -----
  function tt(r) {
    const g = r.tt; const p = r.partner; const me = r.slot, them = me === 'a' ? 'b' : 'a';
    const parts = [back('Two truths & a lie'),
      h('div', { class: 'score' }, [[r.me, me], [p, them]].map(([x, s2]) => h('div', { class: 's', style: '--c:' + x.color }, h('b', null, g.caught[s2] + ' · ' + g.fooled[s2]), h('span', null, x.name + ': caught · fooled'))))];
    if (g.phase === 'write') {
      if (g.iAmTeller) {
        const sendIt = () => { const a = draft('tt-1'), b = draft('tt-2'), l = draft('tt-l'); if (!a || !b || !l) return toast('Fill in all three'); act({ t: 'tt.write', truths: [a, b], lie: l }); ['tt-1', 'tt-2', 'tt-l'].forEach((k) => clearDraft(k)); };
        parts.push(h('h2', { class: 'center' }, 'Your turn: write about yourself'),
          h('label', { class: 'lbl', for: 'tt-1' }, '✅ Truth #1'), field('tt-1', { placeholder: 'Something true…', max: 140 }),
          h('label', { class: 'lbl', for: 'tt-2' }, '✅ Truth #2'), field('tt-2', { placeholder: 'Another true thing…', max: 140 }),
          h('label', { class: 'lbl', for: 'tt-l' }, '🤥 The lie'), field('tt-l', { placeholder: 'Something believable but false…', max: 140 }),
          h('button', { class: 'btn primary', onclick: sendIt }, 'Shuffle & send 🔀'),
          h('p', { class: 'muted small center' }, 'They get shuffled, so ' + p.name + ' can’t tell from the order.'));
      } else parts.push(h('div', { class: 'card stack center' }, h('div', { style: 'font-size:48px' }, '✍️'), h('h2', null, p.name + ' is writing…'), h('p', { class: 'wait' }, 'Two truths and one lie, coming up')));
      parts.push(h('p', { class: 'muted small center' }, 'One writes, the other guesses the lie, then you swap.'));
    } else {
      const done = g.phase === 'done';
      parts.push(h('div', { class: 'muted small center' }, done ? 'Round ' + g.round + ' result' : g.iAmTeller ? p.name + ' is guessing which one is your lie…' : 'Which one is ' + p.name + '’s lie?'));
      parts.push(h('div', { class: 'stack', style: 'gap:10px' }, g.items.map((txt, i) => {
        const isLie = g.lie === i; const picked = g.guess === i;
        const cls = 'opt tt-opt' + (done && isLie ? ' lie' : '') + (done && !isLie ? ' truth' : '') + (picked ? ' mine' : '');
        return h('button', { class: cls, disabled: done || g.iAmTeller, onclick: () => act({ t: 'tt.guess', i }) },
          h('span', { class: 'big' }, done || g.iAmTeller ? (isLie ? '🤥' : '✅') : ['1️⃣', '2️⃣', '3️⃣'][i]),
          h('span', { class: 'grow' }, txt, picked ? h('div', { class: 'muted small' }, (g.iAmTeller ? p.name : 'You') + ' picked this as the lie') : null));
      })));
      if (done) {
        const right = g.guess === g.lie; const iGuessed = !g.iAmTeller;
        parts.push(h('div', { class: 'banner ' + (right ? 'good' : 'warm') + ' pop' }, right ? (iGuessed ? 'You caught the lie! 🕵️' : p.name + ' caught your lie! 🕵️') : (iGuessed ? p.name + ' fooled you! 😏' : 'You fooled ' + p.name + '! 😏')),
          h('button', { class: 'btn primary', onclick: () => act({ t: 'tt.next' }) }, 'Swap: ' + (g.iAmTeller ? p.name + ' writes next' : 'your turn to write') + ' →'));
      } else if (!g.iAmTeller) parts.push(h('p', { class: 'muted small center' }, 'Tap the one you think is the lie.'));
    }
    return h('div', { class: 'stack' }, parts);
  }

  // ----- who's most likely to -----
  function ml(r) {
    const g = r.ml; const p = r.partner; const me = r.slot;
    const opt = (whoKey, person, slotOf) => {
      const picked = [g.mine === slotOf ? r.me : null, g.revealed && g.partnerPick === slotOf ? p : null].filter(Boolean);
      return h('button', { class: 'opt mlopt' + (g.mine === slotOf ? ' mine' : '') + (g.revealed && g.agreed && g.mine === slotOf ? ' win' : ''), disabled: !!g.mine, onclick: () => act({ t: 'ml.pick', who: whoKey }) },
        h('span', { class: 'big' }, avatar(person, 'sm')), h('span', { class: 'grow' }, whoKey === 'me' ? 'Me' : person.name, g.revealed ? h('div', { class: 'who' }, picked.map((x) => avatar(x, 'sm'))) : null));
    };
    let status;
    if (g.revealed) status = g.agreed ? h('div', { class: 'banner good pop' }, 'You agree! 💞') : h('div', { class: 'banner warm pop' }, 'You disagree. Make your case! 😄');
    else if (g.mine) status = h('p', { class: 'wait' }, 'Locked in. Waiting for ' + p.name + '…');
    else status = h('p', { class: 'muted center small' }, g.partnerPicked ? p.name + ' has picked 👀 Your turn!' : 'Pick in secret. Revealed when you both have.');
    return h('div', { class: 'stack' }, back('Most likely to'),
      h('p', { class: 'center muted small' }, 'Agreed ' + g.stats.agreed + ' of ' + g.stats.total),
      h('div', { class: 'qcard' }, h('div', { class: 'muted small' }, 'Who’s most likely to…'), h('div', { class: 'q', style: 'margin-top:8px' }, g.prompt + '?')),
      h('div', { class: 'three', style: 'grid-template-columns:1fr 1fr' }, opt('me', r.me, me), opt('them', p, me === 'a' ? 'b' : 'a')),
      status,
      h('button', { class: 'btn ' + (g.revealed ? 'primary' : 'soft'), onclick: () => act({ t: 'ml.next' }) }, g.revealed ? 'Next →' : 'Skip this one'));
  }

  // ----- chat -----
  function fmtChatTime(ts) { return T.fmtChatTime(ts, Date.now() + S.skew, tzPref()); }
  // text messages go through a small outbox: they show right away and send as soon as the connection is back
  function sendChat(id) {
    id = id || 'c-text';
    const text = draft(id); if (!text) return toast('Type a message first');
    S.chat.stickBottom = true;
    stopTyping();
    const o = { cid: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, at: Date.now() + S.skew };
    if (S.replyTo) { o.replyTo = S.replyTo.id; o.re = S.replyTo; }
    S.outbox.push(o); ls.set('outbox', S.outbox); S.replyTo = null;
    S.chat.messages.push({ cid: o.cid, pending: true, slot: S.room.slot, text, at: o.at, re: o.re });
    if (!tx({ t: 'chat.send', text, cid: o.cid, replyTo: o.replyTo })) toast('No connection. It will send when you’re back 📮');
    clearDraft(id);
    render();
    const el = $(id); if (el) el.focus();
  }
  function flushOutbox() {
    for (const o of S.outbox) {
      if (!S.chat.messages.some((x) => x.cid === o.cid)) S.chat.messages.push({ cid: o.cid, pending: true, slot: S.room.slot, text: o.text, at: o.at, re: o.re });
      tx({ t: 'chat.send', text: o.text, cid: o.cid, replyTo: o.replyTo });
    }
  }
  function takeReply() { const r = S.replyTo; S.replyTo = null; return r ? r.id : undefined; }

  // ---- photos + voice notes: bytes go over HTTP (stored in the database), the chat message just points at them ----
  const MEDIA = new Map(); // id -> { url, err }
  const authHeaders = () => ({ 'X-Room': S.session.code, 'X-Token': S.session.token });
  function mediaUrl(id) {
    const m = MEDIA.get(id);
    if (m) return m.url || null;
    MEDIA.set(id, {});
    fetch('/api/media/' + id, { headers: authHeaders() }).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); })
      .then((b) => { MEDIA.set(id, { url: URL.createObjectURL(b) }); render(); })
      .catch(() => { MEDIA.set(id, { err: true }); setTimeout(() => MEDIA.delete(id), 15000); render(); });
    return null;
  }
  async function upload(blob, type, purpose) {
    const r = await fetch('/api/media', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': type, ...(purpose ? { 'X-Purpose': purpose } : {}) }, body: blob });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Upload failed');
    return j.id;
  }
  function loadImage(file) {
    return new Promise((res, rej) => { const u = URL.createObjectURL(file); const im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('bad image')); }; im.src = u; });
  }
  async function compressImage(file) {
    const im = await loadImage(file);
    let max = 1280, q = 0.82, blob = null;
    for (let i = 0; i < 6; i++) {
      const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
      if (blob && blob.size <= 450 * 1024) break;
      max = Math.round(max * 0.8); q = Math.max(0.6, q - 0.06);
    }
    return blob;
  }
  function pickPhoto() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      if (isGif(f)) return sendGif(f);
      S.sending = 'photo'; render();
      try {
        const blob = await compressImage(f);
        const id = await upload(blob, 'image/jpeg');
        S.chat.stickBottom = true; act({ t: 'chat.send', mediaId: id, replyTo: takeReply() });
      } catch (e) { toast(e.message === 'bad image' ? 'Couldn’t read that photo. Try a JPG or PNG' : e.message); }
      S.sending = null; render();
    };
    inp.click();
  }
  // ---- GIFs: sent exactly as picked (no re-encoding) so they keep moving ----
  const GIF_MAX = 3 * 1024 * 1024;
  const isGif = (f) => f && (f.type === 'image/gif' || /\.gif$/i.test(f.name || ''));
  const mb = (n) => (n / 1024 / 1024).toFixed(1) + ' MB';
  async function sendGif(f) {
    if (f.size > GIF_MAX) return toast('That GIF is ' + mb(f.size) + '. GIFs can be up to 3 MB');
    const head = new Uint8Array(await f.slice(0, 6).arrayBuffer());
    if (String.fromCharCode(...head).slice(0, 4) !== 'GIF8') return toast('That doesn’t look like a GIF');
    S.sending = 'GIF'; S.picker = null; render();
    try { const id = await upload(f, 'image/gif'); S.chat.stickBottom = true; act({ t: 'chat.send', mediaId: id, replyTo: takeReply() }); }
    catch (e) { toast(e.message); }
    S.sending = null; render();
  }
  function pickGif() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/gif';
    inp.onchange = () => { const f = inp.files && inp.files[0]; if (!f) return; if (!isGif(f)) return toast('Pick a .gif file (photos go through 📷)'); sendGif(f); };
    inp.click();
  }
  // a GIF or photo pasted into the message box (some keyboards paste GIFs) is sent right away
  function onPaste(e) {
    const f = [...((e.clipboardData && e.clipboardData.files) || [])].find((x) => /^image\//.test(x.type)); if (!f) return;
    e.preventDefault();
    if (isGif(f)) return sendGif(f);
    S.sending = 'photo'; render();
    compressImage(f).then((b) => upload(b, 'image/jpeg')).then((id) => { S.chat.stickBottom = true; act({ t: 'chat.send', mediaId: id, replyTo: takeReply() }); })
      .catch((er) => toast(er.message === 'bad image' ? 'Couldn’t read that picture' : er.message)).finally(() => { S.sending = null; render(); });
  }
  // ---- built-in sticker pack (SVG files in /stickers, nothing to download from other sites) ----
  const STICKERS = [['love-you', 'love you'], ['miss-you', 'miss you'], ['hug', 'hugs'], ['kiss', 'mwah'], ['heart-eyes', 'obsessed'], ['big-heart', 'yours'], ['good-morning', 'good morning'], ['good-night', 'night night'], ['thinking-of-you', 'thinking of you'], ['coffee', 'coffee date?'], ['sorry', 'sorry'], ['yay', 'yay'], ['hmph', 'hmph'], ['call-me', 'call me?'], ['counting-days', 'counting days'], ['lol', 'LOL']];
  const stickerName = (k) => { const x = STICKERS.find((s2) => s2[0] === k); return x ? x[1] : 'sticker'; };
  const stickerImg = (k, cls) => h('img', { class: cls || 'sticker-img', src: '/stickers/' + k + '.svg', alt: 'Sticker: ' + stickerName(k), draggable: 'false' });
  function sendSticker(k) {
    S.picker = null; S.chat.stickBottom = true;
    act({ t: 'chat.send', sticker: k, replyTo: takeReply() }); render();
  }
  function pickerPanel() {
    const P = S.picker; const tab = (k, label) => h('button', { class: 'pk-tab' + (P.tab === k ? ' sel' : ''), onclick: () => { P.tab = k; render(); } }, label);
    return h('div', { class: 'picker-panel pop', role: 'dialog', 'aria-label': 'Stickers and GIFs' },
      h('div', { class: 'pk-tabs' }, tab('stickers', '💝 Stickers'), tab('gifs', '🎞️ GIFs'), h('span', { class: 'grow' }), h('button', { class: 'iconbtn sm', 'aria-label': 'Close stickers', onclick: () => { S.picker = null; render(); } }, '✕')),
      P.tab === 'stickers'
        ? h('div', { class: 'sticker-grid' }, STICKERS.map(([k, n]) => h('button', { class: 'stk', 'aria-label': 'Send sticker ' + n, onclick: () => sendSticker(k) }, stickerImg(k))))
        : h('div', { class: 'stack center gif-pane' },
          h('div', { class: 'gif-ico' }, '🎞️'),
          h('button', { class: 'btn primary', onclick: pickGif, disabled: !!S.sending }, 'Pick a GIF from your phone'),
          h('p', { class: 'muted small' }, 'GIFs stay animated. Up to 3 MB each.'),
          h('p', { class: 'muted small' }, 'Tip: save a GIF from your keyboard or the web to your gallery, then pick it here. You can also paste a GIF into the message box.')));
  }
  // voice: tap 🎤 to record, tap ✓ to send, ✕ to cancel; stops by itself at 60s
  const REC = { rec: null, stream: null, start: 0, timer: null, chunks: [], cancel: false };
  const VOICE_MAX = 60;
  function voiceMime() {
    if (!window.MediaRecorder) return null;
    for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) if (MediaRecorder.isTypeSupported(t)) return t;
    return '';
  }
  async function startVoice() {
    const mime = voiceMime();
    if (mime === null || !navigator.mediaDevices) return toast('This browser can’t record voice notes');
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { return toast('Allow the microphone to send voice notes 🎤'); }
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
    Object.assign(REC, { rec, stream, start: Date.now(), chunks: [], cancel: false });
    rec.ondataavailable = (e) => { if (e.data && e.data.size) REC.chunks.push(e.data); };
    rec.onstop = async () => {
      clearInterval(REC.timer); stream.getTracks().forEach((t) => t.stop());
      const dur = Math.min(VOICE_MAX, (Date.now() - REC.start) / 1000);
      const type = (rec.mimeType || mime || 'audio/webm').split(';')[0];
      const blob = new Blob(REC.chunks, { type });
      REC.rec = null; render();
      if (REC.cancel) return;
      if (dur < 0.7 || !blob.size) return toast('Hold on a little longer to record');
      S.sending = 'voice'; render();
      try { const id = await upload(blob, type); S.chat.stickBottom = true; act({ t: 'chat.send', mediaId: id, dur: Math.round(dur * 10) / 10, replyTo: takeReply() }); }
      catch (e) { toast(e.message); }
      S.sending = null; render();
    };
    rec.start(250);
    REC.timer = setInterval(() => { if ((Date.now() - REC.start) / 1000 >= VOICE_MAX) stopVoice(false); else render(); }, 500);
    render();
  }
  function stopVoice(cancel) { if (!REC.rec) return; REC.cancel = !!cancel; try { REC.rec.stop(); } catch {} }
  const fmtDur = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  // one shared player so only one voice note plays at a time
  const PLAY = { id: null, audio: null };
  function playVoice(id) {
    if (PLAY.id === id && PLAY.audio) { if (PLAY.audio.paused) PLAY.audio.play().catch(() => {}); else PLAY.audio.pause(); render(); return; }
    if (PLAY.audio) PLAY.audio.pause();
    let url = mediaUrl(id);
    if (!url) {
      PLAY.want = id; toast('Loading the voice note…');
      const end = Date.now() + 15000;
      const wait = () => { const m = MEDIA.get(id) || {}; if (PLAY.want !== id) return; if (m.url) { PLAY.want = null; playVoice(id); } else if (!m.err && Date.now() < end) setTimeout(wait, 120); else toast('Couldn’t load this voice note'); };
      return void setTimeout(wait, 120);
    }
    PLAY.want = null;
    const a = new Audio(url); PLAY.id = id; PLAY.audio = a;
    a.ontimeupdate = () => { const bar = document.querySelector('[data-vbar="' + id + '"]'); const m = S.chat.messages.find((x) => x.mediaId === id); const d = (m && m.dur) || a.duration || 1; if (bar) bar.style.width = Math.min(100, (a.currentTime / d) * 100) + '%'; };
    a.onended = a.onpause = () => render();
    a.play().then(render).catch(() => toast('Couldn’t play this voice note on this phone'));
  }
  function msgBody(m) {
    if (m.kind === 'image') {
      const u = mediaUrl(m.mediaId); const st = MEDIA.get(m.mediaId) || {};
      return u ? h('img', { class: 'chat-img', src: u, alt: 'photo', onclick: () => { S.viewer = u; render(); } })
        : h('div', { class: 'chat-img ph' }, st.err ? 'Photo couldn’t load' : 'Loading photo…');
    }
    if (m.kind === 'gif') {
      const u = mediaUrl(m.mediaId); const st = MEDIA.get(m.mediaId) || {};
      return u ? h('div', { class: 'gif-wrap' }, h('img', { class: 'chat-img gif', src: u, alt: 'GIF', onclick: () => { S.viewer = u; render(); } }), h('span', { class: 'gif-tag' }, 'GIF'))
        : h('div', { class: 'chat-img ph' }, st.err ? 'GIF couldn’t load' : 'Loading GIF…');
    }
    if (m.kind === 'sticker') return stickerImg(m.text);
    if (m.kind === 'voice') {
      mediaUrl(m.mediaId); // fetch ahead so a tap plays right away
      const playing = PLAY.id === m.mediaId && PLAY.audio && !PLAY.audio.paused;
      return h('div', { class: 'voice' }, h('button', { class: 'vplay', 'aria-label': playing ? 'Pause voice note' : 'Play voice note', onclick: () => playVoice(m.mediaId) }, playing ? '❚❚' : '▶'),
        h('div', { class: 'vtrack' }, h('i', { 'data-vbar': String(m.mediaId), style: 'width:' + (PLAY.id === m.mediaId && PLAY.audio ? Math.min(100, (PLAY.audio.currentTime / (m.dur || 1)) * 100) : 0) + '%' })),
        h('span', { class: 'vdur' }, '🎤 ' + fmtDur(m.dur || 0)));
    }
    return m.text;
  }
  // ----- reactions, replies, unsend, seen marks -----
  const REACTS = ['❤️', '😂', '😮', '😢', '👍', '🔥'];
  const snippet = (m) => (m.kind === 'image' ? '📷 Photo' : m.kind === 'voice' ? '🎤 Voice note' : m.kind === 'gif' ? '🎞️ GIF' : m.kind === 'sticker' ? '💝 Sticker: ' + stickerName(m.text) : String(m.text || '').slice(0, 120));
  const kindWord = (k) => (k === 'image' ? 'photo' : k === 'voice' ? 'voice note' : k === 'gif' ? 'GIF' : k === 'sticker' ? 'sticker' : 'message');
  function tick(r, m) {
    if (m.pending) return h('span', { class: 'tick wait', title: 'Waiting to send' }, '🕓');
    const c = r.chat || {};
    if (m.id <= (c.partnerRead || 0)) return h('span', { class: 'tick seen', title: 'Seen' }, '✓✓');
    if (m.id <= (c.partnerDelivered || 0)) return h('span', { class: 'tick', title: 'Delivered' }, '✓✓');
    return h('span', { class: 'tick', title: 'Sent' }, '✓');
  }
  function lastMineStatus(r, list) {
    const mine = list.filter((m) => m.slot === r.slot && !m.del);
    const last = mine[mine.length - 1]; if (!last) return null;
    if (list.slice(list.indexOf(last) + 1).some((m) => m.slot !== r.slot)) return null; // they already answered
    const c = r.chat || {};
    const t = last.pending ? (S.conn === 'online' && navigator.onLine !== false ? 'Sending…' : 'Waiting for connection…') : last.id <= (c.partnerRead || 0) ? 'Seen' : last.id <= (c.partnerDelivered || 0) ? 'Delivered' : 'Sent';
    return h('div', { class: 'seen-line' + (t === 'Seen' ? ' on' : '') }, t);
  }
  function quote(r, re) {
    const who = re.slot === r.slot ? r.me : r.partner;
    return h('button', { class: 'quote', style: '--c:' + who.color, onclick: (e) => { e.stopPropagation(); jumpTo(re.id); } },
      h('b', null, who.name), h('span', null, re.del ? '🚫 Message unsent' : snippet(re)));
  }
  function msgMenu(r, m) {
    const mine = m.slot === r.slot; const myRx = m.rx && m.rx[r.slot];
    return h('div', { class: 'msg-menu pop' + (mine ? ' me' : '') },
      h('div', { class: 'rx-pick' }, REACTS.map((e) => h('button', { class: myRx === e ? 'sel' : '', 'aria-label': 'React ' + e, onclick: (ev) => { ev.stopPropagation(); S.menu = null; act({ t: 'chat.react', id: m.id, e }); render(); } }, e))),
      h('div', { class: 'row' },
        h('button', { class: 'btn soft small', onclick: (ev) => { ev.stopPropagation(); S.menu = null; S.replyTo = { id: m.id, slot: m.slot, text: snippet(m), kind: m.kind || null }; render(); const el = $(S.mini ? 'm-text' : 'c-text'); if (el) el.focus(); } }, '↩ Reply'),
        h('button', { class: 'btn soft small', onclick: (ev) => { ev.stopPropagation(); S.menu = null; act({ t: 'chat.pin', id: m.id, on: !isPinned(m.id) }); render(); } }, isPinned(m.id) ? '📌 Unpin' : '📌 Pin'),
        !m.kind ? h('button', { class: 'btn soft small', onclick: (ev) => { ev.stopPropagation(); S.menu = null; copy(m.text, 'Copied'); render(); } }, 'Copy') : null,
        mine ? h('button', { class: 'btn bad small', onclick: (ev) => { ev.stopPropagation(); if (!confirm('Unsend this ' + kindWord(m.kind) + '? It disappears for both of you.')) return; S.menu = null; act({ t: 'chat.unsend', id: m.id }); } }, 'Unsend') : null));
  }
  const isPinned = (id) => !!(S.room && (S.room.pins || []).some((x) => x.id === id));
  // pinned bar at the top of the chat: newest pin shows; ▾ opens all of them. Tap one to jump to it.
  function pinThumb(p) {
    if (p.kind === 'sticker') return stickerImg(p.text, 'pin-stk');
    if ((p.kind === 'image' || p.kind === 'gif') && p.mediaId) { const u = mediaUrl(p.mediaId); return u ? h('img', { class: 'pin-thumb', src: u, alt: '' }) : h('span', { class: 'pin-thumb ph' }); }
    return null;
  }
  function pinnedBar(r) {
    const pins = (r.pins || []).slice().reverse(); if (!pins.length) return null;
    const who = (p) => (p.slot === r.slot ? r.me : r.partner);
    const row = (p, main) => h('div', { class: 'pin-row' + (main ? ' main' : ''), style: '--c:' + who(p).color },
      h('button', { class: 'pin-go grow', 'aria-label': 'Jump to pinned message', onclick: () => { S.pinsOpen = false; jumpTo(p.id); } },
        h('span', { class: 'pin-ic' }, '📌'), pinThumb(p),
        h('span', { class: 'pin-txt' }, h('b', null, who(p).name), h('span', null, snippet(p)))),
      main && pins.length > 1 ? h('button', { class: 'pin-more', 'aria-label': S.pinsOpen ? 'Hide pinned messages' : 'Show all pinned messages', onclick: () => { S.pinsOpen = !S.pinsOpen; render(); } }, pins.length + (S.pinsOpen ? ' ▴' : ' ▾'))
        : h('button', { class: 'pin-x', 'aria-label': 'Unpin', onclick: () => act({ t: 'chat.pin', id: p.id, on: false }) }, '✕'));
    return h('div', { class: 'pinned-bar' + (S.pinsOpen ? ' open' : ''), id: 'pinned-bar' },
      S.pinsOpen ? [h('div', { class: 'pin-head' }, h('b', null, '📌 Pinned (' + pins.length + ')'), h('button', { class: 'pin-more', onclick: () => { S.pinsOpen = false; render(); } }, 'Done')), h('div', { class: 'pin-list' }, pins.map((p) => row(p, false)))] : row(pins[0], true));
  }
  function bubble(r, m) {
    const mine = m.slot === r.slot; const who = mine ? r.me : r.partner;
    if (m.del) return h('div', { class: 'msg' + (mine ? ' me' : ' them'), 'data-mid': String(m.id) }, h('div', { class: 'bubble gone' + (mine ? ' me' : ' them'), style: '--c:' + who.color }, '🚫 ' + (mine ? 'You unsent a message' : who.name + ' unsent a message')));
    const rx = m.rx ? Object.entries(m.rx) : [];
    const open = S.menu === m.id && !m.pending;
    const tap = (e) => { if (m.pending || e.target.closest('img.chat-img,button,a,.voice')) return; S.menu = S.menu === m.id ? null : m.id; render(); };
    return h('div', { class: 'msg' + (mine ? ' me' : ' them') + (rx.length ? ' has-rx' : ''), 'data-mid': m.id ? String(m.id) : null },
      h('div', { class: 'bubble' + (mine ? ' me' : ' them') + (m.kind ? ' media' : '') + (m.kind === 'sticker' ? ' stk-b' : '') + (m.pending ? ' pending' : '') + (open ? ' picked' : '') + (S.flash === m.id ? ' flash' : ''), style: '--c:' + who.color, onclick: tap },
        h('div', { class: 'meta' }, nameTag(who), ' · ' + fmtChatTime(m.at), m.id && isPinned(m.id) ? h('span', { class: 'pinned-mark', title: 'Pinned' }, '📌') : null, mine ? tick(r, m) : null),
        m.re ? quote(r, m.re) : null,
        msgBody(m)),
      rx.length ? h('button', { class: 'rx', 'aria-label': 'Reactions', onclick: () => { S.menu = m.id; render(); } }, rx.length === 2 && rx[0][1] === rx[1][1] ? rx[0][1] + ' 2' : rx.map(([, e]) => e).join(' ')) : null,
      open ? msgMenu(r, m) : null);
  }
  const chatList = (r, msgs) => [msgs.map((m) => bubble(r, m)), lastMineStatus(r, msgs)];
  // jump to a quoted / searched message, loading older history until it shows up
  function jumpTo(id) {
    if (!id) return;
    S.search = null;
    if (view() !== 'chat') { S.mini = false; go('chat'); }
    S.chat.jump = id; S.chat.jumpTries = 0; continueJump(); render();
  }
  function continueJump() {
    const id = S.chat.jump;
    if (S.chat.messages.some((x) => x.id === id)) {
      S.chat.jump = null; S.flash = id;
      setTimeout(() => { const el = document.querySelector('#chat-list [data-mid="' + id + '"]'); if (el) el.scrollIntoView({ block: 'center' }); }, 60);
      setTimeout(() => { if (S.flash === id) { S.flash = null; render(); } }, 1800);
      return;
    }
    if (!S.chat.loaded || S.chat.loading) return;
    if (!S.chat.hasMore || S.chat.jumpTries++ > 15 || !S.chat.messages.length) { S.chat.jump = null; toast('Couldn’t find that message'); return; }
    S.chat.loading = true; tx({ t: 'chat.load', before: S.chat.messages[0].id });
  }
  const draftShown = {};
  // simple line icons for the composer (stroke follows the text colour, so they stay on-theme)
  const ICONS = {
    camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1.1-1.6A1.5 1.5 0 0 1 10 3.8h4a1.5 1.5 0 0 1 1.2.6L16.3 6h1.2A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.4" r="3.4"/>',
    smile: '<circle cx="12" cy="12" r="8.5"/><path d="M8.3 14a4.2 4.2 0 0 0 7.4 0"/><path d="M9.2 9.6h.01M14.8 9.6h.01" stroke-width="2.6"/>',
    mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.8M9 20.8h6"/>',
    send: '<path d="M12 19V5.5M6.2 11.3 12 5.5l5.8 5.8" stroke-width="2.4"/>',
  };
  function icon(n) { const e = document.createElement('span'); e.className = 'ico'; e.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[n] + '</svg>'; return e; }
  function growBox(el) { if (!el || el.tagName !== 'TEXTAREA') return; el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 2, 190) + 'px'; }
  function composer(r, id) {
    draftShown[id] = !!draft(id);
    if (REC.rec) {
      const s = Math.min(VOICE_MAX, (Date.now() - REC.start) / 1000);
      return h('div', { class: 'chat-compose rec' },
        h('button', { class: 'iconbtn', 'aria-label': 'Cancel recording', onclick: () => stopVoice(true) }, '✕'),
        h('div', { class: 'recbar grow' }, h('span', { class: 'rdot' }), 'Recording ' + fmtDur(s) + ' / 1:00'),
        h('button', { class: 'btn primary small', 'aria-label': 'Send voice note', onclick: () => stopVoice(false) }, 'Send 🎤'));
    }
    const rp = S.replyTo;
    const box = field(id, { multiline: true, placeholder: S.sending ? 'Sending ' + S.sending + '…' : 'Message ' + r.partner.name + '…', max: 800, cls: 'chat-input', onEnter: () => sendChat(id), oninput: (v) => { typing(!!v.trim()); growBox($(id)); if (!v.trim() !== !draftShown[id]) render(); } });
    box.onpaste = onPaste;
    const out = h('div', { class: 'compose-wrap' }, S.picker && S.picker.for === id ? pickerPanel() : null, rp ? h('div', { class: 'reply-bar' },
      h('div', { class: 'grow' }, h('b', null, '↩ Replying to ' + (rp.slot === r.slot ? 'yourself' : r.partner.name)), h('span', { class: 'muted small' }, rp.text)),
      h('button', { class: 'iconbtn sm', 'aria-label': 'Cancel reply', onclick: () => { S.replyTo = null; render(); } }, '✕')) : null,
      h('div', { class: 'chat-compose' },
        h('div', { class: 'input-wrap' }, box,
          h('div', { class: 'in-tools', role: 'toolbar', 'aria-label': 'Attach' },
            h('button', { class: 'iconbtn att', 'aria-label': 'Send a photo', disabled: !!S.sending, onclick: pickPhoto }, icon('camera')),
            h('button', { class: 'iconbtn att stk-btn' + (S.picker && S.picker.for === id ? ' on' : ''), 'aria-label': 'Stickers and GIFs', disabled: !!S.sending, onclick: () => { S.picker = S.picker && S.picker.for === id ? null : { tab: (S.picker && S.picker.tab) || 'stickers', for: id }; S.menu = null; render(); } }, icon('smile')),
            h('button', { class: 'iconbtn att mic', 'aria-label': 'Record a voice note', disabled: !!S.sending, onclick: startVoice }, icon('mic'))),
          h('button', { class: 'send rnd', onclick: () => sendChat(id), 'aria-label': 'Send', disabled: !draft(id) || !!S.sending }, icon('send'), h('span', { class: 'sr' }, 'Send')))));
    requestAnimationFrame(() => growBox($(id)));
    return out;
  }
  const typingLine = (p) => S.partnerTyping ? h('div', { class: 'bubble them typing-line pop', style: '--c:' + p.color, role: 'status' }, h('span', { class: 'tdots' }, h('i'), h('i'), h('i')), p.name + ' is typing…') : null;
  function chat(r) {
    const p = r.partner;
    const loadOlder = () => {
      if (!S.chat.hasMore || S.chat.loading || !S.chat.messages.length) return;
      S.chat.loading = true;
      tx({ t: 'chat.load', before: S.chat.messages[0].id });
    };
    if (S.search) return h('div', { class: 'chat-screen' }, chatHead(r), searchPanel(r));
    return h('div', { class: 'chat-screen' },
      chatHead(r), pinnedBar(r),
      h('div', { class: 'chat-list', id: 'chat-list', onscroll: (e) => { if (e.target.scrollTop < 64 && !S.chat.jump) loadOlder(); } },
        S.chat.loading && S.chat.hasMore ? h('p', { class: 'muted small center' }, 'Loading earlier messages…') : null,
        S.chat.hasMore && !S.chat.loading ? h('button', { class: 'btn ghost small', style: 'width:auto;margin:0 auto', onclick: loadOlder }, 'Load earlier') : null,
        !S.chat.loaded && S.chat.loading ? h('p', { class: 'wait' }, 'Opening your chat…') : null,
        S.chat.loaded && !S.chat.messages.length ? h('p', { class: 'muted center', style: 'margin:auto' }, 'No messages yet. Say hi 💌') : null,
        chatList(r, S.chat.messages),
        typingLine(p)),
      composer(r, 'c-text'));
  }
  function presence(p) {
    if (p.online) return h('span', { class: 'presence on' }, h('i'), 'Online now');
    return h('span', { class: 'presence' }, h('i'), 'Last seen ' + seenAt(p.lastSeen));
  }
  function chatHead(r) {
    const p = r.partner;
    return h('div', { class: 'top chat-head' },
      h('button', { class: 'iconbtn', 'aria-label': 'Back', onclick: () => { if (S.search) { S.search = null; render(); } else go('home'); } }, '←'),
      avatar(p, 'sm'),
      h('div', { class: 'who grow' }, h('b', null, p.name), S.partnerTyping ? h('span', { class: 'presence on' }, h('i'), 'typing…') : presence(p)),
      h('button', { class: 'iconbtn' + (S.search ? ' on' : ''), 'aria-label': 'Search the chat', onclick: () => { S.search = S.search ? null : { q: '', kind: null, results: null, loading: false }; S.draft['s-q'] = ''; S.menu = null; render(); if (S.search) setTimeout(() => { const el = $('s-q'); if (el) el.focus(); }, 30); } }, '🔍'));
  }
  // ----- search -----
  let searchT = null;
  function runSearch() {
    const s2 = S.search; if (!s2) return;
    clearTimeout(searchT);
    if (!s2.kind && s2.q.trim().length < 2) { s2.results = null; s2.loading = false; render(); return; }
    s2.loading = true;
    searchT = setTimeout(() => tx({ t: 'chat.search', q: s2.q.trim(), kind: s2.kind }), s2.kind ? 0 : 250);
  }
  function hilite(text, q) {
    const i = text.toLowerCase().indexOf(q.toLowerCase()); if (!q || i < 0) return text.slice(0, 160);
    const start = Math.max(0, i - 40);
    return [start ? '…' : '', text.slice(start, i), h('mark', null, text.slice(i, i + q.length)), text.slice(i + q.length, i + q.length + 100)];
  }
  function searchPanel(r) {
    const s2 = S.search;
    const chip = (k, label) => h('button', { class: 'theme-chip' + ((s2.kind || null) === k ? ' sel' : ''), onclick: () => { s2.kind = k; s2.results = null; runSearch(); render(); } }, label);
    const res = s2.results;
    const who = (m) => (m.slot === r.slot ? r.me : r.partner);
    let body;
    if (s2.loading && !res) body = h('p', { class: 'wait' }, 'Searching…');
    else if (!res) body = h('p', { class: 'muted center small' }, 'Type at least 2 letters to search your messages.');
    else if (!res.length) body = h('p', { class: 'muted center' }, s2.kind === 'image' ? 'No photos or GIFs yet 📷' : s2.kind === 'voice' ? 'No voice notes yet 🎤' : 'Nothing found for “' + s2.q.trim() + '”');
    else if (s2.kind === 'image') body = h('div', { class: 'photo-grid' }, res.map((m) => { const u = mediaUrl(m.mediaId); return u ? h('img', { src: u, alt: 'photo from ' + fmtChatTime(m.at), onclick: () => { S.viewer = u; render(); } }) : h('div', { class: 'ph' }, '…'); }));
    else body = h('div', { class: 'stack', style: 'gap:8px' }, res.map((m) => h('div', { class: 'found', style: '--c:' + who(m).color, onclick: (e) => { if (!e.target.closest('button')) jumpTo(m.id); } },
      h('div', { class: 'meta' }, nameTag(who(m)), ' · ' + fmtChatTime(m.at)),
      s2.kind === 'voice' ? msgBody(m) : h('div', null, hilite(m.text, s2.q.trim())))));
    return h('div', { class: 'chat-list search' },
      s2.kind ? null : field('s-q', { placeholder: 'Search messages…', max: 60, enter: 'search', oninput: (v) => { s2.q = v; runSearch(); } }),
      h('div', { class: 'themes' }, chip(null, '💬 Messages'), chip('image', '📷 Photos & GIFs'), chip('voice', '🎤 Voice notes')),
      res && res.length >= 60 ? h('p', { class: 'muted small center' }, 'Showing the newest 60') : null,
      body);
  }
  // ---- small chat panel that floats over games, so you can talk while you play ----
  const MINI_VIEWS = () => [...GAME_VIEWS, 'watch', 'pet'];
  function openMini() { S.mini = true; S.chat.stickBottom = true; enterChat(); render(); }
  function closeMini() { if (!S.mini) return; S.mini = false; leaveChat(); render(); }
  function miniChat(r) {
    if (!MINI_VIEWS().includes(view())) return null;
    const unread = r.chat && r.chat.unread;
    if (!S.mini) return h('button', { class: 'mini-fab', 'aria-label': 'Open chat', onclick: openMini }, '💬', unread ? h('span', { class: 'badge' }, unread > 99 ? '99+' : String(unread)) : null);
    const msgs = S.chat.messages.slice(-60);
    return h('div', { class: 'mini-chat', role: 'dialog', 'aria-label': 'Chat' },
      h('div', { class: 'mini-head' }, h('span', { class: 'mh-av' }, avatar(r.partner, 'xs')), h('b', { class: 'grow' }, 'Chat with ' + r.partner.name),
        h('button', { class: 'iconbtn sm', 'aria-label': 'Open full chat', onclick: () => { S.mini = false; go('chat'); } }, '⤢'),
        h('button', { class: 'iconbtn sm', 'aria-label': 'Close chat', onclick: closeMini }, '✕')),
      h('div', { class: 'mini-list', id: 'mini-list' },
        !S.chat.loaded ? h('p', { class: 'wait small' }, 'Opening chat…') : (!msgs.length ? h('p', { class: 'muted small center' }, 'No messages yet. Say hi 💌') : null),
        chatList(r, msgs), typingLine(r.partner)),
      composer(r, 'm-text'));
  }
  function viewer() {
    if (!S.viewer) return null;
    return h('div', { class: 'viewer', onclick: () => { S.viewer = null; render(); } }, h('img', { src: S.viewer, alt: 'photo' }), h('button', { class: 'iconbtn', 'aria-label': 'Close photo' }, '✕'));
  }

  // ----- cute animal cards + couple level -----
  const AN = window.OurRoomAnimals || { ANIMALS: [], BY_ID: {}, RARITIES: [], draw: () => '' };
  const RNAME = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };
  function svgEl(html) { const d = document.createElement('div'); d.className = 'art'; d.innerHTML = html; return d; }
  const CARD_TPL = {};
  function tiltCard(c) {
    const move = (e) => {
      const r = c.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      c.style.setProperty('--mx', (x * 100).toFixed(0) + '%'); c.style.setProperty('--my', (y * 100).toFixed(0) + '%');
      c.style.transform = 'perspective(700px) rotateY(' + ((x - 0.5) * 16).toFixed(1) + 'deg) rotateX(' + ((0.5 - y) * 12).toFixed(1) + 'deg)'; c.classList.add('tilt');
    };
    const end = () => { c.style.transform = ''; c.classList.remove('tilt'); };
    c.addEventListener('pointermove', move); c.addEventListener('pointerleave', end); c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  }
  function animalCard(id, o) {
    const a = AN.BY_ID[id]; o = o || {};
    const has = !!o.show;
    const c = h(o.tag || 'div', { class: 'acard r-' + a.r + (has ? '' : ' locked') + (o.big ? ' big' : ''), onclick: o.onclick || null, 'data-card': id, 'aria-label': has ? a.name + ', ' + RNAME[a.r] : 'Locked ' + RNAME[a.r] + ' card' });
    const tk = id + (has ? '+' : '-') + (o.big ? 'B' : ''); // each card's markup is parsed once, then copied (cheaper on a phone)
    if (!CARD_TPL[tk]) { const t = document.createElement('template'); t.innerHTML = AN.cardInner(id, { show: has, big: !!o.big }); CARD_TPL[tk] = t; }
    c.appendChild(CARD_TPL[tk].content.cloneNode(true));
    const inn = c.firstChild;
    if (o.count > 1) inn.appendChild(h('span', { class: 'cnt' }, '×' + o.count));
    if (o.who) inn.appendChild(h('span', { class: 'who2' }, o.who));
    if (o.big && has) tiltCard(c);
    return c;
  }
  const PACK_SVG = '<svg viewBox="0 0 120 160" width="120" height="160" aria-hidden="true"><defs><linearGradient id="pk1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb3d9"/><stop offset=".5" stop-color="#b79cff"/><stop offset="1" stop-color="#7fb5ff"/></linearGradient></defs><path d="M14 14 L22 8 L30 14 L38 8 L46 14 L54 8 L62 14 L70 8 L78 14 L86 8 L94 14 L102 8 L106 14 L106 146 L98 152 L90 146 L82 152 L74 146 L66 152 L58 146 L50 152 L42 146 L34 152 L26 146 L18 152 L14 146 Z" fill="url(#pk1)" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M20 20 L100 20 L100 140 L20 140 Z" fill="none" stroke="rgba(255,255,255,.7)" stroke-width="1.5" stroke-dasharray="3 4"/><path d="M60 112 C40 98 44 76 54 77 C58 77.5 60 81 60 83 C60 81 62 77.5 66 77 C76 76 80 98 60 112 Z" fill="#fff" opacity=".95"/><path d="M60 34 l4 9 10 1-7.5 6.5 2.5 10-9-5.5-9 5.5 2.5-10L46 44l10-1z" fill="#fff6c8"/><path d="M24 24 L52 140" stroke="rgba(255,255,255,.35)" stroke-width="10"/></svg>';
  function levelCard(r) {
    const L = r.lvl; if (!L) return null; const c = r.cards;
    const pct = Math.max(3, Math.round((L.into / L.need) * 100));
    return h('button', { class: 'lvl-card', onclick: () => go('cards') },
      h('span', { class: 'lvl-badge' }, h('small', null, 'LV'), String(L.level)),
      h('span', { class: 'grow' },
        h('b', null, L.title),
        h('span', { class: 'bar' }, h('i', { style: 'width:' + pct + '%' })),
        h('span', { class: 'muted small' }, (L.need - L.into) + ' XP to level ' + (L.level + 1) + ' · chat, play and answer together')),
      c && (c.pulls || c.freeReady) ? h('span', { class: 'badge' }, '🎴 ' + (c.pulls + (c.freeReady ? 1 : 0))) : null);
  }
  function openPack(kind) {
    if (S.reveal && !S.reveal.done) return;
    S.reveal = { waiting: true }; act({ t: kind === 'free' ? 'cards.free' : 'cards.open' }); render();
    setTimeout(() => { if (S.reveal && S.reveal.waiting) { S.reveal = null; render(); } }, 6000);
  }
  function cardsView(r) {
    const c = r.cards; const L = r.lvl; const p = r.partner;
    const f = S.albumFilter || 'all';
    const mine = c.mine || {}, theirs = c.partner || {};
    const order = { common: 0, rare: 1, epic: 2, legendary: 3 };
    const list = AN.ANIMALS.slice().sort((x, y) => order[x.r] - order[y.r]).filter((a) => f === 'all' || (f === 'mine' ? mine[a.id] : f === 'theirs' ? theirs[a.id] : !mine[a.id] && !theirs[a.id]));
    const ownMine = Object.keys(mine).length, ownTheirs = Object.keys(theirs).length;
    const ours = AN.ANIMALS.filter((a) => mine[a.id] || theirs[a.id]).length;
    const chip = (k, label) => h('button', { class: 'chip' + (f === k ? ' on' : ''), onclick: () => { S.albumFilter = k; render(); } }, label);
    const ptsPct = Math.round((c.pts / c.ptsPer) * 100);
    return h('div', { class: 'stack' }, back('🎴 Our card album', 'home'),
      h('div', { class: 'card stack pack-card' },
        h('div', { class: 'row' },
          h('div', { class: 'pack-ico' + (c.pulls ? ' shake' : '') }, '🎁'),
          h('div', { class: 'grow' }, h('b', null, c.pulls ? c.pulls + (c.pulls === 1 ? ' card pack to open' : ' card packs to open') : 'No packs right now'),
            h('span', { class: 'muted small' }, c.earnedToday >= c.earnedCap ? 'You earned all ' + c.earnedCap + ' packs for today 🌙' : 'Next pack: ' + c.pts + ' / ' + c.ptsPer + ' points'),
            h('span', { class: 'bar' }, h('i', { style: 'width:' + (c.earnedToday >= c.earnedCap ? 100 : ptsPct) + '%' })))),
        h('button', { class: 'btn primary', disabled: !c.pulls, onclick: () => openPack('pack') }, c.pulls ? '✨ Open a pack' : 'Earn packs by chatting & playing'),
        c.freeReady ? h('button', { class: 'btn soft', onclick: () => openPack('free') }, '🌞 Today’s free card') : h('p', { class: 'muted small center' }, '🌙 Free card collected today. Another one tomorrow.')),
      h('div', { class: 'album-head' },
        h('div', { class: 'ah' }, face(r.me), h('b', null, ownMine), h('span', { class: 'muted small' }, '/ ' + AN.ANIMALS.length)),
        h('div', { class: 'ah mid' }, h('b', null, '💞 ' + ours + ' / ' + AN.ANIMALS.length), h('span', { class: 'muted small' }, 'found together')),
        h('div', { class: 'ah' }, face(p), h('b', null, ownTheirs), h('span', { class: 'muted small' }, '/ ' + AN.ANIMALS.length))),
      h('div', { class: 'chips' }, chip('all', 'All'), chip('mine', 'Mine'), chip('theirs', p.name + '’s'), chip('missing', 'Missing')),
      h('div', { class: 'album' }, list.map((a) => {
        const m = mine[a.id] || 0, t2 = theirs[a.id] || 0;
        const who = (m ? '•' : '') && null;
        void who;
        return animalCard(a.id, { show: m || t2, count: m, tag: 'button', onclick: () => { S.cardInfo = a.id; render(); },
          who: m && t2 ? h('span', { class: 'both' }, face(r.me), face(p)) : (t2 && !m ? h('span', { class: 'only' }, face(p)) : null) });
      })),
      list.length ? null : h('p', { class: 'muted small center' }, f === 'missing' ? 'You found every animal together! 🏆' : 'Nothing here yet. Open a pack!'),
      h('div', { class: 'card stack small' },
        h('b', null, 'Drop chances at level ' + L.level),
        h('div', { class: 'odds' }, ['common', 'rare', 'epic', 'legendary'].map((k) => h('span', { class: 'odd r-' + k }, RNAME[k], h('b', null, L.odds[k] + '%')))),
        h('p', { class: 'muted small' }, 'Every 10th card is Rare or better' + (c.pity > 0 ? ' (' + c.pity + ' to go)' : ' (next one!)') + '. Higher levels nudge Epic and Legendary up a little.'),
        h('p', { class: 'muted small' }, 'Earn packs: chat 💬, finish games 🎮, answer the daily question 🌅, send surprises, notes and care for your pet. Up to ' + c.earnedCap + ' packs a day, plus a free card every day and a bonus pack each level-up.')),
      h('p', { class: 'art-credit' }, AN.CREDIT || ''),
      cardInfoSheet(r));
  }
  function cardInfoSheet(r) {
    const id = S.cardInfo; if (!id) return null; const a = AN.BY_ID[id]; const c = r.cards;
    const m = c.mine[id] || 0, t2 = c.partner[id] || 0; const close = () => { S.cardInfo = null; render(); };
    return h('div', { class: 'sheet-bg', onclick: (e) => { if (e.target.classList.contains('sheet-bg')) close(); } },
      h('div', { class: 'sheet stack center card-info' },
        animalCard(id, { show: m || t2, big: true }),
        h('p', { class: 'muted small' }, m ? 'You have ' + m + (m === 1 ? ' copy' : ' copies') : 'You don’t have this one yet', ' · ', t2 ? r.partner.name + ' has ' + t2 : r.partner.name + ' doesn’t have it'),
        m > 1 ? h('button', { class: 'btn primary', disabled: c.giftsLeft <= 0, onclick: () => { act({ t: 'cards.gift', id }); floatHearts(5, '🎴'); toast('Sent a ' + a.name + ' card to ' + r.partner.name + ' 💝'); close(); } }, '💝 Gift a spare to ' + r.partner.name) : null,
        h('button', { class: 'btn soft', onclick: close }, 'Close')));
  }

  // ---------- little characters + crates ----------
  const CHR = window.OurRoomChars || { BASE: {}, SLOTS: [], ITEMS: [], BY_ID: {}, COST: {}, query: () => '', CREDIT: '' };
  function openCrate() {
    if (S.crate && !S.crate.item) return;
    S.crate = { waiting: true }; act({ t: 'char.open' });
    setTimeout(() => { if (S.crate && S.crate.waiting) { S.crate = null; render(); } }, 6000);
  }
  const C3 = window.OurRoom3D || { BASE: { g: [], skin: [], face: [], eyes: [], hairColor: [], hairM: [], hairF: [] }, SLOTS: [], ITEMS: [], BY_ID: {}, COST: {}, DEFAULT: { M: {}, F: {} }, PALS: [], CREDIT: '' };
  const SKIN_SW = { 1: 'f6d3bd', 2: 'eebc9a', 3: 'd29a6e', 4: 'a8693f', 5: '6b4128' };
  const EYE_SW = { 1: '5b8fd6', 2: '5fa36a', 3: '9a7b3c', 4: '6b4128', 5: '8a96a3' };
  // the 3D viewer is a separate module, only fetched on the Profile tab / Customize sheet
  let V3 = null; const V3live = new Set();
  const load3d = () => V3 || (V3 = import('/char3d.js').catch((e) => { V3 = null; throw e; }));
  function char3d(look, look2d, cls, opts) {
    return h('div', { class: 'c3d ' + (cls || ''), 'data-c3d': opts && opts.fit ? String(opts.fit) : '1', 'data-focus': (opts && opts.focus) || '', 'data-look': JSON.stringify(look || null), 'data-l2': CHR.query(look2d || null) });
  }
  function fallback2d(el) { if (el.querySelector('img')) return; el.classList.add('flat'); const im = document.createElement('img'); im.src = el.dataset.l2; im.alt = ''; el.appendChild(im); }
  function sync3d() {
    for (const el of [...V3live]) if (!el.isConnected) { V3live.delete(el); if (el._v) el._v.dispose(); el._v = null; }
    const els = document.querySelectorAll('[data-c3d]'); if (!els.length) return;
    els.forEach((el) => {
      const look = JSON.parse(el.dataset.look || 'null');
      if (S.no3d) return fallback2d(el);
      if (el._v) { el.classList.add('ready'); el._v.set(look); return; }
      if (el._loading) return; el._loading = true;
      load3d().then((m) => {
        el._loading = false; if (!el.isConnected) return;
        if (!m.supported()) { S.no3d = true; return fallback2d(el); }
        el._v = m.mount(el, JSON.parse(el.dataset.look || 'null'), { focus: el.dataset.focus || '', fit: +el.dataset.c3d || 1, onFail: () => { if (el._v) el._v.dispose(); el._v = null; fallback2d(el); } }); V3live.add(el);
      }).catch(() => { el._loading = false; S.no3d = true; fallback2d(el); });
    });
  }
  function openWardrobe() { const ch = S.room && S.room.chars; if (!ch) return; S.wd = { look: { ...ch.look, browColor: ch.look.browColor || ch.look.hairColor }, tab: 'look' }; S.sheet = 'wardrobe'; render(); }
  function charCard(r, mine, p) {
    const ch = r.chars; if (!ch) return null;
    const look = mine ? ch.look : ch.partnerLook; const l2 = mine ? ch.look2d : ch.partnerLook2d;
    return h('div', { class: 'card pf-char' },
      char3d(look, l2, 'pf-c3d'),
      h('div', { class: 'grow stack', style: 'gap:8px;min-width:0' },
        h('b', null, mine ? '🧍 My character' : '🧍 ' + p.name + '’s character'),
        mine ? h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
          h('button', { class: 'btn soft small', onclick: openWardrobe }, '👗 Customize'),
          h('button', { class: 'btn primary small', disabled: !ch.crates, onclick: openCrate }, '🎁 Open crate' + (ch.crates ? ' (' + ch.crates + ')' : ''))) : null,
        mine ? h('span', { class: 'muted small' }, '💎 ' + ch.shards + ' shards · ' + Object.keys(ch.owned).length + ' items · earn crates by levelling up, every 5 wins and 7-day streaks · drag to spin')
          : h('span', { class: 'muted small' }, 'Dressed up by ' + p.name + ' · drag to spin')));
  }
  function swatchOf(it) {
    if (it.b) return it.b.length > 1 ? 'linear-gradient(135deg,#' + it.b[0] + ',#' + it.b[1] + ')' : '#' + it.b[0];
    if (it.fx === 'gold') return 'linear-gradient(135deg,#fff1b8,#e8b64a 45%,#9c6b12)';
    if (it.fx === 'neon') return 'radial-gradient(circle,#ff3df0,#1a0b2e 75%)';
    if (it.fx === 'shade') return '#1b1b22';
    const p = C3.PALS.find((x) => x[0] === (it.pal || it.tx)); return p ? p[2] : '#d9d4e4';
  }
  const SLOT_ICON = {}; C3.SLOTS.forEach(([k, , e]) => { SLOT_ICON[k] = e; });
  function wardrobe(r) {
    const ch = r.chars; const W = S.wd; if (!ch || !W) return null; const L = W.look; const g = L.g === 'F' ? 'F' : 'M';
    const close = () => { S.sheet = null; S.wd = null; render(); };
    const set = (k, v) => { L[k] = v; render(); };
    const setG = (v) => { if (v === g) return; const D = C3.DEFAULT[v]; const keep = { skin: L.skin, eyes: L.eyes, hairColor: L.hairColor, browColor: L.browColor, bg: L.bg, glasses: L.glasses };
      const own = (id) => id && (ch.owned[id] || (C3.BY_ID[id] && C3.BY_ID[id].free)); W.look = { ...D, ...keep, glasses: own(keep.glasses) ? keep.glasses : null, bg: own(keep.bg) ? keep.bg : null }; render(); };
    const chips = (list, k, label, fn) => h('div', null, h('label', { class: 'lbl' }, label), h('div', { class: 'chips' }, list.map(([v, n]) => h('button', { class: 'chip' + (L[k] === v ? ' on' : ''), onclick: () => (fn || set)(k === 'g' ? v : k, v) }, n))));
    const swatch = (list, k, label, col) => h('div', null, h('label', { class: 'lbl' }, label), h('div', { class: 'wd-sw' }, list.map(([v, n]) => h('button', { class: L[k] === v ? 'on' : '', style: '--sw:#' + (col ? col[v] : v), 'aria-label': n, onclick: () => set(k, v) }))));
    const slots = C3.SLOTS.filter(([k]) => C3.ITEMS.some((i) => i.slot === k && (i.g === '*' || i.g === g)));
    const tabs = [['look', 'Body', '🙂'], ...slots];
    let body;
    if (W.tab === 'look' || !slots.some(([k]) => k === W.tab)) {
      body = [chips(C3.BASE.g, 'g', 'Body type', (_, v) => setG(v)), swatch(C3.BASE.skin, 'skin', 'Skin tone', SKIN_SW), chips(g === 'F' ? C3.BASE.hairF : C3.BASE.hairM, 'hair', 'Hair'),
        swatch(C3.BASE.hairColor, 'hairColor', 'Hair colour'), swatch(C3.BASE.hairColor, 'browColor', 'Eyebrow colour'), chips(C3.BASE.face, 'face', 'Face'), swatch(C3.BASE.eyes, 'eyes', 'Eye colour', EYE_SW)];
    } else {
      const slot = W.tab; const must = slot === 'top' || slot === 'bot' || slot === 'shoes';
      const items = C3.ITEMS.filter((i) => i.slot === slot && (i.g === '*' || i.g === g))
        .sort((a, b) => (!!(b.free || ch.owned[b.id]) - !!(a.free || ch.owned[a.id])) || (['common', 'rare', 'epic', 'legendary'].indexOf(a.r) - ['common', 'rare', 'epic', 'legendary'].indexOf(b.r)));
      body = [!must ? h('button', { class: 'btn ghost small', onclick: () => set(slot, null) }, L[slot] ? 'Take it off' : 'Wearing nothing here') : null,
        h('div', { class: 'wd-grid' }, items.map((it) => {
          const own = it.free || ch.owned[it.id]; const on = L[slot] === it.id; const cost = C3.COST[it.r];
          return h('button', { class: 'wd-item r-' + it.r + (on ? ' on' : '') + (own ? '' : ' locked'), onclick: () => {
            if (own) return set(slot, on && !must ? null : it.id);
            if (ch.shards >= cost) { if (confirm('Buy ' + it.name + ' for ' + cost + ' shards?')) act({ t: 'char.buy', id: it.id }); }
            else toast('Find it in a crate, or save up ' + cost + ' shards 💎');
          } },
            h('span', { class: 'wd-sw3', style: 'background:' + swatchOf(it) }, SLOT_ICON[slot] || ''),
            h('span', { class: 'wd-n' }, it.name),
            h('span', { class: 'wd-r' }, own ? RNAME[it.r] + (ch.owned[it.id] > 1 ? ' ×' + ch.owned[it.id] : '') : '🔒 💎 ' + cost));
        }))];
    }
    return h('div', { class: 'sheet-bg', onclick: (e) => { if (e.target.classList.contains('sheet-bg')) close(); } },
      h('div', { class: 'sheet stack' },
        h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Customize'), h('button', { class: 'iconbtn', onclick: close, 'aria-label': 'Close' }, '✕')),
        h('div', { class: 'wd-preview' }, char3d(L, ch.look2d, 'wd-c3d', { fit: 1.08 })),
        h('div', { class: 'wd-tabs' }, tabs.map(([k, n, e]) => h('button', { class: 'chip' + (W.tab === k ? ' on' : ''), onclick: () => { W.tab = k; render(); } }, e + ' ' + n))),
        body,
        h('p', { class: 'muted small' }, '💎 ' + ch.shards + ' shards. Duplicates from crates turn into shards; tap a 🔒 item to buy it.' + (ch.refunded ? ' Your old 2D items without a 3D version came back as ' + ch.refunded + ' shards.' : '')),
        h('div', { class: 'row wd-save', style: 'gap:10px' },
          h('button', { class: 'btn primary', onclick: () => { act({ t: 'char.save', look: L }); close(); toast('Looking good ✨'); } }, 'Save'),
          h('button', { class: 'btn ghost', style: 'max-width:130px', onclick: close }, 'Cancel')),
        h('p', { class: 'muted small center', style: 'font-size:11px' }, C3.CREDIT)));
  }
  function renderCratePop() {
    let el = $('crate-pop'); const r = S.room; const c = S.crate;
    if (!(c && c.item && r && r.chars)) { if (el) el.remove(); return; }
    const key = 'c' + c.n; if (el && el.dataset.key === key) return; if (el) el.remove();
    const g = c.item; const it = C3.BY_ID[g.id]; if (!it) return;
    const left = (c.left != null ? c.left : r.chars.crates - 1);
    const done = () => { S.crate = null; render(); };
    const fresh = h('div', { id: 'crate-pop', class: 'reveal-bg rv-' + it.r, onclick: (e) => { if (e.target.id === 'crate-pop') done(); } },
      h('div', { class: 'reveal' },
        h('div', { class: 'rays' }), h('div', { class: 'pack crate-box' }, '🎁'),
        h('div', { class: 'flip' }, h('div', { class: 'crate-item r-' + it.r }, char3d(C3.fits(it, r.chars.look.g) ? { ...r.chars.look, [it.slot]: it.id } : r.chars.look, r.chars.look2d, 'crate-c3d', { focus: it.slot }))),
        h('div', { class: 'rv-text' },
          h('div', { class: 'rv-r r-' + it.r }, RNAME[it.r] + (it.r === 'legendary' ? ' ✨' : '')),
          h('b', null, (g.dup ? '' : 'New! ') + it.name),
          g.dup ? h('span', { class: 'muted small' }, 'You already had this, so it became 💎 ' + g.shards + (g.shards === 1 ? ' shard' : ' shards')) : h('span', { class: 'newtag' }, 'NEW'),
          h('div', { class: 'row', style: 'gap:10px;justify-content:center;flex-wrap:wrap' },
            !g.dup ? h('button', { class: 'btn soft', onclick: (e) => { e.stopPropagation(); act({ t: 'char.save', look: { ...r.chars.look, [it.slot]: it.id } }); toast('Wearing ' + it.name + ' ✨'); done(); } }, 'Wear it') : null,
            left > 0 ? h('button', { class: 'btn primary', onclick: (e) => { e.stopPropagation(); S.crate = null; openCrate(); } }, 'Open another (' + left + ')') : null,
            h('button', { class: 'btn ghost', onclick: done }, 'Done')))));
    fresh.dataset.key = key; document.body.appendChild(fresh);
    if (it.r === 'legendary' || it.r === 'epic') setTimeout(() => { for (let i = 0; i < (it.r === 'legendary' ? 18 : 9); i++) setTimeout(() => floatHearts(1, ['✨', '⭐', '💫', '👕'][i % 4]), i * 80); }, 1100);
    if (navigator.vibrate) setTimeout(() => navigator.vibrate(it.r === 'legendary' ? [60, 40, 60, 40, 160] : 40), 1000);
  }
  function renderCardsPop() {
    const r = S.room; let el = $('cards-pop');
    const live = r && r.partner && r.lvl && document.visibilityState === 'visible';
    let mode = null;
    if (live && S.reveal && S.reveal.card) mode = 'reveal';
    // the celebration waits for a calm screen, so it never covers the chat or a game in progress
    else if (live && r.lvl.level > (r.lvl.seen || 1) && !S.reveal && !S.sheet && !S.mini && ['home', 'cards', 'stats'].includes(view())) mode = 'level';
    if (!mode) { if (el) el.remove(); return; }
    const key = mode === 'reveal' ? 'r' + S.reveal.n : 'l' + r.lvl.level;
    if (el && el.dataset.key === key) return;
    if (el) el.remove();
    let fresh;
    if (mode === 'reveal') {
      const g = S.reveal.card; const a = AN.BY_ID[g.id];
      const more = r.cards.pulls > 0;
      const done = () => { S.reveal = null; render(); };
      fresh = h('div', { id: 'cards-pop', class: 'reveal-bg rv-' + g.r, onclick: (e) => { if (e.target.id === 'cards-pop') done(); } },
        h('div', { class: 'reveal' },
          h('div', { class: 'rays' }), h('div', { class: 'glow' }),
          (() => { const d = h('div', { class: 'pack' }); d.innerHTML = PACK_SVG; return d; })(),
          h('div', { class: 'burst' }), h('div', { class: 'ring' }),
          h('div', { class: 'sparks' }, Array.from({ length: { common: 6, rare: 10, epic: 14, legendary: 22 }[g.r] || 6 }, (_, i) => h('i', { style: '--a:' + Math.round((360 / ({ common: 6, rare: 10, epic: 14, legendary: 22 }[g.r] || 6)) * i + (i % 2 ? 9 : 0)) + 'deg;--d:' + (110 + (i * 37) % 70) + 'px;--s:' + (4 + (i * 5) % 5) + 'px' }))),
          h('div', { class: 'flip' }, h('div', { class: 'flip-in' }, animalCard(g.id, { show: true, big: true }), h('div', { class: 'cback' }, h('span', null, '♥')))),
          h('div', { class: 'rv-text' },
            h('div', { class: 'rv-r r-' + g.r }, RNAME[g.r] + (g.r === 'legendary' ? ' ✨' : '')),
            h('b', null, g.isNew ? 'New friend: ' + a.name + '!' : a.name + ' again (×' + g.count + ')'),
            g.isNew ? h('span', { class: 'newtag' }, 'NEW') : h('span', { class: 'muted small' }, 'Spares can be gifted to ' + r.partner.name),
            h('div', { class: 'row', style: 'gap:10px;justify-content:center' },
              more ? h('button', { class: 'btn primary', onclick: (e) => { e.stopPropagation(); S.reveal = null; openPack('pack'); } }, 'Open another (' + r.cards.pulls + ')') : null,
              h('button', { class: 'btn soft', onclick: done }, more ? 'Later' : 'Yay! 💞')))));
      if (g.r === 'legendary' || g.r === 'epic') setTimeout(() => { for (let i = 0; i < (g.r === 'legendary' ? 18 : 9); i++) setTimeout(() => floatHearts(1, ['✨', '⭐', '💫', '💖'][i % 4]), i * 80); }, 1100);
      if (navigator.vibrate) setTimeout(() => navigator.vibrate(g.r === 'legendary' ? [60, 40, 60, 40, 160] : 40), 1000);
    } else {
      const L = r.lvl;
      const close = () => { tx({ t: 'lvl.seen' }); L.seen = L.level; renderCardsPop(); };
      fresh = h('div', { id: 'cards-pop', class: 'surprise-bg', onclick: (e) => { if (e.target.id === 'cards-pop') close(); } },
        h('div', { class: 'surprise pop levelup' },
          h('div', { class: 'lvl-badge huge' }, h('small', null, 'LEVEL'), String(L.level)),
          h('div', { class: 'q' }, 'Level up! 🎉'),
          h('div', null, r.me.name + ' & ' + r.partner.name + ' are now ', h('b', null, L.title)),
          h('div', { class: 'muted small' }, '🎴 +' + (L.level - (L.seen || 1)) + ' bonus card pack' + (L.level - (L.seen || 1) > 1 ? 's' : '') + ' each · rare cards a tiny bit more likely'),
          h('button', { class: 'btn primary', onclick: close }, 'Yay us 💞')));
      for (let i = 0; i < 16; i++) setTimeout(() => floatHearts(1, ['🎉', '💖', '⭐', '🎊'][i % 4]), i * 90);
    }
    fresh.dataset.key = key; document.body.appendChild(fresh);
  }

  // ----- surprise popup -----
  const SURPRISE_EMOJI = { hearts: ['💗', '💖', '💞', '💕'], kisses: ['😘', '💋', '💗'], sparkles: ['✨', '⭐', '💫'], flowers: ['🌸', '🌷', '🌹', '💐'] };
  let surpriseShown = '';
  function renderSurprise() {
    const r = S.room; let el = $('surprise-pop');
    const list = r && r.partner && r.surprises ? r.surprises : [];
    if (!list.length || document.visibilityState !== 'visible') { if (el) el.remove(); return; }
    const s = list[list.length - 1]; const key = s.at + s.text;
    if (key !== surpriseShown) {
      surpriseShown = key;
      const em = SURPRISE_EMOJI[s.anim] || SURPRISE_EMOJI.hearts;
      for (let i = 0; i < 14; i++) setTimeout(() => floatHearts(1, em[i % em.length]), i * 90);
      if (navigator.vibrate) navigator.vibrate([40, 30, 40, 30, 80]);
    }
    const close = () => { tx({ t: 'surprise.seen' }); S.room.surprises = []; renderSurprise(); };
    const fresh = h('div', { id: 'surprise-pop', class: 'surprise-bg', onclick: (e) => { if (e.target.id === 'surprise-pop') close(); } },
      h('div', { class: 'surprise pop' }, h('div', { class: 'big' }, s.e), h('div', { class: 'muted small' }, '🎁 A surprise from ' + r.partner.name + (list.length > 1 ? ' (+' + (list.length - 1) + ' more)' : '')),
        h('div', { class: 'q' }, s.text), h('button', { class: 'btn primary', onclick: close }, 'Aww 💞')));
    if (el) morph(el, fresh); else document.body.appendChild(fresh);
  }
  let lastSurpriseSent = 0;
  function sendSurprise() {
    if (Date.now() - lastSurpriseSent < 400) return; lastSurpriseSent = Date.now();
    act({ t: 'surprise' }); floatHearts(5, '🎁'); toast('Surprise sent to ' + S.room.partner.name + ' 🎁');
  }

  // ----- virtual pet -----
  const MOOD = { ecstatic: ['Over the moon!', '🤩'], happy: ['Happy and cozy', '😊'], okay: ['Doing okay', '🙂'], sad: ['Feeling a bit lonely', '🥺'], miserable: ['Needs you both!', '😢'] };
  function pet(r) {
    const g = r.pet; const p = r.partner;
    if (!g.adopted) {
      const d = S.petDraft || (S.petDraft = { kind: g.kinds[0] });
      const adopt = () => act({ t: 'pet.adopt', kind: d.kind, name: draft('pet-name') || 'Bean' });
      return h('div', { class: 'stack' }, back('Our pet'),
        h('div', { class: 'card stack center' }, h('div', { class: 'pet-big' }, d.kind), h('h2', null, 'Adopt a little friend'),
          h('p', { class: 'muted' }, 'You both take care of it. Feed it, play with it and cuddle it. The more you both visit, the happier it gets.'),
          h('div', { class: 'picker' }, g.kinds.map((k) => h('button', { class: k === d.kind ? 'sel' : '', onclick: () => { d.kind = k; render(); } }, k))),
          field('pet-name', { placeholder: 'Name it (e.g. Mochi)', max: 20, enter: 'go', onEnter: adopt }),
          h('button', { class: 'btn primary', onclick: adopt }, 'Adopt 💞')));
    }
    const recent = g.lastAct && Date.now() + S.skew - g.lastAct.at < 4000;
    const bar = (label, e, v) => h('div', { class: 'pbar' }, h('span', null, e + ' ' + label), h('div', { class: 'ptrack' }, h('i', { class: v < 30 ? 'low' : '', style: 'width:' + v + '%' })), h('b', null, v + '%'));
    const who = (s) => (s === r.slot ? 'You' : p.name);
    const [moodTxt, moodE] = MOOD[g.mood] || MOOD.okay;
    return h('div', { class: 'stack' }, back('Our pet'),
      h('div', { class: 'card stack center pet-card' },
        h('div', { class: 'row', style: 'justify-content:center' }, h('h2', null, g.name), h('span', { class: 'streak' }, 'Lv ' + g.level)),
        h('div', { class: 'pet-stage' },
          recent ? h('div', { class: 'pet-say pop' }, g.lastAct.say) : null,
          h('div', { class: 'pet-big ' + g.mood + (recent ? ' bounce' : '') }, g.kind),
          recent ? h('div', { class: 'pet-item' }, g.lastAct.item) : null),
        h('div', { class: 'muted' }, moodE + ' ' + moodTxt + ' · happiness ' + g.happiness + '%'),
        recent ? h('div', { class: 'small muted' }, who(g.lastAct.slot) + ' ' + ({ feed: 'fed', play: 'played with', cuddle: 'cuddled' })[g.lastAct.act] + ' ' + g.name) : null),
      h('div', { class: 'card stack' }, bar('Full', '🍪', g.food), bar('Fun', '🎈', g.fun), bar('Love', '💗', g.love),
        h('div', { class: 'ptrack xp' }, h('i', { style: 'width:' + Math.min(100, Math.round((g.xp / g.nextAt) * 100)) + '%' })), h('div', { class: 'muted small center' }, g.xp + ' / ' + g.nextAt + ' xp to level ' + (g.level + 1))),
      h('div', { class: 'three' },
        h('button', { class: 'btn soft', onclick: () => act({ t: 'pet.feed' }) }, '🍪 Feed'),
        h('button', { class: 'btn soft', onclick: () => act({ t: 'pet.play' }) }, '🎈 Play'),
        h('button', { class: 'btn soft', onclick: () => act({ t: 'pet.cuddle' }) }, '💗 Cuddle')),
      h('p', { class: 'muted small center' }, 'Care given: you ' + (g.acts[r.slot] || 0) + ' · ' + p.name + ' ' + (g.acts[r.slot === 'a' ? 'b' : 'a'] || 0) + '. ' + g.name + ' gets hungry and bored over time, so check in every day.'));
  }

  // ----- love notes -----
  const fmtWhen = (ts) => T.fmtWhen(ts, tzPref());
  function notesView(r) {
    const n = r.notes; const p = r.partner;
    const d = S.noteDraft || (S.noteDraft = { color: 'pink', later: false, when: '' });
    const send = () => {
      const text = draft('note-text'); if (!text) return toast('Write something sweet first');
      let openAt = null;
      if (d.later) { if (!d.when) return toast('Pick when it can be opened'); openAt = T.wallToMs(d.when, tzPref()); if (!(openAt > Date.now() + S.skew)) return toast('Pick a time in the future'); }
      act({ t: 'note.send', text, color: d.color, openAt }); clearDraft('note-text'); d.later = false; d.when = ''; toast(openAt ? 'Sealed until ' + fmtWhen(openAt) + ' 💌' : 'Note sent 💌');
    };
    const tab = S.noteTab || 'inbox';
    const env = (x) => {
      if (x.locked) return h('div', { class: 'note sealed ' + x.color }, h('div', { class: 'ne' }, '🔒'), h('div', null, h('b', null, 'A note from ' + p.name), h('div', { class: 'small muted' }, 'Opens ' + fmtWhen(x.openAt))));
      if (!x.opened) return h('button', { class: 'note sealed ' + x.color + ' wiggle', onclick: () => act({ t: 'note.open', id: x.id }) }, h('div', { class: 'ne' }, '💌'), h('div', null, h('b', null, 'New note from ' + p.name), h('div', { class: 'small muted' }, 'Tap to open')));
      return h('div', { class: 'note paper ' + x.color }, h('div', { class: 'ntext' }, x.text), h('div', { class: 'small nmeta' }, '— ', nameTag(p), ' · ' + fmtWhen(x.at)));
    };
    const sentItem = (x) => h('div', { class: 'note paper ' + x.color + ' sent' }, h('div', { class: 'ntext' }, x.text),
      h('div', { class: 'row small nmeta' }, h('span', { class: 'grow' }, x.opened ? '✅ Opened ' + fmtWhen(x.opened) : x.openAt && x.openAt > Date.now() + S.skew ? '🔒 Opens ' + fmtWhen(x.openAt) : '📬 Not opened yet'),
        !x.opened ? h('button', { class: 'linkbtn', onclick: () => { if (confirm('Take this note back?')) act({ t: 'note.delete', id: x.id }); } }, 'Take back') : null));
    return h('div', { class: 'stack' }, back('Love notes'),
      h('div', { class: 'card stack' }, h('b', null, 'Write ' + p.name + ' a note 💌'),
        field('note-text', { multiline: true, placeholder: 'Something sweet, a memory, a promise…', max: 1000 }),
        h('div', { class: 'row' }, ['pink', 'peach', 'lilac', 'mint', 'sky'].map((c) => h('button', { class: 'nchip ' + c + (d.color === c ? ' sel' : ''), 'aria-label': c + ' paper', onclick: () => { d.color = c; render(); } })),
          h('label', { class: 'later grow' }, h('input', { type: 'checkbox', checked: d.later || null, onclick: (e) => { d.later = e.target.checked; render(); } }), ' Open later')),
        d.later ? h('input', { type: 'datetime-local', class: 'dt', value: d.when, oninput: (e) => { d.when = e.target.value; } }) : null,
        d.later ? h('p', { class: 'muted small' }, 'Time is in ' + T.zoneLabel(T.resolveZone(tzPref())) + '. You can change it in Settings.') : null,
        h('button', { class: 'btn primary', onclick: send }, d.later ? 'Seal it 🔒' : 'Send note 💌')),
      h('div', { class: 'seg' }, h('button', { class: tab === 'inbox' ? 'on' : '', onclick: () => { S.noteTab = 'inbox'; render(); } }, 'For you' + (n.unread ? ' (' + n.unread + ')' : '')),
        h('button', { class: tab === 'sent' ? 'on' : '', onclick: () => { S.noteTab = 'sent'; render(); } }, 'You sent')),
      tab === 'inbox' ? (n.inbox.length ? n.inbox.map(env) : h('p', { class: 'muted center' }, 'No notes yet. Maybe write one first 😉'))
        : (n.sent.length ? n.sent.map(sentItem) : h('p', { class: 'muted center' }, 'You haven’t sent any notes yet.')));
  }

  // ----- watch / listen together -----
  function watch(r) {
    const w = r.watch; const p = r.partner;
    const add = () => { const u = draft('w-url'); if (!u) return toast('Paste a link first'); act({ t: 'watch.add', url: u, title: draft('w-title') }); clearDraft('w-url'); clearDraft('w-title'); };
    const cur = w.items.find((x) => x.id === w.now);
    const by = (s) => (s === r.slot ? 'you' : p.name);
    let cd = null;
    if (w.countdown && cur && w.countdown.id === cur.id) {
      const left = Math.ceil((w.countdown.at - (Date.now() + S.skew)) / 1000);
      if (left > 0) cd = h('div', { class: 'countdown pop' }, h('b', null, String(left)), h('span', null, 'Press play together…'));
      else if (left > -3) cd = h('div', { class: 'countdown go pop' }, h('b', null, '▶'), h('span', null, 'Play now!'));
    }
    const ico = (x) => (x.kind === 'music' ? '🎵' : x.kind === 'video' ? '🎬' : '🔗');
    return h('div', { class: 'stack' }, back('Watch & listen'),
      cur ? h('div', { class: 'card stack nowplaying' }, h('div', { class: 'row' }, h('b', { class: 'grow' }, 'Now playing: ' + (cur.title || cur.src)), h('button', { class: 'linkbtn', onclick: () => act({ t: 'watch.stop' }) }, 'Stop')),
        cur.embed ? h('div', { class: 'embed ' + cur.kind }, h('iframe', { src: cur.embed, title: cur.title || cur.src, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowfullscreen: true, loading: 'lazy', referrerpolicy: 'strict-origin-when-cross-origin' }))
          : h('a', { class: 'btn soft', href: cur.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open on ' + cur.src + ' ↗'),
        cd, h('p', { class: 'muted small center' }, 'Each of you presses play on your own phone when the countdown ends.')) : null,
      h('div', { class: 'card stack' }, h('b', null, 'Add something to watch or listen to'),
        field('w-url', { placeholder: 'Paste a YouTube, Spotify or any link', max: 500, caps: 'none', enter: 'go', onEnter: add }),
        field('w-title', { placeholder: 'Name it (optional)', max: 80 }),
        h('button', { class: 'btn primary', onclick: add }, 'Add to our list')),
      w.items.length ? h('div', { class: 'stack' }, w.items.slice().reverse().map((x) => h('div', { class: 'witem' + (x.done ? ' done' : '') + (w.now === x.id ? ' on' : '') },
        h('div', { class: 'row' }, h('span', { class: 'wico' }, ico(x)), h('div', { class: 'grow', style: 'min-width:0' }, h('b', { class: 'wtitle' }, x.title || x.url.replace(/^https?:\/\/(www\.)?/, '')), h('div', { class: 'muted small' }, x.src + ' · added by ' + by(x.by)))),
        h('div', { class: 'row wbtns' },
          h('button', { class: 'btn primary small', onclick: () => act({ t: 'watch.play', id: x.id }) }, '▶ Together'),
          h('a', { class: 'btn soft small', href: x.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open ↗'),
          h('button', { class: 'btn soft small', 'aria-label': 'Mark watched', onclick: () => act({ t: 'watch.done', id: x.id }) }, x.done ? '↩️' : '✅'),
          h('button', { class: 'btn soft small', 'aria-label': 'Remove', onclick: () => { if (confirm('Remove this from the list?')) act({ t: 'watch.remove', id: x.id }); } }, '🗑'))))) : h('p', { class: 'muted center' }, 'Your list is empty. Add a song or video you want to enjoy together 🍿'));
  }
  setInterval(() => { const w = S.room && S.room.watch; if (w && w.countdown && view() === 'watch' && w.countdown.at - (Date.now() + S.skew) > -3500) render(); }, 250);

  // ----- themes -----
  const THEMES = [['cozy', '🕯️', 'Cozy'], ['holiday', '🎄', 'Holiday'], ['rose', '🌹', 'Rose'], ['ocean', '🌊', 'Ocean'], ['lavender', '💜', 'Lavender'], ['mint', '🌿', 'Mint']];
  function applyTheme(t) {
    t = THEMES.some((x) => x[0] === t) ? t : 'cozy';
    if (document.body.dataset.theme === t) return;
    document.body.dataset.theme = t; ls.set('theme', t);
    let snow = $('snow');
    if (t === 'holiday' && !snow) {
      snow = h('div', { id: 'snow', 'aria-hidden': 'true' });
      for (let i = 0; i < 28; i++) { const f = h('i', null, i % 3 ? '•' : '❄'); f.style.left = (Math.random() * 100) + '%'; f.style.animationDuration = (7 + Math.random() * 9) + 's'; f.style.animationDelay = (-Math.random() * 14) + 's'; f.style.fontSize = (8 + Math.random() * 12) + 'px'; f.style.opacity = String(0.35 + Math.random() * 0.5); snow.appendChild(f); }
      document.body.appendChild(snow);
    } else if (t !== 'holiday' && snow) snow.remove();
  }
  applyTheme(ls.get('theme', 'cozy'));
  function themePicker(r) {
    return h('div', { class: 'card stack' }, h('b', null, '🎨 Theme (just on your side)'),
      h('div', { class: 'themes' }, THEMES.map(([k, e, l]) => h('button', { class: 'theme-chip t-' + k + (r.theme === k ? ' sel' : ''), onclick: () => { applyTheme(k); S.room.theme = k; act({ t: 'theme', theme: k }); } }, h('span', null, e), l))));
  }

  // ----- profile picture: pick a photo, drag/zoom it inside a circle, shrink it on the phone, save -----
  const CROP_V = 280, PIC_OUT = 256;
  let CROP = null; // CROP.vw x CROP.vh = the frame (square for the picture, 3:1 for the banner)
  const cropW = () => CROP.vw, cropH = () => CROP.vh;
  // the canvas is drawn in frame units, but shown at whatever size fits the screen: convert finger/mouse moves to frame units
  function cropScaleOf(cv) { const r = cv.getBoundingClientRect(); return r.width ? cv.width / r.width : 1; }
  function cropClamp() { const c = CROP; c.ox = Math.min(0, Math.max(c.vw - c.im.naturalWidth * c.scale, c.ox)); c.oy = Math.min(0, Math.max(c.vh - c.im.naturalHeight * c.scale, c.oy)); }
  function cropDraw() {
    const cv = $('crop-cv'); if (!cv || !CROP) return; const c = CROP;
    const g = cv.getContext('2d'); g.clearRect(0, 0, c.vw, c.vh);
    g.drawImage(c.im, c.ox, c.oy, c.im.naturalWidth * c.scale, c.im.naturalHeight * c.scale);
  }
  function cropZoom(z, fx, fy) { // z = 1..4 times the smallest fit; zoom around (fx, fy)
    const c = CROP; const ns = c.min * Math.max(1, Math.min(4, z));
    const ix = (fx - c.ox) / c.scale, iy = (fy - c.oy) / c.scale;
    c.scale = ns; c.ox = fx - ix * ns; c.oy = fy - iy * ns; cropClamp(); cropDraw();
    const sl = $('crop-zoom'); if (sl) sl.value = String(ns / c.min);
  }
  function initCrop() {
    const cv = $('crop-cv'); if (!cv || cv._bound || !CROP) return; cv._bound = true; cropDraw();
    const ptrs = new Map(); let last = null;
    const dist = () => { const [a, b] = [...ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); const k0 = cropScaleOf(cv); ptrs.set(e.pointerId, { x: e.clientX * k0, y: e.clientY * k0 }); last = ptrs.size === 2 ? { d: dist() } : null; });
    cv.addEventListener('pointermove', (e) => {
      if (!ptrs.has(e.pointerId) || !CROP) return;
      const prev = ptrs.get(e.pointerId); const k1 = cropScaleOf(cv); ptrs.set(e.pointerId, { x: e.clientX * k1, y: e.clientY * k1 });
      if (ptrs.size === 2) { const d = dist(); if (last && last.d) cropZoom((CROP.scale / CROP.min) * (d / last.d), cropW() / 2, cropH() / 2); last = { d }; }
      else { CROP.ox += e.clientX * k1 - prev.x; CROP.oy += e.clientY * k1 - prev.y; cropClamp(); cropDraw(); }
    });
    const up = (e) => { ptrs.delete(e.pointerId); last = null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); if (CROP) cropZoom((CROP.scale / CROP.min) * (e.deltaY < 0 ? 1.08 : 1 / 1.08), cropW() / 2, cropH() / 2); }, { passive: false });
  }
  function startPicPick(from) {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      try {
        const im = await loadImage(f);
        openCrop(im, CROP_V, CROP_V, from === 'profile' ? 'profile' : 'settings');
        S.sheet = 'crop'; render(); setTimeout(initCrop, 0); setTimeout(initCrop, 120);
      } catch { toast('Couldn’t read that photo. Try a JPG or PNG'); }
    };
    inp.click();
  }
  function openCrop(im, vw, vh, from) {
    const min = Math.max(vw / im.naturalWidth, vh / im.naturalHeight);
    CROP = { im, vw, vh, min, scale: min, ox: (vw - im.naturalWidth * min) / 2, oy: (vh - im.naturalHeight * min) / 2, saving: false, from };
    S.sheet = 'crop'; render(); setTimeout(initCrop, 0); setTimeout(initCrop, 120);
  }
  const cropClose = () => { const f = CROP && CROP.from; CROP = null; S.sheet = f === 'settings' ? 'settings' : null; render(); };
  async function saveBanner() {
    const c = CROP; if (!c || c.saving) return; c.saving = true; render();
    try {
      const W = 1200, Hh = 400; const out = document.createElement('canvas'); out.width = W; out.height = Hh;
      const g = out.getContext('2d'); g.imageSmoothingQuality = 'high';
      g.drawImage(c.im, -c.ox / c.scale, -c.oy / c.scale, c.vw / c.scale, c.vh / c.scale, 0, 0, W, Hh);
      let q = 0.85, blob = null;
      for (let i = 0; i < 6; i++) { blob = await new Promise((r2) => out.toBlob(r2, 'image/jpeg', q)); if (blob && blob.size <= 380 * 1024) break; q -= 0.1; }
      if (!blob || blob.size > 400 * 1024) throw new Error('That photo is too detailed. Try another one');
      const id = await upload(blob, 'image/jpeg', 'banner');
      act({ t: 'profile.banner', mediaId: id });
      CROP = null; S.sheet = null; render(); toast('Banner saved ✨');
    } catch (e) { c.saving = false; toast(e.message || 'Couldn’t save that banner'); render(); }
  }
  async function savePic() {
    const c = CROP; if (!c || c.saving) return; c.saving = true; render();
    try {
      const out = document.createElement('canvas'); out.width = out.height = PIC_OUT;
      const g = out.getContext('2d'); g.imageSmoothingQuality = 'high';
      g.drawImage(c.im, -c.ox / c.scale, -c.oy / c.scale, c.vw / c.scale, c.vh / c.scale, 0, 0, PIC_OUT, PIC_OUT);
      let q = 0.88, blob = null;
      for (let i = 0; i < 5; i++) { blob = await new Promise((r) => out.toBlob(r, 'image/jpeg', q)); if (blob && blob.size <= 200 * 1024) break; q -= 0.1; }
      const id = await upload(blob, 'image/jpeg', 'avatar');
      act({ t: 'profile.pic', mediaId: id });
      cropClose(); toast('Profile picture saved ✨');
    } catch (e) { c.saving = false; toast(e.message || 'Couldn’t save that picture'); render(); }
  }
  function cropSheet() {
    const back = cropClose;
    const c = CROP; if (!c) return null; const ban = c.from === 'banner';
    return h('div', { class: 'sheet-bg', onclick: (e) => { if (e.target.classList.contains('sheet-bg') && !c.saving) back(); } },
      h('div', { class: 'sheet stack center' },
        h('div', { class: 'row' }, h('h2', { class: 'grow', style: 'text-align:left' }, ban ? 'Your banner' : 'Your picture'), h('button', { class: 'iconbtn', onclick: back, 'aria-label': 'Close', disabled: c.saving }, '✕')),
        h('p', { class: 'muted small' }, 'Drag to move, pinch or slide to zoom, so it’s framed just right.'),
        h('div', { class: 'crop-wrap' + (ban ? ' banner' : '') }, h('canvas', { id: 'crop-cv', width: c.vw, height: c.vh }), h('div', { class: 'crop-ring' + (ban ? ' rect' : '') })),
        h('input', { id: 'crop-zoom', type: 'range', min: '1', max: '4', step: '0.01', value: String(c.scale / c.min), class: 'crop-slider', 'aria-label': 'Zoom', oninput: (e) => cropZoom(Number(e.target.value), c.vw / 2, c.vh / 2) }),
        h('button', { class: 'btn primary', disabled: c.saving, onclick: ban ? saveBanner : savePic }, c.saving ? 'Saving…' : ban ? 'Save banner' : 'Save picture'),
        h('div', { class: 'row', style: 'gap:10px;justify-content:center' },
          h('button', { class: 'btn ghost small', disabled: c.saving, onclick: () => (ban ? startBannerPick() : startPicPick(c.from)) }, 'Choose a different photo'),
          h('button', { class: 'btn soft small', disabled: c.saving, onclick: back }, 'Cancel'))));
  }
  function picSettings(me) {
    return h('div', { class: 'card stack center picset' },
      h('div', { class: 'av big haspic-wrap', style: '--c:' + me.color }, (() => { const u = picOf(me); return u ? h('img', { src: u, alt: 'Your picture' }) : me.emoji; })()),
      h('b', null, 'Profile picture'),
      h('div', { class: 'row', style: 'justify-content:center;gap:10px' },
        h('button', { class: 'btn soft small', onclick: startPicPick }, me.pic ? 'Change photo' : 'Add a photo'),
        me.pic ? h('button', { class: 'btn ghost small', onclick: () => { act({ t: 'profile.pic' }); toast('Back to your emoji'); } }, 'Remove') : null),
      h('p', { class: 'muted small' }, me.pic ? 'Your person sees this instead of your emoji.' : 'Pick one from your phone. Otherwise your emoji shows.'));
  }


  // ---------- profile tab ----------
  const pfDur = (sec) => { const m = Math.floor((sec || 0) / 60); const hh = Math.floor(m / 60); return hh ? hh + ' h ' + (m % 60) + ' min' : m + ' min'; };
  const pfDay = (ms) => (ms ? new Date(T.toMs(ms)).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
  // playtime: while the app is on screen, tell the server every 30 seconds how long it has been open (and on which screen)
  let playLast = Date.now();
  function playBeat() {
    const n = Date.now(); const s = Math.min(Math.round((n - playLast) / 1000), 45); playLast = n;
    if (s >= 1 && S.room && S.room.partner) tx({ t: 'prof.beat', s, v: view() });
  }
  setInterval(() => { if (document.visibilityState === 'visible') playBeat(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') playLast = Date.now(); else playBeat(); });
  function profOpen() { if (S.room && S.room.partner) tx({ t: 'prof.open' }); }
  setInterval(() => { if (document.visibilityState === 'visible' && view() === 'profile') profOpen(); }, 30000);

  function startBannerPick() { // pick a photo, then frame it in the 3:1 crop sheet
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      try { const im = await loadImage(f); openCrop(im, 900, 300, 'banner'); }
      catch { toast('Couldn’t read that photo. Try a JPG or PNG'); }
    };
    inp.click();
  }
  function postComment(on) {
    const text = (S.draft['pf-comment'] || '').trim(); if (!text) return;
    if (!tx({ t: 'prof.comment', on, text })) return toast('Reconnecting… try again in a second');
    S.draft['pf-comment'] = ''; render();
  }
  function profile(r) {
    const mine = S.profWho !== 'partner'; const p = mine ? r.me : r.partner; const slot = mine ? r.slot : (r.slot === 'a' ? 'b' : 'a');
    const st = r.stats; const ps = S.profStats; const pl = ps && ps.play ? ps.play[slot] : null;
    const bu = p.banner ? mediaUrl(p.banner) : null;
    const tile = (n, l) => h('div', { class: 'pf-stat' }, h('span', { class: 'n' }, String(n)), h('span', { class: 'l' }, l));
    const days = st.since ? Math.max(0, Math.floor((Date.now() + S.skew - st.since) / 86400000)) : 0;
    const played = st.games.reduce((n, g) => n + g.played, 0), won = st.games.reduce((n, g) => n + g[slot], 0);
    const lv = r.lvl; const streak = (r.daily && r.daily.streak) || 0;
    const gt = pl ? Object.entries(pl.g) : [];
    const gameSec = gt.filter(([k]) => GAME_VIEWS.includes(k)).reduce((n, [, v2]) => n + v2, 0);
    const chatSec = pl ? (pl.g.chat || 0) : 0;
    const tiles = gameTiles(r);
    const top = gt.filter(([k]) => GAME_VIEWS.includes(k)).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const comments = ((r.pcomments && r.pcomments[slot]) || []).slice().reverse();
    const person = (s2) => (s2 === r.slot ? r.me : r.partner);
    return h('div', { class: 'stack' }, topBar(r),
      h('div', { class: 'pf-toggle' },
        h('button', { class: mine ? 'on' : '', onclick: () => { S.profWho = 'me'; S.bioEdit = false; render(); } }, '🙋 My profile'),
        h('button', { class: mine ? '' : 'on', onclick: () => { S.profWho = 'partner'; S.bioEdit = false; render(); } }, nameTag(r.partner))),
      h('div', { class: 'pf-head' },
        h('div', { class: 'pf-banner', style: '--c:' + p.color }, bu ? h('img', { src: bu, alt: '' }) : null,
          mine ? h('button', { class: 'pf-edit', disabled: !!S.bannerBusy, onclick: startBannerPick }, S.bannerBusy ? 'Saving…' : '📷 ' + (p.banner ? 'Change banner' : 'Add banner')) : null,
          mine && p.banner ? h('button', { class: 'pf-edit l', onclick: () => { act({ t: 'profile.banner' }); toast('Banner removed'); } }, 'Remove') : null),
        h('div', { class: 'pf-av', style: '--c:' + p.color }, avatar(p, 'big'), mine ? h('button', { class: 'pf-avedit', 'aria-label': 'Change picture', onclick: () => startPicPick('profile') }, '📷') : null)),
      h('div', { class: 'pf-name' }, h('h2', null, p.name), h('span', { class: 'streak' }, 'Lv ' + (lv ? lv.level : 1)),
        mine ? null : h('span', { class: 'muted small' }, p.online ? 'here now' : 'was here ' + seenAt(p.lastSeen))),
      charCard(r, mine, p),
      (mine && S.bioEdit)
        ? h('div', { class: 'card pf-compose' }, h('label', { class: 'lbl' }, 'Your bio'),
          field('pf-bio', { multiline: true, max: 300, placeholder: 'Tell ' + r.partner.name + ' about you…' }),
          h('p', { class: 'muted small' }, 'Up to 300 characters'),
          h('div', { class: 'row', style: 'gap:10px' },
            h('button', { class: 'btn primary small', onclick: () => { act({ t: 'profile.bio', bio: S.draft['pf-bio'] || '' }); S.bioEdit = false; render(); toast('Bio saved ✨'); } }, 'Save'),
            h('button', { class: 'btn ghost small', onclick: () => { S.bioEdit = false; render(); } }, 'Cancel')))
        : h('div', { class: 'card stack' },
          p.bio ? h('div', { class: 'pf-bio' }, p.bio) : h('p', { class: 'muted' }, mine ? 'Add a little bio so ' + r.partner.name + ' can see what’s on your mind 💭' : p.name + ' hasn’t written a bio yet.'),
          mine ? h('button', { class: 'btn soft small', onclick: () => { S.draft['pf-bio'] = p.bio || ''; S.bioEdit = true; render(); } }, p.bio ? 'Edit bio' : 'Write a bio') : null),
      h('div', { class: 'card stack' }, h('b', null, '📊 Stats'),
        h('div', { class: 'pf-stats' },
          tile(ps ? ps.msgs[slot] : '…', '💬 Messages sent'), tile(st.hearts[slot], '💗 Hearts sent'),
          tile(played, '🎮 Games played'), tile(won, '🏆 Games won'),
          tile(streak ? streak + (streak === 1 ? ' day' : ' days') : '—', '🔥 Streak'), tile(lv ? 'Lv ' + lv.level : '—', '⭐ ' + (lv ? lv.title : 'Couple level')),
          tile(days, '💞 Days together'), tile(pfDay(p.since || st.since), '🗓️ Member since'))),
      h('div', { class: 'card stack' }, h('b', null, '⏱️ Playtime'),
        h('div', { style: 'font-size:28px;font-weight:800' }, pl ? pfDur(pl.t) : '…'),
        h('p', { class: 'muted small' }, 'Time ' + (mine ? 'you’ve' : p.name + ' has') + ' spent in Our Room (counted while the app is open on screen). Tracking started with this update.'),
        pl && pl.t > 0 ? h('div', { class: 'stack', style: 'gap:8px' },
          [['🎮 In games', gameSec], ['💬 In chat', chatSec]].map(([l, sec]) => h('div', { class: 'stack', style: 'gap:4px' }, h('div', { class: 'row' }, h('span', { class: 'grow' }, l), h('b', null, pfDur(sec))), h('div', { class: 'pf-bar' }, h('i', { style: 'width:' + Math.min(100, Math.round(100 * sec / pl.t)) + '%' })))),
          top.length ? h('p', { class: 'muted small' }, 'Most played: ' + top.map(([k, sec]) => { const tl = tiles.find((x) => x.v === k); return (tl ? tl.e + ' ' + tl.t : k) + ' (' + pfDur(sec) + ')'; }).join(' · ')) : null) : null),
      h('div', { class: 'card stack' }, h('b', null, '📝 Comment wall'),
        h('div', { class: 'pf-compose' },
          field('pf-comment', { multiline: true, max: 500, placeholder: mine ? 'Write on your own wall…' : 'Write something sweet for ' + p.name + '…' }),
          h('button', { class: 'btn primary small', style: 'align-self:flex-end', onclick: () => postComment(slot) }, 'Post 💌')),
        comments.length ? h('div', null, comments.map((c) => { const au = person(c.by); return h('div', { class: 'pf-cm' }, avatar({ ...au, online: undefined }, 'sm'),
          h('div', { class: 'bd' }, h('div', { class: 'who' }, h('b', null, au.name), seenAt(c.at)), h('p', null, c.text)),
          (c.by === r.slot || mine) ? h('button', { class: 'x', 'aria-label': 'Delete comment', onclick: () => { if (confirm('Delete this comment?')) act({ t: 'prof.del', on: slot, id: c.id }); } }, '🗑️') : null); }))
          : h('p', { class: 'muted small center' }, 'No comments yet. Be the first to write something 💕')),
      tabbar(r));
  }

  // ----- time zone setting -----
  function setTz(val) {
    const pref = T.cleanPref(val); if (pref == null) return;
    ls.set('tz', pref); if (S.room && S.room.me) S.room.me.tz = pref; // every time on screen switches right away
    act({ t: 'profile.tz', tz: pref }); S.tzOpen = false; saveCaches(); render();
    toast(pref === 'auto' ? 'Using this phone’s time zone ✓' : 'Time zone set to ' + T.zoneLabel(pref) + ' ✓');
  }
  function tzSettings(r) {
    const pref = tzPref(); const zone = T.resolveZone(pref); const now = Date.now() + S.skew; const open = !!S.tzOpen;
    const row = (val, title, sub) => h('button', { class: 'tz-row' + (pref === val ? ' sel' : ''), onclick: () => setTz(val) },
      h('span', { class: 'grow' }, h('b', null, title), sub ? h('span', { class: 'small muted tz-sub' }, sub) : null), h('span', { class: 'tz-time' }, T.fmtTime(now, val)));
    const listed = new Set(T.ZONES.flatMap(([, l]) => l.map((x) => x[0])));
    const list = open ? h('div', { class: 'tz-list' },
      row('auto', 'Auto (Device Timezone)', T.zoneLabel(T.deviceZone()) + ' · ' + T.gmtLabel(T.deviceZone(), now)),
      pref !== 'auto' && !listed.has(pref) ? row(pref, T.zoneLabel(pref), T.gmtLabel(pref, now)) : null,
      T.ZONES.map(([g, zs]) => [h('div', { class: 'tz-group' }, g), zs.map(([id, label]) => row(id, label, T.gmtLabel(id, now)))])) : null;
    return h('div', { class: 'card stack' }, h('b', null, '🕒 Timezone'),
      h('p', { class: 'muted small' }, (pref === 'auto' ? 'Auto (Device Timezone) · ' : '') + T.zoneLabel(zone) + ' · ' + T.gmtLabel(zone, now) + ' · it’s ' + T.fmtTime(now, pref) + ' for you. Message times and last seen use this, just for you.'),
      h('button', { class: 'btn soft', onclick: () => { S.tzOpen = !S.tzOpen; render(); } }, open ? 'Close list' : 'Change timezone'), list,
      h('p', { class: 'muted small' }, 'The daily question and streak change days at midnight Eastern Time for both of you.'));
  }

  function transferSettings(r) {
    const tc = S.transfer && S.transfer.until > Date.now() ? S.transfer : null;
    const pn = r.partner ? r.partner.name : '';
    const forP = !!(tc && tc.forPartner);
    return h('div', { class: 'card stack' }, h('b', null, '📲 Move to app / another device'),
      h('p', { class: 'muted small' }, 'Sign into your spot here from the installed home-screen app or another phone, without joining again.' + (r.partner ? ' If ' + pn + ' signed out everywhere, you can make a code for them too.' : '')),
      tc ? h('p', { class: 'center' }, h('b', null, forP ? '💗 This code is for ' + (tc.targetName || pn) : '📱 This code is for your own device')) : null,
      tc ? h('div', { class: 'codebox' }, [...tc.code].map((c) => h('span', null, c))) : null,
      tc ? h('button', { class: 'btn soft', onclick: () => copy(tc.code, 'Transfer code copied') }, 'Copy code') : null,
      tc ? h('p', { class: 'muted small' }, forP
        ? ['Expires in 10 minutes, and works once. Send this code to ' + (tc.targetName || pn) + ' — they tap ', h('i', null, 'Already in a room? Move to this app'), ' on the welcome screen and enter it.']
        : ['Expires in 10 minutes. Open the installed app, tap ', h('i', null, 'Already in a room? Move to this app'), ', and enter this code.']) : null,
      h('button', { class: 'btn ' + (tc ? 'ghost' : 'soft'), onclick: () => act({ t: 'transfer_code' }) }, tc && !forP ? 'Get a new code' : 'Get transfer code'),
      r.partner ? h('button', { class: 'btn ' + (forP ? 'ghost' : 'soft'), onclick: () => act({ t: 'transfer_code', forPartner: true }) }, 'Get code for ' + pn) : null);
  }

  // ----- settings sheet -----
  function settings(r) {
    const me = r.me; const dm = { name: me.name, emoji: me.emoji, color: me.color };
    if (S.sheetDraft == null) { S.sheetDraft = dm; S.draft['s-name'] = me.name; }
    const d = S.sheetDraft;
    const close = () => { S.sheet = null; S.sheetDraft = null; S.transfer = null; render(); };
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    return h('div', { class: 'sheet-bg', onclick: (e) => { if (e.target.classList.contains('sheet-bg')) close(); } },
      h('div', { class: 'sheet stack' },
        h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Settings'), h('button', { class: 'iconbtn', onclick: close, 'aria-label': 'Close' }, '✕')),
        picSettings(me),
        h('div', null, h('label', { class: 'lbl' }, 'Your name'), field('s-name', { max: 20, oninput: (v) => { d.name = v; } })),
        h('div', { class: 'picker' }, EMOJIS.map((e) => h('button', { class: e === d.emoji ? 'sel' : '', onclick: () => { d.emoji = e; render(); } }, e))),
        h('div', { class: 'colors' }, COLORS.map((c) => h('button', { class: c === d.color ? 'sel' : '', style: '--c:' + c, 'aria-label': 'colour ' + c, onclick: () => { d.color = c; render(); } }))),
        h('button', { class: 'btn primary', onclick: () => { act({ t: 'profile', name: (S.draft['s-name'] || d.name || '').trim() || me.name, emoji: d.emoji, color: d.color }); ls.set('profile', { ...d }); close(); toast('Saved ✨'); } }, 'Save'),
        tzSettings(r),
        pushSettings(r),
        themePicker(r),
        h('div', { class: 'card stack' }, h('b', null, 'Room code'), h('div', { class: 'codebox' }, [...r.code].map((c) => h('span', null, c))),
          h('button', { class: 'btn soft', onclick: () => share(r.code) }, 'Share invite link')),
        transferSettings(r),
        standalone ? h('p', { class: 'muted small center' }, '✅ Installed on this phone') : h('div', { class: 'card stack' }, h('b', null, '📲 Put it on your home screen'),
          S.installEvt ? h('button', { class: 'btn primary', onclick: doInstall }, 'Install app') : null,
          h('p', { class: 'muted small' }, 'iPhone: open this page in Safari, tap the Share button, then “Add to Home Screen”.'),
          h('p', { class: 'muted small' }, 'Android: open it in Chrome, tap ⋮ then “Install app” (or “Add to Home screen”).')),
        h('button', { class: 'btn ghost', onclick: () => { if (confirm('Leave this room on this phone? Your person and your history stay safe. To sign back in on this phone later, first get a transfer code from Settings on a device where you’re still signed in, or ask your person to make a code for you.')) { S.session = null; ls.del('session'); S.room = null; S.sheet = null; S.sheetDraft = null; S.draft = {}; S.chat = emptyChat(); clearCaches(); history.replaceState(null, '', location.pathname); render(); } } }, 'Leave room on this phone')));
  }

  // ---------- render with a tiny DOM "morph" so typing/scroll/focus never get disturbed ----------
  function morph(oldN, newN) {
    if (oldN.nodeType !== newN.nodeType || oldN.nodeName !== newN.nodeName) { oldN.replaceWith(newN); return; }
    if (oldN.nodeType === 3) { if (oldN.nodeValue !== newN.nodeValue) oldN.nodeValue = newN.nodeValue; return; }
    for (const a of [...oldN.attributes]) if (!newN.hasAttribute(a.name)) oldN.removeAttribute(a.name);
    for (const a of [...newN.attributes]) if (oldN.getAttribute(a.name) !== a.value) oldN.setAttribute(a.name, a.value);
    for (const k of ['onclick', 'oninput', 'onkeydown', 'onscroll', 'onpaste']) oldN[k] = newN[k];
    if (oldN.nodeType === 1 && oldN.hasAttribute('data-c3d')) return; // the 3D viewer owns its canvas
    if (oldN.nodeName === 'INPUT' || oldN.nodeName === 'TEXTAREA') { if (oldN.value !== newN.value) oldN.value = newN.value; return; }
    const oc = [...oldN.childNodes], nc = [...newN.childNodes];
    for (let i = 0; i < nc.length; i++) { if (oc[i]) morph(oc[i], nc[i]); else oldN.appendChild(nc[i]); }
    for (let i = oc.length - 1; i >= nc.length; i--) oc[i].remove();
  }
  let lastKey = '';
  function screen() {
    if (S.resuming && !S.room) return loading(S.conn === 'online' ? 'Opening your room…' : 'Waking up the room…', S.tries > 1 ? 'First open after a quiet spell can take up to a minute. Hang tight 💞' : '');
    if (!S.session && !S.room) return welcome();
    if (!S.room) return loading('Opening your room…');
    const r = S.room;
    if (!r.partner) return lobby(r);
    const v = view();
    return ({ home, games, stats, profile, pet, notes: notesView, watch, daily, wyr, q21, ttt, c4, rps, chat, wd, hm, mm, bs, db, ck, dg, tv, td, ml, er, uno, tt, bingo, cards: cardsView }[v] || home)(r);
  }
  function connBanner() {
    if (!(S.session || S.room)) return null;
    if (navigator.onLine === false) return h('div', { class: 'conn off', role: 'status' }, '📴 You’re offline. Messages will send when you’re back.');
    if (S.conn === 'online' && !S.stale) return null;
    if (S.stale && S.conn !== 'online') return h('div', { class: 'conn wake', role: 'status' }, h('span', { class: 'spin sm' }), S.tries > 1 ? ' Waking up the room… the first open after a quiet spell can take up to a minute ☕' : ' Connecting…');
    if (S.stale) return h('div', { class: 'conn wake', role: 'status' }, h('span', { class: 'spin sm' }), ' Catching up…');
    return h('div', { class: 'conn', role: 'status' }, '⚠️ Connection lost. Reconnecting…' + (S.tries > 2 ? ' (the server may be waking up ☕)' : ''));
  }
  // popup on every other screen: top of the page, tap to open the chat
  function renderTypingPop() {
    const show = !!(S.partnerTyping && S.room && S.room.partner && view() !== 'chat' && !S.mini && !S.sheet);
    let pop = $('typing-pop');
    if (!show) { if (pop) pop.remove(); return; }
    const p = S.room.partner;
    const fresh = h('button', { id: 'typing-pop', class: 'typing-pop', style: '--c:' + p.color, onclick: () => go('chat') },
      h('span', { class: 'te2' }, avatar(p, 'sm')), h('span', { class: 'grow' }, h('b', null, p.name + ' is typing'), h('span', { class: 'tdots' }, h('i'), h('i'), h('i'))),
      h('span', { class: 'muted small' }, 'Tap to open chat'));
    if (pop) morph(pop, fresh); else document.body.appendChild(fresh);
  }
  // which message is at the top of a chat list, and where, so a re-render can keep it in place
  const chatListEl = () => $('chat-list') || $('mini-list');
  function chatAnchor(list) {
    const top = list.getBoundingClientRect().top;
    for (const el of list.querySelectorAll('[data-mid]')) { const r = el.getBoundingClientRect(); if (r.bottom > top + 1) return { id: el.getAttribute('data-mid'), off: r.top - top }; }
    return null;
  }
  function keepAnchor(list, a) {
    const el = list.querySelector('[data-mid="' + a.id + '"]'); if (!el) return false;
    const d = el.getBoundingClientRect().top - list.getBoundingClientRect().top - a.off;
    if (Math.abs(d) > 0.5) list.scrollTop += d;
    return true;
  }
  function render() {
    const app = $('app');
    const list = $('chat-list');
    const was = list ? { top: list.scrollTop, h: list.scrollHeight, bottom: list.scrollHeight - list.scrollTop - list.clientHeight < 80, anchor: chatAnchor(list) } : null;
    const prepend = !!(S.chat && S.chat.prepend);
    const key = (S.session ? 's' : 'n') + (S.room ? 'r' + (S.room.partner ? 'p' : 'w') : '') + view() + (S.resuming ? 'x' : '') + (S.sheet || '');
    const live = S.room && S.room.partner && S.session;
    const mini = $('mini-list');
    const miniWas = mini ? mini.scrollHeight - mini.scrollTop - mini.clientHeight < 80 : true;
    const miniAnchor = mini && !miniWas ? chatAnchor(mini) : null;
    const wrap = h('div', null, connBanner(), S.update ? h('button', { class: 'update-pill', onclick: () => location.reload() }, '✨ New version ready. Tap to refresh') : null, screen(),
      live ? miniChat(S.room) : null, S.sheet === 'settings' && S.room ? settings(S.room) : null, S.sheet === 'install' ? installSheet() : null, S.sheet === 'crop' ? cropSheet() : null, S.sheet === 'wardrobe' && S.room ? wardrobe(S.room) : null, viewer());
    if (key !== lastKey) { app.replaceChildren(wrap); window.scrollTo(0, 0); lastKey = key; }
    else morph(app.firstChild, wrap);
    renderTypingPop(); renderSurprise(); renderCardsPop(); renderCratePop(); sync3d();
    document.body.classList.toggle('minichat', !!(S.mini && live && MINI_VIEWS().includes(view())));
    const mini2 = $('mini-list');
    if (mini2 && (miniWas || S.chat.stickBottom)) mini2.scrollTop = mini2.scrollHeight;
    else if (mini2 && miniAnchor) keepAnchor(mini2, miniAnchor);
    document.body.classList.toggle('chatting', view() === 'chat' && !!(S.room && S.room.partner) && !S.sheet);
    const list2 = $('chat-list');
    if (list2 && view() === 'chat' && S.chat) {
      if (prepend && was) list2.scrollTop = list2.scrollHeight - was.h + was.top;
      else if (S.chat.stickBottom || !was || was.bottom) list2.scrollTop = list2.scrollHeight;
      else if (!(was.anchor && keepAnchor(list2, was.anchor))) list2.scrollTop = was.top;
      S.chat.prepend = false; S.chat.stickBottom = false;
    }
    afterRender();
  }

  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installEvt = e; render(); });
  window.addEventListener('appinstalled', () => { S.installEvt = null; if (S.sheet === 'install') S.sheet = null; render(); });
  const bootAt = Date.now();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('message', (e) => {
      const d = e.data || {};
      if (d.t === 'update') {
        // a newer app was downloaded in the background: reload right away if we just opened, otherwise offer it
        const busy = document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.nodeName);
        if (Date.now() - bootAt < 4000 && !busy && !sessionStorage.getItem('ourroom.reloaded')) { sessionStorage.setItem('ourroom.reloaded', '1'); location.reload(); }
        else { S.update = true; render(); }
      }
      if (d.t === 'open' && d.url) { const hsh = String(d.url).split('#')[1]; if (hsh && VIEWS.includes(hsh)) go(hsh); }
    });
  }
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  // pre-fill the name box from the last time
  S.draft['w-name'] = S.profile.name || '';
  render(); connect();
  window.__ourRoom = S; // handy for testing
})();
