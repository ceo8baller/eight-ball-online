/* 8Ballers.org: the small windows that ask "are you sure?" or ask you to type something.
   They replace the plain grey boxes that belong to the browser. Used by the game, Teams, Tournaments and the player pages.
   To use it on a page, add this line before the page's own code:
     <script src="/ask.js"></script>
     Ask.yes({ title, text, ok, danger })          gives true or false
     Ask.text({ title, text, label, ok, danger })  gives what was typed, or null for Cancel
     Ask.link(address)                             shows a link to copy
     Ask.close()                                   closes the window, same as Cancel */
(function () {
'use strict';
if (window.Ask) return;
var CSS = ':host{all:initial}*{box-sizing:border-box;margin:0;padding:0}' +
  'dialog{zoom:var(--z,1);width:460px;max-width:calc(100vw - 32px);margin:auto;border:1px solid rgba(130,155,255,.45);border-radius:18px;overflow:hidden;color:#fff;' +
    'font:15px/1.55 "Segoe UI",system-ui,-apple-system,Arial,sans-serif;background:linear-gradient(180deg,#1a2786,#0b124f);box-shadow:0 30px 80px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.1)}' +
  'dialog[open]{animation:in .16s ease-out}dialog::backdrop{background:rgba(2,5,28,.72);backdrop-filter:blur(3px)}' +
  '@keyframes in{from{opacity:0;transform:translateY(10px) scale(.98)}}@media(prefers-reduced-motion:reduce){dialog[open]{animation:none}}' +
  'header{display:flex;align-items:center;gap:12px;padding:15px 16px 14px 20px;border-bottom:2px solid #f0b010;background:rgba(6,11,48,.55)}' +
  'header i{flex:none;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 35% 30%,#666,#000 62%);box-shadow:0 0 14px rgba(255,213,74,.35)}' +
  'header i b{width:16px;height:16px;border-radius:50%;background:#fff;color:#111;display:grid;place-items:center;font:800 9px Arial}' +
  'h2{flex:1;min-width:0;font-size:18px;line-height:1.3;font-weight:700;color:#ffd54a;overflow-wrap:anywhere}' +
  '.x{flex:none;width:34px;height:34px;border-radius:10px;border:1px solid rgba(130,155,255,.35);background:rgba(255,255,255,.07);color:#fff;font:600 15px/1 Arial;cursor:pointer}.x:hover{background:rgba(255,255,255,.16)}' +
  '.b{padding:18px 20px 4px}.b p{color:#dfe5ff;white-space:pre-line;overflow-wrap:anywhere}' +
  'label{display:block;margin:14px 0 6px;font-size:13px;font-weight:600;color:#b9c5f5}' +
  'input,textarea{display:block;width:100%;padding:11px 13px;border:1px solid rgba(130,155,255,.45);border-radius:11px;background:#080e3f;color:#fff;font:15px/1.4 "Segoe UI",system-ui,Arial,sans-serif;outline:none;resize:none}' +
  'textarea{height:84px}input:focus,textarea:focus{border-color:#ffd54a;box-shadow:0 0 0 3px rgba(255,213,74,.2)}::placeholder{color:#7f8dcb}' +
  '.e{margin-top:10px;padding:9px 12px;border-radius:10px;border:1px solid rgba(255,107,107,.5);background:rgba(220,50,50,.16);color:#ffc9c9;font-size:14px;overflow-wrap:anywhere}.e:empty{display:none}' +
  'footer{display:flex;justify-content:flex-end;gap:10px;padding:16px 20px 20px}' +
  'footer button{min-width:96px;padding:10px 18px;border-radius:11px;border:1px solid rgba(130,155,255,.4);background:rgba(255,255,255,.07);color:#fff;font:700 14px "Segoe UI",system-ui,Arial,sans-serif;cursor:pointer}' +
  'footer button:hover{filter:brightness(1.12);background-color:rgba(255,255,255,.12)}footer .ok{border-color:transparent;background:linear-gradient(180deg,#ffe58a,#f0b010);color:#1a1000}' +
  'footer .ok.red{background:linear-gradient(180deg,#e64848,#a81f1f);color:#fff}button:focus-visible{outline:2px solid rgba(255,213,74,.75);outline-offset:2px}button:disabled{opacity:.45;cursor:default;filter:none}';
var host = null, root = null, dlg = null, cur = null;
function q(s) { return root.querySelector(s); }
function build() {
  host = document.createElement('div'); host.id = 'askBox';
  root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<style>' + CSS + '</style><dialog aria-labelledby="t"><header><i><b>8</b></i><h2 id="t"></h2><button type="button" class="x" aria-label="Close" title="Close">&#10005;</button></header>' +
    '<div class="b"><p></p><label for="f"></label><div class="f"></div><div class="e" role="alert"></div></div>' +
    '<footer><button type="button" class="no"></button><button type="button" class="ok"></button></footer></dialog>';
  document.body.appendChild(host);
  dlg = q('dialog');
  q('.x').addEventListener('click', cancel);
  q('.no').addEventListener('click', cancel);
  q('.ok').addEventListener('click', ok);
  dlg.addEventListener('cancel', function (e) { e.preventDefault(); cancel(); });
  // A click outside the window is Cancel, but only when there is nothing typed that could be lost
  dlg.addEventListener('mousedown', function (e) {
    if (e.target !== dlg || !cur || cur.o.field) return;
    var r = dlg.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) cancel();
  });
  // Clicks in here are not for the page behind it
  ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel'].forEach(function (n) { host.addEventListener(n, function (e) { e.stopPropagation(); }); });
}
// While the window is open, keys belong to it and not to the game behind it
window.addEventListener('keydown', function (e) {
  if (!cur) return;
  e.stopImmediatePropagation();
  if (e.key === 'Escape') { e.preventDefault(); return cancel(); }
  if (e.key !== 'Enter') return;
  if (e.repeat) return e.preventDefault();
  var a = root.activeElement;
  if (a && (a.tagName === 'INPUT' || (a.tagName === 'TEXTAREA' && !e.shiftKey)) && !e.isComposing) { e.preventDefault(); ok(); }
}, true);
window.addEventListener('popstate', function () { done(null); });
function field() { return q('.f').firstChild; }
function check() { var f = field(); q('.ok').disabled = !!(cur && (cur.wait || (cur.o.must && f && !f.value.trim()))); }
function ok() {
  if (!cur || q('.ok').disabled) return;
  var me = cur, f = field(), v = me.o.field ? f.value.trim() : true;
  if (me.o.copy) {
    f.select();
    var good = false; try { good = document.execCommand('copy'); } catch (e) { /* they can still copy it by hand */ }
    if (good) return done(true);
    q('.e').textContent = 'Press Ctrl+C to copy it.'; return;
  }
  if (!me.o.send) return done(v);
  // The answer is checked by the server first. If it is not right, the window stays open and says why.
  me.wait = true; q('.e').textContent = ''; check();
  me.o.send(v).then(function (r) { if (cur === me) done(r || true); }, function (err) {
    if (cur !== me) return;
    me.wait = false; q('.e').textContent = err.message || 'Something went wrong. Please try again.'; check();
    if (field()) { field().focus(); field().select(); }
  });
}
// Cancel, the X and Esc. Not while the server is still answering.
function cancel() { if (cur && !cur.wait) done(null); }
function done(v) {
  if (!cur) return;
  var me = cur; cur = null;
  if (dlg.open) dlg.close();
  me.res(v);
}
function open(o) {
  if (!host) build();
  done(null);
  return new Promise(function (res) {
    cur = { o: o, res: res, wait: false };
    q('h2').textContent = o.title || 'Are you sure?';
    q('p').textContent = o.text || ''; q('p').style.display = o.text ? '' : 'none';
    q('label').textContent = o.label || ''; q('label').style.display = o.label ? '' : 'none';
    q('.e').textContent = ''; q('.f').textContent = '';
    if (o.field) {
      var f = document.createElement(o.lines ? 'textarea' : 'input');
      f.id = 'f'; f.value = o.value || ''; f.placeholder = o.hint || ''; f.autocomplete = 'off'; f.spellcheck = !!o.lines;
      if (o.max) f.maxLength = o.max;
      if (o.copy) f.readOnly = true;
      f.addEventListener('input', function () { q('.e').textContent = ''; check(); });
      q('.f').appendChild(f);
    }
    q('.ok').textContent = o.ok || 'OK'; q('.ok').className = 'ok' + (o.danger ? ' red' : '');
    q('.no').textContent = o.no || 'Cancel';
    check();
    dlg.showModal();
    var a = field() || q(o.danger ? '.no' : '.ok'); a.focus(); if (o.copy) a.select();
  });
}
window.Ask = {
  yes: function (o) { return open(o).then(function (v) { return !!v; }); },
  text: function (o) { o.field = true; return open(o); },
  link: function (u) { return open({ title: 'Copy this link', field: true, copy: true, value: u, ok: 'Copy', no: 'Close' }).then(function (v) { return !!v; }); },
  close: function () { done(null); },
  isOpen: function () { return !!cur; }
};
})();
