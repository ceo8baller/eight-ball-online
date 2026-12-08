/* 8 Ball Pool Online - browser code: lobby, rooms, chat, profiles and the game table. */
(function () {
'use strict';
var $ = function (id) { return document.getElementById(id); };
var P = window.Pool;
var W = P.W, H = P.H, R = P.R, HEAD_X = P.HEAD_X, FOOT_X = P.FOOT_X, POCKETS = P.POCKETS;
var RAIL = 54, CW = 20, CM = 38, SM = 27, PFPS = P.PLAYBACK_FPS;
var COLORS = {1:'#f6c21a',2:'#1d4ed8',3:'#dc2626',4:'#6d28d9',5:'#f97316',6:'#15803d',7:'#7f1d1d',8:'#111111'};
var STAKES = [0, 50, 100, 250, 500], ROOMS = 10;
var AVATARS = ['🎱', '😎', '🦁', '🐯', '🦊', '🐼', '🐸', '🤖', '👑', '🔥', '⚡', '💎'];
var TILES = [
  { act: 'new', ic: '🎱', t: 'Start New Game', d: 'Open a table in this room and wait for an opponent', c: '#1e7d24' },
  { act: 'quick', ic: '⚡', t: 'Quick Play', d: 'Jump straight into the first free table', c: '#0f6b56' },
  { act: 'settings', ic: '🛠️', t: 'Game Settings', d: 'Sound, fine aim speed and power feel', c: '#6e4b1c' },
  { act: 'account', ic: '📝', t: 'Account', d: 'Choose your avatar and change your password', c: '#a3282b' },
  { act: 'history', ic: '📖', t: 'History', d: 'Your recently played games', c: '#4d6a13' },
  { act: 'inventory', ic: '🧰', t: 'Inventory', d: 'Your cues: pick which one to use', c: '#2f3fd0' },
  { act: 'store', ic: '🛒', t: 'Store', d: 'Spend your coins on better cues', c: '#7a2fa8' },
  { act: 'top', ic: '⭐', t: 'Top 100', d: 'The best players and high scores', c: '#b0621a' },
  { act: 'help', ic: '🛟', t: 'Help', d: 'Rules, controls and tips', c: '#14704a' }
];
var canvas = $('table'), ctx = canvas.getContext('2d'), wrap = $('wrap');

var token = localStorage.getItem('pool_token') || '', me = null, dailyAt = 0;
var ws = null, wsReady = false, wsWanted = false, retry = 0, kicked = false;
var counts = [], room = 0, lobby = { players: [], tables: [] }, leftTab = 'tables', view = 'tiles';
var myTable = null, pendingRoom = 0;
var settings = { sound: true, fine: 'normal', pull: 'normal' };
try {
  var saved = JSON.parse(localStorage.getItem('pool_settings') || '{}');
  Object.keys(saved).forEach(function (k) { settings[k] = saved[k]; });
} catch (e) {}
function saveSettings() { localStorage.setItem('pool_settings', JSON.stringify(settings)); }

var G = { st: null, you: 0, players: [], stake: 0, anim: null, pendingOver: null, deadline: 0,
  oppAim: null, online: [true, true], pots: [], sent: false, match: 0 };
var aim = 0, power = 0, spin = { x: 0, y: 0 }, lastSent = '';
var dragging = null, charge = null, aimLocked = false, spinDrag = false;
var s = 1, ox = 0, oy = 0, dpr = 1, pulse = 0;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function avatar(i) { return AVATARS[i] || AVATARS[0]; }
function fmtDate(d) { try { return new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } }
function fineStep() { return ({ slow: 0.001, normal: 0.0025, fast: 0.006 })[settings.fine] || 0.0025; }
function pullPx() { return ({ short: 120, normal: 200, long: 320 })[settings.pull] || 200; }

/* ---------- Sound ---------- */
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
  win: function () { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { soundBudget++; tone(f, 0.28, 0.18, 'triangle'); }, i * 130); }); }
};
function updateSoundBtn() { $('btnSound').innerHTML = settings.sound ? '&#128266;' : '&#128263;'; }

/* ---------- Screens, messages, modal ---------- */
var SCREENS = ['sAuth', 'sMain', 'sGame'];
function show(id) {
  SCREENS.forEach(function (x) { $(x).classList.toggle('show', x === id); });
  if (id === 'sGame') setTimeout(resize, 0);
}
function isShown(id) { return $(id).classList.contains('show'); }
var toastTimer = null;
function toast(text, kind, ms) {
  var t = $('gtoast'); t.textContent = text; t.className = 'show ' + (kind || '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.className = kind || ''; }, ms || 3200);
}
function showHint(t) { $('hint').textContent = t; $('hint').classList.remove('hide'); }
function hideHint() { $('hint').classList.add('hide'); }
function openModal(html) { $('modalBody').innerHTML = html; $('modal').classList.add('show'); }
function closeModal() { $('modal').classList.remove('show'); }
function copyText(t) {
  if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('Link copied! Paste it to your friend.', 'good'); }, function () { prompt('Copy this link:', t); });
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

/* ---------- Login ---------- */
var authMode = 'login';
$('authTabs').addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (!b) return;
  authMode = b.getAttribute('data-t');
  Array.prototype.forEach.call($('authTabs').children, function (x) { x.classList.toggle('on', x === b); });
  $('aBtn').textContent = authMode === 'login' ? 'Log in' : 'Create account';
  $('aPass').setAttribute('autocomplete', authMode === 'login' ? 'current-password' : 'new-password');
  $('aErr').textContent = '';
});
$('authForm').addEventListener('submit', function (e) {
  e.preventDefault(); unlockAudio();
  $('aBtn').disabled = true; $('aErr').textContent = '';
  api('/api/' + authMode, { username: $('aUser').value.trim(), password: $('aPass').value })
    .then(function (d) {
      token = d.token; localStorage.setItem('pool_token', token);
      $('aPass').value = ''; setMe(d.user); afterLogin();
    })
    .catch(function (err) { $('aErr').textContent = err.message; })
    .then(function () { $('aBtn').disabled = false; });
});
function afterLogin() { show('sMain'); renderAll(); connect(); }
function logout() {
  token = ''; localStorage.removeItem('pool_token'); sessionStorage.removeItem('pool_room');
  me = null; room = 0; wsWanted = false; if (ws) ws.close();
  $('conn').classList.remove('show'); show('sAuth');
}
$('btnLogout').addEventListener('click', logout);

/* ---------- Connection ---------- */
function connect() {
  wsWanted = true; kicked = false;
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  var sock = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws = sock;
  sock.onopen = function () {
    retry = 0;
    sock.send(JSON.stringify({ type: 'auth', token: token, room: Number(sessionStorage.getItem('pool_room')) || 0 }));
  };
  sock.onmessage = function (e) {
    if (ws !== sock) return;
    var m; try { m = JSON.parse(e.data); } catch (x) { return; }
    onMsg(m);
  };
  sock.onclose = function () {
    if (ws !== sock) return;
    wsReady = false; renderMe();
    if (wsWanted && !kicked) {
      $('conn').classList.add('show');
      setTimeout(connect, Math.min(10000, 1000 * Math.pow(1.6, retry++)));
    }
  };
}
function wsSend(m) {
  if (ws && ws.readyState === 1 && wsReady) { ws.send(JSON.stringify(m)); return true; }
  toast('Still connecting to the server. Try again in a moment.');
  return false;
}
setInterval(function () { if (ws && ws.readyState === 1) ws.send('{"type":"ping"}'); }, 45000);
function setRoom(r) {
  room = r;
  if (r) sessionStorage.setItem('pool_room', r); else sessionStorage.removeItem('pool_room');
}

function onMsg(m) {
  switch (m.type) {
    case 'authed':
      wsReady = true; $('conn').classList.remove('show');
      counts = m.counts || []; setRoom(m.room || 0);
      if (!m.inTable) {
        if (myTable) { myTable = null; if (view === 'waiting') view = 'tiles'; }
        if (isShown('sGame') && !$('over').classList.contains('show')) {
          if (G.you >= 0) toast('Your game has ended.');
          leaveGameView();
        }
      }
      renderAll();
      if (!m.room && pendingRoom) { var r = pendingRoom; pendingRoom = 0; wsSend({ type: 'enter', room: r }); }
      else pendingRoom = 0;
      break;
    case 'autherror': logout(); toast('Please log in again.'); break;
    case 'rooms': counts = m.counts; if (!room) renderLeft(); break;
    case 'entered':
      setRoom(m.room); leftTab = 'tables'; lobby = { players: [], tables: [] };
      $('lMsgs').innerHTML = '';
      addChat('lobby', null, 'Welcome to Room - ' + m.room + '. Be nice and have fun!');
      if (view === 'waiting') view = 'tiles';
      renderAll(); break;
    case 'exited': setRoom(0); lobby = { players: [], tables: [] }; renderAll(); break;
    case 'lobby':
      if (m.room !== room) break;
      lobby = m; renderLeft();
      var vc = $('vCount'); if (vc) vc.textContent = lobby.players.length + ' players here';
      break;
    case 'chat': addChat(m.scope, m.from, m.text); break;
    case 'error': G.sent = false; toast(m.error, 'foul', 4500); break;
    case 'waiting':
      myTable = { id: m.table, stake: m.stake }; view = 'waiting';
      if (isShown('sGame')) show('sMain');
      renderCenter(); break;
    case 'left':
      myTable = null;
      if (isShown('sGame')) leaveGameView();
      else if (view === 'waiting') { view = 'tiles'; renderCenter(); }
      refreshMe(); break;
    case 'kicked':
      kicked = true; wsWanted = false; show('sMain');
      toast('You opened the game somewhere else. Reload this page to play here.', 'foul', 9000);
      break;
    case 'start': myTable = null; if (view === 'waiting') view = 'tiles'; startGame(m); break;
    case 'aim': G.oppAim = m; break;
    case 'shot': onShot(m); break;
    case 'state':
      G.st = m.state; G.deadline = Date.now() + m.turnEndsIn; G.oppAim = null; G.sent = false;
      resetLocal(); updateHUD(); toast(m.msg, m.kind);
      break;
    case 'presence':
      if (G.you < 0) { G.online = m.online; updateHUD(); break; }
      var opp = 1 - G.you, was = G.online[opp];
      G.online = m.online; updateHUD();
      if (was && !m.online[opp]) toast('Your opponent lost connection. They have 60 seconds to come back.', 'foul', 5000);
      else if (!was && m.online[opp]) toast('Your opponent is back.', 'good');
      break;
    case 'over': if (G.anim) G.pendingOver = m; else showOver(m); break;
    case 'gg': toast(m.from + ' gave you a Good Game! 👍', 'good', 4000); refreshMe(); break;
  }
}

/* ---------- Chat ---------- */
function addChat(scope, from, text) {
  var box = scope === 'table' ? $('gMsgs') : $('lMsgs');
  var p = document.createElement('div');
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

/* ---------- Left panel: rooms, tables, players ---------- */
function renderAll() { renderLeft(); renderCenter(); renderMe(); }
function plHtml(p) { return '<span class="av">' + avatar(p.avatar) + '</span><span class="pl" data-prof="' + esc(p.name) + '">' + esc(p.name) + '</span>'; }
function tableHtml(t) {
  var mine = me && t.players.some(function (p) { return p.name === me.username; }), act;
  if (t.phase === 'waiting') act = mine ? '<span class="tag">Your table: waiting...</span>' : '<button class="sbtn" data-sit="' + t.id + '">Play</button>';
  else if (t.phase === 'playing') act = mine ? '<span class="tag">Your game</span>' : '<button class="sbtn alt" data-watch="' + t.id + '">Watch</button>';
  else act = '<span class="tag">Starting...</span>';
  return '<div class="tbl"><div class="tblhead"><b>Table ' + t.id + '</b><span class="stake">' + (t.stake ? '&#129689; ' + t.stake : 'Free') + '</span></div>' +
    '<div class="tblp">' + plHtml(t.players[0]) + '<span class="vs">vs</span>' + (t.players[1] ? plHtml(t.players[1]) : '<i>empty seat</i>') + '</div>' +
    '<div class="tblact">' + act + (t.watchers ? '<span class="wcount">&#128065; ' + t.watchers + ' watching</span>' : '') + '</div></div>';
}
function renderLeft() {
  var bar = $('leftBar'), list = $('leftList');
  if (!room) {
    bar.innerHTML = '<span>Public Rooms</span>';
    $('leftTabs').style.display = 'none'; $('legend').style.display = 'none';
    var h = '';
    for (var i = 1; i <= ROOMS; i++) {
      h += '<button class="item" data-room="' + i + '"><span class="star">&#9733;</span>Room - ' + i + '<span class="badge">' + (counts[i - 1] || 0) + '</span></button>';
    }
    list.innerHTML = h;
    return;
  }
  bar.innerHTML = '<button class="back" id="btnExitRoom" title="Back to all rooms">&#10094;</button><span>Room - ' + room + '</span>';
  $('leftTabs').style.display = 'flex';
  var tb = $('leftTabs').children;
  tb[0].textContent = 'Tables (' + lobby.tables.length + ')';
  tb[1].textContent = 'Players (' + lobby.players.length + ')';
  tb[0].classList.toggle('on', leftTab === 'tables');
  tb[1].classList.toggle('on', leftTab === 'players');
  $('legend').style.display = leftTab === 'players' ? 'flex' : 'none';
  if (leftTab === 'tables') {
    list.innerHTML = lobby.tables.length ? lobby.tables.map(tableHtml).join('') :
      '<div class="empty">No tables yet.<br>Click <b>Start New Game</b> to open one,<br>or <b>Quick Play</b> to jump in.</div>';
  } else {
    list.innerHTML = lobby.players.map(function (p) {
      return '<div class="prow"><span class="dot ' + p.status + '" title="' + p.status + '"></span>' + plHtml(p) + '<span class="sm">&#9733; ' + p.score + '</span></div>';
    }).join('');
  }
}
function findTable(id) { return lobby.tables.filter(function (t) { return t.id === id; })[0]; }
$('left').addEventListener('click', function (e) {
  var el;
  if ((el = e.target.closest('[data-room]'))) return wsSend({ type: 'enter', room: Number(el.getAttribute('data-room')) });
  if (e.target.closest('#btnExitRoom')) return wsSend({ type: 'exit' });
  if ((el = e.target.closest('[data-tab]'))) { leftTab = el.getAttribute('data-tab'); return renderLeft(); }
  if ((el = e.target.closest('[data-sit]'))) {
    var id = Number(el.getAttribute('data-sit')), t = findTable(id);
    if (t && t.stake && !confirm('Play for ' + t.stake + ' coins? The winner takes ' + (t.stake * 2) + '.')) return;
    return wsSend({ type: 'sit', table: id });
  }
  if ((el = e.target.closest('[data-watch]'))) return wsSend({ type: 'watch', table: Number(el.getAttribute('data-watch')) });
});
document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-prof]');
  if (el) openProfile(el.getAttribute('data-prof'));
});

/* ---------- Centre: tiles and pages ---------- */
function tilesHtml() {
  var head = room
    ? '<div class="vhead">Room - ' + room + '<span id="vCount">' + lobby.players.length + ' players here</span></div>'
    : '<div class="vhead">Welcome, ' + esc(me.username) + '!<span>Pick a room on the left to find opponents</span></div>';
  return head + '<div class="tiles">' + TILES.map(function (t) {
    return '<button class="tile" data-act="' + t.act + '" style="--c:' + t.c + '"><span class="ic">' + t.ic + '</span><b>' + t.t + '</b><span>' + t.d + '</span></button>';
  }).join('') + '</div>';
}
function subView(title, body) {
  return '<div class="subhead"><button data-act="home">&#10094; Back</button><h2>' + title + '</h2></div><div id="subBody">' + body + '</div>';
}
function waitingHtml() {
  var t = myTable || { id: '?', stake: 0 };
  return '<div class="waitbox"><div class="b8">&#127921;</div><h2>Table ' + t.id + ' is open</h2>' +
    '<p class="sub">' + (t.stake ? 'Stake: ' + t.stake + ' coins each. The winner takes ' + (t.stake * 2) + '.' : 'Friendly game: no coins at stake.') + '</p>' +
    '<p class="sub">Anyone in Room - ' + room + ' can see your table on the left and click <b>Play</b>. Send your friend the room link so they land in the same room.</p>' +
    '<button class="big" data-act="copyroom">Copy room link</button><button class="big alt" data-act="cancel">Close table</button>' +
    '<div class="pulse">Waiting for an opponent...</div></div>';
}
function stat(label, v, max) {
  var pct = Math.round(25 + (v - 1) / (max - 1) * 75);
  return '<div class="stat"><span>' + label + '</span><i><b style="width:' + pct + '%"></b></i></div>';
}
function cuesHtml(ownedOnly) {
  var list = P.CUES.filter(function (c) { return !ownedOnly || me.owned.indexOf(c.id) >= 0; });
  return '<div class="cuegrid">' + list.map(function (c) {
    var owned = me.owned.indexOf(c.id) >= 0, eq = me.equipped === c.id, btn;
    if (eq) btn = '<button class="big" disabled>In use</button>';
    else if (owned) btn = '<button class="big alt" data-act="equip" data-id="' + c.id + '">Use this cue</button>';
    else btn = '<button class="big" data-act="buy" data-id="' + c.id + '"' + (me.coins < c.price ? ' disabled' : '') + '>Buy for ' + c.price + ' coins</button>';
    return '<div class="cuecard' + (eq ? ' eq' : '') + '"><div class="cuename">' + esc(c.name) + (owned && !ownedOnly ? ' <span class="tag">Owned</span>' : '') + '</div>' +
      '<div class="cuebar" style="background:linear-gradient(90deg,' + c.butt + ' 0 38%,' + c.ring + ' 38% 41%,' + c.shaft + ' 41% 95%,#f5f5f0 95% 98%,#3b82f6 98%)"></div>' +
      stat('Aim', c.aim, 1.8) + stat('Power', c.power, 1.15) + stat('Spin', c.spin, 1.5) + btn + '</div>';
  }).join('') + '</div>';
}
function sel(id, val, opts) {
  return '<select id="' + id + '">' + opts.map(function (o) {
    return '<option value="' + o[0] + '"' + (o[0] === val ? ' selected' : '') + '>' + o[1] + '</option>';
  }).join('') + '</select>';
}
function settingsHtml() {
  return '<div class="form">' +
    '<label>Sound</label>' + sel('setSound', settings.sound ? 'on' : 'off', [['on', 'On'], ['off', 'Off']]) +
    '<label>Fine aim speed (mouse wheel and arrow keys)</label>' + sel('setFine', settings.fine, [['slow', 'Slow (most precise)'], ['normal', 'Normal'], ['fast', 'Fast']]) +
    '<label>Power pull distance</label>' + sel('setPull', settings.pull, [['short', 'Short: a small pull gives full power'], ['normal', 'Normal'], ['long', 'Long: more control over soft shots']]) +
    '<p class="tiny" style="margin-top:12px">Settings are saved on this computer.</p></div>';
}
function accountHtml() {
  return '<div class="form"><label>Your avatar</label><div class="avgrid">' + AVATARS.map(function (a, i) {
    return '<button data-act="avatar" data-a="' + i + '" class="' + (me.avatar === i ? 'on' : '') + '">' + a + '</button>';
  }).join('') + '</div>' +
    '<label>Change password</label><form id="pwForm"><input id="pwOld" type="password" placeholder="Current password" autocomplete="current-password">' +
    '<input id="pwNew" type="password" placeholder="New password (6+ characters)" autocomplete="new-password" style="margin-top:8px">' +
    '<button class="big" type="submit">Change password</button></form>' +
    '<p class="tiny" style="margin-top:12px">Registered: ' + fmtDate(me.created) + '</p></div>';
}
function helpHtml() {
  return '<div class="help">' +
    '<h3>Controls (mouse)</h3><ul>' +
    '<li><b>Aim:</b> move the mouse over the table.</li>' +
    '<li><b>Shoot:</b> hold the left mouse button, pull the mouse back (away from where you are aiming), then let go. The further you pull, the harder the shot. The bar on the left shows your power.</li>' +
    '<li><b>Cancel a shot:</b> while still holding the button, press Esc or right-click.</li>' +
    '<li><b>Lock aim:</b> right-click or press Space. Then use the <b>mouse wheel</b> or <b>arrow keys</b> to fine-tune (hold Shift for bigger steps). Using the wheel locks the aim automatically.</li>' +
    '<li><b>Spin:</b> click a spot on the white ball on the left. Top = follow, bottom = backspin, sides = side spin.</li>' +
    '<li><b>Ball in hand:</b> after a foul, drag the white ball wherever you want it.</li></ul>' +
    '<h3>Rules</h3><ul>' +
    '<li>After the break, the first ball you pot decides if you are solids (1 to 7) or stripes (9 to 15).</li>' +
    '<li>Keep shooting while you pot your own balls. Clear all 7, then pot the black 8-ball to win.</li>' +
    '<li>Pot the 8-ball early, or with a foul, and you lose.</li>' +
    '<li>Fouls: potting the white, hitting nothing, hitting the wrong ball first, or no ball touching a cushion after contact. Your opponent gets ball in hand.</li>' +
    '<li>You have 45 seconds per shot. If you lose connection you have 60 seconds to come back.</li></ul>' +
    '<h3>Rooms and tables</h3><ul>' +
    '<li>Pick a room on the left. Everyone in a room can see each other, chat, and see the open tables.</li>' +
    '<li><b>Start New Game</b> opens a table. Others click <b>Play</b> to sit down, or <b>Watch</b> to watch a game.</li>' +
    '<li>To play a friend, both join the same room (send them the room link).</li>' +
    '<li>Win: +10 Overall Score. Loss: -4. After a game you can give your opponent a <b>Good Game</b>.</li></ul></div>';
}
function renderCenter() {
  if (!me) return;
  $('chatBox').style.display = room ? 'flex' : 'none';
  $('chatHead').textContent = room ? 'Room - ' + room + ' chat' : '';
  var h;
  if (view === 'waiting') h = waitingHtml();
  else if (view === 'store') h = subView('Store', '<p class="sub">Spend your coins on better cues. Better cues give a longer aiming guide, more power and more spin.</p>' + cuesHtml(false));
  else if (view === 'inventory') h = subView('Inventory', '<p class="sub">Pick which cue you play with.</p>' + cuesHtml(true));
  else if (view === 'settings') h = subView('Game Settings', settingsHtml());
  else if (view === 'account') h = subView('Account', accountHtml());
  else if (view === 'help') h = subView('Help', helpHtml());
  else if (view === 'history') h = subView('History', '<p class="sub">Loading...</p>');
  else if (view === 'top') h = subView('Top 100', '<p class="sub">Loading...</p>');
  else { view = 'tiles'; h = tilesHtml(); }
  $('view').innerHTML = h;
  if (view === 'history') loadHistory();
  if (view === 'top') loadTop();
}
function openView(name) { view = name; renderCenter(); $('view').scrollTop = 0; }
function loadHistory() {
  api('/api/history').then(function (d) {
    if (view !== 'history') return;
    $('subBody').innerHTML = d.games.length
      ? '<table class="t"><tr><th>Date</th><th>Opponent</th><th>Result</th><th>Stake</th><th>Room</th></tr>' + d.games.map(function (g) {
        return '<tr><td>' + new Date(g.date).toLocaleString() + '</td><td><span class="pl" data-prof="' + esc(g.opponent) + '">' + esc(g.opponent) + '</span></td>' +
          '<td class="' + (g.won ? 'won">Won' : 'lost">Lost') + '</td><td>' + (g.stake || 'Free') + '</td><td>' + (g.room || '-') + '</td></tr>';
      }).join('') + '</table>'
      : '<p class="sub">No games yet. Go win some!</p>';
  }).catch(function (e) { if (view === 'history') $('subBody').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
}
function loadTop() {
  api('/api/top').then(function (d) {
    if (view !== 'top') return;
    $('subBody').innerHTML = '<table class="t"><tr><th>#</th><th>Player</th><th>Score</th><th>Good Game</th><th>Wins</th><th>Losses</th></tr>' +
      d.players.map(function (p, i) {
        return '<tr><td>' + (i + 1) + '</td><td>' + avatar(p.avatar) + ' <span class="pl" data-prof="' + esc(p.username) + '">' + esc(p.username) + '</span></td>' +
          '<td>' + p.score + '</td><td>' + p.good_games + '</td><td>' + p.wins + '</td><td>' + p.losses + '</td></tr>';
      }).join('') + '</table>';
  }).catch(function (e) { if (view === 'top') $('subBody').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
}
function quickPlay() {
  if (!room) return toast('Pick a room on the left first.');
  var t = lobby.tables.filter(function (x) { return x.phase === 'waiting' && x.stake === 0 && x.players[0].name !== me.username; })[0];
  if (t) wsSend({ type: 'sit', table: t.id }); else wsSend({ type: 'create', stake: 0 });
}
function openStakeModal() {
  openModal('<div class="card"><h2>Start a new game</h2><p class="sub">Choose the stake. Both players pay it and the winner takes the lot.</p><div class="stakegrid">' +
    STAKES.map(function (v) { return '<button class="big" data-stake="' + v + '"' + (me.coins < v ? ' disabled' : '') + '>' + (v ? v + ' coins' : 'Free game') + '</button>'; }).join('') +
    '</div><button class="big alt" data-close>Cancel</button></div>');
}
function buyCue(id) {
  var c = P.cueById(id);
  if (!confirm('Buy ' + c.name + ' for ' + c.price + ' coins?')) return;
  api('/api/buy', { cue: id }).then(function (d) { setMe(d.user); toast('You bought ' + c.name + '!', 'good'); })
    .catch(function (err) { toast(err.message, 'foul'); });
}
$('view').addEventListener('click', function (e) {
  var el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
  var a = el.getAttribute('data-act'), id = el.getAttribute('data-id');
  if (a === 'home') return openView('tiles');
  if (a === 'new') { if (!room) return toast('Pick a room on the left first.'); return openStakeModal(); }
  if (a === 'quick') return quickPlay();
  if (a === 'cancel') return wsSend({ type: 'leave' });
  if (a === 'copyroom') return copyText(location.origin + '/?room=' + room);
  if (a === 'buy') return buyCue(id);
  if (a === 'equip') return api('/api/equip', { cue: id }).then(function (d) { setMe(d.user); }).catch(function (err) { toast(err.message, 'foul'); });
  if (a === 'avatar') {
    return api('/api/avatar', { avatar: Number(el.getAttribute('data-a')) })
      .then(function (d) { setMe(d.user); renderCenter(); }).catch(function (err) { toast(err.message, 'foul'); });
  }
  openView(a);
});
$('view').addEventListener('change', function (e) {
  var id = e.target.id;
  if (id === 'setSound') { settings.sound = e.target.value === 'on'; updateSoundBtn(); unlockAudio(); }
  else if (id === 'setFine') settings.fine = e.target.value;
  else if (id === 'setPull') settings.pull = e.target.value;
  else return;
  saveSettings(); toast('Saved.', 'good', 1200);
});
$('view').addEventListener('submit', function (e) {
  if (e.target.id !== 'pwForm') return;
  e.preventDefault();
  api('/api/password', { oldPassword: $('pwOld').value, newPassword: $('pwNew').value })
    .then(function () { $('pwOld').value = ''; $('pwNew').value = ''; toast('Password changed.', 'good'); })
    .catch(function (err) { toast(err.message, 'foul'); });
});
$('modal').addEventListener('click', function (e) {
  if (e.target === $('modal') || e.target.closest('[data-close]')) return closeModal();
  var el = e.target.closest('[data-stake]');
  if (el && !el.disabled) { closeModal(); wsSend({ type: 'create', stake: Number(el.getAttribute('data-stake')) }); return; }
  el = e.target.closest('[data-copyprof]');
  if (el) copyText(location.origin + '/?u=' + encodeURIComponent(el.getAttribute('data-copyprof')));
});
$('btnRSettings').addEventListener('click', function () { if (me) openView('settings'); });

/* ---------- Right panel: my profile ---------- */
function setMe(u) {
  me = u; dailyAt = Date.now() + u.dailyInMs;
  renderMe();
  if (view === 'store' || view === 'inventory') renderCenter();
}
function renderMe() {
  if (!me) return;
  var games = me.wins + me.losses, rate = games ? Math.round(me.wins / games * 100) + '%' : '-';
  $('meBox').innerHTML =
    '<span class="dot ' + (wsReady ? '' : 'off') + '" title="' + (wsReady ? 'Online' : 'Connecting') + '"></span>' +
    '<div class="ava">' + avatar(me.avatar) + '</div>' +
    '<div class="mename">' + esc(me.username) + '</div>' +
    '<div class="zp"><span class="k">&#129689;</span><span class="l">Coins</span><b>' + me.coins + '</b></div>' +
    '<button class="prem" id="btnDaily"><span class="k">&#127873;</span><span><b>DAILY BONUS</b><small></small></span></button>' +
    '<div class="duo"><div class="s1"><span class="k">&#9733;</span><div><small>Overall Score</small><b>' + me.score + '</b></div></div>' +
    '<div class="s2"><span class="k">&#128077;</span><div><small>Good Game</small><b>' + me.goodGames + '</b></div></div></div>' +
    '<div class="stats"><div><span>Wins</span><b>' + me.wins + '</b></div><div><span>Losses</span><b>' + me.losses + '</b></div>' +
    '<div><span>Win rate</span><b>' + rate + '</b></div><div><span>Member since</span><b>' + fmtDate(me.created) + '</b></div></div>' +
    '<button class="sbtn alt wide" data-prof="' + esc(me.username) + '">View my public profile</button>';
  updateDaily();
}
function updateDaily() {
  var b = $('btnDaily'); if (!b) return;
  var left = dailyAt - Date.now(), sm = b.querySelector('small');
  if (left <= 0) { b.disabled = false; sm.textContent = 'Click to collect your free coins!'; }
  else {
    b.disabled = true;
    var h = Math.floor(left / 3600000), m = Math.floor((left % 3600000) / 60000);
    sm.textContent = 'Next bonus in ' + h + 'h ' + m + 'm';
  }
}
setInterval(updateDaily, 30000);
$('meBox').addEventListener('click', function (e) {
  if (!e.target.closest('#btnDaily')) return;
  api('/api/daily', {}).then(function (d) { setMe(d.user); toast('Bonus collected!', 'good'); })
    .catch(function (err) { toast(err.message, 'foul'); });
});

/* ---------- Public profile card ---------- */
function openProfile(name) {
  openModal('<div class="prof"><p style="padding:40px">Loading...</p></div>');
  fetch('/api/profile/' + encodeURIComponent(name)).then(function (r) {
    return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'Player not found.'); return d.profile; });
  }).then(function (p) {
    var st = { online: 'Online', waiting: 'Online: waiting for a game', playing: 'Playing a game', offline: 'Offline' }[p.status] || 'Offline';
    var games = p.wins + p.losses;
    openModal('<div class="prof"><span class="dot ' + p.status + '"></span><button class="x" data-close>&times;</button>' +
      '<div class="pava">' + avatar(p.avatar) + '</div><div class="pname">' + esc(p.username) + '</div>' +
      '<div class="preg">Registered: ' + fmtDate(p.created) + '<br>' + st + '</div>' +
      '<div class="pstat">&#127942; Player statistics</div>' +
      '<div class="duo"><div class="s1"><span class="k">&#9733;</span><div><small>Overall Score</small><b>' + p.score + '</b></div></div>' +
      '<div class="s2"><span class="k">&#128077;</span><div><small>Good Game</small><b>' + p.goodGames + '</b></div></div></div>' +
      '<div class="wl"><div><b>' + p.wins + '</b><span>Wins</span></div><div><b>' + p.losses + '</b><span>Losses</span></div>' +
      '<div><b>' + (games ? Math.round(p.wins / games * 100) + '%' : '-') + '</b><span>Win rate</span></div></div>' +
      '<div style="padding:0 16px 16px"><button class="big alt" style="background:#2f3fd0;color:#fff" data-copyprof="' + esc(p.username) + '">Copy profile link</button></div></div>');
  }).catch(function (e) {
    openModal('<div class="prof"><button class="x" data-close>&times;</button><p style="padding:40px">' + esc(e.message) + '</p></div>');
  });
}

/* ---------- Game ---------- */
function cueBall() { return G.st.balls[0]; }
function myTurn() { return !!G.st && G.you >= 0 && G.st.phase === 'play' && G.st.cur === G.you && !G.anim && !G.sent; }
function setLock(v) { aimLocked = v; $('lockTag').style.display = v ? 'block' : 'none'; }
function resetLocal() { power = 0; setPowerUI(0); setSpin(0, 0); dragging = null; charge = null; setLock(false); lastSent = ''; }
function leaveGameView() {
  $('over').classList.remove('show');
  G.st = null; G.anim = null; charge = null; dragging = null;
  view = 'tiles'; show('sMain'); renderAll(); refreshMe();
}
function startGame(m) {
  G.st = m.state; G.you = m.you; G.players = m.players; G.stake = m.stake;
  G.anim = null; G.pendingOver = null; G.pots = []; G.sent = false; G.oppAim = null; G.match = 0;
  G.online = m.players.map(function (p) { return p.online; });
  G.deadline = Date.now() + m.turnEndsIn;
  var c = cueBall(); aim = Math.atan2(H / 2 - c.y, FOOT_X - c.x);
  $('over').classList.remove('show'); closeModal();
  $('gMsgs').innerHTML = '';
  $('gHead').textContent = 'Table ' + m.table + ' chat';
  resetLocal(); show('sGame'); updateHUD();
  if (G.you < 0) {
    addChat('table', null, 'You are watching ' + m.players[0].name + ' vs ' + m.players[1].name + '.');
    toast('You are watching this game.');
    hideHint();
  } else {
    addChat('table', null, 'Game on! Good luck.');
    if (G.st.isBreak) toast(G.st.cur === G.you ? 'Your break! You can drag the white ball to move it.' : G.players[G.st.cur].name + ' breaks first.', 'good', 4000);
    if (!localStorage.getItem('pool_hint2')) showHint('Move the mouse to aim. Hold the left button, pull the mouse back, and let go to shoot.');
  }
}
function onShot(m) {
  G.anim = { frames: m.frames, events: m.events, start: performance.now(), ev: 0, t: 0, final: m.state, msg: m.msg, kind: m.kind };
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
      var prev = a.frames[Math.max(0, e[0] - 1)], bi = e[2], pk = POCKETS[e[3]];
      if (prev && prev[bi * 2] !== null) G.pots.push({ n: G.st.balls[bi].n, x: prev[bi * 2], y: prev[bi * 2 + 1], px: pk.x, py: pk.y, t: 0 });
    }
  }
  if (a.t >= a.frames.length - 1) {
    G.anim = null; G.st = a.final; lastSent = '';
    if (a.msg) toast(a.msg, a.kind);
    updateHUD();
    if (G.pendingOver) { var o = G.pendingOver; G.pendingOver = null; showOver(o); }
  }
}
function showOver(m) {
  var spectator = G.you < 0, win = m.winner === G.you;
  G.match = m.match || 0;
  $('overIcon').innerHTML = (spectator || win) ? '&#127942;' : '&#127921;';
  $('overTitle').textContent = spectator ? G.players[m.winner].name + ' wins!' : (win ? 'You win!' : 'You lose');
  $('overReason').textContent = m.reason || '';
  $('overCoins').textContent = spectator ? '' : m.pot ? (win ? '+' + m.pot + ' coins' : 'You lost ' + G.stake + ' coins') : 'Friendly game: no coins at stake';
  var gg = $('btnGG');
  gg.style.display = (!spectator && G.match) ? 'block' : 'none';
  gg.disabled = false;
  if (!spectator) gg.textContent = '👍 Give ' + G.players[1 - G.you].name + ' a Good Game';
  if (G.st) G.st.phase = 'over';
  charge = null; power = 0; setPowerUI(0);
  updateHUD(); $('over').classList.add('show');
  if (win) sfx.win();
  refreshMe();
}
$('btnGG').addEventListener('click', function () {
  if (!G.match) return;
  if (wsSend({ type: 'gg', match: G.match })) { $('btnGG').disabled = true; $('btnGG').textContent = 'Good Game sent 👍'; }
});
$('btnOverBack').addEventListener('click', leaveGameView);
$('btnLeave').addEventListener('click', function () {
  if (G.you < 0) { wsSend({ type: 'leave' }); leaveGameView(); return; }
  if (!G.st || G.st.phase !== 'play') { leaveGameView(); return; }
  if (confirm('Resign and leave? You will lose' + (G.stake ? ' your ' + G.stake + ' coins' : ' this game') + '.')) wsSend({ type: 'leave' });
});
$('btnSound').addEventListener('click', function () {
  unlockAudio(); settings.sound = !settings.sound; saveSettings(); updateSoundBtn();
});
function miniStyle(n) {
  if (n <= 8) return 'background:' + COLORS[n];
  return 'background:linear-gradient(#f5f5f0 0 26%,' + COLORS[n - 8] + ' 26% 74%,#f5f5f0 74%)';
}
function updateHUD() {
  if (!G.st) return;
  var order = G.you >= 0 ? [G.you, 1 - G.you] : [0, 1];
  for (var k = 0; k < 2; k++) {
    var pi = order[k], el = $('p' + k), p = G.players[pi];
    if (!p) continue;
    el.classList.toggle('active', G.st.phase === 'play' && G.st.cur === pi);
    el.classList.toggle('offline', G.online[pi] === false);
    el.querySelector('.avatar').textContent = avatar(p.avatar);
    el.querySelector('.pname').textContent = p.name + (pi === G.you ? ' (you)' : '');
    var g = G.st.groups[pi], left = g ? P.remaining(G.st.balls, g) : 7;
    el.querySelector('.pgroup').textContent = G.online[pi] === false ? 'Disconnected' :
      !g ? (G.st.isBreak ? 'Break' : 'Open table') : left === 0 ? 'On the 8-ball' : g;
    var html = '';
    if (g) {
      (g === 'solids' ? P.SOLIDS : P.STRIPES).forEach(function (n) {
        var b = G.st.balls.filter(function (x) { return x.n === n; })[0];
        html += '<span class="mb' + (b && b.potted ? ' gone' : '') + '" style="' + miniStyle(n) + '"></span>';
      });
      if (left === 0) html += '<span class="mb" style="' + miniStyle(8) + '"></span>';
    } else { for (var j = 0; j < 7; j++) html += '<span class="mb"></span>'; }
    el.querySelector('.balls').innerHTML = html;
  }
  $('pot').textContent = G.stake ? 'Pot: ' + (G.stake * 2) + ' coins' : 'Friendly';
}
var lastTimerText = '';
function updateTimer() {
  var el = $('timer'), txt = '';
  if (G.st.phase === 'play' && !G.anim) {
    var left = Math.min(45, Math.max(0, Math.ceil((G.deadline - Date.now()) / 1000)));
    txt = '0:' + (left < 10 ? '0' : '') + left;
    el.classList.toggle('low', left <= 10);
  }
  if (txt !== lastTimerText) { el.textContent = txt; lastTimerText = txt; }
}
// Send my aim (and how far I am pulling back) so the other player and watchers see it live
setInterval(function () {
  if (!myTurn() || !ws || ws.readyState !== 1) return;
  var c = cueBall(), key = aim.toFixed(3) + ',' + c.x.toFixed(1) + ',' + c.y.toFixed(1) + ',' + power.toFixed(2);
  if (key === lastSent) return;
  lastSent = key;
  ws.send(JSON.stringify({ type: 'aim', a: +aim.toFixed(4), x: +c.x.toFixed(1), y: +c.y.toFixed(1), p: +power.toFixed(2) }));
}, 100);
function shoot(p) {
  var c = cueBall();
  if (!wsSend({ type: 'shoot', angle: aim, power: p, spinX: spin.x, spinY: spin.y, cueX: c.x, cueY: c.y })) {
    power = 0; setPowerUI(0); return;
  }
  G.sent = true; sfx.cue(p); hideHint(); localStorage.setItem('pool_hint2', '1');
}

/* ---------- Drawing ---------- */
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function poly(pts) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); }
function drawTable() {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 40 * s * dpr; ctx.shadowOffsetY = 14 * s * dpr;
  rr(-RAIL, -RAIL, W + 2 * RAIL, H + 2 * RAIL, 30);
  var wg = ctx.createLinearGradient(0, -RAIL, 0, H + RAIL);
  wg.addColorStop(0, '#83491f'); wg.addColorStop(0.5, '#5a2e14'); wg.addColorStop(1, '#83491f');
  ctx.fillStyle = wg; ctx.fill(); ctx.restore();
  rr(-CW - 6, -CW - 6, W + 2 * CW + 12, H + 2 * CW + 12, 10); ctx.fillStyle = '#2a1408'; ctx.fill();
  var cg = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.62);
  cg.addColorStop(0, '#22a865'); cg.addColorStop(1, '#11743f');
  ctx.fillStyle = cg; ctx.fillRect(-CW, -CW, W + 2 * CW, H + 2 * CW);
  var cu = [
    [[CM, 0], [W / 2 - SM, 0], [W / 2 - SM + 5, -CW], [CM - CW * 0.9, -CW]],
    [[W / 2 + SM, 0], [W - CM, 0], [W - CM + CW * 0.9, -CW], [W / 2 + SM - 5, -CW]],
    [[CM, H], [W / 2 - SM, H], [W / 2 - SM + 5, H + CW], [CM - CW * 0.9, H + CW]],
    [[W / 2 + SM, H], [W - CM, H], [W - CM + CW * 0.9, H + CW], [W / 2 + SM - 5, H + CW]],
    [[0, CM], [0, H - CM], [-CW, H - CM + CW * 0.9], [-CW, CM - CW * 0.9]],
    [[W, CM], [W, H - CM], [W + CW, H - CM + CW * 0.9], [W + CW, CM - CW * 0.9]]];
  cu.forEach(function (c) {
    poly(c); ctx.fillStyle = '#0d6b3a'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(c[0][0], c[0][1]); ctx.lineTo(c[1][0], c[1][1]);
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1.5; ctx.stroke();
  });
  ctx.setLineDash([6, 8]); ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(HEAD_X, 0); ctx.lineTo(HEAD_X, H); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255,255,255,.25)';
  ctx.beginPath(); ctx.arc(FOOT_X, H / 2, 2.5, 0, Math.PI * 2); ctx.fill();
  POCKETS.forEach(function (p) {
    var pr = p.r + 4, g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, pr);
    g.addColorStop(0, '#000'); g.addColorStop(0.75, '#050505'); g.addColorStop(1, '#1d1d1d');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, pr, 0, Math.PI * 2); ctx.fill();
  });
  var mid = -(RAIL + CW + 6) / 2;
  ctx.fillStyle = '#f3e6c8';
  function dia(x, y) { ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + 3, y); ctx.lineTo(x, y + 4); ctx.lineTo(x - 3, y); ctx.closePath(); ctx.fill(); }
  for (var i = 1; i < 8; i++) { if (i === 4) continue; dia(W * i / 8, mid); dia(W * i / 8, H - mid); }
  for (var j = 1; j < 4; j++) { dia(mid, H * j / 4); dia(W - mid, H * j / 4); }
}
function drawBall(n, x, y, scale, alpha) {
  var r = R * scale;
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = (n === 0 || n > 8) ? '#f6f4ea' : COLORS[n]; ctx.fill();
  if (n > 8) {
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = COLORS[n - 8]; ctx.fillRect(-r, -r * 0.55, 2 * r, r * 1.1); ctx.restore();
  }
  if (n > 0) {
    ctx.fillStyle = '#fbfaf3'; ctx.beginPath(); ctx.arc(0, 0, r * 0.47, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111'; ctx.font = 'bold ' + (r * (n > 9 ? 0.52 : 0.62)).toFixed(2) + 'px Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(n), 0, r * 0.04);
  }
  var g = ctx.createRadialGradient(-r * 0.38, -r * 0.42, r * 0.05, 0, 0, r);
  g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(0.25, 'rgba(255,255,255,.12)');
  g.addColorStop(0.6, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.38)');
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
    if (Math.sqrt(tx * tx + ty * ty) > 0.02) {
      ctx.strokeStyle = 'rgba(255,255,255,.45)';
      line(gx, gy, gx + tx * 110 * mul, gy + ty * 110 * mul);
    }
  } else if (tw < Infinity) {
    var wx = c.x + dx * tw, wy = c.y + dy * tw;
    line(c.x, c.y, wx, wy);
    ctx.beginPath(); ctx.arc(wx, wy, R, 0, Math.PI * 2); ctx.stroke();
    var rx = dx, ry = dy;
    if (Math.abs(wx - R) < 0.5 || Math.abs(wx - (W - R)) < 0.5) rx = -rx;
    if (Math.abs(wy - R) < 0.5 || Math.abs(wy - (H - R)) < 0.5) ry = -ry;
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    line(wx, wy, wx + rx * 70 * mul, wy + ry * 70 * mul);
  }
}
function drawCue(c, ang, pw, cd) {
  ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(ang);
  var L = 440, a0 = R + 6 + pw * 95;
  function w(t) { return 2.4 + t / L * 4.4; }
  function seg(t0, t1, fill) {
    ctx.beginPath(); ctx.moveTo(-(a0 + t0), -w(t0)); ctx.lineTo(-(a0 + t1), -w(t1));
    ctx.lineTo(-(a0 + t1), w(t1)); ctx.lineTo(-(a0 + t0), w(t0)); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
  }
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 8 * s * dpr;
  ctx.shadowOffsetX = 5 * s * dpr; ctx.shadowOffsetY = 7 * s * dpr;
  seg(0, L, cd.shaft); ctx.restore();
  seg(0, 3, '#3b82f6'); seg(3, 13, '#f5f5f0'); seg(13, 268, cd.shaft); seg(268, 276, cd.ring);
  seg(276, L, cd.butt); seg(330, 336, cd.ring); seg(L - 14, L, '#111');
  ctx.restore();
}
function positions() {
  var out = [], b = G.st.balls, i;
  if (G.anim) {
    var fr = G.anim.frames, t = G.anim.t, i0 = Math.min(Math.floor(t), fr.length - 1);
    var i1 = Math.min(i0 + 1, fr.length - 1), f = t - Math.floor(t), A = fr[i0], B = fr[i1];
    for (i = 0; i < b.length; i++) {
      var ax = A[i * 2], ay = A[i * 2 + 1], bx = B[i * 2], by = B[i * 2 + 1];
      if (ax === null) out.push(null);
      else if (bx === null) out.push({ x: ax, y: ay });
      else out.push({ x: ax + (bx - ax) * f, y: ay + (by - ay) * f });
    }
    return out;
  }
  for (i = 0; i < b.length; i++) out.push(b[i].potted ? null : { x: b[i].x, y: b[i].y });
  if (G.st.cur !== G.you && G.st.ballInHand && G.oppAim && out[0]) out[0] = { x: G.oppAim.x, y: G.oppAim.y };
  return out;
}
function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
  var k = dpr * s; ctx.setTransform(k, 0, 0, k, dpr * (ox + RAIL * s), dpr * (oy + RAIL * s));
  drawTable();
  var pos = positions(), live = G.st.phase === 'play' && !G.anim, i;
  if (live && G.st.ballInHand && G.st.kitchenOnly) { ctx.fillStyle = 'rgba(255,255,255,.05)'; ctx.fillRect(0, 0, HEAD_X, H); }
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  for (i = 0; i < pos.length; i++) { if (!pos[i]) continue; ctx.beginPath(); ctx.ellipse(pos[i].x + 3, pos[i].y + 4, R, R * 0.9, 0, 0, Math.PI * 2); ctx.fill(); }
  for (i = 0; i < pos.length; i++) if (pos[i]) drawBall(G.st.balls[i].n, pos[i].x, pos[i].y, 1, 1);
  G.pots.forEach(function (p) { drawBall(p.n, p.x + (p.px - p.x) * p.t, p.y + (p.py - p.y) * p.t, 1 - 0.45 * p.t, 1 - p.t); });
  if (live && pos[0]) {
    var shooterIsMe = G.you >= 0 && G.st.cur === G.you;
    var ang = shooterIsMe ? aim : (G.oppAim ? G.oppAim.a : null);
    var pw = shooterIsMe ? power : (G.oppAim ? (G.oppAim.p || 0) : 0);
    if (ang !== null) {
      if (myTurn() && G.st.ballInHand) {
        ctx.save(); ctx.setLineDash([4, 4]); ctx.lineDashOffset = -pulse * 20;
        ctx.strokeStyle = 'rgba(255,210,63,.9)'; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(pos[0].x, pos[0].y, R + 5 + Math.sin(pulse * 4) * 1.5, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      var cd = P.cueById(G.players[G.st.cur].cue);
      drawGuide(pos, ang, cd.aim);
      drawCue(pos[0], ang, pw, cd);
    }
  }
}

/* ---------- Mouse controls: aim, pull back and release to shoot ---------- */
function resize() {
  var r = wrap.getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(r.width * dpr)); canvas.height = Math.max(1, Math.round(r.height * dpr));
  s = Math.min(r.width / (W + 2 * RAIL), r.height / (H + 2 * RAIL));
  ox = (r.width - (W + 2 * RAIL) * s) / 2; oy = (r.height - (H + 2 * RAIL) * s) / 2;
}
function setPowerUI(p) {
  $('powerCover').style.height = ((1 - p) * 100) + '%';
  $('powerPct').textContent = p > 0 ? Math.round(p * 100) + '%' : '';
}
function setSpin(x, y) { spin = { x: x, y: y }; $('spinDot').style.left = (50 + x * 50) + '%'; $('spinDot').style.top = (50 + y * 50) + '%'; }
function toWorld(e) { var r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - ox) / s - RAIL, y: (e.clientY - r.top - oy) / s - RAIL }; }
function setAim(w) { var c = cueBall(), dx = w.x - c.x, dy = w.y - c.y; if (dx * dx + dy * dy > R * R * 0.25) aim = Math.atan2(dy, dx); }
function nearCue(w) { var c = cueBall(); return Math.hypot(w.x - c.x, w.y - c.y) < R * 3; }
function moveCue(w) {
  var x = clamp(w.x, R, G.st.kitchenOnly ? HEAD_X : W - R), y = clamp(w.y, R, H - R);
  if (P.validCuePos(G.st.balls, x, y, G.st.kitchenOnly)) { var c = cueBall(); c.x = x; c.y = y; }
}
function cancelCharge(msg) {
  if (!charge) return;
  charge = null; power = 0; setPowerUI(0);
  if (msg) toast('Shot cancelled.', '', 1200);
}
canvas.addEventListener('pointerdown', function (e) {
  unlockAudio();
  if (e.button !== 0 || !myTurn()) return;
  var w = toWorld(e);
  canvas.setPointerCapture(e.pointerId);
  if (G.st.ballInHand && nearCue(w)) { dragging = 'cue'; canvas.style.cursor = 'grabbing'; return; }
  if (!aimLocked) setAim(w);
  charge = { x: e.clientX, y: e.clientY };
  power = 0; setPowerUI(0);
});
canvas.addEventListener('pointermove', function (e) {
  if (!myTurn()) return;
  var w = toWorld(e);
  if (dragging === 'cue') { moveCue(w); return; }
  if (charge) {
    // Power = how far the mouse has been pulled back, opposite to the aim direction
    var dx = e.clientX - charge.x, dy = e.clientY - charge.y;
    var pull = -(dx * Math.cos(aim) + dy * Math.sin(aim));
    power = clamp(pull / pullPx(), 0, 1); setPowerUI(power);
    return;
  }
  if (G.st.ballInHand && nearCue(w)) canvas.style.cursor = 'grab';
  else canvas.style.cursor = 'crosshair';
  if (!aimLocked) setAim(w);
});
canvas.addEventListener('pointerup', function (e) {
  if (e.button !== 0) return;
  if (dragging) { dragging = null; canvas.style.cursor = 'crosshair'; return; }
  if (!charge) return;
  charge = null;
  if (power > 0.02 && myTurn()) shoot(power);
  else { power = 0; setPowerUI(0); }
});
canvas.addEventListener('pointercancel', function () { dragging = null; cancelCharge(false); });
canvas.addEventListener('contextmenu', function (e) {
  e.preventDefault();
  if (charge) return cancelCharge(true);
  if (myTurn()) setLock(!aimLocked);
});
canvas.addEventListener('wheel', function (e) {
  if (!myTurn()) return;
  e.preventDefault();
  setLock(true);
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
  if (e.key === 'Escape' && $('modal').classList.contains('show')) { closeModal(); return; }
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
updateSoundBtn();
var params = new URLSearchParams(location.search);
var qRoom = Number(params.get('room')), qUser = params.get('u');
if (qRoom >= 1 && qRoom <= ROOMS) { pendingRoom = qRoom; sessionStorage.setItem('pool_room', qRoom); }
if (qRoom || qUser) history.replaceState(null, '', location.pathname);
if (pendingRoom) $('aSub').textContent = 'Log in or sign up to join your friend in Room - ' + pendingRoom + '.';
if (token) {
  api('/api/me').then(function (d) { setMe(d.user); afterLogin(); }).catch(function (e) {
    if (e.status === 401) { token = ''; localStorage.removeItem('pool_token'); }
    else $('aErr').textContent = e.message;
    show('sAuth');
  });
} else show('sAuth');
if (qUser) openProfile(qUser);
if (window.ResizeObserver) new ResizeObserver(resize).observe(wrap);
window.addEventListener('resize', resize);
requestAnimationFrame(frame);
})();
