// Head and eye readings become a smooth paddle position that hides the camera's delay.
// Nothing in here touches the screen, so it can be tested on its own.

// Follows a moving value and its speed, then says where it is right now
// instead of where it was when the camera took the picture.
export class Lead {
  constructor({ calm = 9, quick = 44, noise = 0.012, reach = 1, max = 0.1 } = {}) {
    Object.assign(this, { calm, quick, noise, reach, max });
    this.clear();
  }
  clear() { this.x = null; this.v = 0; this.t = 0; this.shown = null; this.shownT = 0; }

  // value: the reading. t: when the picture was taken, in ms.
  push(value, t) {
    if (this.x === null || t - this.t > 400) { this.x = value; this.v = 0; this.t = t; return; }
    const dt = Math.max(0.004, (t - this.t) / 1000);
    this.t = t;
    const guess = this.x + this.v * dt, miss = value - guess;
    // Still head: trust the history. Moving head: trust the new reading.
    const lively = Math.min(1, Math.max(0, Math.abs(miss) / this.noise - 1.6) / 4 + Math.max(0, Math.abs(this.v) / this.noise - 12) / 50);
    const rate = this.calm + (this.quick - this.calm) * lively;
    const a = 1 - Math.exp(-rate * dt * 1.6);
    const b = a * a / (2 - a);
    this.x = guess + a * miss;
    this.v += b * miss / dt;
    if (lively < 0.25) this.v *= 0.8;
  }

  at(now) {
    if (this.x === null) return null;
    const ahead = Math.min(this.max, Math.max(0, (now - this.t) / 1000)) * this.reach;
    // Slow drift is mostly noise, so only real movement is carried forward.
    const sure = Math.min(1, Math.max(0, Math.abs(this.v) / this.noise - 8) / 16);
    const want = this.x + this.v * ahead * sure;
    if (this.shown === null || now - this.shownT > 300) this.shown = want;
    else this.shown += (want - this.shown) * (1 - Math.exp(-(now - this.shownT) / 9));
    this.shownT = now;
    return this.shown;
  }
}

// Leaning in or out. A face that looks 10% wider has come about 5 cm closer.
export class Lean {
  constructor() { this.gain = 1; this.v = new Lead({ noise: 0.05 }); this.zero = null; }
  clear() { this.v.clear(); }
  feed(f, taken) { this.v.push(Math.log(f.fw) * 10, taken); }
  get width() { return this.v.x === null ? 0 : Math.exp(this.v.x / 10); }     // smoothed face width
  // -1 is fully back, 1 is fully forward. Small sways do nothing.
  at(now) {
    const v = this.v.at(now); if (v === null || this.zero === null) return 0;
    const d = (v - this.zero) * this.gain, a = Math.abs(d);
    return a < 0.14 ? 0 : Math.sign(d) * Math.min(1, (a - 0.14) / 0.86);
  }
}

export class HeadSteer {
  constructor(lean = new Lean()) { this.lean = lean; this.gain = 1; this.x = new Lead(); this.y = new Lead(); this.zero = null; this.pool = []; }
  clear() { this.x.clear(); this.y.clear(); }

  feed(f, taken) {
    this.last = f;
    if (!this.zero) return;
    // How far the nose has gone, in face widths, measured from the middle of the picture
    // so that leaning in does not also push the paddle sideways.
    const p = this.spot(f, this.lean.width || f.fw);
    this.x.push(-(p.x - this.zero.x) * 5.4 * this.gain, taken);
    this.y.push(-(p.y - this.zero.y) * 6.6 * this.gain, taken);
  }
  spot(f, fw) { return { x: (f.nx - f.cx) / fw, y: (f.ny - f.cy) / fw }; }
  // Collects a moment of looking straight ahead. True once it has enough and the head was still.
  settle(f) {
    this.pool.push([f.nx, f.ny, f.fw]);
    if (this.pool.length > 20) this.pool.shift();
    if (this.pool.length < 20) return false;
    const m = i => this.pool.reduce((s, p) => s + p[i], 0) / this.pool.length;
    const c = [m(0), m(1), m(2)];
    if (this.pool.some(p => Math.hypot(p[0] - c[0], p[1] - c[1]) > c[2] * 0.06)) return false;
    this.zero = this.spot({ ...f, nx: c[0], ny: c[1] }, c[2]); this.lean.zero = Math.log(c[2]) * 10; this.pool = []; this.clear();
    return true;
  }
  recentre() { if (this.last) { this.zero = this.spot(this.last, this.last.fw); this.lean.zero = Math.log(this.last.fw) * 10; this.clear(); } }
  // Between points people slowly slouch. If they sit still near the middle, that becomes the new middle.
  settleIn(dt) {
    if (!this.zero || this.x.x === null || this.lean.zero === null) return;
    const k = 1 - Math.exp(-dt * 0.9), calm = Math.abs(this.x.v) < 0.35 && Math.abs(this.y.v) < 0.35 && Math.abs(this.x.x) < 0.4;
    if (!calm || Math.abs(this.lean.v.x - this.lean.zero) > 0.9) return;
    this.zero.x -= this.x.x / (5.4 * this.gain) * k; this.zero.y -= this.y.x / (6.6 * this.gain) * k;
    this.lean.zero += (this.lean.v.x - this.lean.zero) * k;
  }
  at(now) { const x = this.x.at(now), y = this.y.at(now); return x === null || y === null ? null : { x, y }; }
}

// ---- Eyes: nine dots teach it how this pair of eyes maps onto this screen.
const row = f => [f.u, f.v, f.open, f.yaw, f.pitch, f.fx, f.fy, f.size];
// Only a little movement of the head is seen while learning, so those columns are held back harder.
const HOLD = [0.02, 0.02, 0.15, 1.5, 1.5, 1.5, 1.5, 3];

function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    if (Math.abs(M[i][i]) < 1e-12) return null;
    for (let r = 0; r < n; r++) if (r !== i) {
      const k = M[r][i] / M[i][i];
      for (let c = i; c <= n; c++) M[r][c] -= k * M[i][c];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

export class EyeSteer {
  constructor() { this.clearLearned(); }
  clearLearned() { this.seen = []; this.w = null; this.off = { x: 0, y: 0 }; this.clear(); this.error = null; }
  clear() {
    this.x = new Lead({ calm: 5, quick: 40, noise: 0.05, reach: 0, max: 0 });
    this.y = new Lead({ calm: 4, quick: 36, noise: 0.07, reach: 0, max: 0 });
    this.shutUntil = 0;
  }
  learn(f, x, y) { this.seen.push({ r: row(f), x, y, open: f.open, fw: f.fw }); }

  fit() {
    // Leave blinks out.
    const o = this.seen.map(s => s.open).sort((a, b) => a - b), usual = o[o.length >> 1];
    const S = this.seen.filter(s => s.open > usual * 0.62);
    if (S.length < 45) return false;
    this.usual = usual;
    this.near = Math.log(S.map(s => s.fw).sort((a, b) => a - b)[S.length >> 1]) * 10;     // how close they sat
    const n = row({}).length, N = S.length;
    this.mean = [...Array(n)].map((_, i) => S.reduce((a, s) => a + s.r[i], 0) / N);
    this.sd = this.mean.map((m, i) => Math.sqrt(S.reduce((a, s) => a + (s.r[i] - m) ** 2, 0) / N) || 1);
    const Z = S.map(s => s.r.map((v, i) => (v - this.mean[i]) / this.sd[i]));
    this.w = ['x', 'y'].map(k => {
      const mid = S.reduce((a, s) => a + s[k], 0) / N;
      const A = [...Array(n)].map((_, i) => [...Array(n)].map((_, j) => Z.reduce((a, z) => a + z[i] * z[j], 0) / N + (i === j ? HOLD[i] : 0)));
      const w = solve(A, [...Array(n)].map((_, i) => Z.reduce((a, z, q) => a + z[i] * (S[q][k] - mid), 0) / N));
      return w && [...w, mid];
    });
    if (!this.w[0] || !this.w[1]) { this.w = null; return false; }
    // The honest score: how far each dot's average guess lands from the dot, as a share of half the screen.
    const dots = new Map();
    S.forEach((s, i) => { const k = s.x + ',' + s.y; (dots.get(k) || dots.set(k, { s, g: [] }).get(k)).g.push(this.guess(Z[i])); });
    const e = [...dots.values()].map(d => [0, 1].map(a => Math.abs(d.g.reduce((q, g) => q + g[a], 0) / d.g.length - (a ? d.s.y : d.s.x))));
    this.error = { x: e.reduce((a, v) => a + v[0], 0) / e.length, y: e.reduce((a, v) => a + v[1], 0) / e.length };
    this.off = { x: 0, y: 0 };
    return true;
  }
  guess(z) { return this.w.map(w => z.reduce((a, v, i) => a + v * w[i], w[z.length])); }

  feed(f, taken) {
    this.last = f;
    if (!this.w) return;
    if (f.open < this.usual * 0.62) { this.shutUntil = taken + 90; return; }   // a blink: hold still
    if (taken < this.shutUntil) return;
    const [x, y] = this.guess(row(f).map((v, i) => Math.max(-4, Math.min(4, (v - this.mean[i]) / this.sd[i]))));
    const lim = v => Math.max(-1.25, Math.min(1.25, v));
    this.x.push(lim(x + this.off.x), taken);
    this.y.push(lim(y + this.off.y), taken);
  }
  // Players look at the ball as they hit it, which quietly corrects drift.
  nudge(x, y) {
    if (this.x.x === null) return;
    const ex = x - this.x.x, ey = y - this.y.x;
    if (Math.abs(ex) < 0.45) this.off.x = Math.max(-0.4, Math.min(0.4, this.off.x + ex * 0.12));
    if (Math.abs(ey) < 0.6) this.off.y = Math.max(-0.5, Math.min(0.5, this.off.y + ey * 0.12));
  }
  // Screen position, -1 to 1 each way, up is positive.
  at(now) { const x = this.x.at(now), y = this.y.at(now); return x === null || y === null ? null : { x, y }; }
}
