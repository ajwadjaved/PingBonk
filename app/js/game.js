// The rules and the ball. No drawing and no camera in here.
// Metres. x: right. y: up from the table top. z: towards you.
export const YOU_Z = 1.62, OPP_Z = -1.62, BALL_R = 0.032, TABLE = { hx: 0.7625, hz: 1.37, net: 0.1525 };

export const RIVALS = {
  dot:   { name: 'Dot',      speed: 0.62, reach: 0.17, react: 0.34, spread: 0.50, slow: 1.65, fast: 1.2, slip: 0.12 },
  boing: { name: 'Boing',    speed: 0.95, reach: 0.18, react: 0.25, spread: 0.72, slow: 1.4, fast: 0.92, slip: 0.08 },
  bonk:  { name: 'The Bonk', speed: 1.4, reach: 0.20, react: 0.18, spread: 0.88, slow: 1.2, fast: 0.74, slip: 0.06 },
};

// grip: how much of your swing a real racket passes on to the ball.
// r: how close counts as a hit. pull: how much the paddle bends to the ball, and zone: from how far away.
// lift: how much of the height is done for you. late: seconds a hit still counts after the ball arrives.
// pace: how long the ball takes. spread: how wide the rival aims. rival: how fast they run. slip: how often they err.
// slow: time slows this much when you are about to miss.
export const LEVELS = {
  beginner: { r: 0.25, pull: 0.8,  zone: 0.55, lift: 0.9, late: 0.2,  grip: 0.6, pace: 1.25, spread: 1,    rival: 0.72, slip: 0.1,  slow: 0.5 },
  normal:   { r: 0.23, pull: 0.5,  zone: 0.45, lift: 0.7, late: 0.15, grip: 0.8, pace: 1.08, spread: 0.95, rival: 0.92, slip: 0.02, slow: 0.75 },
  pro:      { r: 0.18, pull: 0.15, zone: 0.4,  lift: 0.4, late: 0.12, grip: 1,   pace: 1,    spread: 1,    rival: 1,    slip: 0,    slow: 1 },
  insane:   { r: 0.155, pull: 0,   zone: 0.4,  lift: 0.3, late: 0.09, grip: 1.15, pace: 0.83, spread: 1.15, rival: 1.25, slip: -0.04, slow: 1 },
};
// Real racket: the ball goes where the swing sends it. side: metres across for each m/s of sideways swing.
export const RACKET = { side: 0.3, glance: 1.6, depth: 0.72, drive: 0.55, rise: 0.12, follow: 0.14 };
const EARLY = 0.03;                      // a hit counts this long before the ball arrives
const FRONT = 0.42, BACK = 0.36;         // how far leaning carries the paddle
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;

export function dice(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// Randomiser: one surprise at a time. size: your racket, pace: seconds per flight, wind: gusts.
export const SURPRISES = [
  { id: 'tiny', name: 'Tiny racket', size: 0.6 }, { id: 'giant', name: 'Giant racket', size: 1.6 },
  { id: 'turbo', name: 'Turbo ball', pace: 0.75 }, { id: 'moon', name: 'Moon ball', pace: 1.45 },
  { id: 'wind', name: 'Gusty', wind: true }, { id: 'ghost', name: 'Ghost ball', solo: true }, { id: 'decoys', name: 'Decoy balls', solo: true },
];

export class Game {
  constructor({ rival = 'dot', practice = 0, level = 'beginner', control = 'head', real = false, brain = 'classic', twist = 'none', seed = Date.now(), tell = () => {} }) {
    // In Game mode the opponent never misses, but still sets how fast and wide the balls come.
    const them = RIVALS[rival], dot = RIVALS.dot;
    this.foe = practice ? { ...them, speed: 9, reach: 9, slip: 0, react: 0.05, spread: 0.7 + (them.spread - dot.spread) * 0.4, slow: 1.5 * them.slow / dot.slow, fast: 1.05 * them.fast / dot.fast } : them;
    this.practice = practice; this.level = LEVELS[level]; this.control = control; this.real = real; this.brain = practice ? 'classic' : brain; this.twist = practice ? 'none' : twist; this.shrink = 1; this.wind = 0; this.fx = null; this.pace = 1;
    this.zones = [0, 1, 2].map(() => ({ seen: 0, missed: 0 })); this.favourite = 0; this.tell = tell;
    this.rnd = dice(seed);
    this.score = [0, 0]; this.balls = 0; this.returned = 0; this.streak = 0; this.best = 0; this.rally = 0;
    this.paddle = { x: 0, y: 0.25, z: YOU_Z, vx: 0, vy: 0, push: 0 };
    this.opp = { x: 0, y: 0.25, goal: 0 };
    this.ball = { x: 0, y: 0.3, z: OPP_Z };
    this.time = 0; this.toServe();
  }
  // Eyes are less exact than a head, so they get a bit more help at every level.
  get help() {
    const L = this.level; const h = this.control === 'eyes' ? { ...L, r: L.r + 0.03, pull: Math.min(0.85, L.pull + 0.15), lift: Math.max(0.8, L.lift) } : L;
    return { ...h, r: h.r * this.shrink, pull: this.real ? 0 : h.pull };          // real racket: nothing steers the paddle to the ball
  }
  // Where the incoming ball will be when it reaches this distance from the net.
  meet(z) {
    const f = this.fly, t = this.tAt(z), u = t - f.t1;
    return { t, x: f.from.x + (f.aimX - f.from.x) * t / f.T + this.bulge(t), y: BALL_R + f.vy2 * u - f.g * u * u / 2 };
  }
  // Spin. curve: how far the ball bows sideways on the way. kick: how much faster (topspin) or slower (backspin) it leaves the bounce.
  bulge(t, f = this.fly) { const u = clamp(t / f.T, 0, 1); return f.curve * 4 * u * (1 - u); }
  tAt(z) { const f = this.fly, t = (z - f.from.z) / f.vz; return t <= f.t1 ? t : f.t1 + (z - f.from.z - f.vz * f.t1) / (f.vz * (1 + f.kick)); }
  landing() { const f = this.fly; return f.from.x + (f.aimX - f.from.x) * f.t1 / f.T + this.bulge(f.t1); }
  set(state, t = 0) { this.state = state; this.clock = t; }

  toServe() {
    this.rally = 0; this.power = 0;
    const total = this.score[0] + this.score[1];
    const close = this.score[0] >= 6 && this.score[1] >= 6;
    this.server = this.practice ? 1 : (close ? total : total >> 1) % 2;
    this.set('serve', this.server ? 0.9 : 1.3);
    this.shrink = 1; this.wind = 0;
    if (this.twist === 'random') this.surprise();
    if (this.twist === 'wind') this.gust();
    this.tell('serve', { you: !this.server });
  }

  gust() { this.wind = (this.rnd() < 0.5 ? -1 : 1) * (0.12 + this.rnd() * 0.16); this.tell('wind', { wind: this.wind }); }
  // A new one each time, never the same twice running.
  surprise(list = SURPRISES) {
    const left = list.filter(s => s !== this.fx), s = left[Math.floor(this.rnd() * left.length)];
    this.fx = s; this.shrink = s.size || 1; this.pace = s.pace || 1; this.wind = 0; this.extra = [];
    if (s.wind) this.gust();
  }
  // Two false balls that drift apart from the real one and vanish as it arrives.
  decoys() {
    if (this.fx?.id !== 'decoys') return;
    const f = this.fly, b = this.ball, u = f ? clamp(f.t / f.T, 0, 1) : 1, off = Math.sin(u * Math.PI) * 0.42;
    this.extra = this.state === 'toYou' && u < 0.82 ? [-1, 1].map(k => ({ x: b.x + k * off, y: b.y, z: b.z })) : [];
  }

  // Works out a whole flight at once: over the net, one bounce, arriving at a known place and time.
  launch(from, dir, aimX, total, endY, curve = 0, kick = 0) {
    total *= this.pace;
    const endZ = dir > 0 ? YOU_Z : OPP_Z, bounceZ = dir * 0.86;
    const vz = (endZ - from.z) / total, t1 = (bounceZ - from.z) / vz, t2 = (total - t1) / (1 + kick), T = t1 + t2, tn = (0 - from.z) / vz;
    let g = 5, vy;
    for (let i = 0; i < 60; i++) {
      vy = (BALL_R - from.y) / t1 + g * t1 / 2;
      if (from.y + vy * tn - g * tn * tn / 2 > TABLE.net + BALL_R + 0.035) break;
      g *= 1.08;
    }
    this.fly = { from: { ...from }, dir, T, t: 0, t1, vz, vy, g, vy2: (endY - BALL_R) / t2 + g * t2 / 2, aimX: this.inBounds(from.x, aimX, t1 / T), endY, bounced: false, x: from.x, curve: curve + this.wind, kick };
    Object.assign(this.ball, from);
  }
  inBounds(x0, x1, k) { const lim = TABLE.hx - 0.05; return clamp(x1, (-lim - x0 * (1 - k)) / k, (lim - x0 * (1 - k)) / k); }

  // A real shot: a swing decides where it bounces and how high it crosses the net. It can miss the table.
  strike() {
    const s = this.swing, from = s.from, K = RACKET, grip = this.level.grip, vx = s.vx * grip, vy_ = s.vy * grip;
    const bx = from.x * 0.7 + s.off * K.glance + vx * K.side;
    const depth = Math.max(0.25, K.depth + s.push * K.drive + vy_ * K.rise);
    const clear = 0.095 + vy_ * 0.06 - s.push * 0.035;          // how far over the net: swing up to lift, down to drive
    const speed = clamp(Math.hypot(vx, vy_) / 4 + s.push * 0.6, 0, 1);
    const kick = clamp(vy_ * 0.14, -0.3, 0.35), curve = clamp(-vx * 0.07, -0.2, 0.2) + this.wind;
    const t1 = lerp(0.95, 0.56, speed) * this.pace, bz = -depth, vz = (bz - from.z) / t1, T = t1 + (OPP_Z - bz) / (vz * (1 + kick)), tn = -from.z / vz;
    const drop = BALL_R - from.y, H = TABLE.net + BALL_R + clear;
    const g = Math.max(1, 2 * (H - from.y - drop * tn / t1) / (tn * (t1 - tn)));
    const vy = drop / t1 + g * t1 / 2, atNet = from.y + vy * tn - g * tn * tn / 2;
    const fault = atNet < TABLE.net + BALL_R * 0.5 ? 'net' : depth > TABLE.hz + BALL_R || Math.abs(bx + this.wind * 1.2) > TABLE.hx + BALL_R ? 'out' : null;
    const endY = 0.18, t2 = Math.max(0.05, T - t1), t = this.fly?.dir < 0 && this.state === 'toOpp' ? this.fly.t : 0;
    const u = t1 / T, lin = bx + this.wind * 1.2 - curve * 4 * u * (1 - u);      // where the straight part must go so the curved path lands there
    this.fly = { from: { ...from }, dir: -1, T, t, t1, vz, vy, g, vy2: (endY - BALL_R) / t2 + g * t2 / 2, aimX: from.x + (lin - from.x) * T / t1, endY, bounced: false, fault, x: this.fly?.x ?? from.x, curve, kick };
    if (!t) Object.assign(this.ball, from);
    this.baseAim = this.fly.aimX;
  }

  fault(kind) {
    this.tell('fault', { kind, x: this.ball.x, z: this.ball.z });
    if (this.practice) { this.returned--; this.streak = 0; }
    this.point(1);
  }

  moveBall(dt) {
    const f = this.fly, b = this.ball;
    if (f.netted) { b.z += (-0.05 - b.z) * Math.min(1, dt * 20); f.drop += 5 * dt; b.y = Math.max(BALL_R, b.y - f.drop * dt); return; }
    f.t += dt;
    const left = f.T - (f.t - dt);
    if (left > dt) { f.vx = (f.aimX - f.x) / left; }
    f.x += (f.vx || 0) * dt;
    b.x = f.x + this.bulge(f.t);
    b.z = f.t < f.t1 ? f.from.z + f.vz * f.t : f.from.z + f.vz * (f.t1 + (f.t - f.t1) * (1 + f.kick));
    if (f.t < f.t1 || f.fault === 'out') b.y = f.from.y + f.vy * f.t - f.g * f.t * f.t / 2;
    else {
      if (!f.bounced) { f.bounced = true; this.tell('bounce', { x: b.x, z: b.z }); }
      const t = f.t - f.t1; b.y = BALL_R + f.vy2 * t - f.g * t * t / 2;
    }
  }

  // want: where the player is pointing, in metres. aim: how far they have moved since the hit, or a spot to send the ball.
  step(dt, want, aim) {
    this.advance(dt, want, aim); this.decoys();
  }
  advance(dt, want, aim) {
    this.movePaddle(dt, want);
    // About to miss? Give a beginner a moment longer.
    this.slowed = 1;
    if (this.state === 'toYou' && this.level.slow < 1) {
      const m = this.meet(this.paddle.z), left = m.t - this.fly.t, off = Math.abs(m.x - this.paddle.x) - this.help.r;
      if (left < 0.45 && off > 0) this.slowed = lerp(1, this.level.slow, clamp(off / 0.15, 0, 1));
    }
    dt *= this.slowed;
    this.time += dt; this.clock -= dt;
    this.moveOpp(dt);
    if (this.state === 'serve') {
      const b = this.ball;
      if (this.server) { b.x = this.opp.x; b.y = 0.3 + 0.03 * Math.sin(this.time * 5); b.z = OPP_Z + 0.12; }
      else { b.x = this.paddle.x; b.y = Math.max(0.12, this.paddle.y) + 0.02 * Math.sin(this.time * 5); b.z = this.paddle.z - 0.12; }
      if (this.clock <= 0) this.server ? this.oppHits(true) : this.youHit(true);
    } else if (this.state === 'toOpp') {
      if (this.real) this.followThrough(); else this.steerBall(aim, dt);
      this.moveBall(dt);
      const f = this.fly;
      if (f.fault === 'net' && this.ball.z <= 0) { f.netted = true; f.drop = 0; this.fault('net'); }
      else if (f.fault === 'out' && f.t >= f.t1) this.fault('out');
      else if (f.t >= f.T) this.atOpp();
    } else if (this.state === 'toYou') {
      this.moveBall(dt); this.tryHit();
    } else if (this.state === 'dead') {
      this.moveBall(dt);
      if (this.ball.y < -0.7) this.ball.y = -0.7;
      if (this.clock <= 0) this.next();
    }
  }

  movePaddle(dt, want) {
    const p = this.paddle, h = this.help, d = clamp(want.z || 0, -1, 1);
    const z = YOU_Z - d * (d > 0 ? FRONT : BACK);
    let x = clamp(want.x, -1, 1), y = clamp(want.y, 0.03, 0.62);
    if (this.state === 'toYou') {
      const m = this.meet(z), left = m.t - this.fly.t;
      y = lerp(y, m.y, h.lift);
      // The last moments bend gently towards the ball, only if the player was already close.
      // It helps those who try: heading the right way earns the pull, sitting still does not.
      if (this.fromX === null) this.fromX = x;
      const need = m.x - this.fromX, tried = Math.abs(need) < 0.12 ? 1 : clamp((x - this.fromX) / need / 0.35, 0, 1);
      const near = clamp(1.5 - Math.abs(x - m.x) / h.zone, 0, 1), k = h.pull * tried * near * clamp(1 - left / 0.4, 0, 1);
      x = lerp(x, m.x, k);
    } else y = lerp(y, 0.27, h.lift);
    p.pull = (p.pull ?? y) + (y - (p.pull ?? y)) * (1 - Math.exp(-dt * 14)); y = p.pull;
    if (dt > 0) {
      const k = 1 - Math.exp(-dt * 25);
      p.vx += ((x - p.x) / dt - p.vx) * k; p.vy += ((y - p.y) / dt - p.vy) * k;
      p.push += ((p.z - z) / dt - p.push) * (1 - Math.exp(-dt * 14));
      p.rush = Math.max(p.push, (p.rush || 0) * Math.exp(-dt * 2.2));     // leaning in a little early still counts
    }
    // The swing is read from where the player points, not from the paddle, which gets help with its height.
    // The strongest part of the last moment is kept, so a camera that lags a little still counts it.
    if (dt > 0) {
      const k = 1 - Math.exp(-dt * 25), fade = Math.exp(-dt * 7), wx = clamp(want.x, -1, 1), wy = clamp(want.y, 0.03, 0.62);
      for (const [now, was, v, s] of [[wx, 'wx', 'rvx', 'sx'], [wy, 'wy', 'rvy', 'sy']]) {
        p[v] = (p[v] || 0) + ((now - (p[was] ?? now)) / dt - (p[v] || 0)) * k; p[was] = now;
        p[s] = (p[s] || 0) * fade; if (Math.abs(p[v]) > Math.abs(p[s])) p[s] = p[v];
      }
    }
    p.x = x; p.y = y; p.z = z; p.deep = d;
  }

  tryHit() {
    const f = this.fly, p = this.paddle;
    if (!f.bounced || (this.ball.z - p.z) / (f.vz * (1 + f.kick)) < -EARLY) return;
    // Leaning forward late must not lose the ball, so the clock runs from the usual spot at the earliest.
    const late = (this.ball.z - Math.max(p.z, YOU_Z)) / (f.vz * (1 + f.kick)), h = this.help;
    const d = Math.hypot(this.ball.x - p.x, (this.ball.y - p.y) * 0.8), r = h.r;
    if (d < r + BALL_R) return this.youHit(false, d / (r + BALL_R));
    if (late > h.late) {
      this.balls++; this.streak = 0; if (this.incoming !== undefined) this.zones[this.incoming].missed++;
      this.tell('miss', { x: this.ball.x, y: this.ball.y, by: this.ball.x - p.x });
      this.point(1);
    }
  }

  youHit(serve, edge = 0.5) {
    const p = this.paddle, b = this.ball;
    const swipe = this.control === 'eyes' ? 0 : clamp((Math.abs(p.vx) - 0.5) / 2.2, 0, 1);
    const clean = clamp(1 - edge, 0, 1);
    // Leaning in as you hit is a smash. Hanging back floats it.
    const push = clamp(((p.rush || 0) - 0.25) / 1.1, 0, 1), smash = !serve && push > 0.45;
    this.power = serve ? 0.2 : clamp(clean * 0.5 + swipe * 0.5 + push * 0.8 + (p.deep || 0) * 0.15, 0, 1.2);
    if (!serve) { this.balls++; this.returned++; this.streak++; this.best = Math.max(this.best, this.streak); this.rally++; }
    this.baseAim = clamp((b.x - p.x) * 1.4 + clamp(p.vx, -2, 2) * (this.control === 'eyes' ? 0 : 0.16) + b.x * 0.25, -0.7, 0.7);
    const from = { x: b.x, y: Math.max(b.y, 0.08), z: Math.min(b.z, p.z + 0.05) };
    if (this.real && !serve) {
      this.swing = { from, off: clamp(b.x - p.x, -0.2, 0.2), vx: this.swipe(p.sx), vy: this.swipe(p.sy), push, age: 0 };
      this.fly = null; this.strike();
    } else {
      const sx = serve ? 0 : this.swipe(p.sx), sy = serve ? 0 : this.swipe(p.sy);
      this.launch(from, -1, this.real ? this.baseAim * 0.5 : this.baseAim, lerp(1.4, 0.86, this.power), Math.max(0.18, lerp(0.42, 0.22, this.power)), clamp(-sx * 0.07, -0.18, 0.18), clamp(sy * 0.1, -0.2, 0.25));
    }
    if (!serve) { this.favourite += (clamp(this.fly.aimX, -0.8, 0.8) - this.favourite) * 0.3; if (this.twist === 'shrink') this.shrink = Math.max(0.5, this.shrink * 0.92); }
    this.late = null; this.opp.wait = this.foe.react;
    const smart = this.brain !== 'classic', spin = Math.abs(this.fly.curve - this.wind) + Math.abs(this.fly.kick) * 0.6;
    if (smart) this.opp.wait *= 0.75;
    this.opp.slip = !this.practice && this.rnd() < this.foe.slip * (smart ? 0.4 : 1) + this.level.slip + this.power * (smart ? 0.06 : 0.1) + (smash ? 0.12 : 0) + spin * (smart ? 0.25 : 0.5) ? (this.rnd() < 0.5 ? -1 : 1) * 0.3 : 0;
    p.rush = 0; this.set('toOpp');
    this.tell('youHit', { serve, smash, power: Math.min(1, this.power), z: p.z, clean: !serve && edge < 0.35, x: b.x, y: b.y });
  }

  // Small wobbles are not a swing.
  // Gaze jumps about too much to be a swing, so eyes aim with where the ball meets the paddle.
  swipe(v = 0) { return this.control === 'eyes' ? 0 : Math.sign(v) * clamp(Math.abs(v) - 0.25, 0, 3); }
  // Real racket: the swing is still being read for a split second after contact, never longer.
  followThrough() {
    const s = this.swing, p = this.paddle; if (!s || this.fly.t > RACKET.follow) return;
    let more = false;
    for (const [k, v] of [['vx', this.swipe(p.rvx)], ['vy', this.swipe(p.rvy)]]) if (Math.abs(v) > Math.abs(s[k]) + 0.05) { s[k] = v; more = true; }
    if (more) this.strike();
  }

  // After the hit the ball still listens. That is what makes a slow camera feel quick:
  // where you look or lean just after contact decides where the ball lands.
  steerBall(aim, dt) {
    const f = this.fly;
    if (!aim || !f || f.t > f.T * 0.6) return;
    let to = this.baseAim;
    if (aim.spot !== undefined) { if (aim.spot !== null) to = aim.spot; }
    else {
      if (this.late === null) this.late = aim.x;
      to = this.baseAim + (aim.x - this.late) * 1.3;
    }
    const want = this.inBounds(this.ball.x, clamp(to, -0.9, 0.9), clamp((f.t1 - f.t) / (f.T - f.t), 0.3, 1));
    f.aimX += (want - f.aimX) * (1 - Math.exp(-dt * 12));
  }

  moveOpp(dt) {
    const o = this.opp, f = this.fly;
    if (this.state === 'toOpp') {
      o.wait -= dt;
      if (o.wait <= 0) o.goal = f.aimX + o.slip;
      o.y += (f.endY - o.y) * (1 - Math.exp(-dt * 6));
    } else { if (this.state !== 'dead') o.goal = this.brain === 'classic' ? 0 : this.favourite * 0.6; o.y += (0.27 - o.y) * (1 - Math.exp(-dt * 3)); }
    const s = this.foe.speed * (this.practice ? 1 : this.level.rival) * (this.state === 'toOpp' ? 1 : 0.8) * dt;
    o.x += clamp(o.goal - o.x, -s, s);
  }

  atOpp() {
    if (this.practice && this.over) { this.set('over'); this.tell('over', {}); return; }
    if (Math.abs(this.ball.x - this.opp.x) < this.foe.reach + BALL_R) this.oppHits(false);
    else { this.tell('winner', {}); this.point(0); }
  }

  oppHits(serve) {
    const f = this.foe, r = this.rnd;
    const heat = this.practice ? this.balls / this.practice : clamp(this.rally / 8, 0, 1.25);
    // A weak return comes back harder.
    const punish = serve || this.practice ? 0 : Math.max(0, 1 - this.power) * 0.12;
    let x = (r() * 2 - 1) * f.spread * this.level.spread * lerp(0.75, 1, heat);
    if (serve) x *= 0.6;
    let quick = 1, curve = 0, kick = 0;
    const wide = f.spread * this.level.spread, side = () => r() < 0.5 ? -1 : 1;
    if (this.brain === 'tactician' && !serve) {
      // As far from your paddle as it can, and behind you if you are already moving.
      const p = this.paddle, going = clamp(p.vx, -1, 1);
      x = [-1, -0.5, 0, 0.5, 1].map(k => k * wide).map(c => [c, Math.abs(c - p.x) - c * going * 0.3 + r() * 0.35]).sort((a, b) => b[1] - a[1])[0][0];
      const mix = r(); quick = mix < 0.3 ? 0.86 : mix > 0.85 ? 1.08 : 0.94;
      if (r() < 0.25) kick = side() * 0.2;
    } else if (this.brain === 'spinner') {
      const k = r();
      if (k < 0.45) curve = side() * (0.14 + r() * 0.14); else if (k < 0.7) kick = 0.3; else if (k < 0.9) kick = -0.28; else { curve = side() * 0.2; kick = side() * 0.25; }
      quick = 1.08;            // spin takes the place of speed
    } else if (this.brain === 'learner' && !serve) {
      // Aims where you have missed most, and pushes harder the further ahead you are.
      const w = this.zones.map(z => ((z.missed + 0.4) / (z.seen + 1)) ** 2);
      let pick = r() * (w[0] + w[1] + w[2]), k = 0; while (k < 2 && pick > w[k]) pick -= w[k++];
      x = ((k - 1) * 0.8 + (r() - 0.5) * 0.35) * wide;
      const ahead = clamp((this.score[0] - this.score[1]) / 4, -0.3, 1); quick = 0.95 - 0.14 * ahead;
      if (ahead > 0.2 && r() < 0.5) curve = side() * 0.14;
    }
    this.incoming = x < -0.22 ? 0 : x > 0.22 ? 2 : 1; this.zones[this.incoming].seen++;
    this.launch({ x: serve ? this.ball.x : this.opp.x * 0.3 + this.ball.x * 0.7, y: Math.max(0.14, this.ball.y), z: OPP_Z }, 1, x, (lerp(f.slow, f.fast, heat) - punish) * this.level.pace * quick, 0.16 + r() * 0.26, curve, kick);
    this.fromX = null; this.set('toYou');
    this.tell('oppHit', { serve, x: this.ball.x, y: this.ball.y });
  }

  point(to) {
    if (!this.practice) this.score[to]++;
    this.set('dead', this.practice ? 0.8 : 1.5);
    this.lastPoint = to;
    if (!this.practice) this.tell('point', { you: to === 0, score: [...this.score] });
  }
  get over() {
    if (this.practice) return this.balls >= this.practice;
    const [a, b] = this.score; return Math.max(a, b) >= 7 && Math.abs(a - b) >= 2 || Math.max(a, b) >= 11;
  }
  next() {
    if (this.over) { this.set('over'); this.tell('over', { won: this.score[0] > this.score[1] }); return; }
    this.toServe();
  }
}

// Ball after ball, faster and faster. No rival to beat: three misses and it is over.
export class Multi extends Game {
  constructor(o) {
    super({ ...o, practice: 0, brain: 'classic', twist: 'none' });
    this.quick = this.foe.slow / RIVALS.dot.slow;      // a quicker opponent sends balls faster and closer together
    this.random = o.twist === 'random'; this.nextFx = 4;
    this.multi = true; this.lives = 3; this.got = 0; this.coming = []; this.going = []; this.extra = []; this.next_ = 0.6; this.lastX = 0;
    this.set('toYou'); this.fly = null; this.spawn(); this.next_ = 1.6;
  }
  spawn() {
    const r = this.rnd, total = Math.max(0.8, 1.8 - this.got * 0.016) * this.level.pace * this.quick;
    this.lastX = clamp(this.lastX + (r() - 0.5) * Math.min(1.7, 0.9 + this.got * 0.015), -0.7, 0.7);
    this.ball = {}; this.launch({ x: this.lastX * 0.4, y: 0.3, z: OPP_Z }, 1, this.lastX, total, 0.16 + r() * 0.22);
    this.coming.push({ ball: this.ball, fly: this.fly });
    this.opp.x = this.lastX * 0.4; this.fromX = null;
    this.tell('oppHit', { serve: false, x: this.ball.x, y: this.ball.y });
  }
  use(b) { this.ball = b.ball; this.fly = b.fly; }
  left(b) { return b.fly.T - b.fly.t; }
  lead() {
    this.coming.sort((a, b) => this.left(a) - this.left(b));
    const b = this.coming[0] || this.going[this.going.length - 1];
    if (b) this.use(b);
    this.state = this.coming.length ? 'toYou' : 'toOpp';
    this.extra = [...this.coming, ...this.going].filter(o => o !== b).map(o => o.ball);
  }
  step(dt, want) {
    if (this.state === 'over') return;
    this.slowed = 1; this.time += dt;
    // In Multiball the surprise changes every six returns.
    if (this.random && this.got >= this.nextFx) { this.nextFx += 6; this.surprise(SURPRISES.filter(s => !s.solo)); this.tell('serve', {}); }
    this.next_ -= dt;
    if (this.next_ <= 0) { this.spawn(); this.next_ = Math.max(0.3, 1.6 - this.got * 0.03) * this.level.pace * this.quick; }
    const was = this.fly; this.lead(); if (was !== this.fly) this.fromX = null;
    this.movePaddle(dt, want);
    const p = this.paddle, h = this.help;
    for (const b of [...this.coming]) {
      this.use(b); this.moveBall(dt);
      const f = b.fly, v = f.vz * (1 + f.kick);
      if (!f.bounced || (b.ball.z - p.z) / v < -EARLY) continue;
      const hit = Math.hypot(b.ball.x - p.x, (b.ball.y - p.y) * 0.8) < h.r + BALL_R;
      if (!hit && (b.ball.z - Math.max(p.z, YOU_Z)) / v <= h.late) continue;
      this.coming.splice(this.coming.indexOf(b), 1);
      if (hit) {
        this.got++; this.streak++; this.best = Math.max(this.best, this.streak);
        this.tell('youHit', { serve: false, smash: false, power: 0.4, z: p.z, clean: true, x: b.ball.x, y: b.ball.y });
        this.launch({ x: b.ball.x, y: Math.max(0.08, b.ball.y), z: Math.min(b.ball.z, p.z) }, -1, (b.ball.x - p.x) * 2 + this.swipe(p.sx) * 0.2, 0.8, 0.3);
        this.going.push({ ball: b.ball, fly: this.fly });
      } else {
        this.lives--; this.streak = 0; this.tell('miss', { x: b.ball.x, y: b.ball.y, by: b.ball.x - p.x });
      }
    }
    for (const b of [...this.going]) { this.use(b); this.moveBall(dt); if (b.fly.t >= b.fly.T) this.going.splice(this.going.indexOf(b), 1); }
    this.lead();
    if (this.lives <= 0) { this.set('over'); this.extra = []; this.tell('over', {}); }
  }
  get over() { return this.lives <= 0; }
}
