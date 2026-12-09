/* Shared site name, star ratings, titles, staff tags and avatars.
   Used by the server (rules) and the browser (drawing). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rank = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SITE = '8Baller.co.uk'; // <-- your site name: headers, table cloth and stats pages

  // Stars: [stars, minimum games, minimum win rate %, minimum rating]. ALL must be met. Checked from the top down.
  var STAR_RULES = [[7, 500, 80, 1450], [6, 300, 72, 1350], [5, 150, 65, 1250], [4, 75, 58, 1150],
    [3, 30, 52, 1050], [2, 10, 45, 0], [1, 0, 0, 0]];
  var TIERS = { 1: 'Rookie', 2: 'Amateur', 3: 'Club Player', 4: 'Semi-Pro', 5: 'Pro', 6: 'Master', 7: 'Legend' };
  function stars(w, l, rating) {
    w = w || 0; l = l || 0; rating = rating || 0;
    var g = w + l, wr = g ? w * 100 / g : 0;
    for (var i = 0; i < STAR_RULES.length; i++) {
      var r = STAR_RULES[i];
      if (g >= r[1] && wr >= r[2] && rating >= r[3]) return r[0];
    }
    return 1;
  }
  function winRate(w, l) { var g = (w || 0) + (l || 0); return g ? Math.round(w * 1000 / g) / 10 : 0; }

  var ROLES = { admin: { tag: '[Admin]', color: '#ff4b4b' }, mod: { tag: '[Mod]', color: '#ff79d6' } };

  // Avatars: name, stars needed to unlock, and what to draw
  var AVATARS = [
    { name: 'Cue Ball', need: 0, d: 'ball', n: 0 }, { name: '1-Ball', need: 0, d: 'ball', n: 1 },
    { name: '4-Ball', need: 0, d: 'ball', n: 4 }, { name: '6-Ball', need: 0, d: 'ball', n: 6 },
    { name: '9-Ball', need: 0, d: 'ball', n: 9 }, { name: '12-Ball', need: 0, d: 'ball', n: 12 },
    { name: '8-Ball', need: 0, d: 'ball', n: 8 }, { name: 'Chalk', need: 1, d: 'chalk' },
    { name: 'Crossed Cues', need: 2, d: 'cues' }, { name: 'The Rack', need: 3, d: 'rack' },
    { name: 'Corner Pocket', need: 3, d: 'pocket' }, { name: 'Fire 8', need: 4, d: 'fire' },
    { name: 'Ice 8', need: 4, d: 'ice' }, { name: 'Gold 8', need: 5, d: 'gold' },
    { name: 'Crown 8', need: 6, d: 'crown' }, { name: 'Diamond', need: 7, d: 'diamond' }
  ];
  var COL = { 1: '#f6c21a', 2: '#1d4ed8', 3: '#dc2626', 4: '#6d28d9', 5: '#f97316', 6: '#15803d', 7: '#7f1d1d', 8: '#111111' };
  var BGS = { fire: ['#ffcc33', '#8a1200'], ice: ['#e4f9ff', '#2a6fb0'], gold: ['#fff3b0', '#7a5200'],
    crown: ['#b98aff', '#2a0a5c'], diamond: ['#c8fdff', '#06425c'], pocket: ['#2fbf63', '#0b4a22'] };
  var cache = {};
  function ball(x, cx, cy, r, n, base) {
    x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
    x.fillStyle = base || (n === 0 || n > 8 ? '#f6f4ea' : COL[n]); x.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    if (n > 8) { x.fillStyle = COL[n - 8]; x.fillRect(cx - r, cy - r * 0.55, 2 * r, r * 1.1); }
    if (n > 0) {
      x.fillStyle = '#fbfaf3'; x.beginPath(); x.arc(cx, cy, r * 0.46, 0, 7); x.fill();
      x.fillStyle = '#111'; x.font = 'bold ' + Math.round(r * 0.56) + 'px Arial';
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), cx, cy + r * 0.05);
    }
    var g = x.createRadialGradient(cx - r * 0.4, cy - r * 0.45, r * 0.05, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,.85)'); g.addColorStop(0.3, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(0,0,0,.5)');
    x.fillStyle = g; x.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    x.restore();
  }
  function poly(x, p, fill) {
    x.beginPath(); x.moveTo(p[0], p[1]);
    for (var i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]);
    x.closePath(); x.fillStyle = fill; x.fill();
  }
  function draw(x, i) {
    var a = AVATARS[i] || AVATARS[0], t = a.d, b = BGS[t] || ['#5574f2', '#0d1660'];
    var g = x.createRadialGradient(32, 24, 4, 32, 32, 46);
    g.addColorStop(0, b[0]); g.addColorStop(1, b[1]); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    if (t === 'ball') ball(x, 32, 32, 23, a.n);
    else if (t === 'chalk') {
      poly(x, [16, 26, 34, 17, 52, 26, 34, 35], '#8fbcff'); poly(x, [16, 26, 34, 35, 34, 54, 16, 45], '#2f63c9');
      poly(x, [34, 35, 52, 26, 52, 45, 34, 54], '#1d4aa3');
      x.fillStyle = '#d6e6ff'; x.beginPath(); x.ellipse(34, 26, 8, 4, 0, 0, 7); x.fill();
    } else if (t === 'cues') {
      x.lineCap = 'round';
      [[8, 56, 56, 8], [8, 8, 56, 56]].forEach(function (l) {
        var mx = (l[0] + l[2]) / 2, my = (l[1] + l[3]) / 2;
        x.lineWidth = 6; x.strokeStyle = '#4a1d06'; x.beginPath(); x.moveTo(l[0], l[1]); x.lineTo(mx, my); x.stroke();
        x.lineWidth = 4; x.strokeStyle = '#e8c48a'; x.beginPath(); x.moveTo(mx, my); x.lineTo(l[2], l[3]); x.stroke();
        x.fillStyle = '#3b82f6'; x.beginPath(); x.arc(l[2], l[3], 2.6, 0, 7); x.fill();
      });
    } else if (t === 'rack') {
      poly(x, [32, 6, 60, 56, 4, 56], '#7a3a12'); poly(x, [32, 16, 51, 50, 13, 50], '#0f7434');
      [[32, 25, 1], [27, 34, 9], [37, 34, 3], [22, 43, 4], [32, 43, 8], [42, 43, 14]].forEach(function (p) { ball(x, p[0], p[1], 5, p[2]); });
    } else if (t === 'pocket') {
      x.fillStyle = '#4a1608'; x.fillRect(0, 0, 64, 18); x.fillRect(0, 0, 18, 64);
      x.fillStyle = '#000'; x.beginPath(); x.arc(17, 17, 15, 0, 7); x.fill();
      ball(x, 30, 30, 11, 3);
    } else {
      if (t === 'fire') {
        for (var k = 0; k < 6; k++) {
          x.fillStyle = k % 2 ? '#ff5a00' : '#ffd000'; x.beginPath(); x.moveTo(4 + k * 10, 60);
          x.quadraticCurveTo(6 + k * 10, 26 + (k % 3) * 6, 10 + k * 10, 8 + (k % 2) * 12);
          x.quadraticCurveTo(16 + k * 10, 30, 16 + k * 10, 60); x.fill();
        }
      }
      if (t === 'diamond') {
        poly(x, [12, 24, 22, 10, 42, 10, 52, 24, 32, 56], '#8ff5ff');
        poly(x, [12, 24, 52, 24, 32, 56], '#3fd6ea'); poly(x, [22, 10, 32, 24, 42, 10], '#d9ffff');
        ball(x, 32, 30, 8, 8);
      } else if (t === 'crown') {
        ball(x, 32, 40, 19, 8); poly(x, [14, 24, 18, 6, 26, 16, 32, 4, 38, 16, 46, 6, 50, 24], '#ffd23f');
      } else ball(x, 32, t === 'fire' ? 36 : 32, t === 'fire' ? 20 : 23, 8, t === 'gold' ? '#d9a514' : null);
      if (t === 'ice') {
        x.fillStyle = '#fff';
        [[12, 14], [52, 18], [48, 52], [14, 50]].forEach(function (p) { x.beginPath(); x.arc(p[0], p[1], 2, 0, 7); x.fill(); });
      }
    }
    x.strokeStyle = 'rgba(255,255,255,.4)'; x.lineWidth = 2; x.strokeRect(1, 1, 62, 62);
  }
  function avatarURL(i) {
    i = i >= 0 && i < AVATARS.length ? i : 0;
    if (!cache[i]) { var c = document.createElement('canvas'); c.width = c.height = 64; draw(c.getContext('2d'), i); cache[i] = c.toDataURL(); }
    return cache[i];
  }
  return { SITE: SITE, STAR_RULES: STAR_RULES, TIERS: TIERS, stars: stars, winRate: winRate, ROLES: ROLES, AVATARS: AVATARS, avatarURL: avatarURL };
});
