// Camera frames come straight here, never through the page, so drawing the game
// cannot hold them up. Only the newest frame is ever looked at.
let vision, feat, tracker = null, reader = null;
const abs = () => performance.timeOrigin + performance.now();

// The processor, not the graphics chip: it answers in a few ms, steadily, and leaves
// the graphics chip free to draw the game.
async function make() {
  const files = { wasmLoaderPath: new URL('../lib/vision_wasm_internal.js', self.location).href,
                  wasmBinaryPath: new URL('../lib/vision_wasm_internal.wasm', self.location).href };
  return vision.FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: new URL('../lib/face_landmarker.task', self.location).href, delegate: 'CPU' },
    runningMode: 'VIDEO', numFaces: 1,
    minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
}

let lastStamp = 0;
function look(t, frame) {
  const stamp = lastStamp = Math.max(lastStamp + 1, performance.now());
  return t.detectForVideo(frame, stamp);
}

async function run(readable) {
  reader = readable.getReader();
  const mine = reader;
  if (!tracker) {
    vision = await import('../lib/vision_bundle.mjs');
    feat = await import('./features.js');
    tracker = await make();
  }
  postMessage({ type: 'ready' });
  while (mine === reader) {
    const { value: frame, done } = await mine.read();
    if (done) break;
    const arrived = abs();
    const w = frame.displayWidth, h = frame.displayHeight;
    let cap = 0;
    try { const m = frame.metadata?.(); if (m?.captureTime) cap = performance.timeOrigin + m.captureTime; } catch { /* not offered */ }
    let res = null;
    try { res = look(tracker, frame); } catch (e) { postMessage({ type: 'oops', message: String(e) }); }
    frame.close();
    const lm = res?.faceLandmarks?.[0];
    const msg = { type: 'face', seen: !!lm, arrived, cap, ms: abs() - arrived, w, h };
    if (lm) {
      msg.f = feat.features(lm, w, h);
      const ids = [...feat.OUTLINE, ...feat.DOTS, 468, 473];
      msg.pts = new Float32Array(ids.length * 2);
      ids.forEach((id, i) => { msg.pts[i * 2] = 1 - lm[id].x; msg.pts[i * 2 + 1] = lm[id].y; });
    }
    postMessage(msg);
  }
}

onmessage = e => {
  if (e.data.type === 'start') run(e.data.readable).catch(err => postMessage({ type: 'fail', message: String(err?.stack || err) }));
  if (e.data.type === 'stop') { const r = reader; reader = null; r?.cancel().catch(() => {}); }
};
