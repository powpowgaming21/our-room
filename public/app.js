'use strict';
(() => {
  // ---------- tiny helpers ----------
  const EMOJIS = ['🌸','🦊','🐻','🐱','🐶','🐰','🐼','🦋','🌙','⭐','🍓','🍑','🍒','🌻','🐙','🦄','🐸','🍄','🌈','🔥','🐧','🦉','🫧','🍉'];
  const COLORS = ['#ff8a7a','#ffb36b','#f4d35e','#8fd694','#6fd3d0','#7fb5ff','#b79cff','#ff8fc7'];
  const VIEWS = ['home', 'daily', 'wyr', 'q21', 'ttt', 'c4', 'rps', 'chat'];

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

  // ---------- state ----------
  const S = {
    conn: 'connecting', room: null, session: ls.get('session', null),
    profile: ls.get('profile', { name: '', emoji: EMOJIS[0], color: COLORS[0] }),
    joinCode: '', resuming: false, notice: '', draft: {}, sheet: null, skew: 0, installEvt: null, tries: 0, busy: false,
    chat: { messages: [], hasMore: false, loaded: false, loading: false, prepend: false, stickBottom: false },
  };
  const qp = new URLSearchParams(location.search);
  if (qp.get('join')) S.joinCode = qp.get('join').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (S.joinCode) S.draft['w-code'] = S.joinCode;
  if (S.session) S.resuming = true;
  const view = () => { const v = location.hash.slice(1); return VIEWS.includes(v) ? v : 'home'; };
  const emptyChat = () => ({ messages: [], hasMore: false, loaded: false, loading: false, prepend: false, stickBottom: false });
  function enterChat() {
    if (!S.chat) S.chat = emptyChat();
    if (!S.chat.loaded && !S.chat.loading) { S.chat.loading = true; S.chat.stickBottom = true; tx({ t: 'chat.load' }); }
    tx({ t: 'chat.seen' });
  }
  function leaveChat() { tx({ t: 'chat.away' }); }
  const go = (v) => {
    const from = view();
    if (v === 'chat' && from !== 'chat') enterChat();
    if (v !== 'chat' && from === 'chat') leaveChat();
    if (v === 'home') { history.replaceState(null, '', location.pathname); render(); }
    else location.hash = v;
  };
  window.addEventListener('hashchange', () => { if (view() === 'chat') enterChat(); render(); });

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
      S.conn = 'online'; S.tries = 0; lastMsg = Date.now();
      if (S.session) { S.resuming = true; tx({ t: 'resume', code: S.session.code, token: S.session.token }); if (view() === 'chat') { S.chat.loaded = false; S.chat.loading = false; enterChat(); } }
      render();
    };
    ws.onmessage = (e) => { lastMsg = Date.now(); let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
    ws.onclose = () => { if (mine !== ws) return; S.conn = 'offline'; S.tries++; scheduleRetry(); render(); };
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
  window.addEventListener('online', () => { S.tries = 0; connect(); });
  setInterval(() => { if (document.visibilityState === 'visible') { tx({ t: 'sync' }); } }, 5 * 60 * 1000);
  setInterval(() => { if (document.visibilityState === 'visible' && S.room) render(); }, 30000);

  function onMsg(m) {
    if (m.t === 'joined') {
      S.session = { code: m.code, token: m.token }; ls.set('session', S.session); S.busy = false; S.notice = '';
    } else if (m.t === 'room') {
      S.resuming = false; S.busy = false; S.skew = m.room.serverTime - Date.now();
      S.room = m.room; render(); checkHearts();
    } else if (m.t === 'chat') {
      if (m.prepend) {
        const ids = new Set(S.chat.messages.map((x) => x.id));
        S.chat.messages = [...m.messages.filter((x) => !ids.has(x.id)), ...S.chat.messages];
        S.chat.prepend = true;
      } else {
        const live = S.chat.messages; const ids = new Set(m.messages.map((x) => x.id));
        S.chat.messages = [...m.messages, ...live.filter((x) => !ids.has(x.id))];
      }
      S.chat.hasMore = m.hasMore; S.chat.loaded = true; S.chat.loading = false; render();
    } else if (m.t === 'chat.msg') {
      if (!S.chat.messages.some((x) => x.id === m.message.id)) S.chat.messages.push(m.message);
      if (view() === 'chat') tx({ t: 'chat.seen' });
      render();
    } else if (m.t === 'gone') {
      S.session = null; ls.del('session'); S.room = null; S.resuming = false; S.chat = emptyChat();
      S.notice = 'That room is not available any more. You can start a fresh one.'; render();
    } else if (m.t === 'err') {
      S.busy = false; toast(m.msg); render();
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
  const avatar = (p, cls) => h('div', { class: 'av ' + (cls || ''), style: '--c:' + p.color }, p.emoji, p.online === undefined ? null : h('i', { class: 'dot' + (p.online ? ' on' : '') }));
  const back = (title) => h('div', { class: 'top' }, h('button', { class: 'iconbtn', 'aria-label': 'Back', onclick: () => go('home') }, '←'), h('div', { class: 'title' }, title));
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
      h('p', { class: 'muted small center' }, 'Private. No ads, no tracking. Just the two of you.'));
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
          h('span', { class: 'muted small' }, !p ? 'Waiting for your person' : p.online ? p.name + ' is here now 💚' : p.name + ' was here ' + ago(p.lastSeen)))),
      h('button', { class: 'iconbtn', 'aria-label': 'Settings', onclick: () => { S.sheet = 'settings'; render(); } }, '⚙️'));
  }

  function home(r) {
    const d = r.daily; const p = r.partner;
    let dailyMsg, dailyBadge = null;
    if (d.both) dailyMsg = 'You both answered. Go see! 💞';
    else if (d.mine && !d.partnerLocked) dailyMsg = 'Locked in 🔒 Waiting for ' + p.name + '…';
    else if (!d.mine && d.partnerLocked) { dailyMsg = p.name + ' already locked in. Your turn! 💌'; dailyBadge = 'Your turn'; }
    else dailyMsg = 'One question a day. Answers stay hidden until you both lock in.';
    const mePlay = (slot) => slot === r.slot;
    const tiles = [
      { v: 'wyr', e: '🤔', t: 'Would you rather', d: 'Pick in secret, then reveal', b: r.wyr.partnerPicked && !r.wyr.mine ? p.name + ' picked' : (r.wyr.revealed ? null : null) },
      { v: 'q21', e: '❓', t: '21 Questions', d: 'Guess what they are thinking', b: q21Badge(r) },
      { v: 'ttt', e: '❌', t: 'Tic tac toe', d: 'Classic, live', b: !r.ttt.winner && mePlay(r.ttt.turn) ? 'Your turn' : null },
      { v: 'c4', e: '🔴', t: 'Connect 4', d: 'Drop, line up four', b: !r.c4.winner && mePlay(r.c4.turn) ? 'Your turn' : null },
      { v: 'rps', e: '✂️', t: 'Rock paper scissors', d: 'Shoot together', b: r.rps.partnerPicked && !r.rps.mine ? p.name + ' picked' : null },
    ];
    return h('div', { class: 'stack' },
      topBar(r),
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
      h('h2', null, 'Play together'),
      h('div', { class: 'grid2' }, tiles.map((t) => h('button', { class: 'tile', onclick: () => go(t.v) },
        t.b ? h('span', { class: 'badge' }, t.b) : null, h('span', { class: 'e' }, t.e), h('b', null, t.t), h('span', { class: 'd' }, t.d)))),
      installHint());
  }
  function q21Badge(r) {
    const g = r.q21; const p = r.partner.name;
    if (g.phase === 'setup' && g.iAmThinker) return 'Pick something';
    if (g.phase === 'ask' && g.iAmThinker && g.qs.length && g.qs[g.qs.length - 1].a == null) return 'Answer ' + p;
    if (g.phase === 'judge' && g.iAmThinker) return p + ' guessed';
    return null;
  }
  function installHint() {
    if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) return null;
    return h('button', { class: 'btn ghost', onclick: () => { S.sheet = 'settings'; render(); } }, '📲 Add Our Room to your home screen');
  }
  let lastHeartAt = 0;
  function sendHeart() {
    const t = Date.now(); if (t - lastHeartAt < 600) return; lastHeartAt = t;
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
  const ans = (who, text) => h('div', { class: 'ans pop', style: '--c:' + who.color }, h('div', { class: 'nm' }, who.emoji + ' ' + who.name), text);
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
      h('div', { class: 's', style: '--c:' + r.me.color }, h('b', null, sc[me]), h('span', null, r.me.emoji + ' ' + r.me.name)),
      h('div', { class: 's' }, h('b', null, sc.d), h('span', null, 'Draws')),
      h('div', { class: 's', style: '--c:' + r.partner.color }, h('b', null, sc[them]), h('span', null, r.partner.emoji + ' ' + r.partner.name)));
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

  // ----- chat -----
  function fmtChatTime(ts) {
    const d = new Date(ts);
    const nowEt = new Date(Date.now() + S.skew);
    const day = (x) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(x);
    const time = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(d);
    if (day(d) === day(nowEt)) return time;
    const date = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' }).format(d);
    return date + ' · ' + time;
  }
  function sendChat() {
    const text = draft('c-text'); if (!text) return toast('Type a message first');
    S.chat.stickBottom = true;
    act({ t: 'chat.send', text });
    clearDraft('c-text');
    render();
    const el = $('c-text'); if (el) el.focus();
  }
  function chat(r) {
    const p = r.partner;
    const loadOlder = () => {
      if (!S.chat.hasMore || S.chat.loading || !S.chat.messages.length) return;
      S.chat.loading = true;
      tx({ t: 'chat.load', before: S.chat.messages[0].id });
    };
    const bubbles = S.chat.messages.map((m) => {
      const mine = m.slot === r.slot;
      const who = mine ? r.me : p;
      return h('div', { class: 'bubble' + (mine ? ' me' : ' them'), style: '--c:' + who.color },
        h('div', { class: 'meta' }, who.emoji + ' ' + who.name + ' · ' + fmtChatTime(m.at)),
        m.text);
    });
    return h('div', { class: 'chat-screen' },
      back('Chat'),
      h('div', { class: 'chat-list', id: 'chat-list', onscroll: (e) => { if (e.target.scrollTop < 64) loadOlder(); } },
        S.chat.loading && S.chat.hasMore ? h('p', { class: 'muted small center' }, 'Loading earlier messages…') : null,
        S.chat.hasMore && !S.chat.loading ? h('button', { class: 'btn ghost small', style: 'width:auto;margin:0 auto', onclick: loadOlder }, 'Load earlier') : null,
        !S.chat.loaded && S.chat.loading ? h('p', { class: 'wait' }, 'Opening your chat…') : null,
        S.chat.loaded && !S.chat.messages.length ? h('p', { class: 'muted center', style: 'margin:auto' }, 'No messages yet. Say hi 💌') : null,
        bubbles),
      h('div', { class: 'chat-compose' },
        field('c-text', { multiline: true, placeholder: 'Message ' + p.name + '…', max: 800, cls: 'chat-input', onEnter: sendChat }),
        h('button', { class: 'btn primary small', onclick: sendChat, 'aria-label': 'Send' }, 'Send')));
  }

  // ----- settings sheet -----
  function settings(r) {
    const me = r.me; const dm = { name: me.name, emoji: me.emoji, color: me.color };
    if (S.sheetDraft == null) { S.sheetDraft = dm; S.draft['s-name'] = me.name; }
    const d = S.sheetDraft;
    const close = () => { S.sheet = null; S.sheetDraft = null; render(); };
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    return h('div', { class: 'sheet-bg', onclick: (e) => { if (e.target.classList.contains('sheet-bg')) close(); } },
      h('div', { class: 'sheet stack' },
        h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Settings'), h('button', { class: 'iconbtn', onclick: close, 'aria-label': 'Close' }, '✕')),
        h('div', null, h('label', { class: 'lbl' }, 'Your name'), field('s-name', { max: 20, oninput: (v) => { d.name = v; } })),
        h('div', { class: 'picker' }, EMOJIS.map((e) => h('button', { class: e === d.emoji ? 'sel' : '', onclick: () => { d.emoji = e; render(); } }, e))),
        h('div', { class: 'colors' }, COLORS.map((c) => h('button', { class: c === d.color ? 'sel' : '', style: '--c:' + c, 'aria-label': 'colour ' + c, onclick: () => { d.color = c; render(); } }))),
        h('button', { class: 'btn primary', onclick: () => { act({ t: 'profile', name: (S.draft['s-name'] || d.name || '').trim() || me.name, emoji: d.emoji, color: d.color }); ls.set('profile', { ...d }); close(); toast('Saved ✨'); } }, 'Save'),
        h('div', { class: 'card stack' }, h('b', null, 'Room code'), h('div', { class: 'codebox' }, [...r.code].map((c) => h('span', null, c))),
          h('button', { class: 'btn soft', onclick: () => share(r.code) }, 'Share invite link')),
        standalone ? h('p', { class: 'muted small center' }, '✅ Installed on this phone') : h('div', { class: 'card stack' }, h('b', null, '📲 Put it on your home screen'),
          S.installEvt ? h('button', { class: 'btn primary', onclick: async () => { S.installEvt.prompt(); await S.installEvt.userChoice; S.installEvt = null; render(); } }, 'Install app') : null,
          h('p', { class: 'muted small' }, 'iPhone: open this page in Safari, tap the Share button, then “Add to Home Screen”.'),
          h('p', { class: 'muted small' }, 'Android: open it in Chrome, tap ⋮ then “Install app” (or “Add to Home screen”).')),
        h('button', { class: 'btn ghost', onclick: () => { if (confirm('Leave this room on this phone? Your person and your history stay safe. You can rejoin with the code.')) { S.session = null; ls.del('session'); S.room = null; S.sheet = null; S.sheetDraft = null; S.draft = {}; S.chat = emptyChat(); history.replaceState(null, '', location.pathname); render(); } } }, 'Leave room on this phone')));
  }

  // ---------- render with a tiny DOM "morph" so typing/scroll/focus never get disturbed ----------
  function morph(oldN, newN) {
    if (oldN.nodeType !== newN.nodeType || oldN.nodeName !== newN.nodeName) { oldN.replaceWith(newN); return; }
    if (oldN.nodeType === 3) { if (oldN.nodeValue !== newN.nodeValue) oldN.nodeValue = newN.nodeValue; return; }
    for (const a of [...oldN.attributes]) if (!newN.hasAttribute(a.name)) oldN.removeAttribute(a.name);
    for (const a of [...newN.attributes]) if (oldN.getAttribute(a.name) !== a.value) oldN.setAttribute(a.name, a.value);
    for (const k of ['onclick', 'oninput', 'onkeydown', 'onscroll']) oldN[k] = newN[k];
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
    return ({ home, daily, wyr, q21, ttt, c4, rps, chat }[v] || home)(r);
  }
  function render() {
    const app = $('app');
    const list = $('chat-list');
    const was = list ? { top: list.scrollTop, h: list.scrollHeight, bottom: list.scrollHeight - list.scrollTop - list.clientHeight < 80 } : null;
    const prepend = !!(S.chat && S.chat.prepend);
    const key = (S.session ? 's' : 'n') + (S.room ? 'r' + (S.room.partner ? 'p' : 'w') : '') + view() + (S.resuming ? 'x' : '') + (S.sheet || '');
    const wrap = h('div', null, S.conn === 'offline' && (S.session || S.room) ? h('div', { class: 'conn' }, S.tries > 2 ? 'Reconnecting… the server may be waking up ☕' : 'Reconnecting…') : null, screen(), S.sheet === 'settings' && S.room ? settings(S.room) : null);
    if (key !== lastKey) { app.replaceChildren(wrap); window.scrollTo(0, 0); lastKey = key; }
    else morph(app.firstChild, wrap);
    document.body.classList.toggle('chatting', view() === 'chat' && !!(S.room && S.room.partner) && !S.sheet);
    const list2 = $('chat-list');
    if (list2 && view() === 'chat' && S.chat) {
      if (prepend && was) list2.scrollTop = list2.scrollHeight - was.h + was.top;
      else if (S.chat.stickBottom || !was || was.bottom) list2.scrollTop = list2.scrollHeight;
      else list2.scrollTop = was.top;
      S.chat.prepend = false; S.chat.stickBottom = false;
    }
  }

  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installEvt = e; });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  // pre-fill the name box from the last time
  S.draft['w-name'] = S.profile.name || '';
  render(); connect();
  window.__ourRoom = S; // handy for testing
})();
