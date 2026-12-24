/* 8Ballers forum posts: when a team is created, the forum's bot posts a topic to welcome it, with a picture card of the team.
   Goes next to teams.js (same folder). teams.js loads it when the game starts. If this file has a problem, only the forum posts are off.
   How it works: this file sends a signed message to teampost.php in the forum folder, and teampost.php makes the topic.
   If the forum is not answering, the topic is kept and tried again every few minutes. */
'use strict';
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const Rank = require('./public/rank.js');

// ---------- Settings you can change ----------
const SITE = (process.env.SITE_URL || 'https://8ballers.org').trim().replace(/\/+$/, '');
const FORUM_PAGE = '/forum/teampost.php';   // which member posts, and in which forum, is set at the top of that file
const GIVE_UP_DAYS = 7;                     // stop trying after this long
const JOIN_TEXT = { open: 'Anyone can join', request: 'Ask to join', invite: 'Invite only' };

const xml = (s) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
// Words typed by players: no forum codes, links or @mentions, and emojis are sent in a form every forum database can keep
const plain = (s) => String(s == null ? '' : s).replace(/[[\]@]/g, (c) => '&#' + c.charCodeAt(0) + ';')
  .replace(/:(?=\/\/)/g, '&#58;').replace(/www\./gi, (w) => w.slice(0, 3) + '&#46;')
  .replace(/[\u{10000}-\u{10ffff}]/gu, (c) => '&#' + c.codePointAt(0) + ';');

// The picture card. It is drawn from the team's details each time, so it stays right if the team changes its name or colour.
function card(t, by) {
  const col = /^#[0-9a-f]{6}$/i.test(t.color || '') ? t.color : '#3d5cf5', pic = EMBLEMS[Number(t.emblem)] || '';
  // Wide letters need more room, so long names in capitals get smaller writing
  const wide = [...t.name].reduce((a, c) => {
    if (/[\u{1f130}-\u{1f189}\u2460-\u24ff\u2776-\u2793\uff00-\uffef]/u.test(c) || (/\p{Extended_Pictographic}/u.test(c) && !/\d/.test(c))) return a + 1.45;
    if (/[\p{M}\p{Cf}]/u.test(c)) return a;
    const n = c.normalize('NFKC');
    return a + (/[WMwm@]/.test(n) ? 1.08 : /[ilI1.,'j ]/.test(n) ? 0.4 : /\p{Lu}/u.test(n) ? 0.84 : n.codePointAt(0) > 0x2000 ? 1 : 0.64);
  }, 0);
  const n = Math.min(50, Math.floor(500 / Math.max(1, wide))), join = JOIN_TEXT[t.join_mode] || JOIN_TEXT.request, tagW = 30 + [...t.tag].reduce((a, c) => a + (/\p{Extended_Pictographic}|[\u{1f130}-\u{1f189}\uff00-\uffef]/u.test(c) && !/\d/.test(c) ? 28 : /[\p{M}\u200d]/u.test(c) ? 0 : 20), 0);
  const when = new Date(t.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
  const ball = (x, y, r, c, num, stripe) => '<g><ellipse cx="' + x + '" cy="' + (y + r * 0.95) + '" rx="' + r * 0.95 + '" ry="' + r * 0.26 + '" fill="#000" opacity=".4"/><circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + (stripe ? '#f4f1e6' : c) + '"/>' +
    (stripe ? '<path d="M' + (x - r * 0.88) + ' ' + (y - r * 0.47) + 'A' + r + ' ' + r + ' 0 0 0 ' + (x - r * 0.88) + ' ' + (y + r * 0.47) + 'L' + (x + r * 0.88) + ' ' + (y + r * 0.47) + 'A' + r + ' ' + r + ' 0 0 0 ' + (x + r * 0.88) + ' ' + (y - r * 0.47) + 'Z" fill="' + c + '"/>' : '') +
    '<circle cx="' + x + '" cy="' + y + '" r="' + r * 0.44 + '" fill="#fff"/><text x="' + x + '" y="' + (y + r * 0.2) + '" font-family="Arial,sans-serif" font-weight="800" font-size="' + r * 0.56 + '" fill="#111" text-anchor="middle">' + num + '</text>' +
    '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="url(#sh)"/></g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="280" viewBox="0 0 800 280"><defs>' +
    '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#24349f"/><stop offset=".55" stop-color="#0d1558"/><stop offset="1" stop-color="#050a2a"/></linearGradient>' +
    '<linearGradient id="gd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe99a"/><stop offset="1" stop-color="#f0b010"/></linearGradient>' +
    '<radialGradient id="gl" cx=".14" cy=".46" r=".5"><stop offset="0" stop-color="' + col + '" stop-opacity=".75"/><stop offset="1" stop-color="' + col + '" stop-opacity="0"/></radialGradient>' +
    '<radialGradient id="sh" cx=".34" cy=".26" r=".85"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".25" stop-color="#fff" stop-opacity=".08"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>' +
    '<clipPath id="em"><rect x="48" y="58" width="148" height="148" rx="24"/></clipPath><clipPath id="all"><rect width="800" height="280" rx="20"/></clipPath></defs>' +
    '<g clip-path="url(#all)"><rect width="800" height="280" fill="url(#bg)"/><rect width="800" height="280" fill="url(#gl)"/>' +
    '<g stroke="#fff" stroke-opacity=".035" stroke-width="26"><path d="M560 300L760-20M640 300L840-20M720 300L920-20"/></g>' +
    ball(742, 52, 25, '#111318', 8) + ball(690, 38, 18, '#f0b010', 1) + ball(764, 104, 17, '#c62828', 11, true) +
    '<rect x="42" y="52" width="160" height="160" rx="29" fill="' + col + '"/><rect x="42" y="52" width="160" height="160" rx="29" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2"/>' +
    (pic ? '<image href="data:image/webp;base64,' + pic + '" x="48" y="58" width="148" height="148" clip-path="url(#em)"/>'
      : '<text x="122" y="152" font-family="Georgia,serif" font-weight="700" font-size="60" fill="#fff" text-anchor="middle">' + xml([...t.tag].slice(0, 2).join('')) + '</text>') +
    '<rect x="236" y="46" width="112" height="28" rx="14" fill="url(#gd)"/><text x="292" y="65" font-family="Segoe UI,Verdana,Arial,sans-serif" font-weight="700" font-size="14" letter-spacing="1.5" fill="#1a1000" text-anchor="middle">NEW TEAM</text>' +
    '<text x="236" y="128" font-family="Georgia,serif" font-weight="700" font-size="' + n + '" fill="url(#gd)">' + xml(t.name) + '</text>' +
    '<rect x="236" y="150" width="' + tagW + '" height="36" rx="9" fill="' + col + '" stroke="#fff" stroke-opacity=".45"/><text x="' + (236 + tagW / 2) + '" y="175" font-family="Segoe UI,Verdana,Arial,sans-serif" font-weight="700" font-size="21" letter-spacing="1" fill="#fff" stroke="#000" stroke-opacity=".35" stroke-width="3" paint-order="stroke" text-anchor="middle">' + xml(t.tag) + '</text>' +
    '<text x="' + (236 + tagW + 16) + '" y="175" font-family="Segoe UI,Verdana,Arial,sans-serif" font-size="19" fill="#dfe6ff">Created by <tspan font-weight="700" fill="#fff">' + xml(by) + '</tspan></text>' +
    '<rect y="230" width="800" height="50" fill="#000" fill-opacity=".32"/><rect y="229" width="800" height="2" fill="#f0b010"/>' +
    '<text x="48" y="261" font-family="Segoe UI,Verdana,Arial,sans-serif" font-size="16" fill="#cdd7ff">' + xml(join) + '  &#8226;  Up to ' + Number(t.max_members) + ' players  &#8226;  ' + xml(when) + '</text>' +
    '<text x="752" y="262" font-family="Georgia,serif" font-weight="700" font-size="19" fill="#ffd54a" text-anchor="end">8Ballers.org</text></g>' +
    '<rect x="1" y="1" width="798" height="278" rx="19" fill="none" stroke="#f0b010" stroke-width="2"/></svg>';
}

// Topic titles have little room, so fancy letters are written as normal ones there. The post itself shows the real name.
const title = (s) => String(s).normalize('NFKC').replace(/[\u{10000}-\u{10ffff}]/gu, (c) => Rank.foldName(c).replace(/[^\x20-\x7e]/g, '').toUpperCase()).replace(/\s+/g, ' ').trim();
function topic(t, by) {
  const page = SITE + '/teams/' + t.id, name = plain(t.name), how = { open: 'The doors are open, so anyone can join.', request: 'Want in? Open the team page and ask to join.', invite: 'This team is invite only, so ask the captain for an invite.' };
  return {
    forum: 'teams', mark: '/api/teams/' + t.id + '/card.svg', subject: 'New team: ' + (title(t.name) || 'team number ' + t.id) + (title(t.tag) ? ' (' + title(t.tag) + ')' : ''),
    message: '[align=center][url=' + page + '][img]' + SITE + '/api/teams/' + t.id + '/card.svg[/img][/url]\n\n[size=x-large][b]Please welcome ' + name + '![/b][/size]\n\n' +
      '[b]' + plain(by) + '[/b] has just created a brand new team on 8Ballers.org.\n' + (t.about ? '\n[i]' + plain(t.about) + '[/i]\n' : '') +
      '\n' + (how[t.join_mode] || how.request) + '\n\n[size=large][b][url=' + page + ']View the team[/url][/b][/size]\n\nGood luck to ' + name + ', and see you on the tables![/align]'
  };
}

// Sends one signed message to the forum. First straight to this server's own web server, then through the internet if that fails.
function ask(data, page, sign) {
  const key = process.env.MCP_SECRET || '', body = JSON.stringify(data), at = String(Math.floor(Date.now() / 1000));
  const sig = crypto.createHmac('sha256', key).update((sign || 'forumpost.') + at + '.' + body).digest('hex'), u = new URL(SITE + (page || FORUM_PAGE)), lib = u.protocol === 'http:' ? http : https;
  const go = (local) => new Promise((ok, no) => {
    const o = { method: 'POST', path: u.pathname, port: u.port || undefined, hostname: local ? '127.0.0.1' : u.hostname, timeout: 15000,
      headers: { Host: u.host, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'X-Post-Time': at, 'X-Post-Sign': sig } };
    if (lib === https) o.servername = u.hostname;
    const r = lib.request(o, (res) => {
      let s = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { if (s.length < 20000) s += d; });
      res.on('error', no);
      res.on('end', () => {
        let j = null;
        try { j = JSON.parse(s); } catch (e) { /* not our page */ }
        if (j && j.ok) ok(j); else no(new Error(j && j.error ? j.error : res.statusCode === 404 ? (page || FORUM_PAGE).split('/').pop() + ' is not in the forum folder' : 'the forum answered with code ' + res.statusCode));
      });
    });
    r.on('timeout', () => r.destroy(new Error('the forum took too long to answer')));
    r.on('error', no);
    r.end(body);
  });
  return go(true).catch(() => go(false));
}

async function setup(C) {
  const { app, db, getUser, disp } = C;
  await db.query('ALTER TABLE teams ADD COLUMN IF NOT EXISTS forum_post TEXT'); // empty = not announced, wait = waiting, a number = the topic
  const maker = async (t) => { const u = t.created_by ? await getUser(t.created_by) : null; return u ? disp(u) : 'A player'; };

  app.get('/api/teams/:id/card.svg', async (req, res) => {
    try {
      const id = /^\d{1,9}$/.test(req.params.id) ? Number(req.params.id) : 0;
      const t = id ? (await db.query('SELECT * FROM teams WHERE id = $1', [id])).rows[0] : null;
      if (!t) return res.status(404).end();
      res.set({ 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src data:" });
      res.send(card(t, await maker(t)));
    } catch (e) { console.error('Team card: ' + e.message); res.status(500).end(); }
  });

  if ((process.env.MCP_SECRET || '').length < 32) { console.log('Forum topics for new teams are off: the forum key is not set.'); return { newTeam() { /* off */ } }; }
  let busy = false, told = '';
  async function run() {
    if (busy) return;
    busy = true;
    try {
      const r = await db.query("SELECT * FROM teams WHERE forum_post = 'wait' AND disbanded_at IS NULL AND created_at > now() - make_interval(days => $1) ORDER BY id LIMIT 5", [GIVE_UP_DAYS]);
      for (const t of r.rows) {
        const j = await ask(topic(t, await maker(t)));
        await db.query('UPDATE teams SET forum_post = $2 WHERE id = $1', [t.id, String(Number(j.tid) || 'done')]);
        console.log('Forum topic made for team ' + t.name + '.');
        told = '';
      }
    } catch (e) {
      if (told !== e.message) console.error('Forum topic not made yet, will keep trying: ' + e.message);
      told = e.message;
    } finally { busy = false; }
  }
  setInterval(run, 180000).unref();
  setTimeout(() => {
    ask({ check: 1 }).then((j) => console.log('Forum topics for new teams are on: ' + j.name + ' posts in ' + j.forum + '.'), (e) => console.error('Forum topics for new teams are not working yet: ' + e.message + '.')).then(run);
  }, 6000).unref();
  return {
    async newTeam(id) {
      try { await db.query("UPDATE teams SET forum_post = 'wait' WHERE id = $1", [id]); } catch (e) { return console.error('Forum topic: ' + e.message); }
      setTimeout(run, 500);
    }
  };
}

module.exports = { setup, card, topic, ask };

// The emblem pictures: the same ones as the avatars
const EMBLEMS = require('./avatar-pics.js');
module.exports.EMBLEMS = EMBLEMS;
