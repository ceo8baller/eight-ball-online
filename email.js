/* 8Ballers email: player emails and "Forgot password or username?".
   Goes next to server.js (same folder). server.js loads it when the game starts.
   - Players give their email when they sign up (server.js). It works straight away, nothing to activate.
   - They can change it in Options > Security. The new address is used once they open the link we email to it.
   - The page /reset emails them their username and a link to choose a new password.
   Links are single-use. Only a scrambled copy of each link is saved, so the database never holds a working link.
   Email addresses are never shown to other players. In the Mod MCP only staff with the emails permission can see them.
   It sends through a normal mailbox. Set these on the server, never in this file:
     SMTP_HOST, SMTP_USER, SMTP_PASS   (and if needed SMTP_PORT, MAIL_FROM, SITE_URL)
   If they are missing, or this file has a problem, the game keeps running and only email is off. */
'use strict';
const crypto = require('crypto');
const net = require('net');
const tls = require('tls');
const path = require('path');
const bcrypt = require('bcryptjs');

// ---------- Settings you can change ----------
const SITE_NAME = '8Ballers.org';
const RESET_MINUTES = 60;        // how long a password reset link works
const CONFIRM_HOURS = 24;        // how long an "is this your email?" link works
const RESET_PER_HOUR = 3;        // reset emails per account per hour
const CONFIRM_PER_DAY = 5;       // confirm emails per account per day
const ADDRESS_PER_DAY = 5;       // emails of either kind to one address per day
const IP_PER_HOUR = 10;          // reset requests from one connection per hour
const SEND_PER_DAY = 300;        // emails in total per day, so the mailbox is never flooded

const SMTP = {
  host: (process.env.SMTP_HOST || '').trim(), port: Number(process.env.SMTP_PORT) || 465,
  user: (process.env.SMTP_USER || '').trim(), pass: process.env.SMTP_PASS || ''
};
const FROM = (process.env.MAIL_FROM || SMTP.user).trim();
// Links always use this address, never the one in the visitor's request (that could be faked)
const SITE_URL = (process.env.SITE_URL || 'https://8ballers.org').trim().replace(/\/+$/, '');
const ON = !!(SMTP.host && SMTP.user && SMTP.pass);

const EMAIL_RE = /^[a-z0-9!#$%&'*+\/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+\/=?^_`{|}~-]+)*@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
function cleanEmail(v) {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return s.length <= 254 && s.indexOf('@') <= 64 && EMAIL_RE.test(s) ? s : '';
}
function mask(e) { const i = e.indexOf('@'); return e.slice(0, i > 2 ? 2 : 1) + '***' + e.slice(i); }
function hash(t) { return crypto.createHash('sha256').update(String(t || '')).digest('hex'); }
function escHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* ---------- Sending: logs in to the mailbox over an encrypted connection ---------- */
// mail = null only checks the login. Port 465 is encrypted from the start; any other port must switch to encryption first.
function smtp(mail) {
  return new Promise((resolve, reject) => {
    let sock = null, buf = '', lines = [], waiting = null, ended = false;
    const timer = setTimeout(() => finish(new Error('the mail server did not answer in time')), 30000);
    function finish(e) {
      if (ended) return;
      ended = true; clearTimeout(timer);
      if (sock) sock.destroy();
      if (waiting) { const w = waiting; waiting = null; w.no(e || new Error('closed')); }
      if (e) reject(e); else resolve();
    }
    function use(s) {
      sock = s; buf = ''; lines = [];
      s.on('error', finish);
      s.on('close', () => { if (s === sock) finish(new Error('the mail server closed the connection')); });
      s.on('data', (d) => {
        if (s !== sock) return;
        buf += d.toString('utf8');
        if (buf.length > 65536) return finish(new Error('the mail server sent too much data'));
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
          lines.push(line);
          if (/^\d{3}(?!-)/.test(line) && waiting) {
            const w = waiting, all = lines.join(' '); waiting = null; lines = [];
            if (line[0] === w.want) w.yes(all); else w.no(new Error(w.step + ' was refused: ' + all.slice(0, 200)));
          }
        }
      });
    }
    // Sends one line and waits for an answer starting with the wanted number
    const say = (text, want, step) => new Promise((yes, no) => {
      waiting = { want, step, yes, no };
      if (text !== null) sock.write(text + '\r\n');
    });
    const name = FROM.split('@')[1] || 'localhost';
    async function run() {
      await say(null, '2', 'Connecting');
      let hello = await say('EHLO ' + name, '2', 'Saying hello');
      if (SMTP.port !== 465) {
        if (!/STARTTLS/i.test(hello)) throw new Error('the mail server does not offer encryption on this port');
        await say('STARTTLS', '2', 'Encryption');
        const plain = sock;
        plain.removeAllListeners('data');
        await new Promise((ok, no) => {
          const t = tls.connect({ socket: plain, servername: SMTP.host }, ok);
          t.once('error', no);
          use(t);
        });
        hello = await say('EHLO ' + name, '2', 'Saying hello');
      }
      await say('AUTH PLAIN ' + Buffer.from('\0' + SMTP.user + '\0' + SMTP.pass).toString('base64'), '2', 'The mailbox login');
      if (mail) {
        await say('MAIL FROM:<' + FROM + '>', '2', 'The sender');
        await say('RCPT TO:<' + mail.to + '>', '2', 'The recipient');
        await say('DATA', '3', 'The message');
        await say(mail.raw + '\r\n.', '2', 'The message');
      }
      sock.write('QUIT\r\n');
    }
    use(SMTP.port === 465 ? tls.connect({ host: SMTP.host, port: SMTP.port, servername: SMTP.host }) : net.connect({ host: SMTP.host, port: SMTP.port }));
    run().then(() => finish(null), finish);
  });
}
function b64(s) { return Buffer.from(s, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n'); }
/* ---------- How the emails look ----------
   Everything is drawn with plain colours and text: no pictures and nothing loaded from the web, so it looks right even when a mail program hides pictures.
   Change the colours and the words at the bottom here. The words of each email are further down, where it is sent. */
const LOOK = { navy: '#0a1150', blue: '#1c2f9c', gold: '#ffc62b', ink: '#1b2140', soft: '#5a6080', page: '#e9ecf8' };
const HELP_EMAIL = 'admin@8ballers.org';
const FOOT = 'We will never ask for your password by email.';
// lines = paragraphs of plain text, the first one goes above the button; link = { label, url } or null; top = { title, user }, both can be left out
function buildMail(to, subject, lines, link, top) {
  const mark = 'b' + crypto.randomBytes(12).toString('hex'), t = top || {}, L = LOOK, font = 'font-family:Arial,Helvetica,sans-serif;';
  const text = (t.user ? 'Hi ' + t.user + ',\n\n' : '') + lines[0] + '\n\n' + (link ? link.label + ':\n' + link.url + '\n\n' : '') + lines.slice(1).join('\n\n') +
    '\n\n' + SITE_NAME + '\nNeed help? Ask on the forum (' + SITE_URL + '/forum/) or email ' + HELP_EMAIL + '.\n' + FOOT + '\n';
  const para = (x) => '<p style="margin:0 0 16px">' + escHtml(x) + '</p>';
  const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
  const a = (url, name) => '<a href="' + escHtml(url) + '" style="color:' + L.gold + ';text-decoration:none;font-weight:bold">' + name + '</a>';
  const html = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escHtml(subject) + '</title></head>' +
    '<body style="margin:0;padding:0;background:' + L.page + '">' +
    '<div style="display:none;max-height:0;overflow:hidden">' + escHtml(lines[0]) + '</div>' + // the grey line next to the subject in the inbox
    '<table ' + table + ' width="100%" bgcolor="' + L.page + '"><tr><td align="center" style="padding:28px 12px">' +
    '<table ' + table + ' width="100%" style="max-width:560px;' + font + '">' +
    // Top: the 8 ball and the name
    '<tr><td bgcolor="' + L.navy + '" style="background:' + L.navy + ';padding:22px 32px;border-radius:12px 12px 0 0;border-bottom:4px solid ' + L.gold + '"><table ' + table + '><tr>' +
      '<td width="48" height="48" align="center" valign="middle" bgcolor="#0b0b10" style="width:48px;height:48px;background:#0b0b10;border:2px solid ' + L.gold + ';border-radius:50%">' +
        '<div style="width:24px;height:24px;margin:0 auto;border-radius:50%;background:#ffffff;color:#0b0b10;font:bold 15px/24px Arial,sans-serif;text-align:center">8</div></td>' +
      '<td style="padding-left:14px;color:' + L.gold + ';font:bold 26px/1.2 Georgia,\'Times New Roman\',serif">' + SITE_NAME + '</td></tr></table></td></tr>' +
    // Middle: the message
    '<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:32px 32px 18px;color:' + L.ink + ';font-size:16px;line-height:1.55">' +
      (t.title ? '<h1 style="margin:0 0 18px;font-size:24px;line-height:1.25;color:' + L.navy + '">' + escHtml(t.title) + '</h1>' : '') +
      (t.user ? '<p style="margin:0 0 16px">Hi <b>' + escHtml(t.user) + '</b>,</p>' : '') + para(lines[0]) +
      (link ? '<table ' + table + ' style="margin:26px 0"><tr><td align="center" bgcolor="' + L.gold + '" style="background:' + L.gold + ';border-radius:8px"><a href="' + escHtml(link.url) +
        '" style="display:inline-block;padding:15px 34px;' + font + 'font-size:17px;font-weight:bold;color:#1a1000;text-decoration:none">' + escHtml(link.label) + '</a></td></tr></table>' : '') +
      lines.slice(1).map(para).join('') +
      (link ? '<p style="margin:22px 0 14px;padding-top:16px;border-top:1px solid #dfe3f3;font-size:13px;color:' + L.soft + '">If the button does not work, copy this link into your browser:<br><a href="' + escHtml(link.url) +
        '" style="color:' + L.blue + ';word-break:break-all">' + escHtml(link.url) + '</a></p>' : '') + '</td></tr>' +
    // Bottom: links and help
    '<tr><td bgcolor="' + L.navy + '" align="center" style="background:' + L.navy + ';padding:22px 32px;border-radius:0 0 12px 12px;color:#c3ccf5;font-size:13px;line-height:1.7">' +
      '<p style="margin:0 0 10px;font-size:15px">' + a(SITE_URL, 'Play now') + ' &nbsp;&nbsp;&nbsp; ' + a(SITE_URL + '/forum/', 'Forum') + ' &nbsp;&nbsp;&nbsp; ' + a('mailto:' + HELP_EMAIL, 'Get help') + '</p>' +
      escHtml(FOOT) + '</td></tr></table></td></tr></table></body></html>';
  return ['From: "' + SITE_NAME + '" <' + FROM + '>', 'To: <' + to + '>', 'Subject: ' + subject, 'Date: ' + new Date().toUTCString().replace('GMT', '+0000'),
    'Message-ID: <' + crypto.randomBytes(16).toString('hex') + '@' + (FROM.split('@')[1] || 'localhost') + '>', 'Auto-Submitted: auto-generated', 'MIME-Version: 1.0',
    'Content-Type: multipart/alternative; boundary="' + mark + '"', '',
    '--' + mark, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(text),
    '--' + mark, 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(html), '--' + mark + '--'].join('\r\n');
}
function sendMail(to, subject, lines, link, top) { return smtp({ to, raw: buildMail(to, subject, lines, link, top) }); }

async function setup(C) {
  const { app, db, wrap, auth, getUser, findUser, isClosed, logAction, endSession, limited } = C;

  await db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT');
  await db.query('CREATE INDEX IF NOT EXISTS users_email ON users (email) WHERE email IS NOT NULL');
  // version = the player's token_version when the link was made: changing the password cancels every older link
  await db.query(`CREATE TABLE IF NOT EXISTS email_links (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, kind TEXT NOT NULL,
    hash TEXT NOT NULL UNIQUE, email TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ)`);
  await db.query('CREATE INDEX IF NOT EXISTS email_links_user ON email_links (user_id, kind)');
  const prune = () => db.query("DELETE FROM email_links WHERE created_at < now() - interval '7 days'").catch((e) => console.error('Email clean-up failed:', e.message));
  prune();
  setInterval(prune, 6 * 3600000);

  const OFF = 'Email is not set up yet. Please contact a member of staff on the forum.';
  const BAD_LINK = 'This link has expired or was already used. Please ask for a new one.';
  const fail = (res, code, error) => res.status(code).json({ error });
  const count = async (sql, args) => Number((await db.query('SELECT count(*) AS n FROM email_links WHERE ' + sql, args)).rows[0].n);
  async function overLimit(email) {
    if (await count("created_at > now() - interval '1 day'", []) >= SEND_PER_DAY) { console.error('Email: the daily limit of ' + SEND_PER_DAY + ' was reached.'); return true; }
    return await count("email = $1 AND created_at > now() - interval '1 day'", [email]) >= ADDRESS_PER_DAY;
  }
  async function makeLink(u, kind, email, minutes) {
    const t = crypto.randomBytes(32).toString('base64url');
    await db.query('INSERT INTO email_links (user_id, kind, hash, email, version, expires_at) VALUES ($1, $2, $3, $4, $5, now() + make_interval(mins => $6))',
      [u.id, kind, hash(t), email, u.token_version || 0, minutes]);
    // The secret goes after the #, so it is never sent to the web server or saved in its logs
    return SITE_URL + '/reset#' + (kind === 'reset' ? 't=' : 'v=') + t;
  }
  // The link's row and its player, or null if it is used, expired, cancelled or out of date
  async function readLink(kind, token) {
    const r = await db.query('SELECT * FROM email_links WHERE hash = $1 AND kind = $2 AND used_at IS NULL AND expires_at > now()', [hash(token), kind]);
    const l = r.rows[0], u = l ? await getUser(l.user_id) : null;
    if (!u || isClosed(u) || l.version !== (u.token_version || 0)) return null;
    if (kind === 'reset' && u.email !== l.email) return null;
    return { l, u };
  }
  // Marks a link as used. False if someone used it a moment before.
  async function spend(id) { return (await db.query('UPDATE email_links SET used_at = now() WHERE id = $1 AND used_at IS NULL RETURNING id', [id])).rows.length > 0; }
  const cancel = (uid, kind) => db.query('UPDATE email_links SET used_at = now() WHERE user_id = $1 AND kind = $2 AND used_at IS NULL', [uid, kind]);
  const mailError = (e) => console.error('Sending an email failed:', e.message);
  function tellOld(u, what) {
    if (!ON || !u.email) return;
    sendMail(u.email, 'Your ' + SITE_NAME + ' email was ' + what, ['The email address for your account was ' + what + '. This address can no longer reset its password.',
      'If this was not you, log in, change your password in Options > Security, and contact staff on the forum.'], null, { title: 'Your email was ' + what, user: u.username }).catch(mailError);
  }
  const asked = new Map();
  setInterval(() => asked.clear(), 3600000);

  /* ---------- The player's email (Options > Security) ---------- */
  app.get('/api/email', auth(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const u = req.user;
    const p = await db.query("SELECT email FROM email_links WHERE user_id = $1 AND kind = 'confirm' AND used_at IS NULL AND expires_at > now() AND version = $2 ORDER BY id DESC LIMIT 1", [u.id, u.token_version || 0]);
    res.json({ on: ON, email: u.email ? mask(u.email) : '', pending: p.rows[0] ? p.rows[0].email : '' });
  }));
  async function passwordOk(req, res) {
    if (limited(req.ip)) { fail(res, 429, 'Too many attempts. Wait a few minutes.'); return false; }
    if (C.guessing && C.guessing(req.user, req)) { fail(res, 429, C.GUESS_MSG); return false; }
    const pw = req.body && req.body.password;
    if (typeof pw === 'string' && await bcrypt.compare(pw, req.user.pass_hash)) return true;
    if (C.wrongPassword) C.wrongPassword(req.user, req);
    fail(res, 400, 'Your current password is wrong.');
    return false;
  }
  app.post('/api/email/set', auth(async (req, res) => {
    if (!ON) return fail(res, 503, OFF);
    const u = req.user, email = cleanEmail(req.body && req.body.email);
    if (!email) return fail(res, 400, 'That email address does not look right.');
    if (!await passwordOk(req, res)) return;
    if (email === u.email) return fail(res, 400, 'That is already the email on your account.');
    if (await count("user_id = $1 AND kind = 'confirm' AND created_at > now() - interval '1 day'", [u.id]) >= CONFIRM_PER_DAY || await overLimit(email)) {
      return fail(res, 429, 'Too many emails were sent today. Please try again tomorrow.');
    }
    await cancel(u.id, 'confirm');
    const url = await makeLink(u, 'confirm', email, CONFIRM_HOURS * 60);
    try {
      await sendMail(email, 'Confirm your email for ' + SITE_NAME, ['Please confirm that this is the right email address for your ' + SITE_NAME + ' account. You can then use it if you ever forget your username or password.',
        'The link works for ' + CONFIRM_HOURS + ' hours. If you did not ask for this, ignore this email and nothing will change.'], { label: 'Confirm my email', url }, { title: 'Confirm your email', user: u.username });
    } catch (e) {
      mailError(e);
      await cancel(u.id, 'confirm');
      return fail(res, 502, 'We could not send the email. Check the address, or try again later.');
    }
    res.json({ msg: 'We sent a link to ' + email + '. Open it to finish.' });
  }));
  app.post('/api/email/confirm', wrap(async (req, res) => {
    if (limited(req.ip)) return fail(res, 429, 'Too many attempts. Wait a few minutes.');
    const x = await readLink('confirm', req.body && req.body.token);
    if (!x || !await spend(x.l.id)) return fail(res, 400, BAD_LINK);
    await db.query('UPDATE users SET email = $1 WHERE id = $2', [x.l.email, x.u.id]);
    if (x.u.email && x.u.email !== x.l.email) tellOld(x.u, 'changed');
    await logAction('(self)', x.u.username, 'recovery email', x.u.email ? 'changed' : 'added', x.u.id);
    res.json({ msg: 'Your email is confirmed. You can now use it if you forget your username or password.', username: x.u.username });
  }));

  /* ---------- Forgot password or username ---------- */
  // The answer is always the same, so nobody can use this page to find out who has an account or an email here
  async function sendResets(who) {
    const email = cleanEmail(who);
    let list = [];
    if (email) list = (await db.query('SELECT * FROM users WHERE email = $1 AND closed_at IS NULL ORDER BY last_seen DESC NULLS LAST LIMIT 3', [email])).rows;
    else { const u = await findUser(who); if (u && u.email && !isClosed(u)) list = [u]; }
    for (const u of list) {
      if (await count("user_id = $1 AND kind = 'reset' AND created_at > now() - interval '1 hour'", [u.id]) >= RESET_PER_HOUR || await overLimit(u.email)) continue;
      const url = await makeLink(u, 'reset', u.email, RESET_MINUTES);
      await sendMail(u.email, 'Your ' + SITE_NAME + ' username and password help', ['Your ' + SITE_NAME + ' username is ' + u.username + '. If you also forgot your password, choose a new one here.',
        'If you only forgot your username, you do not need the button. Just log in as usual.',
        'The link works once, for ' + RESET_MINUTES + ' minutes. If you did not ask for this, ignore this email. Your password has not changed.'], { label: 'Choose a new password', url }, { title: 'Username and password help', user: u.username });
    }
  }
  app.get('/api/reset/status', (req, res) => res.json({ on: ON }));
  app.post('/api/reset/request', wrap(async (req, res) => {
    if (!ON) return fail(res, 503, OFF);
    const who = String((req.body && req.body.who) || '').trim().slice(0, 254);
    if (!who) return fail(res, 400, 'Type your username or email address.');
    const n = (asked.get(req.ip) || 0) + 1;
    asked.set(req.ip, n);
    if (n > IP_PER_HOUR) return fail(res, 429, 'Too many requests. Please try again in an hour.');
    res.json({ msg: 'If we have an account with those details, an email with your username and a link is on its way. It can take a few minutes. Check your spam folder too.' });
    sendResets(who).catch(mailError);
  }));
  app.post('/api/reset/check', wrap(async (req, res) => {
    if (limited(req.ip)) return fail(res, 429, 'Too many attempts. Wait a few minutes.');
    const x = await readLink('reset', req.body && req.body.token);
    if (!x) return fail(res, 400, BAD_LINK);
    res.json({ username: x.u.username });
  }));
  app.post('/api/reset/finish', wrap(async (req, res) => {
    if (limited(req.ip)) return fail(res, 429, 'Too many attempts. Wait a few minutes.');
    const { token, password } = req.body || {};
    if (typeof password !== 'string' || password.length < 8 || password.length > 100) return fail(res, 400, 'Your new password must be at least 8 characters.');
    const x = await readLink('reset', token);
    if (!x) return fail(res, 400, BAD_LINK);
    const weak = C.passwordProblem ? C.passwordProblem(password, [x.u.username, x.u.nickname]) : '';
    if (weak) return fail(res, 400, weak);
    const newHash = await bcrypt.hash(password, 10);
    if (!await spend(x.l.id)) return fail(res, 400, BAD_LINK);
    // token_version + 1 logs out every device and cancels any other link
    await db.query('UPDATE users SET pass_hash = $1, token_version = token_version + 1 WHERE id = $2', [newHash, x.u.id]);
    endSession(x.u.id, 'Your password was changed. Please log in again.');
    await logAction('(self)', x.u.username, 'password reset', 'by email', x.u.id);
    res.json({ msg: 'Your password was changed. You can log in now.', username: x.u.username });
  }));
  app.get('/reset', (req, res) => {
    res.set({ 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' });
    res.sendFile(path.join(__dirname, 'public', 'reset.html'));
  });

  if (!ON) return console.log('Email is off: SMTP_HOST, SMTP_USER and SMTP_PASS are not set.');
  // Checks the mailbox login without holding up the game
  smtp(null).then(() => console.log('Email is on: sending as ' + FROM + '.'), (e) => console.error('Email has a problem: ' + e.message + '. Check the SMTP settings.'));
}

module.exports = { setup, sendMail, ON, cleanEmail };   // delete.js also sends an email
