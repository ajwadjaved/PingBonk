import { Court } from './scene.js';
import { Game, Multi, RIVALS } from './game.js';
import { HeadSteer, EyeSteer, Lean } from './steer.js';
import { Camera } from './camera.js';
import { OUTLINE } from './features.js';
import { play, wake, mute, muted } from './sound.js';

const $ = s => document.querySelector(s);
const saved = (() => { try { return JSON.parse(localStorage.pingbonk) || {}; } catch { return {}; } })();
const keep = { control: 'head', level: 'beginner', shots: 'assisted', brain: 'classic', twist: 'none', rival: 'dot', mode: 'match', bestMulti: 0, gain: 1, best: {}, ...saved };
if (keep.twist !== 'random') keep.twist = 'none';      // older saves may hold a twist that is no longer offered
const save = () => { localStorage.pingbonk = JSON.stringify(keep); };
// Scores are kept apart for each opponent, and for real-racket shots. Dot keeps the older names.
const versus = () => keep.rival === 'dot' ? '' : '_' + keep.rival;
const slot = c => c + versus() + (keep.shots === 'real' ? '_real' : '');
const NAME = { head: 'Head', eyes: 'Eyes', mouse: 'Mouse' };

await document.fonts.load('900 96px Anybody').catch(() => {});
const court = new Court($('#court'));
const leaning = new Lean(), head = new HeadSteer(leaning), eyes = new EyeSteer();
head.gain = leaning.gain = keep.gain;
let game = null, mode = null, paused = false, busy = false, hold = 0, lost = false;
let face = null, seenAt = 0, faceUsed = true, mouse = { x: 0, y: -0.2 }, onFace = null;
const now = () => performance.now();

// ---------- Camera ----------
const cam = new Camera(m => {
  if (m.seen) {
    face = m; seenAt = now(); faceUsed = false;
    leaning.feed(m.f, m.taken); head.feed(m.f, m.taken); eyes.feed(m.f, m.taken);
    onFace?.(m);
  }
}, s => {
  if (s.type === 'loading' && camReady) $('#setuptext').textContent = 'Loading face tracking. This can take a few seconds.';
  if (s.type === 'ready') camReady?.ok();
  if (s.type === 'fail') camReady?.no(new Error(s.message));
  if (s.type === 'lost' && game) pause();
});
let camReady = null;
async function openCamera() {
  if (cam.on) return;
  card('Starting the camera', 'If your Mac asks, choose Allow. The picture is only used on this Mac and is never saved.');
  $('#setup').classList.add('loading');
  await new Promise((ok, no) => { camReady = { ok, no }; cam.start().catch(no); });
  camReady = null;
}
function blocked(e, again) {
  const no = e?.name === 'NotAllowedError', none = e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError';
  console.log('camera:', String(e?.stack || e));
  card(no ? 'The camera is turned off for this game' : none ? 'No camera found' : 'The camera did not start',
    no ? 'Open System Settings, Privacy & Security, Camera, and switch on PingBonk. Then open the game again.' : none ? 'Plug one in or open the lid, then try again.' : 'Close other apps that use the camera, then try again.',
    [['Try again', again, 'big'], ['Play with the mouse', () => { setControl('mouse'); again(); }], ['Back', home]]);
}

// ---------- Setup screens ----------
function card(h, t, buttons = []) {
  $('#title').hidden = true; $('#panel').hidden = true; $('#hud').hidden = true; $('#setup').hidden = false; $('#setup').classList.remove('dots', 'loading');
  $('#setupcard').hidden = false; $('#target').hidden = $('#gaze').hidden = true;
  $('#setuphead').textContent = h; $('#setuptext').textContent = t;
  fillButtons($('#setupbtns'), buttons);
}
function fillButtons(el, list) {
  el.replaceChildren(...list.map(([label, fn, cls]) => { const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls; b.onclick = () => { wake(); play.tick(); fn(); }; return b; }));
  el.querySelector('button')?.focus({ focusVisible: false });
}
const wait = ms => new Promise(r => setTimeout(r, ms));
let job = 0;      // goes up when a setup is abandoned, so an old one cannot carry on

async function setupHead() {
  const me = ++job;
  card('Look at the middle', 'Sit how you want to play and keep still for a second.');
  head.zero = null; head.pool = [];
  await wait(700);
  const t0 = now();
  await new Promise(done => {
    const tick = setInterval(() => {
      if (me !== job) { clearInterval(tick); onFace = null; done(); return; }
      const f = face?.f, gone = now() - seenAt > 600;
      $('#setuptext').textContent = gone ? 'I cannot see your face yet. Sit in front of the camera with some light on you.' : f && f.size < 0.11 ? 'Come a little closer.' : now() - t0 > 4000 ? 'Hold still for one second.' : 'Sit how you want to play and keep still for a second.';
    }, 200);
    onFace = m => { if (m.f.size > 0.07 && head.settle(m.f)) { clearInterval(tick); onFace = null; done(); } };
  });
  if (me !== job) return false;
  play.ready(); return true;
}

async function setupEyes() {
  const me = ++job;
  for (;;) {
    const go = await new Promise(r => card('Teach it your eyes', 'Nine dots will appear, one at a time. Look at the middle of each one until it moves. Keep your head still and only move your eyes.', [['Start', () => r(true), 'big'], ['Back', () => { r(false); home(); }]]));
    if (!go || me !== job) return false;
    $('#setup').classList.add('dots'); $('#setupcard').hidden = true; $('#target').hidden = false;
    eyes.clearLearned();
    const X = 0.84, Y = 0.78, dots = [[0, 0], [-X, Y], [0, Y], [X, Y], [X, 0], [-X, 0], [-X, -Y], [0, -Y], [X, -Y]];
    for (const [x, y] of dots) {
      const t = $('#target'); t.style.left = (x + 1) * 50 + '%'; t.style.top = (1 - y) * 50 + '%';
      t.replaceWith(t.cloneNode(true));          // restarts the shrinking dot
      play.tick();
      const from = now() + 560;
      let got = 0;
      onFace = m => { if (m.taken > from) { eyes.learn(m.f, x, y); got++; } };
      await wait(1350);
      for (let i = 0; i < 30 && got < 8 && me === job; i++) await wait(100);     // a slow camera gets longer
      if (me !== job) { onFace = null; return false; }
    }
    onFace = null; $('#target').hidden = true;
    if (!eyes.fit()) { await new Promise(r => card('That did not work', 'I lost your eyes for part of it. More light on your face usually helps, and so does taking glasses off.', [['Try again', r, 'big'], ['Back', () => { r(); home(); }]])); if (me !== job) return false; continue; }
    const off = Math.round(eyes.error.x * 50);
    const ok = await new Promise(r => { card('Look around', `The red ring should follow your eyes. It is off by about ${off}% of the screen width. ${off <= 7 ? 'That is good for a webcam.' : 'That is a bit loose. More light and a second try can help.'}`, [['Play', () => r('go'), 'big'], ['Do it again', () => r('again')], ['Back', () => { r('no'); home(); }]]); $('#gaze').hidden = false; });
    $('#gaze').hidden = true;
    if (ok === 'go') { leaning.zero = eyes.near; return me === job; } if (ok === 'no') return false;
  }
}

// Gets the chosen steering ready. Returns false if the player backed out.
async function ready(control, redo = false) {
  if (control === 'mouse') return true;
  await openCamera();
  if (control === 'head') return !redo && head.zero && now() - seenAt < 500 && game ? true : setupHead();
  return eyes.w && !redo ? true : setupEyes();
}

// ---------- Playing ----------
function setControl(c) { keep.control = c; save(); const r = $(`[name=control][value=${c}]`); if (r) r.checked = true; $('#gainbox').style.visibility = c === 'head' ? '' : 'hidden'; }

async function start(m) {
  if (busy) return; busy = true; wake();
  mode = m; choose(m.rival, m.multi ? 'multi' : m.practice ? 'game' : 'match'); endGame();
  try { if (!await ready(keep.control)) { busy = false; return; } }
  catch (e) { busy = false; blocked(e, () => start(m)); return; }
  busy = false;
  court.dress(m.rival); court.mood = '';
  const o = { rival: m.rival, practice: m.practice || 0, level: keep.level, control: keep.control, real: keep.shots === 'real', brain: keep.brain, twist: keep.twist, seed: m.practice ? 20 : Date.now(), tell: (t, d) => { if (game || t !== 'oppHit') hear(t, d); } };
  game = m.multi ? new Multi(o) : new Game(o);
  game.clock += 1.4;
  onCourt(); cards();
  say(m.multi ? 'Marathon' : m.practice ? 'Game: 20 balls' : RIVALS[m.rival].name, m.multi ? 'Keep them all going. Three misses and it is over.' : keep.shots === 'real' ? 'Swing through the ball: sideways aims it, upwards lifts and spins it.' : keep.control === 'eyes' ? 'Look at the ring to hit. Lean in as you hit for a smash.' : keep.control === 'head' ? 'Point your nose at the ring. Lean in as you hit for a smash.' : 'Move to the ring. Hold the left button to go forward, the right to go back.', 2600);
}
function onCourt() {
  $('#title').hidden = $('#setup').hidden = $('#panel').hidden = true; $('#hud').hidden = false; document.body.classList.add('playing');
  $('#face').hidden = keep.control === 'mouse';
  $('#keys').textContent = `Tab: ${keep.control === 'head' ? 'eyes' : 'head'}   ${keep.control === 'mouse' ? '' : keep.control === 'eyes' ? 'C: teach eyes again   ' : 'C: re-centre   '}L: lag   M: sound   Esc: pause`;
  $('#keys').textContent = `${keep.control === 'mouse' ? 'Move the mouse to the ring · hold left: forward, right: back' : keep.control === 'eyes' ? 'Look at the ring · lean in to smash, back for time' : 'Point your nose at the ring · lean in to smash, back for time'}${keep.shots === 'real' ? (keep.control === 'eyes' ? ' · hit off-centre to aim' : ' · swing sideways to aim, up for topspin, down for backspin') : ''}\n${$('#keys').textContent}\nBall colour: orange topspin, blue backspin, green curve`;
  paused = false; hold = 0.6; document.activeElement?.blur();
}
function endGame() { game = null; paused = false; lost = false; $('#say').className = ''; document.body.classList.remove('playing'); }
function home() { job++; onFace = null; endGame(); cam.stop(); seenAt = 0; head.zero = null; $('#setup').hidden = $('#panel').hidden = $('#hud').hidden = true; $('#title').hidden = false; bests(); }

function hear(t, d) {
  if (t === 'youHit') {
    play.hit(d.x, d.power); court.punch = 1; court.shake = Math.max(court.shake, d.power * 0.014);
    if (d.smash) { say('Smash!', '', 600); court.shake = 0.03; }
    court.burst(d.x, d.y, d.z, d.smash ? 34 : d.clean ? 14 : 4, 0.5 + d.power * 0.6); court.mood = '';
    if (keep.control === 'eyes' && !d.serve) { const s = court.toScreen(d.x, d.y, d.z); eyes.nudge(s.x, s.y); }
    if (mode.practice || mode.multi) cards(); else if (game.rally && game.rally % 10 === 0) { say(`${game.rally} in a row`, '', 900); play.cheer(0.4); court.hop(0.5); }
  }
  if (t === 'oppHit') { play.foe(d.x); court.nod = 1; }
  if (t === 'bounce') play.bounce(d.x, d.z);
  if (t === 'miss') { play.miss(); court.mood = 'glad'; if (mode.practice || mode.multi) { cards(); play.aww(); } }
  if (t === 'fault') { court.mood = 'glad'; say(d.kind === 'net' ? 'Into the net' : 'Out', '', 900); if (mode.practice) { cards(); play.aww(); } }
  if (t === 'wind') say(d.wind > 0 ? 'Wind →' : '← Wind', '', 900);
  if (t === 'winner') { play.cheer(0.7); court.hop(1); court.mood = 'sad'; court.burst(game.ball.x, game.ball.y, -1.5, 40, 1); }
  if (t === 'point') {
    cards(d.you ? 0 : 1); play.clap(); court.hop(0.35);
    if (!game.over) say(d.you ? 'Your point' : `${game.foe.name} scores`, Math.max(...d.score) >= 6 && Math.abs(d.score[0] - d.score[1]) >= 1 ? 'Match point' : '', 1100);
  }
  if (t === 'serve') { cards(); court.mood = ''; }
  if (t === 'over') finish(d);
}

function cards(bump = -1) {
  const el = $('#cards'), g = game; if (!g) return;
  const list = mode.multi ? [['Returned', g.got], ['Lives', Math.max(0, g.lives)]] : mode.practice ? [['Returned', g.returned], ['Balls left', Math.max(0, mode.practice - g.balls)], ['In a row', g.streak]] : [['You', g.score[0], g.server === 0], [g.foe.name, g.score[1], g.server === 1]];
  el.replaceChildren(...list.map(([n, v, s], i) => { const d = document.createElement('div'); d.className = 'flip' + (s ? ' serve' : '') + (i === bump ? ' bump' : ''); const b = document.createElement('strong'); b.textContent = v; d.append(b, n); return d; }));
  if (g.fx) { const f = document.createElement('div'); f.className = 'fx'; f.textContent = g.fx.name; el.append(f); }
}
let sayT = 0;
function say(big, small = '', ms = 1200) {
  const el = $('#say'); el.textContent = big; if (small) { const s = document.createElement('small'); s.textContent = small; el.append(s); }
  el.className = 'on'; clearTimeout(sayT); if (ms) sayT = setTimeout(() => { el.className = ''; }, ms);
}

function sheet(h, p, buttons, extra) {
  document.body.classList.remove('playing'); $('#panel').hidden = false;
  const s = document.createElement('div'); s.className = 'sheet';
  const a = document.createElement('h2'); a.textContent = h; s.append(a);
  if (extra) s.append(extra); if (p) { const q = document.createElement('p'); q.textContent = p; s.append(q); }
  const b = document.createElement('div'); b.className = 'btns'; s.append(b); $('#panel').replaceChildren(s); fillButtons(b, buttons);
}
function finish(d) {
  const c = keep.control, again = mode, g = game; $('#say').className = '';
  if (mode.multi) {
    const key = 'bestMulti' + versus(), top = g.got > (keep[key] || 0); if (top) { keep[key] = g.got; save(); }
    play.cheer(Math.min(1, g.got / 30));
    sheet(`${g.got} returned`, top ? 'A new best' : `Best ${keep[key] || 0}`, [['Again', () => start(again), 'big'], ['Back', home]]);
  } else if (mode.practice) {
    play.cheer(g.returned / 20); court.hop(g.returned / 20);
    if (c !== 'mouse') { const o = keep.best[slot(c)]; if (!o || g.returned > o.got || g.returned === o.got && g.best > o.run) keep.best[slot(c)] = { got: g.returned, run: g.best }; save(); }
    const other = c === 'head' ? 'eyes' : 'head', D = document.createElement('div'); D.className = 'duel';
    for (const k of ['head', 'eyes']) { const v = k === c ? { got: g.returned, run: g.best } : keep.best[slot(k)], e = document.createElement('div'); if (k === c) e.className = 'now'; const n = document.createElement('strong'), sm = document.createElement('small'); n.textContent = v ? v.got : '–'; sm.textContent = v ? ' of 20' : ''; n.append(sm); e.append(NAME[k], n, v ? `${v.run} in a row` : ''); D.append(e); }
    sheet(`${g.returned} of 20`, '', [[`Try it with ${NAME[other].toLowerCase()}`, () => { setControl(other); start(again); }, 'big'], ['Again', () => start(again)], ['Back', home]], D);
  } else {
    if (d.won) { play.cheer(1); court.hop(1.6); court.mood = 'sad'; } else { play.aww(); court.mood = 'glad'; }
    const next = { dot: 'boing', boing: 'bonk' }[mode.rival];
    sheet(d.won ? 'You win' : `${g.foe.name} wins`, `${g.score[0]} to ${g.score[1]}`, [d.won && next ? [`Play ${RIVALS[next].name}`, () => start({ rival: next }), 'big'] : ['Rematch', () => start(again), 'big'], ...(d.won && next ? [['Rematch', () => start(again)]] : []), ['Back', home]]);
  }
}
function pause() {
  if (!game || paused || game.state === 'over') return; paused = true;
  sheet('Paused', '', [['Keep playing', onCourt, 'big'], ...(keep.control === 'mouse' ? [] : [[keep.control === 'eyes' ? 'Teach it my eyes again' : 'Re-centre my head', () => swap(keep.control, true)]]), ['Quit', home]]);
}
// Changes steering in the middle of a game and carries on from there.
async function swap(to, redo = false) {
  if (busy || !game) return;
  if (mode.practice && to !== keep.control) { setControl(to); start(mode); return; }
  busy = true; paused = true; document.body.classList.remove('playing'); const g = game, was = keep.control;
  try { if (!await ready(to, redo)) { busy = false; return; } } catch (e) { busy = false; blocked(e, () => { game = null; start(mode); }); return; }
  busy = false; if (game !== g) return;
  setControl(to); g.control = to; onCourt(); if (to !== was) say(`${NAME[to]} control`, '', 1000);
}

// ---------- Keys, mouse, title ----------
addEventListener('pointermove', e => { mouse = { x: e.clientX / innerWidth * 2 - 1, y: 1 - e.clientY / innerHeight * 2 }; });
const held = new Set(); let push = 0;
addEventListener('pointerdown', e => held.add(e.button)); addEventListener('pointerup', e => held.delete(e.button)); addEventListener('blur', () => held.clear());
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'm') { mute(!muted); return; }
  if (k === 'l') { $('#lag').hidden = !$('#lag').hidden; return; }
  if (k === 'escape') { if (!$('#setup').hidden) { if (busy) { busy = false; home(); } else home(); } else if (paused) onCourt(); else pause(); return; }
  if (!game || paused || game.state === 'over') return;
  if (k === 'tab') { e.preventDefault(); swap(keep.control === 'head' ? 'eyes' : 'head'); }
  if (k === 'c' && keep.control === 'head') { head.recentre(); say('Re-centred', '', 600); }
  if (k === 'c' && keep.control === 'eyes') swap('eyes', true);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); } });
for (const r of document.querySelectorAll('[name=control]')) r.onchange = () => setControl(r.value);
for (const r of document.querySelectorAll('[name=level]')) { r.checked = r.value === keep.level; r.onchange = () => { keep.level = r.value; save(); }; }
$('#gain').value = keep.gain; $('#gain').oninput = e => { keep.gain = head.gain = leaning.gain = +e.target.value; save(); };
const ABOUT = {
  real: 'Real racket: the ball goes the way you swing, and it can hit the net or fly off the table. ',
  tactician: 'Tactician aims away from your paddle and wrong-foots you. ', spinner: 'Spinner bends, kicks and floats the ball. ', learner: 'Learner aims where you miss most, and pushes harder when you lead. ',
  random: 'A surprise every point: tiny or giant racket, turbo or moon ball, gusts, ghost or decoy balls.',
};
function about() { $('#about').textContent = [keep.shots, keep.brain, keep.twist].map(k => ABOUT[k] || '').join(''); }
for (const k of ['shots', 'brain']) { $('#' + k).value = keep[k]; $('#' + k).onchange = e => { keep[k] = e.target.value; save(); about(); bests(); e.target.blur(); }; }
const showRandom = () => $('#random').setAttribute('aria-pressed', keep.twist === 'random');
$('#random').onclick = () => { wake(); play.tick(); keep.twist = keep.twist === 'random' ? 'none' : 'random'; save(); showRandom(); about(); };
showRandom();
about();
// Opponent and mode are chosen separately. Start begins that pairing.
function choose(rival = keep.rival, how = keep.mode) {
  keep.rival = rival; keep.mode = how; save();
  for (const b of document.querySelectorAll('[data-rival]')) b.setAttribute('aria-pressed', b.dataset.rival === rival);
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === how);
  $('#random').disabled = how === 'game';      // Game stays the same every time, so scores compare fairly
  bests(); court.dress(rival);
}
const pick = (...p) => { wake(); play.tick(); choose(...p); };
// Hovering an opponent previews them, then the court goes back to the chosen one.
for (const b of document.querySelectorAll('[data-rival]')) { b.onclick = () => pick(b.dataset.rival); b.onpointerenter = b.onfocus = () => court.dress(b.dataset.rival); b.onpointerleave = b.onblur = () => court.dress(keep.rival); }
for (const b of document.querySelectorAll('[data-mode]')) b.onclick = () => pick(undefined, b.dataset.mode);
$('#start').onclick = () => start({ rival: keep.rival, ...(keep.mode === 'multi' ? { multi: true } : keep.mode === 'game' ? { practice: 20 } : {}) });
function bests() { for (const s of document.querySelectorAll('[data-best]')) { const b = keep.best[slot(s.dataset.best)]; s.textContent = b ? `Best ${b.got} of 20` : ''; } }
setControl(keep.control); choose();

// ---------- Your face as dots, so you can see it is tracking ----------
function drawFace(cv) {
  const x = cv.getContext('2d'), W = cv.width, H = cv.height; x.clearRect(0, 0, W, H);
  const here = face && now() - seenAt < 600; x.globalAlpha = here ? 1 : 0.25;
  if (!face) { x.strokeStyle = '#fff1d6'; x.lineWidth = W / 60; x.beginPath(); x.ellipse(W / 2, H / 2, W * 0.24, H * 0.38, 0, 0, 7); x.stroke(); return; }
  // Drawn around where you sat at the start, so leaning shows as movement.
  const p = face.pts, n = OUTLINE.length, near = leaning.zero === null ? face.f.fw : Math.exp(leaning.zero / 10), s = H * 0.38 / near;
  const cx = 1 - (head.zero ? 0.5 + head.zero.x * near / face.w : face.f.fx), cy = head.zero ? 0.5 + head.zero.y * near / face.h : face.f.fy;
  const X = i => W / 2 + (p[i * 2] - cx) * face.w * s * 1.7, Y = i => H / 2 + (p[i * 2 + 1] - cy) * face.h * s * 1.7;
  x.fillStyle = '#14244a'; x.strokeStyle = '#fff1d6'; x.lineWidth = W / 60; x.beginPath(); for (let i = 0; i < n; i++) x[i ? 'lineTo' : 'moveTo'](X(i), Y(i)); x.closePath(); x.fill(); x.stroke();
  x.fillStyle = '#fff1d6'; for (let i = n; i < p.length / 2 - 2; i++) { x.beginPath(); x.arc(X(i), Y(i), W / 90, 0, 7); x.fill(); }
  x.fillStyle = '#f0442e'; for (let i = p.length / 2 - 2; i < p.length / 2; i++) { x.beginPath(); x.arc(X(i), Y(i), W / 42, 0, 7); x.fill(); }
}

// ---------- Every frame ----------
const want = { x: 0, y: 0.27, z: 0 }, gazeAim = { spot: null }, headAim = { x: 0 }; let lean = 0;
function read(t) {
  const c = game?.control ?? keep.control, z = game?.paddle.z;
  want.z = c === 'mouse' ? push : leaning.at(t);
  if (c === 'head') { const h = head.at(t); if (h) { want.x = h.x; want.y = 0.27 + h.y * 0.3; lean = Math.max(-1, Math.min(1, h.x)); headAim.x = h.x; } return headAim; }
  lean = 0;
  if (c === 'eyes') { const e = eyes.at(t); if (e) { court.onPlane(e.x, e.y, want, z); gazeAim.spot = court.onTable(e.x, e.y); } return gazeAim; }
  court.onPlane(mouse.x, mouse.y, want, z); headAim.x = want.x; return headAim;
}
let last = now(), slow = 0, frameMs = 16, lagT = 0;
function frame() {
  requestAnimationFrame(frame);
  const t = now(), real = Math.min(0.1, (t - last) / 1000), dt = Math.min(0.034, real); last = t; frameMs += (real * 1000 - frameMs) * 0.05;
  if (frameMs > 23 && court.ratio > 1) { if (++slow > 90) { court.ratio = Math.max(1, court.ratio * 0.8); court.size(); slow = 0; } } else slow = 0;
  const pushing = (held.has(0) ? 1 : 0) - (held.has(2) ? 1 : 0); push += (pushing - push) * (1 - Math.exp(-dt * 12));
  const aim = read(t);
  if (game && !paused && game.control === 'head' && t - seenAt < 200 && (game.state === 'serve' || game.state === 'dead')) head.settleIn(dt);
  if (game && !paused && game.state !== 'over') {
    // If the camera loses you, the ball waits. No unfair misses.
    const gone = game.control !== 'mouse' && t - seenAt > 700;
    if (gone && !lost) { lost = true; say('Where did you go?', 'The ball is waiting. Come back into view.', 0); }
    if (!gone && lost) { lost = false; hold = 0.7; $('#say').className = ''; }
    if (!lost) { hold -= dt; if (hold <= 0) { for (let left = dt; left > 0; left -= 0.009) game?.step(Math.min(left, 0.009), want, aim); } else game.movePaddle(dt, want); }
  }
  const look = game ? game.ball : { x: keep.control === 'mouse' || !face ? mouse.x * 1.6 : lean * 1.6, y: 0.6 + mouse.y * 0.8, z: 3.4 };
  court.shift($('#title').hidden ? 0 : 0.2);
  court.draw(game, paused ? 0 : dt, t, lean, look);
  if (!faceUsed || !face) { faceUsed = true; if (!$('#setup').hidden && !$('#setupcard').hidden) drawFace($('#bigface')); else if (!$('#hud').hidden && !$('#face').hidden) drawFace($('#face')); }
  if (!$('#gaze').hidden) { const e = eyes.at(t); if (e) $('#gaze').style.transform = `translate(${(e.x + 1) / 2 * innerWidth}px, ${(1 - e.y) / 2 * innerHeight}px)`; }
  if (!$('#lag').hidden && t - lagT > 400) {
    lagT = t;
    $('#lag').textContent = keep.control === 'mouse' ? `Screen ${(1000 / frameMs).toFixed(0)} a second` : `Camera ${cam.fps.toFixed(0)} a second   Finding your face ${cam.ms.toFixed(0)} ms   Screen ${(1000 / frameMs).toFixed(0)} a second`;
  }
}
requestAnimationFrame(frame);
window.pingbonk = { get game() { return game; }, cam, head, eyes, court, want, start, home, setControl, get face() { return face; } };   // for the tests
