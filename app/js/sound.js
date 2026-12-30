// Every sound is made on the spot, so there is nothing to load and nothing to wait for.
let ac, out, hiss;
export let muted = false;
export function wake() {
  if (ac) { ac.resume(); return; }
  ac = new AudioContext({ latencyHint: 'interactive' });
  out = ac.createGain(); out.gain.value = muted ? 0 : 0.8; out.connect(ac.destination);
  hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function mute(on) { muted = on; if (out) out.gain.value = on ? 0 : 0.8; }
const env = (g, t, a, peak, len) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + len); };
function tone(f, f2, len, vol, type = 'sine', at = 0, pan = 0) {
  if (!ac) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(), p = ac.createStereoPanner();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + len); env(g, t, 0.001, vol, len); p.pan.value = pan;
  o.connect(g).connect(p).connect(out); o.start(t); o.stop(t + len + 0.05);
}
function puff(freq, q, len, vol, attack = 0.001, pan = 0, at = 0) {
  if (!ac) return; const t = ac.currentTime + at, s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), p = ac.createStereoPanner();
  s.buffer = hiss; b.type = 'bandpass'; b.frequency.value = freq; b.Q.value = q; env(g, t, attack, vol, len); p.pan.value = pan;
  s.connect(b).connect(g).connect(p).connect(out); s.start(t, Math.random() * 0.4); s.stop(t + attack + len + 0.05);
}
const side = x => Math.max(-0.7, Math.min(0.7, x));
export const play = {
  hit: (x, power) => { tone(620 + power * 260, 380, 0.07, 0.5, 'triangle', 0, side(x)); puff(1500 + power * 1200, 1.2, 0.05, 0.6 + power * 0.4, 0.001, side(x)); if (power > 0.6) tone(170, 70, 0.14, 0.45); },
  foe: x => { tone(480, 330, 0.06, 0.22, 'triangle', 0, side(x)); puff(1200, 1.2, 0.04, 0.25, 0.001, side(x)); },
  bounce: (x, z) => { const v = z > 0 ? 0.3 : 0.17; tone(1250, 980, 0.045, v, 'sine', 0, side(x)); puff(2600, 2, 0.02, v * 0.7, 0.001, side(x)); },
  miss: () => { tone(250, 120, 0.25, 0.25, 'triangle'); },
  cheer: size => { for (let i = 0; i < 5; i++) puff(700 + i * 260, 1.2, 0.8 + size * 0.7, 0.05 + 0.05 * size, 0.12 + i * 0.02, (i - 2) * 0.3); for (let i = 0; i < 14 * size; i++) puff(1700 + Math.random() * 900, 1.5, 0.03, 0.13, 0.001, Math.random() * 1.4 - 0.7, 0.1 + Math.random() * (0.6 + size)); },
  // Polite tennis applause: a handful of people, each clapping at their own pace.
  clap: () => {
    for (let who = 0; who < 7; who++) {
      const pan = (who - 3) * 0.2, pitch = 1100 + Math.random() * 1100, gap = 0.17 + Math.random() * 0.07;
      for (let i = 0; i < 7; i++) puff(pitch, 1.4, 0.035, 0.2 * (1 - i / 9), 0.001, pan, 0.08 + Math.random() * 0.06 + i * gap);
    }
  },
  aww: () => { for (let i = 0; i < 4; i++) tone(300 - i * 24, 190 - i * 14, 0.6, 0.035, 'sawtooth', i * 0.02, (i - 1.5) * 0.4); },
  tick: () => tone(900, 900, 0.04, 0.12),
  ready: () => { tone(660, 660, 0.08, 0.16); tone(990, 990, 0.14, 0.16, 'sine', 0.09); },
};
