'use strict';
// 8 Ball Pool Online - server: website, accounts, coins, shop and live rooms.

const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');
const pg = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Pool = require('./game.js');

// ---------- Settings you can change ----------
const START_COINS = 500;
const DAILY_BONUS = 100;
const STAKES = [0, 50, 100, 250, 500];
const TURN_MS = 45000;
const RECONNECT_MS = 60000;

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || '';
if (!process.env.DATABASE_URL) {
  console.error('ERROR: DATABASE_URL is missing. Add it on Render > Environment.');
  process.exit(1);
}
if (JWT_SECRET.length < 16) {
  console.error('ERROR: JWT_SECRET is missing or under 16 characters. Add it on Render > Environment.');
  process.exit(1);
}

function cleanDbUrl(raw) {
  let s = raw.trim();
  if (/^psql\s/i.test(s)) s = s.slice(4).trim();
  s = s.replace(/^['"]+|['"]+$/g, '');
  const u = new URL(s);
  u.searchParams.delete('sslmode');
  u.searchParams.delete('channel_binding');
  return u.toString();
}
let dbUrl;
try { dbUrl = cleanDbUrl(process.env.DATABASE_URL); } catch (e) {
  console.error('ERROR: DATABASE_URL does not look right. Copy it again from Neon.');
  process.exit(1);
}
const db = new pg.Pool({ connectionString: dbUrl, ssl: true, max: 5,
  idleTimeoutMillis: 30000, connectionTimeoutMillis: 20000 });
db.on('error', (e) => console.error('Database error:', e.message));

async function initDb() {
  await db.query(`CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username TEXT NOT NULL,
    username_lower TEXT NOT NULL UNIQUE,
    pass_hash TEXT NOT NULL,
    coins INTEGER NOT NULL DEFAULT 500,
    owned TEXT[] NOT NULL DEFAULT '{basic}',
    equipped TEXT NOT NULL DEFAULT 'basic',
    wins INTEGER NOT NULL DEFAULT 0,
    losses INTEGER NOT NULL DEFAULT 0,
    last_daily TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
}

// ---------- Helpers ----------
function sign(u) { return jwt.sign({ uid: u.id }, JWT_SECRET, { expiresIn: '60d' }); }
function verify(token) {
  try { return jwt.verify(String(token || ''), JWT_SECRET).uid; } catch (e) { return null; }
}
function dailyLeftMs(u) {
  if (!u.last_daily) return 0;
  return Math.max(0, new Date(u.last_daily).getTime() + 86400000 - Date.now());
}
function publicUser(u) {
  return { username: u.username, coins: u.coins, owned: u.owned, equipped: u.equipped,
    wins: u.wins, losses: u.losses, dailyInMs: dailyLeftMs(u) };
}
async function getUser(id) {
  const r = await db.query('SELECT * FROM users WHERE id = $1', [id]);
  return r.rows[0] || null;
}
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(e);
  res.status(500).json({ error: 'Server error. Please try again.' });
});
const auth = (fn) => wrap(async (req, res) => {
  const uid = verify((req.headers.authorization || '').replace(/^Bearer /, ''));
  const user = uid ? await getUser(uid) : null;
  if (!user) return res.status(401).json({ error: 'Please log in again.' });
  req.user = user;
  return fn(req, res);
});
const attempts = new Map();
function limited(ip) {
  const now = Date.now();
  const list = (attempts.get(ip) || []).filter((t) => now - t < 600000);
  list.push(now); attempts.set(ip, list);
  return list.length > 30;
}
setInterval(() => attempts.clear(), 3600000);

// ---------- Website and API ----------
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/game.js', (req, res) => res.sendFile(path.join(__dirname, 'game.js')));
app.get('/healthz', (req, res) => res.send('ok'));

app.post('/api/signup', wrap(async (req, res) => {
  if (limited(req.ip)) return res.status(429).json({ error: 'Too many attempts. Wait a few minutes.' });
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || !/^[A-Za-z0-9_]{3,16}$/.test(username)) {
    return res.status(400).json({ error: 'Username must be 3 to 16 letters, numbers or _' });
  }
  if (typeof password !== 'string' || password.length < 6 || password.length > 100) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  const hash = await bcrypt.hash(password, 10);
  try {
    const r = await db.query(
      'INSERT INTO users (username, username_lower, pass_hash, coins) VALUES ($1, $2, $3, $4) RETURNING *',
      [username, username.toLowerCase(), hash, START_COINS]);
    res.json({ token: sign(r.rows[0]), user: publicUser(r.rows[0]) });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'That username is taken.' });
    throw e;
  }
}));

app.post('/api/login', wrap(async (req, res) => {
  if (limited(req.ip)) return res.status(429).json({ error: 'Too many attempts. Wait a few minutes.' });
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Enter your username and password.' });
  }
  const r = await db.query('SELECT * FROM users WHERE username_lower = $1', [username.toLowerCase()]);
  const u = r.rows[0];
  if (!u || !(await bcrypt.compare(password, u.pass_hash))) {
    return res.status(401).json({ error: 'Wrong username or password.' });
  }
  res.json({ token: sign(u), user: publicUser(u) });
}));

app.get('/api/me', auth(async (req, res) => res.json({ user: publicUser(req.user) })));

app.post('/api/daily', auth(async (req, res) => {
  const r = await db.query(
    "UPDATE users SET coins = coins + $1, last_daily = now() WHERE id = $2 AND (last_daily IS NULL OR last_daily <= now() - interval '24 hours') RETURNING *",
    [DAILY_BONUS, req.user.id]);
  if (!r.rowCount) return res.status(400).json({ error: 'Your next bonus is not ready yet.' });
  res.json({ user: publicUser(r.rows[0]) });
}));

app.post('/api/buy', auth(async (req, res) => {
  const cue = Pool.CUES.find((c) => c.id === (req.body && req.body.cue));
  if (!cue) return res.status(400).json({ error: 'Unknown cue.' });
  if (req.user.owned.includes(cue.id)) return res.status(400).json({ error: 'You already own this cue.' });
  if (req.user.coins < cue.price) return res.status(400).json({ error: 'Not enough coins.' });
  const r = await db.query(
    'UPDATE users SET coins = coins - $1, owned = array_append(owned, $2::text), equipped = $2::text WHERE id = $3 AND coins >= $1 AND NOT ($2::text = ANY(owned)) RETURNING *',
    [cue.price, cue.id, req.user.id]);
  if (!r.rowCount) return res.status(400).json({ error: 'Could not buy that cue.' });
  res.json({ user: publicUser(r.rows[0]) });
}));

app.post('/api/equip', auth(async (req, res) => {
  const id = String((req.body && req.body.cue) || '');
  const r = await db.query(
    'UPDATE users SET equipped = $1::text WHERE id = $2 AND $1::text = ANY(owned) RETURNING *',
    [id, req.user.id]);
  if (!r.rowCount) return res.status(400).json({ error: 'You do not own that cue.' });
  res.json({ user: publicUser(r.rows[0]) });
}));

// ---------- Live game rooms ----------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, maxPayload: 8192 });
const rooms = new Map();
const userRoom = new Map();

function send(ws, m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
function broadcast(room, m) {
  const s = JSON.stringify(m);
  room.players.forEach((p) => { if (p.ws && p.ws.readyState === 1) p.ws.send(s); });
}
function names(room) { return room.players.map((p) => p.name); }
function makeCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = ''; for (let i = 0; i < 5; i++) c += A[crypto.randomInt(A.length)]; } while (rooms.has(c));
  return c;
}
function deleteRoom(room) {
  clearTimeout(room.timer);
  room.players.forEach((p) => {
    clearTimeout(p.dcTimer);
    if (userRoom.get(p.id) === room.code) userRoom.delete(p.id);
  });
  rooms.delete(room.code);
}
async function takeStake(id, amount) {
  if (!amount) return true;
  const r = await db.query('UPDATE users SET coins = coins - $1 WHERE id = $2 AND coins >= $1', [amount, id]);
  return r.rowCount === 1;
}
async function refund(id, amount) {
  if (amount) await db.query('UPDATE users SET coins = coins + $1 WHERE id = $2', [amount, id]);
}
function online(room) { return room.players.map((p) => !!p.ws); }
function startMsg(room, idx) {
  return { type: 'start', code: room.code, you: idx, stake: room.stake,
    players: room.players.map((p) => ({ name: p.name, cue: p.cue, online: !!p.ws })),
    state: room.state, turnEndsIn: Math.max(0, room.turnDeadline - Date.now()) };
}
function setTurnTimer(room, delay) {
  clearTimeout(room.timer);
  room.turnDeadline = Date.now() + delay;
  room.timer = setTimeout(() => {
    if (room.phase !== 'playing') return;
    const msg = Pool.timeoutFoul(room.state, names(room));
    setTurnTimer(room, TURN_MS);
    broadcast(room, { type: 'state', state: room.state, msg, kind: 'foul', turnEndsIn: TURN_MS });
  }, delay);
}
async function finishGame(room, winner, reason) {
  if (room.phase !== 'playing') return;
  room.phase = 'over';
  clearTimeout(room.timer);
  const pot = room.stake * 2, w = room.players[winner], l = room.players[1 - winner];
  try {
    await db.query('UPDATE users SET coins = coins + $1, wins = wins + 1 WHERE id = $2', [pot, w.id]);
    await db.query('UPDATE users SET losses = losses + 1 WHERE id = $1', [l.id]);
  } catch (e) { console.error('Payout failed:', e.message); }
  broadcast(room, { type: 'over', winner, reason, pot });
  deleteRoom(room);
}
function attach(room, ws) {
  const idx = room.players.findIndex((p) => p.id === ws.user.id);
  if (idx < 0) return;
  const p = room.players[idx];
  if (p.ws && p.ws !== ws) send(p.ws, { type: 'kicked' });
  p.ws = ws;
  clearTimeout(p.dcTimer); p.dcTimer = null;
  if (room.phase === 'waiting') send(ws, { type: 'waiting', code: room.code, stake: room.stake });
  else if (room.phase === 'playing') {
    send(ws, startMsg(room, idx));
    broadcast(room, { type: 'presence', online: online(room) });
  }
}

async function createRoom(ws, m) {
  const uid = ws.user.id;
  const existing = rooms.get(userRoom.get(uid));
  if (existing) {
    if (existing.phase === 'waiting') deleteRoom(existing);
    else return send(ws, { type: 'error', error: 'Finish your current game first.' });
  }
  const stake = STAKES.includes(m.stake) ? m.stake : 0;
  const u = await getUser(uid);
  if (!u || u.coins < stake) return send(ws, { type: 'error', error: 'You do not have enough coins for that stake.' });
  const room = { code: makeCode(), stake, phase: 'waiting', state: null, timer: null,
    turnDeadline: 0, animUntil: 0,
    players: [{ id: uid, name: u.username, cue: u.equipped, ws, dcTimer: null }] };
  rooms.set(room.code, room);
  userRoom.set(uid, room.code);
  send(ws, { type: 'waiting', code: room.code, stake });
}

async function joinRoom(ws, m) {
  const uid = ws.user.id;
  const code = String(m.code || '').toUpperCase().trim();
  const room = rooms.get(code);
  if (!room) return send(ws, { type: 'error', error: 'Room not found. Check the code.' });
  if (room.players.some((p) => p.id === uid)) return attach(room, ws);
  if (room.phase !== 'waiting') return send(ws, { type: 'error', error: 'That room is already full.' });
  const mine = rooms.get(userRoom.get(uid));
  if (mine) {
    if (mine.phase === 'waiting') deleteRoom(mine);
    else return send(ws, { type: 'error', error: 'Finish your current game first.' });
  }
  room.phase = 'starting';
  const host = room.players[0];
  try {
    const hu = await getUser(host.id), ju = await getUser(uid);
    if (!ju || ju.coins < room.stake) {
      room.phase = 'waiting';
      return send(ws, { type: 'error', error: 'You need ' + room.stake + ' coins to join this room.' });
    }
    if (!(await takeStake(host.id, room.stake))) {
      send(host.ws, { type: 'error', error: 'You no longer have enough coins for this stake.' });
      send(host.ws, { type: 'left' });
      send(ws, { type: 'error', error: 'The host does not have enough coins.' });
      return deleteRoom(room);
    }
    if (!(await takeStake(uid, room.stake))) {
      await refund(host.id, room.stake);
      room.phase = 'waiting';
      return send(ws, { type: 'error', error: 'You need more coins to join.' });
    }
    if (hu) host.cue = hu.equipped;
    room.players.push({ id: uid, name: ju.username, cue: ju.equipped, ws, dcTimer: null });
    userRoom.set(uid, code);
    room.state = Pool.newGame();
    room.phase = 'playing';
    setTurnTimer(room, TURN_MS + 3000);
    room.players.forEach((p, i) => send(p.ws, startMsg(room, i)));
  } catch (e) {
    if (room.phase === 'starting') room.phase = 'waiting';
    throw e;
  }
}

async function handle(ws, m) {
  if (!m || typeof m !== 'object' || m.type === 'ping') return;
  if (m.type === 'auth') {
    const uid = verify(m.token);
    const u = uid ? await getUser(uid) : null;
    if (!u) return send(ws, { type: 'autherror' });
    ws.user = { id: u.id, name: u.username };
    const room = rooms.get(userRoom.get(u.id));
    send(ws, { type: 'authed', inRoom: !!room });
    if (room) attach(room, ws);
    return;
  }
  if (!ws.user) return send(ws, { type: 'error', error: 'Please log in again.' });
  const room = rooms.get(userRoom.get(ws.user.id)) || null;
  const idx = room ? room.players.findIndex((p) => p.id === ws.user.id) : -1;

  if (m.type === 'create') return createRoom(ws, m);
  if (m.type === 'join') return joinRoom(ws, m);
  if (m.type === 'leave') {
    if (!room) return send(ws, { type: 'left' });
    if (room.phase === 'waiting') { deleteRoom(room); return send(ws, { type: 'left' }); }
    if (room.phase === 'playing') return finishGame(room, 1 - idx, room.players[idx].name + ' resigned.');
    return;
  }
  if (m.type === 'aim') {
    if (!room || room.phase !== 'playing' || room.state.cur !== idx) return;
    const now = Date.now();
    if (now - (ws.lastAim || 0) < 50 || now < room.animUntil) return;
    ws.lastAim = now;
    const a = Number(m.a), x = Number(m.x), y = Number(m.y);
    if (!isFinite(a) || !isFinite(x) || !isFinite(y)) return;
    return send(room.players[1 - idx].ws, { type: 'aim', a, x, y });
  }
  if (m.type === 'shoot') {
    if (!room || room.phase !== 'playing') return send(ws, { type: 'error', error: 'Game not found.' });
    if (room.state.cur !== idx) return send(ws, { type: 'error', error: 'It is not your turn.' });
    if (Date.now() < room.animUntil - 1000) return send(ws, { type: 'error', error: 'Wait for the balls to stop.' });
    const angle = Number(m.angle), power = Number(m.power);
    if (!isFinite(angle) || !isFinite(power)) return send(ws, { type: 'error', error: 'Bad shot.' });
    let sx = Number(m.spinX) || 0, sy = Number(m.spinY) || 0;
    const sl = Math.hypot(sx, sy);
    if (sl > 0.8) { sx *= 0.8 / sl; sy *= 0.8 / sl; }
    const shot = { angle, power: Math.min(1, Math.max(0.02, power)), spinX: sx, spinY: sy,
      cueX: Number(m.cueX), cueY: Number(m.cueY) };
    const res = Pool.takeShot(room.state, shot, Pool.cueById(room.players[idx].cue), names(room));
    const animMs = Math.round(res.frames.length * 1000 / Pool.PLAYBACK_FPS);
    room.animUntil = Date.now() + animMs;
    const over = room.state.phase === 'over';
    if (!over) setTurnTimer(room, animMs + TURN_MS + 1000);
    broadcast(room, { type: 'shot', frames: res.frames, events: res.events, state: room.state,
      msg: res.msg, kind: res.kind, turnEndsIn: animMs + TURN_MS + 1000 });
    if (over) await finishGame(room, room.state.winner, res.msg);
  }
}

function onClose(ws) {
  if (!ws.user) return;
  const room = rooms.get(userRoom.get(ws.user.id));
  if (!room) return;
  const idx = room.players.findIndex((p) => p.id === ws.user.id);
  const p = room.players[idx];
  if (!p || p.ws !== ws) return;
  p.ws = null;
  if (room.phase === 'playing') broadcast(room, { type: 'presence', online: online(room) });
  p.dcTimer = setTimeout(() => {
    if (!rooms.has(room.code) || p.ws) return;
    if (room.phase === 'waiting') deleteRoom(room);
    else if (room.phase === 'playing') finishGame(room, 1 - idx, p.name + ' left the game.');
  }, RECONNECT_MS);
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (data) => {
    let m;
    try { m = JSON.parse(data.toString()); } catch (e) { return; }
    handle(ws, m).catch((e) => {
      console.error(e);
      send(ws, { type: 'error', error: 'Server error. Please try again.' });
    });
  });
  ws.on('close', () => onClose(ws));
});
setInterval(() => {
  wss.clients.forEach((c) => {
    if (c.isAlive === false) return c.terminate();
    c.isAlive = false;
    try { c.ping(); } catch (e) { /* ignore */ }
  });
}, 30000);

// Refund stakes if the server is restarted mid-game
process.on('SIGTERM', async () => {
  for (const room of rooms.values()) {
    if (room.phase !== 'playing') continue;
    for (const p of room.players) await refund(p.id, room.stake).catch(() => {});
    broadcast(room, { type: 'error', error: 'The server is restarting. Your coins were refunded.' });
  }
  process.exit(0);
});

initDb()
  .then(() => server.listen(PORT, () => console.log('8 Ball Pool server running on port ' + PORT)))
  .catch((e) => {
    console.error('Could not connect to the database. Check DATABASE_URL.', e.message);
    process.exit(1);
  });
