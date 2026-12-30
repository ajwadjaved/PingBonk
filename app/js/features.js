// Turns the 478 face points into the few numbers the game steers with.
const NOSE = [1, 4, 5, 195, 197];
export const OUTLINE = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];
export const DOTS = [70,105,107,336,334,300, 33,159,133,145, 362,386,263,374, 1,98,327, 61,13,291,14];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = a => Math.hypot(a[0], a[1], a[2]);

export function features(lm, w, h) {
  const p = i => [lm[i].x * w, lm[i].y * h, lm[i].z * w];
  const mean = ids => {
    const s = [0, 0, 0];
    for (const i of ids) { const q = p(i); s[0] += q[0]; s[1] += q[1]; s[2] += q[2]; }
    return s.map(v => v / ids.length);
  };
  const L = p(234), R = p(454);
  const fw = len(sub(R, L)) || 1;                    // 3D width, so turning does not shrink it
  const nose = mean(NOSE);
  const mid = [(L[0] + R[0]) / 2, (L[1] + R[1]) / 2, (L[2] + R[2]) / 2];
  const top = p(10), chin = p(152);
  const yaw = Math.atan2(R[2] - L[2], R[0] - L[0]);
  const pitch = Math.atan2(chin[2] - top[2], chin[1] - top[1]);

  // Each pupil, measured from the corners of its own eye.
  const eye = (a, b, up, lo, iris) => {
    const A = p(a), B = p(b), c = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    const ew = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    const ax = (B[0] - A[0]) / ew, ay = (B[1] - A[1]) / ew;
    const I = mean(iris), dx = I[0] - c[0], dy = I[1] - c[1];
    const U = p(up), D = p(lo);
    return { u: (dx * ax + dy * ay) / ew, v: (-dx * ay + dy * ax) / ew, open: Math.hypot(U[0] - D[0], U[1] - D[1]) / ew };
  };
  const a = eye(33, 133, 159, 145, [468, 469, 470, 471, 472]);
  const b = eye(362, 263, 386, 374, [473, 474, 475, 476, 477]);

  return {
    nx: nose[0], ny: nose[1], cx: w / 2, cy: h / 2, fw, yaw, pitch,
    fx: mid[0] / w, fy: mid[1] / h, size: fw / w,
    u: (a.u + b.u) / 2, v: (a.v + b.v) / 2, open: (a.open + b.open) / 2,
  };
}
