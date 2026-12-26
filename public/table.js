/* 8Ballers table graphics: the classic look. Dark mahogany, smooth green cloth, plain shiny balls that roll in 3D, and the cue.
   Used by the game (app.js) and by the demo table on the home page (index.html).
   This file only draws. It never changes the physics, the pocket sizes or where a ball is. */
(function (root) {
'use strict';
var TAU = Math.PI * 2;
var COLORS = { 1: '#f0c419', 2: '#1f4bda', 3: '#e0261c', 4: '#6a2cc0', 5: '#f0720f', 6: '#128a3e', 7: '#8c1a20', 8: '#26262a' };
var SNK = { 16: '#e8e34a', 17: '#12821f', 18: '#94501a', 19: '#1f4bda', 20: '#e07fdc', 21: '#26262a' };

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

/* ---------- Wood (made once, then reused): dark mahogany with a soft grain ---------- */
var woodCv = null;
function wood() {
  if (woodCv) return woodCv;
  var w = 1500, h = 256, n = noise(71), x, y, i = 0;
  woodCv = mk(w, h);
  var g = woodCv.getContext('2d'), im = g.createImageData(w, h), d = im.data;
  for (y = 0; y < h; y++) {
    for (x = 0; x < w; x++, i += 4) {
      var v = 0.5 + 0.5 * Math.sin(y * 0.2 + n(x * 0.0045, y * 0.022) * 16);
      v = clamp(0.12 + v * 0.34 + n(x * 0.006, y * 0.16) * 0.4 + n(x * 0.003 + 60, y * 0.02 + 9) * 0.22, 0, 1);
      d[i] = 25 + 40 * v; d[i + 1] = 2 + 6 * v * v; d[i + 2] = 2 + 5 * v * v; d[i + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  return woodCv;
}
function mix(a, b, t) { a = rgb(a); b = rgb(b); return 'rgb(' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }).join(',') + ')'; }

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
// One cushion. p = its corners: two along the playing edge (the nose), then two along the wood.
// The light comes from below, so the top cushion is bright at the wood and the others are bright at the nose.
function cushion(c, p, col, top) {
  var ix = (p[0][0] + p[1][0]) / 2, iy = (p[0][1] + p[1][1]) / 2, ex = (p[2][0] + p[3][0]) / 2, ey = (p[2][1] + p[3][1]) / 2, horiz = Math.abs(p[0][1] - p[1][1]) < 1;
  if (horiz) ex = ix; else ey = iy;
  function at(q, t) { return [q[0][0] + (q[1][0] - q[0][0]) * t, q[0][1] + (q[1][1] - q[0][1]) * t]; }
  var A = [p[0], p[3]], B = [p[1], p[2]], GR = 0.68; // A and B are the two slanted ends, nose to wood. GR = where the groove is.
  var g = c.createLinearGradient(ix, iy, ex, ey);
  if (top) { g.addColorStop(0, col.dark); g.addColorStop(0.30, col.low); g.addColorStop(1, col.mid); }
  else { g.addColorStop(0, col.high); g.addColorStop(0.5, col.mid); g.addColorStop(1, col.low); }
  poly(c, p); c.fillStyle = g; c.fill();
  // The raised strip next to the wood. It stops a little before each slanted end.
  var a = at(A, GR), b = at(B, GR), a2 = at(A, 1), b2 = at(B, 1), sx = Math.sign(b[0] - a[0]) * (horiz ? 7 : 0), sy = Math.sign(b[1] - a[1]) * (horiz ? 0 : 7);
  var s1 = [a[0] + sx, a[1] + sy], s2 = [b[0] - sx, b[1] - sy], s3 = [b2[0] - sx * 1.6, b2[1] - sy * 1.6], s4 = [a2[0] + sx * 1.6, a2[1] + sy * 1.6];
  var h = c.createLinearGradient(ix + (ex - ix) * GR, iy + (ey - iy) * GR, ex, ey);
  if (top) { h.addColorStop(0, col.dark); h.addColorStop(0.35, col.low); h.addColorStop(1, col.high); }
  else { h.addColorStop(0, col.high); h.addColorStop(0.45, col.mid); h.addColorStop(1, col.dark); }
  poly(c, [s1, s2, s3, s4]); c.fillStyle = h; c.fill();
  c.lineCap = 'butt'; c.lineWidth = 1;
  c.strokeStyle = top ? 'rgba(0,0,0,.45)' : 'rgba(0,0,0,.35)'; c.beginPath(); c.moveTo(s1[0], s1[1]); c.lineTo(s2[0], s2[1]); c.stroke();
  // Thin bright edges: along the nose (or along the wood for the top cushion) and down the slanted ends
  c.strokeStyle = col.line; c.lineWidth = 0.9; c.beginPath();
  if (top) { c.moveTo(a2[0], a2[1]); c.lineTo(b2[0], b2[1]); } else { c.moveTo(p[0][0], p[0][1]); c.lineTo(p[1][0], p[1][1]); }
  c.stroke();
  c.globalAlpha = 0.7; c.beginPath(); c.moveTo(p[0][0], p[0][1]); c.lineTo(p[3][0], p[3][1]); c.moveTo(p[1][0], p[1][1]); c.lineTo(p[2][0], p[2][1]); c.stroke(); c.globalAlpha = 1;
}
// o = { geo, W, H, rail, cw, cloth: [middle, half way, corners, darkest], site, k: screen pixels per table unit }
function paint(c, o) {
  var W = o.W, H = o.H, RL = o.rail, CW = o.cw, G = o.geo, cl = o.cloth, k = o.k, i;
  var X = -RL, Y = -RL, TW = W + 2 * RL, TH = H + 2 * RL, rad = 7, RW = RL - CW;
  var col = { line: mix(cl[0], '#7fe0b0', 0.42), high: mix(cl[0], '#2fc488', 0.38), mid: mix(cl[0], '#1a9a66', 0.10), low: cl[1], dark: cl[3] };
  if (cl[4]) col = { line: mix(cl[0], '#ffffff', 0.42), high: mix(cl[0], '#ffffff', 0.17), mid: cl[0], low: cl[1], dark: cl[3] };
  c.save(); c.shadowColor = 'rgba(0,0,0,.8)'; c.shadowBlur = 26 * k; c.shadowOffsetY = 9 * k;
  rrect(c, X, Y, TW, TH, rad); c.fillStyle = '#1c0100'; c.fill(); c.restore();

  /* Wooden rails */
  var tex = wood();
  c.save(); rrect(c, X, Y, TW, TH, rad); c.clip(); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  c.drawImage(tex, 0, 0, 1500, 60, X, Y, TW, RL); c.drawImage(tex, 0, 70, 1500, 60, X, Y + TH - RL, TW, RL);
  c.save(); c.translate(X, Y + RL); c.transform(0, 1, 1, 0, 0, 0); c.drawImage(tex, 100, 130, 760, 60, 0, 0, TH - 2 * RL, RL); c.restore();
  c.save(); c.translate(X + TW, Y + RL); c.transform(0, 1, -1, 0, 0, 0); c.drawImage(tex, 640, 192, 760, 60, 0, 0, TH - 2 * RL, RL); c.restore();
  var B0 = RW * 0.26; // the darker outside band, up to the bronze line
  c.beginPath(); c.rect(X, Y, TW, TH); c.rect(X + B0, Y + B0, TW - 2 * B0, TH - 2 * B0); c.fillStyle = 'rgba(8,0,0,.45)'; c.fill('evenodd');
  c.restore();
  c.strokeStyle = '#5a3a16'; c.lineWidth = 1; c.strokeRect(X + B0, Y + B0, TW - 2 * B0, TH - 2 * B0);
  c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 1.4; rrect(c, X + 0.7, Y + 0.7, TW - 1.4, TH - 1.4, rad); c.stroke();
  c.strokeStyle = 'rgba(150,90,50,.35)'; c.lineWidth = 0.8; rrect(c, X + 2, Y + 2, TW - 4, TH - 4, rad - 1); c.stroke();
  c.save(); c.shadowColor = 'rgba(0,0,0,.8)'; c.shadowBlur = 5 * k; c.fillStyle = cl[3]; c.fillRect(-CW, -CW, W + 2 * CW, H + 2 * CW); c.restore();

  /* Smooth cloth: lighter in the middle, darker towards the corners */
  c.save(); c.beginPath(); c.rect(-CW, -CW, W + 2 * CW, H + 2 * CW); c.clip();
  c.save(); c.translate(W / 2, H / 2); c.scale(1, 0.62);
  var lg = c.createRadialGradient(0, 0, 0, 0, 0, W * 0.64);
  lg.addColorStop(0, cl[0]); lg.addColorStop(0.45, cl[1]); lg.addColorStop(1, cl[2]);
  c.fillStyle = lg; c.fillRect(-W, -H * 1.5, 2 * W, 3 * H); c.restore();

  /* Logo printed faintly in the middle */
  c.save(); c.translate(W / 2, H / 2); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.globalAlpha = 0.13; c.beginPath(); c.arc(0, 0, 25, 0, TAU); c.arc(0, 0, 14, 0, TAU, true); c.fill();
  if (!G.snooker) { c.font = 'bold 20px Arial'; c.fillText('8', 0, 1); }
  c.globalAlpha = 0.10; c.font = 'bold 24px Arial'; c.fillText(o.site || '', 0, 46); c.restore();

  /* Lines and spots */
  c.strokeStyle = 'rgba(140,220,180,.34)'; c.lineWidth = 1;
  c.beginPath(); c.moveTo(G.HEAD_X, 0); c.lineTo(G.HEAD_X, H); c.stroke();
  if (G.snooker) {
    c.beginPath(); c.arc(G.HEAD_X, H / 2, G.D_R, -Math.PI / 2, Math.PI / 2); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.4)';
    Object.keys(G.SPOTS).forEach(function (q) { var sp = G.SPOTS[q]; c.beginPath(); c.arc(sp[0], sp[1], 1.6, 0, TAU); c.fill(); });
  } else { c.fillStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.arc(G.FOOT_X, H / 2, 1.8, 0, TAU); c.fill(); }

  /* Cushions, with a slim shadow where they meet the bed */
  var shapes = cushionShapes(G, W, H, CW);
  c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip(); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 7 * k; c.fillStyle = '#000';
  shapes.forEach(function (p) { poly(c, p); c.fill(); }); c.restore();
  shapes.forEach(function (p, n) { cushion(c, p, col, n < 2); });
  c.restore();

  /* Pockets: plain black holes with a green rim */
  G.POCKETS.forEach(function (p) {
    var r = p.side ? G.HOLE_S : G.HOLE_C;
    c.fillStyle = '#000'; c.beginPath(); c.arc(p.x, p.y, r + 0.6, 0, TAU); c.fill();
    var g = c.createLinearGradient(0, p.y - r, 0, p.y + r);
    g.addColorStop(0, mix(cl[1], '#000000', 0.25)); g.addColorStop(1, col.line);
    c.strokeStyle = g; c.lineWidth = 1.7; c.beginPath(); c.arc(p.x, p.y, r + 0.9, 0, TAU); c.stroke();
  });

  /* Small round markers in the wood */
  if (!G.snooker || o.dots !== false) {
    var mid = -(CW + (RW - B0) * 0.5), dot = function (x, y) {
      c.fillStyle = 'rgba(0,0,0,.5)'; c.beginPath(); c.arc(x + 0.6, y + 0.8, 3.3, 0, TAU); c.fill();
      var g = c.createRadialGradient(x - 0.8, y - 0.8, 0, x, y, 3); g.addColorStop(0, '#d9c2b4'); g.addColorStop(1, '#7d5d4e');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, 2.7, 0, TAU); c.fill();
    };
    for (i = 1; i < 8; i++) { if (i === 4) continue; dot(W * i / 8, mid); dot(W * i / 8, H - mid); }
    for (i = 1; i < 4; i++) { dot(mid, H * i / 4); dot(W - mid, H * i / 4); }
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
var IVORY = [228, 228, 226], DISC = 0.54, BAND = 0.56;
// Draws one ball, pixel by pixel, turned the way q says
function shade(cv, n, q, r, snk) {
  var z = cv.width, g = cv.getContext('2d'), im = g.createImageData(z, z), d = im.data, c = z / 2, i = 0, px, py;
  var col = rgb(n === 0 ? '#d2d2d4' : snk ? (n <= 15 ? '#e2231a' : SNK[n] || '#888888') : COLORS[n > 8 ? n - 8 : n]), stripe = !snk && n > 8, num = !snk && n > 0 ? digit(n) : null;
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
      }
      // One soft light from the left: a round glow there, fading to shade on the right-hand edge
      var lit = Math.max(0, nx * -0.34 + ny * 0.02 + nz * 0.94), L = Math.min(1.04, 0.36 + 0.84 * lit);
      var hot = Math.max(0, nx * -0.29 + ny * 0.03 + nz * 0.956), glow = 78 * Math.pow(hot, 7) + 62 * Math.pow(hot, 40);
      if (num && n) glow *= 0.62; // softer over the numbers, so they stay easy to read
      d[i] = R * L + glow; d[i + 1] = G * L + glow; d[i + 2] = B * L + glow;
      d[i + 3] = al >= 1 ? 255 : al * 255;
    }
  }
  g.putImageData(im, 0, 0);
}
var shadowCv = null;
function shadowSprite() {
  if (shadowCv) return shadowCv;
  shadowCv = mk(128, 128); var g = shadowCv.getContext('2d'), s = g.createRadialGradient(64, 64, 20, 64, 64, 64);
  s.addColorStop(0, 'rgba(0,0,0,.75)'); s.addColorStop(0.62, 'rgba(0,0,0,.6)'); s.addColorStop(0.82, 'rgba(0,0,0,.2)'); s.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = s; g.fillRect(0, 0, 128, 128);
  return shadowCv;
}
// A set of balls that remembers how each one is turned
function ballSet() {
  var B = [];
  function fresh(i) {
    var a = Math.random() * TAU, tilt = 0.12 + Math.random() * 0.35;
    return { q: qmul(qaxis(Math.cos(a), Math.sin(a), 0, tilt), qaxis(0, 0, 1, (Math.random() - 0.5) * 0.7)), x: null, y: null, cv: null, key: '', dirty: true, turn: null };
  }
  function get(i) { return B[i] || (B[i] = fresh(i)); }
  return {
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
      var w = R * 1.32;
      c.globalAlpha = 0.62 * (a === undefined ? 1 : a); c.drawImage(shadowSprite(), x + R * 0.17 - w, y + R * 0.17 - w, 2 * w, 2 * w); c.globalAlpha = 1;
    },
    // k = screen pixels per table unit
    draw: function (c, i, n, x, y, R, k, snk, scale, alpha, dark) {
      var b = get(i), pr = Math.max(4, R * k), key = n + '|' + pr.toFixed(1) + '|' + (snk ? 1 : 0), r = R * scale;
      if (b.dirty || b.key !== key) {
        var z = Math.ceil(pr) * 2 + 4;
        if (!b.cv || b.cv.width !== z) b.cv = mk(z, z);
        shade(b.cv, n, b.q, pr, snk); b.dirty = false; b.key = key;
      }
      c.save(); c.globalAlpha = alpha;
      var h = b.cv.width / 2 / pr * r; c.drawImage(b.cv, x - h, y - h, 2 * h, 2 * h);
      if (dark) { c.globalAlpha = alpha; c.fillStyle = 'rgba(0,0,0,' + Math.min(0.9, dark * 0.9) + ')'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
      c.restore();
    }
  };
}

/* ---------- Cue ---------- */
// off = gap between the tip and the middle of the white ball. cd = the cue's colours { shaft, butt, ring }
function cue(c, x, y, ang, off, cd, f, k) {
  var L = 560, q = L / 470; // how long the cue is. The parts below are placed as on a cue of 470
  function w(t) { return (1.6 + t / L * 2.7) * f; } // half of its thickness: thin at the tip, thicker at the other end
  function part(t0, t1) { c.beginPath(); c.moveTo(-(off + t0), -w(t0)); c.lineTo(-(off + t1), -w(t1)); c.lineTo(-(off + t1), w(t1)); c.lineTo(-(off + t0), w(t0)); c.closePath(); }
  function seg(t0, t1, fill) { part(t0, t1); c.fillStyle = fill; c.fill(); }
  c.save(); c.translate(x, y);
  c.save(); c.translate(6, 13); c.rotate(ang); c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 9 * k; seg(4, L, 'rgba(0,0,0,.30)'); c.restore();
  c.rotate(ang);
  seg(0, 3, '#2f6fd0'); seg(3, 4.4, '#1b1b1b'); seg(4.4, 14, '#f7f5ec'); seg(14, 270 * q, cd.shaft);
  seg(270 * q, 273 * q, '#d8d8d8'); seg(273 * q, 280 * q, cd.ring); seg(280 * q, 283 * q, '#d8d8d8'); seg(283 * q, L, cd.butt);
  c.fillStyle = cd.shaft; // pointed inlays
  [-0.62, 0, 0.62].forEach(function (m, j) { var t = (j === 1 ? 338 : 322) * q, b = 283 * q; c.beginPath(); c.moveTo(-(off + b), (m - 0.24) * w(b)); c.lineTo(-(off + t), m * w(t)); c.lineTo(-(off + b), (m + 0.24) * w(b)); c.closePath(); c.fill(); });
  seg(346 * q, 350 * q, cd.ring); seg(350 * q, 416 * q, '#17181c'); // grip
  seg(416 * q, 420 * q, cd.ring); seg(L - 24, L - 20, cd.ring); seg(L - 9, L, '#0d0d0e');
  // Round, varnished look: bright along the top, dark along both sides
  var g = c.createLinearGradient(0, -w(L), 0, w(L));
  g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(0.2, 'rgba(0,0,0,.08)'); g.addColorStop(0.34, 'rgba(255,255,255,.42)'); g.addColorStop(0.46, 'rgba(255,255,255,.06)'); g.addColorStop(0.68, 'rgba(0,0,0,.12)'); g.addColorStop(1, 'rgba(0,0,0,.62)');
  seg(0, L, g); c.restore();
}

root.TableArt = { COLORS: COLORS, SNK: SNK, paint: paint, balls: ballSet, cue: cue };
})(window);
