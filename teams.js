/* 8Ballers teams and tournaments: teams, team challenges, and knockout or league tournaments between teams.
   Goes next to server.js (same folder). mcp-extra.js loads it when the game starts.
   How a team match works: each team picks a line-up (board 1, board 2...). Board 1 plays board 1 and so on.
   The two players play a normal rated game against each other in any room. The first rated game between them
   (same game type) after the boards start counts. The team that wins most boards wins the match.
   If this file has a problem, the game keeps running and only teams are off. */
'use strict';
const path = require('path');
const fs = require('fs');
const jwt = require('jsonwebtoken');

// ---------- Settings you can change ----------
const MIN_GAMES = 50;             // games a player needs before they can create a team (staff do not)
const TEAM_SIZE_DEFAULT = 20, TEAM_SIZE_MIN = 5, TEAM_SIZE_MAX = 50;
const REJOIN_HOURS = 24;          // after leaving a team, wait this long before joining or creating another (staff do not)
const CREATE_DAYS = 7;            // one new team per player every 7 days (staff do not)
const RENAME_DAYS = 30;           // captains can rename their team once every 30 days
const MAX_REQUESTS = 5;           // join requests a player can have waiting at once
const MAX_CHALLENGES = 3;         // challenges a team can have waiting at once
const BOARD_CHOICES = [1, 3, 5, 7];
const LINEUP_HOURS = 12;          // captains can change their line-up for up to 12 hours after a match opens
const CHALLENGE_HOURS = 48;       // time to finish a team challenge
const EXPIRE_DAYS = 7;            // invites, requests and challenges expire after 7 days
const K_TEAM = 32;                // how fast team ratings move
const HAS_SOMETHING = /[\p{L}\p{N}\p{S}\p{Extended_Pictographic}]/u;   // a name or tag needs at least one of these
const STAFF_WORDS = /(?<!b)adm[il]n|moderator|staff|official|offlclal|8ballers/;
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const JOIN_MODES = ['open', 'request', 'invite'];
const RANK = { member: 0, officer: 1, captain: 2 };
const MODE_NAMES = { '8ball': '8-Ball', '9ball': '9-Ball', straight: 'Straight Pool', snooker: 'Snooker' };

// Knockout seeding: 1 plays the lowest seed, and the top seeds can only meet late
function seedOrder(size) {
  let o = [1];
  while (o.length < size) { const n = o.length * 2 + 1; o = o.reduce((a, x) => a.concat([x, n - x]), []); }
  return o;
}

async function setup(C) {
  const { app, db, wrap, mcp, getUser, isBanned, isClosed, isOwner, disp, userSock, send, logAction, Rank, GAME_MODES, POWER, like, clampInt } = C;
  const SECRET = process.env.JWT_SECRET || '';
  if (typeof C.addPerm === 'function') C.addPerm({ key: 'teams', group: 'Game', label: 'Manage teams and run tournaments', def: false });

  /* ---------- Database ---------- */
  await db.query(`CREATE TABLE IF NOT EXISTS teams (id SERIAL PRIMARY KEY, name TEXT NOT NULL, name_lower TEXT NOT NULL UNIQUE, tag TEXT NOT NULL,
    tag_lower TEXT NOT NULL UNIQUE, about TEXT, notice TEXT, color TEXT NOT NULL DEFAULT '#3d5cf5', emblem INTEGER NOT NULL DEFAULT 0,
    join_mode TEXT NOT NULL DEFAULT 'request', max_members INTEGER NOT NULL DEFAULT 20, captain_id INTEGER NOT NULL,
    rating INTEGER NOT NULL DEFAULT 1000, ties_won INTEGER NOT NULL DEFAULT 0, ties_lost INTEGER NOT NULL DEFAULT 0,
    boards_won INTEGER NOT NULL DEFAULT 0, boards_lost INTEGER NOT NULL DEFAULT 0, titles INTEGER NOT NULL DEFAULT 0,
    created_by INTEGER, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), renamed_at TIMESTAMPTZ, disbanded_at TIMESTAMPTZ,
    locked_at TIMESTAMPTZ, lock_reason TEXT)`);
  await db.query(`CREATE TABLE IF NOT EXISTS team_members (user_id INTEGER PRIMARY KEY, team_id INTEGER NOT NULL,
    role TEXT NOT NULL DEFAULT 'member', joined_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query('CREATE INDEX IF NOT EXISTS team_members_team ON team_members (team_id)');
  await db.query(`CREATE TABLE IF NOT EXISTS team_requests (id SERIAL PRIMARY KEY, team_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
    kind TEXT NOT NULL, by_id INTEGER, message TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (team_id, user_id))`);
  await db.query(`CREATE TABLE IF NOT EXISTS team_history (id SERIAL PRIMARY KEY, team_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(), join_how TEXT, left_at TIMESTAMPTZ, leave_how TEXT)`);
  await db.query('CREATE INDEX IF NOT EXISTS team_history_user ON team_history (user_id, left_at)');
  await db.query(`CREATE TABLE IF NOT EXISTS team_log (id SERIAL PRIMARY KEY, team_id INTEGER NOT NULL, text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query('CREATE INDEX IF NOT EXISTS team_log_team ON team_log (team_id, id)');
  await db.query(`CREATE TABLE IF NOT EXISTS tournaments (id SERIAL PRIMARY KEY, name TEXT NOT NULL, about TEXT, prize TEXT,
    format TEXT NOT NULL DEFAULT 'knockout', mode TEXT NOT NULL DEFAULT '8ball', boards INTEGER NOT NULL DEFAULT 3,
    max_teams INTEGER NOT NULL DEFAULT 8, signup_ends TIMESTAMPTZ, auto_start BOOLEAN NOT NULL DEFAULT true,
    round_hours INTEGER NOT NULL DEFAULT 48, status TEXT NOT NULL DEFAULT 'signup', rounds INTEGER NOT NULL DEFAULT 0,
    winner_team INTEGER, created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), started_at TIMESTAMPTZ, finished_at TIMESTAMPTZ)`);
  await db.query(`CREATE TABLE IF NOT EXISTS tournament_teams (tournament_id INTEGER NOT NULL, team_id INTEGER NOT NULL, seed INTEGER,
    roster INTEGER[], points INTEGER NOT NULL DEFAULT 0, withdrawn BOOLEAN NOT NULL DEFAULT false,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (tournament_id, team_id))`);
  await db.query(`CREATE TABLE IF NOT EXISTS team_challenges (id SERIAL PRIMARY KEY, from_team INTEGER NOT NULL, to_team INTEGER NOT NULL,
    boards INTEGER NOT NULL, mode TEXT NOT NULL, message TEXT, status TEXT NOT NULL DEFAULT 'pending', by_id INTEGER, tie_id INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query(`CREATE TABLE IF NOT EXISTS team_ties (id SERIAL PRIMARY KEY, tournament_id INTEGER, round INTEGER NOT NULL DEFAULT 1,
    slot INTEGER NOT NULL DEFAULT 0, team_a INTEGER, team_b INTEGER, boards INTEGER NOT NULL, mode TEXT NOT NULL,
    ranked BOOLEAN NOT NULL DEFAULT true, status TEXT NOT NULL DEFAULT 'waiting', a_score INTEGER NOT NULL DEFAULT 0,
    b_score INTEGER NOT NULL DEFAULT 0, winner_team INTEGER, rating_change INTEGER NOT NULL DEFAULT 0, ready_at TIMESTAMPTZ,
    lineup_until TIMESTAMPTZ, deadline TIMESTAMPTZ, finished_at TIMESTAMPTZ, roster_a INTEGER[], roster_b INTEGER[],
    lineup_a INTEGER[], lineup_b INTEGER[], a_ready BOOLEAN NOT NULL DEFAULT false, b_ready BOOLEAN NOT NULL DEFAULT false,
    note TEXT, decided_by TEXT)`);
  await db.query('CREATE INDEX IF NOT EXISTS team_ties_status ON team_ties (status)');
  await db.query('CREATE INDEX IF NOT EXISTS team_ties_tour ON team_ties (tournament_id, round, slot)');
  await db.query(`CREATE TABLE IF NOT EXISTS team_boards (id SERIAL PRIMARY KEY, tie_id INTEGER NOT NULL, board INTEGER NOT NULL,
    player_a INTEGER, player_b INTEGER, status TEXT NOT NULL DEFAULT 'live', winner_team INTEGER, match_id INTEGER UNIQUE,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(), finished_at TIMESTAMPTZ)`);
  await db.query('CREATE INDEX IF NOT EXISTS team_boards_tie ON team_boards (tie_id)');

  // Topics on the forum for new teams (forum-post.js)
  let forum = null;
  try { forum = await require('./forum-post.js').setup(C); } catch (e) { console.error('Forum topics for new teams are off: ' + e.message.split('\n')[0]); }

  /* ---------- Helpers ---------- */
  const isStaff = (u) => !!u && (!!POWER[u.role] || isOwner(u));
  const fail = (res, code, error) => res.status(code).json({ error });
  const num = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2147483647 ? n : 0; };
  function clean(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }
  // Uses the word filter from Mod MCP > Settings
  function badWord(s) {
    const set = C.settings || {};
    if (set.filterMode === 'off') return false;
    const reads = [String(s).toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ')].concat(Rank.readName(s)).map((t) => ' ' + t + ' ');
    return (set.filterWords || []).some((w) => {
      w = String(w || '').toLowerCase();
      if (!w) return false;
      return reads.some((t) => (w.endsWith('*') ? t.indexOf(' ' + w.slice(0, -1)) >= 0 : t.indexOf(' ' + w + ' ') >= 0));
    });
  }
  // How a name or tag reads in normal letters. Used to search, and so nobody can copy a team with lookalike letters.
  const keyOf = (s) => Rank.foldName(s) || String(s).toLowerCase();
  try { // teams made before fancy names existed get the same kind of search name
    for (const t of (await db.query('SELECT id, name, tag, name_lower, tag_lower FROM teams WHERE disbanded_at IS NULL')).rows) {
      if (t.name_lower === keyOf(t.name) && t.tag_lower === keyOf(t.tag)) continue;
      await db.query('UPDATE teams SET name_lower = $2, tag_lower = $3 WHERE id = $1', [t.id, keyOf(t.name), keyOf(t.tag)]).catch(() => { /* another team already reads the same: leave it */ });
    }
  } catch (e) { console.error('Team search names: ' + e.message); }
  // Adding a symbol or an emoji to another team's name or tag does not make it a different one
  async function copiesTeam(v, id) {
    const a = v.name === undefined ? '' : Rank.tightName(v.name), b = v.tag === undefined ? '' : Rank.tightName(v.tag);
    if (!a && !b) return '';
    const r = await db.query('SELECT name, tag FROM teams WHERE disbanded_at IS NULL AND id <> $1', [id || 0]);
    if (a && r.rows.some((t) => Rank.tightName(t.name) === a)) return 'That team name is taken, or reads the same as another team.';
    if (b && r.rows.some((t) => Rank.tightName(t.tag) === b)) return 'That tag is taken, or reads the same as another team.';
    return '';
  }
  const forStaff = (s) => Rank.readName(s).concat(Rank.tightName(s), Rank.tightName(s, true)).some((r) => STAFF_WORDS.test(r));
  function tell(uid, text, bad) { const s = userSock.get(Number(uid)); if (s) send(s, { type: 'notice', kind: bad ? 'foul' : 'good', text }); }
  async function teamLog(teamId, text) {
    if (!teamId) return;
    await db.query('INSERT INTO team_log (team_id, text) VALUES ($1, $2)', [teamId, String(text).slice(0, 300)]);
  }
  async function tellTeam(teamId, text, bad, managersOnly) {
    if (!teamId) return;
    const r = await db.query('SELECT user_id, role FROM team_members WHERE team_id = $1', [teamId]);
    r.rows.forEach((m) => { if (!managersOnly || RANK[m.role] >= 1) tell(m.user_id, text, bad); });
  }
  function uidOf(req) {
    try { return jwt.verify(String(req.headers.authorization || '').replace(/^Bearer /, ''), SECRET).uid; } catch (e) { return null; }
  }
  const auth = (fn) => wrap(async (req, res) => {
    const uid = uidOf(req), u = uid ? await getUser(uid) : null;
    if (!u || isBanned(u) || isClosed(u)) return fail(res, 401, 'Please log in to the game first.');
    req.user = u;
    return fn(req, res);
  });
  async function nameOf(id) { const u = id ? await getUser(id) : null; return u ? disp(u) : '#' + id; }
  async function names(ids) {
    ids = [...new Set((ids || []).filter(Boolean).map(Number))];
    if (!ids.length) return {};
    const r = await db.query('SELECT id, username, nickname, avatar, rating, wins, losses FROM users WHERE id = ANY($1)', [ids]);
    const o = {};
    r.rows.forEach((u) => {
      o[u.id] = { id: u.id, name: u.nickname || u.username, username: u.username, avatar: u.avatar, rating: u.rating, winRate: Rank.winRate(u.wins, u.losses), games: u.wins + u.losses,
        stars: Rank.stars(u.wins, u.losses), online: userSock.has(u.id) };
    });
    return o;
  }
  async function memberOf(uid) {
    const r = await db.query('SELECT m.* FROM team_members m JOIN teams t ON t.id = m.team_id WHERE m.user_id = $1 AND t.disbanded_at IS NULL', [uid]);
    return r.rows[0] || null;
  }
  const canManage = (m) => !!m && RANK[m.role] >= 1;
  async function getTeam(id) { const r = await db.query('SELECT * FROM teams WHERE id = $1 AND disbanded_at IS NULL', [num(id)]); return r.rows[0] || null; }
  async function getTeamAny(id) { const r = await db.query('SELECT * FROM teams WHERE id = $1', [num(id)]); return r.rows[0] || null; }
  async function findTeam(key) {
    key = clean(key, 90).replace(/^#/, '');
    if (!key) return null;
    if (/^\d+$/.test(key)) return getTeam(key);
    key = keyOf(key);
    const r = await db.query('SELECT * FROM teams WHERE disbanded_at IS NULL AND (name_lower = $1 OR tag_lower = $1) LIMIT 1', [key]);
    return r.rows[0] || null;
  }
  async function findPlayer(key) {
    key = clean(key, 40).replace(/^[@#]/, '');
    if (!key) return null;
    if (/^\d{1,9}$/.test(key)) { const u = await getUser(Number(key)); if (u) return u; }
    const r = await db.query('SELECT * FROM users WHERE username_lower = lower($1) OR lower(nickname) = lower($1) ORDER BY (username_lower = lower($1)) DESC LIMIT 1', [key]);
    return r.rows[0] || null;
  }
  async function memberCount(teamId) { return Number((await db.query('SELECT count(*) AS n FROM team_members WHERE team_id = $1', [teamId])).rows[0].n); }
  async function tourName(id) { const r = await db.query('SELECT name FROM tournaments WHERE id = $1', [id]); return r.rows[0] ? r.rows[0].name : ''; }
  async function higherRated(a, b) {
    const r = await db.query('SELECT id, rating FROM teams WHERE id = ANY($1)', [[a, b]]);
    const ra = r.rows.find((x) => x.id === a), rb = r.rows.find((x) => x.id === b);
    return (ra ? ra.rating : 0) >= (rb ? rb.rating : 0) ? a : b;
  }

  function teamOut(t, count) {
    return { id: t.id, name: t.name, tag: t.tag, about: t.about || '', notice: t.notice || '', color: t.color, emblem: t.emblem,
      joinMode: t.join_mode, maxMembers: t.max_members, captainId: t.captain_id, rating: t.rating, tiesWon: t.ties_won, tiesLost: t.ties_lost,
      boardsWon: t.boards_won, boardsLost: t.boards_lost, titles: t.titles, created: t.created_at, locked: !!t.locked_at,
      lockReason: t.locked_at ? (t.lock_reason || '') : '', members: count == null ? undefined : Number(count) };
  }
  const TIE_SQL = `SELECT x.*, ta.name AS a_name, ta.tag AS a_tag, ta.color AS a_color, ta.emblem AS a_emblem,
    tb.name AS b_name, tb.tag AS b_tag, tb.color AS b_color, tb.emblem AS b_emblem, tr.name AS t_name
    FROM team_ties x LEFT JOIN teams ta ON ta.id = x.team_a LEFT JOIN teams tb ON tb.id = x.team_b LEFT JOIN tournaments tr ON tr.id = x.tournament_id`;
  // Every team with its place in the table (pos). A team gets a place after its first match that counts.
  const PLACES = `SELECT z.*, CASE WHEN z.ties_won + z.ties_lost > 0 THEN row_number() OVER (PARTITION BY z.ties_won + z.ties_lost > 0 ORDER BY z.rating DESC, z.ties_won DESC, z.id) END AS pos
    FROM teams z WHERE z.disbanded_at IS NULL`;
  async function placeOf(id) { const r = await db.query(`SELECT pos FROM (${PLACES}) t WHERE id = $1`, [id]); return r.rows[0] && r.rows[0].pos ? Number(r.rows[0].pos) : 0; }
  // The last 5 results of each team, newest first: { team id: ['W', 'L', ...] }. Only matches that count for rating.
  async function formOf(ids) {
    const o = {};
    if (!ids.length) return o;
    const r = await db.query(`SELECT tid, won FROM (SELECT s.tid, x.winner_team = s.tid AS won, row_number() OVER (PARTITION BY s.tid ORDER BY x.finished_at DESC, x.id DESC) AS k
      FROM team_ties x CROSS JOIN LATERAL (VALUES (x.team_a), (x.team_b)) AS s(tid) WHERE x.status = 'done' AND x.ranked AND s.tid = ANY($1)) q WHERE k <= 5 ORDER BY tid, k`, [ids]);
    r.rows.forEach((x) => { (o[x.tid] = o[x.tid] || []).push(x.won ? 'W' : 'L'); });
    return o;
  }
  function tieOut(x) {
    const side = (id, n, tag, col, em) => (id ? { id, name: n || '#' + id, tag: tag || '', color: col || '#3d5cf5', emblem: em || 0 } : null);
    return { id: x.id, tournamentId: x.tournament_id || 0, tournament: x.t_name || '', round: x.round, slot: x.slot, boards: x.boards,
      mode: x.mode, ranked: x.ranked, status: x.status, a: side(x.team_a, x.a_name, x.a_tag, x.a_color, x.a_emblem),
      b: side(x.team_b, x.b_name, x.b_tag, x.b_color, x.b_emblem), aScore: x.a_score, bScore: x.b_score, winner: x.winner_team || 0,
      ratingChange: x.rating_change || 0, readyAt: x.ready_at, lineupUntil: x.lineup_until, deadline: x.deadline, finished: x.finished_at,
      aReady: x.a_ready, bReady: x.b_ready, note: x.note || '', decidedBy: x.decided_by || '' };
  }
  function tourOut(t) {
    return { id: t.id, name: t.name, about: t.about || '', prize: t.prize || '', format: t.format, mode: t.mode, boards: t.boards,
      maxTeams: t.max_teams, status: t.status, signupEnds: t.signup_ends, autoStart: t.auto_start, roundHours: t.round_hours,
      rounds: t.rounds, started: t.started_at, finished: t.finished_at, created: t.created_at, teams: Number(t.n || 0),
      winner: t.winner_team ? { id: t.winner_team, name: t.w_name || '#' + t.winner_team, tag: t.w_tag || '' } : null };
  }
  function challengeOut(c) {
    return { id: c.id, from: { id: c.from_team, name: c.f_name, tag: c.f_tag }, to: { id: c.to_team, name: c.t_name2, tag: c.t_tag },
      boards: c.boards, mode: c.mode, message: c.message || '', when: c.created_at };
  }

  // Checks and tidies the team fields a player or staff member sent. all = creating a new team.
  function teamFields(b, all, staff) {
    const o = {};
    if (all || 'name' in b) {
      const n = Rank.cleanName(b.name), len = Rank.nameLen(n);
      if (len < 3 || len > 24 || [...n].length > 60 || !HAS_SOMETHING.test(n)) return { error: 'Team names are 3 to 24 characters. Fancy letters, symbols and emojis are fine.' };
      if (badWord(n)) return { error: 'That team name is not allowed.' };
      if (!staff && forStaff(n)) return { error: 'That team name is reserved for staff.' };
      o.name = n;
    }
    if (all || 'tag' in b) {
      const t = Rank.cleanName(b.tag).replace(/[\s[\]]/g, '').replace(/[a-z]/g, (c) => c.toUpperCase()), len = Rank.nameLen(t);
      if (len < 2 || len > 5 || [...t].length > 15 || !HAS_SOMETHING.test(t)) return { error: 'Team tags are 2 to 5 characters, for example 8BLR. Fancy letters, symbols and emojis are fine, but no spaces.' };
      if (badWord(t)) return { error: 'That tag is not allowed.' };
      if (!staff && (forStaff(t) || Rank.readName(t).concat(Rank.tightName(t)).includes('mod'))) return { error: 'That tag is reserved for staff.' };
      o.tag = t;
    }
    if (all || 'about' in b) {
      const a = clean(b.about, 300);
      if (a && badWord(a)) return { error: 'The description contains a word that is not allowed.' };
      o.about = a;
    }
    if ('notice' in b) {
      const a = clean(b.notice, 200);
      if (a && badWord(a)) return { error: 'The team news contains a word that is not allowed.' };
      o.notice = a;
    }
    if (all || 'color' in b) o.color = COLOR_RE.test(String(b.color || '')) ? String(b.color).toLowerCase() : '#3d5cf5';
    if (all || 'emblem' in b) {
      const e = Number(b.emblem);
      o.emblem = Number.isInteger(e) && e >= 0 && e < ((Rank && Rank.AVATARS) || []).length ? e : 0;
    }
    if (all || 'joinMode' in b) o.joinMode = JOIN_MODES.includes(b.joinMode) ? b.joinMode : 'request';
    if (all || 'maxMembers' in b) o.maxMembers = clampInt(b.maxMembers || TEAM_SIZE_DEFAULT, TEAM_SIZE_MIN, TEAM_SIZE_MAX);
    return o;
  }
  // Why a player cannot join (or create) a team right now, or null
  async function joinBlock(u, teamId) {
    if (await memberOf(u.id)) return 'You are already in a team. Leave it first.';
    if (!isStaff(u)) {
      const r = await db.query('SELECT 1 FROM team_history WHERE user_id = $1 AND left_at > now() - make_interval(hours => $2) LIMIT 1', [u.id, REJOIN_HOURS]);
      if (r.rows.length) return 'You left a team recently. You can join or create a team ' + REJOIN_HOURS + ' hours after leaving.';
    }
    const rr = await db.query(`SELECT 1 FROM tournament_teams tt JOIN tournaments t ON t.id = tt.tournament_id
      WHERE t.status = 'running' AND $1 = ANY(tt.roster) AND tt.team_id <> $2 LIMIT 1`, [u.id, teamId || 0]);
    if (rr.rows.length) return 'You are still on another team\'s roster in a running tournament. You can join a new team when it ends.';
    return null;
  }
  async function addMember(teamId, uid, role, how) {
    await db.query('INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, $3)', [teamId, uid, role]);
    await db.query('INSERT INTO team_history (team_id, user_id, join_how) VALUES ($1, $2, $3)', [teamId, uid, how || 'joined']);
    await db.query('DELETE FROM team_requests WHERE user_id = $1', [uid]);
  }
  async function removeMember(teamId, uid, how) {
    await db.query('DELETE FROM team_members WHERE team_id = $1 AND user_id = $2', [teamId, uid]);
    await db.query('UPDATE team_history SET left_at = now(), leave_how = $3 WHERE team_id = $1 AND user_id = $2 AND left_at IS NULL', [teamId, uid, how || 'left']);
  }
  async function nextCaptain(teamId, exceptId) {
    const r = await db.query(`SELECT user_id FROM team_members WHERE team_id = $1 AND user_id <> $2
      ORDER BY CASE role WHEN 'officer' THEN 0 ELSE 1 END, joined_at LIMIT 1`, [teamId, exceptId]);
    return r.rows[0] ? r.rows[0].user_id : 0;
  }
  async function setCaptain(teamId, uid) {
    await db.query("UPDATE team_members SET role = 'officer' WHERE team_id = $1 AND role = 'captain'", [teamId]);
    await db.query("UPDATE team_members SET role = 'captain' WHERE team_id = $1 AND user_id = $2", [teamId, uid]);
    await db.query('UPDATE teams SET captain_id = $2 WHERE id = $1', [teamId, uid]);
  }
  // A member leaves. A captain hands over to an officer (or the oldest member). The last player leaving disbands the team.
  async function leaveTeam(m, how) {
    const t = await getTeamAny(m.team_id);
    if (m.role === 'captain') {
      const next = await nextCaptain(m.team_id, m.user_id);
      if (!next) { await disbandTeam(t, 'the last player left'); return 'disbanded'; }
      await setCaptain(m.team_id, next);
      await teamLog(m.team_id, (await nameOf(next)) + ' is the new captain.');
      tell(next, 'You are now the captain of ' + t.name + '.');
    }
    await removeMember(m.team_id, m.user_id, how);
    return 'left';
  }
  // Disbanding keeps the team's history. Its name and tag become free again.
  async function disbandTeam(t, why) {
    if (!t || t.disbanded_at) return;
    const mem = (await db.query('SELECT user_id FROM team_members WHERE team_id = $1', [t.id])).rows.map((r) => r.user_id);
    await db.query(`UPDATE teams SET disbanded_at = now(), name_lower = name_lower || ' #' || id, tag_lower = tag_lower || '#' || id
      WHERE id = $1 AND disbanded_at IS NULL`, [t.id]);
    for (const uid of mem) await removeMember(t.id, uid, 'team disbanded');
    await db.query('DELETE FROM team_requests WHERE team_id = $1', [t.id]);
    await db.query("UPDATE team_challenges SET status = 'cancelled' WHERE status = 'pending' AND (from_team = $1 OR to_team = $1)", [t.id]);
    await db.query("DELETE FROM tournament_teams tt USING tournaments tr WHERE tr.id = tt.tournament_id AND tr.status = 'signup' AND tt.team_id = $1", [t.id]);
    await db.query("UPDATE tournament_teams tt SET withdrawn = true FROM tournaments tr WHERE tr.id = tt.tournament_id AND tr.status = 'running' AND tt.team_id = $1", [t.id]);
    const open = (await db.query("SELECT * FROM team_ties WHERE status IN ('lineups', 'live') AND (team_a = $1 OR team_b = $1)", [t.id])).rows;
    for (const x of open) {
      const other = x.team_a === t.id ? x.team_b : x.team_a;
      await db.query('UPDATE team_ties SET ranked = false WHERE id = $1', [x.id]);
      x.ranked = false;
      if (other) await finishTie(x, other, t.name + ' was disbanded (walkover).', null);
    }
    await db.query("UPDATE team_ties SET status = 'cancelled', note = 'A team was disbanded.' WHERE status = 'waiting' AND tournament_id IS NULL AND (team_a = $1 OR team_b = $1)", [t.id]);
    await teamLog(t.id, 'The team was disbanded' + (why ? ': ' + why : '.'));
    mem.forEach((uid) => tell(uid, 'Your team ' + t.name + ' was disbanded' + (why ? ': ' + why : '.'), true));
  }

  async function teamFull(t, viewerId, staffView) {
    const [mem, log, ties, tours] = await Promise.all([
      db.query(`SELECT u.id, u.username, u.nickname, u.avatar, u.rating, u.wins, u.losses, m.role, m.joined_at FROM team_members m
        JOIN users u ON u.id = m.user_id WHERE m.team_id = $1
        ORDER BY CASE m.role WHEN 'captain' THEN 0 WHEN 'officer' THEN 1 ELSE 2 END, (u.wins * 1.0 / GREATEST(u.wins + u.losses, 1)) DESC, u.wins DESC`, [t.id]),
      db.query('SELECT text, created_at FROM team_log WHERE team_id = $1 ORDER BY id DESC LIMIT 40', [t.id]),
      db.query(TIE_SQL + " WHERE (x.team_a = $1 OR x.team_b = $1) AND x.status <> 'waiting' ORDER BY COALESCE(x.finished_at, x.ready_at) DESC NULLS LAST, x.id DESC LIMIT 25", [t.id]),
      db.query(`SELECT tr.id, tr.name, tr.status, tr.winner_team FROM tournament_teams tt JOIN tournaments tr ON tr.id = tt.tournament_id
        WHERE tt.team_id = $1 ORDER BY tr.id DESC LIMIT 20`, [t.id])
    ]);
    const viewer = viewerId ? mem.rows.find((x) => x.id === viewerId) : null;
    let requests = [];
    if (staffView || (viewer && RANK[viewer.role] >= 1)) {
      const r = await db.query(`SELECT q.*, u.username, u.nickname, u.avatar, u.rating, u.wins, u.losses FROM team_requests q
        JOIN users u ON u.id = q.user_id WHERE q.team_id = $1 ORDER BY q.id DESC`, [t.id]);
      requests = r.rows.map((q) => ({ id: q.id, kind: q.kind, userId: q.user_id, name: q.nickname || q.username, username: q.username,
        avatar: q.avatar, rating: q.rating, winRate: Rank.winRate(q.wins, q.losses), games: q.wins + q.losses, stars: Rank.stars(q.wins, q.losses), message: q.message || '', when: q.created_at }));
    }
    return {
      team: Object.assign(teamOut(t, mem.rows.length), { place: await placeOf(t.id), form: (await formOf([t.id]))[t.id] || [] }), myRole: viewer ? viewer.role : '',
      members: mem.rows.map((x) => ({ id: x.id, name: x.nickname || x.username, username: x.username, avatar: x.avatar, rating: x.rating,
        winRate: Rank.winRate(x.wins, x.losses), games: x.wins + x.losses, stars: Rank.stars(x.wins, x.losses), role: x.role, joined: x.joined_at, online: userSock.has(x.id) })),
      log: log.rows.map((l) => ({ text: l.text, when: l.created_at })),
      matches: ties.rows.map(tieOut),
      tournaments: tours.rows.map((x) => ({ id: x.id, name: x.name, status: x.status, won: x.winner_team === t.id })),
      requests
    };
  }

  /* ---------- Team matches: the engine ---------- */
  async function hoursFor(x) {
    if (!x.tournament_id) return CHALLENGE_HOURS;
    const r = await db.query('SELECT round_hours FROM tournaments WHERE id = $1', [x.tournament_id]);
    return r.rows[0] ? r.rows[0].round_hours : CHALLENGE_HOURS;
  }
  // Players who can play for a team in this match, strongest first: players with enough games for stars, then the best win rating, then the most wins. In tournaments only the roster from the start counts.
  async function rosterFor(x, teamId) {
    if (!teamId) return [];
    let ids = null;
    if (x.tournament_id) {
      const r = await db.query('SELECT roster, withdrawn FROM tournament_teams WHERE tournament_id = $1 AND team_id = $2', [x.tournament_id, teamId]);
      if (!r.rows[0] || r.rows[0].withdrawn) return [];
      ids = r.rows[0].roster || [];
    }
    const r = await db.query(`SELECT u.id FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = $1 AND u.closed_at IS NULL
      AND (u.banned_until IS NULL OR u.banned_until < now())` + (ids ? ' AND u.id = ANY($2)' : '') +
      ` ORDER BY (u.wins + u.losses >= ${Number(Rank.STAR_GAMES)}) DESC, (u.wins * 1.0 / GREATEST(u.wins + u.losses, 1)) DESC, u.wins DESC, u.id`, ids ? [teamId, ids] : [teamId]);
    return r.rows.map((y) => y.id);
  }
  function fixLineup(lineup, eligible, n) {
    const ok = [];
    (lineup || []).forEach((id) => { if (ok.length < n && eligible.includes(id) && !ok.includes(id)) ok.push(id); });
    eligible.forEach((id) => { if (ok.length < n && !ok.includes(id)) ok.push(id); });
    return ok;
  }
  // A match opens: rosters are checked, line-ups are filled in automatically, captains can change them for a while
  async function openTie(x) {
    const [ra, rb] = await Promise.all([rosterFor(x, x.team_a), rosterFor(x, x.team_b)]);
    const shortA = ra.length < x.boards, shortB = rb.length < x.boards;
    if (shortA || shortB) {
      const [ta, tb] = await Promise.all([getTeamAny(x.team_a), getTeamAny(x.team_b)]);
      if (shortA && shortB && !x.tournament_id) {
        await db.query("UPDATE team_ties SET status = 'cancelled', note = 'Neither team had enough players.', finished_at = now() WHERE id = $1 AND status = 'waiting'", [x.id]);
        return;
      }
      await db.query('UPDATE team_ties SET ranked = false WHERE id = $1', [x.id]);
      x.ranked = false;
      if (shortA && shortB) return finishTie(x, await higherRated(x.team_a, x.team_b), 'Neither team had enough players. Decided by team rating.', null);
      const short = shortA ? ta : tb;
      return finishTie(x, shortA ? x.team_b : x.team_a, (short ? short.name : 'A team') + ' did not have enough players (walkover).', null);
    }
    const total = await hoursFor(x), lh = Math.max(1, Math.min(LINEUP_HOURS, Math.floor(total / 4)));
    const r = await db.query(`UPDATE team_ties SET status = 'lineups', ready_at = now(), lineup_until = now() + make_interval(hours => $2),
      deadline = now() + make_interval(hours => $3), roster_a = $4, roster_b = $5, lineup_a = $6, lineup_b = $7, a_ready = false, b_ready = false
      WHERE id = $1 AND status = 'waiting' RETURNING *`, [x.id, lh, total, ra, rb, ra.slice(0, x.boards), rb.slice(0, x.boards)]);
    if (!r.rows.length) return;
    const [ta, tb] = await Promise.all([getTeamAny(x.team_a), getTeamAny(x.team_b)]);
    const what = (ta ? ta.name : '?') + ' vs ' + (tb ? tb.name : '?') + ' (' + x.boards + ' board' + (x.boards === 1 ? '' : 's') + ', ' + (MODE_NAMES[x.mode] || x.mode) + ')';
    const tip = ' Captains and officers can change the line-up for ' + lh + ' hour(s) on the Teams page.';
    [x.team_a, x.team_b].forEach((id) => tellTeam(id, 'Team match open: ' + what + '.' + tip));
  }
  // Line-ups are locked and the boards start
  async function goLive(id) {
    const r = await db.query("UPDATE team_ties SET status = 'live' WHERE id = $1 AND status = 'lineups' RETURNING *", [id]);
    if (!r.rows.length) return;
    const x = r.rows[0];
    const [ea, eb] = await Promise.all([rosterFor(x, x.team_a), rosterFor(x, x.team_b)]);
    const la = fixLineup(x.lineup_a, ea, x.boards), lb = fixLineup(x.lineup_b, eb, x.boards);
    const nm = await names(la.concat(lb));
    const [ta, tb] = await Promise.all([getTeamAny(x.team_a), getTeamAny(x.team_b)]);
    const tag = (t) => (t ? t.tag : '?'), who = (id) => (nm[id] ? nm[id].name : '#' + id);
    let sa = 0, sb = 0;
    for (let i = 0; i < x.boards; i++) {
      const pa = la[i] || null, pb = lb[i] || null;
      if (pa && pb) {
        await db.query("INSERT INTO team_boards (tie_id, board, player_a, player_b, status) VALUES ($1, $2, $3, $4, 'live')", [x.id, i + 1, pa, pb]);
        const msg = (mine, theirs, opp) => 'Team match ' + tag(mine) + ' vs ' + tag(theirs) + ', board ' + (i + 1) + ': you play ' + who(opp) +
          '. Invite them to a rated ' + (MODE_NAMES[x.mode] || x.mode) + ' game in any room. Your first rated game against each other counts.';
        tell(pa, msg(ta, tb, pb));
        tell(pb, msg(tb, ta, pa));
      } else {
        const w = pa ? x.team_a : pb ? x.team_b : null;
        await db.query('INSERT INTO team_boards (tie_id, board, player_a, player_b, status, winner_team, finished_at) VALUES ($1, $2, $3, $4, $5, $6, now())',
          [x.id, i + 1, pa, pb, w ? 'done' : 'void', w]);
        if (w === x.team_a) sa++; else if (w === x.team_b) sb++;
      }
    }
    await db.query('UPDATE team_ties SET lineup_a = $2, lineup_b = $3, a_score = a_score + $4, b_score = b_score + $5 WHERE id = $1', [x.id, la, lb, sa, sb]);
    await maybeFinish(x.id, false);
  }
  // Looks for rated games between board opponents
  async function checkBoards() {
    const r = await db.query(`SELECT b.*, x.mode, x.team_a, x.team_b FROM team_boards b JOIN team_ties x ON x.id = b.tie_id
      WHERE b.status = 'live' AND x.status = 'live' ORDER BY b.id LIMIT 500`);
    const changed = new Set();
    for (const b of r.rows) {
      try {
        const m = (await db.query(`SELECT id, winner_id FROM matches WHERE mode = $1 AND created_at > $2
          AND ((winner_id = $3 AND loser_id = $4) OR (winner_id = $4 AND loser_id = $3))
          AND NOT EXISTS (SELECT 1 FROM team_boards z WHERE z.match_id = matches.id) ORDER BY id LIMIT 1`, [b.mode, b.started_at, b.player_a, b.player_b])).rows[0];
        if (!m) continue;
        const w = m.winner_id === b.player_a ? b.team_a : b.team_b;
        const up = await db.query("UPDATE team_boards SET status = 'done', winner_team = $2, match_id = $3, finished_at = now() WHERE id = $1 AND status = 'live' RETURNING id", [b.id, w, m.id]);
        if (!up.rows.length) continue;
        await db.query('UPDATE team_ties SET a_score = a_score + $2, b_score = b_score + $3 WHERE id = $1', [b.tie_id, w === b.team_a ? 1 : 0, w === b.team_b ? 1 : 0]);
        changed.add(b.tie_id);
      } catch (e) { if (e.code !== '23505') console.error('Team board check failed:', e.message); }
    }
    for (const id of changed) await maybeFinish(id, false);
  }
  async function maybeFinish(id, atDeadline) {
    const x = (await db.query('SELECT * FROM team_ties WHERE id = $1', [id])).rows[0];
    if (!x || x.status !== 'live') return;
    const need = Math.floor(x.boards / 2) + 1;
    const left = Number((await db.query("SELECT count(*) AS n FROM team_boards WHERE tie_id = $1 AND status = 'live'", [id])).rows[0].n);
    let w = 0, note = '';
    if (x.a_score >= need) w = x.team_a;
    else if (x.b_score >= need) w = x.team_b;
    else if (!left || atDeadline) {
      if (x.a_score !== x.b_score) w = x.a_score > x.b_score ? x.team_a : x.team_b;
      else { w = await higherRated(x.team_a, x.team_b); note = 'Level on boards, decided by team rating.'; }
      if (atDeadline && left) note = ('Time ran out: unplayed boards were not counted. ' + note).trim();
    }
    if (w) await finishTie(x, w, note, null);
  }
  async function rateTeams(w, l, x) {
    const [tw, tl] = await Promise.all([getTeamAny(w), getTeamAny(l)]);
    if (!tw || !tl) return;
    const exp = 1 / (1 + Math.pow(10, (tl.rating - tw.rating) / 400)), d = Math.max(1, Math.round(K_TEAM * (1 - exp)));
    const ws = w === x.team_a ? x.a_score : x.b_score, ls = w === x.team_a ? x.b_score : x.a_score;
    await db.query('UPDATE teams SET rating = rating + $2, ties_won = ties_won + 1, boards_won = boards_won + $3, boards_lost = boards_lost + $4 WHERE id = $1', [w, d, ws, ls]);
    await db.query('UPDATE teams SET rating = GREATEST(100, rating - $2), ties_lost = ties_lost + 1, boards_won = boards_won + $3, boards_lost = boards_lost + $4 WHERE id = $1', [l, d, ls, ws]);
    await db.query('UPDATE team_ties SET rating_change = $2 WHERE id = $1', [x.id, d]);
  }
  async function finishTie(x, w, note, by) {
    const r = await db.query(`UPDATE team_ties SET status = 'done', winner_team = $2, finished_at = now(), note = COALESCE(NULLIF($3, ''), note), decided_by = $4
      WHERE id = $1 AND status IN ('waiting', 'lineups', 'live') RETURNING *`, [x.id, w, note || '', by || null]);
    if (!r.rows.length) return;
    x = r.rows[0];
    await db.query("UPDATE team_boards SET status = 'void', finished_at = now() WHERE tie_id = $1 AND status = 'live'", [x.id]);
    const l = w === x.team_a ? x.team_b : x.team_a;
    if (x.ranked && l) await rateTeams(w, l, x);
    if (l) {
      const [tw, tl] = await Promise.all([getTeamAny(w), getTeamAny(l)]);
      const ws = w === x.team_a ? x.a_score : x.b_score, ls = w === x.team_a ? x.b_score : x.a_score;
      const where = x.tournament_id ? ' in ' + ((await tourName(x.tournament_id)) || 'the tournament') : '';
      const extra = x.note ? ' ' + x.note : '';
      await teamLog(w, 'Beat ' + (tl ? tl.name : '?') + ' ' + ws + '-' + ls + where + '.' + extra);
      await teamLog(l, 'Lost to ' + (tw ? tw.name : '?') + ' ' + ls + '-' + ws + where + '.' + extra);
      tellTeam(w, (tw ? tw.name : '?') + ' beat ' + (tl ? tl.name : '?') + ' ' + ws + '-' + ls + where + '!');
      tellTeam(l, (tw ? tw.name : '?') + ' beat ' + (tl ? tl.name : '?') + ' ' + ws + '-' + ls + where + '.', true);
    }
    if (x.tournament_id) {
      await db.query('UPDATE tournament_teams SET points = points + 1 WHERE tournament_id = $1 AND team_id = $2', [x.tournament_id, w]);
      await advance(x);
    }
  }
  // Knockout: the winner moves into the next round. League: the tournament ends when every match is played.
  async function advance(x) {
    const tr = (await db.query('SELECT * FROM tournaments WHERE id = $1', [x.tournament_id])).rows[0];
    if (!tr || tr.status !== 'running') return;
    if (tr.format === 'knockout') {
      if (x.round >= tr.rounds) return finishTournament(tr, x.winner_team);
      const side = x.slot % 2 === 0 ? 'team_a' : 'team_b';
      await db.query(`UPDATE team_ties SET ${side} = $4, ready_at = now() WHERE tournament_id = $1 AND round = $2 AND slot = $3 AND status = 'waiting'`,
        [tr.id, x.round + 1, Math.floor(x.slot / 2), x.winner_team]);
      return;
    }
    const left = Number((await db.query("SELECT count(*) AS n FROM team_ties WHERE tournament_id = $1 AND status IN ('waiting', 'lineups', 'live')", [tr.id])).rows[0].n);
    if (!left) { const st = await standings(tr.id); return finishTournament(tr, st.length ? st[0].id : null); }
  }
  async function finishTournament(tr, winner) {
    const r = await db.query("UPDATE tournaments SET status = 'finished', finished_at = now(), winner_team = $2 WHERE id = $1 AND status = 'running' RETURNING *", [tr.id, winner || null]);
    if (!r.rows.length) return;
    await db.query("UPDATE team_ties SET status = 'cancelled', note = 'The tournament finished.' WHERE tournament_id = $1 AND status IN ('waiting', 'lineups')", [tr.id]);
    const w = winner ? await getTeamAny(winner) : null;
    if (w) {
      await db.query('UPDATE teams SET titles = titles + 1 WHERE id = $1', [w.id]);
      await teamLog(w.id, 'Won the tournament ' + tr.name + '! \u{1F3C6}');
      tellTeam(w.id, 'Your team won ' + tr.name + '! \u{1F3C6}');
      try { C.announce('Tournaments', 0, 'admin', w.name + ' [' + w.tag + '] won the tournament ' + tr.name + '! Congratulations!'); } catch (e) { /* ignore */ }
    }
    await logAction('(system)', w ? w.name : null, 'tournament finished', tr.name + (w ? ' | winner ' + w.name : ' | no winner'));
  }
  async function standings(tid) {
    const r = await db.query(`SELECT tt.team_id, tt.seed, tt.points, tt.withdrawn, tt.roster, tt.joined_at, tm.name, tm.tag, tm.color, tm.emblem, tm.rating,
      COALESCE(SUM(CASE WHEN x.team_a = tt.team_id THEN x.a_score WHEN x.team_b = tt.team_id THEN x.b_score ELSE 0 END), 0) AS bf,
      COALESCE(SUM(CASE WHEN x.team_a = tt.team_id THEN x.b_score WHEN x.team_b = tt.team_id THEN x.a_score ELSE 0 END), 0) AS ba,
      COUNT(x.id) FILTER (WHERE x.winner_team = tt.team_id) AS w,
      COUNT(x.id) FILTER (WHERE x.winner_team IS NOT NULL AND x.winner_team <> tt.team_id) AS l
      FROM tournament_teams tt JOIN teams tm ON tm.id = tt.team_id
      LEFT JOIN team_ties x ON x.tournament_id = tt.tournament_id AND x.status = 'done' AND (x.team_a = tt.team_id OR x.team_b = tt.team_id)
      WHERE tt.tournament_id = $1
      GROUP BY tt.team_id, tt.seed, tt.points, tt.withdrawn, tt.roster, tt.joined_at, tm.name, tm.tag, tm.color, tm.emblem, tm.rating`, [tid]);
    const list = r.rows.map((x) => ({ id: x.team_id, name: x.name, tag: x.tag, color: x.color, emblem: x.emblem, rating: x.rating, seed: x.seed || 0,
      points: x.points, won: Number(x.w), lost: Number(x.l), boardsFor: Number(x.bf), boardsAgainst: Number(x.ba), withdrawn: x.withdrawn,
      roster: x.roster || [], joined: x.joined_at }));
    list.sort((a, b) => b.points - a.points || (b.boardsFor - b.boardsAgainst) - (a.boardsFor - a.boardsAgainst) || b.rating - a.rating);
    return list;
  }
  // Starts a tournament: removes teams without enough players, saves the rosters, seeds by team rating and makes the fixtures.
  // Returns an error message, or '' when it started.
  async function startTournament(tr, by) {
    const ent = (await db.query(`SELECT tt.team_id FROM tournament_teams tt JOIN teams tm ON tm.id = tt.team_id
      WHERE tt.tournament_id = $1 AND tm.disbanded_at IS NULL AND NOT tt.withdrawn ORDER BY tm.rating DESC, tt.joined_at`, [tr.id])).rows;
    const ok = [];
    for (const e of ent) {
      const ids = (await db.query('SELECT user_id FROM team_members WHERE team_id = $1', [e.team_id])).rows.map((x) => x.user_id);
      if (ids.length < tr.boards) {
        await db.query('DELETE FROM tournament_teams WHERE tournament_id = $1 AND team_id = $2', [tr.id, e.team_id]);
        tellTeam(e.team_id, 'Your team was removed from ' + tr.name + ': it needs at least ' + tr.boards + ' players.', true);
        continue;
      }
      ok.push({ team: e.team_id, roster: ids });
    }
    if (ok.length < 2) {
      await db.query("UPDATE tournaments SET status = 'cancelled', finished_at = now() WHERE id = $1 AND status = 'signup'", [tr.id]);
      ok.forEach((e) => tellTeam(e.team, tr.name + ' was cancelled: not enough teams entered.', true));
      await logAction(by || '(system)', null, 'tournament cancelled', tr.name + ' | fewer than 2 teams with enough players');
      return 'Not enough teams (at least 2 with enough players are needed), so the tournament was cancelled.';
    }
    let rounds;
    if (tr.format === 'league') rounds = ok.length % 2 ? ok.length : ok.length - 1;
    else { let size = 2; while (size < ok.length) size *= 2; rounds = Math.round(Math.log2(size)); }
    const up = await db.query("UPDATE tournaments SET status = 'running', started_at = now(), rounds = $2 WHERE id = $1 AND status = 'signup' RETURNING *", [tr.id, rounds]);
    if (!up.rows.length) return 'This tournament has already started.';
    tr = up.rows[0];
    for (let i = 0; i < ok.length; i++) {
      await db.query('UPDATE tournament_teams SET seed = $3, roster = $4 WHERE tournament_id = $1 AND team_id = $2', [tr.id, ok[i].team, i + 1, ok[i].roster]);
    }
    const ins = (round, slot, a, b, offsetH) => db.query(`INSERT INTO team_ties (tournament_id, round, slot, team_a, team_b, boards, mode, ranked, status, ready_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, true, 'waiting', CASE WHEN $8::int IS NULL THEN NULL ELSE now() + make_interval(hours => $8::int) END) RETURNING *`,
      [tr.id, round, slot, a, b, tr.boards, tr.mode, offsetH]);
    if (tr.format === 'knockout') {
      const size = Math.pow(2, rounds), order = seedOrder(size), at = (seed) => (ok[seed - 1] ? ok[seed - 1].team : null), byes = [];
      for (let r = 1; r <= rounds; r++) {
        const slots = size / Math.pow(2, r);
        for (let s = 0; s < slots; s++) {
          if (r === 1) {
            const a = at(order[2 * s]), b = at(order[2 * s + 1]), x = (await ins(1, s, a, b, 0)).rows[0];
            if (!a || !b) byes.push(x);
          } else await ins(r, s, null, null, null);
        }
      }
      for (const x of byes) await finishTie(x, x.team_a || x.team_b, 'Bye: no opponent in round 1.', null);
    } else {
      const list = ok.map((e) => e.team);
      if (list.length % 2) list.push(null);
      const n = list.length;
      let arr = list.slice();
      for (let r = 1; r <= n - 1; r++) {
        for (let i = 0; i < n / 2; i++) { const a = arr[i], b = arr[n - 1 - i]; if (a && b) await ins(r, i, a, b, (r - 1) * tr.round_hours); }
        arr = [arr[0], arr[n - 1]].concat(arr.slice(1, n - 1));
      }
    }
    ok.forEach((e) => tellTeam(e.team, tr.name + ' has started! Check your first match on the Teams page.'));
    await logAction(by || '(system)', null, 'tournament started', tr.name + ' | ' + ok.length + ' teams');
    try { C.announce('Tournaments', 0, 'admin', tr.name + ' has started with ' + ok.length + ' teams. Good luck!'); } catch (e) { /* ignore */ }
    setTimeout(tick, 1000);
    return '';
  }
  async function cancelTournament(tr, by, why) {
    const r = await db.query("UPDATE tournaments SET status = 'cancelled', finished_at = now() WHERE id = $1 AND status IN ('signup', 'running') RETURNING *", [tr.id]);
    if (!r.rows.length) return false;
    const ties = (await db.query("SELECT id FROM team_ties WHERE tournament_id = $1 AND status IN ('waiting', 'lineups', 'live')", [tr.id])).rows.map((x) => x.id);
    if (ties.length) {
      await db.query("UPDATE team_boards SET status = 'void', finished_at = now() WHERE status = 'live' AND tie_id = ANY($1)", [ties]);
      await db.query("UPDATE team_ties SET status = 'cancelled', note = 'The tournament was cancelled.' WHERE id = ANY($1)", [ties]);
    }
    const teams = (await db.query('SELECT team_id FROM tournament_teams WHERE tournament_id = $1', [tr.id])).rows;
    teams.forEach((x) => tellTeam(x.team_id, tr.name + ' was cancelled by staff' + (why ? ': ' + why : '.'), true));
    await logAction(by, null, 'tournament cancelled', tr.name + (why ? ' | ' + why : ''));
    return true;
  }
  async function tourFull(id) {
    const t = (await db.query(`SELECT tr.*, w.name AS w_name, w.tag AS w_tag, (SELECT count(*) FROM tournament_teams tt WHERE tt.tournament_id = tr.id) AS n
      FROM tournaments tr LEFT JOIN teams w ON w.id = tr.winner_team WHERE tr.id = $1`, [id])).rows[0];
    if (!t) return null;
    const [teams, ties] = await Promise.all([standings(id), db.query(TIE_SQL + ' WHERE x.tournament_id = $1 ORDER BY x.round, x.slot, x.id', [id])]);
    return { tournament: tourOut(t), teams, ties: ties.rows.map(tieOut) };
  }

  // Every 30 seconds: start tournaments, open matches, start boards, read results, apply deadlines, tidy up
  let busy = false;
  async function step(label, fn) { try { await fn(); } catch (e) { console.error('Teams: ' + label + ' failed:', e.message); } }
  async function tick() {
    if (busy) return;
    busy = true;
    await step('auto start', async () => {
      const ts = await db.query("SELECT * FROM tournaments WHERE status = 'signup' AND auto_start AND signup_ends IS NOT NULL AND signup_ends <= now()");
      for (const t of ts.rows) await startTournament(t, '(system)');
    });
    await step('open matches', async () => {
      const r = await db.query(`SELECT * FROM team_ties WHERE status = 'waiting' AND team_a IS NOT NULL AND team_b IS NOT NULL
        AND ready_at IS NOT NULL AND ready_at <= now() ORDER BY id LIMIT 50`);
      for (const x of r.rows) await openTie(x);
    });
    await step('start boards', async () => {
      const r = await db.query("SELECT id FROM team_ties WHERE status = 'lineups' AND (lineup_until <= now() OR (a_ready AND b_ready)) ORDER BY id LIMIT 50");
      for (const x of r.rows) await goLive(x.id);
    });
    await step('read results', checkBoards);
    await step('deadlines', async () => {
      const r = await db.query("SELECT id FROM team_ties WHERE status = 'live' AND deadline <= now() ORDER BY id LIMIT 50");
      for (const x of r.rows) await maybeFinish(x.id, true);
    });
    await step('expire', async () => {
      await db.query("UPDATE team_challenges SET status = 'expired' WHERE status = 'pending' AND created_at < now() - make_interval(days => $1)", [EXPIRE_DAYS]);
      await db.query('DELETE FROM team_requests WHERE created_at < now() - make_interval(days => $1)', [EXPIRE_DAYS]);
    });
    busy = false;
  }

  /* ---------- Player API: teams ---------- */
  app.get('/api/teams', wrap(async (req, res) => {
    const q = clean(req.query.q, 30).toLowerCase(), args = [];
    // Teams that have not played a match yet have no place in the table, so they come after the ones that have
    const best = '(t.pos IS NULL), t.pos', order = { rating: best, members: 'n DESC, ' + best, new: 't.id DESC', titles: 't.titles DESC, ' + best }[req.query.sort] || best;
    let where = 't.disbanded_at IS NULL';
    if (q) { args.push('%' + like(keyOf(q)) + '%'); where += ' AND (t.name_lower LIKE $1 OR t.tag_lower LIKE $1)'; }
    const [r, tot, last] = await Promise.all([
      db.query(`SELECT t.*, (SELECT count(*) FROM team_members m WHERE m.team_id = t.id) AS n FROM (${PLACES}) t WHERE ${where} ORDER BY ${order}, t.id LIMIT 100`, args),
      db.query(`SELECT (SELECT count(*) FROM teams WHERE disbanded_at IS NULL) AS teams, (SELECT count(*) FROM team_members m JOIN teams t ON t.id = m.team_id WHERE t.disbanded_at IS NULL) AS players,
        (SELECT count(*) FROM team_ties WHERE status = 'done') AS matches, (SELECT count(*) FROM team_ties WHERE status IN ('lineups', 'live')) AS live`),
      db.query(TIE_SQL + " WHERE x.status = 'done' AND x.team_a IS NOT NULL AND x.team_b IS NOT NULL ORDER BY x.finished_at DESC, x.id DESC LIMIT 6")
    ]);
    const ids = r.rows.map((t) => t.id);
    const [mem, form, caps] = await Promise.all([
      db.query('SELECT team_id, user_id FROM team_members WHERE team_id = ANY($1)', [ids]), formOf(ids), names(r.rows.map((t) => t.captain_id))]);
    const on = {};
    mem.rows.forEach((x) => { if (userSock.has(x.user_id)) on[x.team_id] = (on[x.team_id] || 0) + 1; });
    const c = tot.rows[0];
    res.json({ minGames: MIN_GAMES, totals: { teams: Number(c.teams), players: Number(c.players), matches: Number(c.matches), live: Number(c.live) }, recent: last.rows.map(tieOut),
      teams: r.rows.map((t) => { const k = caps[t.captain_id]; return Object.assign(teamOut(t, t.n), { place: t.pos ? Number(t.pos) : 0, form: form[t.id] || [], online: on[t.id] || 0,
        captain: k ? { id: k.id, name: k.name } : null }); }) });
  }));
  app.get('/api/teams/me', auth(async (req, res) => {
    const u = req.user, staff = isStaff(u), games = u.wins + u.losses, m = await memberOf(u.id);
    let why = '';
    if (m) why = 'You are already in a team.';
    else if (!staff && games < MIN_GAMES) why = 'You need ' + MIN_GAMES + ' games played to create a team. You have ' + games + '.';
    const pend = (kind) => db.query(`SELECT q.id, q.created_at, q.message, t.id AS tid, t.name, t.tag, t.color, t.emblem, t.rating FROM team_requests q
      JOIN teams t ON t.id = q.team_id WHERE q.user_id = $1 AND q.kind = $2 AND t.disbanded_at IS NULL ORDER BY q.id DESC`, [u.id, kind]);
    const [inv, reqs] = await Promise.all([pend('invite'), pend('request')]);
    const tm = (x) => ({ id: x.id, when: x.created_at, message: x.message || '', team: { id: x.tid, name: x.name, tag: x.tag, color: x.color, emblem: x.emblem, rating: x.rating } });
    const out = { me: { id: u.id, name: disp(u), games, staff, minGames: MIN_GAMES, canCreate: !why, why },
      team: null, role: '', invites: inv.rows.map(tm), requests: reqs.rows.map(tm), challenges: [], matches: [], boards: [] };
    const t = m ? await getTeam(m.team_id) : null;
    if (t) {
      out.team = Object.assign(teamOut(t, await memberCount(t.id)), { place: await placeOf(t.id) });
      out.role = m.role;
      const [ch, ti, bo] = await Promise.all([
        db.query(`SELECT c.*, fa.name AS f_name, fa.tag AS f_tag, tb.name AS t_name2, tb.tag AS t_tag FROM team_challenges c
          JOIN teams fa ON fa.id = c.from_team JOIN teams tb ON tb.id = c.to_team WHERE c.status = 'pending' AND (c.from_team = $1 OR c.to_team = $1) ORDER BY c.id DESC`, [t.id]),
        db.query(TIE_SQL + " WHERE (x.team_a = $1 OR x.team_b = $1) AND x.status IN ('lineups', 'live') ORDER BY x.id", [t.id]),
        db.query(`SELECT b.*, x.mode FROM team_boards b JOIN team_ties x ON x.id = b.tie_id WHERE b.status = 'live' AND (b.player_a = $1 OR b.player_b = $1)`, [u.id])
      ]);
      out.challenges = ch.rows.map(challengeOut);
      out.matches = ti.rows.map(tieOut);
      const nm = await names(bo.rows.map((b) => (b.player_a === u.id ? b.player_b : b.player_a)));
      out.boards = bo.rows.map((b) => {
        const opp = b.player_a === u.id ? b.player_b : b.player_a;
        return { id: b.id, tieId: b.tie_id, board: b.board, mode: b.mode, started: b.started_at, opponent: nm[opp] || { id: opp, name: '#' + opp } };
      });
    }
    res.json(out);
  }));
  app.get('/api/teams/:id', wrap(async (req, res) => {
    const t = await getTeam(req.params.id);
    if (!t) return fail(res, 404, 'Team not found.');
    res.json(await teamFull(t, uidOf(req), false));
  }));
  app.post('/api/teams/create', auth(async (req, res) => {
    const u = req.user, staff = isStaff(u), games = u.wins + u.losses;
    if (!staff && games < MIN_GAMES) return fail(res, 403, 'You need ' + MIN_GAMES + ' games played to create a team. You have ' + games + '.');
    const block = await joinBlock(u, 0);
    if (block) return fail(res, 400, block);
    if (!staff) {
      const r = await db.query('SELECT 1 FROM teams WHERE created_by = $1 AND created_at > now() - make_interval(days => $2) LIMIT 1', [u.id, CREATE_DAYS]);
      if (r.rows.length) return fail(res, 429, 'You can create one team every ' + CREATE_DAYS + ' days.');
    }
    const v = teamFields(req.body || {}, true, staff);
    if (v.error) return fail(res, 400, v.error);
    const same = await copiesTeam(v, 0);
    if (same) return fail(res, 409, same);
    let t;
    try {
      t = (await db.query(`INSERT INTO teams (name, name_lower, tag, tag_lower, about, color, emblem, join_mode, max_members, captain_id, created_by)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10) RETURNING *`,
        [v.name, keyOf(v.name), v.tag, keyOf(v.tag), v.about || null, v.color, v.emblem, v.joinMode, v.maxMembers, u.id])).rows[0];
    } catch (e) { if (e.code === '23505') return fail(res, 409, 'That team name or tag is taken.'); throw e; }
    try { await addMember(t.id, u.id, 'captain', 'created the team'); } catch (e) {
      await db.query('DELETE FROM teams WHERE id = $1', [t.id]);
      if (e.code === '23505') return fail(res, 400, 'You are already in a team.');
      throw e;
    }
    await teamLog(t.id, disp(u) + ' created the team.');
    await logAction('(self)', u.username, 'team created', t.name + ' [' + t.tag + '] #' + t.id, u.id);
    if (forum) forum.newTeam(t.id);
    res.json({ msg: 'Team ' + t.name + ' created. You are the captain!', team: teamOut(t, 1) });
  }));
  app.post('/api/teams/update', auth(async (req, res) => {
    const u = req.user, m = await memberOf(u.id);
    if (!canManage(m)) return fail(res, 403, 'Only the captain or officers can change the team.');
    const t = await getTeam(m.team_id);
    if (!t) return fail(res, 404, 'Team not found.');
    const b = Object.assign({}, req.body || {});
    if (m.role !== 'captain') ['name', 'tag', 'joinMode', 'maxMembers'].forEach((k) => delete b[k]);
    const v = teamFields(b, false, isStaff(u));
    if (v.error) return fail(res, 400, v.error);
    const renaming = (v.name !== undefined && v.name !== t.name) || (v.tag !== undefined && v.tag !== t.tag);
    if (renaming && !isStaff(u) && t.renamed_at && Date.now() - new Date(t.renamed_at).getTime() < RENAME_DAYS * 86400000) {
      return fail(res, 429, 'Team names and tags can be changed once every ' + RENAME_DAYS + ' days.');
    }
    if (renaming) {
      const same = await copiesTeam({ name: v.name === t.name ? undefined : v.name, tag: v.tag === t.tag ? undefined : v.tag }, t.id);
      if (same) return fail(res, 409, same);
    }
    if (v.maxMembers && v.maxMembers < await memberCount(t.id)) return fail(res, 400, 'The team already has more members than that.');
    const set = [], args = [t.id];
    const put = (col, val) => { args.push(val); set.push(col + ' = $' + args.length); };
    if (v.name !== undefined) { put('name', v.name); put('name_lower', keyOf(v.name)); }
    if (v.tag !== undefined) { put('tag', v.tag); put('tag_lower', keyOf(v.tag)); }
    if (v.about !== undefined) put('about', v.about || null);
    if (v.notice !== undefined) put('notice', v.notice || null);
    if (v.color !== undefined) put('color', v.color);
    if (v.emblem !== undefined) put('emblem', v.emblem);
    if (v.joinMode !== undefined) put('join_mode', v.joinMode);
    if (v.maxMembers !== undefined) put('max_members', v.maxMembers);
    if (renaming) set.push('renamed_at = now()');
    if (!set.length) return res.json({ msg: 'Nothing changed.' });
    try { await db.query('UPDATE teams SET ' + set.join(', ') + ' WHERE id = $1', args); } catch (e) {
      if (e.code === '23505') return fail(res, 409, 'That team name or tag is taken.');
      throw e;
    }
    if (renaming) await teamLog(t.id, disp(u) + ' renamed the team to ' + (v.name || t.name) + ' [' + (v.tag || t.tag) + '].');
    res.json({ msg: 'Team saved.' });
  }));
  app.post('/api/teams/join', auth(async (req, res) => {
    const u = req.user, b = req.body || {}, t = await getTeam(b.team);
    if (!t) return fail(res, 404, 'Team not found.');
    const block = await joinBlock(u, t.id);
    if (block) return fail(res, 400, block);
    if (t.locked_at) return fail(res, 403, t.name + ' is locked by staff at the moment.');
    const inv = (await db.query("SELECT id FROM team_requests WHERE team_id = $1 AND user_id = $2 AND kind = 'invite'", [t.id, u.id])).rows[0];
    if (t.join_mode === 'open' || inv) {
      if (await memberCount(t.id) >= t.max_members) return fail(res, 400, t.name + ' is full.');
      await addMember(t.id, u.id, 'member', inv ? 'accepted an invite' : 'joined');
      await teamLog(t.id, disp(u) + ' joined the team.');
      tellTeam(t.id, disp(u) + ' joined ' + t.name + '.', false, true);
      return res.json({ msg: 'You joined ' + t.name + '!' });
    }
    if (t.join_mode === 'invite') return fail(res, 403, t.name + ' is invite only. Ask the captain for an invite.');
    const n = Number((await db.query("SELECT count(*) AS n FROM team_requests WHERE user_id = $1 AND kind = 'request'", [u.id])).rows[0].n);
    if (n >= MAX_REQUESTS) return fail(res, 429, 'You already have ' + MAX_REQUESTS + ' join requests waiting. Cancel one first.');
    const msg = clean(b.message, 150);
    if (msg && badWord(msg)) return fail(res, 400, 'Your message contains a word that is not allowed.');
    const r = await db.query("INSERT INTO team_requests (team_id, user_id, kind, by_id, message) VALUES ($1, $2, 'request', $2, $3) ON CONFLICT (team_id, user_id) DO NOTHING RETURNING id", [t.id, u.id, msg || null]);
    if (!r.rows.length) return fail(res, 400, 'You already asked to join ' + t.name + '.');
    tellTeam(t.id, disp(u) + ' asked to join ' + t.name + '. Answer it on the Teams page.', false, true);
    res.json({ msg: 'Request sent to ' + t.name + '. The captain or an officer will answer it.' });
  }));
  app.post('/api/teams/leave', auth(async (req, res) => {
    const u = req.user, m = await memberOf(u.id);
    if (!m) return fail(res, 400, 'You are not in a team.');
    const t = await getTeamAny(m.team_id);
    const r = await leaveTeam(m, 'left');
    if (r === 'left') { await teamLog(t.id, disp(u) + ' left the team.'); tellTeam(t.id, disp(u) + ' left ' + t.name + '.', true, true); }
    res.json({ msg: r === 'disbanded' ? 'You left and the team was disbanded, because you were the last player.' : 'You left ' + t.name + '.' });
  }));
  app.post('/api/teams/invite', auth(async (req, res) => {
    const u = req.user, m = await memberOf(u.id);
    if (!canManage(m)) return fail(res, 403, 'Only the captain or officers can invite players.');
    const t = await getTeam(m.team_id), p = await findPlayer((req.body || {}).user);
    if (!p) return fail(res, 404, 'Player not found.');
    if (p.id === u.id) return fail(res, 400, 'You are already in the team.');
    if (isClosed(p) || isBanned(p)) return fail(res, 400, 'That player cannot join a team.');
    if (await memberOf(p.id)) return fail(res, 400, disp(p) + ' is already in a team.');
    if (await memberCount(t.id) >= t.max_members) return fail(res, 400, 'Your team is full.');
    const asked = (await db.query("SELECT id FROM team_requests WHERE team_id = $1 AND user_id = $2 AND kind = 'request'", [t.id, p.id])).rows[0];
    if (asked) {
      const block = await joinBlock(p, t.id);
      if (block) return fail(res, 400, disp(p) + ': ' + block.replace(/^You/, 'They'));
      await addMember(t.id, p.id, 'member', 'request accepted by ' + disp(u));
      await teamLog(t.id, disp(p) + ' joined the team (accepted by ' + disp(u) + ').');
      tell(p.id, 'Your request to join ' + t.name + ' was accepted. Welcome!');
      return res.json({ msg: disp(p) + ' had already asked to join, so they are now in the team.' });
    }
    await db.query("INSERT INTO team_requests (team_id, user_id, kind, by_id) VALUES ($1, $2, 'invite', $3) ON CONFLICT (team_id, user_id) DO UPDATE SET kind = 'invite', by_id = $3, created_at = now()", [t.id, p.id, u.id]);
    tell(p.id, disp(u) + ' invited you to join the team ' + t.name + ' [' + t.tag + ']. Answer it on the Teams page.');
    await teamLog(t.id, disp(u) + ' invited ' + disp(p) + '.');
    res.json({ msg: 'Invite sent to ' + disp(p) + '.' });
  }));
  app.post('/api/teams/respond', auth(async (req, res) => {
    const u = req.user, b = req.body || {}, accept = !!b.accept;
    const q = (await db.query('SELECT * FROM team_requests WHERE id = $1', [num(b.id)])).rows[0];
    if (!q) return fail(res, 404, 'That invite or request has gone.');
    const t = await getTeam(q.team_id);
    if (!t) { await db.query('DELETE FROM team_requests WHERE id = $1', [q.id]); return fail(res, 404, 'That team no longer exists.'); }
    if (q.user_id === u.id) {
      if (q.kind === 'invite' && accept) {
        const block = await joinBlock(u, t.id);
        if (block) return fail(res, 400, block);
        if (t.locked_at) return fail(res, 403, t.name + ' is locked by staff at the moment.');
        if (await memberCount(t.id) >= t.max_members) return fail(res, 400, t.name + ' is full.');
        await addMember(t.id, u.id, 'member', 'accepted an invite');
        await teamLog(t.id, disp(u) + ' joined the team.');
        tellTeam(t.id, disp(u) + ' joined ' + t.name + '.', false, true);
        return res.json({ msg: 'You joined ' + t.name + '!' });
      }
      await db.query('DELETE FROM team_requests WHERE id = $1', [q.id]);
      return res.json({ msg: q.kind === 'invite' ? 'Invite declined.' : 'Request cancelled.' });
    }
    const m = await memberOf(u.id);
    if (!canManage(m) || m.team_id !== t.id) return fail(res, 403, 'Only the captain or officers can answer this.');
    if (q.kind === 'request' && accept) {
      const p = await getUser(q.user_id);
      if (!p || isClosed(p) || isBanned(p)) { await db.query('DELETE FROM team_requests WHERE id = $1', [q.id]); return fail(res, 400, 'That player cannot join.'); }
      const block = await joinBlock(p, t.id);
      if (block) { await db.query('DELETE FROM team_requests WHERE id = $1', [q.id]); return fail(res, 400, disp(p) + ': ' + block.replace(/^You/, 'They')); }
      if (t.locked_at) return fail(res, 403, 'Your team is locked by staff at the moment.');
      if (await memberCount(t.id) >= t.max_members) return fail(res, 400, 'Your team is full.');
      await addMember(t.id, p.id, 'member', 'request accepted by ' + disp(u));
      await teamLog(t.id, disp(p) + ' joined the team (accepted by ' + disp(u) + ').');
      tell(p.id, 'Your request to join ' + t.name + ' was accepted. Welcome!');
      return res.json({ msg: disp(p) + ' joined the team.' });
    }
    await db.query('DELETE FROM team_requests WHERE id = $1', [q.id]);
    if (q.kind === 'request') tell(q.user_id, 'Your request to join ' + t.name + ' was declined.', true);
    res.json({ msg: q.kind === 'request' ? 'Request declined.' : 'Invite cancelled.' });
  }));
  app.post('/api/teams/member', auth(async (req, res) => {
    const u = req.user, b = req.body || {}, act = String(b.action || ''), m = await memberOf(u.id);
    if (!canManage(m)) return fail(res, 403, 'Only the captain or officers can do that.');
    const target = (await db.query('SELECT * FROM team_members WHERE user_id = $1 AND team_id = $2', [num(b.user), m.team_id])).rows[0];
    if (!target) return fail(res, 404, 'That player is not in your team.');
    if (target.user_id === u.id) return fail(res, 400, 'You cannot do that to yourself. Use Leave team instead.');
    const t = await getTeam(m.team_id), who = await nameOf(target.user_id);
    if (act === 'kick') {
      if (RANK[target.role] >= RANK[m.role]) return fail(res, 403, 'You can only remove players below you.');
      await removeMember(t.id, target.user_id, 'removed by ' + disp(u));
      await teamLog(t.id, who + ' was removed by ' + disp(u) + '.');
      tell(target.user_id, 'You were removed from the team ' + t.name + '.', true);
      return res.json({ msg: who + ' was removed from the team.' });
    }
    if (m.role !== 'captain') return fail(res, 403, 'Only the captain can do that.');
    if (act === 'promote') {
      if (target.role !== 'member') return fail(res, 400, who + ' is already an officer.');
      await db.query("UPDATE team_members SET role = 'officer' WHERE user_id = $1", [target.user_id]);
      await teamLog(t.id, who + ' is now an officer.');
      tell(target.user_id, 'You are now an officer of ' + t.name + '.');
      return res.json({ msg: who + ' is now an officer.' });
    }
    if (act === 'demote') {
      if (target.role !== 'officer') return fail(res, 400, who + ' is not an officer.');
      await db.query("UPDATE team_members SET role = 'member' WHERE user_id = $1", [target.user_id]);
      await teamLog(t.id, who + ' is no longer an officer.');
      return res.json({ msg: who + ' is now a member.' });
    }
    if (act === 'captain') {
      await setCaptain(t.id, target.user_id);
      await teamLog(t.id, disp(u) + ' made ' + who + ' the captain.');
      tell(target.user_id, 'You are now the captain of ' + t.name + '!');
      return res.json({ msg: who + ' is now the captain. You are an officer.' });
    }
    fail(res, 400, 'Unknown action.');
  }));
  app.post('/api/teams/disband', auth(async (req, res) => {
    const u = req.user, m = await memberOf(u.id);
    if (!m || m.role !== 'captain') return fail(res, 403, 'Only the captain can disband the team.');
    const t = await getTeam(m.team_id);
    const typed = String((req.body || {}).confirm || '').trim();
    if (typed.toUpperCase() !== 'DISBAND' && (!typed || keyOf(typed) !== keyOf(t.tag))) return fail(res, 400, 'Type your team tag (' + t.tag + ') or the word DISBAND to confirm.');
    await disbandTeam(t, 'disbanded by the captain');
    await logAction('(self)', u.username, 'team disbanded', t.name + ' [' + t.tag + '] #' + t.id, u.id);
    res.json({ msg: t.name + ' was disbanded.' });
  }));

  /* ---------- Player API: challenges between teams ---------- */
  app.post('/api/teams/challenge', auth(async (req, res) => {
    const u = req.user, b = req.body || {}, m = await memberOf(u.id);
    if (!canManage(m)) return fail(res, 403, 'Only the captain or officers can send challenges.');
    const me = await getTeam(m.team_id), them = await findTeam(b.team);
    if (!them) return fail(res, 404, 'Team not found.');
    if (them.id === me.id) return fail(res, 400, 'You cannot challenge your own team.');
    if (me.locked_at || them.locked_at) return fail(res, 403, (me.locked_at ? 'Your team' : them.name) + ' is locked by staff at the moment.');
    const boards = BOARD_CHOICES.includes(Number(b.boards)) ? Number(b.boards) : 3, mode = GAME_MODES.includes(b.mode) ? b.mode : '8ball';
    if (await memberCount(me.id) < boards) return fail(res, 400, 'Your team needs at least ' + boards + ' players for a ' + boards + '-board match.');
    if (await memberCount(them.id) < boards) return fail(res, 400, them.name + ' does not have ' + boards + ' players.');
    const busyPair = await db.query(`SELECT 1 FROM team_challenges WHERE status = 'pending' AND ((from_team = $1 AND to_team = $2) OR (from_team = $2 AND to_team = $1))
      UNION ALL SELECT 1 FROM team_ties WHERE tournament_id IS NULL AND status IN ('waiting', 'lineups', 'live') AND ((team_a = $1 AND team_b = $2) OR (team_a = $2 AND team_b = $1))`, [me.id, them.id]);
    if (busyPair.rows.length) return fail(res, 400, 'There is already a challenge or match between your teams.');
    const out = Number((await db.query("SELECT count(*) AS n FROM team_challenges WHERE status = 'pending' AND from_team = $1", [me.id])).rows[0].n);
    if (out >= MAX_CHALLENGES) return fail(res, 429, 'Your team already has ' + MAX_CHALLENGES + ' challenges waiting.');
    const msg = clean(b.message, 150);
    if (msg && badWord(msg)) return fail(res, 400, 'Your message contains a word that is not allowed.');
    await db.query('INSERT INTO team_challenges (from_team, to_team, boards, mode, message, by_id) VALUES ($1, $2, $3, $4, $5, $6)', [me.id, them.id, boards, mode, msg || null, u.id]);
    tellTeam(them.id, me.name + ' [' + me.tag + '] challenged your team to a ' + boards + '-board ' + MODE_NAMES[mode] + ' match. Answer it on the Teams page.', false, true);
    await teamLog(me.id, disp(u) + ' challenged ' + them.name + ' (' + boards + ' boards, ' + MODE_NAMES[mode] + ').');
    res.json({ msg: 'Challenge sent to ' + them.name + '.' });
  }));
  app.post('/api/teams/challenge/respond', auth(async (req, res) => {
    const u = req.user, b = req.body || {}, m = await memberOf(u.id);
    const c = (await db.query("SELECT * FROM team_challenges WHERE id = $1 AND status = 'pending'", [num(b.id)])).rows[0];
    if (!c) return fail(res, 404, 'That challenge has gone.');
    if (!canManage(m) || (m.team_id !== c.from_team && m.team_id !== c.to_team)) return fail(res, 403, 'Only the captain or officers can answer challenges.');
    const [fa, tb] = await Promise.all([getTeam(c.from_team), getTeam(c.to_team)]);
    if (!fa || !tb) { await db.query("UPDATE team_challenges SET status = 'cancelled' WHERE id = $1", [c.id]); return fail(res, 400, 'One of the teams no longer exists.'); }
    if (m.team_id === c.from_team || !b.accept) {
      const st = m.team_id === c.from_team ? 'cancelled' : 'declined';
      await db.query('UPDATE team_challenges SET status = $2 WHERE id = $1', [c.id, st]);
      if (st === 'declined') tellTeam(fa.id, tb.name + ' declined your challenge.', true, true);
      return res.json({ msg: st === 'cancelled' ? 'Challenge cancelled.' : 'Challenge declined.' });
    }
    if (fa.locked_at || tb.locked_at) return fail(res, 403, 'One of the teams is locked by staff.');
    if (await memberCount(fa.id) < c.boards || await memberCount(tb.id) < c.boards) return fail(res, 400, 'One of the teams no longer has enough players.');
    const up = await db.query("UPDATE team_challenges SET status = 'accepted' WHERE id = $1 AND status = 'pending' RETURNING id", [c.id]);
    if (!up.rows.length) return fail(res, 400, 'That challenge has already been answered.');
    const x = (await db.query("INSERT INTO team_ties (team_a, team_b, boards, mode, ranked, status, ready_at) VALUES ($1, $2, $3, $4, true, 'waiting', now()) RETURNING *",
      [fa.id, tb.id, c.boards, c.mode])).rows[0];
    await db.query('UPDATE team_challenges SET tie_id = $2 WHERE id = $1', [c.id, x.id]);
    await teamLog(fa.id, tb.name + ' accepted the challenge.');
    await teamLog(tb.id, disp(u) + ' accepted the challenge from ' + fa.name + '.');
    await openTie(x);
    res.json({ msg: 'Challenge accepted! Set your line-up on the match page.', tieId: x.id });
  }));

  /* ---------- Player API: tournaments and matches ---------- */
  app.get('/api/tournaments', wrap(async (req, res) => {
    const r = await db.query(`SELECT tr.*, w.name AS w_name, w.tag AS w_tag, (SELECT count(*) FROM tournament_teams tt WHERE tt.tournament_id = tr.id) AS n
      FROM tournaments tr LEFT JOIN teams w ON w.id = tr.winner_team WHERE tr.status <> 'cancelled' OR tr.finished_at > now() - interval '7 days'
      ORDER BY CASE tr.status WHEN 'running' THEN 0 WHEN 'signup' THEN 1 WHEN 'finished' THEN 2 ELSE 3 END, tr.id DESC LIMIT 60`);
    res.json({ tournaments: r.rows.map(tourOut) });
  }));
  app.get('/api/tournaments/:id', wrap(async (req, res) => {
    const out = await tourFull(num(req.params.id));
    if (!out) return fail(res, 404, 'Tournament not found.');
    out.teams.forEach((t) => { t.rosterSize = t.roster.length; delete t.roster; });
    res.json(out);
  }));
  app.post('/api/tournaments/enter', auth(async (req, res) => {
    const u = req.user, m = await memberOf(u.id);
    if (!canManage(m)) return fail(res, 403, 'Only the captain or officers can enter tournaments.');
    const tr = (await db.query('SELECT * FROM tournaments WHERE id = $1', [num((req.body || {}).id)])).rows[0];
    if (!tr) return fail(res, 404, 'Tournament not found.');
    if (tr.status !== 'signup' || (tr.signup_ends && new Date(tr.signup_ends) <= new Date())) return fail(res, 400, 'Sign-ups for this tournament are closed.');
    const t = await getTeam(m.team_id);
    if (t.locked_at) return fail(res, 403, 'Your team is locked by staff at the moment.');
    if (await memberCount(t.id) < tr.boards) return fail(res, 400, 'Your team needs at least ' + tr.boards + ' players for this tournament.');
    const n = Number((await db.query('SELECT count(*) AS n FROM tournament_teams WHERE tournament_id = $1', [tr.id])).rows[0].n);
    if (n >= tr.max_teams) return fail(res, 400, 'This tournament is full.');
    const r = await db.query('INSERT INTO tournament_teams (tournament_id, team_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING team_id', [tr.id, t.id]);
    if (!r.rows.length) return fail(res, 400, 'Your team is already entered.');
    await teamLog(t.id, disp(u) + ' entered the team into ' + tr.name + '.');
    tellTeam(t.id, t.name + ' is entered into ' + tr.name + '!');
    res.json({ msg: t.name + ' is entered into ' + tr.name + '. Good luck!' });
  }));
  app.post('/api/tournaments/withdraw', auth(async (req, res) => {
    const u = req.user, m = await memberOf(u.id);
    if (!canManage(m)) return fail(res, 403, 'Only the captain or officers can do that.');
    const tr = (await db.query('SELECT * FROM tournaments WHERE id = $1', [num((req.body || {}).id)])).rows[0];
    if (!tr) return fail(res, 404, 'Tournament not found.');
    if (tr.status !== 'signup') return fail(res, 400, 'The tournament has started. Ask staff if your team cannot continue.');
    const r = await db.query('DELETE FROM tournament_teams WHERE tournament_id = $1 AND team_id = $2 RETURNING team_id', [tr.id, m.team_id]);
    if (!r.rows.length) return fail(res, 400, 'Your team is not entered.');
    await teamLog(m.team_id, disp(u) + ' withdrew the team from ' + tr.name + '.');
    res.json({ msg: 'Your team was withdrawn from ' + tr.name + '.' });
  }));
  app.get('/api/ties/:id', wrap(async (req, res) => {
    const x = (await db.query(TIE_SQL + ' WHERE x.id = $1', [num(req.params.id)])).rows[0];
    if (!x) return fail(res, 404, 'Match not found.');
    const viewer = uidOf(req), m = viewer ? await memberOf(viewer) : null;
    const mySide = m && canManage(m) ? (m.team_id === x.team_a ? 'a' : m.team_id === x.team_b ? 'b' : '') : '';
    const bo = (await db.query('SELECT * FROM team_boards WHERE tie_id = $1 ORDER BY board', [x.id])).rows;
    const nm = await names([].concat(x.roster_a || [], x.roster_b || [], bo.map((b) => b.player_a), bo.map((b) => b.player_b)));
    const list = (ids) => (ids || []).map((id) => nm[id] || { id, name: '#' + id });
    const show = (side) => x.status !== 'lineups' || mySide === side;
    res.json({
      tie: tieOut(x), mySide, rosterA: list(x.roster_a), rosterB: list(x.roster_b),
      lineupA: show('a') ? list(x.lineup_a) : null, lineupB: show('b') ? list(x.lineup_b) : null,
      boards: bo.map((b) => ({ id: b.id, board: b.board, status: b.status, winner: b.winner_team || 0, matchId: b.match_id || 0, started: b.started_at, finished: b.finished_at,
        a: b.player_a ? (nm[b.player_a] || { id: b.player_a, name: '#' + b.player_a }) : null, b: b.player_b ? (nm[b.player_b] || { id: b.player_b, name: '#' + b.player_b }) : null }))
    });
  }));
  app.post('/api/ties/lineup', auth(async (req, res) => {
    const u = req.user, b = req.body || {}, m = await memberOf(u.id);
    const x = (await db.query('SELECT * FROM team_ties WHERE id = $1', [num(b.id)])).rows[0];
    if (!x) return fail(res, 404, 'Match not found.');
    if (!canManage(m) || (m.team_id !== x.team_a && m.team_id !== x.team_b)) return fail(res, 403, 'Only the captain or officers of these teams can set the line-up.');
    if (x.status !== 'lineups') return fail(res, 400, 'Line-ups can only be changed before the games start.');
    const side = m.team_id === x.team_a ? 'a' : 'b', roster = (side === 'a' ? x.roster_a : x.roster_b) || [];
    const list = Array.isArray(b.lineup) ? b.lineup.map(Number) : [];
    if (list.length !== x.boards || new Set(list).size !== list.length || list.some((id) => !roster.includes(id))) {
      return fail(res, 400, 'Pick ' + x.boards + ' different players from your roster, one for each board.');
    }
    await db.query(`UPDATE team_ties SET lineup_${side} = $2, ${side}_ready = $3 WHERE id = $1 AND status = 'lineups'`, [x.id, list, !!b.confirm]);
    const y = (await db.query('SELECT * FROM team_ties WHERE id = $1', [x.id])).rows[0];
    if (y && y.status === 'lineups' && y.a_ready && y.b_ready) await goLive(x.id);
    res.json({ msg: b.confirm ? 'Line-up confirmed.' + (y && y.a_ready && y.b_ready ? ' Both teams are ready: the boards have started!' : ' The boards start when both teams confirm, or when line-up time runs out.') : 'Line-up saved.' });
  }));

  /* ---------- Mod MCP: teams and tournaments (permission: teams) ---------- */
  app.get('/api/mcp/teams/list', mcp(async (req, res) => {
    const q = clean(req.query.q, 30).toLowerCase().replace(/^#/, ''), args = [];
    let where = req.query.all === '1' ? 'TRUE' : 't.disbanded_at IS NULL';
    if (q) { args.push('%' + like(keyOf(q)) + '%', q); where += ' AND (t.name_lower LIKE $1 OR t.tag_lower LIKE $1 OR t.id::text = $2)'; }
    const r = await db.query(`SELECT t.*, (SELECT count(*) FROM team_members m WHERE m.team_id = t.id) AS n, u.username AS cap_user, u.nickname AS cap_nick
      FROM teams t LEFT JOIN users u ON u.id = t.captain_id WHERE ${where} ORDER BY t.disbanded_at IS NOT NULL, t.rating DESC, t.id LIMIT 300`, args);
    const c = (await db.query(`SELECT (SELECT count(*) FROM teams WHERE disbanded_at IS NULL) AS teams, (SELECT count(*) FROM team_members) AS players,
      (SELECT count(*) FROM tournaments WHERE status IN ('signup', 'running')) AS tours, (SELECT count(*) FROM team_ties WHERE status IN ('lineups', 'live')) AS live,
      (SELECT count(*) FROM team_ties WHERE status = 'live' AND deadline < now()) AS overdue`)).rows[0];
    res.json({ minGames: MIN_GAMES, stats: { teams: Number(c.teams), players: Number(c.players), tournaments: Number(c.tours), liveMatches: Number(c.live), overdue: Number(c.overdue) },
      teams: r.rows.map((t) => Object.assign(teamOut(t, t.n), { captain: t.cap_nick || t.cap_user || '', disbanded: t.disbanded_at })) });
  }, 'teams'));
  app.get('/api/mcp/teams/get', mcp(async (req, res) => {
    const t = (await db.query('SELECT * FROM teams WHERE id = $1', [num(req.query.id)])).rows[0];
    if (!t) return fail(res, 404, 'Team not found.');
    const full = await teamFull(t, 0, true);
    const h = await db.query(`SELECT h.*, u.username, u.nickname FROM team_history h LEFT JOIN users u ON u.id = h.user_id WHERE h.team_id = $1 ORDER BY h.id DESC LIMIT 150`, [t.id]);
    full.team.disbanded = t.disbanded_at;
    full.history = h.rows.map((x) => ({ userId: x.user_id, name: x.nickname || x.username || '#' + x.user_id, joined: x.joined_at, joinHow: x.join_how || '', left: x.left_at, leaveHow: x.leave_how || '' }));
    res.json(full);
  }, 'teams'));
  app.post('/api/mcp/teams/action', mcp(async (req, res) => {
    const b = req.body || {}, act = String(b.action || ''), who = req.staff.username, reason = clean(b.reason, 200);
    const t = await getTeam(b.id);
    if (!t) return fail(res, 404, 'Team not found (it may already be disbanded).');
    let msg = '', detail = reason, target = null;
    switch (act) {
      case 'lock':
        await db.query('UPDATE teams SET locked_at = now(), lock_reason = $2 WHERE id = $1', [t.id, reason || null]);
        await teamLog(t.id, 'The team was locked by staff' + (reason ? ': ' + reason : '.'));
        tellTeam(t.id, 'Your team ' + t.name + ' was locked by staff' + (reason ? ': ' + reason : '.') + ' It cannot enter tournaments, send challenges or take new players.', true);
        msg = 'Team locked.'; break;
      case 'unlock':
        await db.query('UPDATE teams SET locked_at = NULL, lock_reason = NULL WHERE id = $1', [t.id]);
        await teamLog(t.id, 'The team was unlocked by staff.');
        tellTeam(t.id, 'Your team ' + t.name + ' was unlocked.');
        msg = 'Team unlocked.'; break;
      case 'rename': {
        const v = teamFields({ name: b.name || t.name, tag: b.tag || t.tag }, false, true);
        if (v.error) return fail(res, 400, v.error);
        try {
          await db.query('UPDATE teams SET name = $2, name_lower = $3, tag = $4, tag_lower = $5 WHERE id = $1', [t.id, v.name, keyOf(v.name), v.tag, keyOf(v.tag)]);
        } catch (e) { if (e.code === '23505') return fail(res, 409, 'That team name or tag is taken.'); throw e; }
        await teamLog(t.id, 'Staff renamed the team to ' + v.name + ' [' + v.tag + '].');
        detail = t.name + ' [' + t.tag + '] -> ' + v.name + ' [' + v.tag + ']' + (reason ? ' | ' + reason : '');
        msg = 'Team renamed.'; break;
      }
      case 'clear':
        await db.query('UPDATE teams SET about = NULL, notice = NULL WHERE id = $1', [t.id]);
        await teamLog(t.id, 'Staff removed the team description and news.');
        msg = 'Description and news removed.'; break;
      case 'rating': {
        const r = clampInt(b.rating, 100, 5000);
        await db.query('UPDATE teams SET rating = $2 WHERE id = $1', [t.id, r]);
        detail = t.rating + ' -> ' + r + (reason ? ' | ' + reason : '');
        msg = 'Team rating set to ' + r + '.'; break;
      }
      case 'kick': {
        const mm = (await db.query('SELECT * FROM team_members WHERE user_id = $1 AND team_id = $2', [num(b.user), t.id])).rows[0];
        if (!mm) return fail(res, 404, 'That player is not in this team.');
        const name = await nameOf(mm.user_id);
        target = mm.user_id;
        const r = await leaveTeam(mm, 'removed by staff');
        tell(mm.user_id, 'Staff removed you from the team ' + t.name + (reason ? ': ' + reason : '.'), true);
        if (r === 'left') await teamLog(t.id, name + ' was removed by staff.');
        detail = name + (reason ? ' | ' + reason : '');
        msg = r === 'disbanded' ? name + ' was the last player, so the team was disbanded.' : name + ' was removed from the team.'; break;
      }
      case 'captain': {
        const mm = (await db.query('SELECT * FROM team_members WHERE user_id = $1 AND team_id = $2', [num(b.user), t.id])).rows[0];
        if (!mm) return fail(res, 404, 'That player is not in this team.');
        await setCaptain(t.id, mm.user_id);
        const name = await nameOf(mm.user_id);
        target = mm.user_id;
        await teamLog(t.id, 'Staff made ' + name + ' the captain.');
        tell(mm.user_id, 'Staff made you the captain of ' + t.name + '.');
        detail = name + (reason ? ' | ' + reason : '');
        msg = name + ' is now the captain.'; break;
      }
      case 'disband':
        await disbandTeam(t, reason || 'by staff');
        msg = 'Team disbanded.'; break;
      default: return fail(res, 400, 'Unknown action.');
    }
    await logAction(who, t.name + ' [' + t.tag + ']', 'team ' + act, detail, target);
    res.json({ msg });
  }, 'teams'));
  app.get('/api/mcp/tourney/list', mcp(async (req, res) => {
    const r = await db.query(`SELECT tr.*, w.name AS w_name, w.tag AS w_tag, (SELECT count(*) FROM tournament_teams tt WHERE tt.tournament_id = tr.id) AS n,
      (SELECT count(*) FROM team_ties x WHERE x.tournament_id = tr.id AND x.status IN ('lineups', 'live')) AS live
      FROM tournaments tr LEFT JOIN teams w ON w.id = tr.winner_team
      ORDER BY CASE tr.status WHEN 'running' THEN 0 WHEN 'signup' THEN 1 ELSE 2 END, tr.id DESC LIMIT 200`);
    res.json({ modes: GAME_MODES, boardChoices: BOARD_CHOICES,
      tournaments: r.rows.map((t) => Object.assign(tourOut(t), { liveMatches: Number(t.live), createdBy: t.created_by || '' })) });
  }, 'teams'));
  app.get('/api/mcp/tourney/get', mcp(async (req, res) => {
    const out = await tourFull(num(req.query.id));
    if (!out) return fail(res, 404, 'Tournament not found.');
    const nm = await names([].concat(...out.teams.map((t) => t.roster)));
    out.teams.forEach((t) => { t.roster = t.roster.map((id) => nm[id] || { id, name: '#' + id }); });
    res.json(out);
  }, 'teams'));
  app.get('/api/mcp/ties/active', mcp(async (req, res) => {
    const r = await db.query(TIE_SQL + " WHERE x.status IN ('lineups', 'live') ORDER BY x.deadline NULLS LAST, x.id LIMIT 300");
    res.json({ ties: r.rows.map((x) => Object.assign(tieOut(x), { overdue: !!x.deadline && new Date(x.deadline) < new Date() })) });
  }, 'teams'));
  app.get('/api/mcp/ties/get', mcp(async (req, res) => {
    const x = (await db.query(TIE_SQL + ' WHERE x.id = $1', [num(req.query.id)])).rows[0];
    if (!x) return fail(res, 404, 'Match not found.');
    const bo = (await db.query('SELECT * FROM team_boards WHERE tie_id = $1 ORDER BY board', [x.id])).rows;
    const nm = await names([].concat(x.roster_a || [], x.roster_b || [], bo.map((b) => b.player_a), bo.map((b) => b.player_b)));
    const list = (ids) => (ids || []).map((id) => nm[id] || { id, name: '#' + id });
    res.json({ tie: tieOut(x), rosterA: list(x.roster_a), rosterB: list(x.roster_b), lineupA: list(x.lineup_a), lineupB: list(x.lineup_b),
      boards: bo.map((b) => ({ id: b.id, board: b.board, status: b.status, winner: b.winner_team || 0, matchId: b.match_id || 0,
        a: b.player_a ? nm[b.player_a] || { id: b.player_a, name: '#' + b.player_a } : null, b: b.player_b ? nm[b.player_b] || { id: b.player_b, name: '#' + b.player_b } : null })) });
  }, 'teams'));
  app.post('/api/mcp/tourney/save', mcp(async (req, res) => {
    const b = req.body || {}, id = num(b.id), who = req.staff.username;
    const name = clean(b.name, 60);
    if (name.length < 3) return fail(res, 400, 'Give the tournament a name (3 to 60 characters).');
    const format = b.format === 'league' ? 'league' : 'knockout', mode = GAME_MODES.includes(b.mode) ? b.mode : '8ball';
    const boards = BOARD_CHOICES.includes(Number(b.boards)) ? Number(b.boards) : 3;
    const maxTeams = clampInt(b.maxTeams, 2, format === 'league' ? 16 : 64), roundHours = clampInt(b.roundHours || 48, 6, 336);
    const ends = new Date(String(b.signupEnds || ''));
    if (isNaN(ends.getTime())) return fail(res, 400, 'Pick when sign-ups close.');
    if (ends.getTime() > Date.now() + 90 * 86400000) return fail(res, 400, 'Sign-ups must close within 90 days.');
    if (!id && ends.getTime() < Date.now()) return fail(res, 400, 'Sign-ups must close in the future.');
    const about = clean(b.about, 500), prize = clean(b.prize, 100), auto = b.autoStart !== false;
    if (id) {
      const tr = (await db.query('SELECT * FROM tournaments WHERE id = $1', [id])).rows[0];
      if (!tr) return fail(res, 404, 'Tournament not found.');
      if (tr.status !== 'signup') return fail(res, 400, 'Only tournaments that have not started can be edited.');
      const n = Number((await db.query('SELECT count(*) AS n FROM tournament_teams WHERE tournament_id = $1', [id])).rows[0].n);
      if (maxTeams < n) return fail(res, 400, n + ' teams have already entered. Remove some first, or allow more teams.');
      await db.query(`UPDATE tournaments SET name = $2, about = $3, prize = $4, format = $5, mode = $6, boards = $7, max_teams = $8,
        signup_ends = $9, auto_start = $10, round_hours = $11 WHERE id = $1`, [id, name, about || null, prize || null, format, mode, boards, maxTeams, ends, auto, roundHours]);
      await logAction(who, null, 'tournament edited', name + ' #' + id);
      return res.json({ msg: 'Tournament saved.', id });
    }
    const r = await db.query(`INSERT INTO tournaments (name, about, prize, format, mode, boards, max_teams, signup_ends, auto_start, round_hours, created_by)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`, [name, about || null, prize || null, format, mode, boards, maxTeams, ends, auto, roundHours, who]);
    await logAction(who, null, 'tournament created', name + ' #' + r.rows[0].id + ' | ' + format + ', ' + MODE_NAMES[mode] + ', ' + boards + ' boards, up to ' + maxTeams + ' teams');
    if (b.announce) { try { C.announce('Tournaments', 0, 'admin', 'New team tournament: ' + name + '! Captains can enter their team on the Teams page.'); } catch (e) { /* ignore */ } }
    res.json({ msg: 'Tournament created. Teams can enter it now.', id: r.rows[0].id });
  }, 'teams'));
  app.post('/api/mcp/tourney/action', mcp(async (req, res) => {
    const b = req.body || {}, act = String(b.action || ''), who = req.staff.username, reason = clean(b.reason, 200);
    const tr = (await db.query('SELECT * FROM tournaments WHERE id = $1', [num(b.id)])).rows[0];
    if (!tr) return fail(res, 404, 'Tournament not found.');
    if (act === 'start') {
      if (tr.status !== 'signup') return fail(res, 400, 'This tournament has already started or ended.');
      const err = await startTournament(tr, who);
      if (err) return fail(res, 400, err);
      return res.json({ msg: tr.name + ' has started.' });
    }
    if (act === 'cancel') {
      if (!(await cancelTournament(tr, who, reason))) return fail(res, 400, 'This tournament has already ended.');
      return res.json({ msg: 'Tournament cancelled.' });
    }
    if (act === 'addteam' || act === 'removeteam') {
      const t = await findTeam(b.team);
      if (!t) return fail(res, 404, 'Team not found.');
      if (act === 'addteam') {
        if (tr.status !== 'signup') return fail(res, 400, 'Teams can only be added before the tournament starts.');
        const r = await db.query('INSERT INTO tournament_teams (tournament_id, team_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING team_id', [tr.id, t.id]);
        if (!r.rows.length) return fail(res, 400, t.name + ' is already entered.');
        await teamLog(t.id, 'Staff entered the team into ' + tr.name + '.');
        tellTeam(t.id, 'Staff entered your team into ' + tr.name + '.');
        await logAction(who, t.name, 'tournament add team', tr.name);
        return res.json({ msg: t.name + ' added.' });
      }
      if (tr.status === 'signup') {
        const r = await db.query('DELETE FROM tournament_teams WHERE tournament_id = $1 AND team_id = $2 RETURNING team_id', [tr.id, t.id]);
        if (!r.rows.length) return fail(res, 400, t.name + ' is not entered.');
      } else if (tr.status === 'running') {
        const r = await db.query('UPDATE tournament_teams SET withdrawn = true WHERE tournament_id = $1 AND team_id = $2 AND NOT withdrawn RETURNING team_id', [tr.id, t.id]);
        if (!r.rows.length) return fail(res, 400, t.name + ' is not in this tournament.');
        const open = (await db.query("SELECT * FROM team_ties WHERE tournament_id = $1 AND status IN ('lineups', 'live') AND (team_a = $2 OR team_b = $2)", [tr.id, t.id])).rows;
        for (const x of open) {
          await db.query('UPDATE team_ties SET ranked = false WHERE id = $1', [x.id]);
          x.ranked = false;
          await finishTie(x, x.team_a === t.id ? x.team_b : x.team_a, t.name + ' was removed by staff (walkover).', who);
        }
      } else return fail(res, 400, 'This tournament has ended.');
      tellTeam(t.id, 'Staff removed your team from ' + tr.name + (reason ? ': ' + reason : '.'), true);
      await logAction(who, t.name, 'tournament remove team', tr.name + (reason ? ' | ' + reason : ''));
      return res.json({ msg: t.name + ' removed.' + (tr.status === 'running' ? ' Its remaining matches will be walkovers.' : '') });
    }
    if (act === 'finish') {
      if (tr.status !== 'running') return fail(res, 400, 'Only running tournaments can be finished.');
      let winner = 0;
      if (tr.format === 'league') { const st = await standings(tr.id); winner = st.length ? st[0].id : 0; }
      else {
        const t = await findTeam(b.team);
        if (!t) return fail(res, 400, 'For a knockout, pick the winning team.');
        winner = t.id;
      }
      const open = (await db.query("SELECT id FROM team_ties WHERE tournament_id = $1 AND status = 'live'", [tr.id])).rows.map((x) => x.id);
      if (open.length) {
        await db.query("UPDATE team_boards SET status = 'void', finished_at = now() WHERE status = 'live' AND tie_id = ANY($1)", [open]);
        await db.query("UPDATE team_ties SET status = 'cancelled', note = 'The tournament was finished early by staff.' WHERE id = ANY($1)", [open]);
      }
      await finishTournament(tr, winner || null);
      await logAction(who, null, 'tournament finished early', tr.name + (reason ? ' | ' + reason : ''));
      return res.json({ msg: 'Tournament finished.' });
    }
    fail(res, 400, 'Unknown action.');
  }, 'teams'));
  app.post('/api/mcp/tie/action', mcp(async (req, res) => {
    const b = req.body || {}, act = String(b.action || ''), who = req.staff.username, reason = clean(b.reason, 200);
    const x = (await db.query('SELECT * FROM team_ties WHERE id = $1', [num(b.id)])).rows[0];
    if (!x) return fail(res, 404, 'Match not found.');
    const open = ['waiting', 'lineups', 'live'].includes(x.status), label = 'match #' + x.id;
    if (!open) return fail(res, 400, 'This match has already ended.');
    if (act === 'extend') {
      const h = clampInt(b.hours, 1, 168);
      await db.query('UPDATE team_ties SET deadline = GREATEST(COALESCE(deadline, now()), now()) + make_interval(hours => $2) WHERE id = $1', [x.id, h]);
      await logAction(who, null, 'team match extended', label + ' | +' + h + ' hours' + (reason ? ' | ' + reason : ''));
      return res.json({ msg: 'Deadline extended by ' + h + ' hours.' });
    }
    if (act === 'golive') {
      if (x.status !== 'lineups') return fail(res, 400, 'The boards can only be started while line-ups are being set.');
      await goLive(x.id);
      await logAction(who, null, 'team match started', label);
      return res.json({ msg: 'Boards started.' });
    }
    if (act === 'winner') {
      const w = num(b.team);
      if (w !== x.team_a && w !== x.team_b) return fail(res, 400, 'Pick one of the two teams.');
      await finishTie(x, w, 'Decided by staff' + (reason ? ': ' + reason : '.'), who);
      await logAction(who, null, 'team match result', label + ' | winner team #' + w + (reason ? ' | ' + reason : ''));
      return res.json({ msg: 'Result saved.' });
    }
    if (act === 'board') {
      if (x.status !== 'live') return fail(res, 400, 'Boards can only be changed while the match is being played.');
      const bd = (await db.query("SELECT * FROM team_boards WHERE tie_id = $1 AND board = $2 AND status = 'live'", [x.id, clampInt(b.board, 1, 7)])).rows[0];
      if (!bd) return fail(res, 404, 'That board has already finished.');
      const w = num(b.team);
      if (w && w !== x.team_a && w !== x.team_b) return fail(res, 400, 'Pick one of the two teams, or void the board.');
      await db.query('UPDATE team_boards SET status = $2, winner_team = $3, finished_at = now() WHERE id = $1', [bd.id, w ? 'done' : 'void', w || null]);
      if (w) await db.query('UPDATE team_ties SET a_score = a_score + $2, b_score = b_score + $3 WHERE id = $1', [x.id, w === x.team_a ? 1 : 0, w === x.team_b ? 1 : 0]);
      await logAction(who, null, 'team board result', label + ' | board ' + bd.board + ' | ' + (w ? 'won by team #' + w : 'void') + (reason ? ' | ' + reason : ''));
      await maybeFinish(x.id, false);
      return res.json({ msg: 'Board ' + bd.board + (w ? ' result saved.' : ' voided.') });
    }
    if (act === 'cancel') {
      if (x.tournament_id) return fail(res, 400, 'Tournament matches cannot be cancelled. Set a winner instead.');
      await db.query("UPDATE team_boards SET status = 'void', finished_at = now() WHERE tie_id = $1 AND status = 'live'", [x.id]);
      await db.query("UPDATE team_ties SET status = 'cancelled', note = $2, finished_at = now() WHERE id = $1", [x.id, 'Cancelled by staff' + (reason ? ': ' + reason : '.')]);
      [x.team_a, x.team_b].forEach((id) => tellTeam(id, 'Staff cancelled your team match' + (reason ? ': ' + reason : '.'), true));
      await logAction(who, null, 'team match cancelled', label + (reason ? ' | ' + reason : ''));
      return res.json({ msg: 'Match cancelled.' });
    }
    fail(res, 400, 'Unknown action.');
  }, 'teams'));

  /* ---------- Teams pages (public/teams.html) ---------- */
  const PAGE = path.join(__dirname, 'public', 'teams.html');
  ['/teams', '/teams/:id', '/tournaments', '/tournaments/:id', '/match/:id'].forEach((p) => app.get(p, (req, res) => {
    if (fs.existsSync(PAGE)) return res.sendFile(PAGE);
    res.status(404).send('The teams page is not installed yet.');
  }));

  setInterval(tick, 30000);
  setTimeout(tick, 8000);
  console.log('Teams and tournaments are on (teams need ' + MIN_GAMES + ' games, staff excepted).');
}

module.exports = { setup };
