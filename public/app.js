/* Online Pool - 8Baller-style browser code: home page, room lobby (+ Moderator Room and Tournament Room), room, live games (8-Ball, 9-Ball, Straight Pool, Snooker), chat, whispers, the Teams button and team tags. Staff tools are in the forum Mod MCP. */
(function () {
'use strict';
var $ = function (id) { return document.getElementById(id); };
var P = window.Pool, RK = window.Rank, SITE_NAME = RK.SITE;
var W = P.W, H = P.H, MODES = P.MODES;
var RAIL = 54, PFPS = P.PLAYBACK_FPS, ROOMS = 7, ROOM_MAX = 75, STAFF_ROOM = 8;
var TOUR_ROOM = 7; // the Tournament Room (the same number is in server.js)
var ZOOM = 0.95; // table size on screen: 1 fills the area, smaller is zoomed out
var MCP_URL = '/forum/mcp.php';
var ART = window.TableArt, COLORS = ART.COLORS, SNK = ART.SNK; // the table, balls and cue are drawn by table.js
var GEO, R, CW, HEAD_X, FOOT_X, POCKETS;
function setGeo(mode) {
  GEO = P.geo(mode); R = GEO.R; HEAD_X = GEO.HEAD_X; FOOT_X = GEO.FOOT_X; POCKETS = GEO.POCKETS;
  CW = GEO.snooker ? 15 : 20;
}
setGeo('8ball');
function roomName(r) { return r === STAFF_ROOM ? 'Moderator Room' : r === TOUR_ROOM ? 'Tournament Room' : 'Game Room ' + r; }

/* ---------- Room lobby screen (added to the page by this file) ---------- */
(function () {
  var css = document.createElement('style');
  css.textContent = '' +
    '.rmail{display:flex;align-items:center;gap:12px;margin:14px 16px 0;padding:8px 10px 8px 14px;border-left:3px solid #ffd54a;border-radius:4px;background:rgba(255,213,74,.1);color:#e9edff;font:13px/1.4 var(--sans)}.rmail .btn{margin-left:auto;flex:none}' +
    '.opw{display:grid;grid-template-columns:150px 1fr;width:660px;max-width:100%;margin:-12px -16px}' +
    '.opn{background:#060c3c;border-right:1px solid #3d5fe0;padding:10px 0;border-radius:0 0 0 4px}' +
    '.opn button{display:flex;align-items:center;gap:9px;width:100%;padding:10px 14px;border:none;border-left:3px solid transparent;background:none;color:#dfe6ff;font-weight:bold;font-size:12px;text-align:left}' +
    '.opn button:hover{background:rgba(255,255,255,.06)}' +
    '.opn button.on{background:linear-gradient(90deg,rgba(255,225,74,.2),transparent);border-left-color:#ffe14a;color:#ffe14a}' +
    '.opn .ic{width:18px;text-align:center;font-size:14px}' +
    '.opb{padding:14px 18px;height:470px;overflow:auto}' +
    '.oph{font:bold 18px Georgia,serif;color:#ffe14a;text-shadow:0 2px 0 #000}' +
    '.ops{color:#9fb0ee;font-size:11px;margin:2px 0 12px}' +
    '.oc{background:rgba(6,12,60,.7);border:1px solid #2a3fb0;border-radius:8px;padding:10px 12px;margin-bottom:10px;box-shadow:inset 0 1px 0 rgba(255,255,255,.06)}' +
    '.oc h4{margin:0 0 6px;font-size:11px;color:#9fb0ee;letter-spacing:.08em;text-transform:uppercase}' +
    '.orow{display:flex;align-items:center;gap:12px;padding:7px 0}.orow+.orow{border-top:1px solid rgba(93,124,245,.22)}' +
    '.orow .ol{flex:1;min-width:0}.orow .ol b{display:block;color:#fff}.orow .ol small{color:#9fb0ee;font-size:10px}' +
    '.seg{display:inline-flex;border:1px solid #5d7cf5;border-radius:14px;overflow:hidden;flex:none}' +
    '.seg button{border:none;background:#0b1660;color:#dfe6ff;padding:4px 12px;font-size:11px;font-weight:bold}' +
    '.seg button+button{border-left:1px solid #2a3fb0}.seg button:hover{background:#18299a}' +
    '.seg button.on{background:linear-gradient(#6a89ff,#2846d0);color:#fff;text-shadow:0 1px 0 #000}' +
    '.sw{position:relative;width:42px;height:22px;flex:none;cursor:pointer}.sw input{position:absolute;opacity:0;width:0;height:0}' +
    '.sw span{position:absolute;inset:0;background:#2a3060;border:1px solid #5d7cf5;border-radius:11px;transition:.15s}' +
    '.sw span:before{content:"";position:absolute;width:16px;height:16px;left:2px;top:2px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #000;transition:.15s}' +
    '.sw input:checked+span{background:#2fbf63;border-color:#7dff9a}.sw input:checked+span:before{transform:translateX(20px)}' +
    '.rng{display:flex;align-items:center;gap:8px;flex:none}.rng input{width:150px;padding:0;border:none;background:none;accent-color:#ffe14a}' +
    '.rng output{width:38px;text-align:right;font-weight:bold;color:#ffe14a}' +
    '.swc{display:flex;gap:8px;flex:none}.swc button{width:28px;height:28px;border-radius:50%;border:2px solid #5d7cf5;padding:0;box-shadow:inset 0 -4px 6px rgba(0,0,0,.4)}' +
    '.swc button.on{border-color:#ffe14a;box-shadow:0 0 8px #ffe14a,inset 0 -4px 6px rgba(0,0,0,.4)}' +
    '.opro{display:flex;gap:14px;align-items:center}.opro img{width:76px;height:76px;border-radius:50%;border:3px solid #ffe14a;box-shadow:0 0 14px rgba(255,225,74,.35);background:#060c3c}' +
    '.opro .nm{font:bold 18px Arial,Helvetica,sans-serif;color:#fff;word-break:break-word}.opro .meta{color:#9fb0ee;font-size:11px;margin-top:2px}' +
    '.opro .acts{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}.opro .acts a{color:#fff;text-decoration:none}' +
    '.ofl{display:flex;flex-direction:column;gap:3px;margin:6px 0}.ofl label{font-weight:bold;color:#dfe6ff;font-size:11px}.ofl input,.ofl select{width:100%;padding:6px 8px}' +
    '.ofl2{display:grid;grid-template-columns:1fr 1fr;gap:10px}' +
    '.onpv{display:grid;grid-template-columns:1fr 1fr;gap:8px}.onrow,.onchat{min-width:0;padding:8px 10px;border-radius:8px;background:rgba(0,0,0,.35);border:1px solid rgba(130,155,255,.25)}.onrow{display:flex;align-items:center;gap:10px}.onrow img{width:38px;height:38px;border-radius:9px}.onrow b{color:#fff;word-break:break-word}.onchat{display:flex;flex-wrap:wrap;align-items:center;word-break:break-word}.onchat b{color:#ffd54a}' +
    '.onin{display:block;width:100%;margin-top:8px;padding:9px 11px;font-size:16px}.onft{position:sticky;bottom:-14px;margin:0 -4px;padding:9px 4px;background:linear-gradient(180deg,rgba(13,24,112,0),#0d1870 30%)}' +
    '.oprev{display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:6px;background:rgba(0,0,0,.35);border:1px dashed #5d7cf5;margin:6px 0}' +
    '.oprev b{color:#fff;word-break:break-word}.oprev small{color:#9fb0ee}' +
    '.onote{color:#9fb0ee;font-size:10px;line-height:1.5}' +
    '.oft{display:flex;justify-content:flex-end;gap:8px;margin-top:8px;flex-wrap:wrap}' +
    '.oavt{margin:14px 0 7px;font-size:13px;font-weight:700;color:#ffe14a}' +
    '.oav{display:grid;grid-template-columns:repeat(6,1fr);gap:9px}' +
    '.oav button{position:relative;aspect-ratio:1;padding:0;border:2px solid #2a3fb0;border-radius:12px;background:#060c3c;overflow:hidden;transition:transform .1s,border-color .1s}' +
    '.oav button:hover{transform:scale(1.08);border-color:#8fa6ff;z-index:1}.oav img{width:100%;height:100%;display:block}' +
    '.oav button.on{border-color:#ffe14a;box-shadow:0 0 10px #ffe14a}' +
    '.oav button.on:after{content:"\\2713";position:absolute;right:3px;bottom:3px;width:16px;height:16px;border-radius:50%;background:#ffe14a;color:#000;font-size:11px;line-height:16px;text-align:center;font-weight:bold}' +
    '.omus{display:flex;align-items:center;gap:4px;flex:none}.omus select{width:120px;background:#0b1660;color:#fff;border-color:#5a78f0}' +
    '.oinfo{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px}' +
    '.oinfo div{background:rgba(0,0,0,.3);border:1px solid #2a3fb0;border-radius:6px;padding:6px;text-align:center}' +
    '.oinfo b{display:block;color:#ffe14a;font-size:15px}.oinfo small{color:#9fb0ee;font-size:10px}' +
    'body[data-chat=small] .msgs{font-size:11px}body[data-chat=large] .msgs{font-size:14px}body[data-chat=huge] .msgs{font-size:16px}' +
    '.wchip{display:none;align-items:center;gap:4px;flex:none;max-width:48%;padding:2px 3px 2px 8px;border-radius:10px;background:linear-gradient(#ff79d6,#b0308f);color:#fff;font-size:10px;font-weight:bold;white-space:nowrap;overflow:hidden;text-shadow:0 1px 0 #000}' +
    '.wchip.on{display:inline-flex}.wchip span{overflow:hidden;text-overflow:ellipsis}' +
    '.wchip button{width:16px;height:16px;flex:none;border:none;border-radius:50%;background:rgba(0,0,0,.35);color:#fff;font-size:9px;line-height:16px;padding:0}' +
    '.cin.whisp input{border-color:#ff79d6;box-shadow:0 0 6px rgba(255,121,214,.55)}' +
    '.msgs .wh{color:#ffc4ec;cursor:pointer;border-radius:3px}.msgs .wh .n{color:#ff79d6}.msgs .wh:hover{background:rgba(255,121,214,.1)}' +
    '.sq.wh{font-size:12px;line-height:17px}' +
    '.zbox{display:flex;align-items:center;gap:6px;flex:none}.zbox b{min-width:46px;text-align:center;color:#ffe14a}' +
    // Teams button: a yellow glow when something is waiting
    '.btn.tnew{box-shadow:0 0 8px #ffe14a;color:#ffe14a}' +
    // Team tags ([TAG] in front of a name) and the clickable team name in Player Info
    '.ttag{color:inherit;font-weight:bold}.msgs .ttag{color:#93a8f5}' + // the same colour as the name next to it
    '.prof .tlnk{cursor:pointer}.prof .tlnk:hover{color:#ffe14a;text-decoration:underline}' +
    // Your team name in your box on the right
    '.mtl{color:inherit;cursor:pointer}.mtl:hover{text-decoration:underline}' +
    // Staff tools are in the forum Mod MCP, so the in-game Staff buttons are hidden
    '#btnStaff,#rStaff{display:none!important}' +
    // These are in the menu at the top of the page. In full screen that menu is hidden, so the buttons come back.
    'body:not(.full) #menuRow,body:not(.full) #rMenu,body:not(.full) #btnGOpts{display:none}' +
    // The bar above the game is hidden: game size and full screen are in Options > Display
    '#xgbar{height:1px!important;min-height:0!important;padding:0!important;border:0!important;overflow:hidden!important;opacity:0!important;pointer-events:none!important}';
  document.head.appendChild(css);
  var sec = document.createElement('section');
  sec.id = 'sRooms'; sec.className = 'scr';
  sec.innerHTML = '<div class="pan tabp"><div class="tabs" id="rTabs">' + $('homeTabs').innerHTML + '</div></div>' +
    '<div class="pan musp"><div class="mh">Music</div><div class="mus"></div></div>' +
    '<div class="pan"><div class="ph" id="rT"></div>' +
    '<div class="rmail" id="rMail" style="display:none">There is no email on your account, so you could lose it if you forget your username or password. <button class="btn sm" id="btnAddMail">Add one</button></div>' +
    '<div class="rgrid scroll" id="rGrid"></div><div id="rBody" class="scroll" style="display:none"></div></div>' +
    '<div class="pan"><div class="me" id="rMe"></div>' +
    '<div class="brow small" id="rMenu"><button class="btn" data-w="top">Top 100</button><button class="btn" data-w="stats">My Stats</button>' +
    '<button class="btn" data-w="teams">Teams</button>' +
    '<button class="btn" data-w="options">Options</button><button class="btn" data-w="help">Help</button>' +
    '<button class="btn red" data-w="staff" id="rStaff" style="display:none">Staff</button></div>' +
    '<div class="brow"><button class="btn" id="btnRLogout">Logout</button></div>' +
    '<div class="scroll notes"><h4>Friendly Notice</h4><p>Anyone who is abusive to other players <b>can be banned</b>. Help us keep this a safe and fun place to play.</p>' +
    '<h4>New Players</h4><p>Pick a game room, then click <b>New Game</b>. You can play someone online, or practise against the computer.</p>' +
    '<h4>Having Trouble?</h4><p>Ask on the <a class="lnk" href="/forum/" target="_blank" rel="noopener">forum</a> or email <a class="lnk" href="mailto:admin@8ballers.org">admin@8ballers.org</a>.</p></div></div>';
  $('site').insertBefore(sec, $('ov'));
})();

var canvas = $('table'), ctx = canvas.getContext('2d'), wrap = $('wrap');
canvas.style.cursor = 'pointer'; // the white hand, all the time you are at a table
var token = localStorage.getItem('pool_token') || '', me = null;
var ws = null, wsReady = false, wsWanted = false, retry = 0, kicked = false;
var counts = [], room = 0, lobby = { players: [], tables: [] }, myTable = null, pendingRoom = 0;
var WT = null, lastWh = null; // whisper target, and the last person who whispered you
var teamSeen = -1, teamAt = 0; // how many team things were waiting last time we checked, and when
var TAGS = {}, tagsAt = 0; // team tags players have chosen to wear: { player number: { tag } }
var MYTEAM; // your team { id, name }, null if you are not in one, undefined while it is loading
function load(key, def) { try { var v = JSON.parse(localStorage.getItem(key) || '{}'); Object.keys(v).forEach(function (k) { if (k in def) def[k] = v[k]; }); } catch (e) {} return def; }
function save(key, v) { localStorage.setItem(key, JSON.stringify(v)); }
var DEFAULTS = { sound: true, chatsnd: true, vol: 80, mvol: 60, fine: 'normal', pull: 'normal', track: 0, cloth: 'green', chat: 'normal' };
var settings = load('pool_settings', Object.assign({}, DEFAULTS));
// Name, middle of the table, half way, corners, darkest (cushion shade). The true at the end is for every colour except green.
var CLOTHS = { green: ['Green', '#14704a', '#105a3a', '#0b341c', '#042a16'], blue: ['Blue', '#2368b8', '#1b5298', '#0d2b55', '#081f3f', true],
  red: ['Red', '#a82833', '#87202a', '#470e15', '#34090f', true], purple: ['Purple', '#6d3dab', '#563089', '#2c164a', '#210f39', true],
  teal: ['Teal', '#14827b', '#10685f', '#083a37', '#052a28', true], grey: ['Grey', '#66717c', '#525c66', '#2b3137', '#1f2429', true],
  black: ['Black', '#363b42', '#292d33', '#131518', '#0c0e10', true] };
function applyLook() { document.body.setAttribute('data-chat', settings.chat); }
applyLook();
var form = load('pool_form', { mode: '8ball', opp: 'online', guide: true, spin: true, spectators: true, timer: 35 });
var G = { st: null, you: 0, players: [], opts: {}, anim: null, pendingOver: null, deadline: 0, oppAim: null,
  online: [true, true], pots: [], sent: false, match: 0, table: 0, potCount: [0, 0] };
var aim = 0, power = 0, spin = { x: 0, y: 0 }, lastSent = '', dragging = null, charge = null, aimLocked = false, spinDrag = false;
// Smooth aiming: what is drawn glides towards the real aim and power, and the opponent's cue glides between updates
var aimDisp = 0, powDisp = 0, oppDisp = null, keyHeld = { l: 0, r: 0, shift: false };
var s = 1, ox = 0, oy = 0, dpr = 1, pulse = 0, bg = null;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function fmtDate(d) { try { return new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } }
// Players with no stars yet show nothing here. The stats page shows theirs in grey.
function starHtml(n) {
  if (!n) return '';
  return '<span class="stars" title="' + n + ' star' + (n > 1 ? 's' : '') + '">' + '★'.repeat(n) + '</span>';
}
function avImg(i, cls) { return '<img class="' + (cls === undefined ? 'av' : cls) + '" src="' + RK.avatarURL(i) + '" alt="">'; }
function tagHtml(role) { var r = RK.ROLES[role]; return r ? '<span class="tg ' + role + '">' + r.tag + '</span> ' : ''; }
// Team tags: only for player numbers, and only if the player chose to wear their tag
function teamTag(id) { var t = id != null && /^\d+$/.test(String(id)) ? TAGS[String(id)] : null; return t && t.tag ? String(t.tag) : ''; }
function teamTagHtml(id) { var t = teamTag(id); return t ? '<span class="ttag">[' + esc(t) + ']</span> ' : ''; }
function tagTxt(id) { var t = teamTag(id); return t ? '[' + t + '] ' : ''; }
// The staff tag is only shown when showTag is true (Player Info window). prof is the player number to open on click.
function nameHtml(name, role, prof, showTag) { return (showTag ? tagHtml(role) : '') + teamTagHtml(prof) + '<b class="un"' + (prof ? ' data-prof="' + esc(prof) + '"' : '') + '>' + esc(name) + '</b>'; }
function isStaff() { return !!me && (me.role === 'mod' || me.role === 'admin'); }
function fineStep() { return ({ slow: 0.001, normal: 0.0025, fast: 0.006 })[settings.fine] || 0.0025; }
function fineSpeed() { return ({ slow: 0.05, normal: 0.12, fast: 0.3 })[settings.fine] || 0.12; } // radians per second while an arrow key is held
// Seconds the mouse button is held for a full power shot (Options > Game > Power speed)
function fullSecs() { return ({ short: 0.6, normal: 0.9, long: 1.5 })[settings.pull] || 0.9; }
// Power after holding the button since time t0. The first moment gives nothing, so a quick click never shoots.
// It fills gently at first, which makes soft shots easy, and stays at full until the button is let go.
function holdPower(t0) { return Math.pow(clamp((performance.now() - t0 - 90) / 1000 / fullSecs(), 0, 1), 1.2); }
function optsText(o) { return MODES[o.mode] + ', ' + (o.guide ? 'guide on' : 'no guide') + ', spin ' + (o.spin ? 'on' : 'off') + ', ' + (o.spectators ? 'spectators allowed' : 'no spectators') + ', ' + o.timer + 's per shot'; }
function isSnooker() { return !!G.st && G.st.mode === 'snooker'; }
function isStraight() { return !!G.st && G.st.mode === 'straight'; }
function sel(id, val, opts) {
  return '<select id="' + id + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(val) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
}
function openPage(p) { window.open(p, '_blank'); }
function angDiff(a, b) { var d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }

/* ---------- Sound ---------- */
var actx = null, soundBudget = 6;
function unlockAudio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  if (actx && actx.state === 'suspended') actx.resume();
  readyTakes();
}
function tone(f, dur, vol, type, f2) {
  if (!settings.sound || !actx || soundBudget <= 0) return;
  vol = vol * clamp(Number(settings.vol), 0, 100) / 100;
  if (vol < 0.001) return;
  soundBudget--;
  var t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + dur + 0.03);
}
// The table sounds (sounds.js). They are fetched by themselves, so the game starts at once. Until they are here, or if the file is
// missing, the simple tones above are used.
var takes = {}, lastTake = {}, sndOut = null, hitBudget = 3;
(function () { var f = document.createElement('script'); f.src = '/sounds.js'; f.async = true; f.onload = readyTakes; document.head.appendChild(f); })();
function readyTakes() {
  if (!actx || !window.TableSounds || sndOut) return;
  sndOut = actx.createDynamicsCompressor(); // keeps a big break from getting too loud
  sndOut.threshold.value = -8; sndOut.ratio.value = 6; sndOut.attack.value = 0.001; sndOut.connect(actx.destination);
  Object.keys(window.TableSounds).forEach(function (k) {
    window.TableSounds[k].forEach(function (b) {
      var t = atob(b), d = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) d[i] = t.charCodeAt(i);
      actx.decodeAudioData(d.buffer, function (snd) { (takes[k] = takes[k] || []).push(snd); }, function () { /* the simple tones are used */ });
    });
  });
}
// speed: 1 = as recorded, lower = deeper and slower. low = cut off the sharp sounds above this. Returns false if the sound is not there yet.
function take(kind, vol, speed, low) {
  var l = takes[kind]; if (!l || !l.length) return false;
  vol = vol * clamp(Number(settings.vol), 0, 100) / 100;
  if (!settings.sound || !actx || vol < 0.001) return true;
  var n = Math.floor(Math.random() * l.length); if (n === lastTake[kind]) n = (n + 1) % l.length; lastTake[kind] = n;
  var s = actx.createBufferSource(), g = actx.createGain();
  s.buffer = l[n]; s.playbackRate.value = speed * (kind === 'chat' || kind === 'invite' ? 1 : 0.98 + Math.random() * 0.04); g.gain.value = vol; s.connect(g);
  if (low) { var f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low; g.connect(f); f.connect(sndOut); } else g.connect(sndOut);
  s.start(actx.currentTime + (kind === 'ball' && !low ? Math.random() * 0.012 : 0));
  return true;
}
var chatAt = 0;
// Browsers only allow sound after the first click or key press on the page
['pointerdown', 'keydown'].forEach(function (n) { document.addEventListener(n, unlockAudio, { once: true, capture: true }); });
// Hard hits are higher and quicker, soft ones are lower and slower
var sfx = {
  ball: function (v) {
    var p = Math.min(1, v / 1320); if (p < 0.03 || (takes.ball && hitBudget-- <= 0)) return; // only a few at once, or a break turns into a blur
    if (!take('ball', 0.98 * (0.10 + 0.75 * p), 0.36 + 0.64 * Math.pow(Math.min(1, p / 0.85), 0.75))) tone(1800 + Math.random() * 500, 0.045, Math.min(0.6, v / 2200), 'triangle', 900);
  },
  rail: function (v) {
    var p = Math.min(1, v / 1200); if (p < 0.05) return;
    if (!take('ball', 0.98 * (0.12 + 0.45 * p), 0.34 + 0.14 * p, 1200)) tone(150, 0.09, Math.min(0.4, v / 3000), 'sine', 70);
  },
  pocket: function () { if (!take('pocket', 0.5, 1)) tone(260, 0.22, 0.35, 'sine', 60); },
  drop: function () { if (!take('drop', 0.5, 1)) tone(140, 0.14, 0.22, 'sine', 55); }, // the ball landing at the bottom of the pocket
  cue: function (p) { if (!take('ball', 0.98 * (0.22 + 0.3 * p), 0.62 + 0.3 * p)) tone(1100, 0.04, 0.15 + 0.3 * p, 'triangle', 400); },
  ding: function () { tone(880, 0.25, 0.15, 'triangle'); },
  chat: function () { // a busy chat makes one sound a second at most
    var now = Date.now(); if (!settings.chatsnd || now - chatAt < 1000) return;
    chatAt = now; if (!take('chat', 1.5, 1)) sfx.ding();
  },
  invite: function () { if (!take('invite', 1.5, 1)) sfx.ding(); },
  win: function () { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { soundBudget++; tone(f, 0.28, 0.18, 'triangle'); }, i * 130); }); }
};

/* ---------- Music player ---------- */
var TRACKS = [
  { name: 'Lounge', bpm: 84, chords: [[220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 246.9, 293.7]] },
  { name: 'Smoky Bar', bpm: 70, chords: [[146.8, 174.6, 220], [130.8, 164.8, 196], [116.5, 146.8, 174.6], [130.8, 164.8, 196]] },
  { name: 'Night Club', bpm: 104, chords: [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]] }];
var music = { on: false, timer: null, step: 0 };
settings.track = clamp(Number(settings.track) || 0, 0, TRACKS.length - 1);
function note(f, t, d, type, vol) {
  vol = vol * clamp(Number(settings.mvol), 0, 100) / 100;
  if (vol < 0.0002) return;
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
function musHtml() {
  return '<select class="msel">' + TRACKS.map(function (t, i) { return '<option value="' + i + '"' + (i === settings.track ? ' selected' : '') + '>' + t.name + '</option>'; }).join('') + '</select>' +
    '<button class="mb" data-m="prev" title="Previous">&laquo;</button><button class="mb" data-m="stop" title="Stop">&#9632;</button>' +
    '<button class="mb' + (music.on ? ' on' : '') + '" data-m="play" title="Play">&#9654;</button><button class="mb" data-m="next" title="Next">&raquo;</button>';
}
document.querySelectorAll('.mus').forEach(function (el) { el.innerHTML = musHtml(); });
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-m]'); if (!b) return;
  var a = b.getAttribute('data-m'), n = TRACKS.length;
  if (a === 'stop') return musicStop();
  if (a === 'prev') settings.track = (settings.track + n - 1) % n;
  if (a === 'next') settings.track = (settings.track + 1) % n;
  save('pool_settings', settings); musicPlay();
});
document.addEventListener('change', function (e) {
  if (!e.target.classList.contains('msel')) return;
  settings.track = Number(e.target.value); save('pool_settings', settings); musicPlay();
});

/* ---------- Screens, messages and windows ---------- */
function show(id) {
  ['sLogin', 'sRooms', 'sLobby', 'sGame'].forEach(function (x) { $(x).classList.toggle('show', x === id); });
  if (id === 'sGame') setTimeout(resize, 0);
  if (id === 'sRooms') renderRooms();
}
function isShown(id) { return $(id).classList.contains('show'); }
function homeScreen() { return room ? 'sLobby' : 'sRooms'; }
var toastTimer = null;
function toast(text, kind, ms) {
  var t = $('toast'); t.textContent = text; t.className = 'show ' + (kind || '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.className = kind || ''; }, ms || 3200);
}
// Only messages that matter after a shot, such as who has solids or stripes, and who won. The scoreboard already shows whose turn
// it is and the score, so fouls, "goes again", "scores 5 (break 8)" and "Player's turn." are not shown while a game is being played.
function shotMsg(msg, kind) {
  if (kind === 'foul' && G.st && G.st.phase === 'play') return '';
  var t = String(msg || '');
  G.players.forEach(function (p) { if (p && p.name) t = t.split(p.name + "'s turn.").join('').split(p.name + ' goes again.').join(''); });
  t = t.replace(/^\s*\d+ to go\.\s*$/, '').replace(/^.* scores \d+ \(break \d+\)\. /, '');
  t = t.replace(/\s+/g, ' ').trim();
  if (/^On (a red|a colour|the \w+)\.?$/.test(t)) t = '';
  return t;
}
function showHint(t) { $('hint').textContent = t; $('hint').classList.remove('hide'); }
function hideHint() { $('hint').classList.add('hide'); }
var winKind = '';
function openWin(kind, title, html) { winKind = kind; $('winT').textContent = title; $('winB').innerHTML = html; $('ov').classList.add('show'); }
function closeWin() { $('ov').classList.remove('show'); winKind = ''; }
function winClose() { if (winKind === 'invwait') return uninvite(); if (winKind === 'invited') return decline(); closeWin(); }
$('winX').addEventListener('click', winClose);
function askCopy(t) { Ask.link(t).then(function (y) { if (y) toast('Link copied!', 'good'); }); }
function copyText(t) {
  if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('Link copied!', 'good'); }, function () { askCopy(t); });
  else askCopy(t);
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
function fail(err) { toast(err.message, 'foul'); }

/* ---------- Home page and login ---------- */
var homeTab = 'home';
/* The registration window (its boxes are in index.html) */
var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function openReg() {
  document.querySelector('#homeTabs [data-h="home"]').click();
  if (!$('gDay').options.length) {
    var o = '<option value="">Day</option>', y = new Date().getFullYear(), i;
    for (i = 1; i <= 31; i++) o += '<option>' + i + '</option>';
    $('gDay').innerHTML = o;
    $('gMonth').innerHTML = '<option value="">Month</option>' + MONTHS.map(function (m, k) { return '<option value="' + (k + 1) + '">' + m + '</option>'; }).join('');
    o = '<option value="">Year</option>'; for (i = y; i >= y - 100; i--) o += '<option>' + i + '</option>';
    $('gYear').innerHTML = o;
  }
  $('gErr').textContent = ''; $('reg').classList.add('show'); $('regForm').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); $('gUser').focus({ preventScroll: true });
}
function closeReg() { $('reg').classList.remove('show'); $('gPass').value = $('gPass2').value = ''; $('gErr').textContent = ''; }
$('lnkReg').addEventListener('click', openReg);
$('gX').addEventListener('click', closeReg); $('gCancel').addEventListener('click', closeReg);
$('reg').addEventListener('keydown', function (e) { if (e.key === 'Escape') closeReg(); });
// Catches slips like gmial.com, because nobody has to confirm their email. Gives the address they probably meant, or ''.
var MAIL_SLIPS = { 'gmail.com': 'gmial.com gmai.com gmal.com gamil.com gnail.com gmaill.com gmail.co gmail.con gmail.cm gmail.om googlemail.con', 'hotmail.com': 'hotmial.com hotmai.com hotmal.com hotmil.com hotmail.con hotmail.co',
  'outlook.com': 'outlok.com outloo.com outlook.con outlook.co', 'yahoo.com': 'yaho.com yahooo.com yahoo.con', 'icloud.com': 'iclod.com icoud.com icloud.con icloud.co', 'hotmail.co.uk': 'hotmail.couk hotmial.co.uk hotmail.co.ku', 'yahoo.co.uk': 'yahoo.couk yaho.co.uk' };
var mailAsked = '';
function mailSlip(v) {
  var i = v.lastIndexOf('@'), d = v.slice(i + 1).toLowerCase();
  if (i < 1) return '';
  for (var k in MAIL_SLIPS) if (MAIL_SLIPS[k].split(' ').indexOf(d) >= 0) return v.slice(0, i + 1) + k;
  return '';
}
$('gErr').addEventListener('click', function (e) {
  if (e.target.id !== 'aFix') return;
  $('gMail').value = e.target.getAttribute('data-v'); $('gErr').textContent = ''; $('gMail').focus();
});
$('lnkForgot').addEventListener('click', function () { location.href = '/reset'; });
function loggedIn(d) { token = d.token; localStorage.setItem('pool_token', token); $('aPass').value = ''; setMe(d.user); afterLogin(); }
$('authForm').addEventListener('submit', function (e) {
  e.preventDefault(); unlockAudio();
  $('aBtn').disabled = true; $('aErr').textContent = '';
  api('/api/login', { username: $('aUser').value.trim(), password: $('aPass').value }).then(loggedIn)
    .catch(function (err) { $('aErr').textContent = err.message; })
    .then(function () { $('aBtn').disabled = false; });
});
$('regForm').addEventListener('submit', function (e) {
  e.preventDefault(); unlockAudio();
  function no(text, id) { $('gErr').textContent = text; $(id).focus(); }
  var user = $('gUser').value.trim(), pw = $('gPass').value, mail = $('gMail').value.trim(), d = $('gDay').value, m = $('gMonth').value, y = $('gYear').value;
  if (!/^(?=.*[A-Za-z])[A-Za-z0-9_]{3,16}$/.test(user)) return no('Username: use 3 to 16 letters, numbers or _ with at least one letter.', 'gUser');
  if (pw.length < 8) return no('Your password must be at least 8 characters.', 'gPass');
  if (pw !== $('gPass2').value) return no('The two passwords do not match.', 'gPass2');
  if (!mail) return no('Type your e-mail address. It gets you back in if you forget your password.', 'gMail');
  var slip = mailSlip(mail);
  if (slip && mailAsked !== mail) { // asked once: pressing OK again keeps what they typed
    mailAsked = mail;
    $('gErr').innerHTML = 'Did you mean <button type="button" class="lnk" id="aFix" data-v="' + esc(slip) + '">' + esc(slip) + '</button>? If yours is right, press OK again.';
    return;
  }
  if (!d || !m || !y) return no('Choose your birth date.', !d ? 'gDay' : !m ? 'gMonth' : 'gYear');
  $('gOk').disabled = true; $('gErr').textContent = '';
  api('/api/signup', { username: user, nickname: $('gNick').value.trim(), password: pw, email: mail, gender: $('gSex').value, birth: y + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2) })
    .then(function (r) { closeReg(); $('regForm').reset(); loggedIn(r); })
    .catch(function (err) { $('gErr').textContent = err.message; })
    .then(function () { $('gOk').disabled = false; });
});
function draw3D(c, big) {
  var x = c.getContext('2d'), w = c.width, h = c.height;
  function poly(p, fill) { x.beginPath(); x.moveTo(p[0], p[1]); for (var i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.closePath(); x.fillStyle = fill; x.fill(); }
  function ball(bx, by, r, col) {
    x.fillStyle = col; x.beginPath(); x.arc(bx, by, r, 0, Math.PI * 2); x.fill();
    x.fillStyle = 'rgba(255,255,255,.6)'; x.beginPath(); x.arc(bx - r * 0.3, by - r * 0.35, r * 0.3, 0, Math.PI * 2); x.fill();
  }
  x.clearRect(0, 0, w, h);
  var cx = w / 2, tw = big ? Math.min(w * 0.62, h * 1.25) : w * 0.8, top = big ? h * 0.26 : h * 0.06;
  var depth = tw * 0.3, backW = tw * 0.62, apron = tw * 0.045, legH = big ? tw * 0.2 : tw * 0.15, legW = tw * 0.04, fy = top + depth;
  function leg(lx, ly) {
    x.fillStyle = '#4a1d06'; x.fillRect(lx - legW / 2, ly, legW, legH);
    x.fillStyle = '#6b2c0c'; x.beginPath(); x.ellipse(lx, ly + legH * 0.45, legW * 0.9, legH * 0.18, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#2c1004'; x.fillRect(lx - legW * 0.75, ly + legH - legW * 0.5, legW * 1.5, legW * 0.5);
  }
  if (big) { x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.ellipse(cx, fy + apron + legH, tw * 0.55, legH * 0.25, 0, 0, Math.PI * 2); x.fill(); }
  x.fillStyle = '#2c1004';
  [cx - backW / 2 + legW, cx + backW / 2 - legW * 2].forEach(function (lx) { x.fillRect(lx, top, legW * 0.8, depth + legH * 0.75); });
  var wood = x.createLinearGradient(0, top, 0, fy); wood.addColorStop(0, '#9a4c1a'); wood.addColorStop(1, '#5a240a');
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
function topTable(list) {
  return '<table class="topt"><tr><th><i></i>All Games</th><th>Games<br>Played</th><th>Games<br>Won</th></tr>' + list.map(function (p) {
    return '<tr><td><div class="tp">' + avImg(p.avatar) + '<div>' + nameHtml(p.name || p.username, p.role, p.id) + starHtml(p.stars) + '</div></div></td><td>' + (p.wins + p.losses) + '</td><td>' + p.wins + '</td></tr>';
  }).join('') + '</table>';
}
// Fills a tab page. box is the page, bar is its blue title bar, tab is which page to show.
function tabPage(box, bar, tab, still) {
  bar.style.display = tab === 'home' ? 'none' : '';
  box.classList.toggle('pic', tab === 'home');
  box.scrollTop = 0;
  if (tab === 'home') {
    box.innerHTML = '<button type="button" class="join">JOIN NOW!</button><div class="hstats"><span>USERS ONLINE</span><b data-st="online"></b><span>REGISTERED</span><b data-st="members"></b><span>GAMES PLAYED</span><b data-st="games"></b></div>';
    box.querySelector('.join').addEventListener('click', function () { if (me) setRoomTab('rooms'); else openReg(); });
    homeStats();
  } else if (tab === 'top') {
    bar.textContent = RK.SITE + ' Top Players - By Win Rating';
    box.innerHTML = '<div class="hpage">Loading...</div>';
    fetch('/api/top').then(function (r) { return r.json(); }).then(function (d) {
      if (!still()) return;
      var l = d.players || [];
      box.innerHTML = l.length ? '<div class="tops">' + topTable(l) + '</div>'
        : '<div class="hpage">Nobody is ranked yet. Play ' + d.minGames + ' games to be the first!</div>';
    }).catch(function () { if (still()) box.innerHTML = '<div class="hpage">The list could not be loaded. Please try again.</div>'; });
  } else {
    bar.textContent = RK.SITE + (tab === 'report' ? ' - Report a Player' : ' - Help');
    box.innerHTML = '<div class="hpage hp">' + (tab === 'report' ? HELP.chat() : HELP.play() + HELP.rules() + HELP.rank()) + '</div>';
  }
}
function markTabs(row, tab) { Array.prototype.forEach.call(row.children, function (x) { x.classList.toggle('on', x.getAttribute('data-h') === tab); }); }
function renderHome() {
  var t = homeTab;
  markTabs($('homeTabs'), t);
  tabPage($('homeBody'), $('homeT'), t, function () { return homeTab === t; });
}
// The same tabs after logging in. The room list is the first page.
var roomTab = 'rooms';
function tabState(t) { roomTab = t; markTabs($('rTabs'), t); $('sRooms').setAttribute('data-tab', t); }
function setRoomTab(t) {
  if (t === 'profile') return optionsWin('profile');
  tabState(t);
  var list = t === 'rooms';
  $('rGrid').style.display = list ? '' : 'none'; $('rBody').style.display = list ? 'none' : '';
  if (list) { $('rT').style.display = ''; renderRooms(); } else tabPage($('rBody'), $('rT'), t, function () { return roomTab === t; });
}
// How many players are online, registered players and games played, shown to visitors
var STATS = null;
function showStats() {
  if (!STATS) return;
  document.querySelectorAll('[data-st]').forEach(function (e) { e.textContent = Number(STATS[e.getAttribute('data-st')]).toLocaleString('en-GB'); });
  var o = STATS.online, m = STATS.members;
  $('hOnline').innerHTML = '<b>' + o.toLocaleString('en-GB') + '</b> player' + (o === 1 ? ' is' : 's are') + ' online and we have <b>' + m.toLocaleString('en-GB') + '</b> member' + (m === 1 ? '' : 's') + '. Come and join us!';
}
function homeStats() {
  showStats();
  fetch('/api/stats').then(function (r) { if (!r.ok) throw new Error('no stats'); return r.json(); }).then(function (d) { STATS = d; showStats(); }).catch(function () { /* shown next time */ });
}
setInterval(function () { if (isShown('sLogin') && !document.hidden) homeStats(); }, 30000);
$('hReport').addEventListener('click', function () { homeTab = 'report'; renderHome(); });
$('homeTabs').addEventListener('click', function (e) {
  var b = e.target.closest('[data-h]'), t = b && b.getAttribute('data-h'); if (!t) return;
  closeReg(); homeTab = t; renderHome();
});
$('rTabs').addEventListener('click', function (e) {
  var b = e.target.closest('[data-h]'), t = b && b.getAttribute('data-h'); if (!t) return;
  setRoomTab(t);
});
function afterLogin() { roomTab = 'rooms'; show('sRooms'); setRoomTab('rooms'); renderLobby(); connect(); teamPing(); loadTags(); loadMail(); }
function logout(msg) {
  token = ''; localStorage.removeItem('pool_token'); me = null; room = 0; myTable = null; G.st = null;
  lastWh = null; setWhisper(null);
  teamSeen = -1; teamAt = 0; teamBadge(0); MYTEAM = undefined; MAIL = null;
  wsWanted = false; if (ws) ws.close();
  Ask.close(); closeWin(); $('conn').classList.remove('show'); show('sLogin'); renderHome();
  if (msg) $('aErr').textContent = msg;
}
$('btnLogout').addEventListener('click', function () { logout(); });
$('btnRLogout').addEventListener('click', function () { logout(); });

/* ---------- Room lobby ---------- */
// The pictures of the tables (rooms.js) are needed in the room list and in the lobby
(function () { var pics = document.createElement('script'); pics.src = '/rooms.js'; document.head.appendChild(pics); })();
function roomCard(id, name, line1, line2, pic, off, last) {
  return '<button type="button" class="rcard' + (last ? ' last' : '') + '" data-pick="' + id + '"' + (off ? ' disabled' : '') + (last ? ' title="You were here last time"' : '') + '><b>' + name + '</b><span>' + line1 + '</span><span>' + line2 +
    '</span><i style="--pic:var(--t-' + pic + ')"></i></button>';
}
function renderRooms() {
  if (!$('rGrid')) return;
  var total = 0, last = Number(localStorage.getItem('pool_lastroom')) || 0, h = '', staffer = isStaff();
  for (var i = 1; i <= ROOMS; i++) {
    var n = counts[i - 1] || 0, full = n >= ROOM_MAX, tour = i === TOUR_ROOM;
    total += n;
    h += roomCard(i, roomName(i), 'Users Online: ' + n, full ? 'Room Full' : 'Room Limit: ' + ROOM_MAX, tour ? 'gold' : 'room', full && !staffer, i === last);
  }
  if (staffer) {
    var mn = counts[STAFF_ROOM - 1] || 0;
    total += mn;
    h += roomCard(STAFF_ROOM, 'Moderators only', 'Users Online: ' + mn, 'Staff room', 'black', false, STAFF_ROOM === last);
  }
  $('rGrid').innerHTML = h;
  if (roomTab === 'rooms') $('rT').innerHTML = esc(RK.SITE) + ' - Pool &amp; Snooker Game Rooms<span class="r">' + total + ' online</span>';
}
$('rGrid').addEventListener('click', function (e) {
  var c = e.target.closest('[data-pick]'); if (!c) return;
  var r = Number(c.getAttribute('data-pick'));
  unlockAudio();
  if (!r) return toast('That room is full. Please pick another one.', 'foul');
  wsSend({ type: 'enter', room: r });
});
function goRooms() {
  if (myTable) wsSend({ type: 'leave' });
  wsSend({ type: 'exit' });
}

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
        if (isShown('sGame') && !G.over) { if (G.you >= 0) toast('Your game has ended.'); leaveGameView(); }
      }
      if (!m.room) {
        var r = pendingRoom > 0 && pendingRoom <= STAFF_ROOM ? pendingRoom : 0;
        pendingRoom = 0;
        if (!isShown('sGame')) show('sRooms');
        if (r) wsSend({ type: 'enter', room: r });
      } else if (isShown('sRooms')) show('sLobby');
      renderLobby(); renderRooms(); break;
    case 'autherror': logout('Please log in again.'); break;
    case 'removed': kicked = true; logout(m.text); break;
    case 'notice': toast(m.text, m.kind, 6000); addChat('lobby', { sys: true, text: m.text }); break;
    case 'refresh': toast(m.text, 'good', 5000); refreshMe(); break;
    case 'rooms': counts = m.counts; renderRooms(); break;
    case 'entered':
      room = m.room; localStorage.setItem('pool_lastroom', m.room); lobby = { players: [], tables: [] };
      $('lMsgs').innerHTML = '';
      setRoomTab('rooms'); // the page to come back to
      if (!isShown('sGame')) show('sLobby');
      renderLobby();
      if (Date.now() - tagsAt > 30000) loadTags();
      break;
    case 'exited':
      room = 0; myTable = null; lobby = { players: [], tables: [] }; $('lMsgs').innerHTML = '';
      if (!isShown('sGame')) show('sRooms');
      renderLobby(); break;
    case 'lobby':
      if (m.room !== room) break;
      lobby = m; renderPlayers(); renderTables();
      if (isShown('sGame')) renderGamePlayers();
      break;
    case 'history':
      $('lMsgs').innerHTML = '';
      if (m.motd) addChat('lobby', { sys: true, text: m.motd }); // the message of the day from the Mod MCP, if staff wrote one
      m.msgs.forEach(function (x) { addChat('lobby', x); });
      break;
    case 'clearchat':
      $('lMsgs').innerHTML = '';
      addChat('lobby', { sys: true, text: 'Chat was cleared by ' + m.by + '.' });
      break;
    case 'chat':
      if (m.scope === 'all') { addChat('lobby', m); addChat('table', m); toast('Announcement: ' + m.text, 'good', 7000); }
      else {
        addChat(m.scope === 'table' ? 'table' : 'lobby', m);
        // A sound for other people's messages, in the chat box that is on the screen, but not for players you muted
        if (me && m.fromId !== me.id && isShown(m.scope === 'table' ? 'sGame' : 'sLobby') && (RK.ROLES[m.role] || !hushed(m.fromId))) sfx.chat();
      }
      break;
    case 'whisper':
      if (m.dir === 'in' && hushed(m.fromId)) break;
      if (m.dir === 'in') { lastWh = { id: m.fromId, name: m.from }; sfx.chat(); }
      var wm = { wh: m.dir, fromId: m.fromId, from: m.from, toId: m.toId, to: m.to, text: m.text };
      addChat('lobby', wm); addChat('table', wm);
      break;
    case 'error': if (winKind === 'invwait') closeWin(); G.sent = false; toast(m.error, 'foul', 4500); break;
    case 'waiting': myTable = { id: m.table, opts: m.opts, inv: winKind === 'invwait' }; if (isShown('sGame')) show('sLobby'); renderTables(); break;
    case 'left': myTable = null; if (isShown('sGame')) leaveGameView(); else renderTables(); refreshMe(); break;
    case 'kicked':
      kicked = true; wsWanted = false; show(homeScreen());
      toast('You opened the game somewhere else. Reload this page to play here.', 'foul', 9000);
      break;
    case 'start': myTable = null; startGame(m); break;
    case 'aim': G.oppAim = m; break;
    case 'shot': onShot(m); break;
    case 'state':
      G.st = m.state; G.deadline = Date.now() + m.turnEndsIn; G.oppAim = null; G.sent = false;
      resetLocal(); updateHUD();
      var sm = shotMsg(m.msg, m.kind); if (sm) toast(sm, m.kind);
      break;
    case 'presence':
      var opp = 1 - G.you, was = G.online[opp];
      G.online = m.online; updateHUD(); renderGamePlayers();
      if (G.you >= 0 && was && !m.online[opp]) toast('Your opponent lost connection. They have 60 seconds to come back.', 'foul', 5000);
      else if (G.you >= 0 && !was && m.online[opp]) toast('Your opponent is back.', 'good');
      break;
    case 'over': if (G.anim) G.pendingOver = m; else showOver(m); break;
    case 'rematchOffer':
      toast(m.from + ' wants a rematch!', 'good', 5000);
      var ab = $('btnAgain'); if (G.over && G.match === m.match && ab && !ab.disabled) ab.textContent = 'Accept rematch';
      break;
    case 'invite':
      if (isShown('sGame') && G.you >= 0 && G.st && G.st.phase === 'play') { wsSend({ type: 'decline', table: m.table }); break; }
      sfx.invite();
      invitedWin(m);
      break;
    case 'inviteoff': // the other player took the invitation back, or it ran out
      if (winKind === 'invited' && invitedTo === m.table) { closeWin(); toast('The invitation was withdrawn.'); }
      break;
    case 'declined':
      if (winKind === 'invwait') closeWin();
      toast(m.name + ' does not want to play right now.', 'foul');
      break;
  }
}

/* ---------- Chat (no staff tag; staff message text is coloured) and whispers ---------- */
function addChat(scope, m) {
  var by = m.sys || m.ann || m.wh === 'out' ? 0 : Number(m.fromId) || 0;
  if (by && !RK.ROLES[m.role] && hushed(by)) return; // a player you muted
  var box = scope === 'table' ? $('gMsgs') : $('lMsgs'), p = document.createElement('div');
  if (m.sys) { p.className = 'sys'; p.textContent = m.text; }
  else if (m.wh) {
    var inc = m.wh === 'in', oid = inc ? m.fromId : m.toId, onm = inc ? m.from : m.to;
    p.className = 'wh'; p.title = 'Click to whisper back';
    p.setAttribute('data-wh', oid); p.setAttribute('data-name', onm);
    var wn = document.createElement('span'); wn.className = 'n'; wn.textContent = (inc ? '[From ' : '[To ') + onm + '] '; p.appendChild(wn);
    var wt = document.createElement('span'); wt.textContent = m.text; p.appendChild(wt);
  } else {
    if (m.ann) p.className = 'ann';
    var staffRole = RK.ROLES[m.role] ? m.role : '';
    var ttg = teamTag(m.fromId);
    if (ttg) { var ts = document.createElement('span'); ts.className = 'ttag'; ts.textContent = '[' + ttg + '] '; p.appendChild(ts); }
    var n = document.createElement('span');
    n.className = 'n'; n.textContent = m.from + ': '; n.setAttribute('data-prof', m.fromId || m.from); p.appendChild(n);
    var tx = document.createElement('span');
    if (/^#[0-9a-f]{6}$/.test(m.color || '')) tx.style.color = m.color; // a colour given by staff in the Mod MCP
    else if (staffRole) tx.className = staffRole;
    tx.textContent = (m.ann ? '[Announcement] ' : '') + m.text; p.appendChild(tx);
  }
  if (by) p.setAttribute('data-from', by);
  var atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.appendChild(p);
  while (box.children.length > 150) box.removeChild(box.firstChild);
  if (atBottom || m.wh) box.scrollTop = box.scrollHeight;
}
// The pink "To: name x" tag inside both chat boxes
['lChatForm', 'gChatForm'].forEach(function (id) {
  var f = $(id), c = document.createElement('span');
  c.className = 'wchip';
  c.innerHTML = '<span></span><button type="button" title="Stop whispering (Esc)">&#10005;</button>';
  c.querySelector('button').addEventListener('click', function () { setWhisper(null); });
  f.insertBefore(c, f.querySelector('input'));
});
function setWhisper(id, name) {
  WT = id ? { id: Number(id), name: name || 'player' } : null;
  [['lChatForm', 'lChatIn', 'Type to chat...'], ['gChatForm', 'gChatIn', 'Chat with the table...']].forEach(function (f) {
    var fm = $(f[0]), chip = fm.querySelector('.wchip'), inp = $(f[1]);
    chip.classList.toggle('on', !!WT); fm.classList.toggle('whisp', !!WT);
    chip.querySelector('span').textContent = WT ? 'To: ' + WT.name : '';
    inp.placeholder = WT ? 'Whisper to ' + WT.name + '...' : f[2];
  });
  if (WT) { var inp2 = isShown('sGame') ? $('gChatIn') : $('lChatIn'); if (inp2) inp2.focus(); }
}
document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-wh]');
  if (!el || el.disabled) return;
  if (me && Number(el.getAttribute('data-wh')) === me.id) return;
  setWhisper(el.getAttribute('data-wh'), el.getAttribute('data-name'));
});
function chatForm(formId, inputId, scope) {
  $(formId).addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $(inputId).value.trim(); if (!v) return;
    var r = v.match(/^\/r\s+([\s\S]+)/i);
    if (r) {
      if (!lastWh) return toast('Nobody has whispered you yet.', 'foul');
      if (wsSend({ type: 'whisper', toId: lastWh.id, text: r[1] })) $(inputId).value = '';
      return;
    }
    if (WT && v.charAt(0) !== '/') {
      if (wsSend({ type: 'whisper', toId: WT.id, text: v })) $(inputId).value = '';
      return;
    }
    if (wsSend({ type: 'chat', scope: scope, text: v })) $(inputId).value = '';
  });
}
chatForm('lChatForm', 'lChatIn', 'lobby');
chatForm('gChatForm', 'gChatIn', 'table');

/* ---------- Room (players, tables, profile) ---------- */
function renderLobby() { renderPlayers(); renderTables(); renderMe(); }
function tableOf(id) {
  for (var i = 0; i < lobby.tables.length; i++) if (lobby.tables[i].players.some(function (p) { return !p.bot && p.id === id; })) return lobby.tables[i];
  return null;
}
// The square box next to a player mutes them: you stop seeing their chat and whispers. Only you know. Kept in this browser for each account.
function hushList() { try { return JSON.parse(localStorage.getItem('pool_mute_' + (me ? me.id : 0))) || {}; } catch (e) { return {}; } }
function hushed(id) { return !!id && !!hushList()[id]; }
function muteBtn(id, name, role, self) {
  var on = !self && hushed(id), staffer = !!RK.ROLES[role];
  return '<button type="button" class="sq mu' + (on ? ' on' : '') + '" data-mute="' + id + '" data-name="' + esc(name) + '" aria-pressed="' + on + '" title="' +
    (self ? 'This is you' : staffer && !on ? 'Staff cannot be muted' : on ? 'Muted. Click to see their messages again' : 'Mute: stop seeing messages from this player') + '"' + (self || (staffer && !on) ? ' disabled' : '') + '></button>';
}
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-mute]'); if (!b || b.disabled || !me) return;
  var id = b.getAttribute('data-mute'), nm = b.getAttribute('data-name'), l = hushList(), on = !l[id];
  if (on) l[id] = nm; else delete l[id];
  save('pool_mute_' + me.id, l);
  if (on) document.querySelectorAll('.msgs [data-from="' + Number(id) + '"]').forEach(function (x) { x.remove(); });
  toast(on ? nm + ' is muted. You will not see their messages.' : nm + ' is not muted any more.', on ? '' : 'good');
  renderPlayers(); renderGamePlayers();
});
// Only players who are in the lobby. Someone who is playing is under Active Pool Games, and comes back here when the game is over.
function renderPlayers() {
  var here = lobby.players.filter(function (p) { return p.status !== 'playing' || (me && p.id === me.id); }), busy = lobby.players.length - here.length;
  $('pCount').textContent = here.length + ' in lobby';
  $('pCount').title = busy ? busy + ' more playing' : '';
  $('pList').innerHTML = here.map(function (p) {
    var self = me && p.id === me.id, t = tableOf(p.id);
    var join = !self && t && t.phase === 'waiting' && !t.inv ? t.id : 0, inv = !self && p.status === 'online';
    var stTxt = { online: 'Free to play', waiting: 'Waiting for an opponent', playing: 'You are in a game' }[p.status] || '';
    var third = join
      ? '<button class="sq join" data-join="' + join + '" title="Join their table: ' + esc(optsText(t.opts)) + '">&#8250;</button>'
      : '<button class="sq" data-inv="' + p.id + '" data-name="' + esc(p.name) + '" title="' + (inv || self ? 'Invite to play' : stTxt) + '"' + (inv ? '' : ' disabled') + '>&#8250;</button>';
    return '<div class="prow">' + avImg(p.avatar) + '<div class="pinfo"><div class="pl1"><span class="pn" title="' + esc(p.name) + '">' + nameHtml(p.name, p.role, p.id) + '</span><span class="pfl">' + RK.flag(p.flag, 16) + '</span></div>' +
      '<div class="pl2"><span>' + starHtml(p.stars) + '</span><div class="pact"><div>' + muteBtn(p.id, p.name, p.role, self) +
      '<button class="sq" data-prof="' + p.id + '" title="Player info">i</button>' +
      '<button class="sq wh" data-wh="' + p.id + '" data-name="' + esc(p.name) + '" title="' + (self ? 'This is you' : 'Whisper: send a private message') + '"' + (self ? ' disabled' : '') + '>&#9993;</button>' +
      third + '</div></div></div></div></div>';
  }).join('') || '<div class="dim" style="padding:10px">Nobody here yet.</div>';
}
$('pList').addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.hasAttribute('data-join')) return wsSend({ type: 'sit', table: Number(b.getAttribute('data-join')) });
  if (b.hasAttribute('data-inv')) return inviteWin(Number(b.getAttribute('data-inv')), b.getAttribute('data-name'));
});
function renderTables() {
  $('roomLbl').textContent = room ? roomName(room) : '';
  var live = lobby.tables.filter(function (t) { return t.phase === 'playing'; });
  var h = '<div class="cell new"><div class="thumb"></div><span class="plus">+</span><button class="cb" data-cell="new"><span>New</span><span>Game</span></button></div>';
  live.forEach(function (t) {
    var mine = !!me && t.players.some(function (p) { return !p.bot && p.id === me.id; });
    var act = mine ? 'mine' : (t.opts.spectators || isStaff()) ? 'watch' : 'none', b = t.players[1];
    h += '<div class="cell"><div class="thumb"></div><button class="cb' + (mine ? ' mine' : '') + '" data-cell="' + act + '" data-id="' + t.id + '" title="' +
      esc(optsText(t.opts) + (t.watchers.length ? ' - Watching: ' + t.watchers.map(function (w) { return w.name; }).join(', ') : '')) + '"><span class="gt">' + MODES[t.opts.mode] + '</span><span>' +
      esc(t.players[0].name) + '</span><span class="vs">Vs.</span><span>' + esc(b ? b.name : '') + '</span></button></div>';
  });
  if (!live.length) h += '<div class="nog">No games are being played in this room right now.<br>Click <b>New Game</b> to start one, or click the yellow <b>&#8250;</b> next to a waiting player to join them.</div>';
  $('tGrid').innerHTML = h;
  $('myStatus').classList.toggle('show', !!myTable && !myTable.inv); // an invitation has its own window
  if (myTable) $('myStatusTxt').textContent = 'Your ' + MODES[myTable.opts.mode] + ' table is open. Waiting for an opponent...';
}
$('tGrid').addEventListener('click', function (e) {
  var b = e.target.closest('[data-cell]'); if (!b) return;
  var a = b.getAttribute('data-cell'), id = Number(b.getAttribute('data-id'));
  unlockAudio();
  if (a === 'new') return newGameWin();
  if (a === 'watch') return wsSend({ type: 'watch', table: id });
  if (a === 'mine') return;
  toast('This game does not allow spectators.');
});
$('btnCopyRoom').addEventListener('click', function () { copyText(location.origin + '/?room=' + room); });
$('btnCloseTable').addEventListener('click', function () { wsSend({ type: 'leave' }); });
$('btnRooms').addEventListener('click', function () {
  if (!myTable) return goRooms();
  Ask.yes({ title: 'Leave this room?', text: 'Your open table will close and you go back to the room list.', ok: 'Leave room', no: 'Stay' }).then(function (y) { if (y) goRooms(); });
});
function setMe(u) { me = u; renderMe(); renderRooms(); }
// Your team in your box: the team name (click it to open the team page), or nothing if you are not in a team
function myTeamHtml() {
  if (!MYTEAM) return '';
  return '<span class="mtl" data-tpg="/teams/' + Number(MYTEAM.id) + '" title="Open your team page">' + esc(MYTEAM.name) + '</span>';
}
function setMyTeam(t) {
  var nt = t ? { id: Number(t.id), name: String(t.name) } : null;
  var same = MYTEAM !== undefined && JSON.stringify(nt) === JSON.stringify(MYTEAM);
  MYTEAM = nt;
  if (!same) renderMe();
}
function renderMe() {
  if (!me) return;
  var html = '<div class="who">' + nameHtml(me.name || me.username, me.role, me.id) + ' <span title="Your win rating: the games you win out of every 100">(' + (me.winRate || 0) + ')</span></div>' +
    'Games Played: ' + (me.wins + me.losses) + '<br>Games Won: ' + me.wins + (myTeamHtml() ? '<br>Team: ' + myTeamHtml() : '');
  $('meBox').innerHTML = html;
  $('rMe').innerHTML = html;
}
// Clicking your team name opens your team page
document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-tpg]'); if (!el) return;
  var u = el.getAttribute('data-tpg');
  if (/^\/teams\/\d+$/.test(u || '')) { openPage(u); teamAt = 0; }
});
function menuClick(e) {
  var b = e.target.closest('[data-w]'); if (!b || !me) return;
  var w = b.getAttribute('data-w');
  if (w === 'top') openPage('/top');
  else if (w === 'stats') openPage('/player/' + me.id);
  else if (w === 'teams') { openPage('/teams'); teamAt = 0; }
  else if (w === 'options') optionsWin();
  else if (w === 'staff') openPage(MCP_URL);
  else if (isShown('sRooms')) setRoomTab('help');
  else helpWin('play');
}
// A Teams button in the room lobby menu too (that menu is in index.html), placed before Options
(function () {
  var mr = $('menuRow');
  if (!mr || mr.querySelector('[data-w="teams"]')) return;
  var tb = document.createElement('button');
  tb.className = 'btn'; tb.type = 'button'; tb.setAttribute('data-w', 'teams'); tb.textContent = 'Teams';
  mr.insertBefore(tb, mr.querySelector('[data-w="options"]') || null);
})();
$('menuRow').addEventListener('click', menuClick);
$('rMenu').addEventListener('click', menuClick);
// An Options button in the game's side panel, between Lobby and Logout
(function () {
  var gb = document.querySelector('#gside .brow');
  if (!gb || $('btnGOpts')) return;
  var ob = document.createElement('button');
  ob.className = 'btn'; ob.id = 'btnGOpts'; ob.type = 'button'; ob.textContent = 'Options';
  gb.insertBefore(ob, $('btnGLogout'));
  ob.addEventListener('click', function () { optionsWin(); });
})();

/* ---------- Teams: the number on the Teams button ---------- */
// Counts team invites, challenges your captain or officers can accept, and boards you still need to play
function teamBadge(n) {
  document.querySelectorAll('[data-w="teams"]').forEach(function (b) {
    b.textContent = n ? 'Teams (' + n + ')' : 'Teams';
    b.classList.toggle('tnew', n > 0);
    b.title = n ? 'Something is waiting for you on the Teams page' : 'Teams and tournaments';
  });
  // The same number in the menu at the top of the page
  var tab = $('nTeamsN'), item = $('nTeamsM');
  if (tab) { tab.textContent = n || ''; tab.style.display = n ? '' : 'none'; }
  if (item) item.textContent = n ? 'Teams (' + n + ')' : 'Teams';
}
function teamCount(d) {
  var mgr = !!d.team && (d.role === 'captain' || d.role === 'officer');
  var ch = mgr ? (d.challenges || []).filter(function (c) { return c.to && c.to.id === d.team.id; }).length : 0;
  return (d.invites || []).length + (d.boards || []).length + ch;
}
function teamPing() {
  if (!me || !token) return;
  teamAt = Date.now();
  api('/api/teams/me').then(function (d) {
    if (!me) return;
    setMyTeam(d.team);
    var n = teamCount(d), busyGame = isShown('sGame') && G.you >= 0 && G.st && G.st.phase === 'play';
    teamBadge(n);
    if (!busyGame) {
      if (teamSeen < 0 && n > 0) toast('Teams: you have ' + n + ' thing' + (n === 1 ? '' : 's') + ' waiting. Click Teams to see.', 'good', 6000);
      else if (teamSeen >= 0 && n > teamSeen) { sfx.ding(); toast('Teams: something new is waiting for you (an invite, a challenge or a board to play). Click Teams to see.', 'good', 7000); }
    }
    teamSeen = n;
  }).catch(function () { if (MYTEAM === undefined) setMyTeam(null); });
}
// Team tags: the list of players wearing their tag, from the server
function loadTags() {
  tagsAt = Date.now();
  return fetch('/api/teams/tags').then(function (r) { if (!r.ok) throw new Error('no tags'); return r.json(); }).then(function (d) {
    var t = d && d.tags;
    if (!t || typeof t !== 'object' || Array.isArray(t)) return;
    if (JSON.stringify(t) === JSON.stringify(TAGS)) return;
    TAGS = t;
    renderPlayers(); renderMe();
    if (G.st && isShown('sGame')) { renderGamePlayers(); updateHUD(); }
  }).catch(function () { /* team tags are not available yet */ });
}
setInterval(function () { if (me && !document.hidden) { teamPing(); loadTags(); } }, 120000);
window.addEventListener('focus', function () { if (me && Date.now() - teamAt > 30000) teamPing(); });
// The Team box in Options > My Profile, with the "Wear team tag" switch
function fillTeam() {
  if (!me) return;
  api('/api/teams/me').then(function (d) {
    setMyTeam(d.team);
    var el = $('oTeam'), bt = $('oTeamBtns'), wr = $('oWear'); if (!el) return;
    var roles = { captain: 'captain', officer: 'an officer', member: 'a member' };
    if (d.team) {
      el.innerHTML = 'You are ' + esc(roles[d.role] || 'a member') + ' of <b style="color:#fff">' + esc(d.team.name) + '</b> [' + esc(d.team.tag) + ']. Team rating: <b style="color:#ffe14a">' + esc(d.team.rating) + '</b>.';
      if (bt && !bt.querySelector('[data-mine]')) {
        var b = document.createElement('button');
        b.className = 'btn sm'; b.setAttribute('data-wa', 'tpage'); b.setAttribute('data-id', '/teams/' + Number(d.team.id)); b.setAttribute('data-mine', '1');
        b.textContent = 'My team page';
        bt.insertBefore(b, bt.firstChild);
      }
      if (wr) {
        if (d.wearTag === undefined) {
          wr.innerHTML = '<div class="onote" style="margin-top:6px">Wearing your team tag will be available after the next server update.</div>';
        } else {
          var on = !!d.wearTag;
          wr.innerHTML = oRow('Wear team tag', 'Show [' + esc(d.team.tag) + '] in front of your name in rooms, chat and games. Everyone can see it.',
            '<label class="sw"><input type="checkbox" id="o_wear"' + (on ? ' checked' : '') + '><span></span></label>') +
            '<div class="oprev"><small>Preview:</small>' + avImg(me.avatar, 'avs16') + '<b><span class="ttag" id="oWearPrev"' + (on ? '' : ' style="display:none"') + '>[' + esc(d.team.tag) + ']</span> ' +
            esc(me.name || me.nickname || me.username) + '</b></div>';
        }
      }
    } else {
      el.innerHTML = 'You are not in a team yet. ' + (d.me && d.me.canCreate ? 'You can join a team or create your own on the Teams page.'
        : 'You can join a team on the Teams page.' + (d.me && d.me.why ? ' ' + esc(d.me.why) : '')) + ' Once you are in a team you can wear its tag here.';
      if (wr) wr.innerHTML = '';
    }
    teamBadge(teamCount(d));
  }).catch(function () { var el = $('oTeam'); if (el) el.textContent = 'Teams are not available right now.'; });
}

/* ---------- Windows ---------- */
function optRows(withOpp) {
  var bot = form.opp !== 'online', tick = function (id, label, on) { return '<div class="fr"><label for="' + id + '">' + label + '</label><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '></div>'; };
  return '<div class="fr"><label for="f_mode">Game type:</label>' + sel('f_mode', form.mode, Object.keys(MODES).map(function (k) { return [k, MODES[k]]; })) + '</div>' +
    tick('f_watch', 'Allow others to watch:', form.spectators) +
    (withOpp ? tick('f_bot', 'Play the computer:', bot) + '<div class="fr" id="f_lvl"' + (bot ? '' : ' style="display:none"') + '><label for="f_opp">Computer level:</label>' + sel('f_opp', bot ? form.opp : 'medium', [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]) + '</div>' : '') +
    tick('f_guide', 'Use the guide:', form.guide) + tick('f_spin', 'Allow spin:', form.spin);
}
document.addEventListener('change', function (e) { if (e.target.id === 'f_bot') $('f_lvl').style.display = e.target.checked ? '' : 'none'; });
function readForm() {
  form.mode = $('f_mode').value;
  if ($('f_bot')) form.opp = $('f_bot').checked ? $('f_opp').value : 'online';
  form.spectators = $('f_watch').checked; form.guide = $('f_guide').checked; form.spin = $('f_spin').checked;
  form.timer = 35;
  save('pool_form', form);
  return { mode: form.mode, guide: form.guide, spin: form.spin, spectators: form.spectators, timer: form.timer };
}
function newGameWin() {
  if (!room) return toast('Pick a room first.');
  openWin('new', 'New Game', '<div class="gw">' + optRows(true) + '<div class="wbtns"><button class="btn" data-wa="create">OK</button><button class="btn" data-wa="cancel">Cancel</button></div></div>');
}
function inviteWin(id, name) {
  openWin('invite', 'Invite This Player', '<div class="gw"><p class="cdn" style="padding:0 0 8px">Invite <span class="who">' + esc(name) + '</span> to play</p>' + optRows(false) +
    '<div class="wbtns"><button class="btn" data-wa="send" data-id="' + id + '" data-name="' + esc(name) + '">Send</button><button class="btn" data-wa="cancel">Cancel</button></div></div>');
}
// Counts down in an invitation window, and does something when the time is up
var INVITE_SECS = 30, cdTimer = null;
function countdown(kind, done) {
  var end = Date.now() + INVITE_SECS * 1000;
  clearInterval(cdTimer);
  cdTimer = setInterval(function () {
    if (winKind !== kind) return clearInterval(cdTimer);
    var left = Math.ceil((end - Date.now()) / 1000);
    if ($('cdNum')) $('cdNum').textContent = Math.max(0, left);
    if (left <= 0) { clearInterval(cdTimer); done(); }
  }, 250);
}
// After Send: wait for the answer. Closing the window takes the invitation back.
var invitee = '';
function waitWin(name) {
  invitee = name;
  openWin('invwait', 'Invite This Player', '<div class="gw"><div class="cdn">Waiting for <span class="who">' + esc(name) + '</span> to reply...<b id="cdNum" role="timer">' + INVITE_SECS + '</b></div>' +
    '<div class="wbtns"><button class="btn" data-wa="uninvite">Cancel invitation</button></div></div>');
  countdown('invwait', function () { uninvite(name + ' did not reply.'); });
}
function uninvite(why) { closeWin(); wsSend({ type: 'uninvite' }); toast(why || 'Invitation cancelled.'); }
var invitedTo = 0;
function invitedWin(m) {
  invitedTo = m.table;
  openWin('invited', 'Game Invitation', '<div class="gw"><div class="cdn"><span class="who">' + esc(m.from) + '</span> has invited you to play.<br><span class="dim">' + esc(optsText(m.opts)) + '</span><b id="cdNum" role="timer">' + INVITE_SECS + '</b></div>' +
    '<div class="wbtns"><button class="btn" data-wa="accept" data-id="' + m.table + '">Accept</button><button class="btn" data-wa="decline">Decline</button></div></div>');
  countdown('invited', decline);
}
function decline() { var t = invitedTo; closeWin(); wsSend({ type: 'decline', table: t }); }
var OT = 'game';
var OTABS = [['game', '&#127921;', 'Game'], ['sound', '&#128266;', 'Sound'], ['display', '&#127912;', 'Display'],
  ['profile', '&#128100;', 'My Profile'], ['name', '&#10024;', 'Display name'], ['picture', '&#128444;', 'Picture'], ['security', '&#128274;', 'Security']];
function oRow(title, sub, ctrl) { return '<div class="orow"><div class="ol"><b>' + title + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>' + ctrl + '</div>'; }
function oSeg(key, opts) {
  return '<div class="seg">' + opts.map(function (o) {
    return '<button data-wa="oset" data-k="' + key + '" data-v="' + o[0] + '" class="' + (String(settings[key]) === String(o[0]) ? 'on' : '') + '">' + o[1] + '</button>';
  }).join('') + '</div>';
}
function oRange(id, val) { return '<div class="rng"><input type="range" id="' + id + '" min="0" max="100" step="5" value="' + val + '"><output id="' + id + 'v">' + val + '%</output></div>'; }
function oReset() { return '<div class="oft"><button class="btn sm" data-wa="oreset">Reset this page to defaults</button></div>'; }
// Game size and full screen (the controls live in the page; these buttons press them)
function isFullView() { return document.body.classList.contains('full'); }
function zoomTxt() { var z = $('zVal'); return z ? z.textContent : '100%'; }
function zoomReset() { var zv = $('zVal'); if (zv) zv.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); }
function viewRows() {
  if (!$('zIn') && !$('xFull')) return '';
  return '<div class="oc"><h4>Screen</h4>' +
    ($('zIn') ? oRow('Game size', 'Make the game bigger or smaller on your screen.',
      '<div class="zbox"><button class="btn sm" data-wa="zout" title="Smaller">&minus;</button><b id="oZv">' + esc(zoomTxt()) + '</b><button class="btn sm" data-wa="zin" title="Bigger">+</button><button class="btn sm" data-wa="zreset">Reset</button></div>') : '') +
    ($('xFull') ? oRow('Full screen', 'Fill your whole monitor with the game. Press Esc to leave full screen.',
      '<button class="btn sm" data-wa="full">' + (isFullView() ? '&#10005; Exit full screen' : '&#x26F6; Go full screen') + '</button>') : '') + '</div>';
}
function optionsWin(tab) {
  if (tab) OT = tab;
  if (!OTABS.some(function (t) { return t[0] === OT; })) OT = 'game';
  var nav = '<div class="opn">' + OTABS.map(function (t) {
    return '<button data-wa="otab" data-id="' + t[0] + '" class="' + (t[0] === OT ? 'on' : '') + '"><span class="ic">' + t[1] + '</span>' + t[2] + '</button>';
  }).join('') + '</div>';
  var html = '<div class="opw">' + nav + '<div class="opb scroll" data-ot="' + OT + '">' + optionsBody() + '</div></div>', page = isShown('sRooms'), box = $(page ? 'rBody' : 'winB');
  // Pressing an option draws the list again: stay at the same place in it
  var was = box.querySelector('.opb'), top = was && was.getAttribute('data-ot') === OT ? was.scrollTop : 0;
  if (page) { // before entering a room this is a page (the Edit Profile tab). In a room or a game it is a window, so you keep your place.
    if (winKind) closeWin();
    $('winB').innerHTML = '';
    tabState('profile');
    $('rGrid').style.display = 'none'; $('rBody').style.display = ''; $('rBody').classList.remove('pic');
    $('rT').style.display = ''; $('rT').textContent = RK.SITE + ' - Edit Profile';
    $('rBody').innerHTML = html;
  } else openWin('options', 'Options', html);
  box.querySelector('.opb').scrollTop = top;
  if (OT === 'profile') fillTeam();
  if (OT === 'security') { fillMail(); loadMail(); }
}
// The player's email: { on, email (partly hidden), pending }. Only the player's own, and only from the server.
var MAIL = null;
function loadMail() {
  return api('/api/email').then(function (d) { MAIL = d; }).catch(function () { MAIL = { on: false, email: '', pending: '' }; }).then(function () {
    if ($('rMail')) $('rMail').style.display = me && MAIL && MAIL.on && !MAIL.email && !MAIL.pending ? '' : 'none';
    fillMail();
  });
}
function fillMail() {
  var el = $('oMail');
  if (!el) return;
  if (!MAIL) { el.innerHTML = '<div class="onote">Loading...</div>'; return; }
  if (!MAIL.on) { el.innerHTML = '<div class="onote">Changing your email is not available at the moment.</div>'; return; }
  if ($('emNew') && ($('emNew').value || $('emPass').value)) return; // do not wipe what the player is typing
  el.innerHTML = '<div class="onote">' + (MAIL.email ? 'The email on your account is <b>' + esc(MAIL.email) + '</b>. To change it, type the new one below and open the link we send to it.' : 'There is no email on your account. Add one so you can get back in if you forget your username or password.') +
    (MAIL.pending ? '<br>We sent a link to <b>' + esc(MAIL.pending) + '</b>. Open it to finish, or send it again below.' : '') + '</div>' +
    '<div class="ofl2"><div class="ofl"><label for="emNew">' + (MAIL.email ? 'New email address' : 'Email address') + '</label><input type="email" id="emNew" maxlength="254" autocomplete="email" value=""></div>' +
    '<div class="ofl"><label for="emPass">Current password</label><input type="password" id="emPass" autocomplete="current-password"></div></div>' +
    '<div class="onote">Only used if you need to get back into your account. Other players cannot see it, only the site\'s administrators and staff they approve.</div>' +
    '<div class="oft"><button class="btn" data-wa="emset">' + (MAIL.email ? 'Change email' : 'Add email') + '</button></div>';
}
$('btnAddMail').addEventListener('click', function () { optionsWin('security'); });
function optionsBody() {
  if (OT === 'sound') {
    return '<div class="oph">Sound</div><div class="ops">Sound effects and background music.</div>' +
      '<div class="oc"><h4>Sound effects</h4>' +
      oRow('Sound effects', 'Ball clicks, pockets, the cue and game invites. Turning this off mutes the chat sound too.', '<label class="sw"><input type="checkbox" id="o_sound"' + (settings.sound ? ' checked' : '') + '><span></span></label>') +
      oRow('Chat sound', 'Plays when somebody writes in the chat.', '<label class="sw"><input type="checkbox" id="o_chatsnd"' + (settings.chatsnd ? ' checked' : '') + '><span></span></label>') +
      oRow('Effects volume', 'How loud the game sounds are.', oRange('o_vol', settings.vol)) + '</div>' +
      '<div class="oc"><h4>Music</h4>' +
      oRow('Music track', 'Pick a track and press play.', '<div class="mus omus">' + musHtml() + '</div>') +
      oRow('Music volume', 'How loud the background music is.', oRange('o_mvol', settings.mvol)) + '</div>' + oReset();
  }
  if (OT === 'display') {
    var sw = '<div class="swc">' + Object.keys(CLOTHS).map(function (k) {
      var c = CLOTHS[k];
      return '<button data-wa="oset" data-k="cloth" data-v="' + k + '" title="' + c[0] + '" class="' + (settings.cloth === k ? 'on' : '') + '" style="background:radial-gradient(circle at 40% 35%,' + c[1] + ',' + c[3] + ')"></button>';
    }).join('') + '</div>';
    return '<div class="oph">Display</div><div class="ops">Game size, full screen, and how the table and chat look. Only you see these changes.</div>' +
      viewRows() +
      '<div class="oc"><h4>Table</h4>' + oRow('Table cloth colour', 'Currently: ' + (CLOTHS[settings.cloth] || CLOTHS.green)[0] + '.', sw) + '</div>' +
      '<div class="oc"><h4>Chat</h4>' + oRow('Chat text size', 'Size of the messages in room and table chat.',
        oSeg('chat', [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large'], ['huge', 'Huge']])) + '</div>' + oReset();
  }
  if (OT === 'profile') return profileRows();
  if (OT === 'name') return nameRows();
  if (OT === 'picture') {
    return '<div class="oph">Picture</div><div class="ops">All pictures are free. Click one to use it. Everyone sees it next to your name.</div>' +
      RK.AVATAR_SETS.map(function (g) {
        return '<div class="oavt">' + g[0] + '</div><div class="oav">' + g[1].map(function (i) {
          var n = esc(RK.AVATARS[i].name);
          return '<button data-wa="avatar" data-id="' + i + '" class="' + (me.avatar === i ? 'on' : '') + '" title="' + n + '" aria-label="' + n + '">' + avImg(i, '') + '</button>';
        }).join('') + '</div>';
      }).join('');
  }
  if (OT === 'security') {
    return '<div class="oph">Security</div><div class="ops">Keep your account safe.</div>' +
      '<div class="oc"><h4>Email address</h4><div id="oMail"></div></div>' +
      '<div class="oc"><h4>Change password</h4>' +
      '<div class="ofl"><label for="pwOld">Current password</label><input type="password" id="pwOld" autocomplete="current-password"></div>' +
      '<div class="ofl2"><div class="ofl"><label for="pwNew">New password</label><input type="password" id="pwNew" autocomplete="new-password"></div>' +
      '<div class="ofl"><label for="pwNew2">Type it again</label><input type="password" id="pwNew2" autocomplete="new-password"></div></div>' +
      '<div class="onote">Use at least 8 characters. Do not use the same password as your email. Changing it logs you out on every other device.</div>' +
      '<div class="oft"><button class="btn" data-wa="pw">Change password</button></div></div>' +
      '<div class="oc"><h4>Session</h4>' + oRow('Log out', 'Sign out of ' + esc(RK.SITE) + ' on this computer.', '<button class="btn red sm" data-wa="ologout">Log out</button>') + '</div>';
  }
  return '<div class="oph">Game</div><div class="ops">Controls and gameplay settings.</div>' +
    '<div class="oc"><h4>Aiming and shooting</h4>' +
    oRow('Fine aim speed', 'How fast the aim moves with the mouse wheel and arrow keys.', oSeg('fine', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']])) +
    oRow('Power speed', 'How quickly the power fills up while you hold the mouse button.', oSeg('pull', [['long', 'Slow'], ['normal', 'Normal'], ['short', 'Fast']])) + '</div>' +
    '<div class="oc"><h4>Help</h4>' +
    oRow('How-to-play tip', 'Show the shooting tip on the table again next game.', '<button class="btn sm" data-wa="ohint">Show again</button>') +
    oRow('Controls and rules', 'Read the full help guide.', '<button class="btn sm" data-wa="ohelp">Open help</button>') + '</div>' + oReset();
}
function flagOptions(cur) {
  return RK.FLAGS.map(function (c) { return [c, RK.countryName(c)]; }).sort(function (a, b) { return a[1].localeCompare(b[1]); }).map(function (x) {
    return '<option value="' + x[0] + '"' + (x[0] === cur ? ' selected' : '') + '>' + esc(x[1]) + '</option>';
  }).join('');
}
// Options > Display name
function nameRows() {
  var n = esc(me.nickname || me.username);
  return '<div class="oph">Display name</div><div class="ops">The name other players see. You still log in with your username, <b>' + esc(me.username) + '</b>.</div>' +
    '<div class="oc"><h4>How it looks</h4><div class="onpv"><div class="onrow">' + avImg(me.avatar, '') + '<div><b class="nickPrev">' + n + '</b><br>' + starHtml(me.stars || 0) + '</div></div>' +
    '<div class="onchat"><b class="nickPrev">' + n + '</b>: Good game!</div></div></div>' +
    '<div class="oc"><h4>Choose your name</h4>' +
    '<div class="onote">Type a name, or copy fancy text, symbols or emojis from any website and paste them here. 2 to 20 characters. Leave it empty to use your username.</div>' +
    '<input id="nickIn" class="onin" aria-label="Display name" maxlength="120" value="' + esc(me.nickname || '') + '" placeholder="' + esc(me.username) + '" autocomplete="off">' +
    '</div><div class="oft onft">' + (me.nickname ? '<button class="btn sm" data-wa="nickclr">Remove display name</button>' : '') + '<button class="btn" data-wa="nick">Save display name</button></div>';
}
function profileRows() {
  var next = me.renameFrom ? new Date(me.renameFrom) : null, wait = !isStaff() && next && next > new Date();
  var shown = me.name || me.nickname || me.username, st = me.stars || 0;
  return '<div class="oph">My Profile</div><div class="ops">Your flag, team, username and player number.</div>' +
    '<div class="oc"><div class="opro">' + avImg(me.avatar, '') + '<div style="flex:1;min-width:0"><div class="nm">' + esc(shown) + '</div>' +
    '<div class="meta">@' + esc(me.username) + ' &middot; Player #' + me.id + (RK.ROLES[me.role] ? ' &middot; ' + tagHtml(me.role) : '') + '</div>' +
    '<div class="meta">' + starHtml(st) + ' ' + esc(RK.TIERS[st] || '') + ' &middot; Win rating ' + me.winRate + '%</div>' +
    '<div class="acts"><a class="btn sm" href="/player/' + me.id + '" target="_blank">My stats page</a><button class="btn sm" data-wa="otab" data-id="name">Change display name</button><button class="btn sm" data-wa="otab" data-id="picture">Change picture</button></div></div></div>' +
    '<div class="oinfo"><div><b>' + (me.wins + me.losses) + '</b><small>Games</small></div><div><b>' + me.wins + '</b><small>Wins</small></div><div><b>' + me.winRate + '%</b><small>Win rating</small></div></div></div>' +
    '<div class="oc"><h4>Country flag</h4>' +
    '<div class="ofl"><label for="o_flag">Your flag</label><select id="o_flag"><option value="">No flag</option>' + flagOptions(me.flag) + '</select></div>' +
    '<div class="oprev"><small>Preview:</small><span id="flagPrev">' + (RK.flag(me.flag, 16) || 'No flag') + '</span></div>' +
    '<div class="onote">It shows next to your name in the rooms, and as your location on your stats page.</div></div>' +
    '<div class="oc"><h4>Team</h4>' +
    '<div class="onote" id="oTeam">Loading your team...</div>' +
    '<div id="oWear"></div>' +
    '<div class="oft" id="oTeamBtns"><button class="btn sm" data-wa="tpage" data-id="/teams">Teams</button><button class="btn sm" data-wa="tpage" data-id="/tournaments">Tournaments</button></div></div>' +
    '<div class="oc"><h4>Username</h4>' +
    '<div class="onote">Your username is <b style="color:#fff">' + esc(me.username) + '</b>. You use it to log in. It stays the same unless you change it here. Your stats and match history are kept.' +
    (isStaff() ? '' : ' You can change it once every 30 days.') + '</div>' +
    (wait ? '<div class="oprev"><small>You can change your username again on <b>' + fmtDate(next) + '</b>.</small></div>' :
      '<div class="ofl2"><div class="ofl"><label for="unNew">New username</label><input id="unNew" maxlength="16" autocomplete="off"></div>' +
      '<div class="ofl"><label for="unPass">Your password</label><input type="password" id="unPass" autocomplete="current-password"></div></div>' +
      '<div class="oft"><button class="btn" data-wa="uname">Change username</button></div>') + '</div>';
}
// Help: pages down the left, like Options
var HT = 'play';
var HTABS = [['play', '&#127921;', 'How to play'], ['rules', '&#128220;', 'Game rules'], ['lobby', '&#127968;', 'Rooms'], ['chat', '&#128172;', 'Chat &amp; safety'],
  ['teams', '&#128101;', 'Teams'], ['rank', '&#11088;', 'Stars'], ['account', '&#128274;', 'Your account']];
function hCard(title, html) { return '<div class="oc"><h4>' + title + '</h4>' + html + '</div>'; }
function hList(items) { return '<ul class="hl">' + items.filter(Boolean).map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>'; }
function hKeys(rows, slim) { return rows.map(function (r) { return '<div class="hkey' + (slim ? ' slim' : '') + '"><span>' + r[0] + '</span><div>' + r[1] + '</div></div>'; }).join(''); }
function hStep(n, title, text) { return '<div class="hst"><i>' + n + '</i><div><b>' + title + '</b>' + text + '</div></div>'; }
function hHead(title, sub) { return '<div class="oph">' + title + '</div><div class="ops">' + sub + '</div>'; }
function hBtn(act, text) { return '<div class="oft"><button class="btn sm" data-wa="' + act + '">' + text + '</button></div>'; }
var HELP = {
  play: function () {
    return hHead('How to play', 'Everything is done with the mouse. You have 35 seconds for each shot.') +
      '<div class="hsts">' +
      hStep(1, 'Aim', 'Move the mouse over the table. The line shows where the white ball will go.') +
      hStep(2, 'Hold', 'Hold the left mouse button and watch the power fill up. The longer you hold, the harder the shot.') +
      hStep(3, 'Let go', 'Release the button to shoot. Changed your mind? Right-click or press Esc before you let go.') + '</div>' +
      hCard('More control', hKeys([['<kbd>Right-click</kbd> or <kbd>Space</kbd>', 'Lock your aim, so moving the mouse does not change it.'],
        ['<kbd>Mouse wheel</kbd> or <kbd>&larr;</kbd> <kbd>&rarr;</kbd>', 'Fine-tune your aim. Hold <kbd>Shift</kbd> with the arrow keys to turn faster.'],
        ['<b>White ball</b>, bottom left', 'Click it to add spin. Double-click to remove it. Some tables have spin turned off.'],
        ['<b>Ball in hand</b>', 'After a foul by your opponent, drag the white ball to where you want it.']])) +
      hCard('The aiming line', hList(['<b>Guide on:</b> shows where the ball you hit and the white ball will both go.',
        '<b>No guide:</b> no lines at all. You aim with the cue, like on a real table.', 'With the guide on, a <b class="hbad">red X</b> means you are about to hit the wrong ball first.'])) +
      hBtn('hopt', '&#9881; Change aiming speed and controls');
  },
  rules: function () {
    return hHead('Game rules', 'Four games. Pick one when you start a table.') +
      hCard('8-Ball', hList(['One player pots the <b>solids</b> (1 to 7) and the other pots the <b>stripes</b> (9 to 15). The first ball potted after the break decides who has which.',
        'When your group is gone, pot the black <b>8</b> to win.', 'Pot the 8 too early, or foul while potting it, and you lose. On the break it is just put back.'])) +
      hCard('9-Ball', hList(['Always hit the <b>lowest numbered ball</b> on the table first.', 'You can pot any ball after that. Pot the <b>9</b> on a fair shot, at any time, and you win.'])) +
      hCard('Straight Pool', hList(['Pot <b>any ball in any pocket</b>, and keep going until you miss.', 'The first player to pot <b>' + P.STRAIGHT_BALLS + ' balls</b> wins.', 'Balls potted with a foul do not count. They go back on the table.'])) +
      hCard('Snooker', hList(['Break off from the D. Pot a <b>red</b>, then a <b>colour</b>, then a red again. Colours go back on their spots.',
        'Red 1, yellow 2, green 3, brown 4, blue 5, pink 6, black 7.', 'When the reds are gone, pot the colours in that order, from yellow to black. Highest score wins.',
        'A foul gives your opponent 4 points, or more if a higher ball was involved (up to 7).', 'If the scores are level at the end, the black is put back to decide it.'])) +
      hCard('Fouls', hList(['The white ball goes in a pocket.', 'You hit no ball, or the wrong ball first.', 'In 8-Ball, 9-Ball and Straight Pool, nothing is potted and no ball touches a cushion after contact.', 'You run out of time.',
        'In 8-Ball, 9-Ball and Straight Pool, a foul gives your opponent <b>ball in hand</b>.']));
  },
  lobby: function () {
    return hHead('Rooms and games', 'Pick a room, find an opponent, break off.') +
      hCard('Start a game', hList(['Pick a room. Each one holds up to ' + ROOM_MAX + ' players.', 'Click <b>New Game</b> to choose the game and wait for an opponent, or play the computer for practice.',
        'Or join someone who is waiting: click the yellow <b>&#8250;</b> next to their name.', 'To watch a game, click it in <b>Active Pool Games</b>.'])) +
      hCard('Buttons next to a player', hKeys([['<kbd>&#9633;</kbd>', 'Mute them, so you do not see their messages. It turns red. Click it again to unmute.'], ['<kbd>i</kbd>', 'See their stars, stats and team.'], ['<kbd>&#9993;</kbd>', 'Send them a private whisper.'], ['<kbd>&#8250;</kbd>', 'Invite them to a game. Yellow means they are waiting, so you can join.']], true)) +
      (TOUR_ROOM ? hCard('Tournament Room', '<p>The gold room is the place to play team matches and tournament games.</p>') : '') +
      hBtn('hdisp', '&#127912; Change table colour or game size');
  },
  chat: function () {
    return hHead('Chat and safety', 'Be friendly, and tell staff if someone is not.') +
      hCard('Whispers', hList(['Click <b>&#9993;</b> next to a player, type your message and press Enter.', 'To reply, click the pink message, or type <b>/r</b> and then your message.', 'Press <b>Esc</b> to go back to normal chat.',
        'Other players cannot see whispers. Some staff can check them to keep people safe.'])) +
      hCard('Report a player', hList(['Click <b>i</b> next to their name, then <b>Report</b>, and choose a reason.', 'Their recent chat is sent to staff with your report. They are not told who sent it.'])) +
      hCard('Stay safe', hList(['Never tell anyone your password. Staff will never ask for it.', 'Do not share your real name, address, school or phone number.',
        'Staff are marked <span class="tg admin">[Admin]</span> or <span class="tg mod">[Mod]</span> in Player Details.', isStaff() ? 'You are staff: you can enter full rooms and the Moderator Room. Type <b>/help</b> in chat for the staff commands.' : '']));
  },
  teams: function () {
    return hHead('Teams and tournaments', 'Join a team, wear its tag and play other teams.') +
      hCard('Join or create a team', hList(['Click <b>Teams</b> to find one. Anyone can join. Creating your own needs 50 games against real players.', 'You can be in one team at a time. After leaving, you wait 24 hours before joining or creating another.',
        'To wear your team tag: Options, My Profile, then <b>Wear team tag</b>.'])) +
      hCard('Team matches', hList(['You play the person on the same board for the other team.', 'Meet them in the Tournament Room and play a normal game of the right type. Your first game against each other counts.',
        'A number on the Teams button means an invite, a challenge or a board is waiting for you.'])) +
      hCard('Tournaments', hList(['Staff run official tournaments. Winning one gives your team a title.', 'Captains and officers can also host their own, and challenge other teams.'])) +
      hBtn('hteams', '&#128101; Open the Teams page');
  },
  rank: function () {
    return hHead('Stars', 'Your stars come from your win rating.') +
      hCard('Win rating', hList(['It is the percentage of your games that you have won. Win 7 out of 10 games and it is 70%.', 'Games against the computer do not count.', '<b>Stars start after ' + RK.STAR_GAMES + ' games.</b> Until then they are grey on your stats page.', 'You also need ' + RK.STAR_GAMES + ' games to appear in the Top 100.'])) +
      hCard('Stars', '<table class="t hstar"><tr><th>Stars</th><th></th><th>Win rating</th></tr>' + RK.STAR_RULES.map(function (r) {
        return '<tr' + (me && me.stars === r[0] ? ' class="hme"' : '') + '><td>' + starHtml(r[0]) + '</td><td><b>' + RK.TIERS[r[0]] + '</b></td><td>' + r[2] + '</td></tr>';
      }).join('') + '</table>');
  },
  account: function () {
    return hHead('Your account', 'Keep it safe, and make it yours.') +
      hCard('Never get locked out', '<p>If you forget your username or password, click <b>Forgot Password or Username?</b> on the home page and we will email you. You can change your email in Options, Security.</p>' + hBtn('hsec', '&#128274; Open Security')) +
      hCard('Make it yours', '<p>Change your display name, username and picture in Options.</p>' + hBtn('hprof', '&#128100; Open My Profile')) +
      hCard('Need help?', hList(['Ask a member of staff in the game or on the <a href="/forum/" target="_blank" rel="noopener">forum</a>.', 'To close or delete your account, contact staff.',
        'See the <a href="/privacy.html" target="_blank" rel="noopener">Privacy page</a> for what we store.']));
  }
};
function helpWin(tab) {
  if (HELP[tab]) HT = tab;
  openWin('help', 'Help', '<div class="opw">' + '<div class="opn">' + HTABS.map(function (t) {
    return '<button data-wa="htab" data-id="' + t[0] + '" class="' + (t[0] === HT ? 'on' : '') + '"><span class="ic">' + t[1] + '</span>' + t[2] + '</button>';
  }).join('') + '</div><div class="opb scroll hp">' + HELP[HT]() + '</div></div>');
}
// Player Details: name and win rating, registered date, games, team and stars. Click the name to open the stats page.
function openProfile(key) {
  openWin('prof', 'Player Details', 'Loading...');
  fetch('/api/profile/' + encodeURIComponent(key)).then(function (r) {
    return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'Player not found.'); return d.profile; });
  }).then(function (p) {
    if (winKind !== 'prof') return;
    var other = me && me.id !== p.id, nm = esc(p.name || p.username), at = ' data-id="' + Number(p.id) + '" data-name="' + nm + '"';
    var links = ['<button data-wa="page"' + at + '>Stats page</button>'];
    if (other && p.status && p.status !== 'offline') links.push('<button data-wa="whisp"' + at + '>Whisper</button>');
    if (other) links.push('<button data-wa="report"' + at + '>Report</button>');
    if (other && isStaff()) links.push('<button data-wa="mcp">Moderate</button>');
    $('winB').innerHTML = '<div class="prof"><div class="pnm">' + tagHtml(p.role) + teamTagHtml(p.id) + '<b class="pul" data-wa="page"' + at + ' title="Open the stats page">' + nm + '</b> <b title="Win rating">(' + p.winRate + ')</b></div>' +
      '<div>Registered: ' + dotDate(p.created) + '</div><div>Games Played: ' + (p.wins + p.losses) + '</div><div>Games Won: ' + p.wins + '</div>' +
      '<div id="pTeamRow" style="display:none">Team: <span id="pTeam" data-pid="' + Number(p.id) + '"></span></div>' +
      (p.banned ? '<div class="lost">Banned</div>' : '') + (p.stars ? '<div class="pst">' + starHtml(p.stars) + '</div>' : '') +
      '<div class="wbtns"><button class="btn pok" data-wa="cancel">OK</button></div><div class="plk">' + links.join('') + '</div></div>';
    profileTeam(p.id);
  }).catch(function (e) { if (winKind === 'prof') $('winB').textContent = e.message; });
}
// 26.10.2008
function dotDate(d) {
  d = new Date(d);
  return ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + d.getFullYear();
}
// Report a player to staff. The reasons match REPORT_REASONS in server.js.
var REPORT_REASONS = [['cheating', 'Cheating'], ['abuse', 'Abuse or insults'], ['spam', 'Spam or advertising'], ['name', 'Bad name or picture'], ['other', 'Something else']];
function openReport(id, name) {
  openWin('report', 'Report ' + name,
    '<div class="rep"><label for="repWhy">What is wrong?</label><select id="repWhy"><option value="">Choose a reason...</option>' +
    REPORT_REASONS.map(function (r) { return '<option value="' + r[0] + '">' + r[1] + '</option>'; }).join('') + '</select>' +
    '<label for="repTxt">Details (optional)</label><textarea id="repTxt" rows="4" maxlength="500" placeholder="What happened, and when?"></textarea>' +
    '<p class="dim">Staff will see your name, and this player\'s recent chat is sent with the report. The player is not told who reported them.</p>' +
    '<div class="wbtns"><button class="btn red" data-wa="repsend" data-id="' + Number(id) + '">Send report</button><button class="btn" data-wa="cancel">Cancel</button></div></div>');
  $('repWhy').focus();
}
// Shows the Team line in Player Details when the player is in a team (click the name to open the team page)
function profileTeam(id) {
  var mine = function () {
    var el = $('pTeam');
    return el && winKind === 'prof' && el.getAttribute('data-pid') === String(Number(id)) ? el : null;
  };
  fetch('/api/teams/of/' + Number(id)).then(function (r) { if (!r.ok) throw new Error('no team info'); return r.json(); }).then(function (d) {
    var el = mine(); if (!el || !d || !d.team) return;
    el.innerHTML = '<b class="pul" data-wa="tpage" data-id="/teams/' + Number(d.team.id) + '" title="Open the team page">' + esc(d.team.name) + '</b>';
    $('pTeamRow').style.display = '';
  }).catch(function () { /* no team shown */ });
}
document.addEventListener('click', function (e) { var el = e.target.closest('[data-prof]'); if (el) openProfile(el.getAttribute('data-prof')); });

/* ---------- Window buttons ---------- */
$('winB').addEventListener('click', winClick);
$('rBody').addEventListener('click', winClick);
function winClick(e) {
  var b = e.target.closest('[data-wa]'); if (!b || b.disabled) return;
  var a = b.getAttribute('data-wa'), id = b.getAttribute('data-id');
  if (a === 'cancel') return closeWin();
  if (a === 'uninvite') return uninvite();
  if (a === 'decline') return decline();
  if (a === 'create') { var o = readForm(); o.bot = form.opp === 'online' ? '' : form.opp; closeWin(); return wsSend({ type: 'create', opts: o }); }
  if (a === 'send') {
    var o2 = readForm(), nm = b.getAttribute('data-name'); closeWin();
    if (wsSend({ type: 'invite', toId: Number(id), to: nm, opts: o2 })) waitWin(nm);
    return;
  }
  if (a === 'accept') { closeWin(); return wsSend({ type: 'sit', table: Number(id) }); }
  if (a === 'whisp') { closeWin(); return setWhisper(id, b.getAttribute('data-name')); }
  if (a === 'report') return openReport(id, b.getAttribute('data-name'));
  if (a === 'repsend') {
    if (!$('repWhy').value) return toast('Choose a reason first.', 'foul');
    b.disabled = true;
    return api('/api/report', { id: Number(id), reason: $('repWhy').value, details: $('repTxt').value }).then(function (d) {
      if (winKind === 'report') closeWin();
      toast(d.msg || 'Your report was sent.', 'good', 4500);
    }).catch(function (e) { b.disabled = false; fail(e); });
  }
  if (a === 'mcp') { closeWin(); return openPage(MCP_URL); }
  if (a === 'tpage') { if (/^\/(teams|tournaments)(\/\d+)?$/.test(id || '')) { openPage(id); teamAt = 0; } return; }
  if (a === 'avatar') return api('/api/avatar', { avatar: Number(id) }).then(function (d) { setMe(d.user); optionsWin(); }).catch(fail);
  if (a === 'otab') return optionsWin(id);
  if (a === 'zin' || a === 'zout') {
    var zb = $(a === 'zin' ? 'zIn' : 'zOut'); if (zb) zb.click();
    if ($('oZv')) $('oZv').textContent = zoomTxt();
    return;
  }
  if (a === 'zreset') { zoomReset(); if ($('oZv')) $('oZv').textContent = zoomTxt(); return; }
  if (a === 'full') { var fb = $('xFull'); if (fb) fb.click(); return optionsWin(); }
  if (a === 'oset') {
    var k = b.getAttribute('data-k'); settings[k] = b.getAttribute('data-v');
    save('pool_settings', settings); applyLook();
    if (k === 'cloth') resize();
    return optionsWin();
  }
  if (a === 'oreset') {
    var keys = OT === 'sound' ? ['sound', 'chatsnd', 'vol', 'mvol'] : OT === 'display' ? ['cloth', 'chat'] : ['fine', 'pull'];
    keys.forEach(function (x) { settings[x] = DEFAULTS[x]; });
    save('pool_settings', settings); applyLook();
    if (OT === 'display') { zoomReset(); resize(); }
    optionsWin(); return toast('Settings reset to defaults.', 'good', 1500);
  }
  if (a === 'ohint') { localStorage.removeItem('pool_hint4'); return toast('The tip will show again on your next game.', 'good'); }
  if (a === 'ohelp') return isShown('sRooms') ? setRoomTab('help') : helpWin('play');
  if (a === 'htab') return helpWin(id);
  if (a === 'hopt') return optionsWin('game');
  if (a === 'hdisp') return optionsWin('display');
  if (a === 'hsec') return optionsWin('security');
  if (a === 'hprof') return optionsWin('profile');
  if (a === 'hteams') { closeWin(); return openPage('/teams'); }
  if (a === 'ologout') {
    if (!myTable && !G.st) return logout();
    return Ask.yes({ title: 'Log out?', text: 'You are at a table. Log out anyway?', ok: 'Log out', danger: true }).then(function (y) { if (y) logout(); });
  }
  if (a === 'nickclr') {
    return api('/api/nickname', { nickname: '' }).then(function (d) {
      setMe(d.user); optionsWin(); toast('Display name removed. Players will see your username.', 'good');
    }).catch(fail);
  }
  if (a === 'nick') {
    return api('/api/nickname', { nickname: $('nickIn').value }).then(function (d) {
      setMe(d.user); optionsWin(); toast(d.user.nickname ? 'Display name saved: ' + d.user.nickname : 'Display name removed. Players will see your username.', 'good');
    }).catch(fail);
  }
  if (a === 'uname') {
    var nn = $('unNew').value.trim();
    if (!nn) return toast('Type your new username.', 'foul');
    var up = $('unPass').value;
    return Ask.yes({ title: 'Change your username?', text: 'Your new username will be ' + nn + '. You will use it to log in from now on.', ok: 'Change it' }).then(function (y) {
      return y ? api('/api/username', { username: nn, password: up }) : null;
    }).then(function (d) {
      if (!d) return;
      setMe(d.user); optionsWin(); toast('Username changed. Log in with ' + d.user.username + ' from now on.', 'good', 6000);
    }).catch(fail);
  }
  if (a === 'emset') {
    var em = $('emNew').value.trim();
    if (!em) return toast('Type your email address.', 'foul');
    if (!$('emPass').value) return toast('Type your current password.', 'foul');
    b.disabled = true;
    return api('/api/email/set', { email: em, password: $('emPass').value }).then(function (d) {
      if ($('emNew')) { $('emNew').value = ''; $('emPass').value = ''; }
      toast(d.msg, 'good', 6000);
      return loadMail();
    }).catch(fail).then(function () { b.disabled = false; });
  }
  if (a === 'pw') {
    if (!$('pwOld').value) return toast('Type your current password.', 'foul');
    if ($('pwNew').value.length < 8) return toast('New password must be at least 8 characters.', 'foul');
    if ($('pwNew').value !== $('pwNew2').value) return toast('The two new passwords do not match.', 'foul');
    return api('/api/password', { oldPassword: $('pwOld').value, newPassword: $('pwNew').value })
      .then(function (d) {
        if (d.token) { token = d.token; localStorage.setItem('pool_token', token); } // the old login has just stopped working
        ['pwOld', 'pwNew', 'pwNew2'].forEach(function (x) { if ($(x)) $(x).value = ''; });
        toast('Password changed. Every other device has been logged out.', 'good', 5000);
      }).catch(fail);
  }
  if (a === 'page') return openPage('/player/' + encodeURIComponent(id));
}
$('winB').addEventListener('change', winChange);
$('rBody').addEventListener('change', winChange);
function winChange(e) {
  var id = e.target.id;
  if (id === 'o_wear') {
    var box = e.target, on = box.checked;
    box.disabled = true;
    api('/api/teams/wear', { on: on }).then(function () {
      var pv = $('oWearPrev'); if (pv) pv.style.display = on ? '' : 'none';
      toast(on ? 'Your team tag is on. Everyone can see it.' : 'Your team tag is off.', 'good', 2500);
      loadTags();
    }).catch(function (err) { box.checked = !on; fail(err); }).then(function () { box.disabled = false; });
    return;
  }
  if (id === 'o_flag') {
    var fs = e.target;
    fs.disabled = true;
    api('/api/flag', { flag: fs.value }).then(function (d) {
      setMe(d.user);
      if ($('flagPrev')) $('flagPrev').innerHTML = RK.flag(d.user.flag, 16) || 'No flag';
      toast(d.user.flag ? 'Your flag is saved.' : 'Your flag is off.', 'good', 2000);
    }).catch(function (err) { fs.value = me.flag || ''; fail(err); }).then(function () { fs.disabled = false; });
    return;
  }
  if (id === 'o_sound') { settings.sound = e.target.checked; if (settings.sound) { unlockAudio(); soundBudget = 6; sfx.ding(); } }
  else if (id === 'o_chatsnd') { settings.chatsnd = e.target.checked; if (settings.chatsnd) { unlockAudio(); chatAt = 0; sfx.chat(); } }
  else if (id === 'o_vol') { unlockAudio(); soundBudget = 6; sfx.ding(); return; }
  else return;
  save('pool_settings', settings); toast('Saved.', 'good', 1000);
}
$('winB').addEventListener('input', winInput);
$('rBody').addEventListener('input', winInput);
function winInput(e) {
  var id = e.target.id;
  if (id === 'o_vol' || id === 'o_mvol') {
    var v = clamp(Number(e.target.value) || 0, 0, 100);
    settings[id === 'o_vol' ? 'vol' : 'mvol'] = v;
    if ($(id + 'v')) $(id + 'v').textContent = v + '%';
    save('pool_settings', settings);
  } else if (id === 'nickIn') {
    document.querySelectorAll('.nickPrev').forEach(function (x) { x.textContent = e.target.value.trim() || me.username; });
  }
}

/* ---------- Game ---------- */
function cueBall() { return G.st.balls[0]; }
function myTurn() { return !!G.st && G.you >= 0 && G.st.phase === 'play' && G.st.cur === G.you && !G.anim && !G.sent; }
function setLock(v) { aimLocked = v; $('lockTag').style.display = v ? 'block' : 'none'; }
function setPowerUI(p) { $('pwrFill').style.height = (p * 100) + '%'; }
function setSpin(x, y) { spin = { x: x, y: y }; $('spinDot').style.left = (50 + x * 50) + '%'; $('spinDot').style.top = (50 + y * 50) + '%'; }
function resetLocal() {
  power = 0; setPowerUI(0); setSpin(0, 0); dragging = null; charge = null; setLock(false); lastSent = '';
  aimDisp = aim; powDisp = 0; keyHeld.l = 0; keyHeld.r = 0;
}
function hideWinner() { G.over = false; $('winr').classList.remove('show'); }
function leaveGameView() { Ask.close(); closeWin(); hideWinner(); G.st = null; G.anim = null; G.pots = []; charge = null; dragging = null; show(homeScreen()); renderLobby(); refreshMe(); }
function startGame(m) {
  Ask.close();
  G.st = m.state; G.you = m.you; G.players = m.players; G.opts = m.opts; G.table = m.table;
  G.anim = null; G.pendingOver = null; G.pots = []; G.sent = false; G.oppAim = null; G.match = 0; G.potCount = [0, 0]; BALLS.reset();
  G.online = m.players.map(function (p) { return p.online; });
  G.deadline = Date.now() + m.turnEndsIn;
  setGeo(G.st.mode);
  var c = cueBall(); aim = Math.atan2(H / 2 - c.y, FOOT_X - c.x);
  oppDisp = null;
  closeWin(); hideWinner(); $('gMsgs').innerHTML = '';
  $('spin').style.display = G.opts.spin ? 'block' : 'none';
  resetLocal(); show('sGame'); resize(); updateHUD(); renderGamePlayers();
  if (G.you < 0) { hideHint(); return; }
  if (G.st.isBreak) toast(G.st.cur === G.you ? 'Your break! You can drag the white ball to move it' + (isSnooker() ? ' inside the D.' : '.') : G.players[G.st.cur].name + ' breaks first.', 'good', 4000);
  if (!localStorage.getItem('pool_hint4')) showHint('Move the mouse to aim. Hold the left button for power, then let go to shoot.');
}
function renderGamePlayers() {
  if (!G.st) return;
  var t = null; lobby.tables.forEach(function (x) { if (x.id === G.table) t = x; });
  $('gPlayers').innerHTML = G.players.map(function (p, i) {
    return '<div class="prow">' + avImg(p.avatar) + '<div class="pinfo"><span class="pn" title="' + esc(p.name) + '">' + nameHtml(p.name, p.role, p.bot ? false : (p.id || p.name)) + '</span><span>' + starHtml(p.stars) +
      '</span></div>' + (p.bot || !p.id || (me && p.id === me.id) ? '' : muteBtn(p.id, p.name, p.role, false)) + '<span class="pfl"' + (G.online[i] === false ? ' style="opacity:.3"' : '') + '>' + RK.flag(p.flag, 16) + '</span></div>';
  }).join('') + (t && t.watchers.length ? '<div class="wlist"><span class="dim">Watching:</span> ' + t.watchers.map(function (w) { return nameHtml(w.name, '', w.id); }).join(', ') + '</div>' : '');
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
      var fi = Math.max(0, e[0] - 1), prev = a.frames[fi], prev2 = a.frames[Math.max(0, fi - 1)], bi = e[2], pk = POCKETS[e[3]], n = G.st.balls[bi].n;
      if (n && !G.st.score) { G.potCount[a.shooter]++; updateHUD(); }
      if (prev && prev[bi * 2] !== null) {
        var has2 = prev2 && prev2 !== prev && prev2[bi * 2] !== null;
        addPot(n, bi, prev[bi * 2], prev[bi * 2 + 1], has2 ? prev2[bi * 2] : null, has2 ? prev2[bi * 2 + 1] : null, pk);
      }
    }
  }
  if (a.t >= a.frames.length - 1) {
    G.anim = null; G.st = a.final; lastSent = '';
    // Balls that come back onto the table (re-spotted colours, the 8 after a break, the white after a scratch) leave the pocket
    G.pots.forEach(function (p) { var b = G.st.balls[p.bi]; if (b && !b.potted && p.leave < 0) p.leave = Math.max(p.t, p.t2); });
    var sm = shotMsg(a.msg, a.kind);
    if (sm) toast(sm, a.kind);
    updateHUD();
    if (G.pendingOver) { var o = G.pendingOver; G.pendingOver = null; showOver(o); }
  }
}
function scoreFor(pi) {
  if (!G.st) return 0;
  if (G.st.score) return G.st.score[pi];
  var g = G.st.groups[pi];
  if (G.st.mode === '8ball' && g) return 7 - P.remaining(G.st.balls, g);
  return G.potCount[pi];
}
// The ball (or balls) a player is on: 'red', 'any' colour, a snooker colour 's16' to 's21', 'solid', 'stripe' or a numbered ball
function onBalls(pi) {
  var st = G.st;
  if (st.mode === 'snooker') { var t = P.snookerTarget(st); return t === 'red' ? ['red'] : t === 'colour' ? ['any'] : t ? ['s' + t] : []; }
  if (st.mode === 'straight') return ['every'];
  if (st.mode === '9ball') return [P.lowest(st.balls)];
  var g = st.groups[pi];
  if (!g) return st.isBreak ? [] : ['solid', 'stripe'];
  return P.remaining(st.balls, g) === 0 ? [8] : [g === 'solids' ? 'solid' : 'stripe'];
}
var ICONS = {};
// A small shiny ball for the scoreboard. The name shows when the mouse is over it.
function ballIcon(kind) {
  if (!ICONS[kind]) {
    var z = 56, r = 26, m = z / 2, c = document.createElement('canvas'), x = c.getContext('2d'), T = Math.PI * 2, i;
    var snk = /^s\d+$/.test(kind) ? Number(kind.slice(1)) : 0, num = typeof kind === 'number' ? kind : 0;
    var name = kind === 'red' ? 'On a red' : kind === 'any' ? 'On any colour' : kind === 'every' ? 'Any ball' : snk ? 'On the ' + P.SNOOKER_NAME[snk] : kind === 'solid' ? 'Solids' : kind === 'stripe' ? 'Stripes' : 'On the ' + num + '-ball';
    var col = snk ? ART.SNK[snk] : num ? ART.COLORS[num > 8 ? num - 8 : num] : '#de1818';
    c.width = c.height = z;
    x.beginPath(); x.arc(m, m, r, 0, T); x.clip();
    if (kind === 'any' || kind === 'every') [16, 17, 18, 19, 20, 21].forEach(function (n, j) {
      x.fillStyle = kind === 'every' ? ART.COLORS[j + 1] : ART.SNK[n]; x.beginPath(); x.moveTo(m, m); x.arc(m, m, r + 1, (j - 1.5) * T / 6, (j - 0.5) * T / 6 + 0.02); x.fill();
    });
    else {
      x.fillStyle = kind === 'stripe' || num > 8 ? '#f2f2f0' : col; x.fillRect(0, 0, z, z);
      if (kind === 'stripe' || num > 8) { x.fillStyle = col; x.fillRect(0, m - r * 0.52, z, r * 1.04); }
      if (num) {
        x.fillStyle = '#fff'; x.beginPath(); x.arc(m, m, r * 0.56, 0, T); x.fill();
        x.fillStyle = '#111'; x.font = 'bold 22px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(num, m, m + 1);
      }
    }
    i = x.createRadialGradient(m - r * 0.3, m - r * 0.35, r * 0.1, m, m, r);
    i.addColorStop(0, 'rgba(255,255,255,' + (num ? 0.25 : 0.75) + ')'); i.addColorStop(0.3, 'rgba(255,255,255,.08)'); i.addColorStop(0.65, 'rgba(0,0,0,.06)'); i.addColorStop(1, 'rgba(0,0,0,.6)');
    x.fillStyle = i; x.fillRect(0, 0, z, z);
    if (snk === 21 || num === 8) { x.strokeStyle = 'rgba(190,200,230,.75)'; x.lineWidth = 3; x.beginPath(); x.arc(m, m, r - 1.5, 0, T); x.stroke(); }
    ICONS[kind] = '<img class="onb" src="' + c.toDataURL('image/png') + '" alt="' + name + '" title="' + name + '">';
  }
  return ICONS[kind];
}
// Numbers made of dots, like an electronic scoreboard. Each character is 7 rows of 5 dots.
var DOTS = { 0: [14, 17, 17, 17, 17, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 14, 16, 16, 31], 3: [30, 1, 1, 14, 1, 1, 30], 4: [17, 17, 17, 31, 1, 1, 1], 5: [31, 16, 16, 30, 1, 1, 30], 6: [14, 16, 16, 30, 17, 17, 14],
  7: [31, 1, 1, 2, 4, 4, 4], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 1, 14], '-': [0, 0, 0, 14, 0, 0, 0], ':': [0, 1, 1, 0, 1, 1, 0], '<': [5, 10, 20, 8, 20, 10, 5], '>': [20, 10, 5, 2, 5, 10, 20] };
function dots(el, text, colour, step) {
  var key = text + colour; if (el.getAttribute('data-dots') === key) return;
  el.setAttribute('data-dots', key); el.setAttribute('aria-label', text); el.setAttribute('role', 'img');
  var c = el.querySelector('canvas'); if (!c) { c = document.createElement('canvas'); c.className = 'dots'; el.textContent = ''; el.appendChild(c); }
  var wide = 0, z = 3, x, at = 0;
  text.split('').forEach(function (ch) { wide += ch === ':' ? 2 : 6; });
  c.width = wide * step * z; c.height = 7 * step * z; c.style.width = wide * step + 'px'; c.style.height = 7 * step + 'px';
  x = c.getContext('2d'); x.fillStyle = colour; x.shadowColor = colour; x.shadowBlur = step * z * 0.5;
  text.split('').forEach(function (ch) {
    var g = DOTS[ch] || DOTS['-'], n = ch === ':' ? 1 : 5;
    g.forEach(function (row, j) { for (var i = 0; i < n; i++) if (row >> (n - 1 - i) & 1) { x.beginPath(); x.arc((at + i + 0.5) * step * z, (j + 0.5) * step * z, step * z * 0.41, 0, Math.PI * 2); x.fill(); } });
    at += ch === ':' ? 2 : 6;
  });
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
    el.querySelector('b').textContent = tagTxt(p.bot ? null : p.id) + p.name + (pi === G.you ? ' (you)' : '');
    el.querySelector('.stars').textContent = '★'.repeat(p.stars || 0);
    var sm = el.querySelector('small');
    if (G.online[pi] === false) sm.textContent = 'Disconnected';
    else if (isSnooker()) sm.textContent = G.st.cur === pi && G.st.phase === 'play' ? 'Break ' + (G.st.brk || 0) + ' · ' + P.pointsLeft(G.st) + ' left' : '';
    else if (isStraight()) sm.textContent = '';
    else sm.innerHTML = G.st.mode === '8ball' && !G.st.isBreak ? onBalls(pi).map(ballIcon).join('') : '';
    dots($('sc' + k), String(scoreFor(pi)), '#f2e23a', 5);
  }
  // Next to the clock: the ball the player at the table has to hit
  var on = G.st.phase === 'play' ? onBalls(G.st.cur).map(ballIcon).join('') : '';
  $('onL').innerHTML = $('onR').innerHTML = on;
}
var lastT = '';
function updateTimer() {
  var live = G.st.phase === 'play' && !G.anim, left = 0;
  if (live) left = Math.min(G.opts.timer || 35, Math.max(0, Math.ceil((G.deadline - Date.now()) / 1000)));
  var ss = left % 60, txt = '00:0' + Math.floor(left / 60) + ':' + (ss < 10 ? '0' : '') + ss, key = txt + live + G.st.cur;
  if (key === lastT) return;
  lastT = key;
  var ord = order();
  var led = live && left <= 10 ? '#ff4a3a' : '#22c33c';
  dots($('tTxt'), txt, led, 4.6); dots($('arrL'), '<', led, 4.6); dots($('arrR'), '>', led, 4.6);
  ['arr', 'on'].forEach(function (q) {
    $(q + 'L').classList.toggle('on', live && G.st.cur === ord[0]);
    $(q + 'R').classList.toggle('on', live && G.st.cur === ord[1]);
  });
  $('gTime').classList.toggle('low', live && left <= 10);
}
function showOver(m) {
  Ask.close();
  var spec = G.you < 0, win = m.winner === G.you;
  G.match = m.match || 0;
  if (G.st) G.st.phase = 'over';
  charge = null; power = 0; setPowerUI(0); updateHUD(); updateTimer();
  var wr = m.rate && G.you >= 0 ? m.rate[G.you] : null;
  var rate = spec ? '' : m.vsBot ? 'Practice game: your win rating is not affected.' : wr ? 'Your win rating: ' + (wr[0] !== wr[1] ? wr[0] + '% \u2192 ' : '') + wr[1] + '%' : '';
  G.over = true; closeWin(); hideHint();
  var wp = G.players[m.winner];
  $('wName').textContent = tagTxt(wp.bot ? null : wp.id) + wp.name;
  $('wBtns').innerHTML = (!spec && (m.vsBot || G.match) ? '<button data-wo="again" id="btnAgain">Play again</button>' : '') + '<button data-wo="quit">Quit</button>';
  $('wNote').textContent = [m.reason || '', rate].filter(Boolean).join('  ');
  $('winr').classList.add('show');
  if (win) sfx.win();
  refreshMe();
}
$('wBtns').addEventListener('click', function (e) {
  var b = e.target.closest('[data-wo]'); if (!b || b.disabled) return;
  if (b.getAttribute('data-wo') === 'quit') return leaveGameView();
  if (!G.match) return wsSend({ type: 'create', opts: G.opts });
  if (wsSend({ type: 'rematch', match: G.match })) { b.disabled = true; b.textContent = 'Waiting for opponent...'; }
});
$('btnLobby').addEventListener('click', function () {
  if (!G.st) return leaveGameView();
  if (G.you < 0) { wsSend({ type: 'leave' }); return leaveGameView(); }
  if (G.st.phase !== 'play') return leaveGameView();
  Ask.yes({ title: 'Resign this game?', text: 'Your opponent wins the game.', ok: 'Resign', no: 'Keep playing', danger: true }).then(function (y) {
    if (y && G.st && G.st.phase === 'play') wsSend({ type: 'leave' });
  });
});
$('btnGLogout').addEventListener('click', function () {
  var playing = G.st && G.st.phase === 'play';
  function out() {
    if (playing) wsSend({ type: 'leave' });
    setTimeout(function () { logout(); }, 300);
  }
  if (!playing || G.you < 0) return out();
  Ask.yes({ title: 'Log out?', text: 'You are in the middle of a game. Logging out resigns it, and your opponent wins.', ok: 'Resign and log out', no: 'Keep playing', danger: true }).then(function (y) {
    if (!y) return;
    playing = G.st && G.st.phase === 'play'; out();
  });
});
// Your aim is sent to your opponent and watchers about 16 times a second (their screen glides between updates)
setInterval(function () {
  if (!myTurn() || !ws || ws.readyState !== 1) return;
  var c = cueBall(), key = aim.toFixed(3) + ',' + c.x.toFixed(1) + ',' + c.y.toFixed(1) + ',' + power.toFixed(2);
  if (key === lastSent) return;
  lastSent = key;
  ws.send(JSON.stringify({ type: 'aim', a: +aim.toFixed(4), x: +c.x.toFixed(1), y: +c.y.toFixed(1), p: +power.toFixed(2) }));
}, 60);
function shoot(p) {
  var c = cueBall();
  if (!wsSend({ type: 'shoot', angle: aim, power: p, spinX: spin.x, spinY: spin.y, cueX: c.x, cueY: c.y })) { power = 0; setPowerUI(0); return; }
  G.sent = true; sfx.cue(p); hideHint(); localStorage.setItem('pool_hint4', '1');
}
// Smooth aiming, run every frame
function smoothAim(dt, now) {
  if (myTurn()) {
    var sp = fineSpeed() * (keyHeld.shift ? 4 : 1);
    if (keyHeld.l && now - keyHeld.l > 230) aim -= sp * dt;
    if (keyHeld.r && now - keyHeld.r > 230) aim += sp * dt;
  }
  if (charge) { power = holdPower(charge.t); setPowerUI(power); }
  aimDisp += angDiff(aimDisp, aim) * (1 - Math.exp(-dt * 30));
  powDisp += (power - powDisp) * (1 - Math.exp(-dt * 40));
  var o = G.oppAim;
  if (!o) { oppDisp = null; return; }
  if (!oppDisp) { oppDisp = { a: o.a, x: o.x, y: o.y, p: o.p || 0 }; return; }
  var k = 1 - Math.exp(-dt * 14);
  oppDisp.a += angDiff(oppDisp.a, o.a) * k;
  oppDisp.x += (o.x - oppDisp.x) * k;
  oppDisp.y += (o.y - oppDisp.y) * k;
  oppDisp.p += ((o.p || 0) - oppDisp.p) * k;
}

/* ---------- Drawing the table (table.js does the painting) ---------- */
var BALLS = ART.balls();
function paintTable(c) {
  var cl = CLOTHS[settings.cloth] || CLOTHS.green;
  ART.paint(c, { geo: GEO, W: W, H: H, rail: RAIL, cw: CW, cloth: cl.slice(1), site: SITE_NAME, k: s * dpr });
}
function drawBall(i, n, x, y, scale, alpha, dark) { BALLS.draw(ctx, i, n, x, y, R, s * dpr, isSnooker(), scale, alpha, dark); }
/* ---------- Potted balls: roll into the pocket, drop inside, then rest at the bottom ---------- */
var POT_DROP = 0.32, POT_HOLD = 1.8, POT_FADE = 0.45;
function addPot(n, bi, x, y, x0, y0, pk) {
  var hr = pk.side ? GEO.HOLE_S : GEO.HOLE_C, vx = 0, vy = 0;
  if (x0 !== null) { vx = (x - x0) * PFPS; vy = (y - y0) * PFPS; }
  var sp = Math.sqrt(vx * vx + vy * vy), tx = pk.x - x, ty = pk.y - y, dist = Math.sqrt(tx * tx + ty * ty), dx, dy;
  if (sp > 40) { dx = vx / sp; dy = vy / sp; }
  else if (dist > 0.5) { dx = tx / dist; dy = ty / dist; }
  else { dx = 0; dy = 0; }
  var sgx = pk.x < W / 2 ? -1 : 1, sgy = pk.y < H / 2 ? -1 : 1;
  var ox = pk.side ? 0 : sgx * 0.7071, oy = pk.side ? sgy : sgy * 0.7071;
  var bx = dx + ox, by = dy + oy, bl = Math.sqrt(bx * bx + by * by) || 1;
  bx /= bl; by /= bl;
  var off = Math.max(0, hr - R * 0.74 - 2.5);
  var same = 0;
  G.pots.forEach(function (p) { if (p.cx === pk.x && p.cy === pk.y) same++; });
  var side = same ? ((same % 2) ? 1 : -1) * Math.min(off, 4) : 0;
  var t1 = Math.min(0.3, Math.max(0.06, dist / Math.max(sp, 260)));
  G.pots.push({ n: n, bi: bi, x0: x, y0: y, cx: pk.x, cy: pk.y, hr: hr,
    ex: pk.x + bx * off - by * side, ey: pk.y + by * off + bx * side,
    t: 0, t1: t1, t2: t1 + POT_DROP, hold: n === 0 ? 0.6 : POT_HOLD, leave: -1, thud: false });
}
function potFadeStart(p) { var end = p.t2 + p.hold; return p.leave >= 0 ? Math.min(p.leave, end) : end; }
function potEnd(p) { return potFadeStart(p) + POT_FADE; }
function drawPot(p) {
  var t = p.t, fs = potFadeStart(p), alpha = t <= fs ? 1 : Math.max(0, 1 - (t - fs) / POT_FADE);
  if (alpha <= 0) return;
  if (t < p.t1) {
    var m = t / p.t1, x = p.x0 + (p.cx - p.x0) * m, y = p.y0 + (p.cy - p.y0) * m;
    BALLS.shadow(ctx, x, y, R, (1 - m) * alpha);
    drawBall(p.bi, p.n, x, y, 1, alpha, 0);
    return;
  }
  var d = Math.min(1, (t - p.t1) / (p.t2 - p.t1)), e = 1 - (1 - d) * (1 - d);
  var bx = p.cx + (p.ex - p.cx) * e, by = p.cy + (p.ey - p.cy) * e;
  var settle = t > p.t2 ? Math.min(1, (t - p.t2) / 0.25) : 0;
  var sc = 1 - 0.26 * e + (settle > 0 && settle < 1 ? Math.sin(settle * Math.PI) * 0.035 : 0);
  var dark = 0.15 + 0.45 * e, r = R * sc;
  ctx.save();
  ctx.beginPath(); ctx.arc(p.cx, p.cy, p.hr, 0, Math.PI * 2); ctx.clip();
  drawBall(p.bi, p.n, bx, by, sc, alpha, dark);
  ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.clip();
  var g = ctx.createRadialGradient(p.cx, p.cy, p.hr * 0.15, p.cx, p.cy, p.hr);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.55, 'rgba(0,0,0,' + (0.25 * e).toFixed(3) + ')'); g.addColorStop(1, 'rgba(0,0,0,' + (0.85 * e).toFixed(3) + ')');
  ctx.globalAlpha = alpha; ctx.fillStyle = g; ctx.fillRect(p.cx - p.hr, p.cy - p.hr, p.hr * 2, p.hr * 2);
  ctx.restore();
}
function line(x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
// How far a ball travels in a straight line before it reaches the cushion edge (and the pockets)
function rayEdge(x, y, dx, dy) {
  var t = Infinity;
  if (dx > 1e-9) t = Math.min(t, (W - x) / dx); if (dx < -1e-9) t = Math.min(t, -x / dx);
  if (dy > 1e-9) t = Math.min(t, (H - y) / dy); if (dy < -1e-9) t = Math.min(t, -y / dy);
  return t === Infinity ? 0 : Math.max(0, t);
}
// ...or before it touches another ball (skipA and skipB are ignored)
function rayBall(pos, x, y, dx, dy, skipA, skipB) {
  var best = Infinity;
  for (var i = 0; i < pos.length; i++) {
    if (i === skipA || i === skipB || !pos[i]) continue;
    var fx = x - pos[i].x, fy = y - pos[i].y, bq = fx * dx + fy * dy, cc = fx * fx + fy * fy - 4 * R * R, disc = bq * bq - cc;
    if (disc < 0) continue;
    var t = -bq - Math.sqrt(disc);
    if (t > 0.5 && t < best) best = t;
  }
  return best;
}
function rayLen(pos, x, y, dx, dy, skipA, skipB) { return Math.min(rayEdge(x, y, dx, dy), rayBall(pos, x, y, dx, dy, skipA, skipB)); }
// Aiming guide: line to the ghost ball, then the object ball's path all the way to the cushion or pocket, and the white ball's path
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
  ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,255,255,.85)';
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
    var cosc = dx * nx + dy * ny;
    var ol = rayLen(pos, hb.x, hb.y, nx, ny, hit, 0);
    if (ol > R) line(hb.x + nx * R, hb.y + ny * R, hb.x + nx * ol, hb.y + ny * ol);
    var tx = dx - cosc * nx, ty = dy - cosc * ny, tl = Math.sqrt(tx * tx + ty * ty);
    if (tl > 0.02) {
      tx /= tl; ty /= tl;
      var cl = Math.min(rayLen(pos, gx, gy, tx, ty, 0, hit), (90 + 650 * tl) * mul);
      ctx.strokeStyle = 'rgba(255,255,255,.45)'; line(gx, gy, gx + tx * cl, gy + ty * cl);
    }
  } else if (tw < Infinity) {
    var wx = c.x + dx * tw, wy = c.y + dy * tw;
    line(c.x, c.y, wx, wy);
    ctx.beginPath(); ctx.arc(wx, wy, R, 0, Math.PI * 2); ctx.stroke();
    var rx = dx, ry = dy;
    if (Math.abs(wx - R) < 0.5 || Math.abs(wx - (W - R)) < 0.5) rx = -rx;
    if (Math.abs(wy - R) < 0.5 || Math.abs(wy - (H - R)) < 0.5) ry = -ry;
    var bl = rayLen(pos, wx, wy, rx, ry, 0, -1);
    ctx.strokeStyle = 'rgba(255,255,255,.4)'; line(wx, wy, wx + rx * bl, wy + ry * bl);
  }
}
function drawCue(c, ang, pw, cd) { ART.cue(ctx, c.x, c.y, ang, R + 6 + pw * 95, cd, Math.max(0.75, R / 11.5), s * dpr); }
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
  // The winner screen clears the table: only the white ball stays
  for (i = 0; i < b.length; i++) out.push(b[i].potted || (G.over && b[i].n !== 0) ? null : { x: b[i].x, y: b[i].y });
  if (G.st.cur !== G.you && G.st.ballInHand && oppDisp && out[0]) out[0] = { x: oppDisp.x, y: oppDisp.y };
  return out;
}
function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (bg) ctx.drawImage(bg, 0, 0);
  var k = dpr * s; ctx.setTransform(k, 0, 0, k, dpr * (ox + RAIL * s), dpr * (oy + RAIL * s));
  var pos = positions(), live = G.st.phase === 'play' && !G.anim, i;
  if (live && G.st.ballInHand && G.st.kitchenOnly) {
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    if (G.st.kitchenOnly === 'D') { ctx.beginPath(); ctx.moveTo(HEAD_X, H / 2 - GEO.D_R); ctx.arc(HEAD_X, H / 2, GEO.D_R, -Math.PI / 2, Math.PI / 2); ctx.closePath(); ctx.fill(); }
    else ctx.fillRect(HEAD_X, 0, W - HEAD_X, H);
  }
  G.pots.forEach(drawPot);
  for (i = 0; i < pos.length; i++) if (pos[i]) { BALLS.move(i, pos[i].x, pos[i].y, R, !!G.anim); BALLS.shadow(ctx, pos[i].x, pos[i].y, R); } else BALLS.lost(i);
  for (i = 0; i < pos.length; i++) if (pos[i]) drawBall(i, G.st.balls[i].n, pos[i].x, pos[i].y, 1, 1, 0);
  if (!live || !pos[0]) return;
  var mine = G.you >= 0 && G.st.cur === G.you;
  var ang = mine ? aimDisp : (oppDisp ? oppDisp.a : null), pw = mine ? powDisp : (oppDisp ? oppDisp.p : 0);
  if (ang === null) return;
  if (myTurn() && G.st.ballInHand) {
    ctx.save(); ctx.setLineDash([4, 4]); ctx.lineDashOffset = -pulse * 20; ctx.strokeStyle = 'rgba(255,225,74,.9)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(pos[0].x, pos[0].y, R + 5 + Math.sin(pulse * 4) * 1.5, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  var cd = P.cueById(G.players[G.st.cur].cue);
  if (G.opts.guide) drawGuide(pos, ang, cd.aim); // without the guide there are no lines at all, only the cue
  drawCue(pos[0], ang, pw, cd);
}
function resize() {
  var r = wrap.getBoundingClientRect(); if (!r.width || !r.height) return;
  // Drawn at least twice as fine as the screen, then scaled down, so every edge is smooth
  dpr = Math.max(2, Math.min(window.devicePixelRatio || 1, 3));
  if (r.width * dpr > 3400) dpr = Math.max(1, 3400 / r.width);
  canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
  s = Math.min(r.width / (W + 2 * RAIL), r.height / (H + 2 * RAIL)) * ZOOM;
  ox = (r.width - (W + 2 * RAIL) * s) / 2;
  oy = (r.height - (H + 2 * RAIL) * s) / 2;
  bg = document.createElement('canvas'); bg.width = canvas.width; bg.height = canvas.height;
  var b = bg.getContext('2d'), k = dpr * s;
  b.setTransform(k, 0, 0, k, dpr * (ox + RAIL * s), dpr * (oy + RAIL * s));
  paintTable(b);
}

/* ---------- Mouse controls: aim, hold the left button for power, let go to shoot ---------- */
function toWorld(e) { var r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - ox) / s - RAIL, y: (e.clientY - r.top - oy) / s - RAIL }; }
function setAim(w) { var c = cueBall(), dx = w.x - c.x, dy = w.y - c.y; if (dx * dx + dy * dy > R * R * 0.25) aim = Math.atan2(dy, dx); }
function nearCue(w) { var c = cueBall(); return Math.hypot(w.x - c.x, w.y - c.y) < Math.max(R * 3, 26); }
function moveCue(w) {
  var p = P.clampCue(G.st, w.x, w.y);
  if (p) { var c = cueBall(); c.x = p.x; c.y = p.y; }
}
function cancelCharge(msg) { if (!charge) return; charge = null; power = 0; setPowerUI(0); if (msg) toast('Shot cancelled.', '', 1200); }
canvas.addEventListener('pointerdown', function (e) {
  unlockAudio();
  if (e.button !== 0 || !myTurn()) return;
  var w = toWorld(e);
  canvas.setPointerCapture(e.pointerId);
  if (G.st.ballInHand && nearCue(w)) { dragging = 'cue'; return; }
  if (!aimLocked) setAim(w);
  charge = { t: performance.now() }; power = 0; setPowerUI(0);
});
canvas.addEventListener('pointermove', function (e) {
  if (!myTurn()) return;
  var w = toWorld(e);
  if (dragging === 'cue') { moveCue(w); return; }
  if (charge) return; // the aim stays still while the power fills up
  if (!aimLocked) setAim(w);
});
canvas.addEventListener('pointerup', function (e) {
  if (e.button !== 0) return;
  if (dragging) { dragging = null; return; }
  if (!charge) return;
  power = holdPower(charge.t); charge = null;
  if (power > 0.02 && myTurn()) shoot(power); else { power = 0; setPowerUI(0); }
});
canvas.addEventListener('pointercancel', function () { dragging = null; cancelCharge(false); });
canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); if (charge) return cancelCharge(true); if (myTurn()) setLock(!aimLocked); });
canvas.addEventListener('wheel', function (e) {
  if (!myTurn()) return;
  e.preventDefault(); setLock(true);
  aim += (e.deltaY > 0 ? 1 : -1) * fineStep() * (e.shiftKey ? 5 : 1);
}, { passive: false });
window.addEventListener('blur', function () { cancelCharge(false); dragging = null; keyHeld.l = 0; keyHeld.r = 0; });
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
  if (e.key === 'Escape' && WT && (e.target.id === 'lChatIn' || e.target.id === 'gChatIn')) { setWhisper(null); return; }
  if (e.key === 'Escape' && isFullView() && !charge && !document.fullscreenElement) { var fb = $('xFull'); if (fb) fb.click(); return; }
  if (!isShown('sGame') || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
  if (e.key === 'Escape') { cancelCharge(true); return; }
  if (!myTurn()) return;
  var st = fineStep() * (e.shiftKey ? 5 : 1), now = performance.now();
  keyHeld.shift = e.shiftKey;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
    setLock(true); e.preventDefault();
    if (!e.repeat) { aim -= st; keyHeld.l = now; } else if (!keyHeld.l) keyHeld.l = now;
  } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
    setLock(true); e.preventDefault();
    if (!e.repeat) { aim += st; keyHeld.r = now; } else if (!keyHeld.r) keyHeld.r = now;
  } else if (e.key === ' ' || e.code === 'Space') { setLock(!aimLocked); e.preventDefault(); }
});
window.addEventListener('keyup', function (e) {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') keyHeld.l = 0;
  else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') keyHeld.r = 0;
  else if (e.key === 'Shift') keyHeld.shift = false;
});

/* ---------- Main loop and start-up ---------- */
var last = performance.now();
function frame(t) {
  var dt = Math.min(0.05, (t - last) / 1000); last = t; soundBudget = 6; hitBudget = 3; pulse += dt;
  if (G.st && isShown('sGame')) {
    if (G.anim) stepAnim();
    for (var i = G.pots.length - 1; i >= 0; i--) {
      var pt = G.pots[i];
      pt.t += dt;
      if (!pt.thud && pt.t >= pt.t2) { pt.thud = true; sfx.drop(); }
      if (pt.t >= potEnd(pt)) G.pots.splice(i, 1);
    }
    smoothAim(dt, t);
    if (!G.anim) BALLS.settle(dt);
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
if (qRoom >= 1 && qRoom <= STAFF_ROOM) pendingRoom = qRoom;
if (qRoom || qUser) history.replaceState(null, '', location.pathname);
function startLogin() { show('sLogin'); renderHome(); if (pendingRoom) $('aErr').textContent = 'Log in or register to join your friend in ' + roomName(pendingRoom) + '.'; }
if (token) {
  api('/api/me').then(function (d) { setMe(d.user); afterLogin(); }).catch(function (e) {
    if (e.status === 401) { token = ''; localStorage.removeItem('pool_token'); }
    startLogin(); if (e.status !== 401) $('aErr').textContent = e.message;
  });
} else startLogin();
if (qUser) openProfile(qUser);
if (window.ResizeObserver) new ResizeObserver(resize).observe(wrap);
window.addEventListener('resize', function () { resize(); });
window.dispatchEvent(new Event('resize')); // the page re-fits now that the bar above the game is hidden
requestAnimationFrame(frame);
})();
