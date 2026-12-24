/* 8Ballers team cups: captains and officers can host their own team tournaments.
   Goes next to server.js (same folder). mcp-extra.js loads it AFTER teams.js.
   Hosted tournaments are saved in the normal tournaments table, so teams.js runs them exactly like
   official ones (draw, line-ups, boards, results, deadlines). This file only adds the hosting part:
   - captains and officers create, start early, remove teams and cancel (before the start)
   - winners of hosted tournaments do NOT get a title, and there are no site-wide announcements for them
   Staff can still manage every tournament in the Mod MCP.
   If this file has a problem, the game and teams keep working. Only hosting is off. */
'use strict';
const jwt = require('jsonwebtoken');

// ---------- Settings you can change ----------
const MODES = ['8ball', '9ball', 'straight', 'snooker'];
const MODE_NAMES = { '8ball': '8-Ball', '9ball': '9-Ball', straight: 'Straight Pool', snooker: 'Snooker' };
const BOARD_CHOICES = [1, 3, 5, 7];
const MIN_TEAMS = 2, MAX_TEAMS = 16;
const SIGNUP_HOURS_MIN = 1, SIGNUP_HOURS_MAX = 168, SIGNUP_DEFAULT = 24;   // how long sign-ups stay open
const ROUND_HOURS_MIN = 6, ROUND_HOURS_MAX = 168, ROUND_DEFAULT = 48;      // time to play each round
const NAME_MIN = 3, NAME_MAX = 40;
const COOLDOWN_HOURS = 12;   // a team waits this long after hosting before it can host another (staff do not)

async function setup(C) {
  const { app, db, wrap, getUser, isBanned, isClosed, isOwner, disp, userSock, send, logAction, POWER } = C;
  const SECRET = process.env.JWT_SECRET || '';

  /* ---------- Database: three extra columns on the tournaments table (from teams.js) ---------- */
  await db.query('ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS host_team INTEGER');
  await db.query('ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS host_by INTEGER');
  await db.query('ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS title_fixed BOOLEAN NOT NULL DEFAULT false');
  await db.query('CREATE INDEX IF NOT EXISTS tournaments_host ON tournaments (host_team)');

  /* ---------- Helpers ---------- */
  const fail = (res, code, error) => res.status(code).json({ error });
  const num = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2147483647 ? n : 0; };
  const between = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
  const isStaff = (u) => !!u && (!!(POWER && POWER[u.role]) || isOwner(u));
  function clean(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }
  // Uses the word filter from Mod MCP > Settings
  function badWord(s) {
    const set = C.settings || {};
    if (set.filterMode === 'off') return false;
    const t = ' ' + String(s).toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
    return (set.filterWords || []).some((w) => {
      w = String(w || '').toLowerCase();
      if (!w) return false;
      return w.endsWith('*') ? t.indexOf(' ' + w.slice(0, -1)) >= 0 : t.indexOf(' ' + w + ' ') >= 0;
    });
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
  function tell(uid, text, bad) { const s = userSock.get(Number(uid)); if (s) send(s, { type: 'notice', kind: bad ? 'foul' : 'good', text }); }
  async function tellTeam(teamId, text, bad) {
    if (!teamId) return;
    const r = await db.query('SELECT user_id FROM team_members WHERE team_id = $1', [teamId]);
    r.rows.forEach((m) => tell(m.user_id, text, bad));
  }
  async function teamLog(teamId, text) {
    if (!teamId) return;
    try { await db.query('INSERT INTO team_log (team_id, text) VALUES ($1, $2)', [teamId, String(text).slice(0, 300)]); } catch (e) { /* ignore */ }
  }
  async function memberOf(uid) {
    const r = await db.query(`SELECT m.team_id, m.role, t.name, t.tag, t.locked_at FROM team_members m JOIN teams t ON t.id = m.team_id
      WHERE m.user_id = $1 AND t.disbanded_at IS NULL`, [uid]);
    return r.rows[0] || null;
  }
  const isManager = (m) => !!m && (m.role === 'captain' || m.role === 'officer');
  async function activeHosted(teamId) {
    const r = await db.query(`SELECT tr.*, (SELECT count(*) FROM tournament_teams tt WHERE tt.tournament_id = tr.id AND NOT tt.withdrawn) AS n
      FROM tournaments tr WHERE tr.host_team = $1 AND tr.status IN ('signup', 'running') ORDER BY tr.id DESC LIMIT 1`, [teamId]);
    return r.rows[0] || null;
  }
  function cupOut(t) {
    return { id: t.id, name: t.name, status: t.status, format: t.format, mode: t.mode, boards: t.boards, maxTeams: t.max_teams,
      signupEnds: t.signup_ends, roundHours: t.round_hours, teams: Number(t.n || 0), created: t.created_at };
  }

  /* ---------- No titles and no site-wide announcements for hosted tournaments ---------- */
  // Names of hosted tournaments, so their announcements from teams.js can be skipped
  let HOSTED = new Set();
  async function loadHosted() {
    const r = await db.query("SELECT name FROM tournaments WHERE host_team IS NOT NULL AND created_at > now() - interval '120 days'");
    HOSTED = new Set(r.rows.map((x) => x.name));
  }
  function hostedAnnouncement(text) {
    text = String(text || '');
    for (const n of HOSTED) {
      if (text.indexOf(' won the tournament ' + n + '!') >= 0 || text.indexOf(n + ' has started with ') === 0) return true;
    }
    return false;
  }
  const origAnnounce = C.announce;
  if (typeof origAnnounce === 'function') {
    const wrapped = function (from) {
      try { if (from === 'Tournaments' && hostedAnnouncement(arguments[3])) return; } catch (e) { /* send it anyway */ }
      return origAnnounce.apply(this, arguments);
    };
    try { C.announce = wrapped; } catch (e) { /* read-only */ }
    if (C.announce !== wrapped) console.log('team-cups.js: could not stop hosted tournament announcements (they will still be sent).');
  }
  // teams.js gives the winners a title. For hosted tournaments this puts the count back to official titles only.
  async function fixTitles() {
    const r = await db.query(`UPDATE tournaments SET title_fixed = true WHERE host_team IS NOT NULL AND status = 'finished' AND NOT title_fixed
      AND finished_at < now() - interval '2 minutes' RETURNING winner_team`);
    for (const x of r.rows) {
      if (!x.winner_team) continue;
      await db.query(`UPDATE teams t SET titles = (SELECT count(*) FROM tournaments z WHERE z.winner_team = t.id AND z.status = 'finished'
        AND z.host_team IS NULL) WHERE t.id = $1`, [x.winner_team]);
    }
  }

  /* ---------- Which team hosts each tournament (the Teams page shows "Hosted by ...") ---------- */
  app.get('/api/cups/hosts', wrap(async (req, res) => {
    const r = await db.query(`SELECT tr.id, tm.id AS tid, tm.name, tm.tag FROM tournaments tr JOIN teams tm ON tm.id = tr.host_team
      WHERE tr.host_team IS NOT NULL ORDER BY tr.id DESC LIMIT 300`);
    const hosts = {};
    r.rows.forEach((x) => { hosts[x.id] = { id: x.tid, name: x.name, tag: x.tag }; });
    res.json({ hosts });
  }));

  /* ---------- Can I host? (and the tournament my team is hosting now) ---------- */
  app.get('/api/cups/me', auth(async (req, res) => {
    const u = req.user, staff = isStaff(u), m = await memberOf(u.id);
    const limits = { modes: MODES.map((k) => ({ id: k, name: MODE_NAMES[k] })), boards: BOARD_CHOICES, minTeams: MIN_TEAMS, maxTeams: MAX_TEAMS,
      signupHours: [SIGNUP_HOURS_MIN, SIGNUP_HOURS_MAX, SIGNUP_DEFAULT], roundHours: [ROUND_HOURS_MIN, ROUND_HOURS_MAX, ROUND_DEFAULT],
      nameMax: NAME_MAX, aboutMax: 300, prizeMax: 60 };
    let why = '', active = null;
    if (!m) why = 'You need to be in a team to host a tournament.';
    else if (!isManager(m)) why = 'Only your captain or an officer can host a tournament.';
    else if (m.locked_at) why = 'Your team has been locked by staff.';
    else {
      const a = await activeHosted(m.team_id);
      if (a) { active = cupOut(a); why = 'Your team is already hosting ' + a.name + '. Wait until it has finished.'; }
      else if (!staff) {
        const r = await db.query(`SELECT created_at + make_interval(hours => $2) AS next FROM tournaments WHERE host_team = $1
          AND created_at > now() - make_interval(hours => $2) ORDER BY id DESC LIMIT 1`, [m.team_id, COOLDOWN_HOURS]);
        if (r.rows[0]) why = 'Your team hosted a tournament recently. You can host another after ' + new Date(r.rows[0].next).toUTCString().slice(0, 22) + ' (UK time).';
      }
    }
    if (m && !active) { const a = await activeHosted(m.team_id); if (a) active = cupOut(a); }
    res.json({ canHost: !why, why, team: m ? { id: m.team_id, name: m.name, tag: m.tag } : null, role: m ? m.role : '',
      manager: isManager(m) || staff, active, limits });
  }));

  /* ---------- Host a tournament ---------- */
  app.post('/api/cups/create', auth(async (req, res) => {
    const u = req.user, staff = isStaff(u), b = req.body || {}, m = await memberOf(u.id);
    if (!m) return fail(res, 400, 'You need to be in a team to host a tournament.');
    if (!isManager(m)) return fail(res, 403, 'Only your captain or an officer can host a tournament.');
    if (m.locked_at) return fail(res, 403, 'Your team has been locked by staff.');
    if (await activeHosted(m.team_id)) return fail(res, 400, 'Your team is already hosting a tournament. Wait until it has finished.');
    if (!staff) {
      const r = await db.query('SELECT 1 FROM tournaments WHERE host_team = $1 AND created_at > now() - make_interval(hours => $2) LIMIT 1', [m.team_id, COOLDOWN_HOURS]);
      if (r.rows.length) return fail(res, 429, 'Your team can host one tournament every ' + COOLDOWN_HOURS + ' hours.');
    }
    const name = clean(b.name, NAME_MAX), about = clean(b.about, 300), prize = clean(b.prize, 60);
    if (name.length < NAME_MIN) return fail(res, 400, 'Give the tournament a name (' + NAME_MIN + ' to ' + NAME_MAX + ' characters).');
    if (badWord(name)) return fail(res, 400, 'That tournament name is not allowed.');
    if (!staff && /official|admin|moderator|staff|8ballers/i.test(name)) return fail(res, 400, 'That tournament name is reserved for staff.');
    if (about && badWord(about)) return fail(res, 400, 'The description contains a word that is not allowed.');
    if (prize && badWord(prize)) return fail(res, 400, 'The prize text contains a word that is not allowed.');
    const format = b.format === 'league' ? 'league' : 'knockout';
    const mode = MODES.includes(b.mode) ? b.mode : '8ball';
    const boards = BOARD_CHOICES.includes(Number(b.boards)) ? Number(b.boards) : 3;
    const maxTeams = between(b.maxTeams, MIN_TEAMS, MAX_TEAMS, 8);
    const signupHours = between(b.signupHours, SIGNUP_HOURS_MIN, SIGNUP_HOURS_MAX, SIGNUP_DEFAULT);
    const roundHours = between(b.roundHours, ROUND_HOURS_MIN, ROUND_HOURS_MAX, ROUND_DEFAULT);
    const members = Number((await db.query('SELECT count(*) AS n FROM team_members WHERE team_id = $1', [m.team_id])).rows[0].n);
    if (members < boards) return fail(res, 400, 'Your team needs at least ' + boards + ' players for ' + boards + ' boards. It has ' + members + '.');
    const clash = await db.query("SELECT 1 FROM tournaments WHERE lower(name) = lower($1) AND status IN ('signup', 'running') LIMIT 1", [name]);
    if (clash.rows.length) return fail(res, 409, 'A tournament with that name is already running. Pick another name.');
    const by = 'Team: ' + m.name + ' [' + m.tag + ']';
    const t = (await db.query(`INSERT INTO tournaments (name, about, prize, format, mode, boards, max_teams, signup_ends, auto_start, round_hours,
      status, created_by, host_team, host_by) VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(hours => $8), true, $9, 'signup', $10, $11, $12)
      RETURNING *`, [name, about || null, prize || null, format, mode, boards, maxTeams, signupHours, roundHours, by, m.team_id, u.id])).rows[0];
    await db.query('INSERT INTO tournament_teams (tournament_id, team_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [t.id, m.team_id]);
    HOSTED.add(t.name);
    await teamLog(m.team_id, disp(u) + ' started hosting the tournament ' + t.name + '.');
    try { await logAction('(self)', u.username, 'team tournament hosted', t.name + ' #' + t.id + ' | ' + by, u.id); } catch (e) { /* ignore */ }
    tellTeam(m.team_id, 'Your team is hosting ' + t.name + ' (' + MODE_NAMES[mode] + ', ' + boards + ' board' + (boards === 1 ? '' : 's') + '). Sign-ups are open for ' + signupHours + ' hours.');
    res.json({ msg: t.name + ' is open for sign-ups. Your team is already entered.', id: t.id });
  }));

  // Loads a hosted tournament the user is allowed to manage (captain or officer of the host team, or staff)
  async function hostedFor(req, res) {
    const t = (await db.query('SELECT * FROM tournaments WHERE id = $1 AND host_team IS NOT NULL', [num(req.body && req.body.id)])).rows[0];
    if (!t) { fail(res, 404, 'Tournament not found.'); return null; }
    if (!isStaff(req.user)) {
      const m = await memberOf(req.user.id);
      if (!m || m.team_id !== t.host_team || !isManager(m)) { fail(res, 403, 'Only the captain or an officer of the host team can do that.'); return null; }
    }
    return t;
  }

  /* ---------- Start now (the draw is made by teams.js within 30 seconds) ---------- */
  app.post('/api/cups/start', auth(async (req, res) => {
    const t = await hostedFor(req, res); if (!t) return;
    if (t.status !== 'signup') return fail(res, 400, 'This tournament has already started or ended.');
    const n = Number((await db.query('SELECT count(*) AS n FROM tournament_teams WHERE tournament_id = $1 AND NOT withdrawn', [t.id])).rows[0].n);
    if (n < MIN_TEAMS) return fail(res, 400, 'At least ' + MIN_TEAMS + ' teams must enter before the tournament can start.');
    await db.query("UPDATE tournaments SET signup_ends = now(), auto_start = true WHERE id = $1 AND status = 'signup'", [t.id]);
    res.json({ msg: 'Starting! The draw is made within 30 seconds. Teams without enough players are removed.' });
  }));

  /* ---------- Remove a team (before the start) ---------- */
  app.post('/api/cups/remove', auth(async (req, res) => {
    const t = await hostedFor(req, res); if (!t) return;
    if (t.status !== 'signup') return fail(res, 400, 'Teams can only be removed before the tournament starts. Ask staff for help after that.');
    const team = num(req.body && req.body.team);
    if (!team) return fail(res, 400, 'Pick a team.');
    if (team === t.host_team) return fail(res, 400, 'The host team cannot be removed. Cancel the tournament instead.');
    const r = await db.query('DELETE FROM tournament_teams WHERE tournament_id = $1 AND team_id = $2 RETURNING team_id', [t.id, team]);
    if (!r.rows.length) return fail(res, 404, 'That team is not in this tournament.');
    tellTeam(team, 'Your team was removed from ' + t.name + ' by the host team.', true);
    await teamLog(team, 'Removed from the tournament ' + t.name + ' by the host team.');
    res.json({ msg: 'Team removed.' });
  }));

  /* ---------- Cancel (before the start; after that only staff can, in the Mod MCP) ---------- */
  app.post('/api/cups/cancel', auth(async (req, res) => {
    const t = await hostedFor(req, res); if (!t) return;
    if (t.status !== 'signup') return fail(res, 400, 'This tournament has already started. Only staff can cancel it now.');
    const r = await db.query("UPDATE tournaments SET status = 'cancelled', finished_at = now() WHERE id = $1 AND status = 'signup' RETURNING id", [t.id]);
    if (!r.rows.length) return fail(res, 400, 'This tournament has already started or ended.');
    const teams = (await db.query('SELECT team_id FROM tournament_teams WHERE tournament_id = $1', [t.id])).rows;
    teams.forEach((x) => { if (x.team_id !== t.host_team) tellTeam(x.team_id, t.name + ' was cancelled by the host team.', true); });
    await teamLog(t.host_team, 'Cancelled the tournament ' + t.name + '.');
    try { await logAction('(self)', req.user.username, 'team tournament cancelled', t.name + ' #' + t.id, req.user.id); } catch (e) { /* ignore */ }
    res.json({ msg: t.name + ' was cancelled.' });
  }));

  /* ---------- Every minute: put titles right and refresh the list of hosted names ---------- */
  async function tick() {
    try { await fixTitles(); } catch (e) { console.error('Team cups: title check failed:', e.message); }
    try { await loadHosted(); } catch (e) { /* keep the old list */ }
  }
  await loadHosted();
  setInterval(tick, 60000);
  setTimeout(tick, 10000);

  console.log('Team-hosted tournaments are on (no titles or announcements for them).');
}

module.exports = { setup };
