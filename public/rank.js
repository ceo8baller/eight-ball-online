/* Shared site name, star ratings, titles, staff tags and avatars.
   Used by the server (rules) and the browser (drawing).
   Every avatar is free for everyone and drawn in HD (256 x 256). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rank = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SITE = '8Baller.co.uk';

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

  // Saved avatars are stored by number, so never reorder these. New ones go at the end.
  var AVATARS = [
    { name: 'Cue Ball', d: 'ball', n: 0 }, { name: '1-Ball', d: 'ball', n: 1 },
    { name: '4-Ball', d: 'ball', n: 4 }, { name: '6-Ball', d: 'ball', n: 6 },
    { name: '9-Ball', d: 'ball', n: 9 }, { name: '12-Ball', d: 'ball', n: 12 },
    { name: '8-Ball', d: 'ball', n: 8 }, { name: 'Chalk', d: 'chalk' },
    { name: 'Crossed Cues', d: 'cues' }, { name: 'The Rack', d: 'rack' },
    { name: 'Corner Pocket', d: 'pocket' }, { name: 'Fire 8', d: 'fire' },
    { name: 'Ice 8', d: 'ice' }, { name: 'Gold 8', d: 'gold' },
    { name: 'Crown 8', d: 'crown' }, { name: 'Diamond', d: 'diamond' },
    { name: 'Neon 8', d: 'neon' }, { name: 'Galaxy', d: 'galaxy' },
    { name: 'Lightning', d: 'bolt' }, { name: 'Skull', d: 'skull' },
    { name: 'Trophy', d: 'trophy' }, { name: 'Ruby', d: 'ruby' },
    { name: 'Emerald', d: 'emerald' }, { name: 'Sapphire', d: 'sapphire' },
    { name: 'Union Jack', d: 'flag' }, { name: 'Shield', d: 'shield' },
    { name: 'Bullseye', d: 'target' }, { name: 'Snooker Red', d: 'sred' },
    { name: 'Ace of Spades', d: 'ace' }, { name: 'Rainbow', d: 'rainbow' },
    { name: 'Moon', d: 'moon' }, { name: 'Gold Star', d: 'star' }
  ];
  AVATARS.forEach(function (a) { a.need = 0; }); // no star locks: all avatars are free

  var COL = { 1: '#f6c21a', 2: '#1d4ed8', 3: '#dc2626', 4: '#6d28d9', 5: '#f97316', 6: '#15803d', 7: '#7f1d1d', 8: '#111111' };
  var BGS = { fire: ['#ffcc33', '#8a1200'], ice: ['#e4f9ff', '#2a6fb0'], gold: ['#fff3b0', '#7a5200'],
    crown: ['#b98aff', '#2a0a5c'], diamond: ['#c8fdff', '#06425c'], pocket: ['#2fbf63', '#0b4a22'],
    neon: ['#3a1070', '#05010f'], galaxy: ['#4a1f8f', '#07021a'], bolt: ['#4a5cff', '#0a0f3a'],
    skull: ['#6b6b6b', '#111111'], trophy: ['#e04f4f', '#4a0a0a'], ruby: ['#ffb3c1', '#5a0012'],
    emerald: ['#b8ffd0', '#053d1c'], sapphire: ['#bcd4ff', '#0a1f66'], shield: ['#5574f2', '#0d1660'],
    target: ['#f6f4ea', '#9c9786'], sred: ['#2fbf63', '#0b4a22'], ace: ['#1f9a4c', '#05300f'],
    rainbow: ['#a8e4ff', '#2a6fb0'], moon: ['#24358f', '#030616'], star: ['#ff9f1a', '#7a2a00'] };
  var GEMS = { ruby: ['#ffc2cc', '#e0115f', '#7a0020'], emerald: ['#b8ffd0', '#18b85a', '#065a28'],
    sapphire: ['#c8dcff', '#2a5fe0', '#0a1f7a'] };
  var SIZE = 256;
  var cache = {};

  function ball(x, cx, cy, r, n, base) {
    x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
    x.fillStyle = base || (n === 0 || n > 8 ? '#f6f4ea' : COL[n]); x.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    if (n > 8) { x.fillStyle = COL[n - 8]; x.fillRect(cx - r, cy - r * 0.55, 2 * r, r * 1.1); }
    if (n > 0) {
      x.fillStyle = '#fbfaf3'; x.beginPath(); x.arc(cx, cy, r * 0.46, 0, 7); x.fill();
      x.fillStyle = '#111'; x.font = 'bold ' + (r * 0.56).toFixed(2) + 'px Arial';
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), cx, cy + r * 0.05);
    }
    var g = x.createRadialGradient(cx - r * 0.4, cy - r * 0.45, r * 0.05, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,.85)'); g.addColorStop(0.3, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(0,0,0,.5)');
    x.fillStyle = g; x.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    x.restore();
  }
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
  function starPath(x, cx, cy, ro, ri, pts) {
    x.beginPath();
    for (var i = 0; i < pts * 2; i++) {
      var r = i % 2 ? ri : ro, a = -Math.PI / 2 + i * Math.PI / pts;
      var px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
      if (i) x.lineTo(px, py); else x.moveTo(px, py);
    }
    x.closePath();
  }
  function dots(x, list, col) {
    x.fillStyle = col;
    list.forEach(function (p) { x.beginPath(); x.arc(p[0], p[1], p[2] || 1, 0, 7); x.fill(); });
  }
  // Soft neon glow: the same line drawn wide and faint, then thin and bright
  function glowStroke(x, col, pathFn) {
    [[9, 0.12], [6, 0.25], [3, 1]].forEach(function (s) {
      x.globalAlpha = s[1]; x.lineWidth = s[0]; x.strokeStyle = col; pathFn(); x.stroke();
    });
    x.globalAlpha = 1;
  }
  function gem(x, c) {
    poly(x, [10, 24, 20, 10, 44, 10, 54, 24, 32, 56], c[1]);
    poly(x, [10, 24, 54, 24, 32, 56], c[2]);
    poly(x, [20, 10, 32, 24, 44, 10], c[0]);
    poly(x, [20, 24, 32, 56, 44, 24], c[1]);
    x.strokeStyle = 'rgba(255,255,255,.45)'; x.lineWidth = 0.8;
    x.beginPath(); x.moveTo(10, 24); x.lineTo(54, 24); x.moveTo(20, 10); x.lineTo(32, 24); x.lineTo(44, 10);
    x.moveTo(20, 24); x.lineTo(32, 56); x.lineTo(44, 24); x.stroke();
    x.fillStyle = '#fff'; starPath(x, 47, 12, 5, 1.2, 4); x.fill();
  }
  function shieldPath(x) {
    x.beginPath(); x.moveTo(32, 5); x.lineTo(54, 13); x.lineTo(52, 35);
    x.quadraticCurveTo(48, 51, 32, 60); x.quadraticCurveTo(16, 51, 12, 35); x.lineTo(10, 13); x.closePath();
  }

  // Everything is drawn on a 64 x 64 grid, then scaled up to HD
  function draw(x, i) {
    var a = AVATARS[i] || AVATARS[0], t = a.d, b = BGS[t] || ['#5574f2', '#0d1660'];
    var g = x.createRadialGradient(32, 24, 4, 32, 32, 46);
    g.addColorStop(0, b[0]); g.addColorStop(1, b[1]); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    x.lineCap = 'round'; x.lineJoin = 'round';
    if (t === 'ball') ball(x, 32, 32, 23, a.n);
    else if (t === 'chalk') {
      poly(x, [16, 26, 34, 17, 52, 26, 34, 35], '#8fbcff'); poly(x, [16, 26, 34, 35, 34, 54, 16, 45], '#2f63c9');
      poly(x, [34, 35, 52, 26, 52, 45, 34, 54], '#1d4aa3');
      x.fillStyle = '#d6e6ff'; x.beginPath(); x.ellipse(34, 26, 8, 4, 0, 0, 7); x.fill();
    } else if (t === 'cues') {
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
    } else if (t === 'neon') {
      glowStroke(x, '#ff3fd8', function () { x.beginPath(); x.arc(32, 32, 26, 0, 7); });
      glowStroke(x, '#22e6ff', function () { x.beginPath(); x.arc(32, 32, 21, 0, 7); });
      ball(x, 32, 32, 16, 8);
    } else if (t === 'galaxy') {
      var ng = x.createRadialGradient(22, 22, 1, 22, 22, 26);
      ng.addColorStop(0, 'rgba(255,110,220,.55)'); ng.addColorStop(1, 'rgba(255,110,220,0)');
      x.fillStyle = ng; x.fillRect(0, 0, 64, 64);
      dots(x, [[8, 10, 0.8], [18, 54, 1], [54, 8, 1.2], [58, 40, 0.8], [10, 36, 0.7], [44, 57, 1], [28, 6, 0.7], [52, 24, 0.6], [6, 58, 0.9]], '#fff');
      x.lineWidth = 2.5; x.strokeStyle = '#ffd36e';
      x.beginPath(); x.ellipse(32, 33, 28, 8, -0.35, Math.PI, Math.PI * 2); x.stroke();
      ball(x, 32, 33, 16, 8);
      x.beginPath(); x.ellipse(32, 33, 28, 8, -0.35, 0, Math.PI); x.stroke();
    } else if (t === 'bolt') {
      var bp = [36, 4, 15, 36, 29, 36, 22, 60, 49, 24, 35, 24, 44, 4];
      glowStroke(x, '#fff7a0', function () { polyPath(x, bp); });
      poly(x, bp, '#ffe14a');
      poly(x, [36, 4, 15, 36, 22, 36, 40, 6], '#fff3a0');
    } else if (t === 'skull') {
      x.fillStyle = '#f2efe6';
      x.beginPath(); x.arc(32, 28, 19, 0, 7); x.fill();
      rr(x, 22, 36, 20, 16, 4); x.fill();
      x.fillStyle = '#111';
      x.beginPath(); x.ellipse(25, 29, 5, 6, 0, 0, 7); x.fill();
      x.beginPath(); x.ellipse(39, 29, 5, 6, 0, 0, 7); x.fill();
      poly(x, [32, 35, 29, 41, 35, 41], '#111');
      dots(x, [[25, 30, 1.6], [39, 30, 1.6]], '#ff3b3b');
      x.strokeStyle = '#555'; x.lineWidth = 1;
      x.beginPath(); x.moveTo(23, 45); x.lineTo(41, 45);
      [27, 32, 37].forEach(function (k) { x.moveTo(k, 45); x.lineTo(k, 52); });
      x.stroke();
    } else if (t === 'trophy') {
      var tg = x.createLinearGradient(16, 0, 48, 0);
      tg.addColorStop(0, '#a16207'); tg.addColorStop(0.45, '#ffe680'); tg.addColorStop(1, '#b07a0a');
      x.strokeStyle = '#e0b020'; x.lineWidth = 3;
      x.beginPath(); x.arc(17, 20, 7, Math.PI * 0.5, Math.PI * 1.5); x.stroke();
      x.beginPath(); x.arc(47, 20, 7, -Math.PI * 0.5, Math.PI * 0.5); x.stroke();
      x.fillStyle = tg;
      x.beginPath(); x.moveTo(16, 10); x.lineTo(48, 10); x.quadraticCurveTo(48, 38, 32, 41);
      x.quadraticCurveTo(16, 38, 16, 10); x.fill();
      x.fillRect(29, 40, 6, 9);
      x.fillStyle = '#7a4a05'; rr(x, 20, 48, 24, 9, 2); x.fill();
      x.fillStyle = '#ffe680'; x.fillRect(26, 51, 12, 3);
      ball(x, 32, 23, 8, 8);
    } else if (GEMS[t]) {
      gem(x, GEMS[t]);
    } else if (t === 'flag') {
      x.fillStyle = '#012169'; x.fillRect(0, 0, 64, 64);
      x.lineCap = 'butt';
      x.beginPath(); x.moveTo(0, 0); x.lineTo(64, 64); x.moveTo(64, 0); x.lineTo(0, 64);
      x.strokeStyle = '#fff'; x.lineWidth = 11; x.stroke();
      x.strokeStyle = '#c8102e'; x.lineWidth = 4; x.stroke();
      x.fillStyle = '#fff'; x.fillRect(26, 0, 12, 64); x.fillRect(0, 26, 64, 12);
      x.fillStyle = '#c8102e'; x.fillRect(28.5, 0, 7, 64); x.fillRect(0, 28.5, 64, 7);
      ball(x, 32, 32, 14, 8);
    } else if (t === 'shield') {
      shieldPath(x); x.fillStyle = '#ffd23f'; x.fill();
      x.strokeStyle = '#7a5200'; x.lineWidth = 1.5; x.stroke();
      x.save(); x.translate(32, 33); x.scale(0.8, 0.8); x.translate(-32, -33);
      shieldPath(x); x.fillStyle = '#b91c1c'; x.fill(); x.restore();
      starPath(x, 32, 32, 13, 5.5, 5); x.fillStyle = '#ffd23f'; x.fill();
    } else if (t === 'target') {
      [[29, '#d42020'], [24, '#fff'], [19, '#d42020'], [14, '#fff']].forEach(function (c) {
        x.fillStyle = c[1]; x.beginPath(); x.arc(32, 32, c[0], 0, 7); x.fill();
      });
      ball(x, 32, 32, 9, 8);
    } else if (t === 'sred') {
      ball(x, 32, 32, 23, 0, '#c4122f');
    } else if (t === 'ace') {
      rr(x, 13, 5, 38, 54, 5); x.fillStyle = '#fff'; x.fill();
      x.strokeStyle = '#c9c9c9'; x.lineWidth = 1; x.stroke();
      x.fillStyle = '#111';
      x.beginPath(); x.moveTo(32, 15); x.bezierCurveTo(40, 24, 48, 28, 46, 36);
      x.bezierCurveTo(44, 43, 35, 43, 32, 38); x.bezierCurveTo(29, 43, 20, 44, 18, 36);
      x.bezierCurveTo(16, 28, 24, 24, 32, 15); x.closePath(); x.fill();
      poly(x, [32, 36, 37, 48, 27, 48], '#111');
      x.font = 'bold 9px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('A', 19, 12);
      x.save(); x.translate(45, 52); x.rotate(Math.PI); x.fillText('A', 0, 0); x.restore();
    } else if (t === 'rainbow') {
      x.lineWidth = 4; x.lineCap = 'butt';
      ['#ff3b3b', '#ff9f1a', '#ffe14a', '#3fdc5a', '#3b82f6', '#8b5cf6'].forEach(function (c, k) {
        x.strokeStyle = c; x.beginPath(); x.arc(32, 50, 28 - k * 4, Math.PI, Math.PI * 2); x.stroke();
      });
      dots(x, [[8, 52, 6], [15, 50, 7], [22, 54, 5], [42, 54, 5], [49, 50, 7], [56, 52, 6]], '#fff');
      ball(x, 32, 47, 9, 8);
    } else if (t === 'moon') {
      dots(x, [[10, 10, 0.9], [52, 8, 1.1], [56, 30, 0.8], [8, 46, 0.8], [20, 58, 1], [44, 16, 0.6], [34, 56, 0.7]], '#fff');
      x.save(); x.beginPath(); x.arc(28, 30, 20, 0, 7); x.clip();
      x.fillStyle = '#ffe9a8';
      x.beginPath(); x.rect(0, 0, 64, 64); x.moveTo(55, 24); x.arc(38, 24, 17, 0, Math.PI * 2);
      x.fill('evenodd'); x.restore();
      dots(x, [[16, 34, 2], [22, 44, 1.6], [13, 26, 1.2]], '#e6c96e');
      ball(x, 50, 50, 8, 8);
    } else if (t === 'star') {
      starPath(x, 32, 34, 27, 11.5, 5); x.fillStyle = '#ffd23f'; x.fill();
      x.strokeStyle = '#a16207'; x.lineWidth = 2; x.stroke();
      ball(x, 32, 34, 8, 8);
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
      if (t === 'ice') dots(x, [[12, 14, 2], [52, 18, 2], [48, 52, 2], [14, 50, 2]], '#fff');
    }
    x.strokeStyle = 'rgba(255,255,255,.4)'; x.lineWidth = 2; x.strokeRect(1, 1, 62, 62);
  }
  function avatarURL(i) {
    i = Number(i);
    i = i >= 0 && i < AVATARS.length ? Math.floor(i) : 0;
    if (!cache[i]) {
      var c = document.createElement('canvas');
      c.width = c.height = SIZE;
      var x = c.getContext('2d');
      x.scale(SIZE / 64, SIZE / 64);
      draw(x, i);
      cache[i] = c.toDataURL('image/png');
    }
    return cache[i];
  }
  return { SITE: SITE, STAR_RULES: STAR_RULES, TIERS: TIERS, stars: stars, winRate: winRate, ROLES: ROLES,
    AVATARS: AVATARS, avatarURL: avatarURL };
});
