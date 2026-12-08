/* Shared 8-ball rules and physics.
   The server uses this to run every shot; the browser uses it for drawing. */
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
    { x: -7, y: -7, r: 28 }, { x: W / 2, y: -15, r: 25 },
    { x: W + 7, y: -7, r: 28 }, { x: -7, y: H + 7, r: 28 },
    { x: W / 2, y: H + 15, r: 25 }, { x: W + 7, y: H + 7, r: 28 }
  ];
  var JAWS = [[CM, 0], [0, CM], [W - CM, 0], [W, CM], [0, H - CM], [CM, H],
    [W, H - CM], [W - CM, H], [W / 2 - SM, 0], [W / 2 + SM, 0],
    [W / 2 - SM, H], [W / 2 + SM, H]];
  var SOLIDS = [1, 2, 3, 4, 5, 6, 7], STRIPES = [9, 10, 11, 12, 13, 14, 15];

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
    for (var i = a.length - 1; i > 0; i--) {
      var j = rnd(i + 1), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function groupOf(n) {
    return n === 0 ? 'cue' : n < 8 ? 'solids' : n === 8 ? 'eight' : 'stripes';
  }
  function cueById(id) {
    for (var i = 0; i < CUES.length; i++) if (CUES[i].id === id) return CUES[i];
    return CUES[0];
  }
  function mk(n, x, y) {
    return { n: n, x: x, y: y, vx: 0, vy: 0, potted: false };
  }

  function newRack() {
    var balls = [mk(0, HEAD_X, H / 2)], order = [], i;
    var s1 = SOLIDS[rnd(7)], s2 = STRIPES[rnd(7)];
    for (i = 0; i < 15; i++) order.push(0);
    order[4] = 8;
    if (Math.random() < 0.5) { order[10] = s1; order[14] = s2; }
    else { order[10] = s2; order[14] = s1; }
    var rest = shuffle(SOLIDS.concat(STRIPES).filter(function (n) {
      return n !== s1 && n !== s2;
    }));
    for (i = 0; i < 15; i++) if (!order[i]) order[i] = rest.pop();
    var dx = Math.sqrt(3) * R + 0.4, gap = 2 * R + 0.4, k = 0;
    for (var row = 0; row < 5; row++) {
      for (var j = 0; j <= row; j++) {
        balls.push(mk(order[k++], FOOT_X + row * dx,
          H / 2 + (j - row / 2) * gap));
      }
    }
    return balls;
  }

  function remaining(balls, g) {
    var c = 0;
    for (var i = 0; i < balls.length; i++) {
      if (!balls[i].potted && groupOf(balls[i].n) === g) c++;
    }
    return c;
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
    if (typeof x !== 'number' || typeof y !== 'number') return false;
    if (!isFinite(x) || !isFinite(y)) return false;
    return x >= R && x <= (kitchenOnly ? HEAD_X : W - R) &&
      y >= R && y <= H - R && free(balls, x, y, 0);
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
  function respot8(balls) {
    var b = null;
    for (var i = 0; i < balls.length; i++) if (balls[i].n === 8) b = balls[i];
    b.potted = false; b.vx = 0; b.vy = 0; b.y = H / 2;
    var x = FOOT_X;
    while (!free(balls, x, H / 2, 8) && x < W - R) x += 2;
    if (!free(balls, x, H / 2, 8)) {
      x = FOOT_X;
      while (!free(balls, x, H / 2, 8) && x > R) x -= 2;
    }
    b.x = x;
  }

  function newGame() {
    return { balls: newRack(), cur: Math.random() < 0.5 ? 0 : 1,
      groups: [null, null], isBreak: true, ballInHand: true,
      kitchenOnly: true, phase: 'play', winner: -1 };
  }
  function isLegalTarget(st, n) {
    if (st.isBreak) return true;
    var g = st.groups[st.cur];
    if (!g) return n !== 8;
    if (remaining(st.balls, g) === 0) return n === 8;
    return groupOf(n) === g;
  }

  // ---------- Physics ----------
  function note(sim, arr) {
    if (sim.events.length < 400) sim.events.push([sim.frames.length].concat(arr));
  }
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
      var f = clamp(0.18 + 0.6 * sim.spinY, -0.6, 0.85);
      var m = before > 0 ? j / before : 0;
      c.vx += sim.dir.x * before * f * m;
      c.vy += sim.dir.y * before * f * m;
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
      var jx = JAWS[i][0], jy = JAWS[i][1], dx = b.x - jx, dy = b.y - jy;
      var d2 = dx * dx + dy * dy;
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
    b.potted = true; b.vx = 0; b.vy = 0;
    b.x = POCKETS[pi].x; b.y = POCKETS[pi].y;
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
    for (i = 0; i < n; i++) {
      b = balls[i];
      if (!b.potted) { b.x += b.vx * dt; b.y += b.vy * dt; }
    }
    for (i = 0; i < n; i++) {
      if (balls[i].potted) continue;
      for (j = i + 1; j < n; j++) if (!balls[j].potted) collide(balls[i], balls[j], sim);
    }
    for (i = 0; i < n; i++) {
      b = balls[i];
      if (b.potted) continue;
      cushions(b, sim);
      if (!b.potted) pockets(b, i, sim);
    }
    for (i = 0; i < n; i++) {
      b = balls[i];
      if (b.potted) continue;
      var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      if (sp === 0) continue;
      var ns = sp - (FK * sp + FC) * dt;
      if (ns <= 1.5) { b.vx = 0; b.vy = 0; }
      else { var f = ns / sp; b.vx *= f; b.vy *= f; }
    }
  }
  function anyMoving(balls) {
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      if (!b.potted && (b.vx !== 0 || b.vy !== 0)) return true;
    }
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

  // ---------- Rules ----------
  function judge(st, sim, pre, names) {
    var me = st.cur, potObj = [], scratch = false, foul = null, extra = '', msg = '';
    for (var i = 0; i < sim.potted.length; i++) {
      if (sim.potted[i] === 0) scratch = true; else potObj.push(sim.potted[i]);
    }
    if (sim.firstHit === null) foul = 'No ball was hit';
    else if (!pre.wasBreak) {
      if (!pre.g) { if (sim.firstHit === 8) foul = 'The 8-ball was hit first'; }
      else if (pre.cleared) { if (sim.firstHit !== 8) foul = 'The 8-ball had to be hit first'; }
      else if (groupOf(sim.firstHit) !== pre.g) {
        foul = sim.firstHit === 8 ? 'The 8-ball was hit first' : 'Wrong ball hit first';
      }
    }
    if (!foul && !pre.wasBreak && potObj.length === 0 && !sim.railAfter) {
      foul = 'No ball hit a cushion after contact';
    }
    if (scratch) foul = 'The white ball went in';

    if (potObj.indexOf(8) >= 0) {
      if (pre.wasBreak) {
        respot8(st.balls);
        potObj = potObj.filter(function (n) { return n !== 8; });
        extra = ' The 8-ball was put back.';
      } else {
        st.phase = 'over';
        if (pre.cleared && !foul) {
          st.winner = me;
          return { msg: names[me] + ' sank the 8-ball and wins!', kind: 'good' };
        }
        st.winner = 1 - me;
        return { kind: 'foul', msg: foul
          ? names[me] + ' sank the 8-ball with a foul (' + foul.toLowerCase() + ').'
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
      else if (st.groups[me]) {
        keep = potObj.some(function (n) { return groupOf(n) === st.groups[me]; });
      }
    }
    st.isBreak = false; st.kitchenOnly = false;
    if (foul) {
      st.cur = 1 - me; st.ballInHand = true;
      if (scratch) placeCueDefault(st.balls);
      return { kind: 'foul',
        msg: 'Foul! ' + foul + '. ' + names[st.cur] + ' has ball in hand.' + extra };
    }
    if (keep) return { msg: msg + names[me] + ' goes again.' + extra, kind: 'good' };
    st.cur = 1 - me;
    return { msg: msg + names[st.cur] + "'s turn." + extra, kind: '' };
  }

  function takeShot(st, shot, cue, names) {
    var pre = { wasBreak: st.isBreak, g: st.groups[st.cur] };
    pre.cleared = !!pre.g && remaining(st.balls, pre.g) === 0;
    if (st.ballInHand && validCuePos(st.balls, shot.cueX, shot.cueY, st.kitchenOnly)) {
      st.balls[0].x = shot.cueX; st.balls[0].y = shot.cueY;
    }
    st.ballInHand = false;
    var sim = simulate(st.balls, shot, cue);
    var res = judge(st, sim, pre, names);
    return { frames: sim.frames, events: sim.events, msg: res.msg, kind: res.kind };
  }

  function timeoutFoul(st, names) {
    var who = st.cur;
    st.cur = 1 - who; st.ballInHand = true;
    if (st.isBreak) {
      st.kitchenOnly = true;
      return names[who] + ' ran out of time. ' + names[st.cur] + ' breaks.';
    }
    st.kitchenOnly = false;
    return names[who] + ' ran out of time. ' + names[st.cur] + ' has ball in hand.';
  }

  return { W: W, H: H, R: R, HEAD_X: HEAD_X, FOOT_X: FOOT_X, POCKETS: POCKETS,
    JAWS: JAWS, SOLIDS: SOLIDS, STRIPES: STRIPES, CUES: CUES,
    PLAYBACK_FPS: FPS / REC, cueById: cueById, groupOf: groupOf,
    remaining: remaining, validCuePos: validCuePos, isLegalTarget: isLegalTarget,
    newGame: newGame, takeShot: takeShot, timeoutFoul: timeoutFoul };
});
