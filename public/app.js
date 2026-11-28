// Iron Meridian — browser client.
(function () {
  const M = window.MERIDIAN, A = window.ART;
  const { cityById, ROUTES, COLOR_NAMES, CARD_COLORS, ROUTE_POINTS, RULES } = M;
  const routeById = {}; ROUTES.forEach((r) => (routeById[r.id] = r));
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const store = {
    get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch {} },
    pref(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } },
  };

  const S = {
    token: store.get('im_token'), user: null, lobby: [], rooms: {}, online: [],
    current: store.get('im_room'), es: null, pollTimer: null, realtime: 'sse',
    lastLobbyJson: '', lastOnlineJson: '',
    screen: null, prev: null, logTab: 'log',
    muted: store.pref('im_muted') === '1', seenSeq: 0, endShown: false,
  };

  // ---------- networking ----------
  async function api(path, body) {
    const res = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && S.user && path !== '/api/login') { logout(); }
    if (!res.ok) throw new Error(data.error || 'Something went wrong.');
    return data;
  }
  function applyRoomUpdate(room) {
    if (!room) return;
    const prev = S.rooms[room.code];
    if (prev && prev.updated === room.updated && JSON.stringify(prev) === JSON.stringify(room)) return;
    S.rooms[room.code] = room;
    if (room.code === S.current) render();
  }
  async function act(action) {
    try {
      const r = await api(`/api/rooms/${S.current}/action`, action);
      if (r.room) applyRoomUpdate(r.room);
      return r;
    }
    catch (e) { toast(e.message, true); throw e; }
  }

  let syncing = false;
  async function syncNow() {
    if (!S.token || !S.user || syncing) return;
    syncing = true;
    try {
      const q = S.current ? '?room=' + encodeURIComponent(S.current) : '';
      const m = await api('/api/sync' + q);
      const lj = JSON.stringify(m.lobby || []);
      const oj = JSON.stringify(m.online || []);
      const lobbyChanged = lj !== S.lastLobbyJson || oj !== S.lastOnlineJson;
      S.lobby = m.lobby || [];
      S.online = m.online || [];
      S.lastLobbyJson = lj;
      S.lastOnlineJson = oj;
      if (lobbyChanged && S.screen === 'lobby') renderLobby();
      if (m.room) applyRoomUpdate(m.room);
    } catch {}
    finally { syncing = false; }
  }

  function connect() {
    if (S.es) { S.es.close(); S.es = null; }
    if (S.pollTimer) { clearInterval(S.pollTimer); S.pollTimer = null; }
    if (S.realtime === 'poll') {
      syncNow();
      S.pollTimer = setInterval(syncNow, 1500);
      return;
    }
    S.es = new EventSource('/api/events?token=' + encodeURIComponent(S.token));
    S.es.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === 'lobby') { S.lobby = m.rooms; if (S.screen === 'lobby') renderLobby(); }
      if (m.type === 'presence') { S.online = m.online; if (S.screen === 'lobby') renderLobby(); }
      if (m.type === 'room') applyRoomUpdate(m.room);
    };
    S.es.onerror = async () => {
      try { await api('/api/me'); } catch { /* logout handled in api */ }
    };
  }

  function logout() {
    store.set('im_token', null); store.set('im_room', null);
    S.token = null; S.user = null; S.current = null; S.rooms = {};
    if (S.es) { S.es.close(); S.es = null; }
    if (S.pollTimer) { clearInterval(S.pollTimer); S.pollTimer = null; }
    render();
  }

  function setRoom(code) {
    S.current = code; store.set('im_room', code); S.prev = null; S.endShown = false; S.seenSeq = 0;
    closeModal();
    if (S.realtime === 'poll') syncNow();
    render();
  }

  // ---------- sound (tiny synth, no files) ----------
  let audio;
  function sound(kind) {
    if (S.muted) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const t = audio.currentTime;
      if (kind === 'chuff') {
        for (let i = 0; i < 4; i++) {
          const len = 0.09, buf = audio.createBuffer(1, audio.sampleRate * len, audio.sampleRate), d = buf.getChannelData(0);
          for (let j = 0; j < d.length; j++) d[j] = (Math.random() * 2 - 1) * (1 - j / d.length);
          const src = audio.createBufferSource(), g = audio.createGain(), f = audio.createBiquadFilter();
          f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = 0.25;
          src.buffer = buf; src.connect(f); f.connect(g); g.connect(audio.destination); src.start(t + i * 0.13);
        }
      } else {
        const notes = kind === 'turn' ? [523, 659, 784] : kind === 'win' ? [523, 659, 784, 1046] : [880];
        notes.forEach((n, i) => {
          const o = audio.createOscillator(), g = audio.createGain();
          o.type = kind === 'draw' ? 'triangle' : 'sine'; o.frequency.value = n;
          g.gain.setValueAtTime(0.0001, t + i * 0.12); g.gain.exponentialRampToValueAtTime(0.2, t + i * 0.12 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + (kind === 'draw' ? 0.12 : 0.35));
          o.connect(g); g.connect(audio.destination); o.start(t + i * 0.12); o.stop(t + i * 0.12 + 0.4);
        });
      }
    } catch {}
  }

  // ---------- ui helpers ----------
  function toast(text, err) {
    const d = document.createElement('div');
    d.className = 'toast' + (err ? ' err' : ''); d.textContent = text;
    $('#toasts').appendChild(d); setTimeout(() => d.remove(), 3500);
  }
  function modal(html, opts = {}) {
    closeModal();
    const o = document.createElement('div');
    o.className = 'overlay'; o.dataset.kind = opts.kind || '';
    o.innerHTML = `<div class="modal">${html}</div>`;
    if (opts.dismiss !== false) o.addEventListener('click', (e) => { if (e.target === o) closeModal(); });
    $('#modal-root').appendChild(o);
    return o;
  }
  function closeModal() { $('#modal-root').innerHTML = ''; }
  function modalKind() { const o = $('#modal-root .overlay'); return o ? o.dataset.kind : null; }

  const LOGO = `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1d3557"/><path d="M10 44h44v6H10z" fill="#f1c453"/><rect x="14" y="22" width="26" height="18" rx="3" fill="#e76f51"/><rect x="40" y="28" width="12" height="12" rx="2" fill="#e76f51"/><rect x="18" y="14" width="6" height="8" fill="#e76f51"/><circle cx="20" cy="44" r="5" fill="#fff"/><circle cx="36" cy="44" r="5" fill="#fff"/><circle cx="48" cy="44" r="4" fill="#fff"/></svg>`;
  const BIG_TRAIN = `<svg viewBox="0 0 420 90" class="bg-train"><g fill="#e76f51"><rect x="300" y="20" width="90" height="50" rx="6"/><rect x="320" y="0" width="18" height="22"/><rect x="380" y="34" width="30" height="36" rx="4"/></g>
    <g fill="#f1c453"><rect x="190" y="26" width="100" height="44" rx="6"/><rect x="80" y="26" width="100" height="44" rx="6"/><rect x="-30" y="26" width="100" height="44" rx="6"/></g>
    <g fill="#1d3557"><circle cx="320" cy="76" r="12"/><circle cx="360" cy="76" r="12"/><circle cx="215" cy="76" r="10"/><circle cx="265" cy="76" r="10"/><circle cx="105" cy="76" r="10"/><circle cx="155" cy="76" r="10"/><circle cx="-5" cy="76" r="10"/><circle cx="45" cy="76" r="10"/></g>
    <g fill="#fff" opacity=".6"><rect x="310" y="28" width="26" height="16" rx="2"/><rect x="200" y="34" width="30" height="14" rx="2"/><rect x="246" y="34" width="30" height="14" rx="2"/><rect x="90" y="34" width="30" height="14" rx="2"/><rect x="136" y="34" width="30" height="14" rx="2"/></g>
    <g class="smoke" fill="#fff" opacity=".7"><circle cx="329" cy="-8" r="9"/><circle cx="310" cy="-20" r="12"/><circle cx="285" cy="-30" r="15"/></g></svg>`;

  function topbar() {
    const u = S.user;
    return `<div class="topbar"><div class="brand">${LOGO} IRON MERIDIAN</div><div class="spacer"></div>
      <button class="ghost small" id="btn-rules">📖 Rules</button>
      <button class="ghost small" id="btn-mute">${S.muted ? '🔇' : '🔊'}</button>
      ${u ? `<div class="me"><span class="avatar">${u.avatar}</span><b>${esc(u.name)}</b></div><button class="ghost small" id="btn-logout">Log out</button>` : ''}</div>`;
  }
  function bindTopbar() {
    const r = $('#btn-rules'); if (r) r.onclick = showRules;
    const m = $('#btn-mute'); if (m) m.onclick = () => { S.muted = !S.muted; store.pref('im_muted', S.muted ? '1' : '0'); m.textContent = S.muted ? '🔇' : '🔊'; };
    const l = $('#btn-logout'); if (l) l.onclick = logout;
  }

  // ---------- screens ----------
  function render() {
    if (!S.user) return renderLogin();
    const room = S.current && S.rooms[S.current];
    if (!room) return renderLobby();
    if (room.status === 'waiting') return renderWaiting(room);
    return renderGame(room);
  }

  async function renderLogin() {
    S.screen = 'login';
    let demo = { accounts: [], password: '' };
    try { demo = await api('/api/demo-accounts'); } catch {}
    $('#app').innerHTML = `<div class="login-wrap"><div class="bg-track"></div>${BIG_TRAIN}
      <div class="login-card"><div class="logo">${LOGO}<div><h1>Iron Meridian</h1><small>Build railways across Europe with friends</small></div></div>
      <div class="muted" style="font-size:14px">Quick start: tap a demo conductor</div>
      <div class="demo-accounts">${demo.accounts.map((a) => `<button data-u="${a.username}"><span>${a.avatar}</span>${esc(a.name)}</button>`).join('')}</div>
      <div class="muted" style="font-size:12px;margin-bottom:14px">Demo password: <b>${esc(demo.password)}</b> · Each browser tab can log in as a different player.</div>
      <div class="tabs"><button class="on" data-tab="login">Log in</button><button data-tab="register">Sign up</button></div>
      <form id="auth-form">
        <input name="username" placeholder="Username" autocomplete="username" required>
        <input name="name" placeholder="Display name" style="display:none">
        <input name="password" type="password" placeholder="Password" autocomplete="current-password" required>
        <div class="error" id="auth-err"></div>
        <button type="submit">All aboard →</button>
      </form></div></div>`;
    let mode = 'login';
    $$('.tabs button').forEach((b) => (b.onclick = () => {
      mode = b.dataset.tab; $$('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
      $('[name=name]').style.display = mode === 'register' ? '' : 'none';
    }));
    const doLogin = async (body, path) => {
      try {
        const r = await api(path, body);
        S.token = r.token; S.user = r.user; if (r.realtime) S.realtime = r.realtime; store.set('im_token', r.token);
        connect(); afterLogin();
      } catch (e) { $('#auth-err').textContent = e.message; }
    };
    $$('.demo-accounts button').forEach((b) => (b.onclick = () => doLogin({ username: b.dataset.u, password: demo.password }, '/api/login')));
    $('#auth-form').onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      doLogin(Object.fromEntries(f), mode === 'login' ? '/api/login' : '/api/register');
    };
  }

  async function afterLogin() {
    const code = new URLSearchParams(location.search).get('room');
    if (code) {
      history.replaceState(null, '', '/');
      try { await api(`/api/rooms/${code.toUpperCase()}/join`, {}); setRoom(code.toUpperCase()); return; }
      catch (e) { toast(e.message, true); }
    }
    render();
  }

  function renderLobby() {
    S.screen = 'lobby';
    let lb = $('#leaderboard') ? $('#leaderboard').innerHTML : '';
    $('#app').innerHTML = `${topbar()}<div class="lobby">
      <div class="panel hero"><div><h1>Welcome, ${esc(S.user.name)}!</h1>
        <p>Collect freight cards, lay track between the great cities of Europe, deliver your secret contracts and race your friends to become the continent's greatest rail baron. 2–5 players.</p>
        <button id="hero-rules" class="ghost small">How to play</button></div>
        <svg class="hero-art" viewBox="0 0 260 140">${heroArt()}</svg></div>
      <div class="panel"><h2>Open lines</h2><div class="room-list" id="rooms">${roomsHTML()}</div></div>
      <div style="display:grid;gap:18px;align-content:start">
        <div class="panel create"><h2>Start a new line</h2>
          <input id="room-name" placeholder="Room name" value="${esc(S.user.name)}'s line" maxlength="30">
          <label class="muted" style="font-size:14px">Players (max)<select id="room-max">${[2, 3, 4, 5].map((n) => `<option ${n === 5 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <button id="create">Create room</button>
          <div style="display:flex;gap:6px"><input id="join-code" placeholder="Room code" maxlength="4" style="text-transform:uppercase"><button id="join" class="ghost">Join</button></div>
        </div>
        <div class="panel"><h2>Conductors</h2><div class="leader" id="leaderboard">${lb}</div></div>
      </div></div>`;
    bindTopbar();
    $('#hero-rules').onclick = showRules;
    $('#create').onclick = async () => {
      try { const r = await api('/api/rooms', { name: $('#room-name').value, maxPlayers: $('#room-max').value }); if (r.room) S.rooms[r.code] = r.room; setRoom(r.code); }
      catch (e) { toast(e.message, true); }
    };
    $('#join').onclick = () => joinRoom($('#join-code').value.trim().toUpperCase());
    $$('#rooms [data-join]').forEach((b) => (b.onclick = () => joinRoom(b.dataset.join)));
    $$('#rooms [data-open]').forEach((b) => (b.onclick = () => setRoom(b.dataset.open)));
    loadLeaderboard();
  }
  let lbTimer = 0;
  async function loadLeaderboard() {
    if (Date.now() - lbTimer < 3000 && $('#leaderboard').innerHTML) return;
    lbTimer = Date.now();
    try {
      const { users } = await api('/api/leaderboard');
      const el = $('#leaderboard'); if (!el) return;
      el.innerHTML = users.map((u) => `<div><span class="online-dot ${S.online.includes(u.id) ? 'on' : ''}"></span><span class="avatar" style="width:28px;height:28px;font-size:16px">${u.avatar}</span><b style="flex:1">${esc(u.name)}</b><span class="muted" style="font-size:13px">${u.wins} 🏆 · ${u.games} played</span></div>`).join('');
    } catch {}
  }
  function heroArt() {
    return `<rect width="260" height="140" rx="16" fill="#7cc4d8"/><path d="M10 20 C 80 5 180 15 250 20 L 250 125 C 170 135 80 120 10 128Z" fill="#e9dfbf" stroke="#9c8a55"/>
      <g stroke="#1d3557" stroke-width="2.5"><line x1="40" y1="40" x2="120" y2="70"/><line x1="120" y1="70" x2="210" y2="45"/><line x1="120" y1="70" x2="170" y2="110"/></g>
      ${[[40, 40], [120, 70], [210, 45], [170, 110]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" fill="#fff" stroke="#1d3557" stroke-width="3"/>`).join('')}
      <g transform="translate(60 47) rotate(20)"><rect width="18" height="9" rx="2" fill="#ff4f9a" stroke="#fff"/><rect x="21" width="18" height="9" rx="2" fill="#ff4f9a" stroke="#fff"/></g>
      <path d="${A.starPath(210, 45, 11, 5, 5)}" fill="#f1c453" stroke="#1d3557" stroke-width="2"/>`;
  }
  function roomsHTML() {
    if (!S.lobby.length) return `<div class="muted">No rooms yet — create one and invite your friends!</div>`;
    return S.lobby.map((r) => {
      const mine = r.members.some((m) => m.id === S.user.id);
      const full = r.members.length >= r.maxPlayers;
      return `<div class="room"><div class="info"><b>${esc(r.name)}</b> <span class="badge ${r.status}">${r.status === 'waiting' ? 'waiting' : r.status === 'playing' ? 'in progress' : 'finished'}</span>
        <span class="muted" style="font-size:13px"> · ${r.code} · ${r.members.length}/${r.maxPlayers}</span>
        <div class="members">${r.members.map((m) => `<span class="avatar" title="${esc(m.name)}">${m.avatar}</span>`).join('')}</div></div>
        ${mine ? `<button data-open="${r.code}">Open</button>` : r.status === 'waiting' && !full ? `<button data-join="${r.code}">Join</button>` : ''}</div>`;
    }).join('');
  }
  async function joinRoom(code) {
    if (!/^[A-Z]{4}$/.test(code)) return toast('Room codes are 4 letters.', true);
    try { const r = await api(`/api/rooms/${code}/join`, {}); if (r.room) S.rooms[code] = r.room; setRoom(code); } catch (e) { toast(e.message, true); }
  }

  function renderWaiting(room) {
    S.screen = 'waiting';
    const isHost = room.host === S.user.id;
    const link = `${location.origin}/?room=${room.code}`;
    const seats = Array.from({ length: room.maxPlayers }, (_, i) => {
      const m = room.members[i];
      return m ? `<div class="seat filled"><div><div class="avatar">${m.avatar}</div><b>${esc(m.name)}</b>${m.id === room.host ? '<div class="muted" style="font-size:12px">host</div>' : ''}</div></div>`
        : `<div class="seat muted">waiting…</div>`;
    }).join('');
    const chatVal = $('#chat-input') ? $('#chat-input').value : '';
    $('#app').innerHTML = `${topbar()}<div class="waiting">
      <div class="panel" style="grid-column:1/-1"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <div><h2>${esc(room.name)}</h2><div class="muted">Share this code or link with friends</div></div><div class="code">${room.code}</div></div>
        <div style="display:flex;gap:6px;margin-top:8px"><input value="${esc(link)}" readonly id="invite"><button class="ghost small" id="copy">Copy</button></div>
        <div class="seats" style="grid-template-columns:repeat(${room.maxPlayers},1fr)">${seats}</div>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button class="ghost" id="leave">Leave</button>
          ${isHost ? `<button id="start" ${room.members.length < 2 ? 'disabled' : ''}>Start game (${room.members.length} players)</button>` : '<span class="muted" style="align-self:center">Waiting for the host to start…</span>'}
        </div></div>
      <div class="panel" style="grid-column:1/-1">${chatHTML(room)}</div></div>`;
    bindTopbar(); bindChat(chatVal);
    $('#copy').onclick = () => { $('#invite').select(); navigator.clipboard?.writeText(link); toast('Invite link copied!'); };
    $('#leave').onclick = async () => { try { await api(`/api/rooms/${room.code}/leave`, {}); delete S.rooms[room.code]; setRoom(null); } catch (e) { toast(e.message, true); } };
    if ($('#start')) $('#start').onclick = async () => { try { const r = await api(`/api/rooms/${room.code}/start`, {}); if (r.room) applyRoomUpdate(r.room); } catch (e) { toast(e.message, true); } };
  }

  function chatHTML(room) {
    return `<div class="chat"><h3>Chat</h3><div class="msgs" id="msgs">${room.chat.map((c) => `<div class="msg">${c.avatar} <b>${esc(c.from)}:</b> ${esc(c.text)}</div>`).join('') || '<div class="muted">Say hello 👋</div>'}</div>
      <form id="chat-form"><input id="chat-input" placeholder="Message…" maxlength="200" autocomplete="off"><button>Send</button></form></div>`;
  }
  function bindChat(val) {
    const f = $('#chat-form'); if (!f) return;
    const inp = $('#chat-input'); if (val) inp.value = val;
    const msgs = $('#msgs'); msgs.scrollTop = msgs.scrollHeight;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const text = inp.value.trim(); if (!text) return;
      inp.value = '';
      try { const r = await api(`/api/rooms/${S.current}/chat`, { text }); if (r.room) applyRoomUpdate(r.room); } catch (er) { toast(er.message, true); }
    };
  }

  // ---------- game screen ----------
  let svg = null;
  function renderGame(room) {
    const g = room.game;
    const me = g.players.find((p) => p.id === S.user.id);
    const myTurn = g.phase === 'play' && g.players[g.turn].id === S.user.id;
    const prev = S.prev;

    if (S.screen !== 'game' || !$('.board')) {
      S.screen = 'game';
      $('#app').innerHTML = `${topbar()}<div class="game">
        <div class="board" id="board"><div id="map-host" style="width:100%;height:100%"></div>
          <div class="status-bar" id="status"></div>
          <div class="board-tools"><button class="small" id="zoom-in" title="Zoom in">＋</button><button class="small" id="zoom-out" title="Zoom out">－</button><button class="small" id="zoom-reset" title="Show whole map">⤢</button><button class="small" id="btn-lobby">⟵ Lobby</button></div>
          <div class="route-tip" id="route-tip"></div></div>
        <div class="side"><div class="players" id="players"></div><div class="market-panel" id="market"></div>
          <div class="log-panel"><div class="log-tabs"><button data-t="log">Journal</button><button data-t="chat">Chat</button></div><div id="log-body" style="flex:1;display:flex;flex-direction:column;min-height:0"></div></div></div>
        <div class="track-wrap" id="track"></div>
        <div class="bottom"><div class="hand-panel" id="hand"></div><div class="contracts-panel" id="contracts"></div></div></div>`;
      bindTopbar();
      svg = A.buildMap($('#map-host'));
      $('#btn-lobby').onclick = () => setRoom(null);
      $$('.log-tabs button').forEach((b) => (b.onclick = () => { S.logTab = b.dataset.t; renderLog(room); }));
      svg.addEventListener('click', (e) => {
        if (S.dragged) return;
        const rEl = e.target.closest('.route'); if (rEl) onRouteClick(rEl.dataset.id);
      });
      setupZoom(svg);
      setupRouteTips(svg);
    }

    // --- map: claims ---
    const playerById = {}; g.players.forEach((p) => (playerById[p.id] = p));
    const newClaims = Object.keys(g.claims).filter((rid) => !prev || !prev.claims[rid]);
    newClaims.forEach((rid) => {
      const p = playerById[g.claims[rid]];
      const animate = !!prev;
      A.placeCars(svg, rid, p.color, p.name[0].toUpperCase(), animate);
      if (animate) {
        const pts = g.lastEvent && g.lastEvent.route === rid ? g.lastEvent.points : ROUTE_POINTS[routeById[rid].length];
        setTimeout(() => A.floatText(svg, rid, '+' + pts, p.color), routeById[rid].length * 110);
        sound('chuff');
      }
    });
    Object.keys(g.boomClaimed).forEach((cid) => $(`.city[data-id="${cid}"]`, svg)?.classList.add('boom-taken'));
    // blocked double routes & affordable routes
    $$('.route', svg).forEach((el) => {
      const r = routeById[el.dataset.id];
      const blocked = !g.claims[r.id] && r.twin && g.claims[r.twin] && (g.players.length < 4 || g.claims[r.twin] === S.user.id);
      el.classList.toggle('blocked', !!blocked);
      el.classList.toggle('affordable', !!(myTurn && !g.pending && !g.claims[r.id] && !blocked && payOptions(me, r).length));
    });
    svg.classList.toggle('can-claim', myTurn && !g.pending);
    $$('.route.recent', svg).forEach((el) => el.classList.remove('recent'));
    if (g.lastEvent && g.lastEvent.type === 'claim') $(`.route[data-id="${g.lastEvent.route}"]`, svg)?.classList.add('recent');
    renderTrack(g);

    // --- status bar ---
    const cur = g.players[g.turn];
    let status = '';
    if (g.phase === 'setup') status = me.ready ? 'Waiting for the others to choose contracts…' : 'Choose your starting contracts';
    else if (g.phase === 'ended') status = '🏁 Game over';
    else if (myTurn) status = g.pending === 'drew1' ? 'Draw one more card (not a face-up Comet)' : g.pending === 'contracts' ? 'Choose contracts to keep' : '⭐ Your turn — draw cards, claim a route, or take contracts';
    else status = `${esc(cur.name)} is playing…`;
    $('#status').innerHTML = `<span class="status-pill ${myTurn || (g.phase === 'setup' && !me.ready) ? 'mine' : ''}">${status}</span>${g.finalTurns !== null && g.phase === 'play' ? `<span class="status-pill alert">Final round · ${g.finalTurns} turn${g.finalTurns === 1 ? '' : 's'} left</span>` : ''}`;

    // --- players ---
    const memberById = {}; room.members.forEach((m) => (memberById[m.id] = m));
    $('#players').innerHTML = g.players.map((p, i) => `<div class="pl ${g.phase === 'play' && i === g.turn ? 'turn' : ''}" data-pid="${p.id}" style="--pc:${p.color}">
      <span class="avatar">${memberById[p.id]?.avatar || '🚂'}</span>
      <div><div class="name"><span class="chip"></span>${esc(p.name)}${p.id === S.user.id ? ' <span class="muted" style="font-weight:400">(you)</span>' : ''}${g.phase === 'setup' ? (p.ready ? ' ✅' : ' ⏳') : ''}</div>
      <div class="stats"><span title="Trains left">🚃 ${p.trains}</span><span title="Cards in hand">🃏 ${p.handCount}</span><span title="Contracts">📜 ${p.contractCount}</span></div></div>
      <div class="score">${p.score}</div></div>`).join('');

    // --- market ---
    const canDraw = myTurn && (!g.pending || g.pending === 'drew1');
    $('#market').innerHTML = `<h3>Freight yard <span class="muted" style="text-transform:none;letter-spacing:0">discard ${g.discardCount}</span></h3>
      <div class="market">${g.market.map((c, i) => {
        const ok = canDraw && !(c === 'wild' && g.pending === 'drew1');
        return `<div class="${ok ? 'clickable' : canDraw ? 'disabled' : ''}" data-mi="${i}">${A.cardHTML(c)}</div>`;
      }).join('')}</div>
      <div class="piles"><div class="pile ${canDraw && g.deckCount + g.discardCount ? 'clickable' : ''}" id="deck"><span class="count">${g.deckCount}</span>${A.cardBackHTML('draw')}</div>
      <div class="pile ${myTurn && !g.pending && g.contractDeckCount ? 'clickable' : ''}" id="cdeck"><span class="count">${g.contractDeckCount}</span><div class="card card-back contract-back"><div class="card-inner"><div class="back-emblem">📜</div><div class="card-foot">contracts</div></div></div></div></div>`;
    $$('#market [data-mi].clickable').forEach((el) => (el.onclick = () => drawMarket(+el.dataset.mi, el)));
    if (canDraw) $('#deck').onclick = () => drawDeck($('#deck'));
    if (myTurn && !g.pending) $('#cdeck').onclick = () => act({ type: 'drawContracts' }).catch(() => {});

    // --- hand ---
    const hand = me.hand || {};
    const order = [...CARD_COLORS, 'wild'].filter((c) => hand[c] > 0);
    $('#hand').innerHTML = `<h3>Your freight cards <span class="muted" style="text-transform:none;letter-spacing:0">· ${me.trains} trains left</span></h3>
      <div class="hand">${order.map((c) => `<div class="stack ${prev && prevHand(prev)[c] !== hand[c] ? 'bump' : ''}" data-c="${c}"><span class="n">${hand[c]}</span>${A.cardHTML(c)}</div>`).join('') || '<span class="muted">No cards yet — draw from the freight yard.</span>'}</div>`;

    // --- contracts ---
    const cs = me.contracts || [];
    const done = cs.filter((c) => c.done).length;
    $('#contracts').innerHTML = `<h3>Your contracts <span class="muted" style="text-transform:none;letter-spacing:0">· ${done}/${cs.length} delivered</span></h3>
      <div class="contract-list">${cs.map((c) => A.contractHTML(c)).join('') || '<span class="muted">None yet.</span>'}</div>`;
    $$('#contracts .contract').forEach(hoverCities);

    renderLog(room);
    animateEvents(g, prev, me, myTurn);

    // --- modals driven by state ---
    if (me.offered && me.offered.length) {
      if (modalKind() !== 'contracts') showContractChoice(g, me);
    } else if (modalKind() === 'contracts') closeModal();
    if (g.phase === 'ended' && !S.endShown) { S.endShown = true; setTimeout(() => showResults(g, room), prev ? 1200 : 0); }

    $$('#hand .stack').forEach((el) => {
      el.onmouseenter = () => highlightColor(el.dataset.c, g);
      el.onmouseleave = () => highlightColor(null, g);
    });
    S.prev = JSON.parse(JSON.stringify({ claims: g.claims, hand, turn: g.turn, phase: g.phase, finalTurns: g.finalTurns, logLen: g.log.length, seq: g.lastEvent?.seq || 0 }));
  }
  function prevHand(prev) { return prev.hand || {}; }

  // ---------- score track (like the ring around a physical board) ----------
  function renderTrack(g) {
    const el = $('#track'); if (!el) return;
    const scores = g.players.map((p) => p.score);
    const max = Math.max(50, Math.ceil((Math.max(...scores) + 10) / 25) * 25);
    let ticks = '';
    for (let v = 0; v <= max; v += 5) ticks += `<span class="tick ${v % 25 === 0 ? 'major' : ''}" style="left:${(v / max) * 100}%">${v % 25 === 0 ? v : ''}</span>`;
    const seen = {};
    const markers = g.players.map((p) => {
      const stack = (seen[p.score] = (seen[p.score] || 0) + 1) - 1;
      return `<div class="marker" title="${esc(p.name)}: ${p.score}" style="left:${(Math.max(0, p.score) / max) * 100}%;--pc:${p.color};--stack:${stack}">${esc(p.name[0])}</div>`;
    }).join('');
    el.innerHTML = `<div class="track-label">Score</div><div class="track">${ticks}${markers}</div>`;
  }

  // ---------- legal-move hints ----------
  function highlightColor(color, g) {
    if (!svg) return;
    svg.classList.toggle('dim-others', !!color);
    $$('.route', svg).forEach((el) => {
      const r = routeById[el.dataset.id];
      const ok = color && !g.claims[r.id] && !el.classList.contains('blocked') && (color === 'wild' || r.color === color || r.color === 'gray');
      el.classList.toggle('hl', !!ok);
    });
  }
  function setupRouteTips(svgEl) {
    const tip = $('#route-tip');
    svgEl.addEventListener('mousemove', (e) => {
      const rEl = e.target.closest('.route');
      if (!rEl || S.panning) { tip.style.display = 'none'; return; }
      const r = routeById[rEl.dataset.id]; const room = S.rooms[S.current]; const g = room && room.game;
      const owner = g && g.claims[r.id] && g.players.find((p) => p.id === g.claims[r.id]);
      const box = $('#board').getBoundingClientRect();
      tip.innerHTML = `<b>${esc(cityById[r.a].name)} – ${esc(cityById[r.b].name)}</b><br>${r.length} × ${r.color === 'gray' ? 'any one colour' : COLOR_NAMES[r.color]} · ${ROUTE_POINTS[r.length]} pts${r.twin ? ' · double track' : ''}${r.sea ? ' · sea lane' : ''}${owner ? `<br>Owned by <span style="color:${owner.color}">●</span> ${esc(owner.name)}` : rEl.classList.contains('blocked') ? '<br>Closed (double track rule)' : ''}`;
      tip.style.display = 'block';
      tip.style.left = Math.min(e.clientX - box.left + 14, box.width - 230) + 'px';
      tip.style.top = (e.clientY - box.top + 14) + 'px';
    });
    svgEl.addEventListener('mouseleave', () => (tip.style.display = 'none'));
  }

  // ---------- zoom & pan ----------
  function setupZoom(svgEl) {
    const W = 1200, H = 780;
    let vb = { x: 0, y: 0, w: W, h: H };
    const apply = () => {
      vb.w = Math.max(300, Math.min(W, vb.w)); vb.h = vb.w * H / W;
      vb.x = Math.max(0, Math.min(W - vb.w, vb.x)); vb.y = Math.max(0, Math.min(H - vb.h, vb.y));
      svgEl.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    };
    const toSvg = (cx, cy) => { const r = svgEl.getBoundingClientRect(); const s = Math.max(vb.w / r.width, vb.h / r.height);
      return { x: vb.x + (cx - r.left - (r.width - vb.w / s) / 2) * s, y: vb.y + (cy - r.top - (r.height - vb.h / s) / 2) * s }; };
    const zoom = (f, cx, cy) => {
      const r = svgEl.getBoundingClientRect();
      const p = cx === undefined ? { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 } : toSvg(cx, cy);
      const nw = Math.max(300, Math.min(W, vb.w * f)); const k = nw / vb.w;
      vb.x = p.x - (p.x - vb.x) * k; vb.y = p.y - (p.y - vb.y) * k; vb.w = nw; apply();
    };
    svgEl.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); }, { passive: false });
    let start = null;
    svgEl.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY, vx: vb.x, vy: vb.y }; S.dragged = false; S.panning = false; });
    window.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!S.panning && Math.hypot(dx, dy) > 5 && vb.w < W) { S.panning = true; svgEl.classList.add('panning'); }
      if (S.panning) { const r = svgEl.getBoundingClientRect(); const s = Math.max(vb.w / r.width, vb.h / r.height); vb.x = start.vx - dx * s; vb.y = start.vy - dy * s; apply(); }
    });
    window.addEventListener('pointerup', () => { if (S.panning) { S.dragged = true; setTimeout(() => (S.dragged = false), 50); } start = null; S.panning = false; svgEl.classList.remove('panning'); });
    svgEl.addEventListener('dblclick', (e) => { e.preventDefault(); zoom(vb.w < W ? 99 : 0.5, e.clientX, e.clientY); });
    $('#zoom-in').onclick = () => zoom(1 / 1.3);
    $('#zoom-out').onclick = () => zoom(1.3);
    $('#zoom-reset').onclick = () => { vb = { x: 0, y: 0, w: W, h: H }; apply(); };
  }

  function renderLog(room) {
    const g = room.game;
    $$('.log-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === S.logTab));
    const body = $('#log-body');
    if (S.logTab === 'log') {
      body.innerHTML = `<div class="log" id="log">${g.log.map((l) => `<div>${esc(l.text)}</div>`).join('')}</div>`;
      const el = $('#log'); el.scrollTop = el.scrollHeight;
    } else {
      const val = $('#chat-input') ? $('#chat-input').value : '';
      body.innerHTML = chatHTML(room); bindChat(val);
    }
  }

  function hoverCities(el) {
    el.onmouseenter = () => { [el.dataset.a, el.dataset.b].forEach((c) => $(`.city[data-id="${c}"]`, svg)?.classList.add('highlight')); };
    el.onmouseleave = () => $$('.city.highlight', svg).forEach((c) => c.classList.remove('highlight'));
  }

  function animateEvents(g, prev, me, myTurn) {
    if (!prev) return;
    if (g.phase === 'play' && (prev.phase !== 'play' || prev.turn !== g.turn) && myTurn) { banner('Your turn!'); sound('turn'); }
    if (g.finalTurns !== null && prev.finalTurns === null) banner('Final round!');
    const ev = g.lastEvent;
    if (ev && ev.seq !== prev.seq && ev.type === 'draw' && ev.player !== S.user.id) {
      const target = $(`.pl[data-pid="${ev.player}"]`);
      const src = ev.from === 'market' ? $(`#market [data-mi="${ev.index}"]`) : $('#deck');
      if (src && target) flyCard(src.getBoundingClientRect(), target.getBoundingClientRect(), ev.card ? A.cardHTML(ev.card) : A.cardBackHTML(), 0.5);
    }
    g.log.slice(prev.logLen).forEach((l) => { if (/boomtown|swept|final turn/i.test(l.text)) toast(l.text); });
  }

  function banner(text) {
    const b = document.createElement('div');
    b.className = 'turn-banner'; b.textContent = text;
    $('#board').appendChild(b); setTimeout(() => b.remove(), 2100);
  }

  function flyCard(fromRect, toRect, html, endScale = 1) {
    const d = document.createElement('div');
    d.className = 'flying'; d.innerHTML = html;
    d.style.left = fromRect.left + 'px'; d.style.top = fromRect.top + 'px'; d.style.width = fromRect.width + 'px';
    document.body.appendChild(d);
    const dx = toRect.left + toRect.width / 2 - (fromRect.left + fromRect.width / 2);
    const dy = toRect.top + toRect.height / 2 - (fromRect.top + fromRect.height / 2);
    const anim = d.animate([
      { transform: 'translate(0,0) rotate(0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 60}px) rotate(180deg) scale(1.15)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) rotate(360deg) scale(${endScale})`, opacity: 0.2 },
    ], { duration: 700, easing: 'ease-in-out' });
    anim.onfinish = () => d.remove();
  }

  async function drawMarket(i, el) {
    const rect = el.getBoundingClientRect();
    try {
      const r = await act({ type: 'drawMarket', index: i });
      sound('draw');
      const target = $(`.stack[data-c="${r.card}"]`) || $('#hand');
      flyCard(rect, target.getBoundingClientRect(), A.cardHTML(r.card), 0.9);
    } catch {}
  }
  async function drawDeck(el) {
    const rect = el.getBoundingClientRect();
    try {
      const r = await act({ type: 'drawDeck' });
      sound('draw');
      const target = $(`.stack[data-c="${r.card}"]`) || $('#hand');
      flyCard(rect, target.getBoundingClientRect(), A.cardHTML(r.card), 0.9);
      toast(`You drew a ${COLOR_NAMES[r.card]} card.`);
    } catch {}
  }

  // ---------- claiming ----------
  function payOptions(me, r) {
    const hand = (me && me.hand) || {};
    const wild = hand.wild || 0;
    const opts = [];
    const colors = r.color === 'gray' ? CARD_COLORS : [r.color];
    colors.forEach((c) => {
      const have = hand[c] || 0;
      if (have > 0 && have + wild >= r.length) {
        const use = Math.min(have, r.length);
        opts.push({ color: c, colorCards: use, wilds: r.length - use });
      }
    });
    if (wild >= r.length) opts.push({ color: 'wild', colorCards: 0, wilds: r.length });
    return opts;
  }

  function onRouteClick(rid) {
    const room = S.rooms[S.current]; const g = room.game;
    const me = g.players.find((p) => p.id === S.user.id);
    const r = routeById[rid];
    const title = `${cityById[r.a].name} – ${cityById[r.b].name}`;
    if (g.claims[rid]) return toast(`${title} already belongs to ${g.players.find((p) => p.id === g.claims[rid]).name}.`);
    if (g.phase !== 'play' || g.players[g.turn].id !== S.user.id) return toast(`${title}: ${r.length} × ${COLOR_NAMES[r.color]} · worth ${ROUTE_POINTS[r.length]} pts`);
    if (g.pending) return toast('Finish your current action first.', true);
    if (me.trains < r.length) return toast('You do not have enough trains left.', true);
    const opts = payOptions(me, r);
    const head = `<h2>Claim ${esc(title)}</h2><p class="muted">${r.length} segment${r.length > 1 ? 's' : ''} · ${r.color === 'gray' ? 'any single colour' : COLOR_NAMES[r.color]} · worth <b>${ROUTE_POINTS[r.length]} points</b>${[r.a, r.b].some((c) => cityById[c].boom && !g.boomClaimed[c]) ? ` · ⭐ first into a boomtown: +${RULES.boomTownBonus}` : ''}</p>`;
    if (!opts.length) {
      modal(`${head}<p>You don't have the right cards yet. You need <b>${r.length}</b> ${r.color === 'gray' ? 'cards of one colour' : COLOR_NAMES[r.color] + ' cards'} (Comets can stand in for any colour).</p><div class="actions"><button onclick="document.getElementById('modal-root').innerHTML=''">OK</button></div>`);
      return;
    }
    const o = modal(`${head}<p>Choose how to pay:</p><div class="row">${opts.map((op, i) => `<div class="pay-option" data-i="${i}">
        ${Array.from({ length: op.colorCards }, () => A.cardHTML(op.color)).join('')}${Array.from({ length: op.wilds }, () => A.cardHTML('wild')).join('')}</div>`).join('')}</div>
      <div class="actions"><button class="ghost" id="cancel">Cancel</button></div>`);
    $('#cancel', o).onclick = closeModal;
    $$('.pay-option', o).forEach((el) => (el.onclick = async () => {
      closeModal();
      try { await act({ type: 'claim', routeId: rid, color: opts[+el.dataset.i].color }); } catch {}
    }));
  }

  // ---------- contracts ----------
  function showContractChoice(g, me) {
    const min = g.phase === 'setup' ? RULES.contractsKeepStart : RULES.contractsKeep;
    const sel = new Set(me.offered.map((c) => c.id)); // all selected by default
    const o = modal(`<h2>${g.phase === 'setup' ? 'Your starting contracts' : 'New contracts'}</h2>
      <p class="muted">Keep at least <b>${min}</b>. Completed contracts add their points at the end — unfinished ones are <b>subtracted</b>. Hover a ticket to see it on the map.</p>
      <div class="row">${me.offered.map((c) => A.contractHTML(c, { selectable: true })).join('')}</div>
      <div class="actions"><span class="muted" id="sel-count" style="align-self:center"></span><button id="keep">Keep selected</button></div>`, { kind: 'contracts', dismiss: false });
    const update = () => {
      $$('.contract', o).forEach((el) => el.classList.toggle('selected', sel.has(el.dataset.id)));
      $('#sel-count', o).textContent = `${sel.size} selected`;
      $('#keep', o).disabled = sel.size < Math.min(min, me.offered.length);
    };
    $$('.contract', o).forEach((el) => {
      hoverCities(el);
      el.onclick = () => { sel.has(el.dataset.id) ? sel.delete(el.dataset.id) : sel.add(el.dataset.id); update(); };
    });
    $('#keep', o).onclick = async () => {
      try { await act({ type: 'keepContracts', keep: [...sel] }); closeModal(); $$('.city.highlight', svg).forEach((c) => c.classList.remove('highlight')); } catch {}
    };
    update();
  }

  // ---------- end of game ----------
  function showResults(g, room) {
    const res = g.results; const win = res[0];
    const iWon = win.id === S.user.id;
    sound('win'); confetti();
    const o = modal(`<div class="results"><div class="trophy">🏆</div>
      <h2 style="text-align:center">${esc(win.name)} wins with ${win.total} points!</h2>
      <p class="muted" style="text-align:center">${iWon ? 'Congratulations, rail baron!' : 'Well played, conductor.'}</p>
      <table><tr><th>Player</th><th>Routes</th><th>Boomtowns</th><th>Contracts</th><th>Longest line</th><th>Total</th></tr>
      ${res.map((r, i) => `<tr class="${i === 0 ? 'winner' : ''}"><td><span class="chip" style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${r.color}"></span> ${esc(r.name)}</td>
        <td>${r.routePts}</td><td>+${r.boom}</td><td><span style="color:var(--green)">+${r.plus}</span> / <span style="color:var(--red)">−${r.minus}</span> (${r.contractsDone}/${r.contractsTotal})</td>
        <td>${r.longestLen}${r.longest ? ` <b>+${r.longest}</b>` : ''}</td><td><b>${r.total}</b></td></tr>`).join('')}</table>
      <div class="actions"><button class="ghost" id="see-map">See the map</button><button id="to-lobby">Back to lobby</button></div></div>`);
    $('#see-map', o).onclick = closeModal;
    $('#to-lobby', o).onclick = () => setRoom(null);
  }
  function confetti() {
    const colors = ['#ff4f9a', '#14b8a6', '#f1c453', '#4f46e5', '#84cc16', '#d62839'];
    for (let i = 0; i < 120; i++) {
      const c = document.createElement('div');
      c.className = 'confetti';
      c.style.left = Math.random() * 100 + 'vw';
      c.style.background = colors[i % colors.length];
      c.style.animationDuration = 2.5 + Math.random() * 2.5 + 's';
      c.style.animationDelay = Math.random() * 0.8 + 's';
      document.body.appendChild(c);
      setTimeout(() => c.remove(), 6000);
    }
  }

  // ---------- rules ----------
  function showRules() {
    const pts = Object.entries(ROUTE_POINTS).map(([l, p]) => `<td>${p}</td>`).join('');
    const o = modal(`<div class="rules"><h2>How to play Iron Meridian</h2>
      <p>You are a rail baron building a railway network across <b>Europe</b>. Lay track between cities, fulfil your secret contracts and finish with the most points. 2–5 players.</p>
      <h3>Setup</h3><ul>
        <li>Each conductor gets <b>${RULES.trainsPerPlayer} trains</b> in their own colour and <b>${RULES.startingCards} freight cards</b>.</li>
        <li>Each conductor is offered <b>${RULES.contractsOfferedStart} contracts</b> and must keep at least <b>${RULES.contractsKeepStart}</b>. Contracts are secret.</li>
        <li><b>${RULES.marketSize} freight cards</b> lie face up in the freight yard.</li>
        <li>The deck has ${RULES.cardsPerColor} cards in each of 8 colours (Ruby, Amber, Saffron, Jade, Cobalt, Violet, Onyx, Pearl) plus <b>${RULES.wildCards} rainbow Comets</b> that count as any colour.</li></ul>
      <h3>On your turn, do exactly one of these</h3><ol>
        <li><b>Draw freight cards.</b> Take 2 cards, each either from the face-up yard or the top of the deck. Taking a <i>face-up</i> Comet as your first card ends your turn, and you may never take a face-up Comet as your second card. Comets drawn blind from the deck are fine.</li>
        <li><b>Claim a route.</b> Pay cards equal to the route's length in the route's colour (grey routes: any one colour). Comets can fill in. Place your trains and score immediately.</li>
        <li><b>Take contracts.</b> Look at ${RULES.contractsOffered} new contracts and keep at least ${RULES.contractsKeep}. The rest go to the bottom of the pile.</li></ol>
      <h3>Route points</h3><table><tr><th>Length</th>${Object.keys(ROUTE_POINTS).map((l) => `<td>${l}</td>`).join('')}</tr><tr><th>Points</th>${pts}</tr></table>
      <h3>Special rules</h3><ul>
        <li><b>Double tracks:</b> some cities are joined by two parallel tracks. One conductor can never own both. With 2–3 players, once one track is claimed the other is closed.</li>
        <li><b>Boomtowns ⭐:</b> ${M.CITIES.filter((c) => c.boom).length} cities (${M.CITIES.filter((c) => c.boom).map((c) => c.name).join(', ')}) are boomtowns. The first conductor to lay a route into each one earns <b>+${RULES.boomTownBonus}</b> immediately.</li>
        <li><b>Comet sweep:</b> if ${RULES.marketSweepComets} or more Comets ever lie face up, the whole yard is discarded and redealt.</li>
        <li><b>Sea lanes:</b> routes drawn over water with a white wake are ordinary grey routes that cross the sea.</li>
        <li>When the deck runs out, the discard pile is shuffled into a new deck.</li></ul>
      <h3>End of the game</h3><ul>
        <li>When any conductor ends a turn with <b>${RULES.endTrigger} or fewer trains</b>, the final round begins: every conductor, including that one, gets one last turn.</li>
        <li>Each contract whose two cities are connected by your own continuous track adds its value; each unfinished contract <b>subtracts</b> its value.</li>
        <li>The conductor(s) with the <b>longest continuous line</b> (no track used twice) earn <b>+${RULES.longestLineBonus}</b>.</li>
        <li>Highest score wins. Ties go to the conductor with more delivered contracts.</li></ul>
      <div class="actions"><button id="close-rules">Got it</button></div></div>`);
    $('#close-rules', o).onclick = closeModal;
  }

  // ---------- boot ----------
  async function boot() {
    if (S.token) {
      try { const r = await api('/api/me'); S.user = r.user; if (r.realtime) S.realtime = r.realtime; connect(); afterLogin(); return; }
      catch { S.token = null; store.set('im_token', null); }
    }
    render();
  }
  boot();
})();
