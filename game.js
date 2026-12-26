/* Shared rules and physics for 8-Ball, 9-Ball, Straight Pool and Snooker.
   The server runs every shot with this file; the browser uses it for drawing. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Pool = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var W = 1000, H = 500;
  // Top speed of the white ball, and how the cloth slows the balls down: FK while they are fast, FC all the time.
  // (First version: 2100, 0.65, 70. These start slower and glide to a stop. December 2026: 0.5 became 0.45, so balls run a bit further.)
  var MAXV = 1800, FK = 0.45, FC = 60;
  // How much speed is left after a hit: ball on ball, ball on cushion, ball on the corner of a pocket. A cushion slows the ball down in
  // both directions by the same amount, so it comes off at the angle it went in, and a rebound shot goes where the player aims it.
  var E_BALL = 0.95, E_RAIL = 0.9, E_JAW = 0.7;
  var FPS = 60, SUB = 10, REC = 2, MAX_FRAMES = FPS * 25;
  var MODES = { '8ball': '8-Ball', '9ball': '9-Ball', 'straight': 'Straight Pool', 'snooker': 'Snooker' };
  var STRAIGHT_BALLS = 8; // Straight Pool: the first player to pot this many balls wins
  var SOLIDS = [1, 2, 3, 4, 5, 6, 7], STRIPES = [9, 10, 11, 12, 13, 14, 15];

  // ---------- Table geometry ----------
  function makePockets(cOff, cr, sOff, sr, a) {
    return [
      { x: -cOff, y: -cOff, r: cr, ax: a, ay: a, side: false },
      { x: W / 2, y: -sOff, r: sr, ax: W / 2, ay: -a, side: true },
      { x: W + cOff, y: -cOff, r: cr, ax: W - a, ay: a, side: false },
      { x: -cOff, y: H + cOff, r: cr, ax: a, ay: H - a, side: false },
      { x: W / 2, y: H + sOff, r: sr, ax: W / 2, ay: H + a, side: true },
      { x: W + cOff, y: H + cOff, r: cr, ax: W - a, ay: H - a, side: false }
    ];
  }
  function makeJaws(cm, sm) {
    return [[cm, 0], [0, cm], [W - cm, 0], [W, cm], [0, H - cm], [cm, H],
      [W, H - cm], [W - cm, H], [W / 2 - sm, 0], [W / 2 + sm, 0], [W / 2 - sm, H], [W / 2 + sm, H]];
  }
  // R is the ball size. The balls are 10% and the pockets 5% bigger than they first were, to look like the classic 8-ball sites.
  // Snooker has tighter pockets than pool.
  var POOL = { snooker: false, R: 13.2, CM: 39.9, SM: 28.35, HEAD_X: 750, FOOT_X: 250, HOLE_C: 22.05, HOLE_S: 18.9,
    POCKETS: makePockets(7.35, 29.4, 15.75, 26.25, 4.2), JAWS: makeJaws(39.9, 28.35), SPOTS: { 8: [250, 250], 9: [250, 250] } };
  var SNOOKER = { snooker: true, R: 13.2, CM: 33.6, SM: 23.1, HEAD_X: 794, FOOT_X: 250, HOLE_C: 22.05, HOLE_S: 17.85, D_R: 82,
    POCKETS: makePockets(6.3, 28.35, 13.65, 23.1, 3.15), JAWS: makeJaws(33.6, 23.1),
    SPOTS: { 16: [794, 168], 17: [794, 332], 18: [794, 250], 19: [500, 250], 20: [250, 250], 21: [91, 250] } };
  var GEO, R, CM, SM, HEAD_X, FOOT_X, POCKETS, JAWS;
  function use(mode) {
    GEO = mode === 'snooker' ? SNOOKER : POOL;
    R = GEO.R; CM = GEO.CM; SM = GEO.SM; HEAD_X = GEO.HEAD_X; FOOT_X = GEO.FOOT_X;
    POCKETS = GEO.POCKETS; JAWS = GEO.JAWS;
    return GEO;
  }
  use('8ball');

  var CUES = [
    { id: 'basic', name: 'Standard Cue', price: 0, aim: 1.0, power: 1.0,
      spin: 1.0, shaft: '#e8c48a', butt: '#4a1f0a', ring: '#d4af37' },
    { id: 'oak', name: 'Oak Classic', price: 300, aim: 1.15, power: 1.03,
      spin: 1.1, shaft: '#d9a86c', butt: '#2b1407', ring: '#c0c0c0' },
    { id: 'royal', name: 'Royal Blue', price: 800, aim: 1.3, power: 1.06,
      spin: 1.2, shaft: '#e6d3b0', butt: '#1e3a8a', ring: '#f4c542' },
    { id: 'dragon', name: 'Dragon Fire', price: 1500, aim: 1.45, power: 1.09,
      spin: 1.3, shaft: '#f1d9a8', butt: '#b91c1c', ring: '#111111' },
    { id: 'galaxy', name: 'Galaxy', price: 3000, aim: 1.6, power: 1.12,
      spin: 1.4, shaft: '#d8d4f0', butt: '#4c1d95', ring: '#22d3ee' },
    { id: 'king', name: 'Golden King', price: 6000, aim: 1.8, power: 1.15,
      spin: 1.5, shaft: '#f5e6b8', butt: '#a16207', ring: '#fde047' }
  ];

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rnd(n) { return Math.floor(Math.random() * n); }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = rnd(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function groupOf(n) { return n === 0 ? 'cue' : n < 8 ? 'solids' : n === 8 ? 'eight' : 'stripes'; }
  function cueById(id) {
    for (var i = 0; i < CUES.length; i++) if (CUES[i].id === id) return CUES[i];
    return CUES[0];
  }
  function mk(n, x, y) { return { n: n, x: x, y: y, vx: 0, vy: 0, potted: false }; }

  // ---------- Snooker balls: 1-15 reds, 16 yellow, 17 green, 18 brown, 19 blue, 20 pink, 21 black ----------
  var SNOOKER_VALUE = { 16: 2, 17: 3, 18: 4, 19: 5, 20: 6, 21: 7 };
  var SNOOKER_NAME = { 16: 'yellow', 17: 'green', 18: 'brown', 19: 'blue', 20: 'pink', 21: 'black' };
  function isRed(n) { return n >= 1 && n <= 15; }
  function isColour(n) { return n >= 16 && n <= 21; }
  function valueOf(n) { return isRed(n) ? 1 : (SNOOKER_VALUE[n] || 4); }
  function nameOf(n) { return isRed(n) ? 'a red' : 'the ' + SNOOKER_NAME[n]; }
  function onTable(balls, n) {
    for (var i = 0; i < balls.length; i++) if (balls[i].n === n && !balls[i].potted) return true;
    return false;
  }
  function redsLeft(balls) {
    var c = 0;
    for (var i = 0; i < balls.length; i++) if (!balls[i].potted && isRed(balls[i].n)) c++;
    return c;
  }
  function nextColour(balls) {
    for (var n = 16; n <= 21; n++) if (onTable(balls, n)) return n;
    return 0;
  }

  // ---------- Racks ----------
  // The balls are racked at the left end (FOOT_X) and players break from the right end (HEAD_X)
  function rack8() {
    var balls = [mk(0, HEAD_X, H / 2)], order = [], i;
    var s1 = SOLIDS[rnd(7)], s2 = STRIPES[rnd(7)];
    for (i = 0; i < 15; i++) order.push(0);
    order[4] = 8;
    if (Math.random() < 0.5) { order[10] = s1; order[14] = s2; } else { order[10] = s2; order[14] = s1; }
    var rest = shuffle(SOLIDS.concat(STRIPES).filter(function (n) { return n !== s1 && n !== s2; }));
    for (i = 0; i < 15; i++) if (!order[i]) order[i] = rest.pop();
    var dx = Math.sqrt(3) * R + 0.4, gap = 2 * R + 0.4, k = 0;
    for (var row = 0; row < 5; row++) {
      for (var j = 0; j <= row; j++) balls.push(mk(order[k++], FOOT_X - row * dx, H / 2 + (j - row / 2) * gap));
    }
    return balls;
  }
  function rack9() {
    var balls = [mk(0, HEAD_X, H / 2)], rest = shuffle([2, 3, 4, 5, 6, 7, 8]), rows = [1, 2, 3, 2, 1], k = 0;
    var dx = Math.sqrt(3) * R + 0.4, gap = 2 * R + 0.4;
    for (var r = 0; r < 5; r++) {
      for (var j = 0; j < rows[r]; j++) {
        var n = r === 0 ? 1 : (r === 2 && j === 1) ? 9 : rest[k++];
        balls.push(mk(n, FOOT_X - r * dx, H / 2 + (j - (rows[r] - 1) / 2) * gap));
      }
    }
    return balls;
  }
  function rackSnooker() {
    var S = SNOOKER.SPOTS, balls = [mk(0, HEAD_X + 30, H / 2 - 40)], k = 0;
    [18, 17, 16, 19, 20, 21].forEach(function (n) { balls.push(mk(n, S[n][0], S[n][1])); });
    var dx = Math.sqrt(3) * R + 0.3, gap = 2 * R + 0.3, startX = S[20][0] - 2 * R - 1.5;
    for (var row = 0; row < 5; row++) {
      for (var j = 0; j <= row; j++) balls.push(mk(1 + k++, startX - row * dx, H / 2 + (j - row / 2) * gap));
    }
    return balls;
  }

  function rackStraight() {
    var balls = rack8(), nums = shuffle(SOLIDS.concat(8, STRIPES));
    for (var i = 1; i < balls.length; i++) balls[i].n = nums[i - 1];
    return balls;
  }

  function remaining(balls, g) {
    var c = 0;
    for (var i = 0; i < balls.length; i++) if (!balls[i].potted && groupOf(balls[i].n) === g) c++;
    return c;
  }
  function lowest(balls) {
    var m = 99;
    for (var i = 0; i < balls.length; i++) { var b = balls[i]; if (!b.potted && b.n > 0 && b.n < m) m = b.n; }
    return m === 99 ? 0 : m;
  }
  function free(balls, x, y, ex) {
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      if (b.potted || b.n === ex) continue;
      var dx = b.x - x, dy = b.y - y;
      if (dx * dx + dy * dy < (2 * R + 0.5) * (2 * R + 0.5)) return false;
    }
    return true;
  }
  // area: false = anywhere, true = behind the head string (pool), 'D' = inside the D (snooker)
  function validCuePos(balls, x, y, area) {
    if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) return false;
    if (x < R || x > W - R || y < R || y > H - R) return false;
    if (area && x < HEAD_X) return false;
    if (area === 'D') {
      var dx = x - HEAD_X, dy = y - H / 2;
      if (dx * dx + dy * dy > GEO.D_R * GEO.D_R) return false;
    }
    return free(balls, x, y, 0);
  }
  function clampCue(st, x, y) {
    use(st.mode);
    var area = st.kitchenOnly;
    x = clamp(x, R, W - R); y = clamp(y, R, H - R);
    if (area) x = Math.max(x, HEAD_X);
    if (area === 'D') {
      var dx = x - HEAD_X, dy = y - H / 2, d = Math.sqrt(dx * dx + dy * dy), lim = GEO.D_R - 0.05;
      if (d > lim) { x = HEAD_X + dx * lim / d; y = H / 2 + dy * lim / d; }
    }
    return validCuePos(st.balls, x, y, area) ? { x: x, y: y } : null;
  }
  function placeCueDefault(balls, area) {
    var c = balls[0];
    c.potted = false; c.vx = 0; c.vy = 0;
    var cx = area === 'D' ? HEAD_X + GEO.D_R * 0.45 : HEAD_X, step = area === 'D' ? 5 : 12;
    for (var ring = 0; ring < 80; ring++) {
      for (var a = 0; a < 16; a++) {
        var ang = a / 16 * Math.PI * 2;
        var x = clamp(cx + Math.cos(ang) * ring * step, R, W - R);
        var y = clamp(H / 2 + Math.sin(ang) * ring * step, R, H - R);
        if (validCuePos(balls, x, y, area || false)) { c.x = x; c.y = y; return; }
      }
    }
  }
  // Put a ball back: its own spot, then (snooker) the highest free spot, then along the centre line
  function respot(balls, n) {
    var b = null, i;
    for (i = 0; i < balls.length; i++) if (balls[i].n === n) b = balls[i];
    if (!b) return;
    b.potted = false; b.vx = 0; b.vy = 0;
    var own = GEO.SPOTS[n] || [FOOT_X, H / 2], cand = [own];
    if (GEO.snooker) [21, 20, 19, 18, 17, 16].forEach(function (k) { cand.push(GEO.SPOTS[k]); });
    for (i = 0; i < cand.length; i++) {
      if (free(balls, cand[i][0], cand[i][1], n)) { b.x = cand[i][0]; b.y = cand[i][1]; return; }
    }
    for (var d = 2; d < W; d += 2) {
      if (own[0] - d >= R && free(balls, own[0] - d, own[1], n)) { b.x = own[0] - d; b.y = own[1]; return; }
      if (own[0] + d <= W - R && free(balls, own[0] + d, own[1], n)) { b.x = own[0] + d; b.y = own[1]; return; }
    }
    b.x = own[0]; b.y = own[1];
  }

  function newGame(mode) {
    mode = MODES[mode] ? mode : '8ball';
    use(mode);
    var snk = mode === 'snooker';
    var st = { mode: mode, balls: snk ? rackSnooker() : mode === 'straight' ? rackStraight() : mode === '9ball' ? rack9() : rack8(),
      cur: Math.random() < 0.5 ? 0 : 1, groups: [null, null], isBreak: true, ballInHand: true,
      kitchenOnly: snk ? 'D' : true, phase: 'play', winner: -1 };
    if (snk) { st.score = [0, 0]; st.onRed = true; st.brk = 0; }
    if (mode === 'straight') { st.score = [0, 0]; st.target = STRAIGHT_BALLS; }
    return st;
  }
  // What the striker is "on" in snooker: 'red', 'colour' (free choice) or a colour number (in sequence)
  function snookerTarget(st) {
    var rl = redsLeft(st.balls);
    if (rl > 0) return st.onRed ? 'red' : 'colour';
    if (!st.onRed) return 'colour';
    return nextColour(st.balls);
  }
  function snookerHint(st) {
    var t = snookerTarget(st);
    if (t === 'red') return 'On a red';
    if (t === 'colour') return 'On a colour';
    return t ? 'On the ' + SNOOKER_NAME[t] : 'Frame over';
  }
  function pointsLeft(st) {
    var rl = redsLeft(st.balls), s = 0;
    if (rl > 0) return rl * 8 + 27 + (st.onRed ? 0 : 7);
    if (!st.onRed) s += 7;
    for (var n = 16; n <= 21; n++) if (onTable(st.balls, n)) s += valueOf(n);
    return s;
  }
  function isLegalTarget(st, n) {
    if (st.mode === 'snooker') {
      var t = snookerTarget(st);
      return t === 'red' ? isRed(n) : t === 'colour' ? isColour(n) : n === t;
    }
    if (st.mode === 'straight') return true;
    if (st.mode === '9ball') return n === lowest(st.balls);
    if (st.isBreak) return true;
    var g = st.groups[st.cur];
    if (!g) return n !== 8;
    if (remaining(st.balls, g) === 0) return n === 8;
    return groupOf(n) === g;
  }

  // ---------- Physics ----------
  function note(sim, arr) { if (sim.events.length < 400) sim.events.push([sim.frames.length].concat(arr)); }
  function record(balls, sim) {
    var f = [];
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      if (b.potted) f.push(null, null);
      else f.push(Math.round(b.x * 10) / 10, Math.round(b.y * 10) / 10);
    }
    sim.frames.push(f);
  }
  function collide(a, b, sim) {
    var dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
    if (d2 >= 4 * R * R || d2 === 0) return;
    var d = Math.sqrt(d2), nx = dx / d, ny = dy / d, ov = (2 * R - d) / 2;
    a.x -= nx * ov; a.y -= ny * ov; b.x += nx * ov; b.y += ny * ov;
    var vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (vn <= 0) return;
    var c = a.n === 0 ? a : (b.n === 0 ? b : null);
    var before = c ? Math.sqrt(c.vx * c.vx + c.vy * c.vy) : 0;
    var j = vn * (1 + E_BALL) / 2;
    a.vx -= j * nx; a.vy -= j * ny; b.vx += j * nx; b.vy += j * ny;
    if (vn > 60) note(sim, ['b', Math.round(vn)]);
    if (c && sim.firstHit === null) {
      sim.firstHit = (c === a ? b : a).n;
      var f = clamp(0.18 + 0.6 * sim.spinY, -0.6, 0.85), m = before > 0 ? j / before : 0;
      c.vx += sim.dir.x * before * f * m; c.vy += sim.dir.y * before * f * m;
    }
  }
  function cushions(b, sim) {
    var ivx = b.vx, ivy = b.vy, axis = 0, vn = 0;
    if (b.y > CM && b.y < H - CM) {
      if (b.x < R) { b.x = R; if (b.vx < 0) { vn = -b.vx; b.vx = -b.vx * E_RAIL; b.vy *= E_RAIL; axis = 1; } }
      else if (b.x > W - R) { b.x = W - R; if (b.vx > 0) { vn = b.vx; b.vx = -b.vx * E_RAIL; b.vy *= E_RAIL; axis = 1; } }
    }
    if (b.x > CM && b.x < W - CM && Math.abs(b.x - W / 2) > SM) {
      if (b.y < R) { b.y = R; if (b.vy < 0) { vn = -b.vy; b.vy = -b.vy * E_RAIL; b.vx *= E_RAIL; axis = 2; } }
      else if (b.y > H - R) { b.y = H - R; if (b.vy > 0) { vn = b.vy; b.vy = -b.vy * E_RAIL; b.vx *= E_RAIL; axis = 2; } }
    }
    if (axis) {
      if (vn > 60) note(sim, ['r', Math.round(vn)]);
      if (sim.firstHit !== null) sim.railAfter = true;
      if (b.n === 0 && Math.abs(sim.spinX) > 0.05) {
        var sp = Math.sqrt(ivx * ivx + ivy * ivy) || 1, k = sim.spinX * sp * 0.3;
        if (axis === 1) b.vy += (ivx / sp) * k; else b.vx += (-ivy / sp) * k;
        sim.spinX *= 0.5;
      }
    }
    for (var i = 0; i < JAWS.length; i++) {
      var jx = JAWS[i][0], jy = JAWS[i][1], dx = b.x - jx, dy = b.y - jy, d2 = dx * dx + dy * dy;
      if (d2 < R * R && d2 > 0) {
        var d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
        b.x = jx + nx * R; b.y = jy + ny * R;
        var v = b.vx * nx + b.vy * ny;
        if (v < 0) {
          b.vx -= (1 + E_JAW) * v * nx; b.vy -= (1 + E_JAW) * v * ny;
          if (sim.firstHit !== null) sim.railAfter = true;
        }
      }
    }
  }
  function pot(b, idx, pi, sim) {
    b.potted = true; b.vx = 0; b.vy = 0; b.x = POCKETS[pi].x; b.y = POCKETS[pi].y;
    sim.potted.push(b.n);
    sim.events.push([sim.frames.length, 'p', idx, pi]);
  }
  function pockets(b, idx, sim) {
    var best = 0, bd = 1e9;
    for (var i = 0; i < POCKETS.length; i++) {
      var p = POCKETS[i], dx = b.x - p.x, dy = b.y - p.y, d2 = dx * dx + dy * dy;
      if (d2 < p.r * p.r) { pot(b, idx, i, sim); return; }
      if (d2 < bd) { bd = d2; best = i; }
    }
    if (b.x < -R || b.x > W + R || b.y < -R || b.y > H + R) pot(b, idx, best, sim);
  }
  function step(balls, sim, dt) {
    var i, j, b, n = balls.length;
    for (i = 0; i < n; i++) { b = balls[i]; if (!b.potted) { b.x += b.vx * dt; b.y += b.vy * dt; } }
    for (i = 0; i < n; i++) {
      if (balls[i].potted) continue;
      for (j = i + 1; j < n; j++) if (!balls[j].potted) collide(balls[i], balls[j], sim);
    }
    for (i = 0; i < n; i++) { b = balls[i]; if (b.potted) continue; cushions(b, sim); if (!b.potted) pockets(b, i, sim); }
    for (i = 0; i < n; i++) {
      b = balls[i];
      if (b.potted) continue;
      var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      if (sp === 0) continue;
      var ns = sp - (FK * sp + FC) * dt;
      if (ns <= 1.5) { b.vx = 0; b.vy = 0; } else { var f = ns / sp; b.vx *= f; b.vy *= f; }
    }
  }
  function anyMoving(balls) {
    for (var i = 0; i < balls.length; i++) { var b = balls[i]; if (!b.potted && (b.vx !== 0 || b.vy !== 0)) return true; }
    return false;
  }
  function simulate(balls, shot, cue) {
    var sim = { firstHit: null, potted: [], railAfter: false, frames: [], events: [],
      spinX: shot.spinX * cue.spin, spinY: -shot.spinY * cue.spin,
      dir: { x: Math.cos(shot.angle), y: Math.sin(shot.angle) } };
    var c = balls[0], sp = MAXV * cue.power * (0.04 + 0.96 * shot.power);
    c.vx = sim.dir.x * sp; c.vy = sim.dir.y * sp;
    record(balls, sim);
    var dt = 1 / FPS / SUB, frame = 0;
    while (frame < MAX_FRAMES) {
      for (var i = 0; i < SUB; i++) step(balls, sim, dt);
      frame++;
      var moving = anyMoving(balls);
      if (frame % REC === 0 || !moving) record(balls, sim);
      if (!moving) break;
    }
    for (var k = 0; k < balls.length; k++) { balls[k].vx = 0; balls[k].vy = 0; }
    return sim;
  }

  // ---------- Rules: 8-Ball ----------
  function judge8(st, sim, pre, names) {
    var me = st.cur, potObj = [], scratch = false, foul = null, extra = '', msg = '', i;
    for (i = 0; i < sim.potted.length; i++) { if (sim.potted[i] === 0) scratch = true; else potObj.push(sim.potted[i]); }
    if (sim.firstHit === null) foul = 'No ball was hit';
    else if (!pre.wasBreak) {
      if (!pre.g) { if (sim.firstHit === 8) foul = 'The 8-ball was hit first'; }
      else if (pre.cleared) { if (sim.firstHit !== 8) foul = 'The 8-ball had to be hit first'; }
      else if (groupOf(sim.firstHit) !== pre.g) foul = sim.firstHit === 8 ? 'The 8-ball was hit first' : 'Wrong ball hit first';
    }
    if (!foul && !pre.wasBreak && potObj.length === 0 && !sim.railAfter) foul = 'No ball hit a cushion after contact';
    if (scratch) foul = 'The white ball went in';
    if (potObj.indexOf(8) >= 0) {
      if (pre.wasBreak) {
        respot(st.balls, 8);
        potObj = potObj.filter(function (n) { return n !== 8; });
        extra = ' The 8-ball was put back.';
      } else {
        st.phase = 'over';
        if (pre.cleared && !foul) { st.winner = me; return { msg: names[me] + ' sank the 8-ball and wins!', kind: 'good' }; }
        st.winner = 1 - me;
        return { kind: 'foul', msg: foul ? names[me] + ' sank the 8-ball with a foul (' + foul.toLowerCase() + ').'
          : names[me] + ' sank the 8-ball too early.' };
      }
    }
    if (!foul && !pre.wasBreak && !pre.g && potObj.length) {
      st.groups[me] = groupOf(potObj[0]);
      st.groups[1 - me] = st.groups[me] === 'solids' ? 'stripes' : 'solids';
      msg = names[me] + ' is ' + st.groups[me] + '. ';
    }
    var keep = false;
    if (!foul) {
      if (pre.wasBreak) keep = potObj.length > 0;
      else if (st.groups[me]) keep = potObj.some(function (n) { return groupOf(n) === st.groups[me]; });
    }
    st.isBreak = false; st.kitchenOnly = false;
    if (foul) {
      st.cur = 1 - me; st.ballInHand = true;
      if (scratch) placeCueDefault(st.balls, false);
      return { kind: 'foul', msg: 'Foul! ' + foul + '. ' + names[st.cur] + ' has ball in hand.' + extra };
    }
    if (keep) return { msg: msg + names[me] + ' goes again.' + extra, kind: 'good' };
    st.cur = 1 - me;
    return { msg: msg + names[st.cur] + "'s turn." + extra, kind: '' };
  }

  // ---------- Rules: 9-Ball ----------
  function judge9(st, sim, pre, names) {
    var me = st.cur, potObj = [], scratch = false, foul = null, extra = '', i;
    for (i = 0; i < sim.potted.length; i++) { if (sim.potted[i] === 0) scratch = true; else potObj.push(sim.potted[i]); }
    if (sim.firstHit === null) foul = 'No ball was hit';
    else if (sim.firstHit !== pre.low) foul = 'The ' + pre.low + '-ball had to be hit first';
    if (!foul && !pre.wasBreak && potObj.length === 0 && !sim.railAfter) foul = 'No ball hit a cushion after contact';
    if (scratch) foul = 'The white ball went in';
    var nine = potObj.indexOf(9) >= 0;
    st.isBreak = false; st.kitchenOnly = false;
    if (nine && !foul) { st.phase = 'over'; st.winner = me; return { msg: names[me] + ' sank the 9-ball and wins!', kind: 'good' }; }
    if (nine) { respot(st.balls, 9); extra = ' The 9-ball was put back.'; }
    if (foul) {
      st.cur = 1 - me; st.ballInHand = true;
      if (scratch) placeCueDefault(st.balls, false);
      return { kind: 'foul', msg: 'Foul! ' + foul + '. ' + names[st.cur] + ' has ball in hand.' + extra };
    }
    if (potObj.length) return { kind: 'good', msg: names[me] + ' goes again.' + extra };
    st.cur = 1 - me;
    return { kind: '', msg: names[st.cur] + "'s turn." + extra };
  }

  // ---------- Rules: Straight Pool ----------
  // Any ball, any pocket. The first player to pot STRAIGHT_BALLS balls wins. Balls potted with a foul do not count and go back on the table.
  function judgeStraight(st, sim, pre, names) {
    var me = st.cur, pots = [], scratch = false, foul = null, extra = '', i;
    for (i = 0; i < sim.potted.length; i++) { if (sim.potted[i] === 0) scratch = true; else pots.push(sim.potted[i]); }
    if (sim.firstHit === null) foul = 'No ball was hit';
    else if (!pre.wasBreak && !pots.length && !sim.railAfter) foul = 'No ball hit a cushion after contact';
    if (scratch) foul = 'The white ball went in';
    st.isBreak = false; st.kitchenOnly = false;
    if (foul) {
      for (i = 0; i < pots.length; i++) respot(st.balls, pots[i]);
      if (pots.length) extra = pots.length > 1 ? ' The potted balls were put back.' : ' The potted ball was put back.';
      st.cur = 1 - me; st.ballInHand = true;
      if (scratch) placeCueDefault(st.balls, false);
      return { kind: 'foul', msg: 'Foul! ' + foul + '. ' + names[st.cur] + ' has ball in hand.' + extra };
    }
    if (!pots.length) { st.cur = 1 - me; return { kind: '', msg: names[st.cur] + "'s turn." }; }
    st.score[me] = Math.min(st.target, st.score[me] + pots.length);
    if (st.score[me] >= st.target) {
      st.phase = 'over'; st.winner = me;
      return { kind: 'good', msg: names[me] + ' pots ' + st.target + ' balls and wins ' + st.score[me] + '-' + st.score[1 - me] + '!' };
    }
    return { kind: 'good', msg: names[me] + ' goes again. ' + (st.target - st.score[me]) + ' to go.' };
  }

  // ---------- Rules: Snooker ----------
  function reBlack(st, msg, names) {
    respot(st.balls, 21);
    st.cur = Math.random() < 0.5 ? 0 : 1; st.onRed = true; st.brk = 0; st.reBlack = true;
    st.ballInHand = true; st.kitchenOnly = 'D'; placeCueDefault(st.balls, 'D');
    return { kind: 'good', msg: msg + 'Scores are level, so the black is re-spotted. ' + names[st.cur] + ' plays first from the D.' };
  }
  function endFrame(st, names, msg) {
    st.phase = 'over';
    st.winner = st.score[0] > st.score[1] ? 0 : 1;
    return { kind: 'good', msg: msg + 'Frame over: ' + names[st.winner] + ' wins ' + st.score[st.winner] + '-' + st.score[1 - st.winner] + '.' };
  }
  function judgeSnooker(st, sim, pre, names) {
    var me = st.cur, opp = 1 - me, i, n, reasons = [], pen = 4;
    var potReds = [], potCols = [], scratch = false;
    for (i = 0; i < sim.potted.length; i++) {
      n = sim.potted[i];
      if (n === 0) scratch = true;
      else if (isRed(n)) potReds.push(n);
      else potCols.push(n);
    }
    var target = pre.target, first = sim.firstHit;
    function foul(reason, val) {
      if (reasons.indexOf(reason) < 0) reasons.push(reason);
      if (val) pen = Math.max(pen, val);
    }
    // The penalty is at least 4, or the value of the ball on, the ball hit or the ball wrongly potted (up to 7)
    if (typeof target === 'number') pen = Math.max(pen, valueOf(target));
    if (target === 'colour' && first !== null && isColour(first)) pen = Math.max(pen, valueOf(first));
    if (first === null) foul('missed every ball');
    else if (target === 'red' && !isRed(first)) foul('hit ' + nameOf(first) + ' first instead of a red', valueOf(first));
    else if (target === 'colour' && !isColour(first)) foul('hit a red when on a colour', 7);
    else if (typeof target === 'number' && first !== target) foul('hit ' + nameOf(first) + ' first instead of the ' + SNOOKER_NAME[target], valueOf(first));
    if (potReds.length && target !== 'red') foul('potted a red when not on a red', 0);
    for (i = 0; i < potCols.length; i++) {
      n = potCols[i];
      if (target === 'red') foul('potted ' + nameOf(n) + ' when on a red', valueOf(n));
      else if (target === 'colour' && n !== first) foul('potted ' + nameOf(n) + ', not the colour hit first', valueOf(n));
      else if (typeof target === 'number' && n !== target) foul('potted ' + nameOf(n) + ' out of order', valueOf(n));
    }
    if (scratch) foul('went in-off', 0);

    st.isBreak = false; st.ballInHand = false; st.kitchenOnly = false;
    potCols.sort(function (a, b) { return b - a; });

    if (reasons.length) {
      st.score[opp] += pen;
      var head = 'Foul by ' + names[me] + ': ' + reasons.slice(0, 2).join(', ') + '. ' + pen + ' points to ' + names[opp] + '. ';
      if (pre.reds === 0 && target === 21) {
        if (st.score[0] === st.score[1]) return reBlack(st, head, names);
        return endFrame(st, names, head);
      }
      for (i = 0; i < potCols.length; i++) respot(st.balls, potCols[i]);
      st.cur = opp; st.onRed = true; st.brk = 0;
      if (scratch) {
        st.ballInHand = true; st.kitchenOnly = 'D'; placeCueDefault(st.balls, 'D');
        head += names[opp] + ' has the white in hand in the D.';
      } else head += names[opp] + ' plays from where the white lies.';
      return { kind: 'foul', msg: head };
    }

    var scored = 0;
    if (target === 'red') {
      scored = potReds.length;
      if (scored) st.onRed = false;
    } else if (target === 'colour') {
      if (potCols.length) { scored = valueOf(potCols[0]); respot(st.balls, potCols[0]); }
      st.onRed = true;
    } else if (potCols.length) scored = valueOf(target);
    st.score[me] += scored;

    if (redsLeft(st.balls) === 0 && nextColour(st.balls) === 0) {
      var last = scored ? names[me] + ' pots the black. ' : '';
      if (st.score[0] === st.score[1]) return reBlack(st, last, names);
      return endFrame(st, names, last);
    }
    if (scored) {
      st.brk += scored;
      return { kind: 'good', msg: names[me] + ' scores ' + scored + ' (break ' + st.brk + '). ' + snookerHint(st) + '.' };
    }
    st.cur = opp; st.brk = 0; st.onRed = true;
    return { kind: '', msg: names[opp] + "'s turn. " + snookerHint(st) + '.' };
  }

  function takeShot(st, shot, cue, names) {
    use(st.mode);
    var pre = { wasBreak: st.isBreak };
    if (st.mode === 'snooker') { pre.target = snookerTarget(st); pre.reds = redsLeft(st.balls); }
    else { pre.g = st.groups[st.cur]; pre.low = lowest(st.balls); pre.cleared = !!pre.g && remaining(st.balls, pre.g) === 0; }
    if (st.ballInHand && validCuePos(st.balls, shot.cueX, shot.cueY, st.kitchenOnly)) {
      st.balls[0].x = shot.cueX; st.balls[0].y = shot.cueY;
    }
    st.ballInHand = false;
    var sim = simulate(st.balls, shot, cue);
    var res = st.mode === 'snooker' ? judgeSnooker(st, sim, pre, names)
      : st.mode === 'straight' ? judgeStraight(st, sim, pre, names)
      : st.mode === '9ball' ? judge9(st, sim, pre, names) : judge8(st, sim, pre, names);
    return { frames: sim.frames, events: sim.events, msg: res.msg, kind: res.kind };
  }
  function timeoutFoul(st, names) {
    use(st.mode);
    var who = st.cur, opp = 1 - who;
    if (st.mode === 'snooker') {
      var t = snookerTarget(st), pen = Math.max(4, typeof t === 'number' ? valueOf(t) : 4);
      st.score[opp] += pen; st.cur = opp; st.onRed = true; st.brk = 0;
      if (st.isBreak) { st.ballInHand = true; st.kitchenOnly = 'D'; }
      else { st.ballInHand = false; st.kitchenOnly = false; }
      return names[who] + ' ran out of time. ' + pen + ' points to ' + names[opp] + '.';
    }
    st.cur = opp; st.ballInHand = true;
    if (st.isBreak) { st.kitchenOnly = true; return names[who] + ' ran out of time. ' + names[opp] + ' breaks.'; }
    st.kitchenOnly = false;
    return names[who] + ' ran out of time. ' + names[opp] + ' has ball in hand.';
  }

  // ---------- Computer player ----------
  function gauss() { return (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.73; }
  function distFn(v) { return v / FK - FC / (FK * FK) * Math.log(1 + FK * v / FC); }
  function invDist(d) {
    var lo = 0, hi = 9000;
    for (var i = 0; i < 40; i++) { var m = (lo + hi) / 2; if (distFn(m) < d) lo = m; else hi = m; }
    return hi;
  }
  function pathClear(balls, x1, y1, x2, y2, excl, jaws) {
    var dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1, i, t, px, py;
    for (i = 0; i < balls.length; i++) {
      var o = balls[i];
      if (o.potted || excl.indexOf(o.n) >= 0) continue;
      t = clamp(((o.x - x1) * dx + (o.y - y1) * dy) / L2, 0, 1);
      px = x1 + dx * t - o.x; py = y1 + dy * t - o.y;
      if (px * px + py * py < (2 * R - 0.5) * (2 * R - 0.5)) return false;
    }
    if (jaws) {
      for (i = 0; i < JAWS.length; i++) {
        t = clamp(((JAWS[i][0] - x1) * dx + (JAWS[i][1] - y1) * dy) / L2, 0, 1);
        px = x1 + dx * t - JAWS[i][0]; py = y1 + dy * t - JAWS[i][1];
        if (px * px + py * py < (R * 0.6) * (R * 0.6)) return false;
      }
    }
    return true;
  }
  function evalShot(balls, c, b, p) {
    var ux = p.ax - b.x, uy = p.ay - b.y, dOP = Math.sqrt(ux * ux + uy * uy);
    ux /= dOP; uy /= dOP;
    if (p.side && Math.abs(uy) < 0.4) return null;
    var gx = b.x - ux * 2 * R, gy = b.y - uy * 2 * R;
    if (gx < R - 1 || gx > W - R + 1 || gy < R - 1 || gy > H - R + 1) return null;
    var vx = gx - c.x, vy = gy - c.y, dCG = Math.sqrt(vx * vx + vy * vy);
    if (dCG < 1) return null;
    vx /= dCG; vy /= dCG;
    var cos = vx * ux + vy * uy;
    if (cos < 0.2) return null;
    if (!pathClear(balls, c.x, c.y, gx, gy, [0, b.n], false)) return null;
    if (!pathClear(balls, b.x, b.y, p.ax, p.ay, [0, b.n], true)) return null;
    var score = cos * cos * cos / (1 + dCG / 700 + dOP / 500);
    if (p.side) score *= 0.85;
    var vo = invDist(dOP + 70), vc = vo / (cos * 0.975), v0 = invDist(dCG + distFn(vc));
    var power = (v0 / MAXV - 0.04) / 0.96;
    if (power > 1) { score *= 0.6; power = 1; }
    return { score: score, angle: Math.atan2(vy, vx), power: Math.max(power, 0.1), n: b.n };
  }
  function aiPlan(st, level) {
    use(st.mode);
    var noise = { easy: 0.03, medium: 0.011, hard: 0.0035 }[level] || 0.011;
    var snk = st.mode === 'snooker';
    if (snk) noise *= 0.7;
    var balls = st.balls, c = { x: balls[0].x, y: balls[0].y }, place = null, i, k, x, y;
    function done(angle, power) {
      var at = place || c;
      return { angle: angle, power: clamp(power, 0.05, 1), cueX: at.x, cueY: at.y, spinX: 0, spinY: 0 };
    }
    if (st.isBreak && snk) {
      // Snooker break-off: a thin hit on the end red of the back row
      var pl = { x: HEAD_X + 12, y: H / 2 - 40 };
      if (validCuePos(balls, pl.x, pl.y, 'D')) { place = pl; c = pl; }
      var reds = balls.filter(function (b) { return !b.potted && isRed(b.n); });
      reds.sort(function (a, b) { return (a.y - b.y) || (a.x - b.x); });
      var tg = reds[0];
      if (tg) {
        var ddx = tg.x - c.x, ddy = tg.y - c.y, dd = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
        var px = -ddy / dd, py = ddx / dd;
        if (py > 0) { px = -px; py = -py; }
        var ax = tg.x + px * 1.75 * R, ay = tg.y + py * 1.75 * R;
        return done(Math.atan2(ay - c.y, ax - c.x) + gauss() * (level === 'easy' ? 0.006 : 0.002), level === 'easy' ? 0.7 : 0.6);
      }
    }
    if (st.isBreak && !snk) {
      for (i = 0; i < 30; i++) {
        var pp = { x: HEAD_X + Math.random() * 50, y: H / 2 + (Math.random() - 0.5) * 140 };
        if (validCuePos(balls, pp.x, pp.y, true)) { place = pp; break; }
      }
      if (place) c = place;
      return done(Math.atan2(H / 2 - c.y, FOOT_X - c.x) + gauss() * 0.004, level === 'easy' ? 0.85 : 1);
    }
    var targets = balls.filter(function (b) { return !b.potted && b.n > 0 && isLegalTarget(st, b.n); });
    function weight(e) {
      if (snk && isColour(e.n)) e.score *= 1 + valueOf(e.n) * 0.12;
      return e;
    }
    if (st.ballInHand) {
      var area = st.kitchenOnly, best = null, stp = area === 'D' ? 12 : 42;
      var x0 = area ? HEAD_X : R + 8, x1 = area === 'D' ? HEAD_X + GEO.D_R : W - R - 6;
      var y0 = area === 'D' ? H / 2 - GEO.D_R : R + 8, y1 = area === 'D' ? H / 2 + GEO.D_R : H - R - 8;
      for (x = x0; x <= x1; x += stp) {
        for (y = y0; y <= y1; y += stp) {
          if (!validCuePos(balls, x, y, area)) continue;
          for (i = 0; i < targets.length; i++) {
            for (k = 0; k < 6; k++) {
              var e = evalShot(balls, { x: x, y: y }, targets[i], POCKETS[k]);
              if (e) weight(e);
              if (e && (!best || e.score > best.score)) { best = e; best.pos = { x: x, y: y }; }
            }
          }
        }
      }
      if (best) { place = best.pos; c = place; }
      else if (area) {
        for (x = x1; x >= x0; x -= 6) {
          if (validCuePos(balls, x, H / 2 + 20, area)) { place = { x: x, y: H / 2 + 20 }; c = place; break; }
        }
      }
    }
    var cands = [];
    targets.forEach(function (b) { POCKETS.forEach(function (p) { var e = evalShot(balls, c, b, p); if (e) cands.push(weight(e)); }); });
    cands.sort(function (a, b) { return b.score - a.score; });
    var pick = cands[0];
    if (level === 'easy' && cands.length > 1 && Math.random() < 0.4) pick = cands[rnd(Math.min(3, cands.length))];
    if (pick) return done(pick.angle + gauss() * noise, pick.power * (1 + gauss() * (level === 'easy' ? 0.08 : 0.03)));
    var fb = null;
    targets.forEach(function (b) {
      var d = Math.sqrt((b.x - c.x) * (b.x - c.x) + (b.y - c.y) * (b.y - c.y)) || 1;
      var ux = (b.x - c.x) / d, uy = (b.y - c.y) / d;
      var sc = (pathClear(balls, c.x, c.y, b.x - ux * 2 * R, b.y - uy * 2 * R, [0, b.n], false) ? 10000 : 0) - d;
      if (!fb || sc > fb.sc) fb = { sc: sc, angle: Math.atan2(uy, ux), d: d };
    });
    if (fb) return done(fb.angle + gauss() * noise, clamp(0.28 + fb.d / 1800, 0.28, 0.7));
    return done(Math.random() * Math.PI * 2, 0.5);
  }

  function geo(mode) { return mode === 'snooker' ? SNOOKER : POOL; }

  return { W: W, H: H, R: POOL.R, HEAD_X: POOL.HEAD_X, FOOT_X: POOL.FOOT_X, POCKETS: POOL.POCKETS, JAWS: POOL.JAWS,
    SOLIDS: SOLIDS, STRIPES: STRIPES, CUES: CUES, MODES: MODES, STRAIGHT_BALLS: STRAIGHT_BALLS, PLAYBACK_FPS: FPS / REC,
    SNOOKER_NAME: SNOOKER_NAME, SNOOKER_VALUE: SNOOKER_VALUE, geo: geo,
    cueById: cueById, groupOf: groupOf, remaining: remaining, lowest: lowest,
    redsLeft: redsLeft, nextColour: nextColour, snookerTarget: snookerTarget, snookerHint: snookerHint, pointsLeft: pointsLeft,
    isRed: isRed, isColour: isColour, valueOf: valueOf,
    validCuePos: validCuePos, clampCue: clampCue, isLegalTarget: isLegalTarget, newGame: newGame,
    takeShot: takeShot, timeoutFoul: timeoutFoul, aiPlan: aiPlan };
});
