'use strict';
// 8 Ball Pool Online - server: website, accounts, points, store, rooms, tables, invites, computer player and live games.

const path = require('path');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');
const pg = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Pool = require('./game.js');

// ---------- Settings you can change ----------
const START_POINTS = 500;  // points for new players (spent in the Shop)
const DAILY_BONUS = 100;   // free points every 24 hours
const WIN_REWARD = 20;     // points for winning an online game
const PLAY_REWARD = 5;     // points for finishing an online game you lost
const WIN_SCORE = 10;      // Overall Score added for a win
const LOSS_SCORE = 4;      // Overall Score taken away for a loss
const TIMERS = [20, 30, 45, 60];
const BOT_LEVELS = ['easy', 'medium', 'hard'];
const RECONNECT_MS = 60000;
const ROOM_COUNT = 10;
const ROOM_LIMIT = 100;
const AVATAR_COUNT = 12;

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || '';
if (!process.env.DATABASE_URL) { console.error('ERROR: DATABASE_URL is missing. Add it on Render > Environment.'); process.exit(1); }
if (JWT_SECRET.length < 16) { console.error('ERROR: JWT_SECRET is missing or under 16 characters.'); process.exit(1); }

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
  console.error('ERROR: DATABASE_URL does not look right. Copy it again from Neon.'); process.exit(1);
}
const db = new pg.Pool({ connectionString: dbUrl, ssl: true, max: 5, idleTimeoutMillis: 30000, connectionTimeoutMillis: 20000 });
db.on('error', (e) => console.error('Database error:', e.message));

// ---------- Live state (kept in memory) ----------
const tables = new Map();
const userTable = new Map();
const userSock = new Map();
const after = new Map(); // finished match id -> Good Game and rematch info
const halls = [];
for (let i = 0; i <= ROOM_COUNT; i++) halls.push(new Set());
let nextTableId = 1;

async function initDb() {
  await db.query(`CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY, username TEXT NOT NULL, username_lower TEXT NOT NULL UNIQUE,
    pass_hash TEXT NOT NULL, coins INTEGER NOT NULL DEFAULT 500,
    owned TEXT[] NOT NULL DEFAULT '{basic}', equipped TEXT NOT NULL DEFAULT 'basic',
    wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0,
    last_daily TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS score INTEGER NOT NULL DEFAULT 0');
  await db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS good_games INTEGER NOT NULL DEFAULT 0');
  await db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar INTEGER NOT NULL DEFAULT 0');
  await db.query(`CREATE TABLE IF NOT EXISTS matches (
    id SERIAL PRIMARY KEY, room INTEGER NOT NULL DEFAULT 0, winner_id INTEGER NOT NULL,
    loser_id INTEGER NOT NULL, winner_name TEXT NOT NULL, loser_name TEXT NOT NULL,
    stake INTEGER NOT NULL DEFAULT 0, reason TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query("ALTER TABLE matches ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT '8ball'");
  await db.query('CREATE INDEX IF NOT EXISTS matches_winner ON matches (winner_id)');
  await db.query('CREATE INDEX IF NOT EXISTS matches_loser ON matches (loser_id)');
}

// ---------- Helpers ----------
function sign(u) { return jwt.sign({ uid: u.id }, JWT_SECRET, { expiresIn: '60d' }); }
function verify(token) { try { return jwt.verify(String(token || ''), JWT_SECRET).uid; } catch (e) { return null; } }
function dailyLeftMs(u) { return u.last_daily ? Math.max(0, new Date(u.last_daily).getTime() + 86400000 - Date.now()) : 0; }
function publicUser(u) {
  return { username: u.username, coins: u.coins, owned: u.owned, equipped: u.equipped, wins: u.wins,
    losses: u.losses, score: u.score, goodGames: u.good_games, avatar: u.avatar, created: u.created_at,
    dailyInMs: dailyLeftMs(u) };
}
async function getUser(id) { const r = await db.query('SELECT * FROM users WHERE id = $1', [id]); return r.rows[0] || null; }
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e); res.status(500).json({ error: 'Server error. Please try again.' }); });
const auth = (fn) => wrap(async (req, res) => {
  const uid = verify((req.headers.authorization || '').replace(/^Bearer /, ''));
  const user = uid ? await getUser(uid) : null;
  if (!user) return res.status(401).json({ error: 'Please log in again.' });
  req.user = user;
  return fn(req, res);
});
const attempts = new Map();
function limited(ip) {
  const now = Date.now(), list = (attempts.get(ip) || []).filter((t) => now - t < 600000);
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
  if (typeof username !== 'string' || !/^[A-Za-z0-9_]{3,16}$/.test(username)) return res.status(400).json({ error: 'Username must be 3 to 16 letters, numbers or _' });
  if (typeof password !== 'string' || password.length < 6 || password.length > 100) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  const hash = await bcrypt.hash(password, 10);
  try {
    const r = await db.query('INSERT INTO users (username, username_lower, pass_hash, coins) VALUES ($1, $2, $3, $4) RETURNING *',
      [username, username.toLowerCase(), hash, START_POINTS]);
    res.json({ token: sign(r.rows[0]), user: publicUser(r.rows[0]) });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'That username is taken.' });
    throw e;
  }
}));
app.post('/api/login', wrap(async (req, res) => {
  if (limited(req.ip)) return res.status(429).json({ error: 'Too many attempts. Wait a few minutes.' });
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'Enter your username and password.' });
  const r = await db.query('SELECT * FROM users WHERE username_lower = $1', [username.toLowerCase()]);
  const u = r.rows[0];
  if (!u || !(await bcrypt.compare(password, u.pass_hash))) return res.status(401).json({ error: 'Wrong username or password.' });
  res.json({ token: sign(u), user: publicUser(u) });
}));
app.get('/api/me', auth(async (req, res) => res.json({ user: publicUser(req.user) })));
app.post('/api/daily', auth(async (req, res) => {
  const r = await db.query("UPDATE users SET coins = coins + $1, last_daily = now() WHERE id = $2 AND (last_daily IS NULL OR last_daily <= now() - interval '24 hours') RETURNING *",
    [DAILY_BONUS, req.user.id]);
  if (!r.rowCount) return res.status(400).json({ error: 'Your next bonus is not ready yet.' });
  res.json({ user: publicUser(r.rows[0]) });
}));
app.post('/api/buy', auth(async (req, res) => {
  const cue = Pool.CUES.find((c) => c.id === (req.body && req.body.cue));
  if (!cue) return res.status(400).json({ error: 'Unknown cue.' });
  if (req.user.owned.includes(cue.id)) return res.status(400).json({ error: 'You already own this cue.' });
  if (req.user.coins < cue.price) return res.status(400).json({ error: 'Not enough points.' });
  const r = await db.query('UPDATE users SET coins = coins - $1, owned = array_append(owned, $2::text), equipped = $2::text WHERE id = $3 AND coins >= $1 AND NOT ($2::text = ANY(owned)) RETURNING *',
    [cue.price, cue.id, req.user.id]);
  if (!r.rowCount) return res.status(400).json({ error: 'Could not buy that cue.' });
  res.json({ user: publicUser(r.rows[0]) });
}));
app.post('/api/equip', auth(async (req, res) => {
  const id = String((req.body && req.body.cue) || '');
  const r = await db.query('UPDATE users SET equipped = $1::text WHERE id = $2 AND $1::text = ANY(owned) RETURNING *', [id, req.user.id]);
  if (!r.rowCount) return res.status(400).json({ error: 'You do not own that cue.' });
  res.json({ user: publicUser(r.rows[0]) });
}));
app.post('/api/avatar', auth(async (req, res) => {
  const a = Number(req.body && req.body.avatar);
  if (!Number.isInteger(a) || a < 0 || a >= AVATAR_COUNT) return res.status(400).json({ error: 'Unknown avatar.' });
  const r = await db.query('UPDATE users SET avatar = $1 WHERE id = $2 RETURNING *', [a, req.user.id]);
  const s = userSock.get(req.user.id);
  if (s && s.user) { s.user.avatar = a; touch(s.hall); }
  res.json({ user: publicUser(r.rows[0]) });
}));
app.post('/api/password', auth(async (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 100) return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  if (typeof oldPassword !== 'string' || !(await bcrypt.compare(oldPassword, req.user.pass_hash))) return res.status(400).json({ error: 'Your current password is wrong.' });
  await db.query('UPDATE users SET pass_hash = $1 WHERE id = $2', [await bcrypt.hash(newPassword, 10), req.user.id]);
  res.json({ ok: true });
}));
app.get('/api/history', auth(async (req, res) => {
  const r = await db.query('SELECT * FROM matches WHERE winner_id = $1 OR loser_id = $1 ORDER BY id DESC LIMIT 30', [req.user.id]);
  res.json({ games: r.rows.map((m) => {
    const won = m.winner_id === req.user.id;
    return { date: m.created_at, won, opponent: won ? m.loser_name : m.winner_name, mode: m.mode, room: m.room };
  }) });
}));
let topCache = null, topAt = 0;
app.get('/api/top', wrap(async (req, res) => {
  if (!topCache || Date.now() - topAt > 30000) {
    const r = await db.query('SELECT username, avatar, score, good_games, wins, losses FROM users ORDER BY score DESC, wins DESC, id ASC LIMIT 100');
    topCache = r.rows; topAt = Date.now();
  }
  res.json({ players: topCache });
}));
app.get('/api/profile/:name', wrap(async (req, res) => {
  const r = await db.query('SELECT id, username, avatar, score, good_games, wins, losses, created_at FROM users WHERE username_lower = $1',
    [String(req.params.name || '').toLowerCase()]);
  const u = r.rows[0];
  if (!u) return res.status(404).json({ error: 'Player not found.' });
  res.json({ profile: { username: u.username, avatar: u.avatar, score: u.score, goodGames: u.good_games, wins: u.wins,
    losses: u.losses, created: u.created_at, status: userSock.has(u.id) ? statusOf(u.id) : 'offline' } });
}));

// ---------- Rooms, tables and games ----------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, maxPayload: 8192 });

function send(ws, m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
function err(ws, text) { send(ws, { type: 'error', error: text }); }
function statusOf(uid) {
  const t = tables.get(userTable.get(uid));
  if (!t) return 'online';
  return t.phase === 'waiting' ? 'waiting' : 'playing';
}
function roomCounts() { const c = []; for (let i = 1; i <= ROOM_COUNT; i++) c.push(halls[i].size); return c; }
function tableInfo(t) {
  return { id: t.id, opts: t.opts, phase: t.phase, watchers: t.watchers.size,
    players: t.players.map((p) => ({ name: p.name, avatar: p.avatar, bot: !!p.bot })) };
}
function lobbySnapshot(h) {
  const players = [], list = [];
  halls[h].forEach((ws) => { if (ws.user) players.push({ name: ws.user.name, avatar: ws.user.avatar, score: ws.user.score, status: statusOf(ws.user.id) }); });
  players.sort((a, b) => b.score - a.score);
  tables.forEach((t) => { if (t.hall === h && t.phase !== 'over') list.push(tableInfo(t)); });
  return { type: 'lobby', room: h, players, tables: list };
}
const dirty = new Set();
let countsDirty = false, flushTimer = null;
function touch(h) { if (h) dirty.add(h); countsDirty = true; if (!flushTimer) flushTimer = setTimeout(flush, 150); }
function flush() {
  flushTimer = null;
  dirty.forEach((h) => { const s = JSON.stringify(lobbySnapshot(h)); halls[h].forEach((ws) => { if (ws.readyState === 1) ws.send(s); }); });
  dirty.clear();
  if (countsDirty) {
    countsDirty = false;
    const s = JSON.stringify({ type: 'rooms', counts: roomCounts() });
    wss.clients.forEach((ws) => { if (ws.user && ws.readyState === 1) ws.send(s); });
  }
}
function stopWatching(ws) {
  if (!ws.watching) return;
  const t = tables.get(ws.watching);
  ws.watching = 0;
  if (t) { t.watchers.delete(ws); touch(t.hall); }
}
function leaveHall(ws) { stopWatching(ws); if (!ws.hall) return; halls[ws.hall].delete(ws); touch(ws.hall); ws.hall = 0; }
function enterHall(ws, h) {
  if (!(h >= 1 && h <= ROOM_COUNT)) return err(ws, 'Unknown room.');
  if (ws.hall === h) { send(ws, { type: 'entered', room: h }); return send(ws, lobbySnapshot(h)); }
  if (userTable.has(ws.user.id)) return err(ws, 'Leave your table first.');
  if (halls[h].size >= ROOM_LIMIT) return err(ws, 'That room is full. Try another one.');
  leaveHall(ws);
  ws.hall = h; halls[h].add(ws);
  send(ws, { type: 'entered', room: h });
  send(ws, lobbySnapshot(h));
  touch(h);
}
function online(t) { return t.players.map((p) => !!p.bot || !!p.ws); }
function names(t) { return t.players.map((p) => p.name); }
function turnMs(t) { return t.opts.timer * 1000; }
function broadcastTable(t, m) {
  const s = JSON.stringify(m);
  t.players.forEach((p) => { if (p.ws && p.ws.readyState === 1) p.ws.send(s); });
  t.watchers.forEach((w) => { if (w.readyState === 1) w.send(s); });
}
function startMsg(t, idx) {
  return { type: 'start', table: t.id, room: t.hall, you: idx, opts: t.opts,
    players: t.players.map((p) => ({ name: p.name, avatar: p.avatar, cue: p.cue, online: !!p.bot || !!p.ws, bot: !!p.bot })),
    state: t.state, turnEndsIn: Math.max(0, t.turnDeadline - Date.now()) };
}
function seat(u, ws) { return { id: u.id, name: u.username, avatar: u.avatar, score: u.score, cue: u.equipped, ws, dcTimer: null }; }
function botSeat(level) {
  return { id: -1, name: 'Computer (' + level[0].toUpperCase() + level.slice(1) + ')', avatar: 7, score: 0, cue: 'basic', ws: null, dcTimer: null, bot: level };
}
function cleanOpts(o) {
  o = o && typeof o === 'object' ? o : {};
  return { mode: o.mode === '9ball' ? '9ball' : '8ball', guide: o.guide !== false, spin: o.spin !== false,
    spectators: o.spectators !== false, timer: TIMERS.includes(o.timer) ? o.timer : 45,
    bot: BOT_LEVELS.includes(o.bot) ? o.bot : '' };
}
function newTable(hall, opts, players) {
  const t = { id: nextTableId++, hall, opts, phase: 'waiting', state: null, timer: null, botTimer: null,
    turnDeadline: 0, animUntil: 0, watchers: new Set(), players };
  tables.set(t.id, t);
  return t;
}
function deleteTable(t) {
  clearTimeout(t.timer); clearTimeout(t.botTimer);
  t.players.forEach((p) => { clearTimeout(p.dcTimer); if (userTable.get(p.id) === t.id) userTable.delete(p.id); });
  t.watchers.forEach((w) => { if (w.watching === t.id) w.watching = 0; });
  t.watchers.clear();
  tables.delete(t.id);
  touch(t.hall);
}
function setTurnTimer(t, delay) {
  clearTimeout(t.timer);
  t.turnDeadline = Date.now() + delay;
  t.timer = setTimeout(() => {
    if (t.phase !== 'playing') return;
    const msg = Pool.timeoutFoul(t.state, names(t));
    setTurnTimer(t, turnMs(t));
    broadcastTable(t, { type: 'state', state: t.state, msg, kind: 'foul', turnEndsIn: turnMs(t) });
    scheduleBot(t, 1500);
  }, delay);
}
function startTable(t) {
  t.state = Pool.newGame(t.opts.mode);
  t.phase = 'playing';
  setTurnTimer(t, turnMs(t) + 3000);
  t.players.forEach((p, i) => send(p.ws, startMsg(t, i)));
  touch(t.hall);
  scheduleBot(t, 2500);
}
function doShot(t, idx, m) {
  const angle = Number(m.angle), power = Number(m.power);
  if (!isFinite(angle) || !isFinite(power)) return false;
  let sx = 0, sy = 0;
  if (t.opts.spin) {
    sx = Number(m.spinX) || 0; sy = Number(m.spinY) || 0;
    const sl = Math.hypot(sx, sy);
    if (sl > 0.8) { sx *= 0.8 / sl; sy *= 0.8 / sl; }
  }
  const shot = { angle, power: Math.min(1, Math.max(0.02, power)), spinX: sx, spinY: sy, cueX: Number(m.cueX), cueY: Number(m.cueY) };
  const res = Pool.takeShot(t.state, shot, Pool.cueById(t.players[idx].cue), names(t));
  const animMs = Math.round(res.frames.length * 1000 / Pool.PLAYBACK_FPS);
  t.animUntil = Date.now() + animMs;
  const over = t.state.phase === 'over', next = animMs + turnMs(t) + 1000;
  if (!over) setTurnTimer(t, next);
  broadcastTable(t, { type: 'shot', frames: res.frames, events: res.events, state: t.state, msg: res.msg, kind: res.kind, turnEndsIn: next });
  if (over) finishGame(t, t.state.winner, res.msg).catch((e) => console.error(e));
  else scheduleBot(t, animMs + 1200);
  return true;
}
function scheduleBot(t, delay) {
  clearTimeout(t.botTimer);
  if (t.phase !== 'playing') return;
  const idx = t.state.cur, p = t.players[idx];
  if (!p || !p.bot) return;
  const still = () => t.phase === 'playing' && t.state.cur === idx;
  t.botTimer = setTimeout(() => {
    if (!still()) return;
    const plan = Pool.aiPlan(t.state, p.bot);
    broadcastTable(t, { type: 'aim', a: plan.angle, x: plan.cueX, y: plan.cueY, p: 0 });
    t.botTimer = setTimeout(() => {
      if (!still()) return;
      broadcastTable(t, { type: 'aim', a: plan.angle, x: plan.cueX, y: plan.cueY, p: plan.power });
      t.botTimer = setTimeout(() => { if (still()) doShot(t, idx, plan); }, 350);
    }, 700);
  }, delay);
}
function setScore(id, score) {
  const s = userSock.get(id);
  if (s && s.user && typeof score === 'number') { s.user.score = score; touch(s.hall); }
}
async function finishGame(t, winner, reason) {
  if (t.phase !== 'playing') return;
  t.phase = 'over';
  clearTimeout(t.timer); clearTimeout(t.botTimer);
  const w = t.players[winner], l = t.players[1 - winner], vsBot = !!(w.bot || l.bot);
  let matchId = 0;
  if (!vsBot) {
    try {
      const a = await db.query('UPDATE users SET coins = coins + $1, wins = wins + 1, score = score + $2 WHERE id = $3 RETURNING score', [WIN_REWARD, WIN_SCORE, w.id]);
      const b = await db.query('UPDATE users SET coins = coins + $1, losses = losses + 1, score = GREATEST(0, score - $2) WHERE id = $3 RETURNING score', [PLAY_REWARD, LOSS_SCORE, l.id]);
      if (a.rows[0]) setScore(w.id, a.rows[0].score);
      if (b.rows[0]) setScore(l.id, b.rows[0].score);
      const r = await db.query('INSERT INTO matches (room, winner_id, loser_id, winner_name, loser_name, mode, reason) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
        [t.hall, w.id, l.id, w.name, l.name, t.opts.mode, String(reason || '').slice(0, 200)]);
      matchId = r.rows[0].id;
      after.set(matchId, { ids: [w.id, l.id], given: new Set(), want: new Set(), opts: t.opts, hall: t.hall, at: Date.now() });
    } catch (e) { console.error('Saving the result failed:', e.message); }
  }
  broadcastTable(t, { type: 'over', winner, reason, match: matchId, vsBot,
    reward: { win: WIN_REWARD, loss: PLAY_REWARD, scoreWin: WIN_SCORE, scoreLoss: LOSS_SCORE } });
  deleteTable(t);
}
function attach(t, ws) {
  const p = t.players.find((x) => x.id === ws.user.id);
  if (!p) return;
  if (p.ws && p.ws !== ws) send(p.ws, { type: 'kicked' });
  p.ws = ws;
  clearTimeout(p.dcTimer); p.dcTimer = null;
  if (t.phase === 'waiting') send(ws, { type: 'waiting', table: t.id, opts: t.opts, room: t.hall });
  else if (t.phase === 'playing') {
    send(ws, startMsg(t, t.players.indexOf(p)));
    broadcastTable(t, { type: 'presence', online: online(t) });
  }
}
async function createTable(ws, m) {
  if (!ws.hall) return err(ws, 'Pick a room first.');
  const uid = ws.user.id, cur = tables.get(userTable.get(uid));
  if (cur) {
    if (cur.phase === 'waiting') deleteTable(cur);
    else return err(ws, 'Finish your current game first.');
  }
  const opts = cleanOpts(m.opts), u = await getUser(uid);
  if (!u || userTable.has(uid) || !ws.hall) return;
  stopWatching(ws);
  const players = [seat(u, ws)];
  if (opts.bot) players.push(botSeat(opts.bot));
  const t = newTable(ws.hall, opts, players);
  userTable.set(uid, t.id);
  if (opts.bot) return startTable(t);
  send(ws, { type: 'waiting', table: t.id, opts, room: t.hall });
  touch(t.hall);
}
async function sitTable(ws, m) {
  const uid = ws.user.id, t = tables.get(Number(m.table));
  if (!t || t.hall !== ws.hall) return err(ws, 'That table has closed.');
  if (t.players.some((p) => p.id === uid)) return attach(t, ws);
  if (t.phase !== 'waiting') return err(ws, 'Someone already took that seat.');
  const mine = tables.get(userTable.get(uid));
  if (mine) {
    if (mine.phase === 'waiting') deleteTable(mine);
    else return err(ws, 'Finish your current game first.');
  }
  t.phase = 'starting';
  try {
    const [hu, ju] = await Promise.all([getUser(t.players[0].id), getUser(uid)]);
    if (!ju || !tables.has(t.id)) { t.phase = 'waiting'; return; }
    if (hu) Object.assign(t.players[0], { cue: hu.equipped, avatar: hu.avatar, score: hu.score });
    stopWatching(ws);
    t.players.push(seat(ju, ws));
    userTable.set(uid, t.id);
    startTable(t);
  } catch (e) {
    if (t.phase === 'starting') t.phase = 'waiting';
    throw e;
  }
}
function watchTable(ws, m) {
  const t = tables.get(Number(m.table));
  if (!t || t.hall !== ws.hall || t.phase !== 'playing') return err(ws, 'That game has finished.');
  if (!t.opts.spectators) return err(ws, 'This table does not allow spectators.');
  if (userTable.has(ws.user.id)) return err(ws, 'Leave your own table first.');
  stopWatching(ws);
  ws.watching = t.id;
  t.watchers.add(ws);
  send(ws, startMsg(t, -1));
  touch(t.hall);
}
function chat(ws, m, t) {
  const text = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!text) return;
  const now = Date.now();
  ws.chatTimes = (ws.chatTimes || []).filter((x) => now - x < 10000);
  if (ws.chatTimes.length >= 5) return err(ws, 'Slow down: 5 messages every 10 seconds.');
  ws.chatTimes.push(now);
  const table = t || tables.get(ws.watching);
  if (m.scope === 'table' && table && table.phase === 'playing') return broadcastTable(table, { type: 'chat', scope: 'table', from: ws.user.name, text });
  if (!ws.hall) return;
  const s = JSON.stringify({ type: 'chat', scope: 'lobby', from: ws.user.name, text });
  halls[ws.hall].forEach((c) => { if (c.readyState === 1) c.send(s); });
}
async function goodGame(ws, m) {
  const g = after.get(Number(m.match)), uid = ws.user.id;
  if (!g || !g.ids.includes(uid) || g.given.has(uid)) return;
  g.given.add(uid);
  const other = g.ids[0] === uid ? g.ids[1] : g.ids[0];
  await db.query('UPDATE users SET good_games = good_games + 1 WHERE id = $1', [other]);
  send(userSock.get(other), { type: 'gg', from: ws.user.name });
}
async function rematch(ws, m) {
  const id = Number(m.match), g = after.get(id), uid = ws.user.id;
  if (!g || !g.ids.includes(uid)) return err(ws, 'That rematch has expired.');
  if (userTable.has(uid)) return;
  g.want.add(uid);
  const otherId = g.ids[0] === uid ? g.ids[1] : g.ids[0], other = userSock.get(otherId);
  if (g.want.size < 2) return send(other, { type: 'rematchOffer', from: ws.user.name, match: id });
  after.delete(id);
  const [a, b] = await Promise.all([getUser(g.ids[0]), getUser(g.ids[1])]);
  const sa = a && userSock.get(a.id), sb = b && userSock.get(b.id);
  if (!sa || !sb || userTable.has(a.id) || userTable.has(b.id)) return err(ws, 'Your opponent is no longer available.');
  [sa, sb].forEach((s) => {
    stopWatching(s);
    if (s.hall !== g.hall) { leaveHall(s); s.hall = g.hall; halls[g.hall].add(s); send(s, { type: 'entered', room: g.hall }); }
  });
  const t = newTable(g.hall, g.opts, [seat(a, sa), seat(b, sb)]);
  t.players.forEach((p) => userTable.set(p.id, t.id));
  startTable(t);
}
// Invite a player in the same room to a new table
async function invite(ws, m) {
  const name = String(m.to || '').toLowerCase();
  let target = null;
  userSock.forEach((s) => { if (s.user && s.user.name.toLowerCase() === name) target = s; });
  if (!target || target === ws) return err(ws, 'That player is not online.');
  if (!ws.hall || target.hall !== ws.hall) return err(ws, 'That player is in another room.');
  if (userTable.has(target.user.id)) return err(ws, target.user.name + ' is already at a table.');
  await createTable(ws, { opts: Object.assign({}, m.opts, { bot: '' }) });
  const t = tables.get(userTable.get(ws.user.id));
  if (t && t.phase === 'waiting') send(target, { type: 'invite', from: ws.user.name, table: t.id, opts: t.opts });
}
setInterval(() => { const now = Date.now(); after.forEach((g, id) => { if (now - g.at > 900000) after.delete(id); }); }, 60000);

async function doAuth(ws, m) {
  const uid = verify(m.token), u = uid ? await getUser(uid) : null;
  if (!u) return send(ws, { type: 'autherror' });
  const old = userSock.get(u.id);
  if (old && old !== ws) { send(old, { type: 'kicked' }); leaveHall(old); try { old.close(); } catch (e) { /* ignore */ } }
  ws.user = { id: u.id, name: u.username, avatar: u.avatar, score: u.score };
  userSock.set(u.id, ws);
  const t = tables.get(userTable.get(u.id));
  let h = 0;
  if (t) h = t.hall;
  else { const want = Number(m.room); if (want >= 1 && want <= ROOM_COUNT && halls[want].size < ROOM_LIMIT) h = want; }
  if (h) { ws.hall = h; halls[h].add(ws); touch(h); }
  send(ws, { type: 'authed', room: h, counts: roomCounts(), inTable: !!t });
  if (h) send(ws, lobbySnapshot(h));
  if (t) attach(t, ws);
}
async function handle(ws, m) {
  if (!m || typeof m !== 'object' || m.type === 'ping') return;
  if (m.type === 'auth') return doAuth(ws, m);
  if (!ws.user) return err(ws, 'Please log in again.');
  const t = tables.get(userTable.get(ws.user.id)) || null;
  const idx = t ? t.players.findIndex((p) => p.id === ws.user.id) : -1;
  switch (m.type) {
    case 'enter': return enterHall(ws, Number(m.room));
    case 'exit':
      if (t) return err(ws, 'Leave your table first.');
      leaveHall(ws); return send(ws, { type: 'exited' });
    case 'chat': return chat(ws, m, t);
    case 'create': return createTable(ws, m);
    case 'sit': return sitTable(ws, m);
    case 'watch': return watchTable(ws, m);
    case 'gg': return goodGame(ws, m);
    case 'rematch': return rematch(ws, m);
    case 'invite': return invite(ws, m);
    case 'leave':
      if (ws.watching) { stopWatching(ws); return send(ws, { type: 'left' }); }
      if (!t) return send(ws, { type: 'left' });
      if (t.phase === 'waiting') { deleteTable(t); return send(ws, { type: 'left' }); }
      if (t.phase === 'playing') return finishGame(t, 1 - idx, t.players[idx].name + ' resigned.');
      return;
    case 'aim': {
      if (!t || t.phase !== 'playing' || t.state.cur !== idx) return;
      const now = Date.now();
      if (now - (ws.lastAim || 0) < 50 || now < t.animUntil) return;
      ws.lastAim = now;
      const a = Number(m.a), x = Number(m.x), y = Number(m.y), p = Number(m.p) || 0;
      if (!isFinite(a) || !isFinite(x) || !isFinite(y) || !isFinite(p)) return;
      const out = JSON.stringify({ type: 'aim', a, x, y, p: Math.min(1, Math.max(0, p)) });
      const opp = t.players[1 - idx].ws;
      if (opp && opp.readyState === 1) opp.send(out);
      t.watchers.forEach((w) => { if (w.readyState === 1) w.send(out); });
      return;
    }
    case 'shoot':
      if (!t || t.phase !== 'playing') return err(ws, 'Game not found.');
      if (t.state.cur !== idx) return err(ws, 'It is not your turn.');
      if (Date.now() < t.animUntil - 1000) return err(ws, 'Wait for the balls to stop.');
      if (!doShot(t, idx, m)) return err(ws, 'Bad shot.');
      return;
  }
}
function onClose(ws) {
  if (!ws.user) return;
  const uid = ws.user.id;
  if (userSock.get(uid) === ws) userSock.delete(uid);
  leaveHall(ws);
  const t = tables.get(userTable.get(uid));
  if (!t) return;
  const idx = t.players.findIndex((p) => p.id === uid), p = t.players[idx];
  if (!p || p.ws !== ws) return;
  p.ws = null;
  if (t.phase === 'playing') broadcastTable(t, { type: 'presence', online: online(t) });
  p.dcTimer = setTimeout(() => {
    if (!tables.has(t.id) || p.ws) return;
    if (t.phase === 'waiting') deleteTable(t);
    else if (t.phase === 'playing') finishGame(t, 1 - idx, p.name + ' left the game.').catch((e) => console.error(e));
  }, RECONNECT_MS);
}
wss.on('connection', (ws) => {
  ws.isAlive = true; ws.hall = 0; ws.watching = 0;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (data) => {
    let m;
    try { m = JSON.parse(data.toString()); } catch (e) { return; }
    handle(ws, m).catch((e) => { console.error(e); err(ws, 'Server error. Please try again.'); });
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
process.on('SIGTERM', () => {
  for (const t of tables.values()) if (t.phase === 'playing') broadcastTable(t, { type: 'error', error: 'The server is restarting. Please start a new game in a minute.' });
  setTimeout(() => process.exit(0), 300);
});
initDb()
  .then(() => server.listen(PORT, () => console.log('8 Ball Pool server running on port ' + PORT)))
  .catch((e) => { console.error('Could not connect to the database. Check DATABASE_URL.', e.message); process.exit(1); });
