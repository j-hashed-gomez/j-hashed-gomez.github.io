// One fixed path: where the packet is, and where the camera stands around it.
import { clamp, lerp, monotone, smooth } from './math.js';
import { STAGES, STARTS, TOTAL, OUT, IN, locate } from './timeline.js';

export const SPACING = 70;
const SIDE = [0, 9, -7, 6, -4, 0, 10, -8, 5, 0];
const LIFT = [0, -2, 1, 0, 2, 0, 3, -1, 1, 0];
export const ANCHORS = SIDE.map((x, i) => [x, LIFT[i], -SPACING * i]);

// Catmull-Rom through the anchors; s is a continuous stage coordinate (0..9).
export function pointAt(s) {
  const n = ANCHORS.length - 1;
  const c = clamp(s, 0, n);
  const i = Math.min(n - 1, Math.floor(c));
  const k = c - i;
  const p = (j) => ANCHORS[clamp(j, 0, n)];
  const [a, b, d, e] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
  const out = [0, 1, 2].map((x) => 0.5 * (2 * b[x] + (d[x] - a[x]) * k +
    (2 * a[x] - 5 * b[x] + 4 * d[x] - e[x]) * k * k + (3 * b[x] - a[x] - 3 * d[x] + e[x]) * k * k * k));
  if (s < 0) out[2] -= s * SPACING;
  return out;
}

// The line drawn at the end: the same path, swinging like a signal between eras.
export function journeyPoint(s) {
  const p = pointAt(s);
  const k = Math.min(8.999, Math.max(0, s));
  p[1] += Math.sin((k % 1) * Math.PI) ** 2 * Math.sin((k % 1) * Math.PI * 4) * 9 + Math.sin((k % 1) * Math.PI) * (Math.floor(k) % 2 ? -14 : 14);
  return p;
}

const travel = (() => {
  const pts = [[0, 0]];
  for (let i = 0; i < STAGES.length; i++) {
    const end = STARTS[i] + STAGES[i].dur;
    if (i > 0) pts.push([STARTS[i] + IN, i - 0.012]);
    if (i < STAGES.length - 1) pts.push([end - OUT, i + 0.022]);
  }
  pts.push([TOTAL, 9]);
  return monotone(pts);
})();
export const stageCoord = (t) => travel(t);

// Shots: [azimuth, elevation, distance, look height] at the start and end of each stage.
const SHOTS = [
  [[0.34, 0.12, 7.4, 0.0], [-0.12, 0.05, 8.6, 0.1]],
  [[-0.52, -0.06, 9.4, 0.5], [-0.2, 0.04, 8.4, 0.2]],
  [[0.3, 0.42, 9.2, -0.5], [-0.18, 0.3, 8.6, -0.3]],
  [[-0.06, 0.05, 8.2, 0.1], [0.28, 0.1, 9.0, 0.2]],
  [[0.5, 0.02, 9.6, 0.2], [0.12, 0.08, 8.6, 0.1]],
  [[0.04, -0.12, 11.5, 0.9], [-0.1, -0.05, 9.2, 0.7]],
  [[-0.4, 0.34, 9.4, -0.2], [0.14, 0.16, 8.8, 0.0]],
  [[0.34, 0.3, 10.4, -0.8], [-0.24, 0.22, 9.4, -0.6]],
  [[-0.34, 0.36, 9.8, -0.4], [0.06, 0.28, 10.6, -0.4]],
  [[0.0, 0.14, 9.0, 0.0], [0.0, 0.14, 9.0, 0.0]],
];
const channels = [0, 1, 2, 3].map((c) => {
  const pts = [];
  SHOTS.forEach(([a, b], i) => {
    pts.push([i ? STARTS[i] + IN : 0, a[c]]);
    pts.push([STARTS[i] + STAGES[i].dur - (i < 9 ? OUT : 0), b[c]]);
  });
  return monotone(pts);
});

// How far the final shot has pulled out to see the whole journey (0..1).
export const revealAt = (t) => smooth(STARTS[9] + 3, STARTS[9] + 11, t);

export function shotAt(t, { calm = false, portrait = false, aspect = 1.6 } = {}) {
  const at = locate(t);
  const bump = Math.sin(Math.PI * at.mix) ** 2;
  let [az, el, dist, lift] = channels.map((f) => f(t));
  const amount = calm ? 0.25 : 1;
  az *= amount * (portrait ? 0.6 : 1);
  el = lerp(0.12, el, amount);
  dist += calm ? 0 : bump * 2.6;
  let fov = 40 + (calm ? 0 : bump * 9);
  if (portrait) {
    fov += 12;
    dist *= 1 + clamp(0.75 - aspect) * 0.9;
  }
  let target = pointAt(stageCoord(t));
  target = [target[0], target[1] + lift * 0.6, target[2]];
  const w = revealAt(t);
  if (w > 0) {
    // Wide screens see the line from the side; tall ones from above, so it runs up the screen.
    const half = Math.tan((fov * Math.PI) / 360);
    const far = portrait ? 500 / half + 120 : Math.max(420 / (half * aspect), 420);
    // The line stays in the upper part of the picture, clear of the response panel.
    const centre = portrait ? [0, 0, -SPACING * 2.2] : [0, -far * half * 0.52, -SPACING * 4.5];
    const near = dist;
    dist = near * Math.pow(far / near, w);
    // Move the aim in step with the distance, so the subject never leaves the frame.
    const k = (dist - near) / (far - near);
    target = target.map((v, n) => lerp(v, centre[n], k));
    az = lerp(az, portrait ? 0.02 : 1.42, smooth(0, 0.8, w));
    el = lerp(el, portrait ? 1.42 : 0.16, smooth(0, 0.8, w));
  }
  const position = [
    target[0] + Math.sin(az) * Math.cos(el) * dist,
    target[1] + Math.sin(el) * dist,
    target[2] + Math.cos(az) * Math.cos(el) * dist,
  ];
  return { position, target, fov, dist, roll: calm ? 0 : bump * 0.05 * (at.from % 2 ? -1 : 1) * (1 - w) };
}
