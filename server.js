// Iron Meridian — web server (supports both local Node.js and Vercel Serverless + Redis).
// Run locally:  node server.js      then open http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const game = require('./game.js');
const { RULES, ROUTES: R0, CONTRACTS: C0 } = require('./shared/map.js');

const PORT = Number(process.env.PORT) || 3000;
const IS_VERCEL = !!process.env.VERCEL;
const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const HAS_REDIS = !!(REDIS_URL && REDIS_TOKEN);
const AUTH_SECRET = process.env.AUTH_SECRET || 'dev-local-iron-meridian-secret';

const DATA = IS_VERCEL ? path.join('/tmp', 'iron-meridian-data') : path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA, 'users.json');
const ROOMS_FILE = path.join(DATA, 'rooms.json');
if (!HAS_REDIS && !fs.existsSync(DATA)) fs.mkdirSync(DATA, { recursive: true });

// ---------- Redis REST helper (Upstash / Vercel KV, zero dependencies) ----------
async function redis(...args) {
  const res = await fetch(REDIS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`Redis error ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data.result;
}

// ---------- accounts & auth ----------
function hash(password, salt = crypto.randomBytes(16).toString('hex')) {
  return salt + ':' + crypto.scryptSync(password, salt, 32).toString('hex');
}
function checkPassword(password, stored) {
  const [salt, h] = stored.split(':');
  const test = crypto.scryptSync(password, salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(test, 'hex'));
}

function signToken(uid) {
  const payload = Buffer.from(JSON.stringify({ uid, exp: Date.now() + 7 * 24 * 3600e3 })).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.exp > Date.now() ? data.uid : null;
  } catch {
    return null;
  }
}

const DEMO_USERS = [
  { username: 'aisha', name: 'Aisha', avatar: '🦊' },
  { username: 'ben', name: 'Ben', avatar: '🐻' },
  { username: 'carlos', name: 'Carlos', avatar: '🦉' },
  { username: 'diya', name: 'Diya', avatar: '🐢' },
  { username: 'erik', name: 'Erik', avatar: '🐺' },
];
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'rail1234';

function seedDemoUsers(users) {
  let seeded = false;
  DEMO_USERS.forEach((u) => {
    if (!users[u.username]) {
      users[u.username] = { id: crypto.randomUUID(), username: u.username, name: u.name, avatar: u.avatar, pass: hash(DEMO_PASSWORD), wins: 0, games: 0 };
      seeded = true;
    }
  });
  return seeded;
}

let usersCache = null;
async function loadUsers() {
  if (HAS_REDIS) {
    const raw = await redis('GET', 'im:users');
    const users = raw ? JSON.parse(raw) : {};
    if (seedDemoUsers(users)) await saveUsers(users);
    return users;
  }
  if (!usersCache) {
    usersCache = fs.existsSync(USERS_FILE) ? JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')) : {};
    if (seedDemoUsers(usersCache)) await saveUsers(usersCache);
  }
  return usersCache;
}
async function saveUsers(users) {
  if (HAS_REDIS) {
    await redis('SET', 'im:users', JSON.stringify(users));
  } else {
    usersCache = users;
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
  }
}

const userById = (users, id) => Object.values(users).find((u) => u.id === id);
const publicUser = (u) => ({ id: u.id, username: u.username, name: u.name, avatar: u.avatar, wins: u.wins, games: u.games });

// ---------- rooms ----------
const rIds = new Set(R0.map((r) => r.id));
const cIds = new Set(C0.map((c) => c.id));
function cleanRooms(rooms) {
  Object.keys(rooms).forEach((k) => {
    const g = rooms[k].game;
    if (g && (Object.keys(g.claims || {}).some((id) => !rIds.has(id)) || g.contractDeck.some((id) => !cIds.has(id)) || g.mapVersion !== 'europe-1')) {
      delete rooms[k];
    }
  });
  return rooms;
}

let roomsCache = null;
async function loadRooms() {
  if (HAS_REDIS) {
    const raw = await redis('GET', 'im:rooms');
    return cleanRooms(raw ? JSON.parse(raw) : {});
  }
  if (!roomsCache) {
    let r = {};
    if (fs.existsSync(ROOMS_FILE)) {
      try { r = JSON.parse(fs.readFileSync(ROOMS_FILE, 'utf8')); } catch { r = {}; }
    }
    roomsCache = cleanRooms(r);
  }
  return roomsCache;
}
async function saveRooms(rooms) {
  if (HAS_REDIS) {
    await redis('SET', 'im:rooms', JSON.stringify(rooms));
  } else {
    roomsCache = rooms;
    fs.writeFileSync(ROOMS_FILE, JSON.stringify(rooms));
  }
}

function roomCode(rooms) {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do { c = Array.from({ length: 4 }, () => L[Math.floor(Math.random() * L.length)]).join(''); } while (rooms[c]);
  return c;
}
function lobbySummary(rooms) {
  return Object.values(rooms)
    .filter((r) => r.status !== 'ended' || Date.now() - r.updated < 3600e3)
    .sort((a, b) => b.updated - a.updated)
    .map((r) => ({
      code: r.code, name: r.name, host: r.host, maxPlayers: r.maxPlayers, status: r.status,
      members: r.members.map((m) => ({ id: m.id, name: m.name, avatar: m.avatar })),
    }));
}
function roomView(r, uid) {
  return {
    code: r.code, name: r.name, host: r.host, maxPlayers: r.maxPlayers, status: r.status,
    members: r.members.map((m) => ({ id: m.id, name: m.name, avatar: m.avatar })),
    chat: r.chat.slice(-50),
    game: r.game ? game.view(r.game, uid) : null,
    updated: r.updated,
  };
}

// ---------- presence & live updates ----------
const clients = new Set(); // {res, uid} for local SSE
const localSeen = {}; // uid -> timestamp

async function touchPresence(uid) {
  if (HAS_REDIS) {
    await redis('SET', `im:seen:${uid}`, '1', 'EX', 45);
  } else {
    localSeen[uid] = Date.now();
  }
}
async function onlineIds() {
  const sseIds = [...clients].map((c) => c.uid);
  if (HAS_REDIS) {
    const keys = await redis('KEYS', 'im:seen:*');
    const redisIds = (keys || []).map((k) => k.slice('im:seen:'.length));
    return [...new Set([...sseIds, ...redisIds])];
  }
  const now = Date.now();
  const seenIds = Object.keys(localSeen).filter((id) => now - localSeen[id] < 45000);
  return [...new Set([...sseIds, ...seenIds])];
}

function send(c, data) { c.res.write(`data: ${JSON.stringify(data)}\n\n`); }
function broadcastLobby(rooms) {
  if (!clients.size) return;
  const l = lobbySummary(rooms);
  clients.forEach((c) => send(c, { type: 'lobby', rooms: l }));
}
function broadcastRoom(r) {
  if (!clients.size) return;
  clients.forEach((c) => {
    if (r.members.some((m) => m.id === c.uid)) send(c, { type: 'room', room: roomView(r, c.uid) });
  });
}
async function broadcastPresence() {
  if (!clients.size) return;
  const ids = await onlineIds();
  clients.forEach((c) => send(c, { type: 'presence', online: ids }));
}

// ---------- http helpers ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === 'object') return resolve(req.body);
    let b = '';
    req.on('data', (d) => { b += d; if (b.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch { resolve({}); } });
  });
}
function authUserId(req, url) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : url.searchParams.get('token');
  return verifyToken(token);
}
function serveStatic(res, pathname) {
  let file;
  if (pathname.startsWith('/shared/')) file = path.join(__dirname, pathname);
  else file = path.join(__dirname, 'public', pathname === '/' ? 'index.html' : pathname);
  const rootOk = file.startsWith(path.join(__dirname, 'public')) || file.startsWith(path.join(__dirname, 'shared'));
  if (!rootOk) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}

// ---------- API ----------
async function api(req, res, url) {
  const p = url.pathname;
  const body = req.method === 'POST' ? await readBody(req) : {};
  const realtimeMode = IS_VERCEL ? 'poll' : 'sse';

  if (p === '/api/health') {
    return json(res, 200, { ok: true, vercel: IS_VERCEL, redis: HAS_REDIS, realtime: realtimeMode });
  }
  if (p === '/api/demo-accounts') {
    return json(res, 200, {
      password: DEMO_PASSWORD,
      realtime: realtimeMode,
      accounts: DEMO_USERS.map((d) => ({ username: d.username, name: d.name, avatar: d.avatar })),
    });
  }

  const users = await loadUsers();

  if (p === '/api/login' && req.method === 'POST') {
    const u = users[String(body.username || '').toLowerCase().trim()];
    if (!u || !checkPassword(String(body.password || ''), u.pass)) return json(res, 401, { error: 'Wrong username or password.' });
    const token = signToken(u.id);
    return json(res, 200, { token, user: publicUser(u), realtime: realtimeMode });
  }
  if (p === '/api/register' && req.method === 'POST') {
    const username = String(body.username || '').toLowerCase().trim();
    const name = String(body.name || '').trim().slice(0, 16);
    const password = String(body.password || '');
    if (!/^[a-z0-9_]{3,16}$/.test(username)) return json(res, 400, { error: 'Username: 3–16 letters, numbers or _.' });
    if (!name) return json(res, 400, { error: 'Pick a display name.' });
    if (password.length < 6) return json(res, 400, { error: 'Password must be at least 6 characters.' });
    if (users[username]) return json(res, 400, { error: 'That username is taken.' });
    const avatars = ['🦊', '🐻', '🦉', '🐢', '🐺', '🦁', '🐸', '🐧', '🦄', '🐙'];
    users[username] = { id: crypto.randomUUID(), username, name, avatar: avatars[Math.floor(Math.random() * avatars.length)], pass: hash(password), wins: 0, games: 0 };
    await saveUsers(users);
    const token = signToken(users[username].id);
    return json(res, 200, { token, user: publicUser(users[username]), realtime: realtimeMode });
  }

  const uid = authUserId(req, url);
  const me = uid ? userById(users, uid) : null;
  if (!me) return json(res, 401, { error: 'Please log in.' });

  if (p === '/api/me') return json(res, 200, { user: publicUser(me), realtime: realtimeMode });
  if (p === '/api/leaderboard') {
    return json(res, 200, { users: Object.values(users).map(publicUser).sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name)) });
  }

  const rooms = await loadRooms();

  if (p === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    const c = { res, uid: me.id };
    clients.add(c);
    send(c, { type: 'lobby', rooms: lobbySummary(rooms) });
    Object.values(rooms).forEach((r) => { if (r.members.some((m) => m.id === me.id)) send(c, { type: 'room', room: roomView(r, me.id) }); });
    await broadcastPresence();
    req.on('close', () => { clients.delete(c); broadcastPresence(); });
    return;
  }

  if (p === '/api/sync') {
    await touchPresence(me.id);
    const code = (url.searchParams.get('room') || '').toUpperCase();
    const r = code && rooms[code] && rooms[code].members.some((m) => m.id === me.id) ? roomView(rooms[code], me.id) : null;
    return json(res, 200, { lobby: lobbySummary(rooms), online: await onlineIds(), room: r });
  }

  if (p === '/api/rooms' && req.method === 'POST') {
    const code = roomCode(rooms);
    const maxPlayers = Math.max(RULES.minPlayers, Math.min(RULES.maxPlayers, Number(body.maxPlayers) || 5));
    rooms[code] = {
      code, name: String(body.name || `${me.name}'s line`).slice(0, 30), host: me.id, maxPlayers,
      status: 'waiting', members: [{ id: me.id, name: me.name, avatar: me.avatar }], chat: [], game: null, updated: Date.now(),
    };
    await saveRooms(rooms);
    broadcastLobby(rooms);
    broadcastRoom(rooms[code]);
    return json(res, 200, { code, room: roomView(rooms[code], me.id) });
  }

  const m = p.match(/^\/api\/rooms\/([A-Z]{4})\/(join|leave|start|action|chat)$/);
  if (m && req.method === 'POST') {
    const r = rooms[m[1]];
    if (!r) return json(res, 404, { error: 'Room not found.' });
    const isMember = r.members.some((x) => x.id === me.id);
    let result = {};
    try {
      switch (m[2]) {
        case 'join':
          if (!isMember) {
            if (r.status !== 'waiting') throw new game.RuleError('That game has already started.');
            if (r.members.length >= r.maxPlayers) throw new game.RuleError('That room is full.');
            r.members.push({ id: me.id, name: me.name, avatar: me.avatar });
          }
          break;
        case 'leave':
          if (r.status === 'playing') throw new game.RuleError('You cannot leave a game in progress.');
          r.members = r.members.filter((x) => x.id !== me.id);
          if (!r.members.length) {
            delete rooms[r.code];
            await saveRooms(rooms);
            broadcastLobby(rooms);
            return json(res, 200, {});
          }
          if (r.host === me.id) r.host = r.members[0].id;
          break;
        case 'start':
          if (r.host !== me.id) throw new game.RuleError('Only the host can start.');
          if (r.status !== 'waiting') throw new game.RuleError('Already started.');
          if (r.members.length < RULES.minPlayers) throw new game.RuleError('You need at least 2 players.');
          r.game = game.newGame(r.members);
          r.status = 'playing';
          break;
        case 'chat': {
          if (!isMember) throw new game.RuleError('Join the room first.');
          const text = String(body.text || '').trim().slice(0, 200);
          if (text) r.chat.push({ t: Date.now(), from: me.name, avatar: me.avatar, text });
          if (r.chat.length > 100) r.chat.shift();
          break;
        }
        case 'action':
          if (!isMember || !r.game) throw new game.RuleError('No game here.');
          result = game.act(r.game, me.id, body) || {};
          if (r.game.phase === 'ended' && r.status !== 'ended') {
            r.status = 'ended';
            r.game.results.forEach((res0, i) => {
              const u = userById(users, res0.id);
              if (u) { u.games++; if (i === 0) u.wins++; }
            });
            await saveUsers(users);
          }
          break;
      }
    } catch (e) {
      if (e instanceof game.RuleError) return json(res, 400, { error: e.message });
      throw e;
    }
    r.updated = Date.now();
    await saveRooms(rooms);
    broadcastLobby(rooms);
    broadcastRoom(r);
    return json(res, 200, { ...result, room: roomView(r, me.id) });
  }
  return json(res, 404, { error: 'Not found.' });
}

function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) {
    api(req, res, url).catch((e) => {
      console.error(e);
      if (!res.headersSent) json(res, 500, { error: 'Server error.' });
    });
  } else {
    serveStatic(res, decodeURIComponent(url.pathname));
  }
}

if (require.main === module) {
  setInterval(() => clients.forEach((c) => c.res.write(': ping\n\n')), 25000);
  const server = http.createServer(handler);
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') console.error(`\n  Port ${PORT} is already in use. Is the game already running in another window?\n  Close it, or start on another port:  PORT=3001 node server.js\n`);
    else console.error(e);
    process.exit(1);
  });
  server.listen(PORT, '0.0.0.0', () => {
    console.log('\n  🚂  Iron Meridian is running!\n');
    console.log(`  On this computer:   http://localhost:${PORT}`);
    Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal)
      .forEach((i) => console.log(`  On your network:    http://${i.address}:${PORT}`));
    console.log(`\n  Demo accounts: ${DEMO_USERS.map((u) => u.username).join(', ')}  (password: ${DEMO_PASSWORD})\n`);
  });
}

module.exports = handler;
