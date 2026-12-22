/* 8Ballers team tags: players can wear their team tag ([TAG]) in front of their name,
   Player Info can show which team a player is in, and the leaderboard can show every player's team.
   Goes next to server.js (same folder). mcp-extra.js loads it just BEFORE teams.js.
   It must load before teams.js, otherwise /api/teams/tags and /api/teams/map would be read as team numbers.
   The tag only shows while the player is still in the same team. Leaving or disbanding hides it.
   If this file has a problem, the game and teams keep working. Only team tags are off. */
'use strict';
const jwt = require('jsonwebtoken');

const CACHE_MS = 15000; // the lists are rebuilt at most every 15 seconds

async function setup(C) {
  const { app, db, wrap, getUser, isBanned, isClosed } = C;
  const SECRET = process.env.JWT_SECRET || '';

  await db.query(`CREATE TABLE IF NOT EXISTS team_tag_wear (user_id INTEGER PRIMARY KEY, team_id INTEGER NOT NULL,
    wear BOOLEAN NOT NULL DEFAULT false, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);

  function uidOf(req) {
    try {
      return jwt.verify(String(req.headers.authorization || '').replace(/^Bearer /, ''), SECRET).uid;
    } catch (e) { return null; }
  }
  const num = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2147483647 ? n : 0; };

  // The team a player is in right now (null if none)
  async function teamOf(uid) {
    const r = await db.query(`SELECT t.id, t.name, t.tag, t.color, t.emblem, m.role FROM team_members m
      JOIN teams t ON t.id = m.team_id WHERE m.user_id = $1 AND t.disbanded_at IS NULL`, [uid]);
    return r.rows[0] || null;
  }
  // Is the player wearing the tag of this team?
  async function wearing(uid, teamId) {
    const r = await db.query('SELECT wear FROM team_tag_wear WHERE user_id = $1 AND team_id = $2', [uid, teamId]);
    return !!(r.rows[0] && r.rows[0].wear);
  }

  // Everyone wearing a tag: { player number: { tag } }
  let cache = null, cacheAt = 0;
  async function allTags() {
    if (cache && Date.now() - cacheAt < CACHE_MS) return cache;
    const r = await db.query(`SELECT w.user_id, t.tag FROM team_tag_wear w
      JOIN team_members m ON m.user_id = w.user_id AND m.team_id = w.team_id
      JOIN teams t ON t.id = m.team_id
      JOIN users u ON u.id = w.user_id
      WHERE w.wear AND t.disbanded_at IS NULL AND u.closed_at IS NULL`);
    const o = {};
    r.rows.forEach((x) => { o[x.user_id] = { tag: x.tag }; });
    cache = o; cacheAt = Date.now();
    return o;
  }

  // Every player's team, worn tag or not: { player number: { id, name, tag } } (for the leaderboard)
  let mapCache = null, mapAt = 0;
  async function allTeams() {
    if (mapCache && Date.now() - mapAt < CACHE_MS) return mapCache;
    const r = await db.query(`SELECT m.user_id, t.id, t.name, t.tag FROM team_members m
      JOIN teams t ON t.id = m.team_id
      JOIN users u ON u.id = m.user_id
      WHERE t.disbanded_at IS NULL AND u.closed_at IS NULL`);
    const o = {};
    r.rows.forEach((x) => { o[x.user_id] = { id: x.id, name: x.name, tag: x.tag }; });
    mapCache = o; mapAt = Date.now();
    return o;
  }

  // The game asks for this list to put [TAG] in front of names
  app.get('/api/teams/tags', wrap(async (req, res) => {
    res.json({ tags: await allTags() });
  }));

  // The leaderboard asks for this list to show each player's team
  app.get('/api/teams/map', wrap(async (req, res) => {
    res.json({ teams: await allTeams() });
  }));

  // Player Info: which team a player is in
  app.get('/api/teams/of/:id', wrap(async (req, res) => {
    const id = num(req.params.id);
    const u = id ? await getUser(id) : null;
    if (!u || isClosed(u)) return res.status(404).json({ error: 'Player not found.' });
    const t = await teamOf(id);
    res.json({
      team: t ? { id: t.id, name: t.name, tag: t.tag, color: t.color, emblem: t.emblem } : null,
      role: t ? t.role : '',
      wearing: t ? await wearing(id, t.id) : false
    });
  }));

  // The "Wear team tag" switch in Options > My Profile
  app.post('/api/teams/wear', wrap(async (req, res) => {
    const uid = uidOf(req), u = uid ? await getUser(uid) : null;
    if (!u || isBanned(u) || isClosed(u)) return res.status(401).json({ error: 'Please log in to the game first.' });
    const t = await teamOf(u.id);
    if (!t) return res.status(400).json({ error: 'You are not in a team. Join one on the Teams page first.' });
    const on = !!(req.body && req.body.on);
    await db.query(`INSERT INTO team_tag_wear (user_id, team_id, wear, updated_at) VALUES ($1, $2, $3, now())
      ON CONFLICT (user_id) DO UPDATE SET team_id = EXCLUDED.team_id, wear = EXCLUDED.wear, updated_at = now()`,
      [u.id, t.id, on]);
    cache = null;
    res.json({ msg: on ? 'You are now wearing [' + t.tag + '].' : 'Your team tag is off.', wearTag: on, tag: t.tag });
  }));

  // Adds "wearTag" to the answer of /api/teams/me (that answer comes from teams.js)
  app.get('/api/teams/me', async (req, res, next) => {
    let wear = false;
    try {
      const uid = uidOf(req);
      if (uid) { const t = await teamOf(uid); if (t) wear = await wearing(uid, t.id); }
    } catch (e) { /* leave it off */ }
    const json = res.json.bind(res);
    res.json = (body) => {
      if (body && typeof body === 'object' && !Array.isArray(body) && !body.error) body.wearTag = wear;
      return json(body);
    };
    next();
  });

  console.log('Team tags are on.');
}

module.exports = { setup };
