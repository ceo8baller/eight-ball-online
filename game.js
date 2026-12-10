/* Shared rules and physics for 8-Ball, 9-Ball and Snooker.
   The server runs every shot with this file; the browser uses it for drawing. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Pool = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var W = 1000, H = 500, R = 11.5, CM = 38, SM = 27;
  var MAXV = 2100, FK = 0.65, FC = 70;
  var E_BALL = 0.95, E_RAIL = 0.78, E_JAW = 0.55;
  var HEAD_X = W * 0.25, FOOT_X = W * 0.75;
  var FPS = 60, SUB = 10, REC = 2, MAX_FRAMES = FPS * 25;

  var POCKETS = [
    { x: -7, y: -7, r: 28, ax: 4, ay: 4, side: false },
    { x: W / 2, y: -15, r: 25, ax: W / 2, ay: -4, side: true },
    { x: W + 7, y: -7, r: 28, ax: W - 4, ay: 4, side: false },
    { x: -7, y: H + 7, r: 28, ax: 4, ay: H - 4, side: false },
    { x: W / 2, y: H + 15, r: 25, ax: W / 2, ay: H + 4, side: true },
    { x: W + 7, y: H + 7, r: 28, ax: W - 4, ay: H - 4, side: false }
  ];
  var JAWS = [[CM, 0], [0, CM], [W - CM, 0], [W, CM], [0, H - CM], [CM, H],
    [W, H - CM], [W - CM, H], [W / 2 - SM, 0], [W / 2 + SM, 0],
    [W / 2 - SM, H], [W / 2 + SM, H]];
  var SOLIDS = [1, 2, 3, 4, 5, 6, 7], STRIPES = [9, 10, 11, 12, 13, 14, 15];
  var MODES = { '8ball': '8-Ball', '9ball': '9-Ball', 'snooker': 'Snooker' };

  // ---- Cue shop: edit names, prices and stats here ----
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

  // ---------- Snooker ball numbers: 1-15 reds, 16 yellow ... 21 black ----------
  var SNOOKER_VALUE = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1, 10: 1, 11: 1, 12: 1, 13: 1, 14: 1, 15: 1,
    16: 2, 17: 3, 18: 4, 19: 5, 20: 6, 21: 7 };
  var SNOOKER_NAME = { 16: 'yellow', 17: 'green', 18: 'brown', 19: 'blue', 20: 'pink', 21: 'black' };
  var SNOOKER_SPOTS = { 16: [HEAD_X, H / 2 + 62], 17: [HEAD_X, H / 2 - 62], 18: [HEAD_X, H / 2],
    19: [W / 2, H / 2], 20: [700, H / 2], 21: [860, H / 2] };
  function isRed(n) { return n >= 1 && n <= 15; }
  function isColour(n) { return n >= 16 && n <= 21; }
  function valueOf(n) { return SNOOKER_VALUE[n] || 4; }
  function redsLeft(balls) {
    var c = 0;
    for (var i = 0; i < balls.length; i++) if (!balls[i].potted && isRed(balls[i].n)) c++;
    return c;
  }
  function nextColour(balls) {
    for (var n = 16; n <= 21; n++) for (var i = 0; i < balls.length; i++) if (balls[i].n === n && !balls[i].potted) return n;
    return 0;
  }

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
      for (var j = 0; j <= row; j++) balls.push(mk(order[k++], FOOT_X + row * dx, H / 2 + (j - row / 2) * gap));
    }
    return balls;
  }
  function rack9() {
    var balls = [mk(0, HEAD_X, H / 2)], rest = shuffle([2, 3, 4, 5, 6, 7, 8]), rows = [1, 2, 3, 2, 1], k = 0;
    var dx = Math.sqrt(3) * R + 0.4, gap = 2 * R + 0.4;
    for (var r = 0; r < 5; r++) {
      for (var j = 0; j < rows[r]; j++) {
        var n = r === 0 ? 1 : (r === 2 && j === 1) ? 9 : rest[k++];
        balls.push(mk(n, FOOT_X + r * dx, H / 2 + (j - (rows[r] - 1) / 2) * gap));
      }
    }
    return balls;
  }
  function rackSnooker() {
    var balls = [mk(0, 205, H / 2)], i, k = 0;
    balls.push(mk(18, SNOOKER_SPOTS[18][0], SNOOKER_SPOTS[18][1]));
    balls.push(mk(17, SNOOKER_SPOTS[17][0], SNOOKER_SPOTS[17][1]));
    balls.push(mk(16, SNOOKER_SPOTS[16][0], SNOOKER_SPOTS[16][1]));
    balls.push(mk(19, SNOOKER_SPOTS[19][0], SNOOKER_SPOTS[19][1]));
    balls.push(mk(20, SNOOKER_SPOTS[20][0], SNOOKER_SPOTS[20][1]));
    balls.push(mk(21, SNOOKER_SPOTS[21][0], SNOOKER_SPOTS[21][1]));
    var dx = Math.sqrt(3) * R + 0.4, gap = 2 * R + 0.4, startX = 700 + 2 * R + 3;
    for (var row = 0; row < 5; row++) {
      for (var j = 0; j <= row; j++) balls.push(mk(1 + k++, startX + row * dx, H / 2 + (j - row / 2) * gap));
    }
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
  function validCuePos(balls, x, y, kitchenOnly) {
    if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) return false;
    return x >= R && x <= (kitchenOnly ? HEAD_X : W - R) && y >= R && y <= H - R && free(balls, x, y, 0);
  }
  function placeCueDefault(balls) {
    var c = balls[0];
    c.potted = false; c.vx = 0; c.vy = 0;
    for (var ring = 0; ring < 40; ring++) {
      for (var a = 0; a < 16; a++) {
        var ang = a / 16 * Math.PI * 2;
        var x = clamp(HEAD_X + Math.cos(ang) * ring * 12, R, W - R);
        var y = clamp(H / 2 + Math.sin(ang) * ring * 12, R, H - R);
        if (validCuePos(balls, x, y, false)) { c.x = x; c.y = y; return; }
      }
    }
  }
  function respot(balls, n) {
    var b = null, i;
    for (i = 0; i < balls.length; i++) if (balls[i].n === n) b = balls[i];
    if (!b) return;
    b.potted = false; b.vx = 0; b.vy = 0;
    var sp = SNOOKER_SPOTS[n] || [FOOT_X, H / 2], x = sp[0], y = sp[1];
    if (!free(balls, x, y, n)) {
      var found = false;
      for (var d = 6; d < 420 && !found; d += 4) {
        if (free(balls, x - d, y, n)) { x -= d; found = true; }
        else if (free(balls, x + d, y, n)) { x += d; found = true; }
      }
      if (!found) { x = FOOT_X; while (!free(balls, x, H / 2, n) && x < W - R) x += 2; }
    }
    b.x = x; b.y = y;
  }

  function newGame(mode) {
    mode = MODES[mode] ? mode : '8ball';
    var st = { mode: mode, balls: mode === 'snooker' ? rackSnooker() : mode === '9ball' ? rack9() : rack8(),
      cur: Math.random() < 0.5 ? 0 : 1, groups: [null, null], isBreak: true, ballInHand: true,
      kitchenOnly: true, phase: 'play', winner: -1 };
    if (mode === 'snooker') { st.score = [0, 0]; st.onRed = true; }
    return st;
  }
  function snookerTarget(st) {
    var rl = redsLeft(st.balls);
    if (rl > 0) return st.onRed ? 'red' : 'colour';
    if (!st.onRed) return 'colour';
    return nextColour(st.balls);
  }
  function snookerHint(st) {
    var rl = redsLeft(st.balls);
    if (rl > 0) return st.onRed ? 'On a red.' : 'On a colour.';
    var nc = nextColour(st.balls);
    return nc ? 'Colours in order: ' + SNOOKER_NAME[nc] + ' next.' : 'Frame over.';
  }
  function isLegalTarget(st, n) {
    if (st.mode === 'snooker') {
      var t = snookerTarget(st);
      return t === 'red' ? isRed(n) : t === 'colour' ? isColour(n) : n === t;
    }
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
      if (b.x < R) { b.x = R; if (b.vx < 0) { vn = -b.vx; b.vx = -b.vx * E_RAIL; axis = 1; } }
      else if (b.x > W - R) { b.x = W - R; if (b.vx > 0) { vn = b.vx; b.vx = -b.vx * E_RAIL; axis = 1; } }
    }
    if (b.x > CM && b.x < W - CM && Math.abs(b.x - W / 2) > SM) {
      if (b.y < R) { b.y = R; if (b.vy < 0) { vn = -b.vy; b.vy = -b.vy * E_RAIL; axis = 2; } }
      else if (b.y > H - R) { b.y = H - R; if (b.vy > 0) { vn = b.vy; b.vy = -b.vy * E_RAIL; axis = 2; } }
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
      if (scratch) placeCueDefault(st.balls);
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
      if (scratch) placeCueDefault(st.balls);
      return { kind: 'foul', msg: 'Foul! ' + foul + '. ' + names[st.cur] + ' has ball in hand.' + extra };
    }
    if (potObj.length) return { kind: 'good', msg: names[me] + ' goes again.' + extra };
    st.cur = 1 - me;
    return { kind: '', msg: names[st.cur] + "'s turn." + extra };
  }

  // ---------- Rules: Snooker ----------
  function judgeSnooker(st, sim, pre, names) {
    var me = st.cur, opp = 1 - me, i, foul = null;
    var potReds = [], potCols = [], scratch = false;
    for (i = 0; i < sim.potted.length; i++) {
      var n = sim.potted[i];
      if (n === 0) scratch = true;
      else if (isRed(n)) potReds.push(n);
      else if (isColour(n)) potCols.push(n);
    }
    var target = pre.target, first = sim.firstHit;
    if (first === null) foul = 'no ball was hit';
    else if (target === 'red' && !isRed(first)) foul = 'a red had to be hit first';
    else if (target === 'colour' && !isColour(first)) foul = 'a colour had to be hit first';
    else if (typeof target === 'number' && first !== target) foul = (SNOOKER_NAME[target] || 'the ball') + ' had to be hit first';
    if (!foul && target === 'red' && potCols.length) foul = 'a colour was potted while on a red';
    if (!foul && target === 'colour' && potReds.length) foul = 'a red was potted while on a colour';
    if (scratch) foul = 'the white ball went in';

    st.isBreak = false; st.kitchenOnly = false;

    if (foul) {
      var pen = 4;
      for (i = 0; i < potCols.length; i++) pen = Math.max(pen, valueOf(potCols[i]));
      if (first !== null && isColour(first)) pen = Math.max(pen, valueOf(first));
      st.score[opp] += pen;
      for (i = 0; i < potCols.length; i++) respot(st.balls, potCols[i]);
      st.cur = opp;
      st.onRed = true;
      st.ballInHand = scratch;
      if (scratch) placeCueDefault(st.balls);
      return { kind: 'foul', msg: 'Foul by ' + names[me] + ': ' + foul + '. ' + pen + ' points to ' + names[opp] + '.' };
    }

    var scored = 0;
    if (target === 'red') {
      scored = potReds.length;
      if (scored) st.onRed = false;
    } else if (target === 'colour') {
      if (potCols.length) {
        scored = valueOf(potCols[0]);
        for (i = 0; i < potCols.length; i++) respot(st.balls, potCols[i]);
        st.onRed = true;
      }
    } else if (potCols.indexOf(target) >= 0) scored = valueOf(target);

    if (scored) st.score[me] += scored;

    if (redsLeft(st.balls) === 0 && nextColour(st.balls) === 0) {
      if (st.score[0] === st.score[1]) {
        respot(st.balls, 21);
        st.cur = opp; st.onRed = true;
        return { kind: 'good', msg: 'Scores are level. The black is respotted to decide the frame.' };
      }
      st.phase = 'over';
      st.winner = st.score[0] > st.score[1] ? 0 : 1;
      return { kind: 'good', msg: 'Frame over: ' + names[st.winner] + ' wins ' + st.score[st.winner] + '-' + st.score[1 - st.winner] + '.' };
    }
    if (scored) return { kind: 'good', msg: names[me] + ' scores ' + scored + '. ' + snookerHint(st) };
    st.cur = opp;
    st.onRed = true;
    return { kind: '', msg: names[st.cur] + "'s turn." };
  }

  function takeShot(st, shot, cue, names) {
    var pre = { wasBreak: st.isBreak };
    if (st.mode === 'snooker') { pre.target = snookerTarget(st); pre.reds = redsLeft(st.balls); }
    else { pre.g = st.groups[st.cur]; pre.low = lowest(st.balls); pre.cleared = !!pre.g && remaining(st.balls, pre.g) === 0; }
    if (st.ballInHand && validCuePos(st.balls, shot.cueX, shot.cueY, st.kitchenOnly)) {
      st.balls[0].x = shot.cueX; st.balls[0].y = shot.cueY;
    }
    st.ballInHand = false;
    var sim = simulate(st.balls, shot, cue);
    var res = st.mode === 'snooker' ? judgeSnooker(st, sim, pre, names)
      : st.mode === '9ball' ? judge9(st, sim, pre, names) : judge8(st, sim, pre, names);
    return { frames: sim.frames, events: sim.events, msg: res.msg, kind: res.kind };
  }
  function timeoutFoul(st, names) {
    var who = st.cur, opp = 1 - who;
    if (st.mode === 'snooker') {
      st.score[opp] += 4;
      st.cur = opp; st.onRed = true; st.ballInHand = false;
      return names[who] + ' ran out of time. 4 points to ' + names[opp] + '.';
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
    return { score: score, angle: Math.atan2(vy, vx), power: Math.max(power, 0.1) };
  }
  function aiPlan(st, level) {
    var noise = { easy: 0.03, medium: 0.011, hard: 0.0035 }[level] || 0.011;
    var balls = st.balls, c = { x: balls[0].x, y: balls[0].y }, place = null, i, k, x, y;
    function done(angle, power) {
      var at = place || c;
      return { angle: angle, power: clamp(power, 0.05, 1), cueX: at.x, cueY: at.y, spinX: 0, spinY: 0 };
    }
    if (st.isBreak) {
      for (i = 0; i < 30; i++) {
        var pp = { x: HEAD_X - Math.random() * 50, y: H / 2 + (Math.random() - 0.5) * 140 };
        if (validCuePos(balls, pp.x, pp.y, true)) { place = pp; break; }
      }
      if (place) c = place;
      return done(Math.atan2(H / 2 - c.y, FOOT_X - c.x) + gauss() * 0.004, level === 'easy' ? 0.85 : 1);
    }
    var targets = balls.filter(function (b) { return !b.potted && b.n > 0 && isLegalTarget(st, b.n); });
    if (st.ballInHand) {
      var best = null, maxX = st.kitchenOnly ? HEAD_X : W - R - 6;
      for (x = R + 8; x <= maxX; x += 42) {
        for (y = R + 8; y <= H - R - 8; y += 42) {
          if (!validCuePos(balls, x, y, st.kitchenOnly)) continue;
          for (i = 0; i < targets.length; i++) {
            for (k = 0; k < 6; k++) {
              var e = evalShot(balls, { x: x, y: y }, targets[i], POCKETS[k]);
              if (e && (!best || e.score > best.score)) { best = e; best.pos = { x: x, y: y }; }
            }
          }
        }
      }
      if (best) { place = best.pos; c = place; }
    }
    var cands = [];
    targets.forEach(function (b) { POCKETS.forEach(function (p) { var e = evalShot(balls, c, b, p); if (e) cands.push(e); }); });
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

  return { W: W, H: H, R: R, HEAD_X: HEAD_X, FOOT_X: FOOT_X, POCKETS: POCKETS, JAWS: JAWS,
    SOLIDS: SOLIDS, STRIPES: STRIPES, CUES: CUES, MODES: MODES, PLAYBACK_FPS: FPS / REC,
    SNOOKER_NAME: SNOOKER_NAME, SNOOKER_VALUE: SNOOKER_VALUE,
    cueById: cueById, groupOf: groupOf, remaining: remaining, lowest: lowest,
    redsLeft: redsLeft, nextColour: nextColour, snookerTarget: snookerTarget, snookerHint: snookerHint,
    isRed: isRed, isColour: isColour, valueOf: valueOf,
    validCuePos: validCuePos, isLegalTarget: isLegalTarget, newGame: newGame,
    takeShot: takeShot, timeoutFoul: timeoutFoul, aiPlan: aiPlan };
});
