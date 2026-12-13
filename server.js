'use strict';
// 8 Ball Pool Online - server: accounts, nicknames, ratings, rooms (+ staff-only Moderator Room), saved chat, whispers, chat log,
// tables, invites, computer player, in-game staff tools and the forum Mod MCP.
const path = require('path');
const http = require('http');
const os = require('os');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');
const pg = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Pool = require('./game.js');
const Rank = require('./public/rank.js');

// ---------- Settings you can change ----------
const START_RATING = 1000;
const K_NEW = 40, K_NORMAL = 24;
const TOP_MIN_GAMES = 10;
const SHOT_SECONDS = 35;
const BOT_LEVELS = ['easy', 'medium', 'hard'];
const GAME_MODES = ['8ball', '9ball', 'snooker'];
const RECONNECT_MS = 60000;
const ROOM_COUNT = 5;            // Room - 1 to Room - 5
const ROOM_LIMIT = 30;           // most players allowed in one room (staff can always enter)
const STAFF_ROOM = 6;            // the Moderator Room: staff only
const CHAT_KEEP = 200;
const CHAT_HISTORY = 60;
const CHAT_LOG_DAYS = 90;        // the admin chat log keeps messages for 90 days...
const CHAT_LOG_MAX = 100000;     // ...and never more than 100,000 messages
const RENAME_DAYS = 30;          // players can change their username once every 30 days (staff: any time)
const NICK_MIN = 2, NICK_MAX = 20;
// ADMIN_USERS can hold usernames and/or player numbers, for example: yourname or 1
const ADMIN_USERS = (process.env.ADMIN_USERS || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
// Forum Mod MCP: the secret shared with the forum page, and the forum user numbers treated as site owners
const MCP_SECRET = process.env.MCP_SECRET || '';
const MCP_OWNERS = (process.env.MCP_OWNER_UIDS || '1').split(',').map((x) => x.trim()).filter(Boolean);

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || '';
if (!process.env.DATABASE_URL) { console.error('ERROR: DATABASE_URL is missing. Add it to the server settings.'); process.exit(1); }
if (JWT_SECRET.length < 16) { console.error('ERROR: JWT_SECRET is missing or under 16 characters.'); process.exit(1); }
function cleanDbUrl(raw) {
  let s = raw.trim();
  if (/^psql\s/i.test(s)) s = s.slice(4).trim();
  s = s.replace(/^['"]+|['"]+$/g, '');
  const u = new URL(s);
  u.searchParams.delete('sslmode'); u.searchParams.delete('channel_binding');
  return u.toString();
}
let dbUrl, LOCAL_DB = false;
try {
  dbUrl = cleanDbUrl(process.env.DATABASE_URL);
  // A database on the same server (your own VPS) does not use SSL. Remote databases like Neon do.
  LOCAL_DB = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(new URL(dbUrl).hostname);
} catch (e) { console.error('ERROR: DATABASE_URL does not look right. Copy it again.'); process.exit(1); }
const db = new pg.Pool({ connectionString: dbUrl, ssl: LOCAL_DB ? false : true, max: LOCAL_DB ? 10 : 5, idleTimeoutMillis: 30000, connectionTimeoutMillis: 20000 });
db.on('error', (e) => console.error('Database error:', e.message));

const tables = new Map(), userTable = new Map(), userSock = new Map(), after = new Map();
const halls = [];
for (let i = 0; i <= STAFF_ROOM; i++) halls.push(new Set());
let nextTableId = 1;
const POWER = { user: 0, mod: 1, admin: 2 };

async function initDb() {
  await db.query(`CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY, username TEXT NOT NULL, username_lower TEXT NOT NULL UNIQUE,
    pass_hash TEXT NOT NULL, coins INTEGER NOT NULL DEFAULT 500,
    owned TEXT[] NOT NULL DEFAULT '{basic}', equipped TEXT NOT NULL DEFAULT 'basic',
    wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0,
    last_daily TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const cols = ['avatar INTEGER NOT NULL DEFAULT 0', 'rating INTEGER NOT NULL DEFAULT ' + START_RATING,
    'streak INTEGER NOT NULL DEFAULT 0', 'best_streak INTEGER NOT NULL DEFAULT 0', "role TEXT NOT NULL DEFAULT 'user'",
    'banned_until TIMESTAMPTZ', 'ban_reason TEXT', 'muted_until TIMESTAMPTZ', 'last_seen TIMESTAMPTZ',
    'nickname TEXT', 'name_changed_at TIMESTAMPTZ', 'reg_ip TEXT', 'last_ip TEXT'];
  for (const c of cols) await db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS ' + c);
  await db.query('CREATE INDEX IF NOT EXISTS users_last_ip ON users (last_ip)');
  await db.query(`CREATE TABLE IF NOT EXISTS matches (
    id SERIAL PRIMARY KEY, room INTEGER NOT NULL DEFAULT 0, winner_id INTEGER NOT NULL,
    loser_id INTEGER NOT NULL, winner_name TEXT NOT NULL, loser_name TEXT NOT NULL,
    stake INTEGER NOT NULL DEFAULT 0, reason TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query("ALTER TABLE matches ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT '8ball'");
  await db.query('ALTER TABLE matches ADD COLUMN IF NOT EXISTS delta INTEGER NOT NULL DEFAULT 0');
  await db.query('ALTER TABLE matches ADD COLUMN IF NOT EXISTS ldelta INTEGER NOT NULL DEFAULT 0');
  await db.query('CREATE INDEX IF NOT EXISTS matches_winner ON matches (winner_id)');
  await db.query('CREATE INDEX IF NOT EXISTS matches_loser ON matches (loser_id)');
  await db.query(`CREATE TABLE IF NOT EXISTS mod_log (id SERIAL PRIMARY KEY, staff TEXT NOT NULL, target TEXT,
    action TEXT NOT NULL, detail TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query('CREATE INDEX IF NOT EXISTS mod_log_target ON mod_log (lower(target))');
  await db.query(`CREATE TABLE IF NOT EXISTS chat_messages (id SERIAL PRIMARY KEY, room INTEGER NOT NULL,
    from_name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', text TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query('ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS from_id INTEGER');
  await db.query('CREATE INDEX IF NOT EXISTS chat_room ON chat_messages (room, id)');
  // Link old chat messages to their player so they still show the right name after a rename
  await db.query('UPDATE chat_messages c SET from_id = u.id FROM users u WHERE c.from_id IS NULL AND lower(c.from_name) = u.username_lower');
  // Full chat log for staff: room chat, table chat, whispers and announcements (/clear does not remove these)
  await db.query(`CREATE TABLE IF NOT EXISTS chat_log (id SERIAL PRIMARY KEY, kind TEXT NOT NULL, room INTEGER NOT NULL DEFAULT 0,
    table_id INTEGER, from_id INTEGER, from_name TEXT NOT NULL, to_id INTEGER, to_name TEXT, text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query('CREATE INDEX IF NOT EXISTS chat_log_from ON chat_log (from_id, id)');
  await db.query('CREATE INDEX IF NOT EXISTS chat_log_to ON chat_log (to_id, id)');
  if (ADMIN_USERS.length) await db.query("UPDATE users SET role = 'admin' WHERE username_lower = ANY($1) OR id::text = ANY($1)", [ADMIN_USERS]);
}

function sign(u) { return jwt.sign({ uid: u.id }, JWT_SECRET, { expiresIn: '60d' }); }
function verify(token) { try { return jwt.verify(String(token || ''), JWT_SECRET).uid; } catch (e) { return null; } }
function isBanned(u) { return !!u.banned_until && new Date(u.banned_until) > new Date(); }
function isMuted(u) { return !!u.muted_until && new Date(u.muted_until) > new Date(); }
function isOwner(u) { return !!u && (ADMIN_USERS.includes(u.username_lower) || ADMIN_USERS.includes(String(u.id))); }
function disp(u) { return u.nickname || u.username; }
function roomLabel(r) { return r === STAFF_ROOM ? 'Moderator Room' : 'Room ' + r; }
function banText(until, reason) {
  const d = new Date(until);
  return (d.getUTCFullYear() >= 9000 ? 'permanently' : 'until ' + d.toUTCString()) + (reason ? '. Reason: ' + reason : '.');
}
function nextRename(u) { return u.name_changed_at ? new Date(new Date(u.name_changed_at).getTime() + RENAME_DAYS * 86400000) : null; }
function stats(u) {
  return { id: u.id, username: u.username, nickname: u.nickname || '', name: disp(u), avatar: u.avatar, role: u.role,
    wins: u.wins, losses: u.losses, rating: u.rating, streak: u.streak, bestStreak: u.best_streak,
    stars: Rank.stars(u.wins, u.losses, u.rating), winRate: Rank.winRate(u.wins, u.losses), created: u.created_at,
    renameFrom: nextRename(u) };
}
async function getUser(id) { const r = await db.query('SELECT * FROM users WHERE id = $1', [id]); return r.rows[0] || null; }
async function findUser(name) { const r = await db.query('SELECT * FROM users WHERE username_lower = $1', [String(name || '').toLowerCase()]); return r.rows[0] || null; }
// A player number (like 1) or a username
async function findByKey(key) {
  key = String(key || '');
  if (/^\d{1,9}$/.test(key)) { const u = await getUser(Number(key)); if (u) return u; }
  return findUser(key);
}
// The visitor's IP address (Caddy passes it on in X-Forwarded-For)
function ipOf(req) {
  const x = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim();
  return (x || (req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '').slice(0, 64);
}
function like(s) { return String(s || '').slice(0, 60).replace(/[\\%_]/g, (c) => '\\' + c); }

// ---------- Usernames and nicknames ----------
const NAME_RE = /^(?=.*[A-Za-z])[A-Za-z0-9_]{3,16}$/;
const NAME_ERR = 'Username must be 3 to 16 letters, numbers or _ and include at least one letter.';
function cleanNick(raw) {
  let s = String(raw || '').slice(0, 200).normalize('NFC');
  s = s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (c) => (c === '\u200D' ? c : ''));   // hidden characters (keeps emoji joins)
  s = s.replace(/[\u115F\u1160\u3164\uFFA0\u2800\u180E]/g, '');                       // blank-looking letters
  s = s.replace(/(\p{M}{2})\p{M}+/gu, '$1');                                           // "glitch text"
  return s.replace(/\s+/gu, ' ').trim();
}
async function checkNick(nick, u) {
  const len = [...nick].length;
  if (len < NICK_MIN || len > NICK_MAX) return 'Nicknames must be ' + NICK_MIN + ' to ' + NICK_MAX + ' characters.';
  if (!/[\p{L}\p{N}\p{S}]/u.test(nick)) return 'Your nickname needs at least one letter, number or symbol.';
  const plain = nick.normalize('NFKC').toLowerCase();
  if (!POWER[u.role] && /admin|moderator|staff|owner|\[mod\]/.test(plain)) return 'That nickname is reserved for staff.';
  const clash = await db.query('SELECT 1 FROM users WHERE username_lower = $1 AND id <> $2', [plain.replace(/\s/g, ''), u.id]);
  if (clash.rows.length) return 'That nickname is another player\'s username.';
  return null;
}
async function renameUser(u, newName, stamp) {
  try {
    const r = await db.query('UPDATE users SET username = $1, username_lower = $2, name_changed_at = CASE WHEN $3::boolean THEN now() ELSE name_changed_at END WHERE id = $4 RETURNING *',
      [newName, newName.toLowerCase(), !!stamp, u.id]);
    return r.rows[0] || null;
  } catch (e) {
    if (e.code === '23505') return null;
    throw e;
  }
}
// Show a new name straight away in rooms and at tables
function liveName(u) {
  if (!u) return;
  const n = disp(u), s = userSock.get(u.id);
  if (s && s.user) { s.user.name = n; s.user.username = u.username; touch(s.hall); }
  const t = tables.get(userTable.get(u.id));
  if (t) { t.players.forEach((p) => { if (p.id === u.id) { p.name = n; p.username = u.username; } }); touch(t.hall); }
  topReset();
}

// ---------- Chat log ----------
function logChat(kind, room, tableId, fromId, fromName, toId, toName, text) {
  db.query('INSERT INTO chat_log (kind, room, table_id, from_id, from_name, to_id, to_name, text) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
    [kind, room || 0, tableId || null, fromId || null, String(fromName || '?'), toId || null, toName || null, text])
    .catch((e) => console.error('Chat log failed:', e.message));
}
function pruneChatLog() {
  db.query('DELETE FROM chat_log WHERE created_at < now() - make_interval(days => $1)', [CHAT_LOG_DAYS])
    .then(() => db.query('DELETE FROM chat_log WHERE id <= (SELECT max(id) FROM chat_log) - $1', [CHAT_LOG_MAX]))
    .catch((e) => console.error('Chat log clean-up failed:', e.message));
}
setInterval(pruneChatLog, 6 * 3600000);
// Search the chat log. Filters: kind, room, user (username or number), q (text), before (older pages). Whispers only when allowed.
async function chatLogQuery(q, whispers) {
  q = q || {};
  const where = [], args = [];
  const kind = String(q.kind || '');
  if (['room', 'table', 'whisper', 'announce'].includes(kind)) { args.push(kind); where.push('c.kind = $' + args.length); }
  if (!whispers) where.push("c.kind <> 'whisper'");
  const room = Number(q.room);
  if (Number.isInteger(room) && room > 0) { args.push(room); where.push('c.room = $' + args.length); }
  const who = String(q.user || '').trim().replace(/^[#@]/, '');
  if (who) {
    const u = await findByKey(who);
    if (!u) return { status: 404, body: { error: 'Player not found.' } };
    args.push(u.id); where.push('(c.from_id = $' + args.length + ' OR c.to_id = $' + args.length + ')');
  }
  const text = String(q.q || '').trim().slice(0, 100);
  if (text) { args.push('%' + like(text) + '%'); where.push('c.text ILIKE $' + args.length); }
  const before = Number(q.before);
  if (Number.isInteger(before) && before > 0) { args.push(before); where.push('c.id < $' + args.length); }
  const r = await db.query(`SELECT c.*, fu.username AS f_user, fu.nickname AS f_nick, tu.username AS t_user, tu.nickname AS t_nick
    FROM chat_log c LEFT JOIN users fu ON fu.id = c.from_id LEFT JOIN users tu ON tu.id = c.to_id` +
    (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY c.id DESC LIMIT 100', args);
  return { status: 200, body: { keepDays: CHAT_LOG_DAYS, whispers: !!whispers, rows: r.rows.map((x) => ({
    id: x.id, kind: x.kind, room: x.room, tableId: x.table_id, when: x.created_at,
    fromId: x.from_id, from: x.f_nick || x.f_user || x.from_name, fromUser: x.f_user || x.from_name,
    toId: x.to_id, to: x.t_nick || x.t_user || x.to_name || '', toUser: x.t_user || x.to_name || '', text: x.text
  })) } };
}

const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e); res.status(500).json({ error: 'Server error. Please try again.' }); });
const auth = (fn) => wrap(async (req, res) => {
  const uid = verify((req.headers.authorization || '').replace(/^Bearer /, ''));
  const user = uid ? await getUser(uid) : null;
  if (!user || isBanned(user)) return res.status(401).json({ error: 'Please log in again.' });
  req.user = user;
  return fn(req, res);
});
const staff = (fn, min) => auth(async (req, res) => {
  if ((POWER[req.user.role] || 0) < (min || 1)) return res.status(403).json({ error: 'Staff only.' });
  return fn(req, res);
});
// Forum Mod MCP: only the forum page on this server can call these. It sends the shared secret and who the staff member is.
// Requests that came through the website (Caddy adds X-Forwarded-For) are always refused.
function sameKey(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}
const mcp = (fn, min) => wrap(async (req, res) => {
  if (MCP_SECRET.length < 32 || req.headers['x-forwarded-for'] || !sameKey(req.headers['x-mcp-key'] || '', MCP_SECRET)) return res.status(403).json({ error: 'Forbidden.' });
  let s = null;
  try { s = JSON.parse(Buffer.from(String(req.headers['x-mcp-staff'] || ''), 'base64').toString('utf8')); } catch (e) { s = null; }
  if (!s || !(Number(s.uid) > 0) || !s.name || !POWER[s.role]) return res.status(403).json({ error: 'Staff only.' });
  const name = String(s.name).slice(0, 40);
  req.staff = { id: 0, uid: Number(s.uid), display: name, username: name + ' (forum)', role: s.role === 'admin' ? 'admin' : 'mod',
    owner: MCP_OWNERS.includes(String(Number(s.uid))) };
  if (POWER[req.staff.role] < (min || 1)) return res.status(403).json({ error: 'Admins only.' });
  return fn(req, res);
});
const attempts = new Map();
function limited(ip) {
  const now = Date.now(), list = (attempts.get(ip) || []).filter((t) => now - t < 600000);
  list.push(now); attempts.set(ip, list);
  return list.length > 30;
}
setInterval(() => attempts.clear(), 3600000);
const topCache = {};
function topReset() { Object.keys(topCache).forEach((k) => delete topCache[k]); }
async function logAction(staffName, target, action, detail) {
  await db.query('INSERT INTO mod_log (staff, target, action, detail) VALUES ($1, $2, $3, $4)', [staffName, target, action, String(detail || '').slice(0, 300)]);
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));
const HALL = path.join(__dirname, 'public', 'hall.html');
app.get('/game.js', (req, res) => res.sendFile(path.join(__dirname, 'game.js')));
app.get('/top', (req, res) => res.sendFile(HALL));
// Stats pages use the player number: /player/1. Old links like /player/Name are sent to the number.
app.get('/player/:key', wrap(async (req, res) => {
  const key = String(req.params.key || '');
  if (!/^\d+$/.test(key)) { const u = await findUser(key); if (u) return res.redirect(302, '/player/' + u.id); }
  res.sendFile(HALL);
}));
app.get('/healthz', (req, res) => res.send('ok'));

app.post('/api/signup', wrap(async (req, res) => {
  if (limited(req.ip)) return res.status(429).json({ error: 'Too many attempts. Wait a few minutes.' });
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || !NAME_RE.test(username)) return res.status(400).json({ error: NAME_ERR });
  if (typeof password !== 'string' || password.length < 6 || password.length > 100) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  const role = ADMIN_USERS.includes(username.toLowerCase()) ? 'admin' : 'user';
  try {
    const r = await db.query('INSERT INTO users (username, username_lower, pass_hash, role, rating, reg_ip, last_ip) VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING *',
      [username, username.toLowerCase(), await bcrypt.hash(password, 10), role, START_RATING, ipOf(req) || null]);
    res.json({ token: sign(r.rows[0]), user: stats(r.rows[0]) });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'That username is taken.' });
    throw e;
  }
}));
app.post('/api/login', wrap(async (req, res) => {
  if (limited(req.ip)) return res.status(429).json({ error: 'Too many attempts. Wait a few minutes.' });
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'Enter your username and password.' });
  const u = await findUser(username);
  if (!u || !(await bcrypt.compare(password, u.pass_hash))) return res.status(401).json({ error: 'Wrong username or password.' });
  if (isBanned(u)) return res.status(403).json({ error: 'This account is banned ' + banText(u.banned_until, u.ban_reason) });
  db.query('UPDATE users SET last_ip = $1 WHERE id = $2', [ipOf(req) || null, u.id]).catch(() => {});
  res.json({ token: sign(u), user: stats(u) });
}));
app.get('/api/me', auth(async (req, res) => res.json({ user: stats(req.user) })));
app.post('/api/avatar', auth(async (req, res) => {
  const a = Number(req.body && req.body.avatar);
  if (!Number.isInteger(a) || !Rank.AVATARS[a]) return res.status(400).json({ error: 'Unknown avatar.' });
  const r = await db.query('UPDATE users SET avatar = $1 WHERE id = $2 RETURNING *', [a, req.user.id]);
  const s = userSock.get(req.user.id);
  if (s && s.user) { s.user.avatar = a; touch(s.hall); }
  res.json({ user: stats(r.rows[0]) });
}));
app.post('/api/nickname', auth(async (req, res) => {
  const u = req.user;
  if (isMuted(u)) return res.status(400).json({ error: 'You cannot change your nickname while muted.' });
  const nick = cleanNick(req.body && req.body.nickname);
  if (nick) {
    const bad = await checkNick(nick, u);
    if (bad) return res.status(400).json({ error: bad });
  }
  const r = await db.query('UPDATE users SET nickname = $1 WHERE id = $2 RETURNING *', [nick || null, u.id]);
  liveName(r.rows[0]);
  if ((u.nickname || '') !== nick) await logAction('(self)', u.username, 'nickname', nick || '(removed)');
  res.json({ user: stats(r.rows[0]) });
}));
app.post('/api/username', auth(async (req, res) => {
  const { username, password } = req.body || {}, u = req.user;
  if (typeof username !== 'string' || !NAME_RE.test(username)) return res.status(400).json({ error: NAME_ERR });
  if (typeof password !== 'string' || !(await bcrypt.compare(password, u.pass_hash))) return res.status(400).json({ error: 'Your password is wrong.' });
  if (username === u.username) return res.status(400).json({ error: 'That is already your username.' });
  if (isOwner(u) && !ADMIN_USERS.includes(String(u.id))) {
    return res.status(400).json({ error: 'Site owner: set ADMIN_USERS to your player number (' + u.id + ') first, then try again.' });
  }
  const caseOnly = username.toLowerCase() === u.username_lower;
  const next = nextRename(u);
  if (!caseOnly && !POWER[u.role] && next && next > new Date()) {
    return res.status(400).json({ error: 'You can change your username again on ' + next.toUTCString().slice(0, 16) + '.' });
  }
  const r = await renameUser(u, username, !caseOnly);
  if (!r) return res.status(409).json({ error: 'That username is taken.' });
  liveName(r);
  await logAction('(self)', username, 'username change', 'was ' + u.username);
  res.json({ user: stats(r) });
}));
app.post('/api/password', auth(async (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 100) return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  if (typeof oldPassword !== 'string' || !(await bcrypt.compare(oldPassword, req.user.pass_hash))) return res.status(400).json({ error: 'Your current password is wrong.' });
  await db.query('UPDATE users SET pass_hash = $1 WHERE id = $2', [await bcrypt.hash(newPassword, 10), req.user.id]);
  res.json({ ok: true });
}));
app.get('/api/top', wrap(async (req, res) => {
  const by = ['rating', 'wins', 'streak'].includes(req.query.by) ? req.query.by : 'rating';
  const c = topCache[by];
  if (c && Date.now() - c.at < 30000) return res.json({ by, minGames: TOP_MIN_GAMES, players: c.rows });
  const order = { rating: 'rating DESC, wins DESC', wins: 'wins DESC, rating DESC', streak: 'best_streak DESC, rating DESC' }[by];
  const where = by === 'rating' ? 'AND wins + losses >= ' + TOP_MIN_GAMES : 'AND wins > 0';
  const r = await db.query(`SELECT * FROM users WHERE (banned_until IS NULL OR banned_until < now()) ${where} ORDER BY ${order}, id LIMIT 100`);
  const rows = r.rows.map(stats);
  topCache[by] = { at: Date.now(), rows };
  res.json({ by, minGames: TOP_MIN_GAMES, players: rows });
}));
function matchRow(x, uid) {
  const won = x.winner_id === uid;
  return { date: x.created_at, mode: x.mode, won,
    opponent: won ? (x.l_nick || x.l_user || x.loser_name) : (x.w_nick || x.w_user || x.winner_name),
    opponentUser: won ? (x.l_user || x.loser_name) : (x.w_user || x.winner_name),
    opponentId: won ? x.loser_id : x.winner_id,
    delta: won ? x.delta : -x.ldelta, reason: x.reason || '' };
}
const MATCH_SQL = `SELECT m.*, wu.username AS w_user, wu.nickname AS w_nick, lu.username AS l_user, lu.nickname AS l_nick
    FROM matches m LEFT JOIN users wu ON wu.id = m.winner_id LEFT JOIN users lu ON lu.id = m.loser_id
    WHERE m.winner_id = $1 OR m.loser_id = $1 ORDER BY m.id DESC LIMIT `;
app.get('/api/profile/:key', wrap(async (req, res) => {
  const u = await findByKey(req.params.key);
  if (!u) return res.status(404).json({ error: 'Player not found.' });
  let rank = 0;
  if (u.wins + u.losses >= TOP_MIN_GAMES && !isBanned(u)) {
    const r = await db.query('SELECT count(*) AS n FROM users WHERE wins + losses >= $1 AND rating > $2 AND (banned_until IS NULL OR banned_until < now())', [TOP_MIN_GAMES, u.rating]);
    rank = Number(r.rows[0].n) + 1;
  }
  const m = await db.query(MATCH_SQL + '100', [u.id]);
  const md = await db.query('SELECT mode, count(*) FILTER (WHERE winner_id = $1) AS w, count(*) FILTER (WHERE loser_id = $1) AS l FROM matches WHERE winner_id = $1 OR loser_id = $1 GROUP BY mode', [u.id]);
  res.json({ profile: Object.assign(stats(u), {
    rank, minGames: TOP_MIN_GAMES, banned: isBanned(u), lastSeen: u.last_seen,
    status: userSock.has(u.id) ? statusOf(u.id) : 'offline',
    modes: md.rows.map((x) => ({ mode: x.mode, wins: Number(x.w), losses: Number(x.l) })),
    recent: m.rows.map((x) => matchRow(x, u.id))
  }) });
}));

// ---------- Staff actions (shared by the in-game Staff panel and the forum Mod MCP) ----------
// me = { id, username, role, owner }. Returns { status, body }.
const MOD_ACTIONS = ['warn', 'mute', 'unmute', 'kick', 'resetnick', 'note'];
async function staffAction(me, b) {
  b = b || {};
  const act = String(b.action || ''), reason = String(b.reason || '').trim().slice(0, 200);
  const fail = (status, error) => ({ status, body: { error } });
  if (me.role !== 'admin' && !MOD_ACTIONS.includes(act)) return fail(403, 'Only admins can do that.');
  const tid = Number(b.id);
  const u = Number.isInteger(tid) && tid > 0 ? await getUser(tid) : await findUser(b.name);
  if (!u) return fail(404, 'Player not found.');
  if (act === 'note') {
    if (!reason) return fail(400, 'Type the note first.');
    await logAction(me.username, u.username, 'note', reason);
    return { status: 200, body: { msg: 'Note saved.' } };
  }
  if (u.id === me.id) return fail(400, 'You cannot use this on yourself.');
  if (isOwner(u) || (!me.owner && (POWER[u.role] || 0) >= POWER[me.role])) return fail(403, 'You cannot act on ' + u.username + '.');
  const mins = Math.max(0, Math.min(525600, Math.round(Number(b.minutes) || 0))), s = userSock.get(u.id);
  let msg = '', extra = '';
  switch (act) {
    case 'warn':
      send(s, { type: 'notice', kind: 'foul', text: 'Warning from staff: ' + (reason || 'please follow the rules.') });
      msg = s ? 'Warning sent.' : 'Warning logged (the player is offline).'; break;
    case 'mute': {
      const m = mins || 10, until = new Date(Date.now() + m * 60000);
      await db.query('UPDATE users SET muted_until = $1 WHERE id = $2', [until, u.id]);
      if (s && s.user) s.user.mutedUntil = until.getTime();
      send(s, { type: 'notice', kind: 'foul', text: 'You have been muted for ' + m + ' minutes' + (reason ? ': ' + reason : '.') });
      msg = 'Muted for ' + m + ' minutes.'; break;
    }
    case 'unmute':
      await db.query('UPDATE users SET muted_until = NULL WHERE id = $1', [u.id]);
      if (s && s.user) s.user.mutedUntil = 0;
      send(s, { type: 'notice', kind: 'good', text: 'You can chat again.' });
      msg = 'Unmuted.'; break;
    case 'kick':
      if (!s) return fail(400, u.username + ' is not online.');
      removeUser(u.id, 'You were kicked by staff' + (reason ? ': ' + reason : '.'));
      msg = 'Kicked.'; break;
    case 'resetnick': {
      const r = await db.query('UPDATE users SET nickname = NULL WHERE id = $1 RETURNING *', [u.id]);
      liveName(r.rows[0]);
      send(s, { type: 'refresh', text: 'Staff removed your nickname' + (reason ? ': ' + reason : '.') });
      extra = 'was ' + (u.nickname || '(none)');
      msg = 'Nickname removed.'; break;
    }
    case 'rename': {
      const nn = String(b.newName || '').trim();
      if (!NAME_RE.test(nn)) return fail(400, NAME_ERR);
      const r = await renameUser(u, nn, false);
      if (!r) return fail(409, 'That username is taken.');
      liveName(r);
      send(s, { type: 'refresh', text: 'Staff changed your username to ' + nn + '. Use it next time you log in.' });
      extra = u.username + ' -> ' + nn;
      msg = 'Username changed to ' + nn + '.'; break;
    }
    case 'ban': {
      const until = mins ? new Date(Date.now() + mins * 60000) : new Date('9999-12-31T00:00:00Z');
      await db.query('UPDATE users SET banned_until = $1, ban_reason = $2 WHERE id = $3', [until, reason || null, u.id]);
      removeUser(u.id, 'Your account has been banned ' + banText(until, reason));
      msg = 'Banned ' + (mins ? 'for ' + mins + ' minutes.' : 'permanently.'); topReset(); break;
    }
    case 'unban':
      await db.query('UPDATE users SET banned_until = NULL, ban_reason = NULL WHERE id = $1', [u.id]);
      msg = 'Unbanned.'; topReset(); break;
    case 'setrole': {
      const role = ['user', 'mod', 'admin'].includes(b.role) ? b.role : 'user';
      if (role === 'admin' && !me.owner) return fail(403, 'Only site owners can make admins.');
      await db.query('UPDATE users SET role = $1 WHERE id = $2', [role, u.id]);
      if (s && s.user) { s.user.role = role; touch(s.hall); send(s, { type: 'refresh', text: 'Your role is now: ' + role }); }
      if (s && role === 'user' && s.hall === STAFF_ROOM && !userTable.has(u.id)) { leaveHall(s); send(s, { type: 'exited' }); }
      msg = 'Role set to ' + role + '.'; break;
    }
    case 'resetstats':
      await db.query('UPDATE users SET wins = 0, losses = 0, rating = $1, streak = 0, best_streak = 0 WHERE id = $2', [START_RATING, u.id]);
      if (s && s.user) { Object.assign(s.user, { wins: 0, losses: 0, rating: START_RATING }); touch(s.hall); send(s, { type: 'refresh', text: 'Your stats were reset by staff.' }); }
      msg = 'Stats reset.'; topReset(); break;
    default: return fail(400, 'Unknown action.');
  }
  const detail = [(act === 'mute' || act === 'ban') ? (mins ? mins + ' min' : (act === 'ban' ? 'permanent' : '10 min')) : '', act === 'setrole' ? b.role : '', extra, reason].filter(Boolean).join(' | ');
  await logAction(me.username, u.username, act, detail);
  return { status: 200, body: { msg } };
}
function onlineList(adm) {
  const list = [];
  userSock.forEach((s) => {
    if (!s.user) return;
    const u = s.user;
    list.push({ id: u.id, name: u.name, username: u.username, role: u.role, room: s.hall, status: statusOf(u.id), avatar: u.avatar,
      rating: u.rating, stars: Rank.stars(u.wins, u.losses, u.rating), muted: u.mutedUntil > Date.now(), since: s.since || 0,
      ip: adm ? (s.ip || '') : undefined });
  });
  list.sort((a, b) => a.username.localeCompare(b.username));
  return list;
}
function announce(from, fromId, role, text) {
  const out = JSON.stringify({ type: 'chat', scope: 'all', ann: true, from, fromId: fromId || 0, role, text });
  wss.clients.forEach((c) => { if (c.user && c.readyState === 1) c.send(out); });
  logChat('announce', 0, null, fromId || null, from, null, null, text);
}

// ---------- In-game Staff panel API ----------
app.get('/api/admin/online', staff(async (req, res) => res.json({ users: onlineList(req.user.role === 'admin') })));
app.get('/api/admin/user/:name', staff(async (req, res) => {
  const u = await findUser(req.params.name);
  if (!u) return res.status(404).json({ error: 'Player not found.' });
  const s = userSock.get(u.id);
  res.json({ user: Object.assign(stats(u), {
    bannedUntil: isBanned(u) ? u.banned_until : null, banReason: u.ban_reason,
    mutedUntil: isMuted(u) ? u.muted_until : null,
    lastSeen: u.last_seen, online: !!s, room: s ? s.hall : 0, protected: isOwner(u)
  }) });
}));
app.get('/api/admin/log', staff(async (req, res) => {
  res.json({ log: (await db.query('SELECT * FROM mod_log ORDER BY id DESC LIMIT 100')).rows });
}));
app.get('/api/admin/bans', staff(async (req, res) => {
  res.json({ bans: (await db.query('SELECT id, username, nickname, banned_until, ban_reason FROM users WHERE banned_until > now() ORDER BY banned_until')).rows });
}, 2));
app.get('/api/admin/chatlog', staff(async (req, res) => {
  const r = await chatLogQuery(req.query, true);
  res.status(r.status).json(r.body);
}, 2));
app.post('/api/admin/broadcast', staff(async (req, res) => {
  const text = String((req.body && req.body.text) || '').trim().slice(0, 300);
  if (!text) return res.status(400).json({ error: 'Type a message.' });
  announce(disp(req.user), req.user.id, req.user.role, text);
  await logAction(req.user.username, null, 'announce', text);
  res.json({ msg: 'Announcement sent.' });
}, 2));
app.post('/api/admin/action', staff(async (req, res) => {
  const me = { id: req.user.id, username: req.user.username, role: req.user.role, owner: isOwner(req.user) };
  const r = await staffAction(me, req.body);
  res.status(r.status).json(r.body);
}));

// ---------- Forum Mod MCP API (forum page only) ----------
app.get('/api/mcp/overview', mcp(async (req, res) => {
  const adm = req.staff.role === 'admin';
  const c = (await db.query(`SELECT (SELECT count(*) FROM users) AS users,
    (SELECT count(*) FROM users WHERE created_at > now() - interval '24 hours') AS new24,
    (SELECT count(*) FROM matches WHERE created_at > now() - interval '24 hours') AS games24,
    (SELECT count(*) FROM users WHERE banned_until > now()) AS bans,
    (SELECT count(*) FROM users WHERE muted_until > now()) AS mutes,
    (SELECT count(*) FROM chat_log WHERE created_at > now() - interval '24 hours') AS chat24,
    pg_database_size(current_database()) AS dbsize`)).rows[0];
  let playing = 0, waiting = 0;
  tables.forEach((t) => { if (t.phase === 'playing') playing++; else if (t.phase === 'waiting') waiting++; });
  const [log, signups] = await Promise.all([
    db.query('SELECT * FROM mod_log ORDER BY id DESC LIMIT 8'),
    db.query('SELECT id, username, nickname, avatar, created_at, reg_ip FROM users ORDER BY id DESC LIMIT 8')
  ]);
  res.json({ staff: { name: req.staff.display, role: req.staff.role, owner: req.staff.owner },
    online: userSock.size, rooms: roomCounts(), roomCount: ROOM_COUNT, staffRoom: STAFF_ROOM, playing, waiting,
    users: Number(c.users), new24: Number(c.new24), games24: Number(c.games24), bans: Number(c.bans), mutes: Number(c.mutes), chat24: Number(c.chat24),
    server: { uptime: Math.round(process.uptime()), mem: process.memoryUsage().rss, load: os.loadavg()[0], cpus: os.cpus().length, freemem: os.freemem(), totalmem: os.totalmem(), db: Number(c.dbsize) },
    recent: log.rows,
    signups: signups.rows.map((u) => ({ id: u.id, username: u.username, nickname: u.nickname || '', avatar: u.avatar, created: u.created_at, ip: adm ? (u.reg_ip || '') : undefined, online: userSock.has(u.id) }))
  });
}));
app.get('/api/mcp/online', mcp(async (req, res) => res.json({ users: onlineList(req.staff.role === 'admin') })));
app.get('/api/mcp/tables', mcp(async (req, res) => {
  const list = [];
  tables.forEach((t) => {
    list.push({ id: t.id, room: t.hall, mode: t.opts.mode, phase: t.phase, watchers: t.watchers.size, started: t.started || 0, shots: t.shots || 0,
      spectators: !!t.opts.spectators, score: t.state && t.state.score ? t.state.score : null, cur: t.state ? t.state.cur : 0,
      players: t.players.map((p) => ({ id: p.id, name: p.name, bot: !!p.bot, online: !!p.bot || !!p.ws })) });
  });
  list.sort((a, b) => a.room - b.room || a.id - b.id);
  res.json({ tables: list });
}));
app.get('/api/mcp/search', mcp(async (req, res) => {
  const q = String(req.query.q || '').trim().replace(/^[#@]/, '').slice(0, 60), adm = req.staff.role === 'admin';
  if (!q) return res.json({ users: [] });
  let r;
  if (adm && /^[0-9a-f.:]{3,}$/i.test(q) && /[.:]/.test(q)) {
    r = await db.query('SELECT * FROM users WHERE last_ip = $1 OR reg_ip = $1 ORDER BY last_seen DESC NULLS LAST LIMIT 40', [q]);
  } else {
    r = await db.query(`SELECT * FROM users WHERE username_lower LIKE $1 OR lower(coalesce(nickname, '')) LIKE $1 OR id::text = $2
      ORDER BY (username_lower = $3) DESC, last_seen DESC NULLS LAST LIMIT 40`, ['%' + like(q.toLowerCase()) + '%', q, q.toLowerCase()]);
  }
  res.json({ users: r.rows.map((u) => ({ id: u.id, username: u.username, nickname: u.nickname || '', avatar: u.avatar, role: u.role, rating: u.rating,
    games: u.wins + u.losses, stars: Rank.stars(u.wins, u.losses, u.rating), banned: isBanned(u), muted: isMuted(u),
    online: userSock.has(u.id), lastSeen: u.last_seen, created: u.created_at })) });
}));
app.get('/api/mcp/user/:key', mcp(async (req, res) => {
  const u = await findByKey(req.params.key);
  if (!u) return res.status(404).json({ error: 'Player not found.' });
  const adm = req.staff.role === 'admin', s = userSock.get(u.id), ips = [...new Set([u.last_ip, u.reg_ip].filter(Boolean))];
  const [m, chat, log, linked] = await Promise.all([
    db.query(MATCH_SQL + '15', [u.id]),
    db.query(`SELECT c.*, tu.username AS t_user, tu.nickname AS t_nick FROM chat_log c LEFT JOIN users tu ON tu.id = c.to_id
      WHERE (c.from_id = $1 OR c.to_id = $1)` + (adm ? '' : " AND c.kind <> 'whisper'") + ' ORDER BY c.id DESC LIMIT 40', [u.id]),
    db.query('SELECT * FROM mod_log WHERE lower(target) = lower($1) ORDER BY id DESC LIMIT 60', [u.username]),
    ips.length ? db.query('SELECT id, username, nickname, banned_until, last_seen FROM users WHERE id <> $1 AND (last_ip = ANY($2) OR reg_ip = ANY($2)) ORDER BY last_seen DESC NULLS LAST LIMIT 20', [u.id, ips]) : Promise.resolve({ rows: [] })
  ]);
  res.json({
    user: Object.assign(stats(u), {
      bannedUntil: isBanned(u) ? u.banned_until : null, banReason: u.ban_reason, mutedUntil: isMuted(u) ? u.muted_until : null,
      lastSeen: u.last_seen, online: !!s, room: s ? s.hall : 0, status: s ? statusOf(u.id) : 'offline', protected: isOwner(u),
      regIp: adm ? (u.reg_ip || '') : undefined, lastIp: adm ? (u.last_ip || '') : undefined
    }),
    matches: m.rows.map((x) => matchRow(x, u.id)),
    chat: chat.rows.map((x) => ({ when: x.created_at, kind: x.kind, room: x.room, mine: x.from_id === u.id, from: x.from_name, to: x.t_nick || x.t_user || x.to_name || '', text: x.text })),
    log: log.rows,
    linked: linked.rows.map((x) => ({ id: x.id, username: x.username, nickname: x.nickname || '', banned: isBanned(x), lastSeen: x.last_seen }))
  });
}));
app.post('/api/mcp/action', mcp(async (req, res) => {
  const r = await staffAction(req.staff, req.body);
  res.status(r.status).json(r.body);
}));
app.get('/api/mcp/chatlog', mcp(async (req, res) => {
  const r = await chatLogQuery(req.query, req.staff.role === 'admin');
  res.status(r.status).json(r.body);
}));
app.get('/api/mcp/modlog', mcp(async (req, res) => {
  const q = req.query || {}, where = [], args = [];
  const add = (sql, v) => { args.push(v); where.push(sql.replace('?', '$' + args.length)); };
  if (q.staff) add('staff ILIKE ?', '%' + like(q.staff) + '%');
  if (q.target) add('target ILIKE ?', '%' + like(q.target) + '%');
  if (q.action) add('action = ?', String(q.action).slice(0, 40));
  const before = Number(q.before);
  if (Number.isInteger(before) && before > 0) add('id < ?', before);
  const r = await db.query('SELECT * FROM mod_log' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id DESC LIMIT 100', args);
  res.json({ rows: r.rows });
}));
app.get('/api/mcp/bans', mcp(async (req, res) => {
  res.json({ bans: (await db.query('SELECT id, username, nickname, banned_until, ban_reason FROM users WHERE banned_until > now() ORDER BY banned_until')).rows });
}));
app.post('/api/mcp/table/close', mcp(async (req, res) => {
  const t = tables.get(Number(req.body && req.body.table));
  if (!t) return res.status(404).json({ error: 'That table has already closed.' });
  const reason = String((req.body && req.body.reason) || '').trim().slice(0, 200);
  const who = t.players.map((p) => p.name).join(' vs ');
  closeTable(t, 'This table was closed by staff' + (reason ? ': ' + reason : '.') + ' No rating was changed.');
  await logAction(req.staff.username, null, 'close table', 'Table ' + t.id + ' (' + who + ')' + (reason ? ' | ' + reason : ''));
  res.json({ msg: 'Table closed.' });
}));
app.post('/api/mcp/room/clear', mcp(async (req, res) => {
  const room = Number(req.body && req.body.room);
  if (!((room >= 1 && room <= ROOM_COUNT) || room === STAFF_ROOM)) return res.status(400).json({ error: 'Unknown room.' });
  await clearRoom(room, 'staff', req.staff.username);
  res.json({ msg: 'Chat cleared in ' + roomLabel(room) + '.' });
}));
app.post('/api/mcp/broadcast', mcp(async (req, res) => {
  const text = String((req.body && req.body.text) || '').trim().slice(0, 300);
  if (!text) return res.status(400).json({ error: 'Type a message.' });
  announce(req.staff.display, 0, 'admin', text);
  await logAction(req.staff.username, null, 'announce', text);
  res.json({ msg: 'Announcement sent to ' + userSock.size + ' player(s) online.' });
}, 2));

// ---------- Rooms, tables and games ----------
const server = http.createServer(app);
// Game messages are compressed (shots, lobby updates, chat), so they are smaller and arrive faster
const wss = new WebSocketServer({ server, maxPayload: 8192,
  perMessageDeflate: { threshold: 512, zlibDeflateOptions: { level: 3 }, serverNoContextTakeover: true, clientNoContextTakeover: true } });
function send(ws, m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
function err(ws, text) { send(ws, { type: 'error', error: text }); }
function statusOf(uid) {
  const t = tables.get(userTable.get(uid));
  if (!t) return 'online';
  return t.phase === 'waiting' ? 'waiting' : 'playing';
}
function roomCounts() { const c = []; for (let i = 1; i <= STAFF_ROOM; i++) c.push(halls[i].size); return c; }
function tableInfo(t) {
  return { id: t.id, opts: t.opts, phase: t.phase, watchers: t.watchers.size,
    players: t.players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, bot: !!p.bot })) };
}
function lobbySnapshot(h) {
  const players = [], list = [];
  halls[h].forEach((ws) => {
    if (ws.user) players.push({ id: ws.user.id, name: ws.user.name, username: ws.user.username, avatar: ws.user.avatar, role: ws.user.role, rating: ws.user.rating,
      stars: Rank.stars(ws.user.wins, ws.user.losses, ws.user.rating), status: statusOf(ws.user.id) });
  });
  players.sort((a, b) => b.stars - a.stars || b.rating - a.rating);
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
async function sendHistory(ws, room) {
  try {
    const r = await db.query(`SELECT c.from_id, c.from_name, c.role, c.text, u.username, u.nickname FROM chat_messages c
      LEFT JOIN users u ON u.id = c.from_id WHERE c.room = $1 ORDER BY c.id DESC LIMIT $2`, [room, CHAT_HISTORY]);
    if (ws.hall !== room) return;
    send(ws, { type: 'history', room, msgs: r.rows.reverse().map((x) => ({
      from: x.nickname || x.username || x.from_name, fromId: x.from_id || 0, role: x.role, text: x.text })) });
  } catch (e) { console.error('Loading chat failed:', e.message); }
}
function saveChat(room, fromId, from, role, text) {
  db.query('INSERT INTO chat_messages (room, from_id, from_name, role, text) VALUES ($1, $2, $3, $4, $5)', [room, fromId, from, role, text])
    .then(() => db.query('DELETE FROM chat_messages WHERE room = $1 AND id <= (SELECT id FROM chat_messages WHERE room = $1 ORDER BY id DESC OFFSET $2 LIMIT 1)', [room, CHAT_KEEP]))
    .catch((e) => console.error('Saving chat failed:', e.message));
}
async function clearRoom(room, byName, logName) {
  await db.query('DELETE FROM chat_messages WHERE room = $1', [room]);
  const s = JSON.stringify({ type: 'clearchat', room, by: byName });
  halls[room].forEach((c) => { if (c.readyState === 1) c.send(s); });
  await logAction(logName, null, 'clear chat', 'Room ' + room);
}
async function clearChat(ws) {
  if (!POWER[ws.user.role]) return err(ws, 'Only staff can use /clear.');
  if (!ws.hall) return;
  return clearRoom(ws.hall, ws.user.name, ws.user.username);
}
function stopWatching(ws) {
  if (!ws.watching) return;
  const t = tables.get(ws.watching);
  ws.watching = 0;
  if (t) { t.watchers.delete(ws); touch(t.hall); }
}
function leaveHall(ws) { stopWatching(ws); if (!ws.hall) return; halls[ws.hall].delete(ws); touch(ws.hall); ws.hall = 0; }
function enterHall(ws, h) {
  if (!((h >= 1 && h <= ROOM_COUNT) || h === STAFF_ROOM)) return err(ws, 'Unknown room.');
  if (h === STAFF_ROOM && !POWER[ws.user.role]) return err(ws, 'Only staff can enter the Moderator Room.');
  if (ws.hall === h) { send(ws, { type: 'entered', room: h }); send(ws, lobbySnapshot(h)); return sendHistory(ws, h); }
  if (userTable.has(ws.user.id)) return err(ws, 'Leave your table first.');
  if (halls[h].size >= ROOM_LIMIT && !POWER[ws.user.role]) return err(ws, 'That room is full (' + ROOM_LIMIT + ' players). Try another one.');
  leaveHall(ws);
  ws.hall = h; halls[h].add(ws);
  send(ws, { type: 'entered', room: h });
  send(ws, lobbySnapshot(h));
  touch(h);
  return sendHistory(ws, h);
}
function online(t) { return t.players.map((p) => !!p.bot || !!p.ws); }
function names(t) { return t.players.map((p) => p.name); }
function turnMs() { return SHOT_SECONDS * 1000; }
function broadcastTable(t, m) {
  const s = JSON.stringify(m);
  t.players.forEach((p) => { if (p.ws && p.ws.readyState === 1) p.ws.send(s); });
  t.watchers.forEach((w) => { if (w.readyState === 1) w.send(s); });
}
function startMsg(t, idx) {
  return { type: 'start', table: t.id, room: t.hall, you: idx, opts: t.opts,
    players: t.players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, role: p.role, cue: p.cue, rating: p.rating,
      stars: p.bot ? 2 : Rank.stars(p.wins, p.losses, p.rating), online: !!p.bot || !!p.ws, bot: !!p.bot })),
    state: t.state, turnEndsIn: Math.max(0, t.turnDeadline - Date.now()) };
}
function seat(u, ws) {
  return { id: u.id, name: disp(u), username: u.username, avatar: u.avatar, role: u.role, wins: u.wins, losses: u.losses, rating: u.rating, cue: 'basic', ws, dcTimer: null };
}
function botSeat(level) {
  return { id: -1, name: 'Computer (' + level[0].toUpperCase() + level.slice(1) + ')', username: '', avatar: 8, role: 'user', wins: 0, losses: 0, rating: 0, cue: 'basic', ws: null, dcTimer: null, bot: level };
}
function cleanOpts(o) {
  o = o && typeof o === 'object' ? o : {};
  return { mode: GAME_MODES.includes(o.mode) ? o.mode : '8ball', guide: o.guide !== false, spin: o.spin !== false,
    spectators: o.spectators !== false, timer: SHOT_SECONDS, bot: BOT_LEVELS.includes(o.bot) ? o.bot : '' };
}
function newTable(hall, opts, players) {
  const t = { id: nextTableId++, hall, opts, phase: 'waiting', state: null, timer: null, botTimer: null, turnDeadline: 0, animUntil: 0, watchers: new Set(), players, started: 0, shots: 0 };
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
// Staff closed the table: everyone is sent back to the lobby and no rating changes
function closeTable(t, text) {
  const note = JSON.stringify({ type: 'notice', kind: 'foul', text }), left = JSON.stringify({ type: 'left' });
  t.phase = 'over';
  t.players.forEach((p) => { if (p.ws && p.ws.readyState === 1) { p.ws.send(note); p.ws.send(left); } });
  t.watchers.forEach((w) => { if (w.readyState === 1) { w.send(note); w.send(left); } });
  deleteTable(t);
}
function setTurnTimer(t, delay) {
  clearTimeout(t.timer);
  t.turnDeadline = Date.now() + delay;
  t.timer = setTimeout(() => {
    if (t.phase !== 'playing') return;
    const msg = Pool.timeoutFoul(t.state, names(t));
    setTurnTimer(t, turnMs());
    broadcastTable(t, { type: 'state', state: t.state, msg, kind: 'foul', turnEndsIn: turnMs() });
    scheduleBot(t, 1500);
  }, delay);
}
function startTable(t) {
  t.state = Pool.newGame(t.opts.mode);
  t.phase = 'playing';
  t.started = Date.now();
  setTurnTimer(t, turnMs() + 3000);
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
  t.shots = (t.shots || 0) + 1;
  const animMs = Math.round(res.frames.length * 1000 / Pool.PLAYBACK_FPS);
  t.animUntil = Date.now() + animMs;
  const over = t.state.phase === 'over', next = animMs + turnMs() + 1000;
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
function setLive(u) {
  const s = u && userSock.get(u.id);
  if (s && s.user) { Object.assign(s.user, { wins: u.wins, losses: u.losses, rating: u.rating }); touch(s.hall); }
}
async function finishGame(t, winner, reason) {
  if (t.phase !== 'playing') return;
  t.phase = 'over';
  clearTimeout(t.timer); clearTimeout(t.botTimer);
  const w = t.players[winner], l = t.players[1 - winner], vsBot = !!(w.bot || l.bot);
  let matchId = 0, dW = 0, dL = 0;
  if (!vsBot) {
    try {
      const [wu, lu] = await Promise.all([getUser(w.id), getUser(l.id)]);
      const exp = 1 / (1 + Math.pow(10, (lu.rating - wu.rating) / 400));
      dW = Math.max(1, Math.round((wu.wins + wu.losses < 30 ? K_NEW : K_NORMAL) * (1 - exp)));
      dL = Math.max(1, Math.round((lu.wins + lu.losses < 30 ? K_NEW : K_NORMAL) * (1 - exp)));
      const a = await db.query('UPDATE users SET wins = wins + 1, rating = rating + $1, streak = streak + 1, best_streak = GREATEST(best_streak, streak + 1) WHERE id = $2 RETURNING *', [dW, w.id]);
      const b = await db.query('UPDATE users SET losses = losses + 1, rating = GREATEST(100, rating - $1), streak = 0 WHERE id = $2 RETURNING *', [dL, l.id]);
      setLive(a.rows[0]); setLive(b.rows[0]);
      const r = await db.query('INSERT INTO matches (room, winner_id, loser_id, winner_name, loser_name, mode, reason, delta, ldelta) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id',
        [t.hall, w.id, l.id, w.username || w.name, l.username || l.name, t.opts.mode, String(reason || '').slice(0, 200), dW, dL]);
      matchId = r.rows[0].id;
      after.set(matchId, { ids: [w.id, l.id], want: new Set(), opts: t.opts, hall: t.hall, at: Date.now() });
      topReset();
    } catch (e) { console.error('Saving the result failed:', e.message); }
  }
  broadcastTable(t, { type: 'over', winner, reason, match: matchId, vsBot, delta: [winner === 0 ? dW : -dL, winner === 1 ? dW : -dL] });
  deleteTable(t);
}
function removeUser(id, reason) {
  const t = tables.get(userTable.get(id));
  if (t) {
    const idx = t.players.findIndex((p) => p.id === id);
    if (t.phase === 'playing') finishGame(t, 1 - idx, t.players[idx].name + ' was removed by staff.').catch((e) => console.error(e));
    else deleteTable(t);
  }
  const s = userSock.get(id);
  if (s) { send(s, { type: 'removed', text: reason }); setTimeout(() => { try { s.close(); } catch (e) { /* ignore */ } }, 300); }
}
function attach(t, ws) {
  const p = t.players.find((x) => x.id === ws.user.id);
  if (!p) return;
  if (p.ws && p.ws !== ws) send(p.ws, { type: 'kicked' });
  p.ws = ws;
  clearTimeout(p.dcTimer); p.dcTimer = null;
  if (t.phase === 'waiting') send(ws, { type: 'waiting', table: t.id, opts: t.opts, room: t.hall });
  else if (t.phase === 'playing') { send(ws, startMsg(t, t.players.indexOf(p))); broadcastTable(t, { type: 'presence', online: online(t) }); }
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
    if (hu) Object.assign(t.players[0], { name: disp(hu), username: hu.username, avatar: hu.avatar, role: hu.role, wins: hu.wins, losses: hu.losses, rating: hu.rating });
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
  if (!t.opts.spectators && POWER[ws.user.role] < 1) return err(ws, 'This table does not allow spectators.');
  if (userTable.has(ws.user.id)) return err(ws, 'Leave your own table first.');
  stopWatching(ws);
  ws.watching = t.id;
  t.watchers.add(ws);
  send(ws, startMsg(t, -1));
  touch(t.hall);
}
// Mute and spam check shared by room chat, table chat and whispers. Returns an error message or null.
function chatBlock(ws) {
  if (ws.user.mutedUntil > Date.now()) return 'You are muted for ' + Math.ceil((ws.user.mutedUntil - Date.now()) / 60000) + ' more minute(s).';
  const now = Date.now();
  ws.chatTimes = (ws.chatTimes || []).filter((x) => now - x < 10000);
  if (ws.chatTimes.length >= 5) return 'Slow down: 5 messages every 10 seconds.';
  ws.chatTimes.push(now);
  return null;
}
function cleanText(t) { return String(t || '').replace(/\s+/g, ' ').trim().slice(0, 200); }
function chat(ws, m, t) {
  const text = cleanText(m.text);
  if (!text) return;
  if (/^\/clear\b/i.test(text)) return clearChat(ws);
  const block = chatBlock(ws);
  if (block) return err(ws, block);
  const base = { type: 'chat', from: ws.user.name, fromId: ws.user.id, role: ws.user.role, text };
  const table = t || tables.get(ws.watching);
  if (m.scope === 'table' && table && table.phase === 'playing') {
    logChat('table', table.hall, table.id, ws.user.id, ws.user.name, null, null, text);
    return broadcastTable(table, Object.assign({ scope: 'table' }, base));
  }
  if (!ws.hall) return;
  const s = JSON.stringify(Object.assign({ scope: 'lobby' }, base));
  halls[ws.hall].forEach((c) => { if (c.readyState === 1) c.send(s); });
  saveChat(ws.hall, ws.user.id, ws.user.name, ws.user.role, text);
  logChat('room', ws.hall, null, ws.user.id, ws.user.name, null, null, text);
}
// Whisper: a private message to one online player
function whisper(ws, m) {
  const text = cleanText(m.text);
  if (!text) return;
  const target = userSock.get(Number(m.toId));
  if (!target || !target.user || target.readyState !== 1) return err(ws, 'That player is not online any more.');
  if (target.user.id === ws.user.id) return err(ws, 'You cannot whisper to yourself.');
  const block = chatBlock(ws);
  if (block) return err(ws, block);
  send(target, { type: 'whisper', dir: 'in', fromId: ws.user.id, from: ws.user.name, role: ws.user.role, text });
  send(ws, { type: 'whisper', dir: 'out', toId: target.user.id, to: target.user.name, text });
  logChat('whisper', ws.hall || 0, null, ws.user.id, ws.user.name, target.user.id, target.user.name, text);
}
async function rematch(ws, m) {
  const id = Number(m.match), g = after.get(id), uid = ws.user.id;
  if (!g || !g.ids.includes(uid)) return err(ws, 'That rematch has expired.');
  if (userTable.has(uid)) return;
  g.want.add(uid);
  const otherId = g.ids[0] === uid ? g.ids[1] : g.ids[0];
  if (g.want.size < 2) return send(userSock.get(otherId), { type: 'rematchOffer', from: ws.user.name, match: id });
  after.delete(id);
  const [a, b] = await Promise.all([getUser(g.ids[0]), getUser(g.ids[1])]);
  const sa = a && userSock.get(a.id), sb = b && userSock.get(b.id);
  if (!sa || !sb || userTable.has(a.id) || userTable.has(b.id)) return err(ws, 'Your opponent is no longer available.');
  [sa, sb].forEach((s) => {
    stopWatching(s);
    if (s.hall !== g.hall) { leaveHall(s); s.hall = g.hall; halls[g.hall].add(s); send(s, { type: 'entered', room: g.hall }); sendHistory(s, g.hall); }
  });
  const t = newTable(g.hall, g.opts, [seat(a, sa), seat(b, sb)]);
  t.players.forEach((p) => userTable.set(p.id, t.id));
  startTable(t);
}
async function invite(ws, m) {
  let target = null;
  const id = Number(m.toId);
  if (id) target = userSock.get(id) || null;
  else {
    const name = String(m.to || '').toLowerCase();
    userSock.forEach((s) => { if (s.user && (s.user.username.toLowerCase() === name || s.user.name.toLowerCase() === name)) target = s; });
  }
  if (!target || !target.user || target === ws) return err(ws, 'That player is not online.');
  if (!ws.hall || target.hall !== ws.hall) return err(ws, 'That player is in another room.');
  if (userTable.has(target.user.id)) return err(ws, target.user.name + ' is already at a table.');
  await createTable(ws, { opts: Object.assign({}, m.opts, { bot: '' }) });
  const t = tables.get(userTable.get(ws.user.id));
  if (t && t.phase === 'waiting') send(target, { type: 'invite', from: ws.user.name, fromId: ws.user.id, table: t.id, opts: t.opts });
}
setInterval(() => { const now = Date.now(); after.forEach((g, id) => { if (now - g.at > 900000) after.delete(id); }); }, 60000);

async function doAuth(ws, m) {
  const uid = verify(m.token), u = uid ? await getUser(uid) : null;
  if (!u) return send(ws, { type: 'autherror' });
  if (isBanned(u)) { send(ws, { type: 'removed', text: 'Your account is banned ' + banText(u.banned_until, u.ban_reason) }); return ws.close(); }
  const old = userSock.get(u.id);
  if (old && old !== ws) { send(old, { type: 'kicked' }); leaveHall(old); try { old.close(); } catch (e) { /* ignore */ } }
  ws.user = { id: u.id, name: disp(u), username: u.username, avatar: u.avatar, role: u.role, wins: u.wins, losses: u.losses, rating: u.rating,
    mutedUntil: u.muted_until ? new Date(u.muted_until).getTime() : 0 };
  ws.since = Date.now();
  userSock.set(u.id, ws);
  db.query('UPDATE users SET last_seen = now(), last_ip = COALESCE($2, last_ip) WHERE id = $1', [u.id, ws.ip || null]).catch(() => {});
  const t = tables.get(userTable.get(u.id));
  let h = 0;
  if (t) h = t.hall;
  else { const want = Number(m.room), isSt = !!POWER[u.role]; if (((want >= 1 && want <= ROOM_COUNT) || (want === STAFF_ROOM && isSt)) && (halls[want].size < ROOM_LIMIT || isSt)) h = want; }
  if (h) { ws.hall = h; halls[h].add(ws); touch(h); }
  send(ws, { type: 'authed', room: h, counts: roomCounts(), inTable: !!t });
  if (h) { send(ws, lobbySnapshot(h)); sendHistory(ws, h); }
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
    case 'whisper': return whisper(ws, m);
    case 'create': return createTable(ws, m);
    case 'sit': return sitTable(ws, m);
    case 'watch': return watchTable(ws, m);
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
  if (userSock.get(uid) === ws) { userSock.delete(uid); db.query('UPDATE users SET last_seen = now() WHERE id = $1', [uid]).catch(() => {}); }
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
wss.on('connection', (ws, req) => {
  ws.isAlive = true; ws.hall = 0; ws.watching = 0; ws.ip = ipOf(req);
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
  .then(() => { pruneChatLog(); server.listen(PORT, () => console.log('8 Ball Pool server running on port ' + PORT + ' (database: ' + (LOCAL_DB ? 'on this server' : 'remote') + ', forum MCP: ' + (MCP_SECRET.length >= 32 ? 'on' : 'off') + ')')); })
  .catch((e) => { console.error('Could not connect to the database. Check DATABASE_URL.', e.message); process.exit(1); });
