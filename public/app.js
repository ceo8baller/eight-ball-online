/* Online Pool - classic 8Baller-style browser code: home page, lobby, tables, chat, music and the game. */
(function () {
'use strict';
var SITE_NAME = '8Baller.co.uk'; // <-- your site name, shown in headers and on the table cloth
var $ = function (id) { return document.getElementById(id); };
var P = window.Pool;
var W = P.W, H = P.H, R = P.R, HEAD_X = P.HEAD_X, FOOT_X = P.FOOT_X, POCKETS = P.POCKETS, MODES = P.MODES;
var RAIL = 54, CW = 20, CM = 38, SM = 27, PFPS = P.PLAYBACK_FPS, ROOMS = 10, TIMERS = [20, 30, 45, 60];
var COLORS = {1:'#f6c21a',2:'#1d4ed8',3:'#dc2626',4:'#6d28d9',5:'#f97316',6:'#15803d',7:'#7f1d1d',8:'#111111'};
var AVATARS = ['🎱','😎','🦁','🐯','🦊','🐼','🐸','🤖','👑','🔥','⚡','💎'];
var canvas = $('table'), ctx = canvas.getContext('2d'), wrap = $('wrap');

var token = localStorage.getItem('pool_token') || '', me = null, dailyAt = 0;
var ws = null, wsReady = false, wsWanted = false, retry = 0, kicked = false;
var counts = [], room = 0, lobby = { players: [], tables: [] }, myTable = null, pendingRoom = 0;
var settings = { sound: true, fine: 'normal', pull: 'normal', track: 0 };
try { var sv = JSON.parse(localStorage.getItem('pool_settings') || '{}'); Object.keys(sv).forEach(function (k) { settings[k] = sv[k]; }); } catch (e) {}
function saveSettings() { localStorage.setItem('pool_settings', JSON.stringify(settings)); }
var form = { mode: '8ball', opp: 'online', guide: true, spin: true, spectators: true, timer: 45 };
try { var sf = JSON.parse(localStorage.getItem('pool_form') || '{}'); Object.keys(sf).forEach(function (k) { if (k in form) form[k] = sf[k]; }); } catch (e) {}

var G = { st: null, you: 0, players: [], opts: {}, anim: null, pendingOver: null, deadline: 0, oppAim: null,
  online: [true, true], pots: [], sent: false, match: 0, table: 0, potCount: [0, 0] };
var aim = 0, power = 0, spin = { x: 0, y: 0 }, lastSent = '';
var dragging = null, charge = null, aimLocked = false, spinDrag = false;
var s = 1, ox = 0, oy = 0, dpr = 1, pulse = 0, bg = null;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function avatar(i) { return AVATARS[i] || AVATARS[0]; }
function fmtDate(d) { try { return new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } }
function stars(score) { var n = score >= 1000 ? 5 : score >= 500 ? 4 : score >= 200 ? 3 : score >= 50 ? 2 : 1; return '★★★★★'.slice(0, n); }
function scoreOf(name) {
  for (var i = 0; i < lobby.players.length; i++) if (lobby.players[i].name === name) return lobby.players[i].score;
  return me && me.username === name ? me.score : 0;
}
function fineStep() { return ({ slow: 0.001, normal: 0.0025, fast: 0.006 })[settings.fine] || 0.0025; }
function pullPx() { return ({ short: 120, normal: 200, long: 320 })[settings.pull] || 200; }
function optsText(o) { return MODES[o.mode] + ', guide ' + (o.guide ? 'on' : 'off') + ', spin ' + (o.spin ? 'on' : 'off') + ', ' + (o.spectators ? 'spectators allowed' : 'no spectators') + ', ' + o.timer + 's per shot'; }
function sel(id, val, opts) {
  return '<select id="' + id + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(val) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
}

/* ---------- Sound effects ---------- */
var actx = null, soundBudget = 6;
function unlockAudio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  if (actx && actx.state === 'suspended') actx.resume();
}
function tone(freq, dur, vol, type, freqEnd) {
  if (!settings.sound || !actx || soundBudget <= 0) return;
  soundBudget--;
  var t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
  if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + dur + 0.03);
}
var sfx = {
  ball: function (v) { var vol = Math.min(0.6, v / 2200); if (vol > 0.02) tone(1800 + Math.random() * 500, 0.045, vol, 'triangle', 900); },
  rail: function (v) { var vol = Math.min(0.4, v / 3000); if (vol > 0.02) tone(150, 0.09, vol, 'sine', 70); },
  pocket: function () { tone(260, 0.22, 0.35, 'sine', 60); },
  cue: function (p) { tone(1100, 0.04, 0.15 + 0.3 * p, 'triangle', 400); },
  ding: function () { tone(880, 0.25, 0.15, 'triangle'); },
  win: function () { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { soundBudget++; tone(f, 0.28, 0.18, 'triangle'); }, i * 130); }); }
};

/* ---------- Music player (simple built-in tunes made by the browser) ---------- */
var TRACKS = [
  { name: 'Lounge', bpm: 84, chords: [[220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 246.9, 293.7]] },
  { name: 'Smoky Bar', bpm: 70, chords: [[146.8, 174.6, 220], [130.8, 164.8, 196], [116.5, 146.8, 174.6], [130.8, 164.8, 196]] },
  { name: 'Night Club', bpm: 104, chords: [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]] }
];
var music = { on: false, timer: null, step: 0 };
settings.track = clamp(Number(settings.track) || 0, 0, TRACKS.length - 1);
function note(f, t, d, type, vol) {
  var o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + d + 0.05);
}
function musicTick() {
  if (!music.on || !actx) return;
  var tr = TRACKS[settings.track], beat = 60 / tr.bpm, t = actx.currentTime + 0.02;
  var ch = tr.chords[Math.floor(music.step / 4) % tr.chords.length];
  if (music.step % 4 === 0) ch.forEach(function (f) { note(f, t, beat * 4, 'sine', 0.02); });
  note(ch[0] / 2, t, beat * 0.9, 'triangle', 0.05);
  note(ch[music.step % 3] * 2, t + beat / 2, beat * 0.45, 'sine', 0.02);
  music.step++;
  music.timer = setTimeout(musicTick, beat * 1000);
}
function musicUI() {
  document.querySelectorAll('.msel').forEach(function (el) { el.value = settings.track; });
  document.querySelectorAll('[data-m="play"]').forEach(function (el) { el.classList.toggle('on', music.on); });
}
function musicStop() { music.on = false; clearTimeout(music.timer); musicUI(); }
function musicPlay() { unlockAudio(); if (!actx) return; musicStop(); music.on = true; music.step = 0; musicTick(); musicUI(); }
document.querySelectorAll('.mus').forEach(function (el) {
  el.innerHTML = '<select class="msel">' + TRACKS.map(function (t, i) { return '<option value="' + i + '">' + t.name + '</option>'; }).join('') + '</select>' +
    '<button class="mb" data-m="prev" title="Previous">&laquo;</button><button class="mb" data-m="stop" title="Stop">&#9632;</button>' +
    '<button class="mb" data-m="play" title="Play">&#9654;</button><button class="mb" data-m="next" title="Next">&raquo;</button>';
});
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-m]'); if (!b) return;
  var a = b.getAttribute('data-m'), n = TRACKS.length;
  if (a === 'stop') return musicStop();
  if (a === 'prev') settings.track = (settings.track + n - 1) % n;
  if (a === 'next') settings.track = (settings.track + 1) % n;
  saveSettings(); musicPlay();
});
document.addEventListener('change', function (e) {
  if (!e.target.classList.contains('msel')) return;
  settings.track = Number(e.target.value); saveSettings(); musicPlay();
});

/* ---------- Screens, messages and pop-up windows ---------- */
function show(id) {
  ['sLogin', 'sLobby', 'sGame'].forEach(function (x) { $(x).classList.toggle('show', x === id); });
  if (id === 'sGame') setTimeout(resize, 0);
}
function isShown(id) { return $(id).classList.contains('show'); }
var toastTimer = null;
function toast(text, kind, ms) {
  var t = $('toast'); t.textContent = text; t.className = 'show ' + (kind || '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.className = kind || ''; }, ms || 3200);
}
function showHint(t) { $('hint').textContent = t; $('hint').classList.remove('hide'); }
function hideHint() { $('hint').classList.add('hide'); }
var winKind = '';
function openWin(kind, title, html) { winKind = kind; $('winT').textContent = title; $('winB').innerHTML = html; $('ov').classList.add('show'); }
function closeWin() { $('ov').classList.remove('show'); winKind = ''; }
function winClose() { if (winKind === 'over') leaveGameView(); else closeWin(); }
$('winX').addEventListener('click', winClose);
function copyText(t) {
  if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('Link copied!', 'good'); }, function () { prompt('Copy this link:', t); });
  else prompt('Copy this link:', t);
}

/* ---------- Server API ---------- */
function api(path, body) {
  return fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
    body: body === undefined ? undefined : JSON.stringify(body)
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (d) {
      if (!r.ok) { var e = new Error(d.error || 'Something went wrong. Try again.'); e.status = r.status; throw e; }
      return d;
    });
  });
}
function refreshMe() { return api('/api/me').then(function (d) { setMe(d.user); }).catch(function () {}); }

/* ---------- Home page and login ---------- */
var authMode = 'login', homeTab = 'home';
function setAuthMode(m) {
  authMode = m;
  $('aTitle').textContent = m === 'login' ? 'Log in' : 'Registration: create your account';
  $('lnkReg').textContent = m === 'login' ? 'Registration' : 'Back to log in';
  $('aPass').setAttribute('autocomplete', m === 'login' ? 'current-password' : 'new-password');
  $('aErr').textContent = '';
}
$('lnkReg').addEventListener('click', function () { setAuthMode(authMode === 'login' ? 'signup' : 'login'); $('aUser').focus(); });
$('lnkForgot').addEventListener('click', function () { toast('Password reset is not available yet. Please contact the site admin.', 'foul', 4500); });
$('authForm').addEventListener('submit', function (e) {
  e.preventDefault(); unlockAudio();
  $('aBtn').disabled = true; $('aErr').textContent = '';
  api('/api/' + authMode, { username: $('aUser').value.trim(), password: $('aPass').value })
    .then(function (d) { token = d.token; localStorage.setItem('pool_token', token); $('aPass').value = ''; setMe(d.user); afterLogin(); })
    .catch(function (err) { $('aErr').textContent = err.message; })
    .then(function () { $('aBtn').disabled = false; });
});
function draw3D(c, big) {
  var x = c.getContext('2d'), w = c.width, h = c.height;
  function poly(p, fill) { x.beginPath(); x.moveTo(p[0], p[1]); for (var i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.closePath(); x.fillStyle = fill; x.fill(); }
  function ball(bx, by, r, col) {
    x.fillStyle = col; x.beginPath(); x.arc(bx, by, r, 0, Math.PI * 2); x.fill();
    x.fillStyle = 'rgba(255,255,255,.6)'; x.beginPath(); x.arc(bx - r * 0.3, by - r * 0.35, r * 0.3, 0, Math.PI * 2); x.fill();
  }
  function leg(lx, ly) {
    x.fillStyle = '#4a1d06'; x.fillRect(lx - legW / 2, ly, legW, legH);
    x.fillStyle = '#6b2c0c'; x.beginPath(); x.ellipse(lx, ly + legH * 0.45, legW * 0.9, legH * 0.18, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#2c1004'; x.fillRect(lx - legW * 0.75, ly + legH - legW * 0.5, legW * 1.5, legW * 0.5);
  }
  x.clearRect(0, 0, w, h);
  var cx = w / 2, tw = big ? Math.min(w * 0.62, h * 1.25) : w * 0.8, top = big ? h * 0.26 : h * 0.06;
  var depth = tw * 0.3, backW = tw * 0.62, apron = tw * 0.045, legH = big ? tw * 0.2 : tw * 0.15, legW = tw * 0.04, fy = top + depth;
  if (big) { x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.ellipse(cx, fy + apron + legH, tw * 0.55, legH * 0.25, 0, 0, Math.PI * 2); x.fill(); }
  x.fillStyle = '#2c1004';
  [cx - backW / 2 + legW, cx + backW / 2 - legW * 2].forEach(function (lx) { x.fillRect(lx, top, legW * 0.8, depth + legH * 0.75); });
  var wood = x.createLinearGradient(0, top, 0, fy);
  wood.addColorStop(0, '#9a4c1a'); wood.addColorStop(1, '#5a240a');
  poly([cx - backW / 2, top, cx + backW / 2, top, cx + tw / 2, fy, cx - tw / 2, fy], wood);
  poly([cx - tw / 2, fy, cx + tw / 2, fy, cx + tw / 2 - tw * 0.01, fy + apron, cx - tw / 2 + tw * 0.01, fy + apron], '#3a1503');
  [-0.46, -0.02, 0.42].forEach(function (k) { leg(cx + tw * k, fy + apron); });
  var ins = tw * 0.035, insB = ins * 0.62;
  var cl = [cx - backW / 2 + insB * 1.3, top + insB, cx + backW / 2 - insB * 1.3, top + insB, cx + tw / 2 - ins * 1.3, fy - ins, cx - tw / 2 + ins * 1.3, fy - ins];
  var cg = x.createLinearGradient(0, top, 0, fy); cg.addColorStop(0, '#1d8a3c'); cg.addColorStop(1, '#2fb350');
  poly(cl, cg);
  x.fillStyle = '#050505';
  [[cl[0], cl[1], 0.7], [cl[2], cl[3], 0.7], [(cl[0] + cl[2]) / 2, cl[1], 0.7], [cl[4], cl[5], 1], [cl[6], cl[7], 1], [(cl[4] + cl[6]) / 2, cl[5], 1]].forEach(function (p) {
    x.beginPath(); x.ellipse(p[0], p[1], tw * 0.018 * p[2], tw * 0.011 * p[2], 0, 0, Math.PI * 2); x.fill();
  });
  if (big) {
    var br = tw * 0.012, rx = cx + tw * 0.16, ry = top + depth * 0.32, q = 0;
    var cols = ['#f6c21a', '#1d4ed8', '#dc2626', '#6d28d9', '#f97316', '#15803d', '#7f1d1d', '#111', '#f6c21a', '#1d4ed8', '#dc2626', '#6d28d9', '#f97316', '#15803d', '#7f1d1d'];
    for (var row = 0; row < 5; row++) for (var j = 0; j <= row; j++) ball(rx + row * br * 1.75, ry + (j - row / 2) * br * 1.5, br, cols[q++]);
    ball(cx - tw * 0.14, top + depth * 0.55, br * 1.1, '#f6f4ea');
    x.lineCap = 'round'; x.lineWidth = tw * 0.008;
    x.strokeStyle = '#e8c48a'; x.beginPath(); x.moveTo(cx - tw * 0.42, top + depth * 0.9); x.lineTo(cx - tw * 0.02, top + depth * 0.62); x.stroke();
    x.strokeStyle = '#3a1503'; x.beginPath(); x.moveTo(cx - tw * 0.42, top + depth * 0.9); x.lineTo(cx - tw * 0.3, top + depth * 0.82); x.stroke();
  }
}
function renderHome() {
  var b = $('homeBody');
  Array.prototype.forEach.call($('homeTabs').children, function (x) { x.classList.toggle('on', x.getAttribute('data-h') === homeTab); });
  if (homeTab === 'home') {
    b.innerHTML = '<canvas id="promo"></canvas><button class="join" id="btnJoin">JOIN NOW!</button><div class="hstats">FREE ONLINE POOL<br>8-Ball and 9-Ball<br>Play live, no download</div>';
    var c = $('promo'); c.width = Math.max(300, b.clientWidth); c.height = Math.max(200, b.clientHeight);
    draw3D(c, true);
    $('btnJoin').addEventListener('click', function () { setAuthMode('signup'); $('aUser').focus(); });
  } else if (homeTab === 'top') {
    b.innerHTML = '<div class="hpage">Loading...</div>';
    fetch('/api/top').then(function (r) { return r.json(); }).then(function (d) { if (homeTab === 'top') b.innerHTML = '<div class="hpage">' + topTable(d.players || []) + '</div>'; }).catch(function () {});
  } else b.innerHTML = '<div class="hpage">' + helpHtml() + '</div>';
}
$('homeTabs').addEventListener('click', function (e) { var t = e.target.closest('[data-h]'); if (t) { homeTab = t.getAttribute('data-h'); renderHome(); } });
function afterLogin() { show('sLobby'); renderLobby(); connect(); }
function logout() {
  token = ''; localStorage.removeItem('pool_token'); me = null; room = 0; myTable = null; G.st = null;
  wsWanted = false; if (ws) ws.close();
  closeWin(); $('conn').classList.remove('show'); show('sLogin'); setAuthMode('login'); renderHome();
}
$('btnLogout').addEventListener('click', logout);

/* ---------- Connection ---------- */
function connect() {
  wsWanted = true; kicked = false;
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  var sock = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws = sock;
  sock.onopen = function () { retry = 0; sock.send(JSON.stringify({ type: 'auth', token: token, room: room || 0 })); };
  sock.onmessage = function (e) { if (ws !== sock) return; var m; try { m = JSON.parse(e.data); } catch (x) { return; } onMsg(m); };
  sock.onclose = function () {
    if (ws !== sock) return;
    wsReady = false;
    if (wsWanted && !kicked) { $('conn').classList.add('show'); setTimeout(connect, Math.min(10000, 1000 * Math.pow(1.6, retry++))); }
  };
}
function wsSend(m) {
  if (ws && ws.readyState === 1 && wsReady) { ws.send(JSON.stringify(m)); return true; }
  toast('Still connecting to the server. Try again in a moment.');
  return false;
}
setInterval(function () { if (ws && ws.readyState === 1) ws.send('{"type":"ping"}'); }, 45000);

function onMsg(m) {
  switch (m.type) {
    case 'authed':
      wsReady = true; $('conn').classList.remove('show'); counts = m.counts || []; room = m.room || 0;
      if (!m.inTable) {
        myTable = null;
        if (isShown('sGame') && winKind !== 'over') { if (G.you >= 0) toast('Your game has ended.'); leaveGameView(); }
      }
      if (!m.room) { var r = pendingRoom || Number(localStorage.getItem('pool_lastroom')) || 1; pendingRoom = 0; wsSend({ type: 'enter', room: r }); }
      renderLobby(); break;
    case 'autherror': logout(); toast('Please log in again.'); break;
    case 'rooms': counts = m.counts; if (winKind === 'rooms') roomsWin(); break;
    case 'entered':
      room = m.room; localStorage.setItem('pool_lastroom', m.room); lobby = { players: [], tables: [] };
      $('lMsgs').innerHTML = ''; addChat('lobby', null, 'Welcome to Room - ' + m.room + '. Be nice and have fun!');
      if (winKind === 'rooms') closeWin();
      renderLobby(); break;
    case 'lobby':
      if (m.room !== room) break;
      lobby = m; renderPlayers(); renderTables();
      if (isShown('sGame')) { renderGamePlayers(); updateHUD(); }
      break;
    case 'chat': addChat(m.scope, m.from, m.text); break;
    case 'error': G.sent = false; toast(m.error, 'foul', 4500); break;
    case 'waiting': myTable = { id: m.table, opts: m.opts }; if (isShown('sGame')) show('sLobby'); renderTables(); break;
    case 'left': myTable = null; if (isShown('sGame')) leaveGameView(); else renderTables(); refreshMe(); break;
    case 'kicked':
      kicked = true; wsWanted = false; show('sLobby');
      toast('You opened the game somewhere else. Reload this page to play here.', 'foul', 9000);
      break;
    case 'start': myTable = null; startGame(m); break;
    case 'aim': G.oppAim = m; break;
    case 'shot': onShot(m); break;
    case 'state':
      G.st = m.state; G.deadline = Date.now() + m.turnEndsIn; G.oppAim = null; G.sent = false;
      resetLocal(); updateHUD(); toast(m.msg, m.kind);
      break;
    case 'presence':
      var opp = 1 - G.you, was = G.online[opp];
      G.online = m.online; updateHUD(); renderGamePlayers();
      if (G.you >= 0 && was && !m.online[opp]) toast('Your opponent lost connection. They have 60 seconds to come back.', 'foul', 5000);
      else if (G.you >= 0 && !was && m.online[opp]) toast('Your opponent is back.', 'good');
      break;
    case 'over': if (G.anim) G.pendingOver = m; else showOver(m); break;
    case 'gg': toast(m.from + ' gave you a Good Game!', 'good', 4000); refreshMe(); break;
    case 'rematchOffer':
      toast(m.from + ' wants a rematch!', 'good', 5000);
      var ab = $('btnAgain'); if (winKind === 'over' && G.match === m.match && ab && !ab.disabled) ab.textContent = 'Accept rematch';
      break;
    case 'invite':
      if (isShown('sGame') && G.you >= 0 && G.st && G.st.phase === 'play') break;
      sfx.ding();
      openWin('invited', 'Game Invitation', '<p><b>' + esc(m.from) + '</b> has invited you to play.</p><p class="dim">' + esc(optsText(m.opts)) + '</p>' +
        '<div class="wbtns"><button class="btn" data-wa="accept" data-id="' + m.table + '">Accept</button><button class="btn" data-wa="cancel">Decline</button></div>');
      break;
  }
}

/* ---------- Chat ---------- */
function addChat(scope, from, text) {
  var box = scope === 'table' ? $('gMsgs') : $('lMsgs'), p = document.createElement('div');
  if (from) {
    var n = document.createElement('span');
    n.className = 'n'; n.textContent = from + ': '; n.setAttribute('data-prof', from);
    p.appendChild(n); p.appendChild(document.createTextNode(text));
  } else { p.className = 'sys'; p.textContent = text; }
  var atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.appendChild(p);
  while (box.children.length > 150) box.removeChild(box.firstChild);
  if (atBottom) box.scrollTop = box.scrollHeight;
}
function chatForm(formId, inputId, scope) {
  $(formId).addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $(inputId).value.trim(); if (!v) return;
    if (wsSend({ type: 'chat', scope: scope, text: v })) $(inputId).value = '';
  });
}
chatForm('lChatForm', 'lChatIn', 'lobby');
chatForm('gChatForm', 'gChatIn', 'table');

/* ---------- Lobby: players, tables and my profile ---------- */
function renderLobby() { renderPlayers(); renderTables(); renderMe(); }
function tableOf(name) {
  for (var i = 0; i < lobby.tables.length; i++) if (lobby.tables[i].players.some(function (p) { return p.name === name; })) return lobby.tables[i];
  return null;
}
function renderPlayers() {
  $('pCount').textContent = lobby.players.length + ' online';
  $('pList').innerHTML = lobby.players.map(function (p) {
    var self = me && p.name === me.username, t = tableOf(p.name);
    var canWatch = !self && t && t.phase === 'playing' && t.opts.spectators, canInv = !self && p.status === 'online';
    var stTxt = { online: 'Free to play', waiting: 'Waiting at a table', playing: 'Playing' }[p.status] || '';
    return '<div class="prow"><div class="av">' + avatar(p.avatar) + '</div><div class="pinfo"><b data-prof="' + esc(p.name) + '">' + esc(p.name) + '</b><span class="stars">' + stars(p.score) + '</span></div>' +
      '<div class="pact"><span class="mon ' + p.status + '" title="' + stTxt + '"></span><div>' +
      '<button class="sq" data-prof="' + esc(p.name) + '" title="Player info">i</button>' +
      '<button class="sq" data-watchp="' + (canWatch ? t.id : '') + '" title="Watch their game"' + (canWatch ? '' : ' disabled') + '>&#9650;</button>' +
      '<button class="sq" data-inv="' + esc(p.name) + '" title="Invite to play"' + (canInv ? '' : ' disabled') + '>&#8250;</button></div></div></div>';
  }).join('') || '<div class="dim" style="padding:10px">Nobody here yet.</div>';
}
$('pList').addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.hasAttribute('data-watchp')) return wsSend({ type: 'watch', table: Number(b.getAttribute('data-watchp')) });
  if (b.hasAttribute('data-inv')) return inviteWin(b.getAttribute('data-inv'));
});
function renderTables() {
  $('roomLbl').textContent = room ? 'Room - ' + room : '';
  var h = '<div class="cell"><div class="thumb"></div><span class="plus">+</span><button class="cb" data-cell="new"><span>New</span><span>Game</span></button></div>';
  lobby.tables.forEach(function (t) {
    var mine = !!me && t.players.some(function (p) { return !p.bot && p.name === me.username; });
    var a = t.players[0], b = t.players[1], act, l3;
    if (t.phase === 'waiting') { act = mine ? 'mine' : 'sit'; l3 = '<span class="y">' + (mine ? 'Waiting...' : 'Click to play') + '</span>'; }
    else { act = !mine && t.phase === 'playing' && t.opts.spectators ? 'watch' : 'none'; l3 = '<span>' + (b ? esc(b.name) : '') + '</span>'; }
    var tip = optsText(t.opts) + (t.watchers ? ' (' + t.watchers + ' watching)' : '');
    h += '<div class="cell"><div class="thumb"></div><button class="cb' + (mine ? ' mine' : '') + '" data-cell="' + act + '" data-id="' + t.id + '" title="' + esc(tip) + '">' +
      '<span class="gt">' + MODES[t.opts.mode] + '</span><span>' + esc(a.name) + '</span><span>Vs.</span>' + l3 + '</button></div>';
  });
  var n = 1 + lobby.tables.length, total = Math.max(12, Math.ceil(n / 4) * 4);
  for (var i = n; i < total; i++) h += '<div class="cell"><div class="thumb"></div><button class="cb empty" data-cell="new"><span>Empty</span><span>Table</span></button></div>';
  $('tGrid').innerHTML = h;
  $('myStatus').classList.toggle('show', !!myTable);
  if (myTable) $('myStatusTxt').textContent = 'Table ' + myTable.id + ' is open (' + MODES[myTable.opts.mode] + '). Waiting for an opponent...';
}
$('tGrid').addEventListener('click', function (e) {
  var b = e.target.closest('[data-cell]'); if (!b) return;
  var a = b.getAttribute('data-cell'), id = Number(b.getAttribute('data-id'));
  unlockAudio();
  if (a === 'new') return newGameWin();
  if (a === 'sit') return wsSend({ type: 'sit', table: id });
  if (a === 'watch') return wsSend({ type: 'watch', table: id });
  if (a === 'mine') return toast('This is your table. Waiting for someone to join.');
  toast('This game does not allow spectators.');
});
$('btnCopyRoom').addEventListener('click', function () { copyText(location.origin + '/?room=' + room); });
$('btnCloseTable').addEventListener('click', function () { wsSend({ type: 'leave' }); });
$('btnRooms').addEventListener('click', function () { roomsWin(); });
function setMe(u) { me = u; dailyAt = Date.now() + u.dailyInMs; renderMe(); }
function renderMe() {
  if (!me) return;
  $('meBox').innerHTML = '<div class="top"><div class="av">' + avatar(me.avatar) + '</div><div><span class="stars">' + stars(me.score) + '</span> <span class="nm" data-prof="' + esc(me.username) + '">' + esc(me.username) + '</span> (' + me.score + ')</div></div>' +
    'Games Played: ' + (me.wins + me.losses) + '<br>Games Won: ' + me.wins + '<br>Points: <span style="color:var(--hi)">' + me.coins + '</span><br>Good Game: ' + me.goodGames;
}

/* ---------- Pop-up windows ---------- */
function optRows(withOpp) {
  return '<div class="fr"><label>Game type:</label>' + sel('f_mode', form.mode, Object.keys(MODES).map(function (k) { return [k, MODES[k]]; })) + '</div>' +
    (withOpp ? '<div class="fr"><label>Opponent:</label>' + sel('f_opp', form.opp, [['online', 'Anyone online'], ['easy', 'Computer: Easy'], ['medium', 'Computer: Medium'], ['hard', 'Computer: Hard']]) + '</div>' : '') +
    '<div class="fr"><label>Allow others to watch:</label><input type="checkbox" id="f_watch"' + (form.spectators ? ' checked' : '') + '></div>' +
    '<div class="fr"><label>Use the guide:</label><input type="checkbox" id="f_guide"' + (form.guide ? ' checked' : '') + '></div>' +
    '<div class="fr"><label>Allow spin:</label><input type="checkbox" id="f_spin"' + (form.spin ? ' checked' : '') + '></div>' +
    '<div class="fr"><label>Time per shot:</label>' + sel('f_timer', form.timer, TIMERS.map(function (t) { return [t, t + ' seconds']; })) + '</div>';
}
function readForm() {
  form.mode = $('f_mode').value;
  if ($('f_opp')) form.opp = $('f_opp').value;
  form.spectators = $('f_watch').checked; form.guide = $('f_guide').checked; form.spin = $('f_spin').checked;
  form.timer = Number($('f_timer').value);
  localStorage.setItem('pool_form', JSON.stringify(form));
  return { mode: form.mode, guide: form.guide, spin: form.spin, spectators: form.spectators, timer: form.timer };
}
function newGameWin() {
  if (!room) return toast('Pick a room first (click Rooms).');
  openWin('new', 'Start a New Game', optRows(true) + '<div class="wbtns"><button class="btn" data-wa="create">Start</button><button class="btn" data-wa="cancel">Cancel</button></div>');
}
function inviteWin(name) {
  openWin('invite', 'Invite This Player: ' + name, optRows(false) + '<div class="wbtns"><button class="btn" data-wa="send" data-name="' + esc(name) + '">Send</button><button class="btn" data-wa="cancel">Cancel</button></div>');
}
function roomsWin() {
  var h = '';
  for (var i = 1; i <= ROOMS; i++) {
    h += '<div class="fr" style="justify-content:space-between;gap:20px"><b>' + (i === room ? '&#9658; ' : '') + 'Room - ' + i + '</b><span class="dim">' + (counts[i - 1] || 0) + ' players</span>' +
      '<button class="btn" data-wa="room" data-id="' + i + '"' + (i === room ? ' disabled' : '') + '>Join</button></div>';
  }
  openWin('rooms', 'Rooms', h);
}
function bar(label, v, max) { return '<div class="st"><span>' + label + '</span><i><b style="width:' + Math.round(25 + (v - 1) / (max - 1) * 75) + '%"></b></i></div>'; }
function shopWin() {
  var left = dailyAt - Date.now();
  var daily = left <= 0 ? '<button class="btn" data-wa="daily">Collect daily bonus (+100)</button>' :
    '<span class="dim">Next bonus in ' + Math.floor(left / 3600000) + 'h ' + Math.floor(left % 3600000 / 60000) + 'm</span>';
  openWin('shop', 'Cue Shop', '<div class="fr" style="justify-content:space-between"><b>Your points: <span style="color:var(--hi)">' + me.coins + '</span></b>' + daily + '</div>' +
    '<p class="dim" style="margin-bottom:8px">Earn points by playing online: +20 for a win, +5 for a loss. Better cues give a longer guide, more power and more spin.</p><div class="cues">' +
    P.CUES.map(function (c) {
      var owned = me.owned.indexOf(c.id) >= 0, eq = me.equipped === c.id, btn;
      if (eq) btn = '<button class="btn" disabled>In use</button>';
      else if (owned) btn = '<button class="btn" data-wa="equip" data-id="' + c.id + '">Use</button>';
      else btn = '<button class="btn" data-wa="buy" data-id="' + c.id + '"' + (me.coins < c.price ? ' disabled' : '') + '>Buy: ' + c.price + '</button>';
      return '<div class="cue' + (eq ? ' eq' : '') + '"><b>' + esc(c.name) + '</b><div class="cbar" style="background:linear-gradient(90deg,' + c.butt + ' 0 38%,' + c.ring + ' 38% 41%,' + c.shaft + ' 41% 95%,#f5f5f0 95% 98%,#3b82f6 98%)"></div>' +
        bar('Aim', c.aim, 1.8) + bar('Power', c.power, 1.15) + bar('Spin', c.spin, 1.5) + '<div style="margin-top:6px">' + btn + '</div></div>';
    }).join('') + '</div>');
}
function topTable(list) {
  return '<table class="t"><tr><th>#</th><th>Player</th><th>Rating</th><th>Score</th><th>Won</th><th>Played</th></tr>' + list.map(function (p, i) {
    return '<tr><td>' + (i + 1) + '</td><td>' + avatar(p.avatar) + ' <b data-prof="' + esc(p.username) + '">' + esc(p.username) + '</b></td><td class="stars">' + stars(p.score) + '</td><td>' + p.score + '</td><td>' + p.wins + '</td><td>' + (p.wins + p.losses) + '</td></tr>';
  }).join('') + '</table>';
}
function topWin() {
  openWin('top', 'Top 100 Players', 'Loading...');
  api('/api/top').then(function (d) { if (winKind === 'top') $('winB').innerHTML = topTable(d.players); }).catch(function (e) { if (winKind === 'top') $('winB').textContent = e.message; });
}
function historyWin() {
  openWin('history', 'Recent Games', 'Loading...');
  api('/api/history').then(function (d) {
    if (winKind !== 'history') return;
    $('winB').innerHTML = d.games.length ? '<table class="t"><tr><th>Date</th><th>Game</th><th>Opponent</th><th>Result</th><th>Room</th></tr>' + d.games.map(function (g) {
      return '<tr><td>' + new Date(g.date).toLocaleString() + '</td><td>' + (MODES[g.mode] || '8-Ball') + '</td><td><b data-prof="' + esc(g.opponent) + '">' + esc(g.opponent) + '</b></td><td class="' + (g.won ? 'won">Won' : 'lost">Lost') + '</td><td>' + (g.room || '-') + '</td></tr>';
    }).join('') + '</table>' : 'No online games yet.';
  }).catch(function (e) { if (winKind === 'history') $('winB').textContent = e.message; });
}
function optionsWin() {
  openWin('options', 'Options', '<div class="fr"><label>Sound effects:</label><input type="checkbox" id="o_sound"' + (settings.sound ? ' checked' : '') + '></div>' +
    '<div class="fr"><label>Fine aim speed:</label>' + sel('o_fine', settings.fine, [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]) + '</div>' +
    '<div class="fr"><label>Power pull distance:</label>' + sel('o_pull', settings.pull, [['short', 'Short'], ['normal', 'Normal'], ['long', 'Long']]) + '</div>' +
    '<p style="margin:10px 0 6px"><b>Your picture</b></p><div class="avs">' + AVATARS.map(function (a, i) { return '<button data-wa="avatar" data-id="' + i + '" class="' + (me.avatar === i ? 'on' : '') + '">' + a + '</button>'; }).join('') + '</div>' +
    '<p style="margin:12px 0 4px"><b>Change password</b></p><div class="fr"><label>Current:</label><input type="password" id="pwOld" style="width:150px"></div>' +
    '<div class="fr"><label>New:</label><input type="password" id="pwNew" style="width:150px"></div><div class="wbtns"><button class="btn" data-wa="pw">Change password</button></div>');
}
function helpHtml() {
  var ul = '<ul style="margin:4px 0 10px 18px">';
  return '<div style="max-width:560px;line-height:1.6"><b style="color:var(--hi)">Controls</b>' + ul +
    '<li>Aim: move the mouse over the table.</li><li>Shoot: hold the left mouse button, pull the mouse back, then let go. Further = harder. The bar on the left shows your power.</li>' +
    '<li>Cancel a shot: press Esc or right-click before letting go.</li><li>Lock aim: right-click or Space, then fine-tune with the mouse wheel or arrow keys (Shift = bigger steps).</li>' +
    '<li>Spin: click the white ball at the bottom left of the table (if the table allows spin).</li><li>Ball in hand: drag the white ball where you want it.</li></ul>' +
    '<b style="color:var(--hi)">Lobby</b>' + ul + '<li>New Game: open a table. Choose 8-Ball or 9-Ball, an online opponent or the computer, guide, spin, spectators and shot time.</li>' +
    '<li>Click a table showing "Click to play" to join, or a game in progress to watch.</li><li>Player buttons: <b>i</b> = info, <b>&#9650;</b> = watch their game, <b>&#8250;</b> = invite them to play.</li>' +
    '<li>Rooms: switch between Room - 1 and Room - 10.</li></ul><b style="color:var(--hi)">Rules</b>' + ul +
    '<li>8-Ball: pot your group (solids 1-7 or stripes 9-15), then the black 8. Potting the 8 early loses.</li><li>9-Ball: always hit the lowest numbered ball first. Pot the 9 legally to win.</li>' +
    '<li>Fouls (white potted, nothing hit, wrong ball first, no cushion after contact) give your opponent ball in hand.</li>' +
    '<li>Stars: 1 star below 50 score, 2 from 50, 3 from 200, 4 from 500, 5 from 1000. Win +10, loss -4. Games against the computer do not count.</li></ul></div>';
}
function openProfile(name) {
  openWin('prof', 'Player Info', 'Loading...');
  fetch('/api/profile/' + encodeURIComponent(name)).then(function (r) {
    return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'Player not found.'); return d.profile; });
  }).then(function (p) {
    if (winKind !== 'prof') return;
    var played = p.wins + p.losses, st = { online: 'Online', waiting: 'Online, waiting for a game', playing: 'Playing a game', offline: 'Offline' }[p.status] || 'Offline';
    $('winB').innerHTML = '<div class="prof"><div class="av">' + avatar(p.avatar) + '</div><b style="font-size:14px">' + esc(p.username) + '</b><div class="stars" style="font-size:16px">' + stars(p.score) + '</div>' +
      '<p class="dim">' + st + '<br>Registered: ' + fmtDate(p.created) + '</p><table class="t" style="margin-top:8px">' +
      '<tr><td>Overall Score</td><td><b>' + p.score + '</b></td></tr><tr><td>Games Played</td><td><b>' + played + '</b></td></tr><tr><td>Games Won</td><td><b>' + p.wins + '</b></td></tr>' +
      '<tr><td>Win rate</td><td><b>' + (played ? Math.round(p.wins / played * 100) + '%' : '-') + '</b></td></tr><tr><td>Good Game</td><td><b>' + p.goodGames + '</b></td></tr></table>' +
      '<div class="wbtns"><button class="btn" data-wa="copyprof" data-id="' + esc(p.username) + '">Copy profile link</button></div></div>';
  }).catch(function (e) { if (winKind === 'prof') $('winB').textContent = e.message; });
}
document.addEventListener('click', function (e) { var el = e.target.closest('[data-prof]'); if (el) openProfile(el.getAttribute('data-prof')); });
$('menuRow').addEventListener('click', function (e) {
  var b = e.target.closest('[data-w]'); if (!b || !me) return;
  var w = b.getAttribute('data-w');
  if (w === 'shop') shopWin(); else if (w === 'top') topWin(); else if (w === 'history') historyWin();
  else if (w === 'options') optionsWin(); else openWin('help', 'Help', helpHtml());
});
function fail(err) { toast(err.message, 'foul'); }
$('winB').addEventListener('click', function (e) {
  var b = e.target.closest('[data-wa]'); if (!b || b.disabled) return;
  var a = b.getAttribute('data-wa'), id = b.getAttribute('data-id');
  if (a === 'cancel') return closeWin();
  if (a === 'create') { var o = readForm(); o.bot = form.opp === 'online' ? '' : form.opp; closeWin(); return wsSend({ type: 'create', opts: o }); }
  if (a === 'send') {
    var o2 = readForm(), nm = b.getAttribute('data-name'); closeWin();
    if (wsSend({ type: 'invite', to: nm, opts: o2 })) toast('Invitation sent to ' + nm + '.', 'good');
    return;
  }
  if (a === 'accept') { closeWin(); return wsSend({ type: 'sit', table: Number(id) }); }
  if (a === 'room') return wsSend({ type: 'enter', room: Number(id) });
  if (a === 'buy') {
    var c = P.cueById(id);
    if (!confirm('Buy ' + c.name + ' for ' + c.price + ' points?')) return;
    return api('/api/buy', { cue: id }).then(function (d) { setMe(d.user); toast('You bought ' + c.name + '!', 'good'); shopWin(); }).catch(fail);
  }
  if (a === 'equip') return api('/api/equip', { cue: id }).then(function (d) { setMe(d.user); shopWin(); }).catch(fail);
  if (a === 'daily') return api('/api/daily', {}).then(function (d) { setMe(d.user); toast('Bonus collected!', 'good'); shopWin(); }).catch(fail);
  if (a === 'avatar') return api('/api/avatar', { avatar: Number(id) }).then(function (d) { setMe(d.user); optionsWin(); }).catch(fail);
  if (a === 'pw') {
    return api('/api/password', { oldPassword: $('pwOld').value, newPassword: $('pwNew').value })
      .then(function () { $('pwOld').value = ''; $('pwNew').value = ''; toast('Password changed.', 'good'); }).catch(fail);
  }
  if (a === 'copyprof') return copyText(location.origin + '/?u=' + encodeURIComponent(id));
  if (a === 'again') {
    if (G.match) { if (wsSend({ type: 'rematch', match: G.match })) { b.disabled = true; b.textContent = 'Waiting for opponent...'; } }
    else wsSend({ type: 'create', opts: G.opts });
    return;
  }
  if (a === 'gg') { if (G.match && wsSend({ type: 'gg', match: G.match })) { b.disabled = true; b.textContent = 'Good Game sent'; } return; }
  if (a === 'lobby') return leaveGameView();
});
$('winB').addEventListener('change', function (e) {
  var id = e.target.id;
  if (id === 'o_sound') settings.sound = e.target.checked;
  else if (id === 'o_fine') settings.fine = e.target.value;
  else if (id === 'o_pull') settings.pull = e.target.value;
  else return;
  saveSettings(); toast('Saved.', 'good', 1000);
});

/* ---------- Game ---------- */
function cueBall() { return G.st.balls[0]; }
function myTurn() { return !!G.st && G.you >= 0 && G.st.phase === 'play' && G.st.cur === G.you && !G.anim && !G.sent; }
function setLock(v) { aimLocked = v; $('lockTag').style.display = v ? 'block' : 'none'; }
function setPowerUI(p) { $('pwrFill').style.height = (p * 100) + '%'; }
function setSpin(x, y) { spin = { x: x, y: y }; $('spinDot').style.left = (50 + x * 50) + '%'; $('spinDot').style.top = (50 + y * 50) + '%'; }
function resetLocal() { power = 0; setPowerUI(0); setSpin(0, 0); dragging = null; charge = null; setLock(false); lastSent = ''; }
function leaveGameView() { closeWin(); G.st = null; G.anim = null; charge = null; dragging = null; show('sLobby'); renderLobby(); refreshMe(); }
function startGame(m) {
  G.st = m.state; G.you = m.you; G.players = m.players; G.opts = m.opts; G.table = m.table;
  G.anim = null; G.pendingOver = null; G.pots = []; G.sent = false; G.oppAim = null; G.match = 0; G.potCount = [0, 0];
  G.online = m.players.map(function (p) { return p.online; });
  G.deadline = Date.now() + m.turnEndsIn;
  var c = cueBall(); aim = Math.atan2(H / 2 - c.y, FOOT_X - c.x);
  closeWin(); $('gMsgs').innerHTML = '';
  $('spin').style.display = G.opts.spin ? 'block' : 'none';
  resetLocal(); show('sGame'); updateHUD(); renderGamePlayers();
  addChat('table', null, 'Table ' + m.table + ': ' + optsText(G.opts) + '.');
  if (G.you < 0) { addChat('table', null, 'You are watching ' + m.players[0].name + ' vs ' + m.players[1].name + '.'); hideHint(); return; }
  if (G.st.isBreak) toast(G.st.cur === G.you ? 'Your break! You can drag the white ball to move it.' : G.players[G.st.cur].name + ' breaks first.', 'good', 4000);
  if (!localStorage.getItem('pool_hint3')) showHint('Move the mouse to aim. Hold the left button, pull back, then let go to shoot.');
}
function renderGamePlayers() {
  if (!G.st) return;
  var t = null; lobby.tables.forEach(function (x) { if (x.id === G.table) t = x; });
  $('gPlayers').innerHTML = G.players.map(function (p, i) {
    return '<div class="prow"><div class="av">' + avatar(p.avatar) + '</div><div class="pinfo"><b' + (p.bot ? '' : ' data-prof="' + esc(p.name) + '"') + '>' + esc(p.name) + '</b>' +
      '<span class="stars">' + (p.bot ? '★★' : stars(scoreOf(p.name))) + '</span></div><span class="mon ' + (G.online[i] ? 'playing' : '') + '" title="' + (G.online[i] ? 'Connected' : 'Disconnected') + '"></span></div>';
  }).join('') + (t && t.watchers ? '<div class="dim" style="padding:4px 6px">' + t.watchers + ' watching</div>' : '');
}
function onShot(m) {
  G.anim = { frames: m.frames, events: m.events, start: performance.now(), ev: 0, t: 0, final: m.state, msg: m.msg, kind: m.kind, shooter: G.st.cur };
  G.deadline = Date.now() + m.turnEndsIn;
  G.oppAim = null; G.sent = false; power = 0; setPowerUI(0); setSpin(0, 0); charge = null; setLock(false);
}
function stepAnim() {
  var a = G.anim;
  a.t = (performance.now() - a.start) / 1000 * PFPS;
  while (a.ev < a.events.length && a.events[a.ev][0] <= a.t) {
    var e = a.events[a.ev++];
    if (e[1] === 'b') sfx.ball(e[2]);
    else if (e[1] === 'r') sfx.rail(e[2]);
    else if (e[1] === 'p') {
      sfx.pocket();
      var prev = a.frames[Math.max(0, e[0] - 1)], bi = e[2], pk = POCKETS[e[3]], n = G.st.balls[bi].n;
      if (n) { G.potCount[a.shooter]++; updateHUD(); }
      if (prev && prev[bi * 2] !== null) G.pots.push({ n: n, x: prev[bi * 2], y: prev[bi * 2 + 1], px: pk.x, py: pk.y, t: 0 });
    }
  }
  if (a.t >= a.frames.length - 1) {
    G.anim = null; G.st = a.final; lastSent = '';
    if (a.msg) toast(a.msg, a.kind);
    updateHUD();
    if (G.pendingOver) { var o = G.pendingOver; G.pendingOver = null; showOver(o); }
  }
}
function scoreFor(pi) {
  var g = G.st.groups[pi];
  if (G.st.mode === '8ball' && g) return 7 - P.remaining(G.st.balls, g);
  return G.potCount[pi];
}
function order() { return G.you >= 0 ? [G.you, 1 - G.you] : [0, 1]; }
function updateHUD() {
  if (!G.st) return;
  var ord = order();
  for (var k = 0; k < 2; k++) {
    var pi = ord[k], p = G.players[pi], el = $('gp' + k);
    if (!p) continue;
    el.classList.toggle('act', G.st.phase === 'play' && G.st.cur === pi);
    el.classList.toggle('off', G.online[pi] === false);
    el.querySelector('b').textContent = p.name + (pi === G.you ? ' (you)' : '');
    el.querySelector('.stars').textContent = p.bot ? '★★' : stars(scoreOf(p.name));
    var g = G.st.groups[pi], txt;
    if (G.online[pi] === false) txt = 'Disconnected';
    else if (G.st.mode === '9ball') txt = G.st.cur === pi ? 'Next ball: ' + P.lowest(G.st.balls) : '';
    else txt = !g ? (G.st.isBreak ? 'Break' : 'Open table') : P.remaining(G.st.balls, g) === 0 ? 'On the 8-ball' : (g === 'solids' ? 'Solids' : 'Stripes');
    el.querySelector('small').textContent = txt;
    $('sc' + k).textContent = scoreFor(pi);
  }
}
var lastT = '';
function updateTimer() {
  var live = G.st.phase === 'play' && !G.anim, left = 0;
  if (live) left = Math.min(G.opts.timer || 45, Math.max(0, Math.ceil((G.deadline - Date.now()) / 1000)));
  var ss = left % 60, txt = '00:0' + Math.floor(left / 60) + ':' + (ss < 10 ? '0' : '') + ss, key = txt + live + G.st.cur;
  if (key === lastT) return;
  lastT = key;
  var ord = order();
  $('tTxt').textContent = txt;
  $('arrL').classList.toggle('on', live && G.st.cur === ord[0]);
  $('arrR').classList.toggle('on', live && G.st.cur === ord[1]);
  $('gTime').classList.toggle('low', live && left <= 10);
}
function showOver(m) {
  var spec = G.you < 0, win = m.winner === G.you;
  G.match = m.match || 0;
  if (G.st) G.st.phase = 'over';
  charge = null; power = 0; setPowerUI(0); updateHUD(); updateTimer();
  var title = spec ? G.players[m.winner].name + ' wins!' : win ? 'You win!' : 'You lose';
  var rw = m.reward || { win: 20, loss: 5, scoreWin: 10, scoreLoss: 4 };
  var pts = spec ? '' : m.vsBot ? 'Practice game: no points or score.' : win ? '+' + rw.win + ' points, +' + rw.scoreWin + ' score' : '+' + rw.loss + ' points for playing, -' + rw.scoreLoss + ' score';
  var btns = '';
  if (!spec && m.vsBot) btns += '<button class="btn" data-wa="again" id="btnAgain">Play again</button>';
  if (!spec && G.match) btns += '<button class="btn" data-wa="again" id="btnAgain">Rematch</button><button class="btn" data-wa="gg">Good Game</button>';
  btns += '<button class="btn" data-wa="lobby">Back to lobby</button>';
  openWin('over', 'Game Over', '<div style="text-align:center;min-width:300px"><div style="font-size:40px">' + (spec || win ? '🏆' : '🎱') + '</div>' +
    '<h3 style="color:var(--hi);margin:4px 0">' + esc(title) + '</h3><p>' + esc(m.reason || '') + '</p><p class="dim">' + pts + '</p><div class="wbtns">' + btns + '</div></div>');
  if (win) sfx.win();
  refreshMe();
}
$('btnLobby').addEventListener('click', function () {
  if (!G.st) return leaveGameView();
  if (G.you < 0) { wsSend({ type: 'leave' }); return leaveGameView(); }
  if (G.st.phase !== 'play') return leaveGameView();
  if (confirm('Resign this game and go back to the lobby?')) wsSend({ type: 'leave' });
});
$('btnGLogout').addEventListener('click', function () {
  var playing = G.st && G.st.phase === 'play';
  if (playing && G.you >= 0 && !confirm('Logging out will resign this game. Continue?')) return;
  if (playing) wsSend({ type: 'leave' });
  setTimeout(logout, 300);
});
setInterval(function () {
  if (!myTurn() || !ws || ws.readyState !== 1) return;
  var c = cueBall(), key = aim.toFixed(3) + ',' + c.x.toFixed(1) + ',' + c.y.toFixed(1) + ',' + power.toFixed(2);
  if (key === lastSent) return;
  lastSent = key;
  ws.send(JSON.stringify({ type: 'aim', a: +aim.toFixed(4), x: +c.x.toFixed(1), y: +c.y.toFixed(1), p: +power.toFixed(2) }));
}, 100);
function shoot(p) {
  var c = cueBall();
  if (!wsSend({ type: 'shoot', angle: aim, power: p, spinX: spin.x, spinY: spin.y, cueX: c.x, cueY: c.y })) { power = 0; setPowerUI(0); return; }
  G.sent = true; sfx.cue(p); hideHint(); localStorage.setItem('pool_hint3', '1');
}

/* ---------- Drawing the table ---------- */
function rrc(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function paintTable(c) {
  c.save(); c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 30 * s * dpr; c.shadowOffsetY = 10 * s * dpr;
  rrc(c, -RAIL, -RAIL, W + 2 * RAIL, H + 2 * RAIL, 24);
  var wg = c.createLinearGradient(0, -RAIL, 0, H + RAIL);
  wg.addColorStop(0, '#7a2c10'); wg.addColorStop(0.5, '#43140a'); wg.addColorStop(1, '#7a2c10');
  c.fillStyle = wg; c.fill(); c.restore();
  c.save(); rrc(c, -RAIL, -RAIL, W + 2 * RAIL, H + 2 * RAIL, 24); c.clip();
  c.strokeStyle = 'rgba(0,0,0,.22)'; c.lineWidth = 1;
  for (var gy = -RAIL; gy < H + RAIL; gy += 6) { c.beginPath(); c.moveTo(-RAIL, gy); c.bezierCurveTo(W * 0.3, gy + 5, W * 0.7, gy - 5, W + RAIL, gy + 1); c.stroke(); }
  c.restore();
  rrc(c, -CW - 7, -CW - 7, W + 2 * CW + 14, H + 2 * CW + 14, 8); c.fillStyle = '#1e0802'; c.fill();
  var cg = c.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, W * 0.6);
  cg.addColorStop(0, '#24a656'); cg.addColorStop(0.6, '#178c43'); cg.addColorStop(1, '#0d6a31');
  c.fillStyle = cg; c.fillRect(-CW, -CW, W + 2 * CW, H + 2 * CW);
  c.strokeStyle = 'rgba(255,255,255,.035)'; c.lineWidth = 8;
  for (var k = 1; k <= 4; k++) { c.beginPath(); c.ellipse(W / 2, H / 2, 70 * k, 44 * k, 0, 0, Math.PI * 2); c.stroke(); }
  c.fillStyle = 'rgba(255,255,255,.07)'; c.beginPath(); c.arc(W / 2, H / 2 - 6, 26, 0, Math.PI * 2); c.fill();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = 'rgba(0,0,0,.2)'; c.font = 'bold 30px Arial'; c.fillText('8', W / 2, H / 2 - 5);
  c.fillStyle = 'rgba(255,255,255,.09)'; c.font = 'bold 15px Arial'; c.fillText(SITE_NAME, W / 2, H / 2 + 36);
  [[[CM, 0], [W / 2 - SM, 0], [W / 2 - SM + 5, -CW], [CM - CW * 0.9, -CW]],
   [[W / 2 + SM, 0], [W - CM, 0], [W - CM + CW * 0.9, -CW], [W / 2 + SM - 5, -CW]],
   [[CM, H], [W / 2 - SM, H], [W / 2 - SM + 5, H + CW], [CM - CW * 0.9, H + CW]],
   [[W / 2 + SM, H], [W - CM, H], [W - CM + CW * 0.9, H + CW], [W / 2 + SM - 5, H + CW]],
   [[0, CM], [0, H - CM], [-CW, H - CM + CW * 0.9], [-CW, CM - CW * 0.9]],
   [[W, CM], [W, H - CM], [W + CW, H - CM + CW * 0.9], [W + CW, CM - CW * 0.9]]].forEach(function (p) {
    c.beginPath(); c.moveTo(p[0][0], p[0][1]); for (var i = 1; i < 4; i++) c.lineTo(p[i][0], p[i][1]); c.closePath();
    c.fillStyle = '#10763a'; c.fill();
    c.beginPath(); c.moveTo(p[0][0], p[0][1]); c.lineTo(p[1][0], p[1][1]); c.strokeStyle = 'rgba(255,255,255,.2)'; c.lineWidth = 1.5; c.stroke();
  });
  POCKETS.forEach(function (p) {
    var g = c.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.r + 5);
    g.addColorStop(0, '#000'); g.addColorStop(0.8, '#060606'); g.addColorStop(1, '#2a1006');
    c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, p.r + 5, 0, Math.PI * 2); c.fill();
  });
  var mid = -(RAIL + CW + 7) / 2;
  c.fillStyle = '#efe2c4';
  function dot(x, y) { c.beginPath(); c.arc(x, y, 2.6, 0, Math.PI * 2); c.fill(); }
  for (var i = 1; i < 8; i++) { if (i === 4) continue; dot(W * i / 8, mid); dot(W * i / 8, H - mid); }
  for (var j = 1; j < 4; j++) { dot(mid, H * j / 4); dot(W - mid, H * j / 4); }
}
function drawBall(n, x, y, scale, alpha) {
  var r = R * scale;
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = (n === 0 || n > 8) ? '#f6f4ea' : COLORS[n]; ctx.fill();
  if (n > 8) { ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip(); ctx.fillStyle = COLORS[n - 8]; ctx.fillRect(-r, -r * 0.55, 2 * r, r * 1.1); ctx.restore(); }
  if (n > 0) {
    ctx.fillStyle = '#fbfaf3'; ctx.beginPath(); ctx.arc(0, 0, r * 0.47, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111'; ctx.font = 'bold ' + (r * (n > 9 ? 0.52 : 0.62)).toFixed(2) + 'px Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(n), 0, r * 0.04);
  }
  var g = ctx.createRadialGradient(-r * 0.38, -r * 0.42, r * 0.05, 0, 0, r);
  g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(0.25, 'rgba(255,255,255,.12)'); g.addColorStop(0.6, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.38)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function line(x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
function drawGuide(pos, ang, mul) {
  var c = pos[0], dx = Math.cos(ang), dy = Math.sin(ang), best = Infinity, hit = -1, i;
  for (i = 1; i < pos.length; i++) {
    var b = pos[i]; if (!b) continue;
    var fx = c.x - b.x, fy = c.y - b.y, bq = fx * dx + fy * dy, cc = fx * fx + fy * fy - 4 * R * R, disc = bq * bq - cc;
    if (disc < 0) continue;
    var t = -bq - Math.sqrt(disc);
    if (t > 0 && t < best) { best = t; hit = i; }
  }
  var tw = Infinity;
  if (dx > 0) tw = Math.min(tw, (W - R - c.x) / dx); if (dx < 0) tw = Math.min(tw, (R - c.x) / dx);
  if (dy > 0) tw = Math.min(tw, (H - R - c.y) / dy); if (dy < 0) tw = Math.min(tw, (R - c.y) / dy);
  ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,255,255,.85)';
  if (hit > 0 && best < tw) {
    var gx = c.x + dx * best, gy = c.y + dy * best, hb = pos[hit];
    line(c.x, c.y, gx, gy);
    ctx.beginPath(); ctx.arc(gx, gy, R, 0, Math.PI * 2); ctx.stroke();
    if (!P.isLegalTarget(G.st, G.st.balls[hit].n)) {
      ctx.strokeStyle = '#ff4d4d'; ctx.lineWidth = 2.2; var q = R * 0.55;
      line(gx - q, gy - q, gx + q, gy + q); line(gx + q, gy - q, gx - q, gy + q);
      return;
    }
    var nx = hb.x - gx, ny = hb.y - gy, nl = Math.sqrt(nx * nx + ny * ny) || 1; nx /= nl; ny /= nl;
    var cosc = dx * nx + dy * ny, len = (30 + 150 * cosc) * mul;
    line(hb.x, hb.y, hb.x + nx * len, hb.y + ny * len);
    var tx = dx - cosc * nx, ty = dy - cosc * ny;
    if (Math.sqrt(tx * tx + ty * ty) > 0.02) { ctx.strokeStyle = 'rgba(255,255,255,.45)'; line(gx, gy, gx + tx * 110 * mul, gy + ty * 110 * mul); }
  } else if (tw < Infinity) {
    var wx = c.x + dx * tw, wy = c.y + dy * tw;
    line(c.x, c.y, wx, wy);
    ctx.beginPath(); ctx.arc(wx, wy, R, 0, Math.PI * 2); ctx.stroke();
    var rx = dx, ry = dy;
    if (Math.abs(wx - R) < 0.5 || Math.abs(wx - (W - R)) < 0.5) rx = -rx;
    if (Math.abs(wy - R) < 0.5 || Math.abs(wy - (H - R)) < 0.5) ry = -ry;
    ctx.strokeStyle = 'rgba(255,255,255,.4)'; line(wx, wy, wx + rx * 70 * mul, wy + ry * 70 * mul);
  }
}
function drawCue(c, ang, pw, cd) {
  ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(ang);
  var L = 440, a0 = R + 6 + pw * 95;
  function w(t) { return 2.4 + t / L * 4.4; }
  function seg(t0, t1, fill) { ctx.beginPath(); ctx.moveTo(-(a0 + t0), -w(t0)); ctx.lineTo(-(a0 + t1), -w(t1)); ctx.lineTo(-(a0 + t1), w(t1)); ctx.lineTo(-(a0 + t0), w(t0)); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 8 * s * dpr; ctx.shadowOffsetX = 5 * s * dpr; ctx.shadowOffsetY = 7 * s * dpr;
  seg(0, L, cd.shaft); ctx.restore();
  seg(0, 3, '#3b82f6'); seg(3, 13, '#f5f5f0'); seg(13, 268, cd.shaft); seg(268, 276, cd.ring);
  seg(276, L, cd.butt); seg(330, 336, cd.ring); seg(L - 14, L, '#111');
  ctx.restore();
}
function positions() {
  var out = [], b = G.st.balls, i;
  if (G.anim) {
    var fr = G.anim.frames, t = G.anim.t, i0 = Math.min(Math.floor(t), fr.length - 1), i1 = Math.min(i0 + 1, fr.length - 1), f = t - Math.floor(t), A = fr[i0], B = fr[i1];
    for (i = 0; i < b.length; i++) {
      var ax = A[i * 2], ay = A[i * 2 + 1], bx = B[i * 2], by = B[i * 2 + 1];
      if (ax === null) out.push(null); else if (bx === null) out.push({ x: ax, y: ay }); else out.push({ x: ax + (bx - ax) * f, y: ay + (by - ay) * f });
    }
    return out;
  }
  for (i = 0; i < b.length; i++) out.push(b[i].potted ? null : { x: b[i].x, y: b[i].y });
  if (G.st.cur !== G.you && G.st.ballInHand && G.oppAim && out[0]) out[0] = { x: G.oppAim.x, y: G.oppAim.y };
  return out;
}
function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (bg) ctx.drawImage(bg, 0, 0);
  var k = dpr * s; ctx.setTransform(k, 0, 0, k, dpr * (ox + RAIL * s), dpr * (oy + RAIL * s));
  var pos = positions(), live = G.st.phase === 'play' && !G.anim, i;
  if (live && G.st.ballInHand && G.st.kitchenOnly) { ctx.fillStyle = 'rgba(255,255,255,.05)'; ctx.fillRect(0, 0, HEAD_X, H); }
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  for (i = 0; i < pos.length; i++) { if (!pos[i]) continue; ctx.beginPath(); ctx.ellipse(pos[i].x + 3, pos[i].y + 4, R, R * 0.9, 0, 0, Math.PI * 2); ctx.fill(); }
  for (i = 0; i < pos.length; i++) if (pos[i]) drawBall(G.st.balls[i].n, pos[i].x, pos[i].y, 1, 1);
  G.pots.forEach(function (p) { drawBall(p.n, p.x + (p.px - p.x) * p.t, p.y + (p.py - p.y) * p.t, 1 - 0.45 * p.t, 1 - p.t); });
  if (!live || !pos[0]) return;
  var mine = G.you >= 0 && G.st.cur === G.you;
  var ang = mine ? aim : (G.oppAim ? G.oppAim.a : null), pw = mine ? power : (G.oppAim ? (G.oppAim.p || 0) : 0);
  if (ang === null) return;
  if (myTurn() && G.st.ballInHand) {
    ctx.save(); ctx.setLineDash([4, 4]); ctx.lineDashOffset = -pulse * 20; ctx.strokeStyle = 'rgba(255,225,74,.9)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(pos[0].x, pos[0].y, R + 5 + Math.sin(pulse * 4) * 1.5, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  var cd = P.cueById(G.players[G.st.cur].cue);
  if (G.opts.guide) drawGuide(pos, ang, cd.aim);
  drawCue(pos[0], ang, pw, cd);
}
function resize() {
  var r = wrap.getBoundingClientRect(); if (!r.width || !r.height) return;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
  s = Math.min(r.width / (W + 2 * RAIL), r.height / (H + 2 * RAIL));
  ox = (r.width - (W + 2 * RAIL) * s) / 2; oy = (r.height - (H + 2 * RAIL) * s) / 2;
  bg = document.createElement('canvas'); bg.width = canvas.width; bg.height = canvas.height;
  var b = bg.getContext('2d'), k = dpr * s;
  b.setTransform(k, 0, 0, k, dpr * (ox + RAIL * s), dpr * (oy + RAIL * s));
  paintTable(b);
}

/* ---------- Mouse controls: aim, pull back and release ---------- */
function toWorld(e) { var r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - ox) / s - RAIL, y: (e.clientY - r.top - oy) / s - RAIL }; }
function setAim(w) { var c = cueBall(), dx = w.x - c.x, dy = w.y - c.y; if (dx * dx + dy * dy > R * R * 0.25) aim = Math.atan2(dy, dx); }
function nearCue(w) { var c = cueBall(); return Math.hypot(w.x - c.x, w.y - c.y) < R * 3; }
function moveCue(w) {
  var x = clamp(w.x, R, G.st.kitchenOnly ? HEAD_X : W - R), y = clamp(w.y, R, H - R);
  if (P.validCuePos(G.st.balls, x, y, G.st.kitchenOnly)) { var c = cueBall(); c.x = x; c.y = y; }
}
function cancelCharge(msg) { if (!charge) return; charge = null; power = 0; setPowerUI(0); if (msg) toast('Shot cancelled.', '', 1200); }
canvas.addEventListener('pointerdown', function (e) {
  unlockAudio();
  if (e.button !== 0 || !myTurn()) return;
  var w = toWorld(e);
  canvas.setPointerCapture(e.pointerId);
  if (G.st.ballInHand && nearCue(w)) { dragging = 'cue'; canvas.style.cursor = 'grabbing'; return; }
  if (!aimLocked) setAim(w);
  charge = { x: e.clientX, y: e.clientY }; power = 0; setPowerUI(0);
});
canvas.addEventListener('pointermove', function (e) {
  if (!myTurn()) return;
  var w = toWorld(e);
  if (dragging === 'cue') { moveCue(w); return; }
  if (charge) {
    var pull = -((e.clientX - charge.x) * Math.cos(aim) + (e.clientY - charge.y) * Math.sin(aim));
    power = clamp(pull / pullPx(), 0, 1); setPowerUI(power);
    return;
  }
  canvas.style.cursor = G.st.ballInHand && nearCue(w) ? 'grab' : 'crosshair';
  if (!aimLocked) setAim(w);
});
canvas.addEventListener('pointerup', function (e) {
  if (e.button !== 0) return;
  if (dragging) { dragging = null; canvas.style.cursor = 'crosshair'; return; }
  if (!charge) return;
  charge = null;
  if (power > 0.02 && myTurn()) shoot(power); else { power = 0; setPowerUI(0); }
});
canvas.addEventListener('pointercancel', function () { dragging = null; cancelCharge(false); });
canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); if (charge) return cancelCharge(true); if (myTurn()) setLock(!aimLocked); });
canvas.addEventListener('wheel', function (e) {
  if (!myTurn()) return;
  e.preventDefault(); setLock(true);
  aim += (e.deltaY > 0 ? 1 : -1) * fineStep() * (e.shiftKey ? 5 : 1);
}, { passive: false });
window.addEventListener('blur', function () { cancelCharge(false); dragging = null; });
var spinEl = $('spin');
function spinFrom(e) {
  var r = spinEl.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1, l = Math.hypot(x, y);
  if (l > 0.8) { x *= 0.8 / l; y *= 0.8 / l; }
  setSpin(x, y);
}
spinEl.addEventListener('pointerdown', function (e) { if (!myTurn()) return; spinEl.setPointerCapture(e.pointerId); spinDrag = true; spinFrom(e); });
spinEl.addEventListener('pointermove', function (e) { if (spinDrag) spinFrom(e); });
spinEl.addEventListener('pointerup', function () { spinDrag = false; });
spinEl.addEventListener('pointercancel', function () { spinDrag = false; });
spinEl.addEventListener('dblclick', function () { setSpin(0, 0); });
window.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && $('ov').classList.contains('show')) { winClose(); return; }
  if (!isShown('sGame') || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.key === 'Escape') { cancelCharge(true); return; }
  if (!myTurn()) return;
  var st = fineStep() * (e.shiftKey ? 5 : 1);
  if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { setLock(true); aim -= st; e.preventDefault(); }
  else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { setLock(true); aim += st; e.preventDefault(); }
  else if (e.key === ' ' || e.code === 'Space') { setLock(!aimLocked); e.preventDefault(); }
});

/* ---------- Main loop and start-up ---------- */
var last = performance.now();
function frame(t) {
  var dt = Math.min(0.05, (t - last) / 1000); last = t; soundBudget = 6; pulse += dt;
  if (G.st && isShown('sGame')) {
    if (G.anim) stepAnim();
    for (var i = G.pots.length - 1; i >= 0; i--) { G.pots[i].t += dt * 4; if (G.pots[i].t >= 1) G.pots.splice(i, 1); }
    updateTimer(); render();
  }
  requestAnimationFrame(frame);
}
document.querySelectorAll('.site').forEach(function (e) { e.textContent = SITE_NAME; });
document.title = SITE_NAME + ' - Play Online Pool';
var tc = document.createElement('canvas'); tc.width = 200; tc.height = 90; draw3D(tc, false);
document.documentElement.style.setProperty('--thumb', 'url(' + tc.toDataURL() + ')');
musicUI();
var params = new URLSearchParams(location.search), qRoom = Number(params.get('room')), qUser = params.get('u');
if (qRoom >= 1 && qRoom <= ROOMS) pendingRoom = qRoom;
if (qRoom || qUser) history.replaceState(null, '', location.pathname);
function startLogin() { show('sLogin'); renderHome(); if (pendingRoom) $('aErr').textContent = 'Log in or register to join your friend in Room - ' + pendingRoom + '.'; }
if (token) {
  api('/api/me').then(function (d) { setMe(d.user); afterLogin(); }).catch(function (e) {
    if (e.status === 401) { token = ''; localStorage.removeItem('pool_token'); }
    startLogin(); if (e.status !== 401) $('aErr').textContent = e.message;
  });
} else startLogin();
if (qUser) openProfile(qUser);
if (window.ResizeObserver) new ResizeObserver(resize).observe(wrap);
window.addEventListener('resize', function () { resize(); if (isShown('sLogin') && homeTab === 'home') renderHome(); });
requestAnimationFrame(frame);
})();
