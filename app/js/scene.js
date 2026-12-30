// Everything you see on the court.
import * as THREE from '../lib/three.module.js';
import { YOU_Z, OPP_Z, BALL_R, TABLE } from './game.js';

const C = { floor: 0xe0a030, table: 0x1f57a4, line: 0xfff6e4, wall: 0x14244a, night: 0x0c1733, rubber: 0xf0442e, wood: 0xe3b983, cream: 0xfff1d6 };
const mat = (color, rough = 0.8) => new THREE.MeshStandardMaterial({ color, roughness: rough });
const FOES = {
  dot:   { skin: 0xf7b7a3, band: 0xfff1d6, shirt: 0x2f9e78, neck: 0.10, r: 0.19, hair: 0x5b2a1e, style: 'bun' },
  boing: { skin: 0xb9784f, band: 0xf0442e, shirt: 0x7a4bb0, neck: 0.10, r: 0.18, hair: 0x1c1518, style: 'spikes' },
  neck:  { skin: 0xe6cf8e, band: 0x14244a, shirt: 0xd23c5c, neck: 0.55, r: 0.17, hair: 0xe0e4ea, style: 'flat' },
};

function eyeball(r, iris = 0x23150f) {
  const g = new THREE.Group();
  const white = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 16), mat(0xffffff, 0.35));
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(r * 0.56, 16, 12), mat(iris, 0.25));
  pupil.position.z = r * 0.56;
  g.add(white, pupil); return g;
}

function paddle(face, r, handle) {
  const g = new THREE.Group();
  const wood = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.02, 48), mat(C.wood)); wood.rotation.x = Math.PI / 2;
  const rub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.955, r * 0.955, 0.032, 48), mat(face, 0.7)); rub.rotation.x = Math.PI / 2;
  g.add(wood, rub);
  if (handle) {
    const h = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.17, r * 0.75, 6, 12), mat(C.wood)); h.position.y = -r * 1.42; h.scale.z = 0.7;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.42, r * 0.34, 20), mat(C.wood)); neck.position.y = -r * 1.0; neck.scale.z = 0.25; neck.rotation.x = Math.PI;
    g.add(h, neck);
  }
  return g;
}

function boards() {
  // Courtside barriers, like the ones at real tournaments.
  const c = document.createElement('canvas'); c.width = 2048; c.height = 170;
  const x = c.getContext('2d');
  x.fillStyle = '#14244a'; x.fillRect(0, 0, 2048, 170);
  x.fillStyle = '#fff1d6'; x.font = '900 96px Anybody'; x.textBaseline = 'middle';
  try { x.fontStretch = 'extra-expanded'; } catch { /* plain width */ }
  // Split around the middle, where the rival stands.
  x.textAlign = 'center'; x.fillText('PING', 440, 92, 660); x.fillText('BONK', 1600, 92, 660);
  x.fillStyle = '#f0442e';
  for (const at of [55, 1993]) { x.beginPath(); x.arc(at, 86, 26, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export class Court {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(C.night); this.scene.fog = new THREE.Fog(C.night, 7, 13);
    this.cam = new THREE.PerspectiveCamera(40, 1, 0.1, 40);
    this.ray = new THREE.Raycaster(); this.v = new THREE.Vector3(); this.v2 = new THREE.Vector2();
    this.shake = 0; this.trail = []; this.sparks = []; this.cheer = 0; this.lean = 0;
    this.build(); this.size();
    addEventListener('resize', () => this.size());
  }

  size() {
    this.ratio ??= Math.min(devicePixelRatio, 2);
    this.r.setPixelRatio(this.ratio); this.r.setSize(innerWidth, innerHeight, false);
    this.cam.aspect = innerWidth / innerHeight;
    // Keep the whole width of the table in view on narrow windows.
    this.cam.fov = this.cam.aspect > 1.5 ? 40 : 2 * Math.atan(Math.tan(20 * Math.PI / 180) * 1.5 / this.cam.aspect) * 180 / Math.PI;
    const k = this.off; this.off = null; this.shift(k || 0); this.cam.updateProjectionMatrix(); this.place(0);
  }
  // On the title the table moves over to make room for the words.
  shift(k) { if (k === this.off) return; this.off = k; if (k) this.cam.setViewOffset(innerWidth, innerHeight, -innerWidth * k, 0, innerWidth, innerHeight); else this.cam.clearViewOffset(); }
  place(lean) { this.cam.position.set(lean * 0.1, 1.12, 3.75); this.cam.lookAt(lean * 0.03, 0.1, 0); this.cam.updateMatrixWorld(); }

  build() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xdfe8ff, 0xb98a50, 1.5));
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.position.set(-1.6, 4.5, 2.2); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.01;
    Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 1, far: 9 });
    s.add(sun);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), mat(C.floor, 0.95)); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.76; floor.receiveShadow = true; s.add(floor);

    // Table
    const top = new THREE.Mesh(new THREE.BoxGeometry(TABLE.hx * 2, 0.04, TABLE.hz * 2), mat(C.table, 0.55)); top.position.y = -0.02; top.castShadow = top.receiveShadow = true; s.add(top);
    const line = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: C.line, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.001, z); m.receiveShadow = true; s.add(m); };
    line(TABLE.hx * 2, 0.022, 0, TABLE.hz - 0.011); line(TABLE.hx * 2, 0.022, 0, -TABLE.hz + 0.011);
    line(0.022, TABLE.hz * 2, TABLE.hx - 0.011, 0); line(0.022, TABLE.hz * 2, -TABLE.hx + 0.011, 0); line(0.008, TABLE.hz * 2, 0, 0);
    for (const x of [-0.6, 0.6]) for (const z of [-1.05, 1.05]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 0.06), mat(C.wall)); l.position.set(x, -0.4, z); l.castShadow = true; s.add(l); }
    const nc = document.createElement('canvas'); nc.width = 512; nc.height = 48; const nx = nc.getContext('2d');
    nx.strokeStyle = 'rgba(255,241,214,.6)'; nx.lineWidth = 1.2;
    for (let i = 0; i <= 512; i += 8) { nx.beginPath(); nx.moveTo(i, 0); nx.lineTo(i, 48); nx.stroke(); }
    for (let i = 0; i <= 48; i += 8) { nx.beginPath(); nx.moveTo(0, i); nx.lineTo(512, i); nx.stroke(); }
    const net = new THREE.Mesh(new THREE.PlaneGeometry(1.7, TABLE.net - 0.012), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(nc), transparent: true, side: THREE.DoubleSide, depthWrite: false })); net.position.y = TABLE.net / 2 - 0.006; s.add(net);
    const tape = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.016, 0.008), mat(C.line)); tape.position.y = TABLE.net - 0.006; tape.castShadow = true; s.add(tape);
    for (const x of [-0.85, 0.85]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.02, TABLE.net + 0.03, 0.03), mat(C.wall)); p.position.set(x, TABLE.net / 2, 0); s.add(p); }

    // Barriers
    const bm = new THREE.MeshStandardMaterial({ map: boards(), roughness: 0.8 });
    const wall = (w, x, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 170 / 2048), bm); m.position.set(x, -0.76 + w * 170 / 4096, z); m.rotation.y = ry; m.receiveShadow = true; s.add(m); };
    wall(6.4, 0, -3.7, 0); wall(6.4, -3.2, -0.5, Math.PI / 2); wall(6.4, 3.2, -0.5, -Math.PI / 2);
    this.crowd();

    // Ball, its shadow, and the ring that shows where it will arrive
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 18), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3dc, emissiveIntensity: 0.45, roughness: 0.5 })); s.add(this.ball);
    this.dot = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * 1.15, 24), new THREE.MeshBasicMaterial({ color: 0x06122e, transparent: true, opacity: 0.5, depthWrite: false })); this.dot.rotation.x = -Math.PI / 2; s.add(this.dot);
    this.more = [...Array(8)].map(() => { const m = this.ball.clone(); m.visible = false; s.add(m); return m; });
    this.under = this.dot.clone(); this.under.material = this.dot.material.clone(); this.under.scale.set(4.6, 1.3, 1); this.under.material.opacity = 0.32; s.add(this.under);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.028, 8, 64), new THREE.MeshBasicMaterial({ color: C.cream, transparent: true, depthTest: false })); this.ring.renderOrder = 5; s.add(this.ring);
    this.ribbon = [];
    for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 10, 8), new THREE.MeshBasicMaterial({ color: C.cream, transparent: true, opacity: 0.32 * (1 - i / 12), depthWrite: false })); m.scale.setScalar(0.9 - i * 0.06); s.add(m); this.ribbon.push(m); }
    this.spot = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.09, 40), new THREE.MeshBasicMaterial({ color: C.rubber, transparent: true, depthWrite: false })); this.spot.rotation.x = -Math.PI / 2; this.spot.position.y = 0.004; s.add(this.spot);

    this.you = paddle(C.rubber, 0.16, true); this.you.position.z = YOU_Z;
    this.you.traverse(m => { if (m.material) { m.material.transparent = true; m.material.opacity = m.material.color.getHex() === C.rubber ? 0.5 : 0.92; m.material.depthWrite = false; } }); s.add(this.you);

    this.foe = new THREE.Group(); s.add(this.foe); this.dress('dot');

    this.bits = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.035, 0.022), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 90);
    this.bits.frustumCulled = false; this.bitList = []; const cols = [C.rubber, C.cream, C.floor, 0x3f8ae0];
    for (let i = 0; i < 90; i++) { this.bits.setColorAt(i, new THREE.Color(cols[i % 4])); this.bitList.push({ life: 0 }); }
    s.add(this.bits);
  }

  dress(kind) {
    if (this.foeKind === kind) return;
    this.foeKind = kind; const k = FOES[kind], g = this.foe; g.clear();
    const head = this.head = new THREE.Group(), r = k.r;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 32), mat(k.skin, 0.75)); skull.scale.set(1, 1.08, 0.95); head.add(skull);
    const band = new THREE.Mesh(new THREE.TorusGeometry(r * 0.95, r * 0.1, 10, 48), mat(k.band)); band.rotation.x = Math.PI / 2; band.scale.z = 1.6; band.position.y = r * 0.42; head.add(band);
    const bat = paddle(0x1c1a22, r * 0.62, false); bat.position.set(0, r * 0.62, r * 1.0); bat.rotation.x = -0.18; head.add(bat); this.bat = bat;
    this.eyes = [-1, 1].map(sx => { const e = eyeball(r * 0.29); e.position.set(sx * r * 0.36, -r * 0.12, r * 0.76); head.add(e); return e; });
    const nose = new THREE.Mesh(new THREE.SphereGeometry(r * 0.15, 16, 12), mat(k.skin, 0.6)); nose.position.set(0, -r * 0.32, r * 1.0); head.add(nose);
    this.mouth = new THREE.Mesh(new THREE.SphereGeometry(r * 0.2, 20, 12), mat(0x5a1a22)); this.mouth.position.set(0, -r * 0.64, r * 0.68); this.mouth.scale.set(1.2, 0.3, 0.4); head.add(this.mouth);
    for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(r * 0.2, 14, 10), mat(k.skin)); e.scale.x = 0.5; e.position.set(sx * r * 0.99, -r * 0.1, 0); head.add(e); }
    const hm = mat(k.hair, 0.95);
    if (k.style === 'bun') { const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 1.05, 32, 16, 0, 7, 0, 1.05), hm); cap.scale.set(1, 1.08, 0.97); cap.rotation.x = -0.18; const b = new THREE.Mesh(new THREE.SphereGeometry(r * 0.42, 20, 14), hm); b.position.y = r * 1.4; head.add(cap, b); }
    if (k.style === 'spikes') for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.3; const c = new THREE.Mesh(new THREE.ConeGeometry(r * 0.2, r * 0.75, 10), hm); c.position.set(Math.sin(a) * r * 1.12, Math.cos(a) * r * 1.2, -r * 0.1); c.rotation.z = -a; head.add(c); }
    if (k.style === 'flat') { const b = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.86, r * 0.8, r * 0.5, 28), hm); b.position.y = r * 1.12; head.add(b); }
    head.traverse(m => { m.castShadow = true; });
    // The neck is a real spring between shoulders and head.
    this.neckMat = mat(k.skin, 0.75);
    this.neck = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.32, r * 0.38, 1, 18), this.neckMat); this.neck.castShadow = true;
    const body = this.body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.4, 8, 24), mat(k.shirt)); body.castShadow = true;
    this.neckLen = k.neck; g.add(head, this.neck, body); this.headX = this.bodyX = 0; this.nod = 0;
  }

  crowd() {
    const spots = [];
    let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 17; i++) spots.push([(i - 8 + (row % 2) * 0.5) * 0.44 + rnd() * 0.08, 0.02 + row * 0.3, -4.2 - row * 0.45]);
      if (row < 3) for (const sx of [-1, 1]) for (let i = 0; i < 9; i++) spots.push([sx * (3.7 + row * 0.45), 0.02 + row * 0.3, -3.4 + i * 0.46 + rnd() * 0.08]);
    }
    const n = spots.length, skins = [0xf3c9ab, 0xd99c6e, 0x9a6242, 0x6b4330, 0xf0b79a, 0xc98a5c], tops = [0xd23c5c, 0x2f9e78, 0x3f8ae0, 0xe0a030, 0x7a4bb0, 0xf0e2c8];
    const mk = (geo, m) => { const im = new THREE.InstancedMesh(geo, m, n); im.frustumCulled = false; this.scene.add(im); return im; };
    this.fans = { spots: spots.map(p => ({ p, y: 0, yaw: 0, jump: rnd() * 6, quick: 3 + rnd() * 6 })), heads: mk(new THREE.SphereGeometry(0.125, 18, 14), mat(0xffffff)), whites: mk(new THREE.CapsuleGeometry(0.034, 0.05, 4, 10).rotateZ(Math.PI / 2).translate(0, 0.015, 0.1), mat(0x9aa3bd, 0.6)), pupils: mk(this.pair(), new THREE.MeshBasicMaterial({ color: 0x15101a })), bodies: mk(new THREE.CapsuleGeometry(0.15, 0.25, 4, 12), mat(0xffffff)) };
    spots.forEach((p, i) => { this.fans.heads.setColorAt(i, new THREE.Color(skins[Math.floor(rnd() * 6)]).multiplyScalar(0.42)); this.fans.bodies.setColorAt(i, new THREE.Color(tops[Math.floor(rnd() * 6)]).multiplyScalar(0.36)); });
    this.o = new THREE.Object3D();
  }
  pair() {   // two pupils in one shape
    const a = new THREE.SphereGeometry(0.02, 8, 6).toNonIndexed(), pos = a.attributes.position, out = new Float32Array(pos.count * 6);
    for (let k = 0; k < 2; k++) for (let i = 0; i < pos.count; i++) { const q = (k * pos.count + i) * 3; out[q] = pos.getX(i) + (k ? 0.032 : -0.032); out[q + 1] = pos.getY(i) + 0.015; out[q + 2] = pos.getZ(i) * 0.6 + 0.13; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(out, 3)); return g;
  }

  // Where a point on the screen (-1..1) lands on the paddle's plane, or on the table.
  onPlane(sx, sy, out = {}, z = YOU_Z) {
    this.ray.setFromCamera(this.v2.set(sx, sy), this.cam); const { origin: o, direction: d } = this.ray.ray, k = (z - o.z) / d.z;
    out.x = o.x + d.x * k; out.y = o.y + d.y * k; return out;
  }
  onTable(sx, sy) {
    this.ray.setFromCamera(this.v2.set(sx, sy), this.cam); const { origin: o, direction: d } = this.ray.ray;
    // Looking level with or above the far end still counts as pointing at the far end.
    const k = Math.min(d.y < 0 ? -o.y / d.y : 99, (-1.4 - o.z) / d.z), z = o.z + d.z * k; return z < 0.05 ? o.x + d.x * k : null;
  }
  toScreen(x, y, z) { this.v.set(x, y, z).project(this.cam); return { x: this.v.x, y: this.v.y }; }

  burst(x, y, z, n, hard = 1) {
    let k = 0; for (const b of this.bitList) { if (b.life > 0) continue; if (k++ >= n) break;
      const a = Math.random() * 6.28, s = (0.4 + Math.random()) * hard; Object.assign(b, { x, y, z, vx: Math.cos(a) * s, vy: 0.5 + Math.random() * 1.6 * hard, vz: Math.sin(a) * s * 0.6, r: Math.random() * 6, life: 0.7 + Math.random() * 0.5 }); }
  }
  hop(size = 1) { this.cheer = Math.max(this.cheer, size); }

  draw(game, dt, now, lean, lookAt) {
    this.lean += (lean - this.lean) * (1 - Math.exp(-dt * 10));
    this.place(this.lean);
    if (this.shake > 0.001) { this.shake *= Math.exp(-dt * 9); this.cam.position.y += Math.sin(now * 0.07) * this.shake; }
    const b = game?.ball, f = game?.fly, st = game?.state;
    const show = !!game && st !== 'over';
    this.ball.visible = this.dot.visible = this.you.visible = this.under.visible = show;
    if (show) {
      this.ball.position.set(b.x, b.y, b.z);
      // Spin shows as colour: orange is topspin, blue is backspin, green curves.
      const k = f ? f.kick : 0, c = f ? f.curve : 0;
      this.ball.material.emissive.setHex(k > 0.08 ? 0xff6a1a : k < -0.08 ? 0x2a7bff : Math.abs(c) > 0.08 ? 0x35d060 : 0xfff3dc);
      const over = Math.abs(b.x) < TABLE.hx && Math.abs(b.z) < TABLE.hz;
      this.dot.position.set(b.x, over ? 0.003 : -0.757, b.z); this.dot.scale.setScalar(1 + Math.max(0, b.y) * 0.9); this.dot.material.opacity = 0.55 - Math.min(0.3, b.y * 0.5);
      const p = game.paddle; this.punch = (this.punch || 0) * Math.exp(-dt * 12);
      this.you.position.set(p.x, p.y, p.z - this.punch * 0.12);
      // The easier levels hit from further out, so the paddle is drawn as big as it really is.
      this.you.scale.setScalar(Math.min(game.fx?.size > 1 ? 1.8 : 1.3, game.help.r / 0.2));
      if (game.fx?.id === 'ghost' && f && f.t > f.T * 0.28 && f.t < f.T * 0.62) this.ball.visible = this.dot.visible = false;
      const on = p.z < TABLE.hz && Math.abs(p.x) < TABLE.hx; this.under.position.set(p.x, on ? 0.0035 : -0.756, p.z);
      this.you.rotation.set(-0.12 - this.punch * 0.5, THREE.MathUtils.clamp(p.vx * 0.12, -0.5, 0.5), THREE.MathUtils.clamp(-p.vx * 0.13 - p.x * 0.18, -0.6, 0.6));
    }
    this.more.forEach((m, i) => { const e = show && game.extra?.[i]; m.visible = !!e; if (e) m.position.set(e.x, e.y, e.z); });
    const coming = show && st === 'toYou' && !!f;
    const m = coming ? game.meet(game.paddle.z) : null;
    this.ring.visible = coming && f.t < m.t;
    if (this.ring.visible) { const k = 1 - f.t / m.t; this.ring.position.set(m.x, m.y, game.paddle.z); this.ring.scale.setScalar(this.you.scale.x * 0.17 + k * 0.3); this.ring.material.opacity = Math.min(1, (1 - k) * 1.6); }
    this.spot.visible = show && st === 'toOpp' && !!f && f.t < f.t1;
    if (this.spot.visible) { this.spot.position.set(game.landing(), 0.004, -0.86); this.spot.material.opacity = 0.9; }
    if (show && (st === 'toOpp' || st === 'toYou')) this.trail.unshift([b.x, b.y, b.z]); else this.trail.length = 0;
    if (this.trail.length > 40) this.trail.length = 40;
    const gap = Math.max(1, Math.round(0.011 / Math.max(dt, 0.004)));
    this.ribbon.forEach((m, i) => { const q = this.trail[(i + 1) * gap]; m.visible = !!q; if (q) m.position.set(...q); });

    this.drawFoe(game, dt, now, lookAt); this.drawFans(b && show ? b : lookAt, dt, now); this.drawBits(dt);
    this.r.render(this.scene, this.cam);
  }

  drawFoe(game, dt, now, lookAt) {
    const r = FOES[this.foeKind].r, o = game?.opp ?? { x: Math.sin(now * 0.0006) * 0.12, y: 0.27 };
    const px = this.headX; this.headX = o.x; const sp = dt > 0 ? (o.x - px) / dt : 0;
    this.tilt = (this.tilt || 0) + (sp * -0.22 - (this.tilt || 0)) * (1 - Math.exp(-dt * 9));
    this.nod *= Math.exp(-dt * 10);
    this.bodyX += (o.x * 0.85 - this.bodyX) * (1 - Math.exp(-dt * 6));
    const y = Math.max(0.2, o.y) - r * 0.62 + 0.1 + Math.sin(now * 0.004) * 0.008 + this.neckLen * 0.18, z = OPP_Z - r * 1.05 + this.nod * 0.12;
    this.head.position.set(o.x, y, z); this.head.rotation.set(this.nod * 0.5, 0, this.tilt);
    const by = -0.5 - this.neckLen * 0.35; this.body.position.set(this.bodyX, by, z - 0.05);
    const ax = this.bodyX, ay = by + 0.32, dx = o.x - ax, dy = y - r * 0.8 - ay, L = Math.max(0.05, Math.hypot(dx, dy));
    this.neck.position.set(ax + dx / 2, ay + dy / 2, z - 0.03); this.neck.scale.set(1, L, 1); this.neck.rotation.z = -Math.atan2(dx, dy);
    const t = game && game.state !== 'over' ? game.ball : lookAt;
    for (const e of this.eyes) { e.getWorldPosition(this.v); const ex = Math.atan2(t.x - this.v.x, t.z - this.v.z), ey = Math.atan2(t.y - this.v.y, Math.hypot(t.x - this.v.x, t.z - this.v.z)); e.rotation.set(THREE.MathUtils.clamp(-ey, -0.6, 0.6), THREE.MathUtils.clamp(ex, -0.8, 0.8), 0); }
    const open = this.mood === 'sad' ? 1.2 : this.mood === 'glad' ? 0.7 : 0.25 + this.nod * 0.8; this.mouth.scale.y += (open - this.mouth.scale.y) * (1 - Math.exp(-dt * 12));
  }

  drawFans(t, dt, now) {
    this.cheer *= Math.exp(-dt * 1.1);
    const f = this.fans, o = this.o, hop = this.cheer > 0.03 ? this.cheer : 0;
    f.spots.forEach((s, i) => {
      const [x, y, z] = s.p, want = Math.atan2(t.x * 1.6 - x, t.z - z);
      s.yaw += (want - s.yaw) * (1 - Math.exp(-dt * s.quick));
      const up = hop * Math.abs(Math.sin(now * 0.008 + s.jump)) * 0.16;
      o.scale.setScalar(1); o.position.set(x, y + up, z); o.rotation.set(0.08, s.yaw, 0); o.updateMatrix();
      f.heads.setMatrixAt(i, o.matrix); f.whites.setMatrixAt(i, o.matrix); f.pupils.setMatrixAt(i, o.matrix);
      o.position.y = y - 0.36 + up * 0.8; o.updateMatrix(); f.bodies.setMatrixAt(i, o.matrix);
    });
    for (const k of ['heads', 'whites', 'pupils', 'bodies']) f[k].instanceMatrix.needsUpdate = true;
  }

  drawBits(dt) {
    const o = this.o; let any = false;
    this.bitList.forEach((b, i) => {
      if (b.life > 0) { any = true; b.life -= dt; b.vy -= 4.5 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.r += dt * 9; o.position.set(b.x, b.y, b.z); o.rotation.set(b.r, b.r * 0.7, 0); o.scale.setScalar(Math.min(1, b.life * 3)); }
      else { o.scale.setScalar(0); }
      o.updateMatrix(); this.bits.setMatrixAt(i, o.matrix);
    });
    this.bits.visible = any; this.bits.instanceMatrix.needsUpdate = true; o.scale.setScalar(1);
  }
}
