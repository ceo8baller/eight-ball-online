/* 8Ballers table graphics: wood, cloth, pockets, balls that roll in 3D, and the cue.
   Used by the game (app.js) and by the demo table on the home page (index.html).
   This file only draws. It never changes the physics, the pocket sizes or where a ball is. */
(function (root) {
'use strict';
var TAU = Math.PI * 2;
var COLORS = { 1: '#f3b90e', 2: '#1546c8', 3: '#d3171e', 4: '#5b23b0', 5: '#ee6a0c', 6: '#0c7a3a', 7: '#7d1420', 8: '#141416' };
var SNK = { 16: '#f2c00c', 17: '#07652d', 18: '#6d3a12', 19: '#1746cf', 20: '#f07fae', 21: '#121214' };

/* ---------- Small helpers ---------- */
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function smooth(a, b, v) { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); }
function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
function rrect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function poly(c, p) { c.beginPath(); c.moveTo(p[0][0], p[0][1]); for (var i = 1; i < p.length; i++) c.lineTo(p[i][0], p[i][1]); c.closePath(); }
// The same "random" numbers every time, so the table always looks the same
function random(seed) { return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
function noise(seed) {
  var r = random(seed), T = new Float32Array(65536), i;
  for (i = 0; i < T.length; i++) T[i] = r();
  return function (x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var a = T[((yi & 255) << 8) | (xi & 255)], b = T[((yi & 255) << 8) | ((xi + 1) & 255)], c = T[(((yi + 1) & 255) << 8) | (xi & 255)], d = T[(((yi + 1) & 255) << 8) | ((xi + 1) & 255)];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

/* ---------- Textures (each is made once, then reused) ---------- */
var woodCv = null, clothCv = null;
// One long polished mahogany plank. Each rail uses a different strip of it.
function wood() {
  if (woodCv) return woodCv;
  var w = 1500, h = 256, n = noise(71), x, y, i = 0;
  woodCv = mk(w, h);
  var g = woodCv.getContext('2d'), im = g.createImageData(w, h), d = im.data;
  for (y = 0; y < h; y++) {
    for (x = 0; x < w; x++, i += 4) {
      var warp = n(x * 0.0042, y * 0.021) * 5 + n(x * 0.013, y * 0.05) * 1.1;
      var ring = 0.5 + 0.5 * Math.sin((y * 0.055 + warp) * 5.2);
      var fibre = n(x * 0.018, y * 0.95), pore = n(x * 0.05 + 40, y * 1.7 + 9);
      var v = 0.20 + ring * 0.36 + fibre * 0.32 + n(x * 0.003 + 90, y * 0.012) * 0.22;
      if (pore > 0.78) v -= (pore - 0.78) * 1.5;
      v = clamp(v, 0, 1);
      d[i] = 40 + 122 * v; d[i + 1] = 11 + 56 * v * v + 8 * v; d[i + 2] = 5 + 27 * v * v; d[i + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  return woodCv;
}
// Woven cloth: fine light and dark fibres, see-through, laid over the cloth colour
function cloth() {
  if (clothCv) return clothCv;
  var z = 256, r = random(913), i;
  clothCv = mk(z, z);
  var g = clothCv.getContext('2d'), im = g.createImageData(z, z), d = im.data;
  for (i = 0; i < d.length; i += 4) { var v = r(); d[i] = d[i + 1] = d[i + 2] = v > 0.5 ? 255 : 0; d[i + 3] = Math.abs(v - 0.5) * 38; }
  g.putImageData(im, 0, 0);
  g.lineCap = 'round';
  for (i = 0; i < 1500; i++) {
    var x = r() * z, y = r() * z, l = 2 + r() * 5, a = (r() - 0.5) * 0.9 + (r() < 0.5 ? 0 : Math.PI / 2);
    g.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.10)'; g.lineWidth = 0.7;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  return clothCv;
}
// Lays a texture over the shape that is clipped at the moment, at screen size (so it stays sharp at every zoom)
function overlay(c, tex, alpha) {
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = alpha;
  c.fillStyle = c.createPattern(tex, 'repeat'); c.fillRect(0, 0, c.canvas.width, c.canvas.height); c.restore();
}

/* ---------- The table ---------- */
function cushionShapes(g, W, H, CW) {
  var CM = g.CM, SM = g.SM, e = CW * 0.9;
  return [
    [[CM, 0], [W / 2 - SM, 0], [W / 2 - SM + 5, -CW], [CM - e, -CW]],
    [[W / 2 + SM, 0], [W - CM, 0], [W - CM + e, -CW], [W / 2 + SM - 5, -CW]],
    [[CM, H], [W / 2 - SM, H], [W / 2 - SM + 5, H + CW], [CM - e, H + CW]],
    [[W / 2 + SM, H], [W - CM, H], [W - CM + e, H + CW], [W / 2 + SM - 5, H + CW]],
    [[0, CM], [0, H - CM], [-CW, H - CM + e], [-CW, CM - e]],
    [[W, CM], [W, H - CM], [W + CW, H - CM + e], [W + CW, CM - e]]];
}
// o = { geo, W, H, rail, cw, cloth: [light, middle, dark, cushion], site, k: screen pixels per table unit }
function paint(c, o) {
  var W = o.W, H = o.H, RL = o.rail, CW = o.cw, G = o.geo, cl = o.cloth, k = o.k, i;
  var X = -RL, Y = -RL, TW = W + 2 * RL, TH = H + 2 * RL, IN = CW + 3, RW = RL - IN, rad = 24;
  var shapes = cushionShapes(G, W, H, CW);
  // Shadow on the floor
  c.save(); c.shadowColor = 'rgba(0,0,0,.8)'; c.shadowBlur = 30 * k; c.shadowOffsetY = 12 * k;
  rrect(c, X, Y, TW, TH, rad); c.fillStyle = '#1c0803'; c.fill(); c.restore();

  /* Wooden rails: four planks with joints at the corners */
  var tex = wood();
  c.save(); rrect(c, X, Y, TW, TH, rad); c.clip();
  function rail(side) {
    var horiz = side < 2, len = horiz ? TW : TH, p;
    if (side === 0) p = [[X, Y], [X + TW, Y], [X + TW - RL, Y + RL], [X + RL, Y + RL]];
    if (side === 1) p = [[X, Y + TH], [X + TW, Y + TH], [X + TW - RL, Y + TH - RL], [X + RL, Y + TH - RL]];
    if (side === 2) p = [[X, Y], [X + RL, Y + RL], [X + RL, Y + TH - RL], [X, Y + TH]];
    if (side === 3) p = [[X + TW, Y], [X + TW - RL, Y + RL], [X + TW - RL, Y + TH - RL], [X + TW, Y + TH]];
    c.save(); poly(c, p); c.clip();
    // From here: 0,0 is the outer corner, the plank runs along x, and y goes inwards
    if (side === 0) c.translate(X, Y);
    if (side === 1) { c.translate(X, Y + TH); c.scale(1, -1); }
    if (side === 2) { c.translate(X, Y); c.transform(0, 1, 1, 0, 0, 0); }
    if (side === 3) { c.translate(X + TW, Y); c.transform(0, 1, -1, 0, 0, 0); }
    c.drawImage(tex, side * 60, side * 62, Math.min(1500 - side * 60, len * 1.25), 66, 0, 0, len, RL);
    // Rounded, polished top: dark outer edge, a bright band, then darker towards the cushion
    var g = c.createLinearGradient(0, 0, 0, RL);
    g.addColorStop(0, 'rgba(0,0,0,.62)'); g.addColorStop(0.07, 'rgba(0,0,0,.18)'); g.addColorStop(0.15, 'rgba(255,214,170,.30)'); g.addColorStop(0.24, 'rgba(255,205,160,.10)');
    g.addColorStop(0.45, 'rgba(0,0,0,0)'); g.addColorStop(0.62, 'rgba(0,0,0,.30)'); g.addColorStop(1, 'rgba(0,0,0,.6)');
    c.fillStyle = g; c.fillRect(0, 0, len, RL);
    // Lamps reflected in the varnish
    (horiz ? [0.24, 0.5, 0.76] : [0.5]).forEach(function (f) {
      var m = len * f, hw = horiz ? 120 : 150, s = c.createLinearGradient(m - hw, 0, m + hw, 0);
      s.addColorStop(0, 'rgba(255,236,210,0)'); s.addColorStop(0.5, 'rgba(255,236,210,.17)'); s.addColorStop(1, 'rgba(255,236,210,0)');
      c.fillStyle = s; c.fillRect(m - hw, RL * 0.1, hw * 2, RL * 0.36);
    });
    c.restore();
  }
  for (i = 0; i < 4; i++) rail(i);
  c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 1; // corner joints
  [[X, Y, 1, 1], [X + TW, Y, -1, 1], [X, Y + TH, 1, -1], [X + TW, Y + TH, -1, -1]].forEach(function (q) { c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(q[0] + q[2] * RL, q[1] + q[3] * RL); c.stroke(); });
  c.restore();
  c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 1.6; rrect(c, X + 0.8, Y + 0.8, TW - 1.6, TH - 1.6, rad - 1); c.stroke();
  c.strokeStyle = 'rgba(255,210,165,.22)'; c.lineWidth = 1; rrect(c, X + 2.6, Y + 2.6, TW - 5.2, TH - 5.2, rad - 3); c.stroke();

  /* Gap between the wood and the cushions */
  c.fillStyle = '#0c0402'; rrect(c, -IN, -IN, W + 2 * IN, H + 2 * IN, 5); c.fill();
  c.strokeStyle = 'rgba(255,205,160,.28)'; c.lineWidth = 0.9; rrect(c, -IN - 0.6, -IN - 0.6, W + 2 * IN + 1.2, H + 2 * IN + 1.2, 5); c.stroke();

  /* Cloth, lit by a row of lamps over the middle */
  c.save(); c.beginPath(); c.rect(-CW, -CW, W + 2 * CW, H + 2 * CW); c.clip();
  c.fillStyle = cl[2]; c.fillRect(-CW, -CW, W + 2 * CW, H + 2 * CW);
  c.save(); c.translate(W / 2, H / 2); c.scale(1, 0.62);
  var lg = c.createRadialGradient(0, 0, 40, 0, 0, W * 0.66);
  lg.addColorStop(0, cl[0]); lg.addColorStop(0.5, cl[1]); lg.addColorStop(1, cl[2]);
  c.fillStyle = lg; c.fillRect(-W, -H * 1.5, 2 * W, 3 * H); c.restore();
  [W * 0.24, W * 0.5, W * 0.76].forEach(function (x) {
    c.save(); c.translate(x, H / 2); c.scale(1, 0.85);
    var p = c.createRadialGradient(0, 0, 0, 0, 0, 230);
    p.addColorStop(0, 'rgba(255,250,225,.13)'); p.addColorStop(0.5, 'rgba(255,250,225,.05)'); p.addColorStop(1, 'rgba(255,250,225,0)');
    c.fillStyle = p; c.beginPath(); c.arc(0, 0, 230, 0, TAU); c.fill(); c.restore();
  });
  overlay(c, cloth(), 0.9);

  /* Lines, spots and the logo printed on the cloth */
  if (G.snooker) {
    c.strokeStyle = 'rgba(255,255,255,.58)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(G.HEAD_X, 0); c.lineTo(G.HEAD_X, H); c.stroke();
    c.beginPath(); c.arc(G.HEAD_X, H / 2, G.D_R, Math.PI / 2, Math.PI * 1.5); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.75)';
    Object.keys(G.SPOTS).forEach(function (q) { var sp = G.SPOTS[q]; c.beginPath(); c.arc(sp[0], sp[1], 1.7, 0, TAU); c.fill(); });
  } else {
    c.save(); c.translate(W / 2, H / 2); c.globalAlpha = 0.16; c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 2;
    c.beginPath(); c.arc(0, 0, 32, 0, TAU); c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold 34px Arial'; c.fillText('8', 0, 2); c.font = 'bold 13px Arial';
    var txt = o.site || '', step = 9 / 46;
    for (i = 0; i < txt.length; i++) { c.save(); c.rotate((txt.length - 1) / 2 * step - i * step); c.fillText(txt[i], 0, 46); c.restore(); }
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,.10)'; c.lineWidth = 1; c.beginPath(); c.moveTo(G.HEAD_X, 0); c.lineTo(G.HEAD_X, H); c.stroke();
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.arc(G.FOOT_X, H / 2, 2.6, 0, TAU); c.fill();
  }

  /* Cushions: a soft shadow on the bed, then the padded cloth on top */
  c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
  c.shadowColor = 'rgba(0,0,0,.62)'; c.shadowBlur = 13 * k; c.shadowOffsetX = 0; c.shadowOffsetY = 2 * k; c.fillStyle = '#000';
  shapes.forEach(function (p) { poly(c, p); c.fill(); });
  c.restore();
  shapes.forEach(function (p) {
    var ix = (p[0][0] + p[1][0]) / 2, iy = (p[0][1] + p[1][1]) / 2, ex = (p[2][0] + p[3][0]) / 2, ey = (p[2][1] + p[3][1]) / 2;
    if (Math.abs(ix - ex) < Math.abs(iy - ey)) ex = ix; else ey = iy;
    var g = c.createLinearGradient(ex, ey, ix, iy);
    g.addColorStop(0, cl[3]); g.addColorStop(0.3, cl[2]); g.addColorStop(0.74, cl[1]); g.addColorStop(0.9, cl[0]); g.addColorStop(1, cl[2]);
    c.save(); poly(c, p); c.fillStyle = g; c.fill(); c.clip(); overlay(c, cloth(), 0.8);
    var d = c.createLinearGradient(ex, ey, ix, iy); // shaded by the wood, shiny along the top of the nose
    d.addColorStop(0, 'rgba(0,0,0,.5)'); d.addColorStop(0.28, 'rgba(0,0,0,0)'); d.addColorStop(0.78, 'rgba(255,255,255,.02)'); d.addColorStop(0.88, 'rgba(255,255,255,.20)'); d.addColorStop(0.95, 'rgba(255,255,255,.02)'); d.addColorStop(1, 'rgba(0,0,0,.28)');
    c.fillStyle = d; poly(c, p); c.fill(); c.restore();
    c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(p[1][0], p[1][1]); c.lineTo(p[2][0], p[2][1]); c.moveTo(p[3][0], p[3][1]); c.lineTo(p[0][0], p[0][1]); c.stroke();
  });
  c.restore();

  /* Pockets: a leather collar on the wood side, the cloth curving in, and a deep hole */
  G.POCKETS.forEach(function (p) {
    var r = p.side ? G.HOLE_S : G.HOLE_C, dx = W / 2 - p.x, dy = H / 2 - p.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
    if (p.side) { dx = 0; dy = dy < 0 ? -1 : 1; } else { dx /= dl; dy /= dl; }
    var e = c.createRadialGradient(p.x, p.y, r - 1, p.x, p.y, r + 8);
    e.addColorStop(0, 'rgba(0,0,0,.7)'); e.addColorStop(0.45, 'rgba(0,0,0,.25)'); e.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = e; c.beginPath(); c.arc(p.x, p.y, r + 8, 0, TAU); c.fill();
    c.save(); c.beginPath(); c.rect(X, Y, TW, TH); c.rect(W + 4, -4, -(W + 8), H + 8); c.clip('evenodd');
    c.save(); c.shadowColor = 'rgba(0,0,0,.65)'; c.shadowBlur = 5 * k; c.shadowOffsetY = 1.5 * k;
    c.fillStyle = '#15100d'; c.beginPath(); c.arc(p.x, p.y, r + 7.5, 0, TAU); c.fill(); c.restore();
    var lt = c.createRadialGradient(p.x, p.y, r, p.x, p.y, r + 7.5);
    lt.addColorStop(0, '#080605'); lt.addColorStop(0.35, '#2e2520'); lt.addColorStop(0.6, '#5a4b41'); lt.addColorStop(0.78, '#2b221d'); lt.addColorStop(1, '#0c0907');
    c.fillStyle = lt; c.beginPath(); c.arc(p.x, p.y, r + 7.5, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(214,190,160,.5)'; c.lineWidth = 0.7; c.setLineDash([2.2, 2]); c.beginPath(); c.arc(p.x, p.y, r + 5.6, 0, TAU); c.stroke();
    c.restore();
    c.save(); c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); c.fillStyle = '#000'; c.fill(); c.clip();
    // The back wall catches a little light. The rest falls away into black.
    var wall = c.createRadialGradient(p.x + dx * r * 0.42, p.y + dy * r * 0.42, r * 0.8, p.x + dx * r * 0.42, p.y + dy * r * 0.42, r * 1.42);
    wall.addColorStop(0, 'rgba(70,52,40,0)'); wall.addColorStop(0.55, 'rgba(70,52,40,.4)'); wall.addColorStop(1, 'rgba(120,92,72,.75)');
    c.fillStyle = wall; c.fillRect(p.x - r, p.y - r, 2 * r, 2 * r); c.restore();
    c.strokeStyle = 'rgba(0,0,0,.8)'; c.lineWidth = 1.2; c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); c.stroke();
  });

  /* Mother-of-pearl diamonds in the wood */
  if (!G.snooker) {
    var mid = -(IN + RW * 0.5), dia = function (x, y, v) {
      var a = v ? 2.7 : 4.6, b = v ? 4.6 : 2.7, g = c.createLinearGradient(x - a, y - b, x + a, y + b);
      g.addColorStop(0, '#fffdf4'); g.addColorStop(0.45, '#d9cfe0'); g.addColorStop(0.6, '#f7efd9'); g.addColorStop(1, '#b9c9c6');
      poly(c, [[x, y - b], [x + a, y], [x, y + b], [x - a, y]]); c.fillStyle = g; c.fill(); c.strokeStyle = 'rgba(20,6,0,.75)'; c.lineWidth = 0.8; c.stroke();
    };
    for (i = 1; i < 8; i++) { if (i === 4) continue; dia(W * i / 8, mid, true); dia(W * i / 8, H - mid, true); }
    for (i = 1; i < 4; i++) { dia(mid, H * i / 4, false); dia(W - mid, H * i / 4, false); }
  }
}

/* ---------- Balls ---------- */
// A ball's direction is a quaternion [w, x, y, z]. z points at the player and the two numbers are on the ball's own z axis.
function qmul(a, b) {
  return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
}
function qaxis(x, y, z, ang) { var s = Math.sin(ang / 2); return [Math.cos(ang / 2), x * s, y * s, z * s]; }
function qnorm(q) { var l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; }
var digits = {};
function digit(n) { // the number on its white disc, as a 64 x 64 darkness map
  if (digits[n]) return digits[n];
  var c = mk(64, 64), g = c.getContext('2d');
  g.fillStyle = '#000'; g.font = 'bold ' + (n > 9 ? 42 : 50) + 'px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), 32, 33);
  if (n === 6 || n === 9) g.fillRect(21, 52, 22, 4);
  var d = g.getImageData(0, 0, 64, 64).data, m = new Uint8Array(4096), i;
  for (i = 0; i < 4096; i++) m[i] = d[i * 4 + 3];
  return (digits[n] = m);
}
var IVORY = [250, 247, 236], DISC = 0.52, BAND = 0.56;
var DOTS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
// Draws one ball, pixel by pixel, turned the way q says
function shade(cv, n, q, r, snk, bounce) {
  var z = cv.width, g = cv.getContext('2d'), im = g.createImageData(z, z), d = im.data, c = z / 2, i = 0, px, py;
  var col = rgb(n === 0 ? '#faf7ec' : snk ? (n <= 15 ? '#c0101f' : SNK[n] || '#888888') : COLORS[n > 8 ? n - 8 : n]), stripe = !snk && n > 8, num = !snk && n > 0 ? digit(n) : null;
  var w = q[0], x = q[1], y = q[2], v = q[3], soft = 1.3 / r;
  // Columns of the turning matrix: the ball's own x, y and z axes as seen on screen
  var ax = 1 - 2 * (y * y + v * v), ay = 2 * (x * y + w * v), az = 2 * (x * v - w * y);
  var bx = 2 * (x * y - w * v), by = 1 - 2 * (x * x + v * v), bz = 2 * (y * v + w * x);
  var ex = 2 * (x * v + w * y), ey = 2 * (y * v - w * x), ez = 1 - 2 * (x * x + y * y);
  for (py = 0; py < z; py++) {
    for (px = 0; px < z; px++, i += 4) {
      var nx = (px + 0.5 - c) / r, ny = (py + 0.5 - c) / r, rr = nx * nx + ny * ny, len = Math.sqrt(rr), al = (1 - len) * r + 0.5;
      if (al <= 0) continue;
      if (rr > 1) { nx /= len; ny /= len; rr = 1; }
      var nz = Math.sqrt(1 - rr), R = col[0], G = col[1], B = col[2], m;
      if (n) {
        var lx = nx * ax + ny * ay + nz * az, ly = nx * bx + ny * by + nz * bz, lz = nx * ex + ny * ey + nz * ez;
        if (stripe) { m = smooth(BAND - soft, BAND + soft, Math.abs(ly)); R += (IVORY[0] - R) * m; G += (IVORY[1] - G) * m; B += (IVORY[2] - B) * m; }
        if (num) {
          var rad = Math.sqrt(lx * lx + ly * ly);
          if (rad < DISC + soft) {
            m = 1 - smooth(DISC - soft, DISC + soft, rad); var u = (lz > 0 ? lx : -lx) / DISC * 30 + 31.5, t = ly / DISC * 30 + 31.5, ink = 0;
            if (u > 0 && u < 63 && t > 0 && t < 63) { var ui = u | 0, ti = t | 0, fu = u - ui, ft = t - ti, o = ti * 64 + ui; ink = ((num[o] * (1 - fu) + num[o + 1] * fu) * (1 - ft) + (num[o + 64] * (1 - fu) + num[o + 65] * fu) * ft) / 255; }
            R += (IVORY[0] * (1 - ink) + 14 * ink - R) * m; G += (IVORY[1] * (1 - ink) + 14 * ink - G) * m; B += (IVORY[2] * (1 - ink) + 16 * ink - B) * m;
          }
        }
      } else if (!snk) { // small red dots on the white ball, so you can see it spin
        for (var k = 0; k < 6; k++) {
          var D = DOTS[k], dot = nx * (D[0] * ax + D[1] * bx + D[2] * ex) + ny * (D[0] * ay + D[1] * by + D[2] * ey) + nz * (D[0] * az + D[1] * bz + D[2] * ez);
          if (dot > 0.97) { m = smooth(0.985 - soft * 0.12, 0.985 + soft * 0.12, dot); R += (196 - R) * m; G += (22 - G) * m; B += (34 - B) * m; }
        }
      }
      // Lit from above, darker at the sides, with a little cloth colour bouncing back up at the edge
      var edge = 1 - nz, e3 = edge * edge * edge, L = 0.30 + 0.76 * Math.pow(nz, 0.75), sh = 16 * Math.pow(nz, 5);
      d[i] = R * L + bounce[0] * e3 * 0.42 + sh; d[i + 1] = G * L + bounce[1] * e3 * 0.42 + sh; d[i + 2] = B * L + bounce[2] * e3 * 0.42 + sh;
      d[i + 3] = al >= 1 ? 255 : al * 255;
    }
  }
  g.putImageData(im, 0, 0);
}
var lampCv = null, shadowCv = null;
function lamp() {
  if (lampCv) return lampCv;
  lampCv = mk(96, 48); var g = lampCv.getContext('2d');
  g.shadowColor = '#fff'; g.shadowBlur = 11; g.fillStyle = 'rgba(255,255,255,.95)'; rrect(g, 20, 15, 56, 18, 8); g.fill(); g.fill();
  return lampCv;
}
function shadowSprite() {
  if (shadowCv) return shadowCv;
  shadowCv = mk(128, 128); var g = shadowCv.getContext('2d'), s = g.createRadialGradient(64, 64, 20, 64, 64, 64);
  s.addColorStop(0, 'rgba(0,0,0,.72)'); s.addColorStop(0.5, 'rgba(0,0,0,.5)'); s.addColorStop(0.78, 'rgba(0,0,0,.15)'); s.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = s; g.fillRect(0, 0, 128, 128);
  return shadowCv;
}
// A set of balls that remembers how each one is turned. o = { W, H, cloth }
function ballSet() {
  var B = [], o = { W: 1000, H: 500, cloth: '#178149' };
  function fresh(i) {
    var a = Math.random() * TAU, tilt = 0.12 + Math.random() * 0.35;
    return { q: qmul(qaxis(Math.cos(a), Math.sin(a), 0, tilt), qaxis(0, 0, 1, (Math.random() - 0.5) * 0.7)), x: null, y: null, cv: null, key: '', dirty: true, turn: null };
  }
  function get(i) { return B[i] || (B[i] = fresh(i)); }
  return {
    setup: function (opt) { Object.keys(opt).forEach(function (k) { o[k] = opt[k]; }); },
    reset: function () { B = []; },
    // Turns ball i by the distance it moved since last time. rolling = false when a ball is only being placed.
    move: function (i, x, y, R, rolling) {
      var b = get(i);
      if (rolling && b.x !== null) {
        var dx = x - b.x, dy = y - b.y, d = Math.sqrt(dx * dx + dy * dy);
        if (d > 0.02 && d < 400) { b.q = qnorm(qmul(qaxis(-dy / d, dx / d, 0, d / R), b.q)); b.dirty = true; b.turn = null; b.moved = true; }
      }
      b.x = x; b.y = y;
    },
    lost: function (i) { var b = B[i]; if (b) b.x = null; },
    // When everything has stopped: a ball whose number is hard to read turns gently until it faces you, roughly the right way up
    settle: function (dt) {
      B.forEach(function (b) {
        if (!b) return;
        if (b.moved) {
          b.moved = false;
          var q = b.q, zx = 2 * (q[1] * q[3] + q[0] * q[2]), zy = 2 * (q[2] * q[3] - q[0] * q[1]), zz = 1 - 2 * (q[1] * q[1] + q[2] * q[2]), back = zz < 0;
          if (back) { zx = -zx; zy = -zy; zz = -zz; }
          var tilt = Math.acos(clamp(zz, -1, 1)), l = Math.sqrt(zx * zx + zy * zy) || 1;
          // up = turned so the number faces you. The second number (on the back) is reached by a half turn first.
          var up = qmul(qaxis(zy / l, -zx / l, 0, tilt), q), twist = 2 * Math.atan2(up[3], up[0]);
          if (back) twist = 2 * Math.atan2(-up[1], up[2]);
          while (twist > Math.PI) twist -= TAU;
          while (twist < -Math.PI) twist += TAU;
          if (tilt > 0.6 || Math.abs(twist) > 0.8) {
            var lean = Math.min(tilt, 0.32), to = clamp(twist, -0.3, 0.3);
            var aim = qmul(qaxis(-zy / l, zx / l, 0, lean), qmul(qaxis(0, 0, 1, to - twist), up));
            if (aim[0] * q[0] + aim[1] * q[1] + aim[2] * q[2] + aim[3] * q[3] < 0) aim = aim.map(function (v) { return -v; });
            b.turn = { from: q, to: aim, t: 0 };
          }
        }
        if (b.turn) {
          var T = b.turn; T.t += dt;
          var f = smooth(0, 0.6, T.t);
          b.q = qnorm(T.from.map(function (v, k) { return v + (T.to[k] - v) * f; })); b.dirty = true;
          if (f >= 1) b.turn = null;
        }
      });
    },
    shadow: function (c, x, y, R, a) {
      // Shadows fall away from the lamps, so they are longer near the ends of the table
      var sx = (x - o.W / 2) / o.W * R * 1.15, sy = (y - o.H / 2) / o.H * R * 0.8 + R * 0.12, w = R * 1.42, s = shadowSprite();
      c.globalAlpha = 0.85 * (a === undefined ? 1 : a); c.drawImage(s, x + sx - w, y + sy - w, 2 * w, 2 * w);
      c.drawImage(s, x + sx * 0.35 - R * 1.12, y + sy * 0.35 - R * 1.12, R * 2.24, R * 2.24); c.globalAlpha = 1;
    },
    // k = screen pixels per table unit
    draw: function (c, i, n, x, y, R, k, snk, scale, alpha, dark) {
      var b = get(i), pr = Math.max(4, R * k), key = n + '|' + pr.toFixed(1) + '|' + (snk ? 1 : 0) + '|' + o.cloth, r = R * scale;
      if (b.dirty || b.key !== key) {
        var z = Math.ceil(pr) * 2 + 4;
        if (!b.cv || b.cv.width !== z) b.cv = mk(z, z);
        shade(b.cv, n, b.q, pr, snk, rgb(o.cloth)); b.dirty = false; b.key = key;
      }
      c.save(); c.globalAlpha = alpha;
      var h = b.cv.width / 2 / pr * r; c.drawImage(b.cv, x - h, y - h, 2 * h, 2 * h);
      // The three lamps over the table, reflected in the ball. They slide across it as it moves.
      var shine = lamp(), j;
      for (j = -1; j <= 1; j++) {
        var lx = o.W / 2 + j * 260 - x, ly = o.H / 2 - y, ll = Math.sqrt(lx * lx + ly * ly + 360000), hx = lx / ll, hy = ly / ll, hz = 600 / ll + 1, hl = Math.sqrt(hx * hx + hy * hy + hz * hz);
        c.globalAlpha = alpha * (j ? 0.62 : 0.95) * (1 - 0.8 * dark);
        c.drawImage(shine, x + hx / hl * r - r * 0.34, y + hy / hl * r - r * 0.17 - r * 0.12, r * 0.68, r * 0.34);
      }
      if (dark) { c.globalAlpha = alpha; c.fillStyle = 'rgba(0,0,0,' + Math.min(0.9, dark * 0.9) + ')'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
      c.restore();
    }
  };
}

/* ---------- Cue ---------- */
// off = gap between the tip and the middle of the white ball. cd = the cue's colours { shaft, butt, ring }
function cue(c, x, y, ang, off, cd, f, k) {
  var L = 470;
  function w(t) { return (2.3 + t / L * 4.7) * f; }
  function part(t0, t1) { c.beginPath(); c.moveTo(-(off + t0), -w(t0)); c.lineTo(-(off + t1), -w(t1)); c.lineTo(-(off + t1), w(t1)); c.lineTo(-(off + t0), w(t0)); c.closePath(); }
  function seg(t0, t1, fill) { part(t0, t1); c.fillStyle = fill; c.fill(); }
  c.save(); c.translate(x, y);
  c.save(); c.translate(6, 13); c.rotate(ang); c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 9 * k; seg(4, L, 'rgba(0,0,0,.30)'); c.restore();
  c.rotate(ang);
  seg(0, 3.4, '#2f6fd0'); seg(3.4, 5, '#1b1b1b'); seg(5, 15, '#f7f5ec'); seg(15, 270, cd.shaft);
  c.save(); part(15, 270); c.clip(); c.strokeStyle = 'rgba(110,62,20,.22)'; c.lineWidth = 0.55; // wood grain
  for (var i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(-(off + 15), i * 1.0 * f); c.quadraticCurveTo(-(off + 140), i * 1.9 * f + (i % 2 ? 0.7 : -0.7), -(off + 270), i * 1.7 * f); c.stroke(); }
  c.restore();
  seg(270, 273, '#d8d8d8'); seg(273, 280, cd.ring); seg(280, 283, '#d8d8d8'); seg(283, L, cd.butt);
  c.fillStyle = cd.shaft; // pointed inlays
  [-0.62, 0, 0.62].forEach(function (m, j) { var t = j === 1 ? 338 : 322; c.beginPath(); c.moveTo(-(off + 283), (m - 0.24) * w(283)); c.lineTo(-(off + t), m * w(t)); c.lineTo(-(off + 283), (m + 0.24) * w(283)); c.closePath(); c.fill(); });
  seg(346, 350, cd.ring); seg(350, 416, '#17181c'); // grip
  c.save(); part(350, 416); c.clip(); c.strokeStyle = 'rgba(255,255,255,.16)'; c.lineWidth = 0.7;
  for (i = 352; i < 416; i += 2.6) { c.beginPath(); c.moveTo(-(off + i), -9 * f); c.lineTo(-(off + i + 1.6), 9 * f); c.stroke(); }
  c.restore();
  seg(416, 420, cd.ring); seg(L - 24, L - 20, cd.ring); seg(L - 9, L, '#0d0d0e');
  // Round, varnished look: bright along the top, dark along both sides
  var g = c.createLinearGradient(0, -w(L), 0, w(L));
  g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(0.2, 'rgba(0,0,0,.08)'); g.addColorStop(0.34, 'rgba(255,255,255,.42)'); g.addColorStop(0.46, 'rgba(255,255,255,.06)'); g.addColorStop(0.68, 'rgba(0,0,0,.12)'); g.addColorStop(1, 'rgba(0,0,0,.62)');
  seg(0, L, g); c.restore();
}

root.TableArt = { COLORS: COLORS, SNK: SNK, paint: paint, balls: ballSet, cue: cue };
})(window);
