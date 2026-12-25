/* 8Ballers.org: the menu at the top of every page (the home page has its own copy inside index.html, because it also runs the game).
   To use it on another page, add this one line anywhere in the page:
     <script src="/menu.js"></script>
   It puts itself at the very top. Its styles are kept apart from the page, so neither can upset the other. */
(function () {
'use strict';
if (window.SiteMenu) return;
var LINKS = [['/', 'Home', 'home'], ['/top', 'Top Players', 'top'], ['/teams', 'Teams', 'teams'], ['/tournaments', 'Tournaments', 'tournaments'], ['/staff', 'Staff Team', 'staff'],
  ['/forum/', 'Forum', 'forum'], ['/?help=1', 'Help', 'help']];
var CSS = ':host{all:initial;display:block;position:sticky;top:0;z-index:900}*{box-sizing:border-box;margin:0;padding:0}' +
  '.bar{zoom:var(--z,1);height:70px;padding:0 16px;font-family:"Segoe UI",system-ui,-apple-system,Arial,sans-serif;color:#fff;background:rgba(6,11,48,.96);border-bottom:2px solid #f0b010;box-shadow:0 8px 24px rgba(0,0,0,.35)}' +
  '.in{display:flex;align-items:center;gap:8px;height:100%;max-width:1182px;margin:0 auto}' +
  '.logo{display:flex;align-items:center;gap:11px;margin-right:auto;font:700 28px Georgia,serif;color:#ffd54a;text-shadow:0 2px 0 #000;text-decoration:none;white-space:nowrap}' +
  '.logo i{width:44px;height:44px;flex:none;border-radius:50%;background:radial-gradient(circle at 35% 30%,#666,#000 62%);display:grid;place-items:center;box-shadow:0 0 18px rgba(255,213,74,.35),0 3px 6px #000}' +
  '.logo b{width:21px;height:21px;border-radius:50%;background:#fff;color:#111;display:grid;place-items:center;font:800 11px Arial;text-shadow:none}' +
  'nav{display:flex;align-self:flex-end;gap:3px}' +
  'nav a{display:inline-flex;align-items:center;height:44px;padding:0 12px;border:1px solid rgba(130,155,255,.35);border-bottom:none;border-radius:8px 8px 0 0;background:linear-gradient(180deg,#2c49cc,#16247f);color:#fff;font-weight:700;font-size:13px;letter-spacing:.03em;text-transform:uppercase;text-decoration:none;white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,.5)}' +
  'nav a:hover{filter:brightness(1.22)}nav a.on{background:linear-gradient(180deg,#ffe58a,#f0b010);color:#1a1000;text-shadow:none;border-color:#ffe9a6}' +
  'a:focus-visible,button:focus-visible{outline:3px solid #fff;outline-offset:2px}' +
  '.user{position:relative;margin-left:6px}.chip{display:flex;align-items:center;gap:9px;padding:4px 14px 4px 4px;border-radius:14px;background:rgba(255,255,255,.05);border:1px solid rgba(130,155,255,.3);color:#fff;font:inherit;cursor:pointer}' +
  '.chip:hover{border-color:#8fa6ff;background:rgba(255,255,255,.09)}.chip img{width:36px;height:36px;border-radius:10px;box-shadow:0 2px 6px #000}' +
  '.chip span{display:flex;flex-direction:column;align-items:flex-start;line-height:1.25}.chip b{font:700 14px Arial,Helvetica,sans-serif;line-height:1.25;max-width:96px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.chip small{color:#ffd54a;font-size:11px;letter-spacing:1px}.chip i{font-style:normal;font-size:11px;color:#9fb0ff}' +
  '.drop{display:none;position:absolute;right:0;top:52px;min-width:190px;padding:6px;border-radius:14px;background:linear-gradient(180deg,#1c2887,#090f42);border:1px solid rgba(130,155,255,.35);box-shadow:0 20px 40px rgba(0,0,0,.6)}.drop.show{display:block}' +
  '.drop a,.drop button{display:block;width:100%;padding:10px 12px;border:none;border-radius:9px;background:none;color:#fff;font:600 14px "Segoe UI",system-ui,Arial,sans-serif;text-align:left;text-decoration:none;cursor:pointer}.drop a:hover,.drop button:hover{background:rgba(255,255,255,.08);color:#ffd54a}.drop hr{border:none;border-top:1px solid rgba(130,155,255,.2);margin:5px 0}' +
  '';
var host = document.createElement('div'), root = host.attachShadow({ mode: 'open' }), user = null;
host.id = 'siteMenu';
root.innerHTML = '<style>' + CSS + '</style><header class="bar"><div class="in"><a class="logo" href="/"><i><b>8</b></i>8Ballers.org</a><nav></nav><div class="user"></div></div></header>';
function el(tag, props, kids) { var e = document.createElement(tag); Object.keys(props || {}).forEach(function (k) { e[k] = props[k]; }); (kids || []).forEach(function (c) { e.appendChild(c); }); return e; }
// Which tab is lit up, worked out from the address
function here() {
  var p = location.pathname;
  if (/^\/forum/.test(p)) return 'forum';
  if (/^\/top/.test(p)) return 'top';
  if (/^\/staff/.test(p)) return 'staff';
  if (/^\/tournaments/.test(p)) return 'tournaments';
  if (/^\/(teams|match)/.test(p)) return 'teams';
  return '';
}
function draw() {
  var nav = root.querySelector('nav'), on = here();
  nav.textContent = '';
  LINKS.forEach(function (l) { nav.appendChild(el('a', { href: l[0], textContent: l[1], className: l[2] === on ? 'on' : '' })); });
}
function drawUser() {
  var box = root.querySelector('.user'), RK = window.Rank, img = el('img', { alt: '' });
  if (RK && RK.avatarURL) img.src = RK.avatarURL(user.avatar); else img.style.display = 'none';
  var drop = el('div', { className: 'drop' }, [el('a', { href: '/', textContent: 'Go to the game' }), el('a', { href: '/player/' + user.id, textContent: 'My Stats' }), el('a', { href: '/teams', textContent: 'Teams' }), el('hr'),
    el('button', { type: 'button', textContent: 'Log out', onclick: function () { try { localStorage.removeItem('pool_token'); } catch (e) { /* nothing saved */ } location.href = '/'; } })]);
  var chip = el('button', { type: 'button', className: 'chip', onclick: function (e) { e.stopPropagation(); drop.classList.toggle('show'); } },
    [img, el('span', {}, [el('b', { textContent: user.name || user.username }), el('small', { textContent: '★'.repeat(user.stars || 0) })]), el('i', { textContent: '▾' })]);
  box.textContent = ''; box.style.display = ''; box.appendChild(chip); box.appendChild(drop);
  document.addEventListener('click', function () { drop.classList.remove('show'); });
}
// Every monitor gets the same size (1), unless the window is too small for the game. Then it goes down in steps of 5%, so
// small changes of the window (a bookmarks bar, another monitor) do not change the text. Same sum as sizeOf() in index.html: change both together.
function scale() {
  var w = document.documentElement.clientWidth, h = window.innerHeight;
  var k = Math.min(1, (w - 36) / 1280, Math.max(0.8, h / 725));
  k = Math.max(0.35, Math.floor(k * 20 + 0.001) / 20);
  document.documentElement.style.setProperty('--z', (k * 1280 / 1182).toFixed(4));
}
function start() {
  document.documentElement.style.overflowY = 'scroll'; // the scrollbar is always there, so pages do not jump sideways
  if (getComputedStyle(document.body).overflowY === 'scroll') document.body.style.overflowY = 'visible'; // the forum's own scrollbar would be a second one
  document.documentElement.style.minHeight = '100%'; // on a short page the background still reaches the bottom of the window
  // Pages with space around the edges: the menu still reaches the edges
  var c = getComputedStyle(document.body);
  host.style.margin = '-' + c.paddingTop + ' -' + c.paddingRight + ' ' + c.paddingTop + ' -' + c.paddingLeft;
  host.style.alignSelf = 'stretch';
  document.body.insertBefore(host, document.body.firstChild);
  root.querySelector('.user').style.display = 'none';
  draw();
  var token = '';
  try { token = localStorage.getItem('pool_token') || ''; } catch (e) { /* storage is off: show the visitor menu */ }
  if (!token) return;
  fetch('/api/me', { headers: { Authorization: 'Bearer ' + token } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    if (!d || !d.user) return;
    user = d.user; draw();
    if (window.Rank) return drawUser();
    var s = el('script', { src: '/rank.js' }); s.onload = s.onerror = drawUser; document.head.appendChild(s); // for the player's picture
  }).catch(function () { /* the visitor menu stays */ });
}
scale(); window.addEventListener('resize', scale);
window.SiteMenu = { update: draw }; // for pages that change address without reloading (Teams)
if (document.body && document.readyState !== 'loading') start(); else document.addEventListener('DOMContentLoaded', start);
})();
