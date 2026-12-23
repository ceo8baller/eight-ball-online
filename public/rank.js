/* Shared site name, star ratings, titles, staff tags and avatars.
   Used by the server (rules) and the browser (drawing).
   34 free HD avatars (256 x 256) with glossy frames, lighting and effects. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rank = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SITE = '8Ballers.org';

  // Stars depend on the win rating (the % of games won, as a whole number like 57). Players get their first stars after STAR_GAMES games.
  var STAR_GAMES = 41;
  // Each line is: stars, win rating needed, and how it is written on the site. 5 stars needs MORE than 90%.
  var STAR_RULES = [[5, 91, 'More than 90%'], [4, 70, '70% or more'], [3, 50, '50% or more'], [2, 30, '30% or more'], [1, 0, 'Under 30%']];
  var TIERS = { 0: 'New player', 1: 'Rookie', 2: 'Amateur', 3: 'Semi-Pro', 4: 'Pro', 5: 'Legend' };
  function stars(w, l) { return (w || 0) + (l || 0) < STAR_GAMES ? 0 : starsFor(winRate(w, l)); }
  function starsFor(wr) {
    for (var i = 0; i < STAR_RULES.length; i++) if (wr >= STAR_RULES[i][1]) return STAR_RULES[i][0];
    return 1;
  }
  function winRate(w, l) { var g = (w || 0) + (l || 0); return g ? Math.round(w * 100 / g) : 0; }

  var ROLES = { admin: { tag: '[Admin]', color: '#ff4b4b' }, mod: { tag: '[Mod]', color: '#ff79d6' } };

  // Saved avatars are stored by number, so the order matters. New ones go at the end.
  // th = [background top, background bottom, centre glow, pattern, frame]
  var AVATARS = [
    { name: 'Cue Ball', d: 'ball', n: 0, th: ['#1e3a8a', '#0b1240', 'rgba(120,170,255,.55)', 'rays', 'silver'] },
    { name: 'Solar 1', d: 'ball', n: 1, th: ['#9a3412', '#1c0a02', 'rgba(255,200,60,.6)', 'rays', 'gold'] },
    { name: 'Royal 4', d: 'ball', n: 4, th: ['#4c1d95', '#12021f', 'rgba(190,120,255,.55)', 'dots', 'gold'] },
    { name: 'Jade 6', d: 'ball', n: 6, th: ['#065f46', '#021a12', 'rgba(80,230,160,.5)', 'rays', 'silver'] },
    { name: 'Sunset 9', d: 'ball', n: 9, th: ['#c2410c', '#3b0a24', 'rgba(255,170,80,.6)', 'rays', 'gold'] },
    { name: 'Violet 12', d: 'ball', n: 12, th: ['#5b21b6', '#0f0524', 'rgba(170,120,255,.55)', 'dots', 'silver'] },
    { name: 'Magic 8', d: 'ball', n: 8, th: ['#1e293b', '#000000', 'rgba(90,140,255,.6)', 'rays', 'gold'] },
    { name: 'Blue Chalk', d: 'chalk', th: ['#1e3a8a', '#0a1033', 'rgba(120,170,255,.5)', 'dots', 'silver'] },
    { name: 'Crossed Cues', d: 'cues', th: ['#15803d', '#052e16', 'rgba(255,255,200,.3)', 'rays', 'gold'] },
    { name: 'The Rack', d: 'rack', th: ['#15803d', '#052e16', 'rgba(255,255,255,.2)', 'felt', 'gold'] },
    { name: 'Corner Pocket', d: 'pocket', th: ['#15803d', '#052e16', 'rgba(255,255,255,.2)', 'felt', 'gold'] },
    { name: 'Inferno 8', d: 'fire', th: ['#7f1d1d', '#140202', 'rgba(255,120,30,.55)', null, '#ff7a1a'] },
    { name: 'Frost 8', d: 'ice', th: ['#7dd3fc', '#0c3a5e', 'rgba(220,250,255,.6)', 'flakes', 'silver'] },
    { name: 'Golden 8', d: 'gold', th: ['#92400e', '#1c0d02', 'rgba(255,215,90,.65)', 'rays', 'gold'] },
    { name: 'Royal Crown', d: 'crown', th: ['#6b21a8', '#1e0533', 'rgba(220,150,255,.5)', 'dots', 'gold'] },
    { name: 'Diamond', d: 'diamond', th: ['#0e7490', '#022c3a', 'rgba(170,245,255,.6)', 'rays', 'silver'] },
    { name: 'Neon 8', d: 'neon', th: ['#2e1065', '#05010f', 'rgba(255,60,220,.35)', 'grid', '#22e6ff'] },
    { name: 'Galaxy', d: 'galaxy', th: ['#312e81', '#050314', null, 'stars', '#a78bfa'] },
    { name: 'Thunder', d: 'bolt', th: ['#312e81', '#030312', 'rgba(250,220,80,.35)', null, '#facc15'] },
    { name: 'Skull', d: 'skull', th: ['#3f3f46', '#09090b', 'rgba(255,60,60,.3)', 'stripes', 'silver'] },
    { name: 'Trophy', d: 'trophy', th: ['#b91c1c', '#2a0505', 'rgba(255,200,80,.5)', 'rays', 'gold'] },
    { name: 'Ruby', d: 'ruby', th: ['#881337', '#1a0209', 'rgba(255,80,120,.55)', 'rays', 'gold'] },
    { name: 'Emerald', d: 'emerald', th: ['#065f46', '#011a10', 'rgba(80,255,160,.5)', 'rays', 'gold'] },
    { name: 'Sapphire', d: 'sapphire', th: ['#1e3a8a', '#020a24', 'rgba(90,150,255,.55)', 'rays', 'silver'] },
    { name: 'Union Jack', d: 'flag', th: ['#012169', '#012169', null, null, 'silver'] },
    { name: 'Champion Shield', d: 'shield', th: ['#1e40af', '#0a1240', 'rgba(255,215,90,.4)', 'rays', 'gold'] },
    { name: 'Bullseye', d: 'target', th: ['#334155', '#0b1220', 'rgba(255,255,255,.25)', 'dots', 'silver'] },
    { name: 'Snooker Red', d: 'sred', th: ['#15803d', '#052e16', 'rgba(255,255,255,.25)', 'felt', 'gold'] },
    { name: 'Ace of Spades', d: 'ace', th: ['#166534', '#03200f', 'rgba(255,255,255,.2)', 'felt', 'gold'] },
    { name: 'Rainbow', d: 'rainbow', th: ['#7dd3fc', '#1d4ed8', null, null, 'silver'] },
    { name: 'Moon', d: 'moon', th: ['#1e3a8a', '#020617', null, 'stars', '#93c5fd'] },
    { name: 'Gold Star', d: 'star', th: ['#ea580c', '#431407', 'rgba(255,220,120,.55)', 'rays', 'gold'] },
    { name: 'The Black', d: 'sblack', th: ['#166534', '#03200f', 'rgba(255,255,230,.35)', 'felt', 'gold'] },
    { name: 'Crystal Orb', d: 'orb', th: ['#4c1d95', '#0b0220', null, 'stars', 'gold'] }
  ];
  AVATARS.forEach(function (a) { a.need = 0; }); // no star locks: all avatars are free

  var COL = { 1: '#f6c21a', 2: '#1d4ed8', 3: '#dc2626', 4: '#6d28d9', 5: '#f97316', 6: '#15803d', 7: '#7f1d1d', 8: '#111111' };
  var GEMS = { ruby: ['#ffc2d1', '#f0174f', '#a10b35', '#5c0420'], emerald: ['#c4ffe0', '#16c26a', '#0a7a40', '#043d20'],
    sapphire: ['#d6e4ff', '#2f6bff', '#1638a8', '#0a1d5c'], diamond: ['#ffffff', '#bff6ff', '#5fd0ea', '#1b7f9c'] };
  var SIZE = 256, K = SIZE / 64, cache = {}, seed = 1;

  /* ---------- Drawing helpers (everything is drawn on a 64 x 64 grid, then scaled up) ---------- */
  function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
  function shade(h, a) {
    var n = parseInt(h.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    function m(c) { return Math.round(a >= 0 ? c + (255 - c) * a : c * (1 + a)); }
    return 'rgb(' + m(r) + ',' + m(g) + ',' + m(b) + ')';
  }
  function lin(x, x0, y0, x1, y1, stops) {
    var g = x.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(function (s) { g.addColorStop(s[0], s[1]); });
    return g;
  }
  function rad(x, x0, y0, r0, x1, y1, r1, stops) {
    var g = x.createRadialGradient(x0, y0, r0, x1, y1, r1);
    stops.forEach(function (s) { g.addColorStop(s[0], s[1]); });
    return g;
  }
  function glow(x, c, b) { x.shadowColor = c; x.shadowBlur = b * K; x.shadowOffsetX = 0; x.shadowOffsetY = 0; }
  function noGlow(x) { x.shadowColor = 'rgba(0,0,0,0)'; x.shadowBlur = 0; }
  function polyPath(x, p) {
    x.beginPath(); x.moveTo(p[0], p[1]);
    for (var i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]);
    x.closePath();
  }
  function poly(x, p, fill) { polyPath(x, p); x.fillStyle = fill; x.fill(); }
  function rr(x, l, t, w, h, r) {
    x.beginPath(); x.moveTo(l + r, t);
    x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r);
    x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath();
  }
  function dots(x, list, col) {
    x.fillStyle = col;
    list.forEach(function (p) { x.beginPath(); x.arc(p[0], p[1], p[2] || 1, 0, 7); x.fill(); });
  }
  function sparkle(x, cx, cy, r) {
    glow(x, 'rgba(255,255,255,.9)', 4); x.fillStyle = '#ffffff';
    x.beginPath(); x.moveTo(cx, cy - r);
    x.quadraticCurveTo(cx, cy, cx + r, cy); x.quadraticCurveTo(cx, cy, cx, cy + r);
    x.quadraticCurveTo(cx, cy, cx - r, cy); x.quadraticCurveTo(cx, cy, cx, cy - r);
    x.fill(); noGlow(x);
  }
  function flake(x, cx, cy, r, al) {
    x.save(); x.translate(cx, cy); x.strokeStyle = 'rgba(255,255,255,' + al + ')'; x.lineWidth = 0.7; x.lineCap = 'round';
    for (var k = 0; k < 6; k++) {
      x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -r);
      x.moveTo(0, -r * 0.55); x.lineTo(r * 0.25, -r * 0.8); x.moveTo(0, -r * 0.55); x.lineTo(-r * 0.25, -r * 0.8);
      x.stroke(); x.rotate(Math.PI / 3);
    }
    x.restore();
  }
  function body(x, cx, cy, r, col) {
    return rad(x, cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r * 1.05, [[0, shade(col, 0.45)], [0.45, col], [1, shade(col, -0.6)]]);
  }
  // A shiny 3D ball: n = number (0 = none), base = colour, rim = glow on the lower edge, flat = no floor shadow
  function ball(x, cx, cy, r, n, base, rim, flat) {
    var col = base || (n === 0 || n > 8 ? '#f5f2e8' : COL[n]);
    if (!flat) {
      x.save(); x.translate(cx + r * 0.1, cy + r * 0.92); x.scale(1, 0.28);
      x.fillStyle = rad(x, 0, 0, 0, 0, 0, r, [[0, 'rgba(0,0,0,.55)'], [1, 'rgba(0,0,0,0)']]);
      x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); x.restore();
    }
    x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
    x.fillStyle = body(x, cx, cy, r, col); x.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    if (n > 8) {
      x.fillStyle = body(x, cx, cy, r, COL[n - 8]);
      x.beginPath(); x.moveTo(cx - r, cy - r * 0.5); x.quadraticCurveTo(cx, cy - r * 0.62, cx + r, cy - r * 0.5);
      x.lineTo(cx + r, cy + r * 0.5); x.quadraticCurveTo(cx, cy + r * 0.62, cx - r, cy + r * 0.5); x.closePath(); x.fill();
    }
    if (n > 0) {
      var dx = cx - r * 0.06, dy = cy - r * 0.08;
      x.fillStyle = rad(x, dx - r * 0.12, dy - r * 0.12, 0, dx, dy, r * 0.46, [[0, '#ffffff'], [1, '#d9d6cc']]);
      x.beginPath(); x.arc(dx, dy, r * 0.46, 0, 7); x.fill();
      x.fillStyle = '#151515'; x.font = 'bold ' + (r * (n > 9 ? 0.44 : 0.56)).toFixed(2) + 'px Arial';
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), dx, dy + r * 0.03);
    }
    x.fillStyle = rad(x, cx - r * 0.35, cy - r * 0.4, r * 0.15, cx, cy, r * 1.02, [[0, 'rgba(255,255,255,0)'], [0.65, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.5)']]);
    x.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    x.fillStyle = rad(x, cx + r * 0.6, cy + r * 0.65, 0, cx + r * 0.6, cy + r * 0.65, r * 0.7, [[0, rim || 'rgba(140,180,255,.45)'], [1, 'rgba(140,180,255,0)']]);
    x.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    x.restore();
    x.save(); x.translate(cx - r * 0.36, cy - r * 0.44); x.rotate(-0.6); x.scale(1, 0.62);
    x.fillStyle = rad(x, 0, 0, 0, 0, 0, r * 0.42, [[0, 'rgba(255,255,255,.75)'], [1, 'rgba(255,255,255,0)']]);
    x.beginPath(); x.arc(0, 0, r * 0.42, 0, 7); x.fill(); x.restore();
    x.fillStyle = 'rgba(255,255,255,.95)'; x.beginPath(); x.ellipse(cx - r * 0.42, cy - r * 0.5, r * 0.11, r * 0.07, -0.6, 0, 7); x.fill();
  }
  function star3d(x, cx, cy, ro, ri, light, dark) {
    var p = [], i;
    for (i = 0; i < 10; i++) { var r = i % 2 ? ri : ro, a = -Math.PI / 2 + i * Math.PI / 5; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
    glow(x, light, 10); polyPath(x, [].concat.apply([], p)); x.fillStyle = dark; x.fill(); noGlow(x);
    for (i = 0; i < 10; i++) { var q = p[(i + 1) % 10]; poly(x, [cx, cy, p[i][0], p[i][1], q[0], q[1]], i % 2 ? dark : light); }
  }
  function gem(x, cx, cy, s, c) {
    var tY = cy - s * 0.55, gY = cy - s * 0.12, bY = cy + s * 0.95, L = cx - s, Rr = cx + s;
    var tl = cx - s * 0.5, tr = cx + s * 0.5, ml = cx - s * 0.22, mr = cx + s * 0.22;
    glow(x, c[1], 12); poly(x, [L, gY, tl, tY, tr, tY, Rr, gY, cx, bY], c[2]); noGlow(x);
    poly(x, [tl, tY, tr, tY, mr, gY, ml, gY], c[0]);
    poly(x, [L, gY, tl, tY, ml, gY], c[1]);
    poly(x, [Rr, gY, tr, tY, mr, gY], c[2]);
    poly(x, [L, gY, ml, gY, cx, bY], c[2]);
    poly(x, [ml, gY, mr, gY, cx, bY], c[1]);
    poly(x, [mr, gY, Rr, gY, cx, bY], c[3]);
    x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 0.6;
    x.beginPath(); x.moveTo(L, gY); x.lineTo(Rr, gY); x.moveTo(tl, tY); x.lineTo(ml, gY); x.lineTo(cx, bY);
    x.lineTo(mr, gY); x.lineTo(tr, tY); x.stroke();
    poly(x, [tl + 2, tY + 1, cx - 2, tY + 1, ml + 1, gY - 1.5], 'rgba(255,255,255,.55)');
    sparkle(x, tr + 2, tY - 1, 3.4); sparkle(x, L + 4, gY + 6, 2);
  }
  function crown(x, cx, by, w, h) {
    var l = cx - w / 2, r = cx + w / 2, ty = by - h;
    glow(x, 'rgba(255,200,60,.8)', 8);
    x.fillStyle = lin(x, 0, ty, 0, by, [[0, '#fff3b0'], [0.5, '#f5c518'], [1, '#a86b00']]);
    x.beginPath(); x.moveTo(l, by); x.lineTo(l - 2, ty + h * 0.2); x.lineTo(cx - w * 0.24, by - h * 0.5); x.lineTo(cx, ty);
    x.lineTo(cx + w * 0.24, by - h * 0.5); x.lineTo(r + 2, ty + h * 0.2); x.lineTo(r, by); x.closePath(); x.fill(); noGlow(x);
    x.fillStyle = lin(x, 0, by - 4, 0, by, [[0, '#ffe58a'], [1, '#8a5a00']]); x.fillRect(l, by - 4, w, 4);
    [[l - 2, ty + h * 0.2, '#ef4444'], [cx, ty, '#3b82f6'], [r + 2, ty + h * 0.2, '#22c55e']].forEach(function (j) { ball(x, j[0], j[1], 2.2, 0, j[2], null, true); });
    [[cx - 8, by - 2, '#ef4444'], [cx, by - 2, '#22c55e'], [cx + 8, by - 2, '#3b82f6']].forEach(function (j) { ball(x, j[0], j[1], 1.5, 0, j[2], null, true); });
  }
  // A pool cue from the butt (x0, y0) to the tip (x1, y1)
  function cue(x, x0, y0, x1, y1, w) {
    w = w || 1;
    var dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy);
    x.save(); x.translate(x0, y0); x.rotate(Math.atan2(dy, dx));
    function hw(t) { return (2.6 - 1.3 * t / L) * w; }
    function seg(a, b, fill) { x.beginPath(); x.moveTo(a, -hw(a)); x.lineTo(b, -hw(b)); x.lineTo(b, hw(b)); x.lineTo(a, hw(a)); x.closePath(); x.fillStyle = fill; x.fill(); }
    glow(x, 'rgba(0,0,0,.6)', 3); seg(0, L, '#000000'); noGlow(x);
    seg(0, L * 0.42, lin(x, 0, -3 * w, 0, 3 * w, [[0, '#7a3b14'], [0.5, '#3b1606'], [1, '#1a0802']]));
    seg(L * 0.06, L * 0.09, '#d4af37'); seg(L * 0.4, L * 0.42, '#d4af37');
    seg(L * 0.42, L - 4, lin(x, 0, -3 * w, 0, 3 * w, [[0, '#fff1cc'], [0.5, '#e2bf86'], [1, '#a9783f']]));
    seg(L - 4, L - 1.4, '#f5f5f0'); seg(L - 1.4, L, '#3b82f6'); seg(0, L * 0.025, '#111111');
    x.restore();
  }
  function shieldPath(x, s) {
    x.save(); x.translate(32, 33); x.scale(s, s);
    x.beginPath(); x.moveTo(0, -28); x.lineTo(22, -20); x.lineTo(20, 2); x.quadraticCurveTo(16, 18, 0, 27);
    x.quadraticCurveTo(-16, 18, -20, 2); x.lineTo(-22, -20); x.closePath();
    x.restore();
  }
  function cloud(x, cx, cy) {
    x.fillStyle = rad(x, cx - 2, cy - 4, 1, cx, cy, 10, [[0, '#ffffff'], [1, '#c7dcff']]);
    [[-6, 2, 5], [0, -2, 6.5], [6, 2, 5], [0, 3, 5]].forEach(function (c) { x.beginPath(); x.arc(cx + c[0], cy + c[1], c[2], 0, 7); x.fill(); });
  }
  function spot(x) { x.fillStyle = rad(x, 32, 8, 0, 32, 20, 40, [[0, 'rgba(255,255,230,.35)'], [1, 'rgba(255,255,230,0)']]); x.fillRect(0, 0, 64, 64); }
  function flames(x, layers) {
    var xs = [-6, 4, 14, 24, 34, 44, 54], hs = [34, 46, 38, 54, 42, 48, 36];
    layers.forEach(function (Ly) {
      glow(x, Ly[0], 6); x.fillStyle = Ly[0];
      xs.forEach(function (x0, k) {
        var w = 16, h = hs[k] * Ly[1] + 6;
        x.beginPath(); x.moveTo(x0, 66);
        x.bezierCurveTo(x0, 66 - h * 0.55, x0 + w * 0.25, 66 - h * 0.75, x0 + w * 0.5, 66 - h);
        x.bezierCurveTo(x0 + w * 0.65, 66 - h * 0.6, x0 + w, 66 - h * 0.45, x0 + w, 66);
        x.closePath(); x.fill();
      });
    });
    noGlow(x);
  }

  /* ---------- Background card, glass shine and metal frame ---------- */
  function shell(x, t) {
    var p = t[3], i, j;
    rr(x, 1, 1, 62, 62, 12); x.save(); x.clip();
    x.fillStyle = lin(x, 0, 0, 64, 64, [[0, t[0]], [1, t[1]]]); x.fillRect(0, 0, 64, 64);
    if (p === 'rays') {
      x.save(); x.translate(32, 32); x.fillStyle = 'rgba(255,255,255,.07)';
      for (i = 0; i < 16; i++) { x.rotate(Math.PI / 8); x.beginPath(); x.moveTo(0, 0); x.lineTo(60, -7); x.lineTo(60, 7); x.closePath(); x.fill(); }
      x.restore();
    } else if (p === 'dots') {
      x.fillStyle = 'rgba(255,255,255,.09)';
      for (j = 0; j < 11; j++) for (i = 0; i < 12; i++) { x.beginPath(); x.arc(i * 6 + (j % 2 ? 3 : 0), j * 6 + 2, 0.8, 0, 7); x.fill(); }
    } else if (p === 'grid') {
      x.strokeStyle = 'rgba(34,230,255,.18)'; x.lineWidth = 0.5; x.beginPath();
      for (i = 0; i <= 64; i += 8) { x.moveTo(i, 0); x.lineTo(i, 64); x.moveTo(0, i); x.lineTo(64, i); }
      x.stroke();
    } else if (p === 'stripes') {
      x.strokeStyle = 'rgba(255,255,255,.05)'; x.lineWidth = 3; x.beginPath();
      for (i = -64; i < 64; i += 8) { x.moveTo(i, 0); x.lineTo(i + 64, 64); }
      x.stroke();
    } else if (p === 'stars') {
      for (i = 0; i < 40; i++) {
        x.fillStyle = 'rgba(255,255,255,' + (0.3 + rnd() * 0.7).toFixed(2) + ')';
        x.beginPath(); x.arc(rnd() * 64, rnd() * 64, 0.3 + rnd() * 0.7, 0, 7); x.fill();
      }
    } else if (p === 'felt') {
      for (i = 0; i < 260; i++) { x.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.05)'; x.fillRect(rnd() * 64, rnd() * 64, 0.6, 0.6); }
    } else if (p === 'flakes') {
      [[10, 10, 3], [54, 12, 2.5], [8, 40, 2], [56, 44, 3], [30, 6, 2]].forEach(function (f) { flake(x, f[0], f[1], f[2], 0.35); });
    }
    if (t[2]) { x.fillStyle = rad(x, 32, 30, 2, 32, 30, 34, [[0, t[2]], [1, 'rgba(0,0,0,0)']]); x.fillRect(0, 0, 64, 64); }
  }
  function finish(x, t) {
    noGlow(x);
    x.fillStyle = rad(x, 32, 32, 22, 32, 32, 46, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.5)']]); x.fillRect(0, 0, 64, 64);
    x.beginPath(); x.moveTo(0, 0); x.lineTo(64, 0); x.lineTo(64, 18); x.quadraticCurveTo(32, 28, 0, 20); x.closePath();
    x.fillStyle = lin(x, 0, 0, 0, 24, [[0, 'rgba(255,255,255,.22)'], [1, 'rgba(255,255,255,0)']]); x.fill();
    x.restore();
    var f = t[4], c = f === 'gold' ? ['#fff6c2', '#e0a920', '#8a5a00', '#ffd76a'] : f === 'silver' ? ['#ffffff', '#b8c2d6', '#5d6a85', '#e6ecf7']
      : [shade(f, 0.6), f, shade(f, -0.45), shade(f, 0.3)];
    rr(x, 1.6, 1.6, 60.8, 60.8, 11.4); x.lineWidth = 3.2;
    x.strokeStyle = lin(x, 0, 0, 64, 64, [[0, c[0]], [0.35, c[1]], [0.7, c[2]], [1, c[3]]]); x.stroke();
    rr(x, 3.6, 3.6, 56.8, 56.8, 9.6); x.lineWidth = 0.7; x.strokeStyle = 'rgba(255,255,255,.3)'; x.stroke();
  }

  /* ---------- The pictures ---------- */
  var ART = {
    ball: function (x, a) { ball(x, 32, 31, 21, a.n, null, a.th[2]); sparkle(x, 51, 13, 3.4); sparkle(x, 13, 50, 2.2); },
    chalk: function (x) {
      x.fillStyle = rad(x, 32, 48, 0, 32, 48, 22, [[0, 'rgba(120,170,255,.45)'], [1, 'rgba(120,170,255,0)']]); x.fillRect(0, 0, 64, 64);
      glow(x, 'rgba(0,0,0,.6)', 6);
      poly(x, [14, 26, 33, 16, 52, 26, 33, 36], lin(x, 14, 16, 52, 36, [[0, '#a9cbff'], [1, '#5d8fe8']])); noGlow(x);
      poly(x, [14, 26, 33, 36, 33, 56, 14, 46], lin(x, 14, 0, 33, 0, [[0, '#2f5fc4'], [1, '#3d74dc']]));
      poly(x, [33, 36, 52, 26, 52, 46, 33, 56], lin(x, 33, 0, 52, 0, [[0, '#1d4aa3'], [1, '#163a85']]));
      x.fillStyle = rad(x, 33, 26, 1, 33, 26, 9, [[0, '#eef5ff'], [0.6, '#b9d2ff'], [1, 'rgba(185,210,255,0)']]);
      x.beginPath(); x.ellipse(33, 26, 9, 4.6, 0, 0, 7); x.fill();
      x.strokeStyle = 'rgba(255,255,255,.45)'; x.lineWidth = 0.7;
      x.beginPath(); x.moveTo(14, 26); x.lineTo(33, 36); x.lineTo(52, 26); x.moveTo(33, 36); x.lineTo(33, 56); x.stroke();
      dots(x, [[12, 54, 0.8], [20, 58, 0.6], [46, 56, 0.7], [54, 52, 0.6], [40, 59, 0.5]], 'rgba(190,215,255,.8)');
      sparkle(x, 50, 12, 3);
    },
    cues: function (x) { cue(x, 9, 57, 55, 11); cue(x, 55, 57, 9, 11); ball(x, 32, 40, 11, 8); sparkle(x, 52, 30, 2.6); },
    rack: function (x) {
      var cy0 = 38.53, ax = 15.2, top = 21, sp = 7.6, r = 3.8, k = 0, row, j;
      function tri(f) { return [32, cy0 + (top - cy0) * f, 32 - ax * f, cy0 + 8.77 * f, 32 + ax * f, cy0 + 8.77 * f]; }
      glow(x, 'rgba(0,0,0,.6)', 6); poly(x, tri(1.86), lin(x, 0, 6, 0, 56, [[0, '#c0743a'], [0.5, '#8a4a1c'], [1, '#4a2208']])); noGlow(x);
      poly(x, tri(1.5), '#0d5c2a');
      polyPath(x, tri(1.86)); x.strokeStyle = 'rgba(255,220,170,.35)'; x.lineWidth = 0.8; x.stroke();
      var order = [1, 9, 2, 10, 8, 3, 11, 7, 14, 4, 5, 13, 15, 6, 12];
      for (row = 0; row < 5; row++) for (j = 0; j <= row; j++) ball(x, 32 + (j - row / 2) * sp, top + row * sp * 0.866, r, order[k++], null, null, true);
    },
    pocket: function (x) {
      x.fillStyle = lin(x, 0, 0, 0, 20, [[0, '#8a3d16'], [1, '#3b1505']]); x.fillRect(0, 0, 64, 19);
      x.fillStyle = lin(x, 0, 0, 20, 0, [[0, '#8a3d16'], [1, '#3b1505']]); x.fillRect(0, 0, 19, 64);
      x.fillStyle = lin(x, 0, 19, 0, 24, [[0, '#22c55e'], [1, '#0f6b32']]); x.fillRect(19, 19, 45, 5);
      x.fillStyle = lin(x, 19, 0, 24, 0, [[0, '#22c55e'], [1, '#0f6b32']]); x.fillRect(19, 19, 5, 45);
      [[42, 9.5], [56, 9.5], [9.5, 42], [9.5, 56]].forEach(function (d) { poly(x, [d[0], d[1] - 2, d[0] + 1.4, d[1], d[0], d[1] + 2, d[0] - 1.4, d[1]], '#f1d27a'); });
      glow(x, 'rgba(0,0,0,.8)', 6);
      x.fillStyle = rad(x, 17, 17, 2, 17, 17, 16, [[0, '#000000'], [0.75, '#0a0a0a'], [1, '#3a2a1a']]);
      x.beginPath(); x.arc(17, 17, 15, 0, 7); x.fill(); noGlow(x);
      x.strokeStyle = '#5a3a1e'; x.lineWidth = 2; x.beginPath(); x.arc(17, 17, 15.5, 0, 7); x.stroke();
      x.strokeStyle = 'rgba(255,255,255,.25)'; x.lineWidth = 1.2; x.lineCap = 'round';
      x.beginPath(); x.moveTo(47, 49); x.lineTo(57, 59); x.moveTo(51, 43); x.lineTo(60, 52); x.moveTo(43, 51); x.lineTo(52, 60); x.stroke();
      ball(x, 33, 33, 11, 3);
    },
    fire: function (x) {
      flames(x, [['#b91c1c', 1], ['#f97316', 0.78], ['#fde047', 0.52]]);
      ball(x, 32, 34, 18, 8, null, 'rgba(255,140,40,.85)');
      glow(x, '#ff9a3c', 4); dots(x, [[10, 20, 0.9], [54, 16, 1.1], [48, 8, 0.7], [16, 8, 0.8], [58, 30, 0.7]], '#ffb347'); noGlow(x);
    },
    ice: function (x) {
      [[2, 64, 10, 34, 20, 64], [44, 64, 54, 30, 64, 64], [16, 64, 24, 44, 32, 64], [34, 64, 42, 46, 50, 64]].forEach(function (p) {
        polyPath(x, p); x.fillStyle = lin(x, 0, 30, 0, 64, [[0, 'rgba(240,252,255,.8)'], [1, 'rgba(120,200,240,.3)']]); x.fill();
        x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = 0.6; x.stroke();
      });
      ball(x, 32, 30, 19, 8, '#10324f', 'rgba(170,240,255,.9)');
      x.save(); x.beginPath(); x.arc(32, 30, 19, 0, 7); x.clip();
      x.strokeStyle = 'rgba(225,250,255,.6)'; x.lineWidth = 0.7; x.beginPath();
      x.moveTo(14, 36); x.lineTo(20, 33); x.lineTo(19, 28); x.moveTo(20, 33); x.lineTo(25, 35);
      x.moveTo(50, 22); x.lineTo(45, 25); x.lineTo(46, 30); x.moveTo(45, 25); x.lineTo(41, 22); x.stroke();
      x.restore();
      flake(x, 11, 12, 5, 0.9); flake(x, 54, 52, 3.5, 0.8); sparkle(x, 50, 10, 3);
    },
    gold: function (x) {
      ball(x, 32, 31, 21, 8, '#e0a81e', 'rgba(255,240,170,.7)');
      sparkle(x, 51, 12, 3.6); sparkle(x, 12, 48, 2.6); sparkle(x, 50, 50, 2);
    },
    crown: function (x) { ball(x, 32, 41, 17, 8, null, 'rgba(220,150,255,.6)'); crown(x, 32, 25, 30, 17); sparkle(x, 53, 30, 2.4); },
    diamond: function (x) { gem(x, 32, 33, 22, GEMS.diamond); sparkle(x, 12, 14, 2.4); },
    ruby: function (x) { gem(x, 32, 33, 22, GEMS.ruby); },
    emerald: function (x) { gem(x, 32, 33, 22, GEMS.emerald); },
    sapphire: function (x) { gem(x, 32, 33, 22, GEMS.sapphire); },
    neon: function (x) {
      x.lineWidth = 2.4;
      glow(x, '#ff3fd8', 6); x.strokeStyle = '#ff8af0'; x.beginPath(); x.arc(32, 32, 26, 0, 7); x.stroke();
      glow(x, '#22e6ff', 6); x.strokeStyle = '#9ff6ff'; x.beginPath(); x.arc(32, 32, 21.5, 0, 7); x.stroke();
      noGlow(x);
      ball(x, 32, 32, 16, 8, null, 'rgba(255,80,230,.7)', true);
      sparkle(x, 54, 10, 2.6);
    },
    galaxy: function (x) {
      x.fillStyle = rad(x, 18, 20, 0, 18, 20, 24, [[0, 'rgba(255,90,200,.55)'], [1, 'rgba(255,90,200,0)']]); x.fillRect(0, 0, 64, 64);
      x.fillStyle = rad(x, 46, 46, 0, 46, 46, 26, [[0, 'rgba(60,140,255,.55)'], [1, 'rgba(60,140,255,0)']]); x.fillRect(0, 0, 64, 64);
      var rg = lin(x, 4, 0, 60, 0, [[0, 'rgba(255,210,120,.2)'], [0.5, '#ffe7a8'], [1, 'rgba(255,210,120,.2)']]);
      x.lineWidth = 2.6; x.strokeStyle = rg;
      x.beginPath(); x.ellipse(32, 33, 28, 8, -0.35, Math.PI, Math.PI * 2); x.stroke();
      ball(x, 32, 33, 15.5, 8, null, 'rgba(190,140,255,.8)', true);
      x.lineWidth = 2.6; x.strokeStyle = rg;
      x.beginPath(); x.ellipse(32, 33, 28, 8, -0.35, 0, Math.PI); x.stroke();
      sparkle(x, 52, 12, 3); sparkle(x, 10, 50, 2.2);
    },
    bolt: function (x) {
      [[8, 12, 11], [20, 7, 11], [34, 9, 13], [48, 6, 11], [60, 12, 10]].forEach(function (c) {
        x.fillStyle = rad(x, c[0], c[1] - c[2] * 0.4, 1, c[0], c[1], c[2], [[0, '#4a4f86'], [1, '#1b1e3d']]);
        x.beginPath(); x.arc(c[0], c[1], c[2], 0, 7); x.fill();
      });
      var bp = [38, 12, 19, 37, 30, 37, 23, 60, 47, 29, 35, 29, 44, 12];
      glow(x, '#facc15', 12); poly(x, bp, lin(x, 0, 12, 0, 60, [[0, '#ffffff'], [0.5, '#fde047'], [1, '#f59e0b']])); noGlow(x);
      poly(x, [38, 12, 19, 37, 24, 37, 41, 13], 'rgba(255,255,255,.55)');
      glow(x, '#fde047', 4); dots(x, [[14, 46, 1], [52, 42, 1.2], [48, 54, 0.8], [12, 30, 0.8]], '#fde047'); noGlow(x);
    },
    skull: function (x) {
      cue(x, 9, 58, 55, 10, 0.8); cue(x, 55, 58, 9, 10, 0.8);
      glow(x, 'rgba(255,40,40,.45)', 10);
      x.fillStyle = rad(x, 26, 17, 2, 32, 28, 24, [[0, '#fffdf2'], [0.7, '#e6dec6'], [1, '#a39a80']]);
      x.beginPath(); x.arc(32, 27, 17, 0, 7); x.fill(); rr(x, 22, 34, 20, 15, 4); x.fill(); noGlow(x);
      x.fillStyle = '#0b0b0b';
      x.beginPath(); x.ellipse(25, 28, 5, 6, 0.1, 0, 7); x.fill();
      x.beginPath(); x.ellipse(39, 28, 5, 6, -0.1, 0, 7); x.fill();
      glow(x, '#ff2a2a', 6); x.fillStyle = '#ff4d4d';
      x.beginPath(); x.arc(25, 29, 1.8, 0, 7); x.fill();
      x.beginPath(); x.arc(39, 29, 1.8, 0, 7); x.fill(); noGlow(x);
      poly(x, [32, 33, 29.5, 39, 34.5, 39], '#141414');
      x.strokeStyle = '#7a705a'; x.lineWidth = 0.8; x.beginPath(); x.moveTo(23, 44); x.lineTo(41, 44);
      [27, 32, 37].forEach(function (k) { x.moveTo(k, 41); x.lineTo(k, 48); });
      x.stroke();
      x.strokeStyle = 'rgba(90,80,60,.75)'; x.lineWidth = 0.7;
      x.beginPath(); x.moveTo(37, 11); x.lineTo(35, 16); x.lineTo(38, 19); x.lineTo(36, 23); x.stroke();
    },
    trophy: function (x) {
      var gold = lin(x, 15, 0, 49, 0, [[0, '#8a5a00'], [0.3, '#ffe9a0'], [0.55, '#f5c518'], [1, '#7a4a00']]);
      x.lineWidth = 3.2; x.strokeStyle = '#e0a920';
      x.beginPath(); x.arc(16.5, 20, 7, Math.PI * 0.5, Math.PI * 1.5); x.stroke();
      x.beginPath(); x.arc(47.5, 20, 7, -Math.PI * 0.5, Math.PI * 0.5); x.stroke();
      glow(x, 'rgba(255,200,60,.7)', 8);
      x.fillStyle = gold; x.beginPath(); x.moveTo(15, 9); x.lineTo(49, 9); x.quadraticCurveTo(49, 38, 32, 41);
      x.quadraticCurveTo(15, 38, 15, 9); x.fill(); noGlow(x);
      x.fillStyle = lin(x, 0, 8, 0, 12, [[0, '#fff6c2'], [1, '#c98a00']]); x.beginPath(); x.ellipse(32, 9.5, 17, 2.6, 0, 0, 7); x.fill();
      x.fillStyle = gold; x.fillRect(29, 40, 6, 8);
      x.fillStyle = lin(x, 0, 48, 0, 58, [[0, '#5a2d0c'], [1, '#2a1204']]); rr(x, 19, 48, 26, 10, 2); x.fill();
      x.fillStyle = lin(x, 24, 0, 40, 0, [[0, '#a87a10'], [0.5, '#fff1a8'], [1, '#a87a10']]); x.fillRect(24, 51, 16, 4);
      ball(x, 32, 23, 7.5, 8, null, null, true);
      x.fillStyle = 'rgba(255,255,255,.45)'; x.beginPath(); x.ellipse(21, 20, 2, 7, 0.15, 0, 7); x.fill();
      [[8, 12, '#38bdf8', 0.5], [56, 14, '#f472b6', -0.6], [10, 44, '#4ade80', 0.9], [54, 40, '#facc15', 0.3], [52, 28, '#a78bfa', -0.2], [12, 28, '#fb923c', 0.7]].forEach(function (c) {
        x.save(); x.translate(c[0], c[1]); x.rotate(c[3]); x.fillStyle = c[2]; x.fillRect(-1.6, -0.8, 3.2, 1.6); x.restore();
      });
      sparkle(x, 44, 15, 3);
    },
    flag: function (x) {
      x.fillStyle = '#012169'; x.fillRect(0, 0, 64, 64);
      x.lineCap = 'butt';
      x.beginPath(); x.moveTo(0, 0); x.lineTo(64, 64); x.moveTo(64, 0); x.lineTo(0, 64);
      x.strokeStyle = '#ffffff'; x.lineWidth = 11; x.stroke();
      x.strokeStyle = '#c8102e'; x.lineWidth = 4; x.stroke();
      x.fillStyle = '#ffffff'; x.fillRect(26, 0, 12, 64); x.fillRect(0, 26, 64, 12);
      x.fillStyle = '#c8102e'; x.fillRect(28.5, 0, 7, 64); x.fillRect(0, 28.5, 64, 7);
      x.fillStyle = lin(x, 0, 0, 64, 0, [[0, 'rgba(0,0,0,.25)'], [0.2, 'rgba(255,255,255,.12)'], [0.45, 'rgba(0,0,0,.15)'], [0.7, 'rgba(255,255,255,.12)'], [1, 'rgba(0,0,0,.25)']]);
      x.fillRect(0, 0, 64, 64);
      x.lineCap = 'round';
      ball(x, 32, 32, 14, 8);
    },
    shield: function (x) {
      glow(x, 'rgba(0,0,0,.6)', 6); shieldPath(x, 1);
      x.fillStyle = lin(x, 10, 0, 54, 0, [[0, '#8a5a00'], [0.3, '#ffe9a0'], [0.6, '#e0a920'], [1, '#7a4a00']]); x.fill(); noGlow(x);
      shieldPath(x, 0.82); x.fillStyle = lin(x, 0, 8, 0, 58, [[0, '#2563eb'], [1, '#0b1e5b']]); x.fill();
      x.save(); shieldPath(x, 0.82); x.clip(); x.fillStyle = 'rgba(255,255,255,.1)'; x.fillRect(0, 0, 32, 64); x.restore();
      star3d(x, 32, 31, 12, 5, '#fff6c2', '#e0a920');
      sparkle(x, 50, 10, 3);
    },
    target: function (x) {
      glow(x, 'rgba(0,0,0,.7)', 6); x.fillStyle = '#1f2937'; x.beginPath(); x.arc(32, 32, 29, 0, 7); x.fill(); noGlow(x);
      [[27.5, '#f8fafc'], [23, '#dc2626'], [18, '#f8fafc'], [13, '#dc2626'], [8.5, '#f8fafc']].forEach(function (c) {
        x.fillStyle = c[1]; x.beginPath(); x.arc(32, 32, c[0], 0, 7); x.fill();
      });
      x.fillStyle = rad(x, 22, 20, 2, 32, 32, 30, [[0, 'rgba(255,255,255,.35)'], [0.6, 'rgba(255,255,255,0)'], [1, 'rgba(0,0,0,.35)']]);
      x.beginPath(); x.arc(32, 32, 27.5, 0, 7); x.fill();
      ball(x, 32, 32, 6.5, 8, null, null, true);
      sparkle(x, 52, 11, 3);
    },
    sred: function (x) { spot(x); ball(x, 32, 33, 21, 0, '#d0112b', 'rgba(255,170,170,.5)'); sparkle(x, 51, 12, 3); },
    sblack: function (x) { spot(x); ball(x, 32, 33, 21, 0, '#1c1c1c', 'rgba(150,200,255,.6)'); sparkle(x, 51, 12, 3); },
    ace: function (x) {
      x.save(); x.translate(32, 33); x.rotate(-0.12);
      glow(x, 'rgba(0,0,0,.6)', 8); rr(x, -17, -25, 34, 50, 4);
      x.fillStyle = lin(x, 0, -25, 0, 25, [[0, '#ffffff'], [1, '#e6e1d3']]); x.fill(); noGlow(x);
      rr(x, -15, -23, 30, 46, 3); x.strokeStyle = '#c9a227'; x.lineWidth = 0.8; x.stroke();
      x.beginPath(); x.moveTo(0, -13); x.bezierCurveTo(7, -5, 13, -1, 11, 6); x.bezierCurveTo(9.5, 11.5, 3, 11.5, 0, 7.5);
      x.bezierCurveTo(-3, 11.5, -9.5, 11.5, -11, 6); x.bezierCurveTo(-13, -1, -7, -5, 0, -13); x.closePath();
      x.fillStyle = lin(x, 0, -13, 0, 12, [[0, '#4a4a4a'], [1, '#000000']]); x.fill();
      poly(x, [0, 5, 4, 15, -4, 15], '#111111');
      x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.ellipse(-4, -2, 2.4, 4, -0.5, 0, 7); x.fill();
      x.fillStyle = '#111111'; x.font = 'bold 7px Georgia'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('A', -11, -18);
      x.save(); x.translate(11, 18); x.rotate(Math.PI); x.fillText('A', 0, 0); x.restore();
      x.restore();
      sparkle(x, 53, 12, 3);
    },
    rainbow: function (x) {
      x.fillStyle = rad(x, 54, 10, 0, 54, 10, 22, [[0, 'rgba(255,250,200,.9)'], [1, 'rgba(255,250,200,0)']]); x.fillRect(0, 0, 64, 64);
      x.lineWidth = 3.6; x.lineCap = 'butt';
      ['#ff3b3b', '#ff9f1a', '#ffe14a', '#3fdc5a', '#3b82f6', '#8b5cf6'].forEach(function (c, k) {
        glow(x, c, 3); x.strokeStyle = c; x.beginPath(); x.arc(32, 50, 28 - k * 3.6, Math.PI, Math.PI * 2); x.stroke();
      });
      noGlow(x); x.lineCap = 'round';
      cloud(x, 10, 50); cloud(x, 54, 50);
      ball(x, 32, 46, 9, 8);
    },
    moon: function (x) {
      x.strokeStyle = lin(x, 40, 10, 58, 3, [[0, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,.9)']]); x.lineWidth = 1;
      x.beginPath(); x.moveTo(40, 10); x.lineTo(58, 3); x.stroke();
      x.fillStyle = rad(x, 28, 31, 14, 28, 31, 30, [[0, 'rgba(253,230,138,.45)'], [1, 'rgba(253,230,138,0)']]); x.fillRect(0, 0, 64, 64);
      x.save(); x.beginPath(); x.arc(28, 31, 20, 0, 7); x.clip();
      x.fillStyle = lin(x, 8, 20, 40, 50, [[0, '#fffbe6'], [1, '#f5c84c']]);
      x.beginPath(); x.rect(0, 0, 64, 64); x.moveTo(55, 24); x.arc(38, 24, 17, 0, Math.PI * 2); x.fill('evenodd');
      x.restore();
      dots(x, [[16, 34, 2.4], [22, 44, 1.8], [13, 25, 1.4]], 'rgba(200,150,40,.35)');
      ball(x, 50, 50, 7, 8);
      sparkle(x, 46, 22, 2.4); sparkle(x, 10, 54, 1.8);
    },
    star: function (x) {
      star3d(x, 32, 34, 27, 11.5, '#ffe58a', '#d99a00');
      ball(x, 32, 34, 7.5, 8, null, null, true);
      sparkle(x, 53, 12, 3.2); sparkle(x, 11, 14, 2.4);
    },
    orb: function (x) {
      x.fillStyle = lin(x, 18, 0, 46, 0, [[0, '#7a4a00'], [0.5, '#ffe08a'], [1, '#7a4a00']]);
      x.beginPath(); x.moveTo(20, 56); x.lineTo(44, 56); x.lineTo(40, 46); x.lineTo(24, 46); x.closePath(); x.fill();
      x.beginPath(); x.ellipse(32, 56, 13, 2.5, 0, 0, 7); x.fill();
      glow(x, 'rgba(232,121,249,.9)', 14);
      x.fillStyle = rad(x, 26, 22, 2, 32, 29, 19, [[0, '#fae8ff'], [0.35, '#e879f9'], [0.75, '#86198f'], [1, '#3b0764']]);
      x.beginPath(); x.arc(32, 29, 18, 0, 7); x.fill(); noGlow(x);
      x.save(); x.beginPath(); x.arc(32, 29, 18, 0, 7); x.clip();
      x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 1.2;
      x.beginPath(); x.arc(28, 33, 10, 3.6, 5.8); x.stroke();
      x.beginPath(); x.arc(36, 26, 8, 0.6, 2.6); x.stroke();
      x.fillStyle = 'rgba(255,255,255,.35)'; x.font = 'bold 16px Georgia'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('8', 32, 30);
      x.restore();
      x.fillStyle = 'rgba(255,255,255,.8)'; x.beginPath(); x.ellipse(25, 21, 4, 2.4, -0.6, 0, 7); x.fill();
      sparkle(x, 51, 13, 3); sparkle(x, 12, 40, 2.2); sparkle(x, 47, 42, 1.6);
    }
  };

  function draw(x, i) {
    var a = AVATARS[i] || AVATARS[0];
    seed = 11 + i * 7;
    x.lineCap = 'round'; x.lineJoin = 'round';
    shell(x, a.th);
    (ART[a.d] || ART.ball)(x, a);
    noGlow(x);
    finish(x, a.th);
  }
  function avatarURL(i) {
    i = Number(i);
    i = i >= 0 && i < AVATARS.length ? Math.floor(i) : 0;
    if (!cache[i]) {
      var c = document.createElement('canvas');
      c.width = c.height = SIZE;
      var x = c.getContext('2d');
      x.scale(K, K);
      draw(x, i);
      cache[i] = c.toDataURL('image/png');
    }
    return cache[i];
  }
  return { SITE: SITE, STAR_RULES: STAR_RULES, STAR_GAMES: STAR_GAMES, starsFor: starsFor, TIERS: TIERS, stars: stars, winRate: winRate, ROLES: ROLES,
    AVATARS: AVATARS, avatarURL: avatarURL };
});
