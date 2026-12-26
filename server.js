'use strict';
// 8Ballers.org game server: accounts, nicknames, ratings, rooms (+ staff-only Moderator Room), saved chat, whispers, chat log,
// player reports, closed accounts, warning ladder, tables, invites, computer player, and the forum Mod MCP (all staff tools live in the forum).
// MCP permissions: forum admins can do everything; each forum moderator gets the permissions an admin ticks for them (Staff page).
// In-game staff commands (/boot, /kick, /mute, /lock ...) for game moderators and admins. Every command is saved in the MCP Staff log.
// Room locks, room slow mode and timed room kicks can be set in game or in the MCP, and are saved so they survive restarts.
// Extra MCP pages (anti-cheat, scheduled announcements, staff list) are in mcp-extra.js. The game still runs if that file is missing.
// Player emails and "Forgot password or username?" are in email.js. The game still runs if that file is missing.
const path = require('path');
const http = require('http');
const os = require('os');
const fsp = require('fs').promises;
const net = require('net');
const crypto = require('crypto');
const { execSync } = require('child_process');
const express = require('express');
const { WebSocketServer } = require('ws');
const pg = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Pool = require('./game.js');
const Rank = require('./public/rank.js');
// Country flags. If country.js is missing, everything still works and no flags are shown.
let countryOf = () => '';
try { countryOf = require('./country.js').countryOf; } catch (e) { console.error('Country flags are off: ' + e.message.split('\n')[0]); }

// ---------- Settings you can change ----------
const START_RATING = 1000;
const K_NEW = 40, K_NORMAL = 24;
const TOP_MIN_GAMES = Rank.STAR_GAMES; // games needed for every Top 100 list and the Top 10: the same as for stars (set in public/rank.js)
const SHOT_SECONDS = 35;
const BOT_LEVELS = ['easy', 'medium', 'hard'];
const GAME_MODES = ['8ball', '9ball', 'straight', 'snooker'];
const MODE_NAMES = { '8ball': '8-Ball', '9ball': '9-Ball', straight: 'Straight Pool', snooker: 'Snooker' };
const RECONNECT_MS = 60000;
const ROOM_COUNT = 7;            // Game Room 1 to 6, and the Tournament Room
const TOUR_ROOM = 7;             // the Tournament Room (the same number is in public/app.js)
const ROOM_LIMIT = 75;           // most players allowed in one room (staff can always enter)
const STAFF_ROOM = 8;            // the Moderator Room: staff only
const CHAT_KEEP = 200;
const CHAT_HISTORY = 60;
const CHAT_LOG_DAYS = 90;        // the chat log keeps messages for 90 days...
const CHAT_LOG_MAX = 100000;     // ...and never more than 100,000 messages
const RENAME_DAYS = 30;          // players can change their username once every 30 days (staff: any time)
const MIN_AGE = 13;              // youngest age that can register
const NICK_MIN = 2, NICK_MAX = 20;
const SAMPLE_MINUTES = 5;        // the MCP charts record players online every 5 minutes...
const SAMPLE_DAYS = 30;          // ...and keep 30 days of it
const ROOM_KICK_MAX = 1440;      // /kick name 30m: the longest a player can be kept out of one room (24 hours)
const REPORT_REASONS = { cheating: 'Cheating', abuse: 'Abuse or insults', spam: 'Spam or advertising', name: 'Bad name or picture', other: 'Something else' };
const IP_BLOCK_MSG = 'Access from your connection has been blocked by staff.';
// Closed accounts: nothing is deleted, the player just cannot log in until staff reopen the account
const CLOSED_MSG = 'This account is closed. To ask about it, email admin@8ballers.org.';
const CLOSE_CATS = ['request', 'staff', 'inactive', 'duplicate', 'other'];
// ADMIN_USERS can hold usernames and/or player numbers, for example: yourname or 1
const ADMIN_USERS = (process.env.ADMIN_USERS || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
// Forum Mod MCP: the secret shared with the forum page, and the forum user numbers treated as site owners
const MCP_SECRET = process.env.MCP_SECRET || '';
const MCP_OWNERS = (process.env.MCP_OWNER_UIDS || '1').split(',').map((x) => x.trim()).filter(Boolean);
// MCP permissions for forum moderators. Forum admins and site owners always have all of them.
// def = moderators get it unless an admin changes their permissions. A new feature just adds a line here.
const MCP_PERMS = [
  { key: 'access', group: 'General', label: 'Open the Mod MCP', def: true },
  { key: 'reports', group: 'General', label: 'See and close player reports', def: true },
  { key: 'chatlog', group: 'General', label: 'Read the chat log (room and table chat)', def: true },
  { key: 'whispers', group: 'General', label: 'Read private whispers', def: false },
  { key: 'modlog', group: 'General', label: 'See the staff log', def: true },
  { key: 'ips', group: 'General', label: 'See IP addresses and search by IP', def: false },
  { key: 'emails', group: 'General', label: 'See player emails and search by email', def: false },
  { key: 'anticheat', group: 'General', label: 'See the anti-cheat page', def: true },
  { key: 'note', group: 'Players', label: 'Add private staff notes', def: true },
  { key: 'message', group: 'Players', label: 'Send staff messages to players', def: true },
  { key: 'warn', group: 'Players', label: 'Warn players', def: true },
  { key: 'mute', group: 'Players', label: 'Mute and unmute players', def: true },
  { key: 'kick', group: 'Players', label: 'Kick players (from a room or from the game) and move them between rooms', def: true },
  { key: 'resetnick', group: 'Players', label: 'Remove display names', def: true },
  { key: 'chatcolor', group: 'Players', label: 'Give players a chat text colour', def: false },
  { key: 'ban', group: 'Players', label: 'Ban and unban accounts', def: false },
  { key: 'ipban', group: 'Players', label: 'Ban and unban IP addresses', def: false },
  { key: 'rename', group: 'Players', label: 'Change usernames', def: false },
  { key: 'resetpw', group: 'Players', label: 'Reset passwords', def: false },
  { key: 'setstats', group: 'Players', label: 'Edit stats', def: false },
  { key: 'resetstats', group: 'Players', label: 'Reset stats', def: false },
  { key: 'close', group: 'Players', label: 'Close and reopen accounts', def: false },
  { key: 'roles', group: 'Players', label: 'Give or remove in-game moderator powers', def: false },
  { key: 'tables', group: 'Game', label: 'Message and close live tables', def: true },
  { key: 'rooms', group: 'Game', label: 'Message, lock and slow down rooms, and clear room chat', def: true },
  { key: 'void', group: 'Game', label: 'Void matches', def: false },
  { key: 'announce', group: 'Game', label: 'Send and schedule announcements', def: false },
  { key: 'staff', group: 'Site', label: 'See the staff list', def: false },
  { key: 'settings', group: 'Site', label: 'Change game settings (maintenance, word filter, chat rules)', def: false },
  { key: 'server', group: 'Site', label: 'See the server page and restart the game', def: false }
];
// What game moderators can do with in-game commands (game admins can do everything)
const GAME_MOD_PERMS = ['note', 'message', 'warn', 'mute', 'kick', 'resetnick', 'tables', 'rooms'];
const MCP_SEEN_MS = 300000;      // how often the MCP updates "last seen" for staff (5 minutes)
// Live settings, changed from the Mod MCP (saved in the database)
const SETTING_DEFAULTS = {
  maintenance: false,
  maintenanceMsg: 'The game is closed for maintenance. Please come back soon.',
  registrations: true,
  motd: '',
  slowMode: 0,
  chatMinAge: 0,
  filterMode: 'censor',
  filterWords: [],
  warnMuteAt: 0,       // warning ladder: auto mute after this many warnings in 30 days (0 = off)
  warnMuteMins: 60,
  warnBanAt: 0,        // auto ban after this many warnings in 30 days (0 = off)
  warnBanMins: 1440    // 0 = permanent
};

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
function git(args) { try { return execSync('git ' + args, { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).toString().trim(); } catch (e) { return ''; } }
const VERSION = { commit: git('rev-parse --short HEAD') || 'unknown', date: git('log -1 --format=%cI') || null, started: new Date() };

const tables = new Map(), userTable = new Map(), userSock = new Map(), after = new Map();
const halls = [];
for (let i = 0; i <= STAFF_ROOM; i++) halls.push(new Set());
let nextTableId = 1;
const POWER = { user: 0, mod: 1, admin: 2 };

// Game Rooms 5 and 6 were added in December 2026. Before that, room 5 was the Tournament Room and room 6 the Moderator Room.
// This runs once and moves their chat, games and room settings to the new numbers (7 and 8), so the staff room's chat never shows in a game room.
async function moveOldRooms() {
  const done = await db.query("SELECT 1 FROM site_settings WHERE key = 'roomPlan'");
  if (done.rows.length) return;
  const s = (await db.query("SELECT value FROM site_settings WHERE key = 'roomState'")).rows[0], v = s && s.value, to = (r) => (Number(r) === 5 || Number(r) === 6 ? Number(r) + 2 : Number(r));
  let state = '';
  if (v && typeof v === 'object') {
    const slow = {};
    Object.keys(v.slow || {}).forEach((k) => { slow[to(k)] = v.slow[k]; });
    const blocks = (Array.isArray(v.blocks) ? v.blocks : []).map((b) => { const p = String(b[0]).split(':'); return [p[0] + ':' + to(p[1])].concat(b.slice(1)); });
    state = "UPDATE site_settings SET value = '" + JSON.stringify({ locked: (Array.isArray(v.locked) ? v.locked : []).map(to), slow, blocks }).replace(/'/g, "''") + "'::jsonb WHERE key = 'roomState';";
  }
  // One query, so either all of it happens or none of it
  await db.query(['chat_messages', 'chat_log', 'matches'].map((t) => 'UPDATE ' + t + ' SET room = room + 2 WHERE room IN (5, 6);').join(' ') + state +
    "INSERT INTO site_settings (key, value) VALUES ('roomPlan', '2'::jsonb);");
  console.log('The Tournament Room and the Moderator Room were moved to their new room numbers.');
}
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
    'nickname TEXT', 'email TEXT', 'name_changed_at TIMESTAMPTZ', 'reg_ip TEXT', 'last_ip TEXT',
    'chat_color TEXT',                             // a chat text colour given by staff in the Mod MCP, like #ffd54a. Empty = the normal colour
    'gender TEXT',                                 // m or f, or empty if they did not say. Only staff who can see emails see it.
    'closed_at TIMESTAMPTZ', 'closed_by TEXT', 'close_reason TEXT', 'close_category TEXT',
    'flag TEXT',                                   // the flag the player picked in Options (shown next to their name)
    'country TEXT',                                // from the IP address when the account was made (GB, US...)
    'token_version INTEGER NOT NULL DEFAULT 0'];   // goes up when the password changes, which ends every older login
  for (const c of cols) await db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS ' + c);
  await db.query('CREATE INDEX IF NOT EXISTS users_last_ip ON users (last_ip)');
  await db.query('CREATE INDEX IF NOT EXISTS users_created ON users (created_at)');
  await db.query('CREATE INDEX IF NOT EXISTS users_closed ON users (closed_at) WHERE closed_at IS NOT NULL');
  await db.query(`CREATE TABLE IF NOT EXISTS matches (
    id SERIAL PRIMARY KEY, room INTEGER NOT NULL DEFAULT 0, winner_id INTEGER NOT NULL,
    loser_id INTEGER NOT NULL, winner_name TEXT NOT NULL, loser_name TEXT NOT NULL,
    stake INTEGER NOT NULL DEFAULT 0, reason TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query("ALTER TABLE matches ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT '8ball'");
  await db.query('ALTER TABLE matches ADD COLUMN IF NOT EXISTS delta INTEGER NOT NULL DEFAULT 0');
  await db.query('ALTER TABLE matches ADD COLUMN IF NOT EXISTS ldelta INTEGER NOT NULL DEFAULT 0');
  // The score of each game (winner's and loser's balls or points). Games played before this was added have no score.
  await db.query('ALTER TABLE matches ADD COLUMN IF NOT EXISTS wscore INTEGER');
  await db.query('ALTER TABLE matches ADD COLUMN IF NOT EXISTS lscore INTEGER');
  await db.query('CREATE INDEX IF NOT EXISTS matches_winner ON matches (winner_id)');
  await db.query('CREATE INDEX IF NOT EXISTS matches_loser ON matches (loser_id)');
  await db.query('CREATE INDEX IF NOT EXISTS matches_created ON matches (created_at)');
  await db.query(`CREATE TABLE IF NOT EXISTS mod_log (id SERIAL PRIMARY KEY, staff TEXT NOT NULL, target TEXT,
    action TEXT NOT NULL, detail TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query('ALTER TABLE mod_log ADD COLUMN IF NOT EXISTS target_id INTEGER');
  await db.query('CREATE INDEX IF NOT EXISTS mod_log_target ON mod_log (lower(target))');
  await db.query('CREATE INDEX IF NOT EXISTS mod_log_tid ON mod_log (target_id)');
  // Link old staff log entries to the player's number, so their history survives renames
  await db.query('UPDATE mod_log m SET target_id = u.id FROM users u WHERE m.target_id IS NULL AND m.target IS NOT NULL AND lower(m.target) = u.username_lower');
  await db.query(`CREATE TABLE IF NOT EXISTS chat_messages (id SERIAL PRIMARY KEY, room INTEGER NOT NULL,
    from_name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', text TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query('ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS from_id INTEGER');
  await db.query('CREATE INDEX IF NOT EXISTS chat_room ON chat_messages (room, id)');
  await db.query('UPDATE chat_messages c SET from_id = u.id FROM users u WHERE c.from_id IS NULL AND lower(c.from_name) = u.username_lower');
  // Full chat log for staff: room chat, table chat, whispers and announcements (/clear does not remove these)
  await db.query(`CREATE TABLE IF NOT EXISTS chat_log (id SERIAL PRIMARY KEY, kind TEXT NOT NULL, room INTEGER NOT NULL DEFAULT 0,
    table_id INTEGER, from_id INTEGER, from_name TEXT NOT NULL, to_id INTEGER, to_name TEXT, text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query('CREATE INDEX IF NOT EXISTS chat_log_from ON chat_log (from_id, id)');
  await db.query('CREATE INDEX IF NOT EXISTS chat_log_to ON chat_log (to_id, id)');
  await db.query('CREATE INDEX IF NOT EXISTS chat_log_created ON chat_log (created_at)');
  // Mod MCP: live settings, IP bans, player reports and the "players online" chart
  await db.query(`CREATE TABLE IF NOT EXISTS site_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_by TEXT)`);
  await db.query(`CREATE TABLE IF NOT EXISTS ip_bans (ip TEXT PRIMARY KEY, reason TEXT, staff TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ)`);
  await db.query(`CREATE TABLE IF NOT EXISTS reports (id SERIAL PRIMARY KEY, reporter_id INTEGER NOT NULL, reporter_name TEXT NOT NULL,
    target_id INTEGER NOT NULL, target_name TEXT NOT NULL, reason TEXT NOT NULL, details TEXT, evidence JSONB,
    status TEXT NOT NULL DEFAULT 'open', handled_by TEXT, handled_at TIMESTAMPTZ, note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query('CREATE INDEX IF NOT EXISTS reports_status ON reports (status, id)');
  await db.query('CREATE INDEX IF NOT EXISTS reports_target ON reports (target_id)');
  await db.query('CREATE INDEX IF NOT EXISTS reports_reporter ON reports (reporter_id, created_at)');
  await db.query('CREATE TABLE IF NOT EXISTS stat_samples (at TIMESTAMPTZ PRIMARY KEY DEFAULT now(), online INTEGER NOT NULL, playing INTEGER NOT NULL)');
  // Forum staff who use the MCP, and the permissions an admin gave them (perms NULL = moderator defaults)
  await db.query(`CREATE TABLE IF NOT EXISTS mcp_staff (uid INTEGER PRIMARY KEY, name TEXT, role TEXT, perms JSONB,
    last_seen TIMESTAMPTZ, updated_by TEXT, updated_at TIMESTAMPTZ)`);
  // Accounts made before flags were added: use the IP address saved with the account
  const nc = await db.query('SELECT id, COALESCE(reg_ip, last_ip) AS ip FROM users WHERE country IS NULL AND COALESCE(reg_ip, last_ip) IS NOT NULL');
  if (countryOf('8.8.8.8')) for (const x of nc.rows) await db.query('UPDATE users SET country = $1 WHERE id = $2', [countryOf(x.ip), x.id]);
  if (ADMIN_USERS.length) await db.query("UPDATE users SET role = 'admin' WHERE username_lower = ANY($1) OR id::text = ANY($1)", [ADMIN_USERS]);
  await moveOldRooms();
}

// A login (token) holds the player's token_version. Logins made before this was added have no version and count as 0.
function sign(u) { return jwt.sign({ uid: u.id, v: u.token_version || 0 }, JWT_SECRET, { expiresIn: '60d' }); }
function readToken(token) { try { return jwt.verify(String(token || ''), JWT_SECRET); } catch (e) { return null; } }
function verify(token) { const d = readToken(token); return d ? d.uid : null; }
function bearer(req) { return String(req.headers.authorization || '').replace(/^Bearer /, ''); }
// False when the password was changed after this login was made
function tokenCurrent(token, u) { const d = readToken(token); return !!d && !!u && d.uid === u.id && (d.v || 0) === (u.token_version || 0); }
function isBanned(u) { return !!u.banned_until && new Date(u.banned_until) > new Date(); }
function isMuted(u) { return !!u.muted_until && new Date(u.muted_until) > new Date(); }
function isClosed(u) { return !!u && !!u.closed_at; }
function isOwner(u) { return !!u && (ADMIN_USERS.includes(u.username_lower) || ADMIN_USERS.includes(String(u.id))); }
function disp(u) { return u.nickname || u.username; }
function roomLabel(r) { return r === STAFF_ROOM ? 'Moderator Room' : r === TOUR_ROOM ? 'Tournament Room' : 'Game Room ' + r; }
function clampInt(v, a, b) { v = Math.round(Number(v) || 0); return v < a ? a : v > b ? b : v; }
function banText(until, reason) {
  const d = new Date(until);
  return (d.getUTCFullYear() >= 9000 ? 'permanently' : 'until ' + d.toUTCString()) + (reason ? '. Reason: ' + reason : '.');
}
function nextRename(u) { return u.name_changed_at ? new Date(new Date(u.name_changed_at).getTime() + RENAME_DAYS * 86400000) : null; }
function stats(u) {
  return { id: u.id, username: u.username, nickname: u.nickname || '', name: disp(u), avatar: u.avatar, flag: u.flag || '', role: u.role,
    wins: u.wins, losses: u.losses, rating: u.rating, streak: u.streak, bestStreak: u.best_streak,
    stars: Rank.stars(u.wins, u.losses), winRate: Rank.winRate(u.wins, u.losses), created: u.created_at,
    renameFrom: nextRename(u) };
}
async function getUser(id) { const r = await db.query('SELECT * FROM users WHERE id = $1', [id]); return r.rows[0] || null; }
async function findUser(name) { const r = await db.query('SELECT * FROM users WHERE username_lower = $1', [String(name || '').replace(/\0/g, '').toLowerCase()]); return r.rows[0] || null; }
// A player number (like 1) or a username
async function findByKey(key) {
  key = String(key || '');
  if (/^\d{1,9}$/.test(key)) { const u = await getUser(Number(key)); if (u) return u; }
  return findUser(key);
}
// For pages anyone can open: a player number, a display name, or a username that is not hidden behind a different display name
async function findPublic(key) {
  key = String(key || '').replace(/\0/g, '').trim();
  if (/^\d{1,9}$/.test(key)) { const u = await getUser(Number(key)); if (u) return u; }
  const u = await findUser(key);
  if (u && (!u.nickname || Rank.tightName(u.nickname) === Rank.tightName(u.username))) return u;
  const r = await db.query("SELECT * FROM users WHERE lower(nickname) = lower($1) AND closed_at IS NULL LIMIT 2", [key]);
  return r.rows.length === 1 ? r.rows[0] : null;
}
// The visitor's IP address (Caddy passes it on in X-Forwarded-For)
function ipOf(req) {
  const x = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim();
  return (x || (req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '').slice(0, 64);
}
function like(s) { return String(s || '').slice(0, 60).replace(/[\\%_]/g, (c) => '\\' + c); }
function tempPassword() {
  const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.randomBytes(10);
  let s = '';
  for (const x of b) s += a[x % a.length];
  return s;
}
// A date typed in the MCP (YYYY-MM-DD), or '' if it is not a real date
function dayOnly(v) {
  v = String(v || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return '';
  const d = new Date(v + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : '';
}

// ---------- Live settings (Mod MCP > Settings) ----------
let SET = Object.assign({}, SETTING_DEFAULTS), FILTER = null;
function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
// Word filter: whole words only. A word ending in * also catches longer words (e.g. "spam*" catches "spammer").
function buildFilter() {
  const words = (SET.filterWords || []).filter(Boolean);
  if (!words.length || SET.filterMode === 'off') { FILTER = null; return; }
  const parts = words.map((w) => (w.endsWith('*') ? escRe(w.slice(0, -1)) + '[\\p{L}\\p{N}]*' : escRe(w)));
  try { FILTER = new RegExp('(?<![\\p{L}\\p{N}])(?:' + parts.join('|') + ')(?![\\p{L}\\p{N}])', 'giu'); }
  catch (e) { FILTER = null; console.error('Word filter error:', e.message); }
}
function filterText(t) {
  if (!FILTER) return { text: t, hit: false };
  let hit = false;
  const text = String(t).replace(FILTER, (m) => { hit = true; return '*'.repeat([...m].length); });
  return { text, hit };
}
async function loadSettings() {
  const r = await db.query('SELECT key, value FROM site_settings');
  SET = Object.assign({}, SETTING_DEFAULTS);
  r.rows.forEach((x) => { if (x.key in SETTING_DEFAULTS) SET[x.key] = x.value; });
  buildFilter();
}
function cleanSettings(inp) {
  const o = {};
  if ('maintenance' in inp) o.maintenance = !!inp.maintenance;
  if ('maintenanceMsg' in inp) o.maintenanceMsg = String(inp.maintenanceMsg || '').replace(/\s+/g, ' ').trim().slice(0, 300) || SETTING_DEFAULTS.maintenanceMsg;
  if ('registrations' in inp) o.registrations = !!inp.registrations;
  if ('motd' in inp) o.motd = String(inp.motd || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if ('slowMode' in inp) o.slowMode = clampInt(inp.slowMode, 0, 120);
  if ('chatMinAge' in inp) o.chatMinAge = clampInt(inp.chatMinAge, 0, 1440);
  if ('filterMode' in inp) o.filterMode = ['off', 'censor', 'block'].includes(inp.filterMode) ? inp.filterMode : 'censor';
  if ('filterWords' in inp) {
    const raw = Array.isArray(inp.filterWords) ? inp.filterWords.join('\n') : String(inp.filterWords || '');
    const seen = new Set();
    o.filterWords = raw.split(/[\n,]+/).map((w) => w.trim().toLowerCase().normalize('NFKC'))
      .filter((w) => w.length >= 2 && w.length <= 40 && !seen.has(w) && seen.add(w)).slice(0, 1000);
  }
  if ('warnMuteAt' in inp) o.warnMuteAt = clampInt(inp.warnMuteAt, 0, 20);
  if ('warnMuteMins' in inp) o.warnMuteMins = clampInt(inp.warnMuteMins, 1, 525600);
  if ('warnBanAt' in inp) o.warnBanAt = clampInt(inp.warnBanAt, 0, 50);
  if ('warnBanMins' in inp) o.warnBanMins = clampInt(inp.warnBanMins, 0, 525600);
  return o;
}
function short(v) { return Array.isArray(v) ? v.length + ' words' : String(v).replace(/\s+/g, ' ').slice(0, 60); }
// Maintenance mode: every table closes (the games do not count) and everyone except staff is signed out
function applyMaintenance() {
  [...tables.values()].forEach((t) => closeTable(t, 'The site is closing for maintenance. This game does not count.'));
  userSock.forEach((s) => {
    if (s.user && !POWER[s.user.role]) { send(s, { type: 'removed', text: SET.maintenanceMsg }); setTimeout(() => { try { s.close(); } catch (e) { /* ignore */ } }, 300); }
  });
}

// ---------- IP bans ----------
let IPBANS = new Map();
async function loadIpBans() {
  const r = await db.query('SELECT * FROM ip_bans WHERE expires_at IS NULL OR expires_at > now()');
  IPBANS = new Map(r.rows.map((x) => [x.ip, x]));
}
function ipBanned(ip) {
  const b = ip && IPBANS.get(ip);
  if (!b) return null;
  if (b.expires_at && new Date(b.expires_at) < new Date()) { IPBANS.delete(ip); return null; }
  return b;
}
async function ownerOnIp(ip) {
  const r = await db.query('SELECT * FROM users WHERE last_ip = $1 OR reg_ip = $1', [ip]);
  return r.rows.some(isOwner);
}
async function addIpBan(ip, reason, staffName, until) {
  await db.query(`INSERT INTO ip_bans (ip, reason, staff, expires_at) VALUES ($1, $2, $3, $4)
    ON CONFLICT (ip) DO UPDATE SET reason = EXCLUDED.reason, staff = EXCLUDED.staff, expires_at = EXCLUDED.expires_at, created_at = now()`,
    [ip, reason || null, staffName, until || null]);
  await loadIpBans();
  userSock.forEach((s) => { if (s.ip === ip && s.user && !POWER[s.user.role]) removeUser(s.user.id, IP_BLOCK_MSG); });
}

// ---------- Usernames and nicknames ----------
const NAME_RE = /^(?=.*[A-Za-z])[A-Za-z0-9_]{3,16}$/;
const NAME_ERR = 'Username must be 3 to 16 letters, numbers or _ and include at least one letter.';
// Nicknames can use fancy letters, symbols and emojis. rank.js cleans them and works out how they read in normal letters.
function cleanNick(raw) { return Rank.cleanName(raw); }
// Does this name look like a member of staff (for example L1vewire, or fancy letters)? Staff themselves are not checked.
async function copiesStaff(name, u) {
  if (u && (POWER[u.role] || isOwner(u))) return false;
  const me = u ? u.id : 0, look = Rank.tightName(name, true);
  if (!look) return false;
  const r = await db.query("SELECT id, username, nickname FROM users WHERE role IN ('admin', 'mod') OR username_lower = ANY($1) OR id::text = ANY($1)", [ADMIN_USERS]);
  return r.rows.some((x) => x.id !== me && [x.username, x.nickname].some((n) => n && Rank.tightName(n, true) === look));
}
const STAFF_WORDS = /(?<!b)adm[il]n|moderator|staff|owner/;
async function checkNick(nick, u) {
  const len = Rank.nameLen(nick);
  if (len < NICK_MIN || len > NICK_MAX || [...nick].length > NICK_MAX * 3) return 'Nicknames must be ' + NICK_MIN + ' to ' + NICK_MAX + ' characters.';
  if (!/[\p{L}\p{N}\p{S}\p{Extended_Pictographic}]/u.test(nick)) return 'Your nickname needs at least one letter, number or symbol.';
  const reads = Rank.readName(nick);
  if (!POWER[u.role] && (reads.concat(Rank.tightName(nick, true)).some((r) => STAFF_WORDS.test(r)) || /[[({<【『「]\s*mod\s*[\])}>】』」]/.test(Rank.foldName(nick)))) return 'That nickname is reserved for staff.';
  if (filterText(nick).hit || reads.some((r) => filterText(r).hit)) return 'That nickname contains a word that is not allowed.';
  const tight = Rank.tightName(nick);
  if (tight) {
    const clash = await db.query("SELECT 1 FROM users WHERE (username_lower = $1 OR replace(username_lower, '_', '') = $1) AND id <> $2", [tight, u.id]);
    if (clash.rows.length) return 'That nickname is another player\'s username.';
  }
  if (await copiesStaff(nick, u)) return 'That nickname looks too much like a member of staff.';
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
  if (CTX.forumChanged) CTX.forumChanged(u.id);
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
// Search the chat log. Filters: kind, room, user (username or number), q (text), from and to (dates), before (older pages). Whispers only when allowed.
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
  const from = dayOnly(q.from), to = dayOnly(q.to);
  if (from) { args.push(from); where.push('c.created_at >= $' + args.length + '::date'); }
  if (to) { args.push(to); where.push('c.created_at < $' + args.length + "::date + interval '1 day'"); }
  const before = Number(q.before);
  if (Number.isInteger(before) && before > 0) { args.push(before); where.push('c.id < $' + args.length); }
  const r = await db.query(`SELECT c.*, fu.username AS f_user, fu.nickname AS f_nick, tu.username AS t_user, tu.nickname AS t_nick
    FROM chat_log c LEFT JOIN users fu ON fu.id = c.from_id LEFT JOIN users tu ON tu.id = c.to_id` +
    (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY c.id DESC LIMIT 100', args);
  return { status: 200, body: { keepDays: CHAT_LOG_DAYS, whispers: !!whispers, flag: SET.filterMode === 'off' ? [] : (SET.filterWords || []), rows: r.rows.map((x) => ({
    id: x.id, kind: x.kind, room: x.room, tableId: x.table_id, when: x.created_at,
    fromId: x.from_id, from: x.f_nick || x.f_user || x.from_name, fromUser: x.f_user || x.from_name,
    toId: x.to_id, to: x.t_nick || x.t_user || x.to_name || '', toUser: x.t_user || x.to_name || '', text: x.text
  })) } };
}

// ---------- "Players online" samples for the MCP charts ----------
function sample() {
  let playing = 0;
  tables.forEach((t) => { if (t.phase === 'playing') playing++; });
  db.query('INSERT INTO stat_samples (at, online, playing) VALUES (now(), $1, $2) ON CONFLICT DO NOTHING', [userSock.size, playing])
    .then(() => db.query('DELETE FROM stat_samples WHERE at < now() - make_interval(days => $1)', [SAMPLE_DAYS]))
    .catch((e) => console.error('Stats sample failed:', e.message));
}

const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e); res.status(500).json({ error: 'Server error. Please try again.' }); });
const auth = (fn) => wrap(async (req, res) => {
  const uid = verify(bearer(req));
  const user = uid ? await getUser(uid) : null;
  if (!user || isBanned(user) || isClosed(user)) return res.status(401).json({ error: isClosed(user) ? CLOSED_MSG : 'Please log in again.' });
  req.user = user;
  return fn(req, res);
});

// ---------- MCP staff and permissions ----------
const MCPSTAFF = new Map();
async function loadMcpStaff() {
  const r = await db.query('SELECT * FROM mcp_staff');
  MCPSTAFF.clear();
  r.rows.forEach((x) => MCPSTAFF.set(x.uid, x));
}
// Remembers which forum staff use the MCP (name, forum role, last seen). Returns their saved row.
async function seenStaff(st) {
  const row = MCPSTAFF.get(st.uid);
  if (row && row.name === st.display && row.role === st.role && Date.now() - new Date(row.last_seen || 0).getTime() < MCP_SEEN_MS) return row;
  try {
    const r = await db.query(`INSERT INTO mcp_staff (uid, name, role, last_seen) VALUES ($1, $2, $3, now())
      ON CONFLICT (uid) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, last_seen = now() RETURNING *`, [st.uid, st.display, st.role]);
    MCPSTAFF.set(st.uid, r.rows[0]);
    return r.rows[0];
  } catch (e) { console.error('Saving MCP staff failed:', e.message); return row || null; }
}
// Forum admins and site owners: everything. Moderators: what an admin ticked for them, or the moderator defaults.
function permsFor(role, owner, row) {
  const all = role === 'admin' || !!owner, saved = row && row.perms && typeof row.perms === 'object' ? row.perms : null, o = {};
  MCP_PERMS.forEach((p) => { o[p.key] = all ? true : saved && typeof saved[p.key] === 'boolean' ? saved[p.key] : !!p.def; });
  return o;
}
function can(me, key) { return me && typeof me.can === 'function' ? me.can(key) : !!me && me.role === 'admin'; }
// Forum Mod MCP: only the forum page on this server can call these. It sends the shared secret and who the staff member is.
// Requests that came through the website (Caddy adds X-Forwarded-For) are always refused.
// need: nothing = any staff with MCP access, 'admin' (or 2) = forum admins only, a permission name or a list (any of them).
function sameKey(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}
const mcp = (fn, need) => wrap(async (req, res) => {
  if (MCP_SECRET.length < 32 || req.headers['x-forwarded-for'] || !sameKey(req.headers['x-mcp-key'] || '', MCP_SECRET)) return res.status(403).json({ error: 'Forbidden.' });
  let s = null;
  try { s = JSON.parse(Buffer.from(String(req.headers['x-mcp-staff'] || ''), 'base64').toString('utf8')); } catch (e) { s = null; }
  if (!s || !(Number(s.uid) > 0) || !s.name || !POWER[s.role]) return res.status(403).json({ error: 'Staff only.' });
  const name = String(s.name).slice(0, 40);
  req.staff = { id: 0, uid: Number(s.uid), display: name, username: name + ' (forum)', role: s.role === 'admin' ? 'admin' : 'mod',
    owner: MCP_OWNERS.includes(String(Number(s.uid))) };
  const row = await seenStaff(req.staff);
  const perms = permsFor(req.staff.role, req.staff.owner, row);
  req.staff.perms = perms;
  req.staff.can = (k) => !!perms[k];
  if (!perms.access) return res.status(403).json({ error: 'An admin has switched off your Mod MCP access.' });
  if (need === 2 || need === 'admin') {
    if (req.staff.role !== 'admin' && !req.staff.owner) return res.status(403).json({ error: 'Admins only.' });
  } else if (need && need !== 1) {
    const list = Array.isArray(need) ? need : [need];
    if (!list.some((k) => perms[k])) return res.status(403).json({ error: 'You do not have permission for this. Ask an admin.' });
  }
  return fn(req, res);
});
const attempts = new Map();
// One home connection can have many IPv6 addresses, so those are counted together
function netOf(ip) {
  ip = String(ip || '').replace(/^::ffff:/, '');
  if (!ip.includes(':')) return ip;
  const [a, b] = ip.split('::'), x = a ? a.split(':') : [], y = b ? b.split(':') : [];
  if (b !== undefined) while (x.length + y.length < 8) x.push('0');
  return x.concat(y).slice(0, 4).map((p) => p.replace(/^0+(?=.)/, '').toLowerCase()).join(':');
}
function limited(ip) {
  ip = netOf(ip);
  const now = Date.now(), list = (attempts.get(ip) || []).filter((t) => now - t < 600000).slice(-40);
  list.push(now); attempts.set(ip, list);
  return list.length > 30;
}
// Password guessing: 10 wrong passwords for one account stop that connection for 15 minutes. If many different connections
// guess at the same account (60 wrong), only the connection the player normally uses can still log in for a while.
const GUESS_MS = 900000, wrongPw = new Map();
function wrongList(key) { return (wrongPw.get(key) || []).filter((t) => Date.now() - t < GUESS_MS); }
function guessing(u, req) {
  const net = netOf(ipOf(req));
  if (wrongList(u.id + '|' + net).length >= 10) return true;
  return wrongList(String(u.id)).length >= 60 && net !== netOf(u.last_ip);
}
function wrongPassword(u, req) {
  [u.id + '|' + netOf(ipOf(req)), String(u.id)].forEach((k) => { const l = wrongList(k).slice(-80); l.push(Date.now()); wrongPw.set(k, l); });
}
const GUESS_MSG = 'Too many wrong passwords. Wait 15 minutes, or use "Forgot your password or username?".';
const NO_USER_HASH = bcrypt.hashSync(crypto.randomBytes(12).toString('hex'), 10); // an unknown username takes as long to refuse as a wrong password
// New passwords: at least 8 characters, and not one that everybody tries first. Older passwords keep working.
const EASY = /^(.)\1+$|^(0?123456789?0?|87654321|987654321|1234512345|12341234|11223344|qwerty\w{0,6}|qwertyuiop|1q2w3e4r(5t)?|asdfghjkl?|zxcvbnm\d*|abc\d+|abcdefghi?|(password|passw0rd|p@ssw0rd|letmein|iloveyou|football|baseball|liverpool|arsenal|chelsea|welcome|sunshine|princess|superman|monkey|dragon|master|admin|snooker|billiards|8ballers?|8ballpool|poolpool|pool)[\d!.]*)$/i;
function passwordProblem(pw, names) {
  if (typeof pw !== 'string' || pw.length < 8 || pw.length > 100) return 'Your password must be at least 8 characters.';
  const low = pw.toLowerCase();
  if (EASY.test(pw) || (names || []).some((n) => n && String(n).toLowerCase().length > 2 && low.replace(/[\d!._-]+$/, '') === String(n).toLowerCase().replace(/[\d!._-]+$/, '')))
    return 'That password is too easy to guess. Please choose another one.';
  return '';
}
setInterval(() => {
  attempts.clear();
  for (const k of wrongPw.keys()) if (!wrongList(k).length) wrongPw.delete(k);
}, 3600000);
const topCache = {};
function topReset() { Object.keys(topCache).forEach((k) => delete topCache[k]); }
async function logAction(staffName, target, action, detail, targetId) {
  await db.query('INSERT INTO mod_log (staff, target, action, detail, target_id) VALUES ($1, $2, $3, $4, $5)',
    [staffName, target, action, String(detail || '').slice(0, 300), targetId || null]);
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
// Other websites cannot show the game inside a frame of their own, and browsers always use the secure address
app.use((req, res, next) => {
  const host = /^[a-z0-9.:-]{1,100}$/i.test(req.headers.host || '') ? ' ws://' + req.headers.host + ' wss://' + req.headers.host : '';
  // The browser only runs scripts from this site and only sends data back to this site
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; " +
      "font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self'" + host + "; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'" });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});
// Too many requests from one visitor (normal playing uses far fewer). The forum and the Mod MCP on this server are not counted.
const API_MINUTE = 400, apiHits = new Map();
setInterval(() => apiHits.clear(), 60000);
app.use('/api', (req, res, next) => {
  if (!req.headers['x-forwarded-for']) return next();
  const k = netOf(ipOf(req)), n = (apiHits.get(k) || 0) + 1;
  apiHits.set(k, n);
  return n > API_MINUTE ? res.status(429).json({ error: 'Too many requests. Wait a minute.' }) : next();
});
app.use(express.json({ limit: '32kb' }));
// Usernames are for logging in, so only the player and staff may see them. They are taken out of every answer,
// except the player's own account (OWN_ACCOUNT) and the Mod MCP and forum, which have their own checks.
const OWN_ACCOUNT = /^\/(signup|login|me|avatar|flag|nickname|username|password|reset|email|mcp|forum)(\/|$)/;
app.use('/api', (req, res, next) => {
  if (!OWN_ACCOUNT.test(req.path)) res.json = (body) => res.type('json').send(JSON.stringify(body, (k, v) => (k === 'username' || k === 'opponentUser' || k === 'renameFrom' ? undefined : v)));
  next();
});
// The avatar pictures (avatar-pics.js). Browsers keep them, so each one is only downloaded once.
const AV_PICS = require('./avatar-pics.js').map((p) => Buffer.from(p, 'base64'));
app.get('/av/:n.webp', (req, res) => {
  const p = /^\d{1,3}$/.test(req.params.n) ? AV_PICS[Number(req.params.n)] : null;
  if (!p) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=31536000, immutable').type('image/webp').send(p);
});
app.use(express.static(path.join(__dirname, 'public')));
// Old logins stop working after a password change. This runs before every /api page, including teams, tags and tournaments:
// an old login is removed from the request, so the page treats the visitor as logged out.
app.use('/api', (req, res, next) => {
  const d = req.headers.authorization ? readToken(bearer(req)) : null;
  if (!d) return next();
  db.query('SELECT id, token_version FROM users WHERE id = $1', [d.uid]).then((r) => {
    if (!tokenCurrent(bearer(req), r.rows[0])) delete req.headers.authorization;
    next();
  }).catch((e) => { console.error('Login check failed:', e.message); res.status(500).json({ error: 'Server error. Please try again.' }); });
});
const HALL = path.join(__dirname, 'public', 'hall.html');
app.get('/game.js', (req, res) => res.sendFile(path.join(__dirname, 'game.js')));
app.get('/top', (req, res) => res.sendFile(HALL));
app.get('/staff', (req, res) => res.sendFile(HALL));
// Stats pages use the player number: /player/1. Old links like /player/Name are sent to the number.
app.get('/player/:key', wrap(async (req, res) => {
  const key = String(req.params.key || '');
  if (!/^\d+$/.test(key)) { const u = await findPublic(key); if (u) return res.redirect(302, '/player/' + u.id); }
  res.sendFile(HALL);
}));
app.get('/healthz', (req, res) => res.send('ok'));

// The same check as in email.js. If that file is missing the game still runs, with a simpler check.
let cleanEmail = (v) => { const s = String(v || '').trim().toLowerCase(); return s.length <= 254 && /^[^\s@<>,;:"']{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) ? s : ''; };
try { cleanEmail = require('./email.js').cleanEmail || cleanEmail; } catch (e) { /* loadEmail() says what is wrong */ }
// How old someone is today, from a birth date like 2001-05-30. -1 if it is not a real date.
function ageOf(birth) {
  const d = dayOnly(birth);
  if (!d) return -1;
  const [y, m, day] = d.split('-').map(Number), now = new Date();
  const age = now.getUTCFullYear() - y - (now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < day) ? 1 : 0);
  return age < 0 || age > 110 ? -1 : age;
}
app.post('/api/signup', wrap(async (req, res) => {
  if (limited(req.ip)) return res.status(429).json({ error: 'Too many attempts. Wait a few minutes.' });
  if (SET.maintenance) return res.status(503).json({ error: SET.maintenanceMsg });
  if (!SET.registrations) return res.status(403).json({ error: 'New registrations are closed at the moment. Please try again later.' });
  if (ipBanned(ipOf(req))) return res.status(403).json({ error: 'You cannot create an account from this connection.' });
  const { username, password } = req.body || {}, email = cleanEmail(req.body && req.body.email);
  if (typeof username !== 'string' || !NAME_RE.test(username)) return res.status(400).json({ error: NAME_ERR });
  if (filterText(username).hit) return res.status(400).json({ error: 'That username is not allowed. Please pick another one.' });
  // An email is needed to get back in later. It is saved straight away: nobody has to activate anything.
  if (!(req.body && req.body.email)) return res.status(400).json({ error: 'Type your email address. If there is no box for it, press Ctrl+F5 to refresh the page.' });
  if (!email) return res.status(400).json({ error: 'That email address does not look right.' });
  const weak = passwordProblem(password, [username, email.split('@')[0]]);
  if (weak) return res.status(400).json({ error: weak });
  // The birth date is only used for this check. It is not saved.
  const age = ageOf(req.body.birth), nick = cleanNick(req.body.nickname), gender = ['m', 'f'].includes(req.body.gender) ? req.body.gender : null;
  if (!req.body.birth) return res.status(400).json({ error: 'Choose your birth date. If there is no box for it, press Ctrl+F5 to refresh the page.' });
  if (age < 0) return res.status(400).json({ error: 'That birth date does not look right.' });
  if (age < MIN_AGE) return res.status(403).json({ error: 'You must be ' + MIN_AGE + ' or over to have an account.' });
  if (nick) {
    const bad = await checkNick(nick, { id: 0, role: 'user' });
    if (bad) return res.status(400).json({ error: bad.replace('nickname', 'nick').replace('Nicknames', 'Nicks') });
  }
  if (await copiesStaff(username, null)) return res.status(400).json({ error: 'That username is taken or looks too much like a member of staff. Please pick another one.' });
  const role = ADMIN_USERS.includes(username.toLowerCase()) ? 'admin' : 'user';
  try {
    const r = await db.query('INSERT INTO users (username, username_lower, pass_hash, role, rating, reg_ip, last_ip, country, avatar, email, nickname, gender) VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $11) RETURNING *',
      [username, username.toLowerCase(), await bcrypt.hash(password, 10), role, START_RATING, ipOf(req) || null, countryOf(ipOf(req)) || null,
        crypto.randomInt(Rank.AVATARS.length), email, nick && nick !== username ? nick : null, gender]); // a random picture to start with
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
  if (u && guessing(u, req)) return res.status(429).json({ error: GUESS_MSG });
  if (!(await bcrypt.compare(password, u ? u.pass_hash : NO_USER_HASH)) || !u) {
    if (u) wrongPassword(u, req);
    return res.status(401).json({ error: 'Wrong username or password.' });
  }
  if (isClosed(u)) return res.status(403).json({ error: CLOSED_MSG });
  if (isBanned(u)) return res.status(403).json({ error: 'This account is banned ' + banText(u.banned_until, u.ban_reason) });
  wrongPw.delete(u.id + '|' + netOf(ipOf(req)));
  const staffer = !!POWER[u.role];
  if (!staffer && ipBanned(ipOf(req))) return res.status(403).json({ error: IP_BLOCK_MSG });
  if (!staffer && SET.maintenance) return res.status(503).json({ error: SET.maintenanceMsg });
  db.query('UPDATE users SET last_ip = $1 WHERE id = $2', [ipOf(req) || null, u.id]).catch(() => {});
  res.json({ token: sign(u), user: stats(u) });
}));
app.get('/api/me', auth(async (req, res) => {
  if (SET.maintenance && !POWER[req.user.role]) return res.status(503).json({ error: SET.maintenanceMsg });
  res.json({ user: stats(req.user) });
}));
app.post('/api/avatar', auth(async (req, res) => {
  const a = Number(req.body && req.body.avatar);
  if (!Number.isInteger(a) || !Rank.AVATARS[a]) return res.status(400).json({ error: 'Unknown avatar.' });
  const r = await db.query('UPDATE users SET avatar = $1 WHERE id = $2 RETURNING *', [a, req.user.id]);
  if (CTX.forumChanged) CTX.forumChanged(req.user.id);
  const s = userSock.get(req.user.id);
  if (s && s.user) { s.user.avatar = a; touch(s.hall); }
  res.json({ user: stats(r.rows[0]) });
}));
// The country flag next to the player's name in the rooms. Empty means no flag.
app.post('/api/flag', auth(async (req, res) => {
  const f = String((req.body && req.body.flag) || '');
  if (f && !Rank.FLAGS.includes(f)) return res.status(400).json({ error: 'Unknown country.' });
  const r = await db.query('UPDATE users SET flag = $1 WHERE id = $2 RETURNING *', [f || null, req.user.id]);
  const s = userSock.get(req.user.id);
  if (s && s.user) { s.user.flag = f; touch(s.hall); }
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
  if ((u.nickname || '') !== nick) await logAction('(self)', u.username, 'nickname', nick || '(removed)', u.id);
  res.json({ user: stats(r.rows[0]) });
}));
app.post('/api/username', auth(async (req, res) => {
  const { username, password } = req.body || {}, u = req.user;
  if (typeof username !== 'string' || !NAME_RE.test(username)) return res.status(400).json({ error: NAME_ERR });
  if (filterText(username).hit) return res.status(400).json({ error: 'That username is not allowed. Please pick another one.' });
  if (guessing(u, req)) return res.status(429).json({ error: GUESS_MSG });
  if (typeof password !== 'string' || !(await bcrypt.compare(password, u.pass_hash))) { wrongPassword(u, req); return res.status(400).json({ error: 'Your password is wrong.' }); }
  if (username === u.username) return res.status(400).json({ error: 'That is already your username.' });
  if (await copiesStaff(username, u)) return res.status(400).json({ error: 'That username looks too much like a member of staff. Please pick another one.' });
  if (isOwner(u) && !ADMIN_USERS.includes(String(u.id))) {
    return res.status(400).json({ error: 'You are the site owner, and the server knows you by this username. Set ADMIN_USERS to your player number (' + u.id + ') on the server first, then try again.' });
  }
  const caseOnly = username.toLowerCase() === u.username_lower;
  const next = nextRename(u);
  if (!caseOnly && !POWER[u.role] && next && next > new Date()) {
    return res.status(400).json({ error: 'You can change your username again on ' + next.toUTCString().slice(0, 16) + '.' });
  }
  const r = await renameUser(u, username, !caseOnly);
  if (!r) return res.status(409).json({ error: 'That username is taken.' });
  liveName(r);
  await logAction('(self)', username, 'username change', 'was ' + u.username, u.id);
  res.json({ user: stats(r) });
}));
app.post('/api/password', auth(async (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  const weak = passwordProblem(newPassword, [req.user.username, req.user.nickname]);
  if (weak) return res.status(400).json({ error: weak });
  if (guessing(req.user, req)) return res.status(429).json({ error: GUESS_MSG });
  if (typeof oldPassword !== 'string' || !(await bcrypt.compare(oldPassword, req.user.pass_hash))) { wrongPassword(req.user, req); return res.status(400).json({ error: 'Your current password is wrong.' }); }
  const r = await db.query('UPDATE users SET pass_hash = $1, token_version = token_version + 1 WHERE id = $2 RETURNING *', [await bcrypt.hash(newPassword, 10), req.user.id]);
  // This device gets a new login. Every other device is logged out.
  const token = sign(r.rows[0]);
  const s = userSock.get(req.user.id);
  if (s && s.token === bearer(req)) s.token = token;
  else endSession(req.user.id, 'Your password was changed. Please log in again.');
  res.json({ ok: true, token });
}));
// A player reports another player. Their recent chat is saved with the report as evidence.
app.post('/api/report', auth(async (req, res) => {
  const b = req.body || {}, u = req.user, tid = Number(b.id);
  const reason = REPORT_REASONS[b.reason] ? b.reason : 'other';
  const details = String(b.details || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  if (!Number.isInteger(tid) || tid <= 0 || tid === u.id) return res.status(400).json({ error: 'You cannot report that player.' });
  const t = await getUser(tid);
  if (!t) return res.status(404).json({ error: 'Player not found.' });
  const rc = (await db.query(`SELECT count(*) FILTER (WHERE target_id = $2 AND created_at > now() - interval '10 minutes') AS same,
    count(*) FILTER (WHERE created_at > now() - interval '1 hour') AS hour FROM reports WHERE reporter_id = $1`, [u.id, tid])).rows[0];
  if (Number(rc.same)) return res.status(429).json({ error: 'You already reported this player a moment ago. Staff will look at it.' });
  if (Number(rc.hour) >= 10) return res.status(429).json({ error: 'You have sent a lot of reports. Please try again later.' });
  const ev = await db.query(`SELECT kind, room, from_name, to_name, text, created_at FROM chat_log
    WHERE from_id = $1 AND (kind <> 'whisper' OR to_id = $2) ORDER BY id DESC LIMIT 15`, [tid, u.id]);
  await db.query('INSERT INTO reports (reporter_id, reporter_name, target_id, target_name, reason, details, evidence) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [u.id, u.username, t.id, t.username, reason, details || null, JSON.stringify(ev.rows.reverse())]);
  const note = JSON.stringify({ type: 'notice', kind: 'foul', text: 'New report: ' + u.username + ' reported ' + t.username + ' (' + REPORT_REASONS[reason] + '). Check the Mod MCP.' });
  userSock.forEach((s) => { if (s.user && POWER[s.user.role] && s.readyState === 1) s.send(note); });
  res.json({ msg: 'Thank you. Your report was sent to the staff team.' });
}));
// Numbers for the home page: players online, registered players and games played
let statsCache = null;
app.get('/api/stats', wrap(async (req, res) => {
  if (!statsCache || Date.now() - statsCache.at > 15000) {
    const r = (await db.query('SELECT (SELECT count(*) FROM users WHERE closed_at IS NULL) AS members, (SELECT count(*) FROM matches) AS games')).rows[0];
    statsCache = { at: Date.now(), members: Number(r.members), games: Number(r.games) };
  }
  res.json({ online: userSock.size, members: statsCache.members, games: statsCache.games });
}));
// The Staff Team page: everyone with a staff role in the game. Display names only, never usernames.
let staffCache = null;
app.get('/api/staff', wrap(async (req, res) => {
  if (!staffCache || Date.now() - staffCache.at > 15000) {
    const r = await db.query(`SELECT * FROM users WHERE closed_at IS NULL AND (banned_until IS NULL OR banned_until < now())
      AND (role IN ('admin', 'mod') OR username_lower = ANY($1) OR id::text = ANY($1)) ORDER BY id`, [ADMIN_USERS]);
    staffCache = { at: Date.now(), rows: r.rows.map((u) => ({ id: u.id, name: disp(u), avatar: u.avatar, flag: u.flag || '', stars: Rank.stars(u.wins, u.losses), joined: u.created_at,
      role: isOwner(u) ? 'owner' : u.role })) };
  }
  res.json({ staff: staffCache.rows.map((s) => Object.assign({ online: userSock.has(s.id) }, s)) });
}));
app.get('/api/top', wrap(async (req, res) => {
  const by = ['rating', 'wins', 'streak'].includes(req.query.by) ? req.query.by : 'rating';
  const c = topCache[by];
  if (c && Date.now() - c.at < 30000) return res.json({ by, minGames: TOP_MIN_GAMES, players: c.rows });
  // 'rating' is the win rating (% of games won). With the same win rating, the player with more wins is higher.
  const order = { rating: '(wins * 1.0 / GREATEST(wins + losses, 1)) DESC, wins DESC', wins: 'wins DESC, losses', streak: 'best_streak DESC, wins DESC' }[by];
  const where = 'AND wins + losses >= ' + TOP_MIN_GAMES;
  const r = await db.query(`SELECT * FROM users WHERE (banned_until IS NULL OR banned_until < now()) AND closed_at IS NULL ${where} ORDER BY ${order}, id LIMIT 100`);
  const rows = r.rows.map(stats);
  topCache[by] = { at: Date.now(), rows };
  res.json({ by, minGames: TOP_MIN_GAMES, players: rows });
}));
function matchRow(x, uid) {
  const won = x.winner_id === uid;
  return { id: x.id, date: x.created_at, mode: x.mode, won,
    opponent: won ? (x.l_nick || x.l_user || x.loser_name) : (x.w_nick || x.w_user || x.winner_name),
    opponentUser: won ? (x.l_user || x.loser_name) : (x.w_user || x.winner_name),
    opponentId: won ? x.loser_id : x.winner_id,
    delta: won ? x.delta : -x.ldelta, reason: x.reason || '',
    score: x.wscore === null || x.lscore === null ? null : won ? [x.wscore, x.lscore] : [x.lscore, x.wscore] };
}
const MATCH_SQL = `SELECT m.*, wu.username AS w_user, wu.nickname AS w_nick, lu.username AS l_user, lu.nickname AS l_nick
    FROM matches m LEFT JOIN users wu ON wu.id = m.winner_id LEFT JOIN users lu ON lu.id = m.loser_id
    WHERE m.winner_id = $1 OR m.loser_id = $1 ORDER BY m.id DESC LIMIT `;
app.get('/api/profile/:key', wrap(async (req, res) => {
  const u = await findPublic(req.params.key);
  if (!u) return res.status(404).json({ error: 'Player not found.' });
  if (isClosed(u)) return res.status(404).json({ error: 'This account is closed.' });
  const m = await db.query(MATCH_SQL + '100', [u.id]);
  // The room an online player is in. The Moderator Room is never shown.
  const live = userSock.get(u.id), room = live && live.hall >= 1 && live.hall <= ROOM_COUNT ? live.hall : 0;
  const md = await db.query('SELECT mode, count(*) FILTER (WHERE winner_id = $1) AS w, count(*) FILTER (WHERE loser_id = $1) AS l FROM matches WHERE winner_id = $1 OR loser_id = $1 GROUP BY mode', [u.id]);
  res.json({ profile: Object.assign(stats(u), {
    country: u.flag || u.country || '', minGames: TOP_MIN_GAMES, banned: isBanned(u), lastSeen: u.last_seen,
    status: userSock.has(u.id) ? statusOf(u.id) : 'offline', room, roomName: room ? roomLabel(room) : '',
    modes: md.rows.map((x) => ({ mode: x.mode, wins: Number(x.w), losses: Number(x.l) })),
    recent: m.rows.map((x) => matchRow(x, u.id))
  }) });
}));

// ---------- Staff actions (forum Mod MCP and in-game commands) ----------
// me = req.staff (with can()) or a game staff member. Returns { status, body }.
const ACTION_PERMS = { warn: 'warn', message: 'message', mute: 'mute', unmute: 'mute', kick: 'kick', resetnick: 'resetnick', note: 'note',
  ban: 'ban', unban: 'ban', rename: 'rename', setrole: 'roles', setstats: 'setstats', resetpw: 'resetpw', resetstats: 'resetstats',
  close: 'close', reopen: 'close', chatcolor: 'chatcolor' };
const ROLE_WORDS = { user: 'normal player', mod: 'game moderator', admin: 'game admin' };
const LOG_NAMES = { resetpw: 'reset password', close: 'close account', reopen: 'reopen account', chatcolor: 'chat colour' };
// Chat text colours. The chat box is dark blue, so dark colours cannot be read there. Red and pink like the staff colours are only for staff.
const STAFF_COLORS = [[255, 75, 75], [255, 121, 214]]; // game admin and game moderator, the same as --admin and --mod in index.html
function chatColorProblem(hex, role) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), lin = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  if (0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2] < 0.18) return 'That colour is too dark to read in the chat. Pick a lighter one.';
  if (!POWER[role] && STAFF_COLORS.some((s) => Math.hypot(s[0] - c[0], s[1] - c[1], s[2] - c[2]) < 60)) return 'That is too close to a staff colour, so players could think they are staff. Pick another one.';
  return '';
}
// Warning ladder: after enough warnings in 30 days the player is muted or banned automatically (set in Mod MCP > Settings)
async function warnLadder(u) {
  if (!(SET.warnMuteAt > 0) && !(SET.warnBanAt > 0)) return '';
  const n = Number((await db.query("SELECT count(*) AS n FROM mod_log WHERE target_id = $1 AND action = 'warn' AND created_at > now() - interval '30 days'", [u.id])).rows[0].n);
  const s = userSock.get(u.id);
  if (SET.warnBanAt > 0 && n >= SET.warnBanAt && !isBanned(u)) {
    const m = SET.warnBanMins, until = m ? new Date(Date.now() + m * 60000) : new Date('9999-12-31T00:00:00Z');
    const reason = n + ' warnings in 30 days';
    await db.query('UPDATE users SET banned_until = $1, ban_reason = $2 WHERE id = $3', [until, reason, u.id]);
    removeUser(u.id, 'Your account has been banned ' + banText(until, reason));
    topReset();
    await logAction('Warning ladder', u.username, 'auto ban', (m ? m + ' min' : 'permanent') + ' | ' + reason, u.id);
    return ' Automatic ban: ' + reason + '.';
  }
  if (SET.warnMuteAt > 0 && n >= SET.warnMuteAt) {
    const m = SET.warnMuteMins || 60, until = new Date(Date.now() + m * 60000);
    await db.query('UPDATE users SET muted_until = $1 WHERE id = $2', [until, u.id]);
    if (s && s.user) s.user.mutedUntil = until.getTime();
    send(s, { type: 'notice', kind: 'foul', text: 'You have been muted for ' + m + ' minutes after ' + n + ' warnings.' });
    await logAction('Warning ladder', u.username, 'auto mute', m + ' min | ' + n + ' warnings in 30 days', u.id);
    return ' Automatic mute: ' + m + ' minutes (' + n + ' warnings).';
  }
  return '';
}
async function staffAction(me, b) {
  b = b || {};
  const act = String(b.action || ''), reason = String(b.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const fail = (status, error) => ({ status, body: { error } });
  const need = ACTION_PERMS[act];
  if (!need) return fail(400, 'Unknown action.');
  if (!can(me, need)) return fail(403, 'You do not have permission to do that. Ask an admin.');
  const tid = Number(b.id);
  const u = Number.isInteger(tid) && tid > 0 ? await getUser(tid) : await findUser(b.name);
  if (!u) return fail(404, 'Player not found.');
  if (act === 'note') {
    if (!reason) return fail(400, 'Type the note first.');
    await logAction(me.username, u.username, 'note', reason, u.id);
    return { status: 200, body: { msg: 'Note saved.' } };
  }
  // A colour does no harm, so admins may give one to anybody, themselves included
  const free = act === 'chatcolor' && (me.owner || me.role === 'admin');
  if (u.id === me.id && !free) return fail(400, 'You cannot use this on yourself.');
  if (!free && (isOwner(u) || (!me.owner && (POWER[u.role] || 0) >= POWER[me.role]))) return fail(403, 'You cannot act on ' + u.username + '.');
  const mins = Math.max(0, Math.min(525600, Math.round(Number(b.minutes) || 0))), s = userSock.get(u.id);
  let msg = '', extra = '', more = {};
  switch (act) {
    case 'warn':
      send(s, { type: 'notice', kind: 'foul', text: 'Warning from staff: ' + (reason || 'please follow the rules.') });
      msg = s ? 'Warning sent.' : 'Warning logged (the player is offline).'; break;
    case 'message':
      if (!reason) return fail(400, 'Type the message first.');
      if (!s) return fail(400, u.username + ' is not online.');
      send(s, { type: 'notice', kind: 'good', text: 'Message from staff: ' + reason });
      msg = 'Message sent.'; break;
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
    case 'chatcolor': {
      const col = String(b.color || '').trim().toLowerCase();
      if (col && !/^#[0-9a-f]{6}$/.test(col)) return fail(400, 'Pick a colour first.');
      const bad = col ? chatColorProblem(col, isOwner(u) ? 'admin' : u.role) : '';
      if (bad) return fail(400, bad);
      await db.query('UPDATE users SET chat_color = $1 WHERE id = $2', [col || null, u.id]);
      if (s && s.user) s.user.color = col;
      extra = (u.chat_color || 'normal') + ' -> ' + (col || 'normal');
      msg = col ? 'Chat colour saved. Their next message shows it.' : 'Chat colour removed.'; break;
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
      if (b.ipban && u.last_ip) {
        if (!can(me, 'ipban')) extra = 'IP not banned: you do not have permission to ban IPs';
        else if (await ownerOnIp(u.last_ip)) extra = 'IP not banned: a site owner uses it';
        else { await addIpBan(u.last_ip, reason || 'Banned with ' + u.username, me.username, mins ? until : null); extra = 'IP ' + u.last_ip + ' banned too'; }
      }
      msg = 'Banned ' + (mins ? 'for ' + mins + ' minutes' : 'permanently') + (extra ? ' (' + extra + ').' : '.'); topReset(); break;
    }
    case 'unban':
      await db.query('UPDATE users SET banned_until = NULL, ban_reason = NULL WHERE id = $1', [u.id]);
      msg = 'Unbanned.' + (u.last_ip && ipBanned(u.last_ip) ? ' Their IP is still banned: remove it under Bans if needed.' : ''); topReset(); break;
    case 'setrole': {
      const role = ['user', 'mod', 'admin'].includes(b.role) ? b.role : 'user';
      if (role === 'admin' && !me.owner) return fail(403, 'Only site owners can make game admins.');
      await db.query('UPDATE users SET role = $1 WHERE id = $2', [role, u.id]);
      // Somebody who is not staff any more cannot keep a chat colour that looks like a staff colour
      if (u.chat_color && chatColorProblem(u.chat_color, role)) { await db.query('UPDATE users SET chat_color = NULL WHERE id = $1', [u.id]); if (s && s.user) s.user.color = ''; }
      if (s && s.user) { s.user.role = role; touch(s.hall); send(s, { type: 'refresh', text: 'You are now a ' + ROLE_WORDS[role] + '.' }); }
      if (s && role === 'user' && s.hall === STAFF_ROOM && !userTable.has(u.id)) { leaveHall(s); send(s, { type: 'exited' }); }
      msg = u.username + ' is now a ' + ROLE_WORDS[role] + '.' + (CTX.forumRole ? await CTX.forumRole(u.id) : ''); break;
    }
    case 'setstats': {
      const wins = clampInt(b.wins, 0, 1000000), losses = clampInt(b.losses, 0, 1000000), best = clampInt(b.bestStreak, 0, 100000);
      const r = await db.query('UPDATE users SET wins = $1, losses = $2, best_streak = $3, streak = LEAST(streak, $3) WHERE id = $4 RETURNING *', [wins, losses, best, u.id]);
      setLive(r.rows[0]); topReset();
      send(s, { type: 'refresh', text: 'Your stats were updated by staff.' });
      extra = 'wins ' + u.wins + '->' + wins + ', losses ' + u.losses + '->' + losses + ', best streak ' + u.best_streak + '->' + best;
      msg = 'Stats updated.'; break;
    }
    case 'resetpw': {
      const pw = tempPassword();
      await db.query('UPDATE users SET pass_hash = $1, token_version = token_version + 1 WHERE id = $2', [await bcrypt.hash(pw, 10), u.id]);
      endSession(u.id, 'Staff reset your password. Please log in with the new one.');
      more = { password: pw };
      msg = 'Password reset, and they were logged out everywhere. Give the temporary password to ' + u.username + ' privately.'; break;
    }
    case 'resetstats':
      await db.query('UPDATE users SET wins = 0, losses = 0, rating = $1, streak = 0, best_streak = 0 WHERE id = $2', [START_RATING, u.id]);
      if (s && s.user) { Object.assign(s.user, { wins: 0, losses: 0, rating: START_RATING }); touch(s.hall); send(s, { type: 'refresh', text: 'Your stats were reset by staff.' }); }
      msg = 'Stats reset.'; topReset(); break;
    // Close an account: nothing is deleted. The player is signed out and cannot log in until it is reopened.
    case 'close': {
      if (isClosed(u)) return fail(400, 'This account is already closed.');
      const cat = CLOSE_CATS.includes(b.category) ? b.category : 'other';
      await db.query('UPDATE users SET closed_at = now(), closed_by = $1, close_reason = $2, close_category = $3 WHERE id = $4', [me.username, reason || null, cat, u.id]);
      removeUser(u.id, CLOSED_MSG);
      topReset();
      extra = cat;
      msg = 'Account closed. Nothing was deleted: reopen it any time from Closed accounts.'; break;
    }
    case 'reopen':
      if (!isClosed(u)) return fail(400, 'This account is not closed.');
      await db.query('UPDATE users SET closed_at = NULL, closed_by = NULL, close_reason = NULL, close_category = NULL WHERE id = $1', [u.id]);
      topReset();
      msg = 'Account reopened. ' + u.username + ' can log in again.' + (isBanned(u) ? ' Note: they are still banned.' : ''); break;
    default: return fail(400, 'Unknown action.');
  }
  const detail = [(act === 'mute' || act === 'ban') ? (mins ? mins + ' min' : (act === 'ban' ? 'permanent' : '10 min')) : '', act === 'setrole' ? b.role : '', extra, reason].filter(Boolean).join(' | ');
  await logAction(me.username, u.username, LOG_NAMES[act] || act, detail, u.id);
  if (act === 'warn') {
    try { msg += await warnLadder(u); } catch (e) { console.error('Warning ladder failed:', e.message); }
  }
  return { status: 200, body: Object.assign({ msg }, more) };
}
function onlineList(showIp) {
  const list = [];
  userSock.forEach((s) => {
    if (!s.user) return;
    const u = s.user;
    list.push({ id: u.id, name: u.name, username: u.username, role: u.role, room: s.hall, status: statusOf(u.id), avatar: u.avatar,
      rating: u.rating, stars: Rank.stars(u.wins, u.losses), muted: u.mutedUntil > Date.now(), since: s.since || 0,
      ip: showIp ? (s.ip || '') : undefined });
  });
  list.sort((a, b) => a.username.localeCompare(b.username));
  return list;
}
function announce(from, fromId, role, text) {
  const out = JSON.stringify({ type: 'chat', scope: 'all', ann: true, from, fromId: fromId || 0, role, text });
  wss.clients.forEach((c) => { if (c.user && c.readyState === 1) c.send(out); });
  logChat('announce', 0, null, fromId || null, from, null, null, text);
}

// ---------- Forum Mod MCP API (forum page only) ----------
// The last backup (written by backup.sh, times in seconds) and the space on the disk, for the MCP. null when not known.
async function backupStatus() {
  try {
    const b = JSON.parse(await fsp.readFile(process.env.BACKUP_STATUS || '/var/lib/8ballers-backup/backup-status.json', 'utf8'));
    return { ok: b.ok === true, at: Number(b.at) * 1000 || 0, good: Number(b.good) * 1000 || 0, size: Number(b.size) || 0, secs: Number(b.secs) || 0, count: Number(b.count) || 0, total: Number(b.total) || 0, message: String(b.message || '').slice(0, 200) };
  } catch (e) { return null; }
}
async function diskSpace() {
  try { const d = await fsp.statfs('/'); return { total: d.blocks * d.bsize, free: d.bavail * d.bsize }; } catch (e) { return null; }
}
app.get('/api/mcp/overview', mcp(async (req, res) => {
  const ipOk = req.staff.can('ips');
  const t0 = Date.now();
  await db.query('SELECT 1');
  const dbMs = Date.now() - t0;
  const c = (await db.query(`SELECT (SELECT count(*) FROM users) AS users,
    (SELECT count(*) FROM users WHERE created_at > now() - interval '24 hours') AS new24,
    (SELECT count(*) FROM matches WHERE created_at > now() - interval '24 hours') AS games24,
    (SELECT count(*) FROM users WHERE banned_until > now()) AS bans,
    (SELECT count(*) FROM users WHERE muted_until > now()) AS mutes,
    (SELECT count(*) FROM users WHERE closed_at IS NOT NULL) AS closed,
    (SELECT count(*) FROM chat_log WHERE created_at > now() - interval '24 hours') AS chat24,
    (SELECT count(*) FROM reports WHERE status = 'open') AS reports,
    (SELECT count(*) FROM ip_bans WHERE expires_at IS NULL OR expires_at > now()) AS ipbans,
    (SELECT coalesce(max(online), 0) FROM stat_samples WHERE at > date_trunc('day', now())) AS peak_today,
    (SELECT coalesce(max(online), 0) FROM stat_samples) AS peak_all,
    pg_database_size(current_database()) AS dbsize`)).rows[0];
  let playing = 0, waiting = 0;
  tables.forEach((t) => { if (t.phase === 'playing') playing++; else if (t.phase === 'waiting') waiting++; });
  const [log, signups] = await Promise.all([
    db.query('SELECT * FROM mod_log ORDER BY id DESC LIMIT 8'),
    db.query('SELECT id, username, nickname, avatar, created_at, reg_ip FROM users ORDER BY id DESC LIMIT 8')
  ]);
  const [backup, disk] = await Promise.all([backupStatus(), diskSpace()]);
  res.json({ staff: { name: req.staff.display, role: req.staff.role, owner: req.staff.owner, uid: req.staff.uid, perms: req.staff.perms },
    online: userSock.size, rooms: roomCounts(), roomCount: ROOM_COUNT, tourRoom: TOUR_ROOM, staffRoom: STAFF_ROOM, roomLimit: ROOM_LIMIT, playing, waiting,
    roomState: roomStateOut(), roomKickMax: ROOM_KICK_MAX,
    users: Number(c.users), new24: Number(c.new24), games24: Number(c.games24), bans: Number(c.bans), mutes: Number(c.mutes), chat24: Number(c.chat24),
    reports: Number(c.reports), ipBans: Number(c.ipbans), closed: Number(c.closed),
    peakToday: Math.max(Number(c.peak_today), userSock.size), peak30: Math.max(Number(c.peak_all), userSock.size),
    settings: { maintenance: SET.maintenance, registrations: SET.registrations, slowMode: SET.slowMode, filterMode: SET.filterMode, motd: SET.motd },
    server: { uptime: Math.round(process.uptime()), mem: process.memoryUsage().rss, load: os.loadavg()[0], cpus: os.cpus().length, freemem: os.freemem(), totalmem: os.totalmem(),
      db: Number(c.dbsize), dbMs, node: process.version, version: VERSION.commit, versionDate: VERSION.date, started: VERSION.started, sockets: wss.clients.size, backup, disk },
    recent: req.staff.can('modlog') ? log.rows : [],
    signups: signups.rows.map((u) => ({ id: u.id, username: u.username, nickname: u.nickname || '', avatar: u.avatar, created: u.created_at, ip: ipOk ? (u.reg_ip || '') : undefined, online: userSock.has(u.id) }))
  });
}));
app.get('/api/mcp/charts', mcp(async (req, res) => {
  const range = ['24h', '7d', '30d'].includes(req.query.range) ? req.query.range : '24h';
  const bin = { '24h': '15 minutes', '7d': '2 hours', '30d': '1 day' }[range], span = { '24h': '24 hours', '7d': '7 days', '30d': '30 days' }[range];
  const [online, daily, modes] = await Promise.all([
    db.query(`SELECT date_bin($1::interval, at, TIMESTAMPTZ '2000-01-01 00:00:00+00') AS t, max(online) AS online, max(playing) AS playing
      FROM stat_samples WHERE at > now() - $2::interval GROUP BY 1 ORDER BY 1`, [bin, span]),
    db.query(`SELECT d::date AS day,
      (SELECT count(*) FROM users WHERE created_at >= d AND created_at < d + interval '1 day') AS signups,
      (SELECT count(*) FROM matches WHERE created_at >= d AND created_at < d + interval '1 day') AS games,
      (SELECT count(*) FROM chat_log WHERE created_at >= d AND created_at < d + interval '1 day') AS chat
      FROM generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') AS d ORDER BY d`),
    db.query("SELECT mode, count(*) AS n FROM matches WHERE created_at > now() - interval '30 days' GROUP BY mode ORDER BY n DESC")
  ]);
  res.json({ range,
    online: online.rows.map((x) => ({ t: x.t, online: Number(x.online), playing: Number(x.playing) })),
    daily: daily.rows.map((x) => ({ day: x.day, signups: Number(x.signups), games: Number(x.games), chat: Number(x.chat) })),
    modes: modes.rows.map((x) => ({ mode: x.mode, n: Number(x.n) })) });
}));
app.get('/api/mcp/online', mcp(async (req, res) => res.json({ users: onlineList(req.staff.can('ips')) })));
app.get('/api/mcp/tables', mcp(async (req, res) => {
  const list = [];
  tables.forEach((t) => {
    list.push({ id: t.id, room: t.hall, mode: t.opts.mode, phase: t.phase, watchers: t.watchers.size, started: t.started || 0, shots: t.shots || 0,
      spectators: !!t.opts.spectators, score: t.state && t.state.score ? t.state.score : null, cur: t.state ? t.state.cur : 0, bot: t.opts.bot || '',
      players: t.players.map((p) => ({ id: p.id, name: p.name, bot: !!p.bot, online: !!p.bot || !!p.ws })) });
  });
  list.sort((a, b) => a.room - b.room || a.id - b.id);
  res.json({ tables: list });
}));
// by = username, nickname or email. Without it: username, nickname, player number, IP address, and email when there is an @ in it.
// Only staff with the emails permission can search by email or see one.
app.get('/api/mcp/search', mcp(async (req, res) => {
  const q = String(req.query.q || '').replace(/\0/g, '').trim().replace(/^[#@]/, '').slice(0, 254), ipOk = req.staff.can('ips'), mailOk = req.staff.can('emails'), low = q.toLowerCase();
  const by = ['username', 'nickname', 'email'].includes(req.query.by) ? req.query.by : '', withMail = mailOk && (by === 'email' || (!by && q.includes('@')));
  if (by === 'email' && !mailOk) return res.status(403).json({ error: 'You do not have permission to search by email.' });
  let r;
  if (!q) {
    r = await db.query('SELECT * FROM users ORDER BY id DESC LIMIT 30'); // nothing typed: the newest players
  } else if (!by && ipOk && /^[0-9a-f.:]{3,}$/i.test(q) && /[.:]/.test(q)) {
    r = await db.query('SELECT * FROM users WHERE last_ip = $1 OR reg_ip = $1 ORDER BY last_seen DESC NULLS LAST LIMIT 40', [q]);
  } else {
    // Nicknames in fancy letters are found by typing them in normal letters
    let ids = [];
    const plain = (s) => String(Rank.tightName(s) || '').toLowerCase(), want = plain(q);
    if (by !== 'username' && by !== 'email' && want) ids = (await db.query("SELECT id, nickname FROM users WHERE nickname <> ''")).rows.filter((x) => plain(x.nickname).includes(want)).slice(0, 200).map((x) => x.id);
    const where = { username: 'username_lower LIKE $1', nickname: "(lower(coalesce(nickname, '')) LIKE $1 OR id = ANY($3))", email: 'email LIKE $1' }[by] ||
      "(username_lower LIKE $1 OR lower(coalesce(nickname, '')) LIKE $1 OR id::text = $2 OR id = ANY($3)" + (withMail ? ' OR email LIKE $1' : '') + ')';
    r = await db.query(`SELECT * FROM users WHERE $3::int[] IS NOT NULL AND $2::text IS NOT NULL AND ${where}
      ORDER BY (username_lower = $2 OR lower(coalesce(nickname, '')) = $2${by ? '' : ' OR id::text = $2'}${withMail ? ' OR email = $2' : ''}) DESC, last_seen DESC NULLS LAST LIMIT 40`, ['%' + like(low) + '%', low, ids]);
  }
  res.json({ users: r.rows.map((u) => ({ id: u.id, username: u.username, nickname: u.nickname || '', avatar: u.avatar, role: u.role, email: withMail ? u.email || '' : undefined, winRate: Rank.winRate(u.wins, u.losses),
    games: u.wins + u.losses, stars: Rank.stars(u.wins, u.losses), banned: isBanned(u), muted: isMuted(u), closed: isClosed(u),
    online: userSock.has(u.id), lastSeen: u.last_seen, created: u.created_at })) });
}));
app.get('/api/mcp/user/:key', mcp(async (req, res) => {
  const u = await findByKey(req.params.key);
  if (!u) return res.status(404).json({ error: 'Player not found.' });
  const wh = req.staff.can('whispers'), ipOk = req.staff.can('ips'), s = userSock.get(u.id), ips = [...new Set([u.last_ip, u.reg_ip].filter(Boolean))];
  const logWhere = 'target_id = $1 OR (target_id IS NULL AND lower(target) = lower($2))';
  const [m, chat, log, linked, counts, reps, rc] = await Promise.all([
    db.query(MATCH_SQL + '15', [u.id]),
    db.query(`SELECT c.*, tu.username AS t_user, tu.nickname AS t_nick FROM chat_log c LEFT JOIN users tu ON tu.id = c.to_id
      WHERE (c.from_id = $1 OR c.to_id = $1)` + (wh ? '' : " AND c.kind <> 'whisper'") + ' ORDER BY c.id DESC LIMIT 40', [u.id]),
    db.query('SELECT * FROM mod_log WHERE ' + logWhere + ' ORDER BY id DESC LIMIT 80', [u.id, u.username]),
    ips.length ? db.query('SELECT id, username, nickname, banned_until, closed_at, last_seen FROM users WHERE id <> $1 AND (last_ip = ANY($2) OR reg_ip = ANY($2)) ORDER BY last_seen DESC NULLS LAST LIMIT 20', [u.id, ips]) : Promise.resolve({ rows: [] }),
    db.query('SELECT action, count(*) AS n FROM mod_log WHERE ' + logWhere + ' GROUP BY action', [u.id, u.username]),
    db.query('SELECT id, reporter_id, reporter_name, reason, details, status, created_at FROM reports WHERE target_id = $1 ORDER BY id DESC LIMIT 20', [u.id]),
    db.query("SELECT (SELECT count(*) FROM reports WHERE target_id = $1) AS against, (SELECT count(*) FROM reports WHERE target_id = $1 AND status = 'open') AS open, (SELECT count(*) FROM reports WHERE reporter_id = $1) AS made", [u.id])
  ]);
  const cnt = {};
  counts.rows.forEach((x) => { cnt[x.action] = Number(x.n); });
  res.json({
    user: Object.assign(stats(u), {
      bannedUntil: isBanned(u) ? u.banned_until : null, banReason: u.ban_reason, mutedUntil: isMuted(u) ? u.muted_until : null,
      lastSeen: u.last_seen, online: !!s, room: s ? s.hall : 0, status: s ? statusOf(u.id) : 'offline', protected: isOwner(u),
      closedAt: u.closed_at || null, closedBy: u.closed_by || '', closeReason: u.close_reason || '', closeCategory: u.close_category || '', chatColor: u.chat_color || '',
      regIp: ipOk ? (u.reg_ip || '') : undefined, lastIp: ipOk ? (u.last_ip || '') : undefined, email: req.staff.can('emails') ? (u.email || '') : undefined, gender: req.staff.can('emails') ? (u.gender || '') : undefined,
      ipBans: ipOk ? ips.filter((ip) => ipBanned(ip)) : undefined
    }),
    counts: cnt,
    reportCounts: { against: Number(rc.rows[0].against), open: Number(rc.rows[0].open), made: Number(rc.rows[0].made) },
    reports: reps.rows.map((x) => ({ id: x.id, reporterId: x.reporter_id, reporter: x.reporter_name, reason: REPORT_REASONS[x.reason] || x.reason, details: x.details || '', status: x.status, when: x.created_at })),
    matches: m.rows.map((x) => matchRow(x, u.id)),
    chat: chat.rows.map((x) => ({ when: x.created_at, kind: x.kind, room: x.room, mine: x.from_id === u.id, from: x.from_name, to: x.t_nick || x.t_user || x.to_name || '', text: x.text })),
    log: log.rows,
    linked: linked.rows.map((x) => ({ id: x.id, username: x.username, nickname: x.nickname || '', banned: isBanned(x), closed: !!x.closed_at, lastSeen: x.last_seen }))
  });
}));
app.post('/api/mcp/action', mcp(async (req, res) => {
  const r = await staffAction(req.staff, req.body);
  res.status(r.status).json(r.body);
}));
// Closed accounts: everything is kept, Reopen brings it all back
app.get('/api/mcp/closed', mcp(async (req, res) => {
  const r = await db.query(`SELECT id, username, nickname, avatar, wins, losses, last_seen, closed_at, closed_by, close_reason, close_category
    FROM users WHERE closed_at IS NOT NULL ORDER BY closed_at DESC LIMIT 500`);
  res.json({ rows: r.rows.map((u) => ({ id: u.id, username: u.username, nickname: u.nickname || '', avatar: u.avatar, games: u.wins + u.losses, lastSeen: u.last_seen,
    closedAt: u.closed_at, closedBy: u.closed_by || '', reason: u.close_reason || '', category: u.close_category || 'other' })) });
}, 'close'));
// MCP permissions (forum admins only): which forum moderators can do what
app.get('/api/mcp/perms', mcp(async (req, res) => {
  const r = await db.query(`SELECT * FROM mcp_staff ORDER BY (role = 'admin') DESC, lower(coalesce(name, '')), uid`);
  r.rows.forEach((x) => MCPSTAFF.set(x.uid, x));
  res.json({ list: MCP_PERMS, me: req.staff.uid, staff: r.rows.map((x) => {
    const owner = MCP_OWNERS.includes(String(x.uid));
    return { uid: x.uid, name: x.name || 'Forum user #' + x.uid, role: x.role || 'mod', owner, all: x.role === 'admin' || owner,
      custom: !!x.perms, perms: permsFor(x.role, owner, x), lastSeen: x.last_seen, updatedBy: x.updated_by || '', updatedAt: x.updated_at };
  }) });
}, 'admin'));
app.post('/api/mcp/perms', mcp(async (req, res) => {
  const b = req.body || {}, uid = Number(b.uid);
  if (!Number.isInteger(uid) || uid <= 0 || uid > 2147483647) return res.status(400).json({ error: 'Enter the forum user number.' });
  if (uid === req.staff.uid) return res.status(400).json({ error: 'You cannot change your own permissions.' });
  if (MCP_OWNERS.includes(String(uid))) return res.status(400).json({ error: 'Site owners always have every permission.' });
  const row = MCPSTAFF.get(uid) || (await db.query('SELECT * FROM mcp_staff WHERE uid = $1', [uid])).rows[0] || null;
  const name = row && row.name ? row.name : (String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Forum user #' + uid);
  if (b.remove) {
    await db.query('DELETE FROM mcp_staff WHERE uid = $1', [uid]);
    MCPSTAFF.delete(uid);
    await logAction(req.staff.username, name + ' (forum)', 'mcp permissions', 'removed from the list (moderator defaults apply if they open the MCP again)');
    return res.json({ msg: name + ' was removed from the list.' });
  }
  if (row && row.role === 'admin') return res.status(400).json({ error: 'Forum admins always have every permission. To limit them, move them to a moderator group in the forum Admin CP.' });
  let perms = null;
  if (!b.reset) {
    const inp = b.perms && typeof b.perms === 'object' ? b.perms : {};
    perms = {};
    MCP_PERMS.forEach((p) => { perms[p.key] = inp[p.key] === true; });
  }
  const r = await db.query(`INSERT INTO mcp_staff (uid, name, role, perms, updated_by, updated_at) VALUES ($1, $2, 'mod', $3::jsonb, $4, now())
    ON CONFLICT (uid) DO UPDATE SET perms = EXCLUDED.perms, updated_by = EXCLUDED.updated_by, updated_at = now() RETURNING *`,
    [uid, name, perms ? JSON.stringify(perms) : null, req.staff.username]);
  MCPSTAFF.set(uid, r.rows[0]);
  const on = perms ? MCP_PERMS.filter((p) => perms[p.key]).map((p) => p.key) : [];
  await logAction(req.staff.username, name + ' (forum)', 'mcp permissions',
    !perms ? 'reset to moderator defaults' : perms.access ? on.length + ' of ' + MCP_PERMS.length + ': ' + on.join(', ') : 'MCP access switched off');
  res.json({ msg: perms ? 'Permissions saved for ' + name + '. They apply straight away.' : name + ' now has the moderator defaults.' });
}, 'admin'));
app.get('/api/mcp/chatlog', mcp(async (req, res) => {
  const r = await chatLogQuery(req.query, req.staff.can('whispers'));
  res.status(r.status).json(r.body);
}, 'chatlog'));
app.get('/api/mcp/modlog', mcp(async (req, res) => {
  const q = req.query || {}, where = [], args = [];
  const add = (sql, v) => { args.push(v); where.push(sql.replace('?', '$' + args.length)); };
  if (q.staff) add('staff ILIKE ?', '%' + like(q.staff) + '%');
  if (q.target) add('target ILIKE ?', '%' + like(q.target) + '%');
  if (q.action) add('action = ?', String(q.action).slice(0, 40));
  const before = Number(q.before);
  if (Number.isInteger(before) && before > 0) add('id < ?', before);
  const r = await db.query('SELECT * FROM mod_log' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id DESC LIMIT 100', args);
  const st = before ? null : await db.query(`SELECT staff, count(*) AS n, max(created_at) AS last FROM mod_log
    WHERE staff <> '(self)' AND created_at > now() - interval '30 days' GROUP BY staff ORDER BY n DESC LIMIT 20`);
  res.json({ rows: r.rows, staffStats: st ? st.rows.map((x) => ({ staff: x.staff, n: Number(x.n), last: x.last })) : null });
}, 'modlog'));
app.get('/api/mcp/bans', mcp(async (req, res) => {
  const ipOk = req.staff.can('ips'), ipb = req.staff.can('ipban');
  const [b, mu, ip] = await Promise.all([
    db.query('SELECT id, username, nickname, avatar, banned_until, ban_reason, last_ip FROM users WHERE banned_until > now() ORDER BY banned_until'),
    db.query(`SELECT u.id, u.username, u.nickname, u.avatar, u.muted_until, m.staff, m.detail FROM users u
      LEFT JOIN LATERAL (SELECT staff, detail FROM mod_log WHERE target_id = u.id AND action IN ('mute', 'auto mute') ORDER BY id DESC LIMIT 1) m ON true
      WHERE u.muted_until > now() ORDER BY u.muted_until`),
    ipb ? db.query(`SELECT i.*, (SELECT count(*) FROM users u WHERE u.last_ip = i.ip OR u.reg_ip = i.ip) AS accounts FROM ip_bans i
      WHERE i.expires_at IS NULL OR i.expires_at > now() ORDER BY i.created_at DESC`) : Promise.resolve({ rows: [] })
  ]);
  res.json({ canIpBan: ipb, bans: b.rows.map((x) => ({ id: x.id, username: x.username, nickname: x.nickname, avatar: x.avatar, banned_until: x.banned_until, ban_reason: x.ban_reason, last_ip: ipOk ? x.last_ip : undefined })),
    mutes: mu.rows.map((x) => ({ id: x.id, username: x.username, nickname: x.nickname, avatar: x.avatar, muted_until: x.muted_until, by: x.staff || '',
      reason: String(x.detail || '').split(' | ').slice(1).join(' | ') })),
    ipBans: ip.rows.map((x) => ({ ip: x.ip, reason: x.reason, staff: x.staff, created: x.created_at, expires: x.expires_at, accounts: Number(x.accounts) })) });
}));
app.post('/api/mcp/ipban/add', mcp(async (req, res) => {
  const b = req.body || {}, ip = String(b.ip || '').trim().slice(0, 64), reason = String(b.reason || '').trim().slice(0, 200);
  if (!net.isIP(ip)) return res.status(400).json({ error: 'Enter a valid IP address, for example 81.2.3.4' });
  if (await ownerOnIp(ip)) return res.status(403).json({ error: 'That IP address is used by a site owner account.' });
  const mins = clampInt(b.minutes, 0, 525600), until = mins ? new Date(Date.now() + mins * 60000) : null;
  await addIpBan(ip, reason, req.staff.username, until);
  await logAction(req.staff.username, null, 'ip ban', ip + ' | ' + (mins ? mins + ' min' : 'permanent') + (reason ? ' | ' + reason : ''));
  res.json({ msg: 'IP ' + ip + ' banned ' + (mins ? 'for ' + mins + ' minutes.' : 'permanently.') });
}, 'ipban'));
app.post('/api/mcp/ipban/remove', mcp(async (req, res) => {
  const ip = String((req.body && req.body.ip) || '').trim().slice(0, 64);
  const r = await db.query('DELETE FROM ip_bans WHERE ip = $1 RETURNING ip', [ip]);
  if (!r.rows.length) return res.status(404).json({ error: 'That IP is not banned.' });
  await loadIpBans();
  await logAction(req.staff.username, null, 'ip unban', ip);
  res.json({ msg: 'IP ' + ip + ' unbanned.' });
}, 'ipban'));
app.get('/api/mcp/reports', mcp(async (req, res) => {
  const st = ['open', 'closed', 'all'].includes(req.query.status) ? req.query.status : 'open', where = [], args = [];
  if (st !== 'all') { args.push(st); where.push('r.status = $' + args.length); }
  const before = Number(req.query.before);
  if (Number.isInteger(before) && before > 0) { args.push(before); where.push('r.id < $' + args.length); }
  const r = await db.query(`SELECT r.*, tu.username AS t_user, tu.nickname AS t_nick, tu.avatar AS t_avatar, tu.banned_until AS t_ban, tu.muted_until AS t_mute, tu.closed_at AS t_closed,
    (SELECT count(*) FROM reports x WHERE x.target_id = r.target_id) AS t_total
    FROM reports r LEFT JOIN users tu ON tu.id = r.target_id` + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY r.id DESC LIMIT 50', args);
  const open = (await db.query("SELECT count(*) AS n FROM reports WHERE status = 'open'")).rows[0].n;
  res.json({ open: Number(open), rows: r.rows.map((x) => ({
    id: x.id, when: x.created_at, status: x.status, reason: REPORT_REASONS[x.reason] || x.reason, details: x.details || '',
    reporterId: x.reporter_id, reporter: x.reporter_name, targetId: x.target_id, target: x.t_nick || x.t_user || x.target_name, targetUser: x.t_user || x.target_name,
    targetAvatar: x.t_avatar || 0, targetBanned: !!(x.t_ban && new Date(x.t_ban) > new Date()), targetMuted: !!(x.t_mute && new Date(x.t_mute) > new Date()),
    targetClosed: !!x.t_closed, targetTotal: Number(x.t_total), evidence: x.evidence || [], handledBy: x.handled_by, handledAt: x.handled_at, note: x.note || ''
  })) });
}, 'reports'));
app.post('/api/mcp/report/update', mcp(async (req, res) => {
  const b = req.body || {}, id = Number(b.id), status = b.status === 'open' ? 'open' : 'closed', note = String(b.note || '').trim().slice(0, 300);
  const r = await db.query("UPDATE reports SET status = $2, note = COALESCE(NULLIF($3, ''), note), handled_by = $4, handled_at = now() WHERE id = $1 RETURNING *",
    [id, status, note, req.staff.username]);
  if (!r.rows.length) return res.status(404).json({ error: 'Report not found.' });
  const x = r.rows[0];
  await logAction(req.staff.username, x.target_name, status === 'closed' ? 'report closed' : 'report reopened', '#' + id + (note ? ' | ' + note : ''), x.target_id);
  res.json({ msg: status === 'closed' ? 'Report closed.' : 'Report reopened.' });
}, 'reports'));
app.get('/api/mcp/matches', mcp(async (req, res) => {
  const q = req.query || {}, where = [], args = [];
  const who = String(q.user || '').trim().replace(/^[#@]/, '');
  if (who) {
    const u = await findByKey(who);
    if (!u) return res.status(404).json({ error: 'Player not found.' });
    args.push(u.id); where.push('(m.winner_id = $' + args.length + ' OR m.loser_id = $' + args.length + ')');
  }
  if (GAME_MODES.includes(q.mode)) { args.push(q.mode); where.push('m.mode = $' + args.length); }
  const before = Number(q.before);
  if (Number.isInteger(before) && before > 0) { args.push(before); where.push('m.id < $' + args.length); }
  const r = await db.query(`SELECT m.*, wu.username AS w_user, wu.nickname AS w_nick, lu.username AS l_user, lu.nickname AS l_nick
    FROM matches m LEFT JOIN users wu ON wu.id = m.winner_id LEFT JOIN users lu ON lu.id = m.loser_id` +
    (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY m.id DESC LIMIT 100', args);
  res.json({ rows: r.rows.map((x) => ({ id: x.id, when: x.created_at, mode: x.mode, room: x.room, reason: x.reason || '',
    winnerId: x.winner_id, winner: x.w_nick || x.w_user || x.winner_name, winnerUser: x.w_user || x.winner_name,
    loserId: x.loser_id, loser: x.l_nick || x.l_user || x.loser_name, loserUser: x.l_user || x.loser_name, delta: x.delta, ldelta: x.ldelta })) });
}));
// Void a match: the result is removed and both players' rating, wins and losses are put back
app.post('/api/mcp/match/void', mcp(async (req, res) => {
  const id = Number(req.body && req.body.id), reason = String((req.body && req.body.reason) || '').trim().slice(0, 200);
  const r = await db.query('DELETE FROM matches WHERE id = $1 RETURNING *', [id]);
  if (!r.rows.length) return res.status(404).json({ error: 'Match not found.' });
  const m = r.rows[0];
  const a = await db.query('UPDATE users SET wins = GREATEST(0, wins - 1), rating = GREATEST(100, rating - $1) WHERE id = $2 RETURNING *', [m.delta, m.winner_id]);
  const b = await db.query('UPDATE users SET losses = GREATEST(0, losses - 1), rating = rating + $1 WHERE id = $2 RETURNING *', [m.ldelta, m.loser_id]);
  setLive(a.rows[0]); setLive(b.rows[0]); topReset();
  const det = 'Match #' + id + ' voided: ' + m.winner_name + ' beat ' + m.loser_name + ' (' + m.mode + ')' + (reason ? ' | ' + reason : '');
  await logAction(req.staff.username, m.winner_name, 'void match', det, m.winner_id);
  await logAction(req.staff.username, m.loser_name, 'void match', det, m.loser_id);
  res.json({ msg: 'Match voided. Wins and losses were put back.' });
}, 'void'));
app.get('/api/mcp/settings', mcp(async (req, res) => {
  const r = await db.query('SELECT key, updated_at, updated_by FROM site_settings');
  res.json({ settings: SET, defaults: SETTING_DEFAULTS, changed: r.rows });
}, 'settings'));
app.post('/api/mcp/settings', mcp(async (req, res) => {
  const ch = cleanSettings(req.body || {});
  const keys = Object.keys(ch).filter((k) => JSON.stringify(ch[k]) !== JSON.stringify(SET[k]));
  if (!keys.length) return res.json({ msg: 'Nothing changed.', settings: SET });
  const was = SET.maintenance;
  for (const k of keys) {
    await db.query(`INSERT INTO site_settings (key, value, updated_by) VALUES ($1, $2::jsonb, $3)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`, [k, JSON.stringify(ch[k]), req.staff.username]);
  }
  Object.assign(SET, ch);
  buildFilter();
  if (SET.maintenance && !was) applyMaintenance();
  await logAction(req.staff.username, null, 'settings', keys.map((k) => k + ' = ' + short(ch[k])).join(', '));
  res.json({ msg: 'Settings saved.' + (SET.maintenance && !was ? ' Maintenance mode is ON: players were signed out.' : ''), settings: SET });
}, 'settings'));
app.post('/api/mcp/table/close', mcp(async (req, res) => {
  const t = tables.get(Number(req.body && req.body.table));
  if (!t) return res.status(404).json({ error: 'That table has already closed.' });
  const reason = String((req.body && req.body.reason) || '').trim().slice(0, 200);
  const who = t.players.map((p) => p.name).join(' vs ');
  closeTable(t, 'This table was closed by staff' + (reason ? ': ' + reason : '.') + ' This game does not count.');
  await logAction(req.staff.username, null, 'close table', 'Table ' + t.id + ' (' + who + ')' + (reason ? ' | ' + reason : ''));
  res.json({ msg: 'Table closed.' });
}, 'tables'));
app.post('/api/mcp/table/message', mcp(async (req, res) => {
  const t = tables.get(Number(req.body && req.body.table)), text = String((req.body && req.body.text) || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!t) return res.status(404).json({ error: 'That table has already closed.' });
  if (!text) return res.status(400).json({ error: 'Type the message first.' });
  broadcastTable(t, { type: 'notice', kind: 'good', text: 'Message from staff: ' + text });
  await logAction(req.staff.username, null, 'table message', 'Table ' + t.id + ' (' + t.players.map((p) => p.name).join(' vs ') + '): ' + text);
  res.json({ msg: 'Message sent to the table.' });
}, 'tables'));
app.post('/api/mcp/room/clear', mcp(async (req, res) => {
  const room = Number(req.body && req.body.room);
  if (!((room >= 1 && room <= ROOM_COUNT) || room === STAFF_ROOM)) return res.status(400).json({ error: 'Unknown room.' });
  await clearRoom(room, 'staff', req.staff.username);
  res.json({ msg: 'Chat cleared in ' + roomLabel(room) + '.' });
}, 'rooms'));
app.post('/api/mcp/room/message', mcp(async (req, res) => {
  const room = Number(req.body && req.body.room), text = String((req.body && req.body.text) || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!((room >= 1 && room <= ROOM_COUNT) || room === STAFF_ROOM)) return res.status(400).json({ error: 'Unknown room.' });
  if (!text) return res.status(400).json({ error: 'Type the message first.' });
  const s = JSON.stringify({ type: 'notice', kind: 'good', text: 'Message from staff: ' + text });
  halls[room].forEach((c) => { if (c.readyState === 1) c.send(s); });
  await logAction(req.staff.username, null, 'room message', roomLabel(room) + ': ' + text);
  res.json({ msg: 'Message sent to ' + halls[room].size + ' player(s) in ' + roomLabel(room) + '.' });
}, 'rooms'));
// Room controls (also in game as /lock, /slow, /kick, /move, /unkick). They are saved, so they stay after a restart.
function roomOk(room) { return Number.isInteger(room) && room >= 1 && room <= ROOM_COUNT; }
app.post('/api/mcp/room/lock', mcp(async (req, res) => {
  const room = Number(req.body && req.body.room), on = !!(req.body && req.body.locked);
  if (!roomOk(room)) return res.status(400).json({ error: 'Pick a room from 1 to ' + ROOM_COUNT + '.' });
  if (on === roomLocked.has(room)) return res.json({ msg: roomLabel(room) + ' is already ' + (on ? 'locked.' : 'open.') });
  setRoomLock(room, on, req.staff.username);
  await logAction(req.staff.username, null, on ? 'lock room' : 'unlock room', roomLabel(room));
  res.json({ msg: on ? roomLabel(room) + ' is locked. Players already inside can stay.' : roomLabel(room) + ' is open again.' });
}, 'rooms'));
app.post('/api/mcp/room/slow', mcp(async (req, res) => {
  const room = Number(req.body && req.body.room), n = clampInt(req.body && req.body.seconds, 0, 120);
  if (!roomOk(room)) return res.status(400).json({ error: 'Pick a room from 1 to ' + ROOM_COUNT + '.' });
  setRoomSlow(room, n, req.staff.username);
  await logAction(req.staff.username, null, 'room slow mode', roomLabel(room) + ' | ' + (n ? n + ' seconds' : 'off'));
  res.json({ msg: n ? 'Slow mode in ' + roomLabel(room) + ': one message every ' + n + ' seconds.' : 'Slow mode is off in ' + roomLabel(room) + '.' });
}, 'rooms'));
app.post('/api/mcp/room/kick', mcp(async (req, res) => {
  const b = req.body || {}, s = userSock.get(Number(b.id));
  if (!s || !s.user) return res.status(400).json({ error: 'That player is not online.' });
  const no = cantTouch(req.staff, s.user);
  if (no) return res.status(403).json({ error: no });
  if (!s.hall) return res.status(400).json({ error: s.user.name + ' is not in a room.' });
  const mins = clampInt(b.minutes, 0, ROOM_KICK_MAX), reason = String(b.reason || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const room = roomKick(s, mins, reason, req.staff.username);
  await logAction(req.staff.username, s.user.username, 'room kick', roomLabel(room) + (mins ? ' | ' + mins + ' min' : '') + (reason ? ' | ' + reason : ''), s.user.id);
  res.json({ msg: s.user.name + ' was removed from ' + roomLabel(room) + (mins ? ' for ' + mins + ' minute(s).' : '. They can come back straight away.') });
}, 'kick'));
app.post('/api/mcp/room/move', mcp(async (req, res) => {
  const b = req.body || {}, s = userSock.get(Number(b.id)), room = Number(b.room);
  if (!s || !s.user) return res.status(400).json({ error: 'That player is not online.' });
  const no = cantTouch(req.staff, s.user);
  if (no) return res.status(403).json({ error: no });
  if (!roomOk(room)) return res.status(400).json({ error: 'Pick a room from 1 to ' + ROOM_COUNT + '.' });
  if (userTable.has(s.user.id)) return res.status(400).json({ error: s.user.name + ' is at a table. Close it on the Live tables page first.' });
  if (s.hall === room) return res.status(400).json({ error: s.user.name + ' is already in ' + roomLabel(room) + '.' });
  const from = moveToRoom(s, room);
  await logAction(req.staff.username, s.user.username, 'move room', (from ? roomLabel(from) : 'room list') + ' -> ' + roomLabel(room), s.user.id);
  res.json({ msg: s.user.name + ' was moved to ' + roomLabel(room) + '.' });
}, 'kick'));
app.post('/api/mcp/room/unkick', mcp(async (req, res) => {
  const id = Number(req.body && req.body.id), room = Number(req.body && req.body.room) || 0;
  const r = clearRoomBlocks(id, room, req.staff.username);
  if (!r.n) return res.status(404).json({ error: 'That player is not kept out of any room.' });
  await logAction(req.staff.username, r.name || null, 'room unkick', room ? roomLabel(room) : 'all rooms', id);
  res.json({ msg: (r.name || 'The player') + ' can enter ' + (room ? roomLabel(room) : 'every room') + ' again.' });
}, ['kick', 'rooms']));
app.post('/api/mcp/broadcast', mcp(async (req, res) => {
  const text = String((req.body && req.body.text) || '').trim().slice(0, 300);
  if (!text) return res.status(400).json({ error: 'Type a message.' });
  announce(req.staff.display, 0, 'admin', text);
  await logAction(req.staff.username, null, 'announce', text);
  res.json({ msg: 'Announcement sent to ' + userSock.size + ' player(s) online.' });
}, 'announce'));
// Restart the game server: it is back within a few seconds (the server restarts itself)
app.post('/api/mcp/server/restart', mcp(async (req, res) => {
  await logAction(req.staff.username, null, 'restart server', String((req.body && req.body.reason) || '').trim().slice(0, 200));
  res.json({ msg: 'The game server is restarting. It will be back in a few seconds.' });
  setTimeout(() => process.kill(process.pid, 'SIGTERM'), 600);
}, 'server'));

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
// Who is watching a table. Staff can also watch games that have spectators turned off: they are not listed there.
function watchersOf(t) {
  return [...t.watchers].filter((w) => w.user && (t.opts.spectators || !POWER[w.user.role])).map((w) => ({ id: w.user.id, name: w.user.name }));
}
function tableInfo(t) {
  return { id: t.id, opts: t.opts, phase: t.phase, inv: t.inviteTo ? 1 : 0, watchers: watchersOf(t),
    players: t.players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, bot: !!p.bot })) };
}
function lobbySnapshot(h) {
  const players = [], list = [];
  halls[h].forEach((ws) => {
    if (ws.user) players.push({ id: ws.user.id, name: ws.user.name, avatar: ws.user.avatar, flag: ws.user.flag, role: ws.user.role,
      winRate: Rank.winRate(ws.user.wins, ws.user.losses), stars: Rank.stars(ws.user.wins, ws.user.losses), status: statusOf(ws.user.id) });
  });
  players.sort((a, b) => b.stars - a.stars || b.winRate - a.winRate);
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
    const r = await db.query(`SELECT c.from_id, c.from_name, c.role, c.text, u.username, u.nickname, u.chat_color FROM chat_messages c
      LEFT JOIN users u ON u.id = c.from_id WHERE c.room = $1 ORDER BY c.id DESC LIMIT $2`, [room, CHAT_HISTORY]);
    if (ws.hall !== room) return;
    send(ws, { type: 'history', room, motd: SET.motd || '', msgs: r.rows.reverse().map((x) => ({
      from: x.nickname || x.username || x.from_name, fromId: x.from_id || 0, role: x.role, text: x.text, color: x.chat_color || undefined })) });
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
  await logAction(logName, null, 'clear chat', roomLabel(room));
}
async function clearChat(ws) {
  if (!POWER[ws.user.role]) return err(ws, 'Only staff can use /clear.');
  if (!ws.hall) return;
  return clearRoom(ws.hall, ws.user.name, ws.user.username);
}
// Room locks, room slow mode and timed room kicks. Set in game (/lock, /slow, /kick) or in the MCP Rooms page.
// They are saved in the database, so they stay after a restart.
const roomLocked = new Set(), roomSlow = {}, roomBlocks = new Map(); // roomBlocks: "player:room" -> { until, name, by }
function saveRoomState(by) {
  const blocks = [], now = Date.now();
  roomBlocks.forEach((v, k) => { if (v.until > now) blocks.push([k, v.until, v.name || '', v.by || '']); });
  db.query(`INSERT INTO site_settings (key, value, updated_by) VALUES ('roomState', $1::jsonb, $2)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`,
    [JSON.stringify({ locked: [...roomLocked], slow: roomSlow, blocks }), by || null])
    .catch((e) => console.error('Saving room locks failed:', e.message));
}
async function loadRoomState() {
  const r = await db.query("SELECT value FROM site_settings WHERE key = 'roomState'");
  const v = r.rows[0] ? r.rows[0].value : null;
  if (!v || typeof v !== 'object') return;
  (Array.isArray(v.locked) ? v.locked : []).forEach((h) => { h = Number(h); if (h >= 1 && h <= ROOM_COUNT) roomLocked.add(h); });
  Object.keys(v.slow || {}).forEach((k) => { const h = Number(k), n = clampInt(v.slow[k], 0, 120); if (h >= 1 && h <= ROOM_COUNT && n) roomSlow[h] = n; });
  (Array.isArray(v.blocks) ? v.blocks : []).forEach((b) => {
    if (Array.isArray(b) && /^\d+:\d+$/.test(String(b[0])) && Number(b[1]) > Date.now()) roomBlocks.set(String(b[0]), { until: Number(b[1]), name: String(b[2] || ''), by: String(b[3] || '') });
  });
}
function roomStateOut() {
  const blocks = [], now = Date.now();
  roomBlocks.forEach((v, k) => {
    if (v.until <= now) return;
    const p = k.split(':');
    blocks.push({ id: Number(p[0]), room: Number(p[1]), until: v.until, name: v.name || '#' + p[0], by: v.by || '' });
  });
  blocks.sort((a, b) => a.until - b.until);
  return { locked: [...roomLocked], slow: Object.assign({}, roomSlow), blocks };
}
function blockLeft(uid, room) {
  const k = uid + ':' + room, b = roomBlocks.get(k);
  if (!b) return 0;
  if (b.until <= Date.now()) { roomBlocks.delete(k); return 0; }
  return b.until - Date.now();
}
setInterval(() => { const now = Date.now(); roomBlocks.forEach((v, k) => { if (v.until <= now) roomBlocks.delete(k); }); }, 600000);
// Why a player cannot enter a room right now, or null. Staff are never refused.
function roomRefusal(ws, h) {
  if (!ws.user || POWER[ws.user.role]) return null;
  if (roomLocked.has(h)) return roomLabel(h) + ' is locked by staff at the moment. Please pick another room.';
  const left = blockLeft(ws.user.id, h);
  if (left) return 'Staff removed you from ' + roomLabel(h) + '. You can go back in ' + Math.ceil(left / 60000) + ' minute(s). Other rooms are open.';
  return null;
}
function roomNotice(h, text, bad) {
  const out = JSON.stringify({ type: 'notice', kind: bad ? 'foul' : 'good', text });
  halls[h].forEach((c) => { if (c.readyState === 1) c.send(out); });
}
function setRoomLock(h, on, by) {
  if (on) roomLocked.add(h); else roomLocked.delete(h);
  roomNotice(h, on ? 'Staff locked ' + roomLabel(h) + '. Nobody new can join for now. Players already here can stay.' : roomLabel(h) + ' is open again.', on);
  saveRoomState(by);
}
function setRoomSlow(h, n, by) {
  if (n) roomSlow[h] = n; else delete roomSlow[h];
  roomNotice(h, n ? 'Slow mode is on in ' + roomLabel(h) + ': one message every ' + n + ' seconds.' : 'Slow mode is off in ' + roomLabel(h) + '.');
  saveRoomState(by);
}
// Lets a player back into one room (room > 0) or every room (room 0). Returns { n, name }.
function clearRoomBlocks(id, room, by) {
  let n = 0, name = '';
  [...roomBlocks.keys()].forEach((k) => {
    const p = k.split(':').map(Number);
    if (p[0] === id && (!room || p[1] === room)) { name = roomBlocks.get(k).name || name; roomBlocks.delete(k); n++; }
  });
  if (n) saveRoomState(by);
  return { n, name };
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
  const no = roomRefusal(ws, h);
  if (no) return err(ws, no);
  if (userTable.has(ws.user.id)) return err(ws, 'Leave your table first.');
  if (halls[h].size >= ROOM_LIMIT && !POWER[ws.user.role]) return err(ws, 'That room is full (' + ROOM_LIMIT + ' players). Try another one.');
  leaveHall(ws);
  ws.hall = h; halls[h].add(ws);
  send(ws, { type: 'entered', room: h });
  send(ws, lobbySnapshot(h));
  touch(h);
  return sendHistory(ws, h);
}
// Staff moves a player (or themselves) into a room, ignoring locks and the room limit
function putInRoom(s, h) {
  if (s.hall === h) return;
  leaveHall(s);
  s.hall = h; halls[h].add(s);
  send(s, { type: 'entered', room: h });
  send(s, lobbySnapshot(h));
  touch(h);
  sendHistory(s, h);
}
// Removes a player from their room (their table closes and the game does not count). mins > 0 keeps them out of that room for a while.
function roomKick(s, mins, reason, by) {
  const room = s.hall, t = tables.get(userTable.get(s.user.id));
  if (t) {
    if (t.phase === 'playing') closeTable(t, s.user.name + ' was removed from the room by staff. This game does not count.');
    else { deleteTable(t); send(s, { type: 'left' }); }
  } else if (s.watching) send(s, { type: 'left' });
  leaveHall(s);
  send(s, { type: 'exited' });
  if (mins) { roomBlocks.set(s.user.id + ':' + room, { until: Date.now() + mins * 60000, name: s.user.name, by: by || '' }); saveRoomState(by); }
  reply(s, 'Staff removed you from ' + roomLabel(room) + (reason ? ': ' + reason + (/[.!?]$/.test(reason) ? '' : '.') : '.') +
    (mins ? ' You can go back in ' + mins + ' minute(s). Other rooms are open.' : ' You can join a room again.'), true);
  return room;
}
// Moves a player to another room. Returns the room they came from.
function moveToRoom(s, room) {
  const from = s.hall;
  if (s.watching) send(s, { type: 'left' });
  putInRoom(s, room);
  reply(s, 'Staff moved you to ' + roomLabel(room) + '.');
  return from;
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
    players: t.players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, flag: p.flag || '', role: p.role, cue: p.cue, winRate: Rank.winRate(p.wins, p.losses),
      stars: p.bot ? 2 : Rank.stars(p.wins, p.losses), online: !!p.bot || !!p.ws, bot: !!p.bot })),
    state: t.state, turnEndsIn: Math.max(0, t.turnDeadline - Date.now()) };
}
function seat(u, ws) {
  return { id: u.id, name: disp(u), username: u.username, avatar: u.avatar, flag: u.flag || '', role: u.role, wins: u.wins, losses: u.losses, rating: u.rating, cue: 'basic', ws, dcTimer: null };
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
  endInvite(t, true);
  clearTimeout(t.timer); clearTimeout(t.botTimer);
  t.players.forEach((p) => { clearTimeout(p.dcTimer); if (userTable.get(p.id) === t.id) userTable.delete(p.id); });
  t.watchers.forEach((w) => { if (w.watching === t.id) w.watching = 0; });
  t.watchers.clear();
  tables.delete(t.id);
  touch(t.hall);
}
// An invitation is over: the game started (tell = false), or it was cancelled, declined or ran out (tell the invited player)
function endInvite(t, tell) {
  if (!t.inviteTo) return;
  const to = userSock.get(t.inviteTo);
  clearTimeout(t.inviteTimer); t.inviteTo = 0;
  if (tell && to) send(to, { type: 'inviteoff', table: t.id });
}
// Staff closed the table: everyone is sent back to the lobby and the game does not count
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
  t.pots = [0, 0];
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
  const up = t.state.balls.filter((b) => b.n !== 0 && !b.potted).map((b) => b.n);
  const res = Pool.takeShot(t.state, shot, Pool.cueById(t.players[idx].cue), names(t));
  t.shots = (t.shots || 0) + 1;
  t.pots[idx] += t.state.balls.filter((b) => b.potted && up.includes(b.n)).length;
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
// A player's score, the same as on the scoreboard in the game: points in Snooker, balls potted in the others
function scoreOf(t, i) {
  const st = t.state;
  if (st.score) return st.score[i];
  if (st.mode === '8ball' && st.groups[i]) return 7 - Pool.remaining(st.balls, st.groups[i]);
  return t.pots[i];
}
async function finishGame(t, winner, reason) {
  if (t.phase !== 'playing') return;
  t.phase = 'over';
  clearTimeout(t.timer); clearTimeout(t.botTimer);
  const w = t.players[winner], l = t.players[1 - winner], vsBot = !!(w.bot || l.bot);
  let matchId = 0, dW = 0, dL = 0, rate = null;
  if (!vsBot) {
    try {
      const [wu, lu] = await Promise.all([getUser(w.id), getUser(l.id)]);
      const exp = 1 / (1 + Math.pow(10, (lu.rating - wu.rating) / 400));
      dW = Math.max(1, Math.round((wu.wins + wu.losses < 30 ? K_NEW : K_NORMAL) * (1 - exp)));
      dL = Math.max(1, Math.round((lu.wins + lu.losses < 30 ? K_NEW : K_NORMAL) * (1 - exp)));
      const a = await db.query('UPDATE users SET wins = wins + 1, rating = rating + $1, streak = streak + 1, best_streak = GREATEST(best_streak, streak + 1) WHERE id = $2 RETURNING *', [dW, w.id]);
      const b = await db.query('UPDATE users SET losses = losses + 1, rating = GREATEST(100, rating - $1), streak = 0 WHERE id = $2 RETURNING *', [dL, l.id]);
      setLive(a.rows[0]); setLive(b.rows[0]);
      // Win ratings before and after the game, for the Game Over window
      const wr = [Rank.winRate(wu.wins, wu.losses), Rank.winRate(a.rows[0].wins, a.rows[0].losses)], lr = [Rank.winRate(lu.wins, lu.losses), Rank.winRate(b.rows[0].wins, b.rows[0].losses)];
      rate = winner === 0 ? [wr, lr] : [lr, wr];
      const r = await db.query('INSERT INTO matches (room, winner_id, loser_id, winner_name, loser_name, mode, reason, delta, ldelta, wscore, lscore) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id',
        [t.hall, w.id, l.id, w.username || w.name, l.username || l.name, t.opts.mode, String(reason || '').slice(0, 200), dW, dL, scoreOf(t, winner), scoreOf(t, 1 - winner)]);
      matchId = r.rows[0].id;
      after.set(matchId, { ids: [w.id, l.id], want: new Set(), opts: t.opts, hall: t.hall, at: Date.now() });
      topReset();
    } catch (e) { console.error('Saving the result failed:', e.message); }
  }
  broadcastTable(t, { type: 'over', winner, reason, match: matchId, vsBot, rate });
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
// Signs a player out after a password change. A game in progress is not lost: they have the normal reconnect time to log back in.
function endSession(id, text) {
  const s = userSock.get(id);
  if (!s) return;
  send(s, { type: 'removed', text });
  setTimeout(() => { try { s.close(); } catch (e) { /* ignore */ } }, 300);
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
  if (t.inviteTo && t.inviteTo !== uid) return err(ws, 'That game is for a player who was invited.');
  const mine = tables.get(userTable.get(uid));
  if (mine) {
    if (mine.phase === 'waiting') deleteTable(mine);
    else return err(ws, 'Finish your current game first.');
  }
  t.phase = 'starting';
  try {
    const [hu, ju] = await Promise.all([getUser(t.players[0].id), getUser(uid)]);
    if (!ju || !tables.has(t.id)) { t.phase = 'waiting'; return; }
    if (hu) Object.assign(t.players[0], { name: disp(hu), username: hu.username, avatar: hu.avatar, flag: hu.flag || '', role: hu.role, wins: hu.wins, losses: hu.losses, rating: hu.rating });
    stopWatching(ws);
    t.players.push(seat(ju, ws));
    userTable.set(uid, t.id);
    endInvite(t, false);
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
// Mute, new-account wait, slow mode (site-wide and per room) and spam check, shared by room chat, table chat and whispers.
// Returns an error message or null.
function chatBlock(ws) {
  const u = ws.user, now = Date.now(), staffer = !!POWER[u.role];
  if (u.mutedUntil > now) return 'You are muted for ' + Math.ceil((u.mutedUntil - now) / 60000) + ' more minute(s).';
  if (!staffer && SET.chatMinAge > 0 && u.created && now - u.created < SET.chatMinAge * 60000) {
    return 'New accounts can chat after ' + SET.chatMinAge + ' minute(s). Please wait ' + Math.ceil((SET.chatMinAge * 60000 - (now - u.created)) / 60000) + ' more minute(s).';
  }
  const slow = Math.max(SET.slowMode || 0, (ws.hall && roomSlow[ws.hall]) || 0);
  if (!staffer && slow > 0 && ws.lastChat && now - ws.lastChat < slow * 1000) {
    return 'Slow mode is on: wait ' + Math.ceil((slow * 1000 - (now - ws.lastChat)) / 1000) + ' more second(s).';
  }
  ws.chatTimes = (ws.chatTimes || []).filter((x) => now - x < 10000);
  if (ws.chatTimes.length >= 5) return 'Slow down: 5 messages every 10 seconds.';
  ws.chatTimes.push(now);
  ws.lastChat = now;
  return null;
}
function cleanText(t) { return String(t || '').replace(/\s+/g, ' ').trim().slice(0, 200); }
// Word filter: hide bad words with stars, or block the message (staff messages are never blocked)
function applyFilter(ws, text) {
  const f = filterText(text);
  if (f.hit && SET.filterMode === 'block' && !POWER[ws.user.role]) { err(ws, 'Your message contains a word that is not allowed.'); return null; }
  return f.text;
}
function chat(ws, m, t) {
  let text = cleanText(m.text);
  if (!text) return;
  if (isCommand(ws, text)) return runCommand(ws, text);
  const block = chatBlock(ws);
  if (block) return err(ws, block);
  text = applyFilter(ws, text);
  if (text === null) return;
  const base = { type: 'chat', from: ws.user.name, fromId: ws.user.id, role: ws.user.role, text, color: ws.user.color || undefined };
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
  let text = cleanText(m.text);
  if (!text) return;
  const target = userSock.get(Number(m.toId));
  if (!target || !target.user || target.readyState !== 1) return err(ws, 'That player is not online any more.');
  if (target.user.id === ws.user.id) return err(ws, 'You cannot whisper to yourself.');
  const block = chatBlock(ws);
  if (block) return err(ws, block);
  text = applyFilter(ws, text);
  if (text === null) return;
  send(target, { type: 'whisper', dir: 'in', fromId: ws.user.id, from: ws.user.name, role: ws.user.role, text });
  send(ws, { type: 'whisper', dir: 'out', toId: target.user.id, to: target.user.name, text });
  logChat('whisper', ws.hall || 0, null, ws.user.id, ws.user.name, target.user.id, target.user.name, text);
}

// ---------- In-game staff commands (typed in room or table chat) ----------
// For game moderators and game admins (set in Mod MCP > Staff > Game roles). Every command is saved in the MCP Staff log.
function gameStaff(ws) {
  const u = ws.user, owner = ADMIN_USERS.includes(String(u.username).toLowerCase()) || ADMIN_USERS.includes(String(u.id));
  const adm = u.role === 'admin' || owner;
  return { id: u.id, uid: 0, username: u.username, display: u.name, role: adm ? 'admin' : 'mod', owner,
    can: (k) => adm || GAME_MOD_PERMS.includes(k) };
}
function reply(ws, text, bad) { send(ws, { type: 'notice', kind: bad ? 'foul' : 'good', text }); }
// The next word, or a "name in quotes", and the rest of the text
function nextArg(s) {
  s = String(s || '').trim();
  if (!s) return ['', ''];
  if (s[0] === '"') { const e = s.indexOf('"', 1); if (e > 0) return [s.slice(1, e).trim(), s.slice(e + 1).trim()]; }
  const m = s.match(/^(\S+)\s*([\s\S]*)$/);
  return [m[1], m[2]];
}
// 30m, 2h, 7d, 1w, a plain number (minutes), or perm. Returns minutes (perm = 0), or null if it is not a time.
function parseMins(v) {
  const s = String(v || '').toLowerCase();
  if (s === 'perm' || s === 'permanent' || s === 'forever') return 0;
  const m = s.match(/^(\d{1,6})(m|min|mins|h|hr|hrs|d|day|days|w)?$/);
  if (!m) return null;
  return Math.min(525600, Number(m[1]) * ({ m: 1, h: 60, d: 1440, w: 10080 }[(m[2] || 'm')[0]]));
}
function timeAndReason(s, def) {
  const [a, b] = nextArg(s);
  const m = a ? parseMins(a) : null;
  return m === null ? { mins: def, reason: s } : { mins: m, reason: b };
}
// An online player by username, nickname or #number
function findOnline(key) {
  key = String(key || '').trim().replace(/^@/, '');
  if (!key) return null;
  if (/^#?\d{1,9}$/.test(key)) { const s = userSock.get(Number(key.replace('#', ''))); if (s && s.user) return s; }
  const k = key.toLowerCase();
  let hit = null;
  userSock.forEach((s) => { if (!hit && s.user && s.user.username.toLowerCase() === k) hit = s; });
  if (!hit) userSock.forEach((s) => { if (!hit && s.user && String(s.user.name).toLowerCase() === k) hit = s; });
  if (!hit) { // fancy names can be typed in normal letters, when only one player online matches
    const t = Rank.tightName(key), same = [];
    if (t) userSock.forEach((s) => { if (s.user && Rank.tightName(s.user.name) === t) same.push(s); });
    if (same.length === 1) hit = same[0];
  }
  return hit;
}
// Any player (online or not) by username, nickname or #number
async function findAnyone(key) {
  const s = findOnline(key);
  if (s) return getUser(s.user.id);
  key = String(key || '').trim().replace(/^[@#]/, '');
  if (!key) return null;
  const u = await findByKey(key);
  if (u) return u;
  const r = await db.query('SELECT * FROM users WHERE lower(nickname) = lower($1) LIMIT 2', [key]);
  return r.rows.length === 1 ? r.rows[0] : null;
}
// x = { id, username, name, role }. Returns why staff cannot act on them, or null.
function cantTouch(me, x) {
  if (x.id === me.id) return 'You cannot use this on yourself.';
  if (isOwner({ id: x.id, username_lower: String(x.username).toLowerCase() }) || (!me.owner && (POWER[x.role] || 0) >= POWER[me.role])) return 'You cannot use this on ' + x.name + '.';
  return null;
}
async function viaAction(ws, me, body) {
  const r = await staffAction(me, body);
  reply(ws, r.body.error || r.body.msg, r.status !== 200);
}
function needName(ws, who, use) { if (!who) { reply(ws, 'Use: ' + use, true); return true; } return false; }
const COMMANDS = [
  { name: 'help', min: 1, use: '/help', help: 'Shows this list.' },
  { name: 'boot', min: 1, use: '/boot name [reason]', help: 'Sends them back to the room list, whichever room they are in. They can join a room again straight away.' },
  { name: 'kick', min: 1, use: '/kick name [time] [reason]', help: 'Removes them from this room. They can come straight back, or after the time you give (e.g. 15m). Their open table closes and the game does not count.' },
  { name: 'unkick', min: 1, use: '/unkick name', help: 'Lets them back into rooms they were kicked from.' },
  { name: 'move', min: 1, use: '/move name room', help: 'Moves them to another room (1 to ' + (ROOM_COUNT - 1) + ', or ' + TOUR_ROOM + ' for the Tournament Room).' },
  { name: 'warn', min: 1, use: '/warn name reason', help: 'Sends a warning. Counts towards the warning ladder.' },
  { name: 'mute', min: 1, use: '/mute name [time] [reason]', help: 'Mutes them (default 10 minutes).' },
  { name: 'unmute', min: 1, use: '/unmute name', help: 'Lets them chat again.' },
  { name: 'disconnect', min: 1, use: '/disconnect name [reason]', help: 'Signs them out of the game. They can log back in.' },
  { name: 'note', min: 1, use: '/note name text', help: 'Adds a private staff note (shows in the MCP player file).' },
  { name: 'info', min: 1, use: '/info name', help: 'Where they are, win rating, mutes, bans and recent warnings.' },
  { name: 'watch', min: 1, use: '/watch name', help: 'Watches their game, even in another room or with spectators off.' },
  { name: 'end', min: 1, use: '/end [name] [reason]', help: 'Closes their table. The game does not count. /end on its own closes the game you are watching.' },
  { name: 'say', min: 1, use: '/say message', help: 'A staff pop-up message to everyone in your room.' },
  { name: 'lock', min: 1, use: '/lock', help: 'Stops players joining your room. Players already inside can stay.' },
  { name: 'unlock', min: 1, use: '/unlock', help: 'Opens your room again.' },
  { name: 'slow', min: 1, use: '/slow seconds', help: 'Slow mode for this room only. /slow 0 turns it off.' },
  { name: 'online', min: 1, use: '/online', help: 'How many people are in each room.' },
  { name: 'clear', min: 1, use: '/clear', help: 'Clears the room chat for everyone.' },
  { name: 'ban', min: 2, use: '/ban name [time or perm] [reason]', help: 'Bans the account (default 1 day). Admins only.' },
  { name: 'unban', min: 2, use: '/unban name', help: 'Lifts a ban. Admins only.' },
  { name: 'announce', min: 2, use: '/announce message', help: 'An announcement to everyone online. Admins only.' }
];
const CMDS = {};
COMMANDS.forEach((c) => { CMDS[c.name] = c; });
// Staff: any /word is a command (so a typo is never posted to chat). Players: only the staff command names are stopped.
function isCommand(ws, text) {
  const m = /^\/([a-z]+)\b/i.exec(text);
  if (!m) return false;
  return !!POWER[ws.user.role] || !!CMDS[m[1].toLowerCase()];
}
async function runCommand(ws, text) {
  const [head, rest] = nextArg(text.slice(1));
  const name = head.toLowerCase(), c = CMDS[name];
  if (!POWER[ws.user.role]) return err(ws, '/' + name + ' is only for staff.');
  if (!c) return reply(ws, 'Unknown command /' + name + '. Type /help to see the staff commands.', true);
  if (POWER[ws.user.role] < c.min) return reply(ws, '/' + name + ' is for game admins only.', true);
  try { await COMMAND_RUN[name](ws, gameStaff(ws), rest); } catch (e) { console.error('Staff command failed:', e); reply(ws, 'That command failed. Please try again.', true); }
}
const COMMAND_RUN = {
  help(ws) {
    const list = COMMANDS.filter((c) => POWER[ws.user.role] >= c.min);
    reply(ws, 'Staff commands (everything you do is saved in the MCP Staff log):');
    list.forEach((c) => reply(ws, c.use + ' : ' + c.help));
    reply(ws, 'Names: username, nickname or #number. Names with spaces go in "quotes". Times: 30m, 2h, 7d.');
  },
  // The short way to send someone back to the room list. The same as /kick, which can also keep them out for a while.
  boot(ws, me, rest) { return COMMAND_RUN.kick(ws, me, rest, '/boot name [reason]'); },
  async kick(ws, me, rest, use) {
    const [who, r1] = nextArg(rest);
    if (needName(ws, who, use || '/kick name [time] [reason]')) return;
    const s = findOnline(who);
    if (!s) return reply(ws, 'Nobody called ' + who + ' is online.', true);
    const no = cantTouch(me, s.user); if (no) return reply(ws, no, true);
    if (!s.hall) return reply(ws, s.user.name + ' is not in a room.', true);
    let { mins, reason } = timeAndReason(r1, 0);
    mins = Math.min(mins || 0, ROOM_KICK_MAX);
    reason = String(reason || '').slice(0, 200);
    const room = roomKick(s, mins, reason, me.username);
    reply(ws, s.user.name + ' was removed from ' + roomLabel(room) + (mins ? ' for ' + mins + ' minute(s).' : '. They can come back straight away.'));
    await logAction(me.username, s.user.username, 'room kick', roomLabel(room) + (mins ? ' | ' + mins + ' min' : '') + (reason ? ' | ' + reason : ''), s.user.id);
  },
  async unkick(ws, me, rest) {
    const [who] = nextArg(rest);
    if (needName(ws, who, '/unkick name')) return;
    const u = await findAnyone(who);
    if (!u) return reply(ws, 'Player not found: ' + who, true);
    const r = clearRoomBlocks(u.id, 0, me.username);
    if (!r.n) return reply(ws, disp(u) + ' is not kept out of any room.', true);
    reply(ws, disp(u) + ' can enter every room again.');
    await logAction(me.username, u.username, 'room unkick', 'all rooms', u.id);
  },
  async move(ws, me, rest) {
    const [who, r1] = nextArg(rest);
    const room = Number(nextArg(r1)[0]);
    if (!who || !room) return reply(ws, 'Use: /move name room', true);
    const s = findOnline(who);
    if (!s) return reply(ws, 'Nobody called ' + who + ' is online.', true);
    const no = cantTouch(me, s.user); if (no) return reply(ws, no, true);
    if (!((room >= 1 && room <= ROOM_COUNT) || (room === STAFF_ROOM && POWER[s.user.role]))) return reply(ws, 'Pick a room from 1 to ' + ROOM_COUNT + '.', true);
    if (userTable.has(s.user.id)) return reply(ws, s.user.name + ' is at a table. Use /end ' + who + ' first.', true);
    if (s.hall === room) return reply(ws, s.user.name + ' is already in ' + roomLabel(room) + '.', true);
    const from = moveToRoom(s, room);
    reply(ws, s.user.name + ' was moved to ' + roomLabel(room) + '.');
    await logAction(me.username, s.user.username, 'move room', (from ? roomLabel(from) : 'room list') + ' -> ' + roomLabel(room), s.user.id);
  },
  async warn(ws, me, rest) {
    const [who, reason] = nextArg(rest);
    if (needName(ws, who, '/warn name reason')) return;
    const u = await findAnyone(who);
    if (!u) return reply(ws, 'Player not found: ' + who, true);
    await viaAction(ws, me, { id: u.id, action: 'warn', reason });
  },
  async mute(ws, me, rest) {
    const [who, r1] = nextArg(rest);
    if (needName(ws, who, '/mute name [time] [reason]')) return;
    const u = await findAnyone(who);
    if (!u) return reply(ws, 'Player not found: ' + who, true);
    const { mins, reason } = timeAndReason(r1, 10);
    if (!mins) return reply(ws, 'Mutes need a time, for example /mute ' + who + ' 30m', true);
    await viaAction(ws, me, { id: u.id, action: 'mute', minutes: mins, reason });
  },
  async unmute(ws, me, rest) {
    const [who] = nextArg(rest);
    if (needName(ws, who, '/unmute name')) return;
    const u = await findAnyone(who);
    if (!u) return reply(ws, 'Player not found: ' + who, true);
    await viaAction(ws, me, { id: u.id, action: 'unmute' });
  },
  async disconnect(ws, me, rest) {
    const [who, reason] = nextArg(rest);
    if (needName(ws, who, '/disconnect name [reason]')) return;
    const s = findOnline(who);
    if (!s) return reply(ws, 'Nobody called ' + who + ' is online.', true);
    await viaAction(ws, me, { id: s.user.id, action: 'kick', reason });
  },
  async note(ws, me, rest) {
    const [who, text] = nextArg(rest);
    if (!who || !text) return reply(ws, 'Use: /note name text', true);
    const u = await findAnyone(who);
    if (!u) return reply(ws, 'Player not found: ' + who, true);
    await viaAction(ws, me, { id: u.id, action: 'note', reason: text });
  },
  async info(ws, me, rest) {
    const [who] = nextArg(rest);
    if (needName(ws, who, '/info name')) return;
    const u = await findAnyone(who);
    if (!u) return reply(ws, 'Player not found: ' + who, true);
    const s = userSock.get(u.id), t = tables.get(userTable.get(u.id));
    const warns = Number((await db.query("SELECT count(*) AS n FROM mod_log WHERE target_id = $1 AND action = 'warn' AND created_at > now() - interval '30 days'", [u.id])).rows[0].n);
    const parts = [disp(u) + ' (@' + u.username + ', #' + u.id + (POWER[u.role] ? ', ' + u.role : '') + ')'];
    if (s) {
      let where = 'online in ' + (s.hall ? roomLabel(s.hall) : 'the room list');
      if (t) where += ', ' + (t.phase === 'playing' ? 'playing ' : 'waiting at a ') + (MODE_NAMES[t.opts.mode] || t.opts.mode) + (t.phase === 'playing' ? '' : ' table');
      else if (s.watching) where += ', watching a game';
      parts.push(where);
    } else parts.push('offline' + (u.last_seen ? ', last seen ' + new Date(u.last_seen).toUTCString().slice(5, 22) : ''));
    parts.push('win rating ' + Rank.winRate(u.wins, u.losses) + '%, ' + (u.wins + u.losses) + ' games');
    if (isMuted(u)) parts.push('MUTED until ' + new Date(u.muted_until).toUTCString().slice(17, 22) + ' UTC');
    if (isBanned(u)) parts.push('BANNED');
    if (isClosed(u)) parts.push('account closed');
    parts.push(warns + ' warning(s) in 30 days');
    if (me.role === 'admin' && u.last_ip) parts.push('IP ' + u.last_ip);
    reply(ws, parts.join(' | '));
  },
  async watch(ws, me, rest) {
    const [who] = nextArg(rest);
    if (needName(ws, who, '/watch name')) return;
    const s = findOnline(who);
    if (!s) return reply(ws, 'Nobody called ' + who + ' is online.', true);
    const t = tables.get(userTable.get(s.user.id));
    if (!t || t.phase !== 'playing') return reply(ws, s.user.name + ' is not playing a game right now.', true);
    if (userTable.has(ws.user.id)) return reply(ws, 'Leave your own table first.', true);
    if (ws.hall !== t.hall) putInRoom(ws, t.hall);
    watchTable(ws, { table: t.id });
  },
  async end(ws, me, rest) {
    const [who, reason] = nextArg(rest);
    let t = null;
    if (!who) {
      t = ws.watching ? tables.get(ws.watching) : null;
      if (!t) return reply(ws, 'Use: /end name [reason], or watch a game and type /end', true);
    } else {
      const s = findOnline(who);
      if (!s) return reply(ws, 'Nobody called ' + who + ' is online.', true);
      t = tables.get(userTable.get(s.user.id));
      if (!t) return reply(ws, s.user.name + ' is not at a table.', true);
    }
    const why = String(reason || '').slice(0, 200), vs = t.players.map((p) => p.name).join(' vs ');
    closeTable(t, 'This table was closed by staff' + (why ? ': ' + why : '.') + ' This game does not count.');
    reply(ws, 'Table closed: ' + vs + '.');
    await logAction(me.username, null, 'close table', 'Table ' + t.id + ' (' + vs + ')' + (why ? ' | ' + why : '') + ' | in game');
  },
  async say(ws, me, rest) {
    const text = String(rest || '').trim().slice(0, 200);
    if (!text) return reply(ws, 'Use: /say message', true);
    if (!ws.hall) return reply(ws, 'Enter a room first.', true);
    roomNotice(ws.hall, 'Message from staff: ' + text);
    await logAction(me.username, null, 'room message', roomLabel(ws.hall) + ': ' + text);
  },
  async lock(ws, me) {
    const h = ws.hall;
    if (!h || h === STAFF_ROOM) return reply(ws, 'Go into the room you want to lock first.', true);
    if (roomLocked.has(h)) return reply(ws, roomLabel(h) + ' is already locked. Type /unlock to open it.', true);
    setRoomLock(h, true, me.username);
    await logAction(me.username, null, 'lock room', roomLabel(h));
  },
  async unlock(ws, me) {
    const h = ws.hall;
    if (!h || !roomLocked.has(h)) return reply(ws, 'This room is not locked.', true);
    setRoomLock(h, false, me.username);
    await logAction(me.username, null, 'unlock room', roomLabel(h));
  },
  async slow(ws, me, rest) {
    const h = ws.hall;
    if (!h) return reply(ws, 'Enter a room first.', true);
    const raw = nextArg(rest)[0].replace(/s$/i, '');
    if (raw === '' || !/^\d+$/.test(raw)) return reply(ws, 'Use: /slow seconds (0 to 120). /slow 0 turns it off.', true);
    const n = clampInt(raw, 0, 120);
    setRoomSlow(h, n, me.username);
    await logAction(me.username, null, 'room slow mode', roomLabel(h) + ' | ' + (n ? n + ' seconds' : 'off'));
  },
  online(ws) {
    const c = roomCounts(), parts = [];
    for (let i = 1; i <= ROOM_COUNT; i++) parts.push(roomLabel(i) + ': ' + c[i - 1] + (roomLocked.has(i) ? ' (locked)' : '') + (roomSlow[i] ? ' (slow ' + roomSlow[i] + 's)' : ''));
    parts.push('Moderator Room: ' + c[STAFF_ROOM - 1]);
    let playing = 0;
    tables.forEach((t) => { if (t.phase === 'playing') playing++; });
    reply(ws, userSock.size + ' online | ' + parts.join(' | ') + ' | games in play: ' + playing);
  },
  clear(ws) { return clearChat(ws); },
  async ban(ws, me, rest) {
    const [who, r1] = nextArg(rest);
    if (needName(ws, who, '/ban name [time or perm] [reason]')) return;
    const u = await findAnyone(who);
    if (!u) return reply(ws, 'Player not found: ' + who, true);
    const { mins, reason } = timeAndReason(r1, 1440);
    await viaAction(ws, me, { id: u.id, action: 'ban', minutes: mins, reason });
  },
  async unban(ws, me, rest) {
    const [who] = nextArg(rest);
    if (needName(ws, who, '/unban name')) return;
    const u = await findAnyone(who);
    if (!u) return reply(ws, 'Player not found: ' + who, true);
    await viaAction(ws, me, { id: u.id, action: 'unban' });
  },
  async announce(ws, me, rest) {
    const text = String(rest || '').trim().slice(0, 200);
    if (!text) return reply(ws, 'Use: /announce message', true);
    announce(ws.user.name, ws.user.id, ws.user.role, text);
    await logAction(me.username, null, 'announce', text + ' | in game');
  }
};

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
  if (!t || t.phase !== 'waiting') return;
  t.inviteTo = target.user.id;
  // The player's own screen counts down from 30 seconds. This is for when that screen has gone.
  t.inviteTimer = setTimeout(() => { if (tables.get(t.id) === t && t.phase === 'waiting' && t.inviteTo) { deleteTable(t); send(ws, { type: 'left' }); } }, 40000);
  send(target, { type: 'invite', from: ws.user.name, fromId: ws.user.id, table: t.id, opts: t.opts });
  touch(t.hall);
}
// The invited player said no
function declineInvite(ws, m) {
  const t = tables.get(Number(m.table));
  if (!t || t.phase !== 'waiting' || !t.inviteTo || t.inviteTo !== ws.user.id) return;
  const host = t.players[0].ws;
  endInvite(t, false); deleteTable(t);
  if (host) { send(host, { type: 'declined', name: ws.user.name }); send(host, { type: 'left' }); }
}
setInterval(() => { const now = Date.now(); after.forEach((g, id) => { if (now - g.at > 900000) after.delete(id); }); }, 60000);

async function doAuth(ws, m) {
  const uid = verify(m.token), u = uid ? await getUser(uid) : null;
  if (!u || !tokenCurrent(m.token, u)) return send(ws, { type: 'autherror' });
  if (isClosed(u)) { send(ws, { type: 'removed', text: CLOSED_MSG }); return ws.close(); }
  if (isBanned(u)) { send(ws, { type: 'removed', text: 'Your account is banned ' + banText(u.banned_until, u.ban_reason) }); return ws.close(); }
  const staffer = !!POWER[u.role];
  if (!staffer && ipBanned(ws.ip)) { send(ws, { type: 'removed', text: IP_BLOCK_MSG }); return ws.close(); }
  if (!staffer && SET.maintenance) { send(ws, { type: 'removed', text: SET.maintenanceMsg }); return ws.close(); }
  const old = userSock.get(u.id);
  if (old && old !== ws) { send(old, { type: 'kicked' }); leaveHall(old); try { old.close(); } catch (e) { /* ignore */ } }
  ws.user = { id: u.id, name: disp(u), username: u.username, avatar: u.avatar, flag: u.flag || '', role: u.role, wins: u.wins, losses: u.losses, rating: u.rating,
    mutedUntil: u.muted_until ? new Date(u.muted_until).getTime() : 0, created: new Date(u.created_at).getTime(), color: u.chat_color || '' };
  ws.since = Date.now();
  ws.token = String(m.token);
  userSock.set(u.id, ws);
  db.query('UPDATE users SET last_seen = now(), last_ip = COALESCE($2, last_ip) WHERE id = $1', [u.id, ws.ip || null]).catch(() => {});
  const t = tables.get(userTable.get(u.id));
  let h = 0;
  if (t) h = t.hall;
  else {
    const want = Number(m.room);
    if (((want >= 1 && want <= ROOM_COUNT) || (want === STAFF_ROOM && staffer)) && (halls[want].size < ROOM_LIMIT || staffer) && !roomRefusal(ws, want)) h = want;
  }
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
    case 'decline': return declineInvite(ws, m);
    case 'uninvite':
      if (t && t.phase === 'waiting' && t.inviteTo) { deleteTable(t); send(ws, { type: 'left' }); }
      return;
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
// Limits for one visitor, so nobody can slow the game down for everyone. Playing uses about 20 messages a second at most.
const NET_SOCKETS = 40, SOCKET_MESSAGES = 300, LOGIN_WAIT_MS = 30000, socketsOf = new Map();
wss.on('error', (e) => console.error('Game connection error:', e.message));
wss.on('connection', (ws, req) => {
  // A broken or oversized message only closes that visitor's connection. Without this line it would stop the whole server.
  ws.on('error', (e) => { console.error('Bad connection closed:', e.message); try { ws.terminate(); } catch (x) { /* ignore */ } });
  ws.isAlive = true; ws.hall = 0; ws.watching = 0; ws.ip = ipOf(req);
  if (req.headers['x-forwarded-for']) {
    const k = netOf(ws.ip), n = (socketsOf.get(k) || 0) + 1;
    if (n > NET_SOCKETS) return ws.terminate();
    socketsOf.set(k, n);
    ws.on('close', () => { const left = (socketsOf.get(k) || 1) - 1; if (left > 0) socketsOf.set(k, left); else socketsOf.delete(k); });
  }
  const wait = setTimeout(() => { if (!ws.user) ws.terminate(); }, LOGIN_WAIT_MS);
  ws.on('close', () => clearTimeout(wait));
  ws.on('pong', () => { ws.isAlive = true; });
  let from = 0, count = 0;
  ws.on('message', (data) => {
    const now = Date.now();
    if (now - from > 5000) { from = now; count = 0; }
    if (++count > SOCKET_MESSAGES) return ws.terminate();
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

// ---------- Extra MCP pages (mcp-extra.js, next to this file) ----------
// If mcp-extra.js is missing or has a problem, the game keeps running and those MCP pages just say they are not available.
// addPerm lets mcp-extra.js add new MCP permissions without changing this file.
const CTX = {
  app, db, mcp, wrap, auth, limited, guessing, wrongPassword, passwordProblem, GUESS_MSG, findUser, endSession, send, announce, logAction, getUser, findByKey, isOwner, isBanned, isMuted, isClosed, disp, stats, like, clampInt,
  userSock, tables, halls, POWER, Rank, GAME_MODES, START_RATING, MCP_OWNERS, MCP_PERMS, ROOM_COUNT, STAFF_ROOM,
  roomLocked, roomSlow, roomBlocks, setRoomLock, setRoomSlow, roomKick, moveToRoom, roomStateOut, cantTouch, roomLabel,
  addPerm(p) { if (p && p.key && !MCP_PERMS.some((x) => x.key === p.key)) MCP_PERMS.push({ key: String(p.key), group: p.group || 'Extra', label: p.label || p.key, def: !!p.def }); },
  get settings() { return SET; }
};
// A wrong address gets a proper page, and a request that makes no sense gets a short answer. These come after every other page.
const NOT_FOUND = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Page not found - 8Ballers.org</title>
<style>body{margin:0;min-height:100vh;color:#e9edff;font:16px/1.5 "Segoe UI",system-ui,Arial,sans-serif;background:radial-gradient(900px 520px at 80% -10%,rgba(61,92,245,.32),transparent 60%) #050a2a}
main{zoom:var(--z,1);max-width:520px;margin:110px auto;padding:34px 30px;text-align:center;border:1px solid rgba(130,155,255,.3);border-radius:20px;background:linear-gradient(180deg,rgba(28,40,135,.6),rgba(9,15,66,.9))}
i{display:inline-grid;place-items:center;width:84px;height:84px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#666,#000 62%);box-shadow:0 0 26px rgba(255,213,74,.35)}i b{display:grid;place-items:center;width:38px;height:38px;border-radius:50%;background:#fff;color:#111;font:800 20px Arial}
h1{margin:18px 0 6px;font-size:28px;color:#ffd54a}p{margin:0 0 22px;color:#cfd8ff}a{display:inline-block;padding:11px 24px;border-radius:20px;font-weight:700;color:#1a1000;text-decoration:none;background:linear-gradient(180deg,#ffe58a,#f0b010)}</style></head>
<body><main><i><b>8</b></i><h1>That page is not here</h1><p>The address may be wrong, or the page has been removed.</p><a href="/">Back to the game</a></main><script src="/rank.js"></script><script src="/menu.js"></script></body></html>`;
function lastPages() {
  app.use((req, res) => (/^\/api\//.test(req.path) ? res.status(404).json({ error: 'Not found.' }) : res.status(404).send(NOT_FOUND)));
  app.use((e, req, res, next) => {
    const s = e.status >= 400 && e.status < 500 ? e.status : 500;
    if (s === 500) console.error(e);
    if (res.headersSent) return next(e);
    res.status(s).json({ error: s === 413 ? 'That is too much to send at once.' : s === 500 ? 'Server error. Please try again.' : 'The server did not understand that.' });
  });
}
function loadExtra() {
  let mod;
  try { mod = require('./mcp-extra.js'); } catch (e) {
    if (e.code === 'MODULE_NOT_FOUND' && /mcp-extra/.test(e.message)) console.log('mcp-extra.js not found: the extra MCP pages are off.');
    else console.error('mcp-extra.js could not be loaded:', e.message);
    return Promise.resolve();
  }
  return Promise.resolve()
    .then(() => (mod && typeof mod.setup === 'function' ? mod.setup(CTX) : null))
    .then(() => console.log('mcp-extra.js loaded.'))
    .catch((e) => console.error('mcp-extra.js setup failed:', e.message));
}
// Player emails and password reset links (email.js, next to this file)
async function loadEmail() {
  try { await require('./email.js').setup(CTX); }
  catch (e) { console.error('email.js could not start, so email is off:', e.message); }
}

// One account for the game and the forum (forum-link.js, next to this file)
async function loadForumLink() {
  try { await require('./forum-link.js').setup(CTX); }
  catch (e) { console.error('forum-link.js could not start, so the forum link is off:', e.message); }
}

initDb()
  .then(() => Promise.all([loadSettings(), loadIpBans(), loadMcpStaff(), loadRoomState()]))
  .then(() => loadExtra())
  .then(() => loadEmail())
  .then(() => loadForumLink())
  .then(() => lastPages())
  .then(() => {
    pruneChatLog();
    setInterval(sample, SAMPLE_MINUTES * 60000);
    setInterval(() => { loadIpBans().catch((e) => console.error('Loading IP bans failed:', e.message)); }, 600000);
    // From here on, one unexpected mistake is written to the log and the games carry on. Many in a minute means a restart.
    let slips = [];
    const slip = (e) => {
      console.error('Unexpected error:', e);
      slips = slips.filter((t) => Date.now() - t < 60000); slips.push(Date.now());
      if (slips.length > 20) process.exit(1);
    };
    server.once('listening', () => { process.on('uncaughtException', slip); process.on('unhandledRejection', slip); });
    server.listen(PORT, () => console.log('8 Ball Pool server running on port ' + PORT + ' (database: ' + (LOCAL_DB ? 'on this server' : 'remote') +
      ', forum MCP: ' + (MCP_SECRET.length >= 32 ? 'on' : 'off') + ', in-game staff commands: ' + COMMANDS.length +
      ', locked rooms: ' + roomLocked.size + ', version ' + VERSION.commit + ')'));
  })
  .catch((e) => { console.error('Could not connect to the database. Check DATABASE_URL.', e.message); process.exit(1); });
