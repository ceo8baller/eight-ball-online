/* 8Ballers forum link: one account for the game and the forum.
   Goes next to server.js (same folder). If this file has a problem, only the forum link is off.
   - The forum asks this file "who is logged in to the game?" and logs the same player in there (making the forum account the first time).
   - When a player's game role, display name, username or picture changes, the forum is told, and changes too.
     Game moderator = Super Moderator, game admin = Administrator, nothing = Registered. (The group numbers are at the top of gamelink.php.)
   Passwords and recovery emails are never sent to the forum. */
'use strict';
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { ask, EMBLEMS } = require('./forum-post.js');

const PAGE = '/forum/gamelink.php';
const KEY = process.env.MCP_SECRET || '';

async function setup(C) {
  const { app, db, getUser, isBanned, isClosed, isOwner } = C;
  if (KEY.length < 32) { console.log('The forum link is off: the forum key is not set.'); return; }
  // forum_sync: empty = nothing to tell the forum, info = name or picture changed, role = the game role changed
  const had = (await db.query("SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'forum_sync'")).rows.length;
  await db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS forum_sync TEXT');
  if (!had) await db.query("UPDATE users SET forum_sync = 'role' WHERE role IN ('mod', 'admin') AND closed_at IS NULL"); // the staff you already have
  // When the avatar pictures change (add 1 to PICS), everyone's forum picture is sent again, once
  const PICS = 3;
  const sent = await db.query("INSERT INTO site_settings (key, value) VALUES ('forumPics', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value WHERE site_settings.value <> EXCLUDED.value RETURNING key", [String(PICS)]);
  if (sent.rows.length) await db.query("UPDATE users SET forum_sync = 'info' WHERE forum_sync IS NULL AND closed_at IS NULL");

  // Only the forum on this server may ask: it knows the private key, and it does not come through the website
  const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
  const fromForum = (req, res) => {
    if (!req.headers['x-forwarded-for'] && same(req.headers['x-mcp-key'] || '', KEY)) return true;
    res.status(403).json({ error: 'Forbidden.' });
    return false;
  };
  const info = (u) => ({ id: u.id, username: u.username, nickname: u.nickname || '', avatar: Number(u.avatar) || 0, role: isOwner(u) ? 'admin' : u.role === 'admin' || u.role === 'mod' ? u.role : 'user' });

  app.post('/api/forum/who', async (req, res) => {
    if (!fromForum(req, res)) return;
    try {
      let d = null;
      try { d = jwt.verify(String((req.body || {}).token || ''), process.env.JWT_SECRET || ''); } catch (e) { d = null; }
      const u = d && d.uid ? await getUser(d.uid) : null;
      if (!u || (d.v || 0) !== (u.token_version || 0)) return res.json({ ok: 0, error: 'Not logged in to the game.' });
      if (isClosed(u) || isBanned(u)) return res.json({ ok: 0, error: 'This game account cannot be used at the moment.' });
      res.json({ ok: 1, player: info(u) });
    } catch (e) { console.error('Forum link: ' + e.message); res.status(500).json({ ok: 0, error: 'Server error.' }); }
  });
  app.post('/api/forum/picture', (req, res) => {
    if (!fromForum(req, res)) return;
    const p = EMBLEMS[Number((req.body || {}).n)];
    if (!p) return res.status(404).end();
    res.type('image/webp').send(Buffer.from(p, 'base64'));
  });

  const tell = async (u) => {
    const j = await ask({ do: 'sync', role: u.forum_sync === 'role' ? 1 : 0, player: info(u) }, PAGE, 'gamelink.');
    await db.query('UPDATE users SET forum_sync = NULL WHERE id = $1 AND forum_sync = $2', [u.id, u.forum_sync]);
    return j;
  };
  let busy = false, told = '';
  async function run() {
    if (busy) return;
    busy = true;
    try {
      for (;;) { // until everybody is done, also those who change something in the meantime
        const r = await db.query('SELECT * FROM users WHERE forum_sync IS NOT NULL ORDER BY id LIMIT 50');
        if (!r.rows.length) break;
        for (const u of r.rows) await tell(u);
      }
      told = '';
    } catch (e) {
      if (told !== e.message) console.error('Forum link: could not tell the forum yet, will keep trying: ' + e.message);
      told = e.message;
    } finally { busy = false; }
  }
  // Called when a name or picture changes
  C.forumChanged = (id) => {
    db.query("UPDATE users SET forum_sync = 'info' WHERE id = $1 AND forum_sync IS NULL", [id]).then(() => setTimeout(run, 300)).catch((e) => console.error('Forum link: ' + e.message));
  };
  // Called when staff change a game role. Returns a line for the staff member who did it.
  C.forumRole = async (id) => {
    try {
      await db.query("UPDATE users SET forum_sync = 'role' WHERE id = $1", [id]);
      const u = await getUser(id);
      const j = await Promise.race([tell(u), new Promise((ok, no) => setTimeout(() => no(new Error('slow')), 8000))]);
      return j.note ? ' Forum: ' + j.note : '';
    } catch (e) {
      console.error('Forum link: role of player #' + id + ' not sent yet, will keep trying: ' + e.message);
      return ' The forum is not answering, so their forum group will change in a few minutes.';
    }
  };
  setInterval(run, 180000).unref();
  setTimeout(() => {
    ask({ do: 'check' }, PAGE, 'gamelink.').then((j) => console.log('Forum link is on: ' + j.linked + ' players linked. Game moderator = ' + j.mod + ', game admin = ' + j.admin + '.'),
      (e) => console.error('Forum link is not working yet: ' + e.message + '.')).then(run);
  }, 7000).unref();
}
module.exports = { setup };
