/* 8Ballers Mod MCP extras: anti-cheat, scheduled announcements, the staff list, and it loads team tags (team-tags.js),
   teams and tournaments (teams.js) and team-hosted tournaments (team-cups.js).
   Goes next to server.js (same folder). server.js loads it when the game starts.
   Each page checks its own MCP permission (set per moderator on the Staff page). Forum admins can use everything.
   If this file has a problem, the game keeps running and only these MCP pages are off. */
'use strict';

const REPEATS = [0, 30, 60, 180, 360, 720, 1440, 10080]; // minutes (0 = send once)
const MAX_SCHEDULED = 50;
const LATE_MINUTES = 60; // a one-off announcement more than 60 minutes late (server was off) is skipped

async function setup(C) {
  const { app, db, mcp, announce, logAction, isOwner, userSock } = C;

  await db.query(`CREATE TABLE IF NOT EXISTS mcp_schedule (id SERIAL PRIMARY KEY, text TEXT NOT NULL, next_at TIMESTAMPTZ NOT NULL,
    repeat_min INTEGER NOT NULL DEFAULT 0, sender TEXT, created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query('CREATE INDEX IF NOT EXISTS mcp_schedule_next ON mcp_schedule (next_at)');

  /* ---------- Anti-cheat (permission: anticheat) ---------- */
  app.get('/api/mcp/suspicious', mcp(async (req, res) => {
    const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
    const [pairs, risers] = await Promise.all([
      db.query(`WITH p AS (
          SELECT LEAST(winner_id, loser_id) AS a, GREATEST(winner_id, loser_id) AS b, count(*) AS games,
            count(*) FILTER (WHERE winner_id < loser_id) AS a_wins, max(created_at) AS last
          FROM matches WHERE created_at > now() - make_interval(days => $1) AND winner_id <> loser_id
          GROUP BY 1, 2 HAVING count(*) >= 3)
        SELECT p.*, ua.username AS a_user, ua.nickname AS a_nick, ub.username AS b_user, ub.nickname AS b_nick
        FROM p LEFT JOIN users ua ON ua.id = p.a LEFT JOIN users ub ON ub.id = p.b
        ORDER BY GREATEST(p.a_wins, p.games - p.a_wins)::float / p.games DESC, p.games DESC LIMIT 50`, [days]),
      db.query(`SELECT id, username, nickname, avatar, wins, losses, rating, created_at FROM users
        WHERE created_at > now() - make_interval(days => $1) AND closed_at IS NULL
          AND wins + losses >= 5 AND wins * 100 >= 70 * (wins + losses)
        ORDER BY wins::float / (wins + losses) DESC, wins DESC LIMIT 50`, [days])
    ]);
    res.json({ days,
      pairs: pairs.rows.map((x) => {
        const g = Number(x.games), aw = Number(x.a_wins);
        return { aId: x.a, a: x.a_nick || x.a_user || '#' + x.a, bId: x.b, b: x.b_nick || x.b_user || '#' + x.b,
          games: g, aWins: aw, bWins: g - aw, last: x.last };
      }),
      risers: risers.rows.map((u) => {
        const g = u.wins + u.losses;
        return { id: u.id, username: u.username, nickname: u.nickname || '', avatar: u.avatar, games: g,
          winRate: g ? Math.round(u.wins * 1000 / g) / 10 : 0, rating: u.rating, created: u.created_at };
      }) });
  }, 'anticheat'));

  /* ---------- Staff list: game moderators and admins (permission: staff) ---------- */
  app.get('/api/mcp/staff', mcp(async (req, res) => {
    const r = await db.query(`SELECT u.*, (SELECT count(*) FROM mod_log m WHERE m.created_at > now() - interval '30 days'
        AND (lower(m.staff) = u.username_lower OR lower(m.staff) = u.username_lower || ' (forum)')) AS n30
      FROM users u WHERE u.role IN ('mod', 'admin')
      ORDER BY CASE u.role WHEN 'admin' THEN 0 ELSE 1 END, u.username_lower`);
    res.json({ rows: r.rows.map((u) => ({ id: u.id, username: u.username, nickname: u.nickname || '', avatar: u.avatar, role: u.role,
      protected: isOwner(u), closed: !!u.closed_at, online: userSock.has(u.id), lastSeen: u.last_seen, actions30: Number(u.n30) })) });
  }, 'staff'));

  /* ---------- Scheduled announcements (permission: announce) ---------- */
  app.get('/api/mcp/schedule', mcp(async (req, res) => {
    const r = await db.query('SELECT * FROM mcp_schedule ORDER BY next_at, id');
    res.json({ rows: r.rows.map((x) => ({ id: x.id, text: x.text, nextAt: x.next_at, repeat: x.repeat_min, by: x.sender || x.created_by || '' })) });
  }, 'announce'));
  app.post('/api/mcp/schedule/add', mcp(async (req, res) => {
    const b = req.body || {};
    const text = String(b.text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!text) return res.status(400).json({ error: 'Type the announcement first.' });
    const at = new Date(String(b.at || ''));
    if (isNaN(at.getTime())) return res.status(400).json({ error: 'Pick a date and time.' });
    const now = Date.now();
    if (at.getTime() < now - 120000) return res.status(400).json({ error: 'That time has already passed.' });
    if (at.getTime() > now + 366 * 86400000) return res.status(400).json({ error: 'Pick a time within the next year.' });
    const rep = Number(b.repeat);
    if (!REPEATS.includes(rep)) return res.status(400).json({ error: 'Pick how often to send it.' });
    const n = Number((await db.query('SELECT count(*) AS n FROM mcp_schedule')).rows[0].n);
    if (n >= MAX_SCHEDULED) return res.status(400).json({ error: 'There are already ' + MAX_SCHEDULED + ' scheduled announcements. Delete some first.' });
    const when = new Date(Math.max(at.getTime(), now));
    await db.query('INSERT INTO mcp_schedule (text, next_at, repeat_min, sender, created_by) VALUES ($1, $2, $3, $4, $5)',
      [text, when, rep, req.staff.display, req.staff.username]);
    await logAction(req.staff.username, null, 'schedule announce',
      when.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' + (rep ? ' | every ' + rep + ' min' : ' | once') + ' | ' + text);
    res.json({ msg: 'Announcement scheduled.' });
  }, 'announce'));
  app.post('/api/mcp/schedule/remove', mcp(async (req, res) => {
    const id = Number(req.body && req.body.id);
    const r = await db.query('DELETE FROM mcp_schedule WHERE id = $1 RETURNING *', [Number.isInteger(id) ? id : 0]);
    if (!r.rows.length) return res.status(404).json({ error: 'That announcement was already deleted.' });
    await logAction(req.staff.username, null, 'unschedule announce', r.rows[0].text);
    res.json({ msg: 'Scheduled announcement deleted.' });
  }, 'announce'));

  // Every 30 seconds: send any announcements that are due
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const due = await db.query('SELECT * FROM mcp_schedule WHERE next_at <= now() ORDER BY next_at LIMIT 20');
      for (const x of due.rows) {
        const late = Date.now() - new Date(x.next_at).getTime();
        if (!x.repeat_min) {
          await db.query('DELETE FROM mcp_schedule WHERE id = $1', [x.id]);
          if (late > LATE_MINUTES * 60000) { console.log('Skipped a scheduled announcement that was ' + Math.round(late / 60000) + ' minutes late.'); continue; }
        } else {
          const step = x.repeat_min * 60000;
          const next = new Date(new Date(x.next_at).getTime() + (Math.floor(late / step) + 1) * step);
          await db.query('UPDATE mcp_schedule SET next_at = $2 WHERE id = $1', [x.id, next]);
        }
        if (userSock.size) announce(x.sender || 'Staff', 0, 'admin', x.text);
      }
    } catch (e) { console.error('Scheduled announcements failed:', e.message); }
    busy = false;
  }
  setInterval(tick, 30000);
  setTimeout(tick, 5000);

  // Loads one extra file from the same folder. If it is missing or has a problem, everything else keeps working.
  async function loadExtra(file, offMsg) {
    let mod = null;
    try { mod = require('./' + file); } catch (e) {
      if (e.code === 'MODULE_NOT_FOUND' && e.message.indexOf(file) >= 0) console.log(file + ' not found: ' + offMsg);
      else console.error(file + ' could not be loaded:', e.message);
      return false;
    }
    if (!mod || typeof mod.setup !== 'function') { console.error(file + ' has no setup function: ' + offMsg); return false; }
    try { await mod.setup(C); return true; } catch (e) { console.error(file + ' setup failed:', e.message); return false; }
  }

  /* ---------- Team tags (team-tags.js) ---------- */
  // This must load BEFORE teams.js, so /api/teams/tags is not read as a team number.
  await loadExtra('team-tags.js', 'team tags are off.');

  /* ---------- Teams and tournaments (teams.js) ---------- */
  const teamsOn = await loadExtra('teams.js', 'teams and tournaments are off.');

  /* ---------- Team-hosted tournaments (team-cups.js) ---------- */
  // This must load AFTER teams.js, because it adds to the tournaments table that teams.js creates.
  if (teamsOn) await loadExtra('team-cups.js', 'team-hosted tournaments are off.');
  else console.log('Team-hosted tournaments are off because teams.js did not load.');
}

module.exports = { setup };
