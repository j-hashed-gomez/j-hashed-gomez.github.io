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

// The line drawn at the end: forty years laid out in a plane facing the last shot,
// sweeping from 1986 to the arrival so that it fills the frame. Tall on tall screens.
const LINE = [[-400, -40], [-355, 75], [-300, 95], [-258, 5], [-215, -88], [-158, -72], [-115, 28], [-78, 86], [-42, 22], [0, 0]];
export function journeyPoint(s, vertical = false) {
  const n = LINE.length - 1;
  const c = clamp(s, 0, n);
  const i = Math.min(n - 1, Math.floor(c));
  const k = c - i;
  const p = (j) => LINE[clamp(j, 0, n)];
  const [a, b, d, e] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
  const [x, y] = [0, 1].map((m) => 0.5 * (2 * b[m] + (d[m] - a[m]) * k + (2 * a[m] - 5 * b[m] + 4 * d[m] - e[m]) * k * k +
    (3 * b[m] - a[m] - 3 * d[m] + e[m]) * k * k * k));
  const o = ANCHORS[n];
  // turned a quarter for tall screens: the arrival at the top, 1986 at the bottom
  return vertical ? [o[0] + y * 0.8, o[1] + x, o[2]] : [o[0] + x, o[1] + y * 0.7, o[2]];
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

// Shots, per stage: [seconds into it, azimuth, elevation, distance, x, y]. x and y place the
// cube on screen (-1..1 from the centre). SCRIPT.txt describes each one.
export const SHOTS = [
  // (stage 1 directs its own camera; a drifting frame offset here would move its stripes)
  [[0, 0.34, 0.14, 7.6, 0, 0], [5.6, 0.14, 0.08, 8.4, 0, 0], [8.6, -0.06, 0.04, 3.7, 0, 0], [10.6, -0.12, 0.03, 4.0, 0, 0], [13.6, 0.04, 0.0, 9.2, 0, 0], [15.4, 0.02, 0.0, 9.6, 0, 0]],
  [[1.6, -0.55, -0.26, 9.0, -0.36, -0.12], [5, -0.34, -0.22, 8.2, -0.1, -0.08], [8.6, -0.3, -0.1, 9.0, 0.34, 0.0], [13.4, -0.14, -0.04, 8.6, 0.34, 0.0]],
  [[1.6, 0.3, 0.56, 31, 0.3, -0.22], [5.2, 0.2, 0.48, 26, 0.3, -0.18], [8.4, -0.08, 0.28, 8.8, 0.34, 0.02], [13.4, -0.18, 0.24, 8.4, 0.34, 0.02]],
  [[1.6, 0.0, 0.02, 15, 0, 0], [3.6, 0.0, 0.02, 13, 0, 0], [6.4, -0.04, 0.03, 4.1, -0.32, 0.02], [9.2, 0.24, 0.08, 9.2, 0.34, 0.0], [13.4, 0.3, 0.1, 9.4, 0.34, 0.0]],
  [[1.6, 0.5, 0.02, 10.5, 0, -0.1], [8.4, 0.14, 0.08, 10, 0, -0.1], [11, 0.02, -0.26, 8.4, 0.34, -0.05], [14.4, -0.08, -0.22, 8.8, 0.34, -0.05]],
  [[1.6, 0.05, -0.1, 30, 0, -0.56], [7.4, 0.02, -0.13, 27, 0, -0.56], [10.4, -0.06, -0.2, 8.6, -0.34, -0.1], [13.6, -0.08, -0.14, 9.2, 0.34, 0], [18.4, -0.12, -0.05, 9.4, 0.34, 0]],
  [[1.6, -0.44, 0.62, 14.5, 0, -0.05], [4.4, -0.3, 0.42, 9.4, -0.3, 0], [8, 0.04, 0.18, 8.6, 0.34, 0], [12.4, 0.16, 0.12, 8.8, 0.34, 0], [15.2, 0.26, 0.05, 18, 0, 0.12]],
  [[1.6, 0.34, 0.22, 30, 0.34, 0.14], [6.4, 0.16, 0.28, 22, 0.34, 0.12], [9.4, -0.16, 0.2, 9, 0.34, 0.02], [14.4, -0.26, 0.2, 9.4, 0.34, 0.02]],
  [[1.6, -0.34, 0.52, 17, 0, 0], [4.6, -0.26, 0.3, 5.2, -0.32, 0], [7.4, -0.08, 0.28, 10.4, 0.34, 0.02], [11.4, 0.06, 0.28, 11, 0.34, 0.02]],
  [[1.6, 0.0, 0.0, 9.5, 0, 0], [4, 0.0, 0.0, 17, 0.36, -0.1], [8, 0.0, 0.0, 24, 0.4, -0.15], [21, 0.0, 0.0, 24, 0.4, -0.15]],
];
const channels = [0, 1, 2, 3, 4].map((c) => {
  const pts = [];
  SHOTS.forEach((list, i) => list.forEach((key) => pts.push([STARTS[i] + key[0], key[c + 1]])));
  return monotone(pts);
});

// How far the final shot has pulled out to see the whole journey (0..1).
export const revealAt = (t) => smooth(STARTS[9] + 3, STARTS[9] + 11, t);

export function shotAt(t, { calm = false, portrait = false, vertical = portrait, aspect = 1.6 } = {}) {
  const at = locate(t);
  const bump = Math.sin(Math.PI * at.mix) ** 2;
  let [az, el, dist, x, y] = channels.map((f) => f(t));
  const amount = calm ? 0.3 : 1;
  az *= amount * (portrait ? 0.6 : 1);
  el = lerp(0.1, el, amount);
  if (calm) dist = clamp(dist, 7, 12);
  dist += calm ? 0 : bump * 1.5;
  let fov = 40 + (calm ? 0 : bump * 9);
  if (calm) { x *= 0.5; y *= 0.5; }
  if (portrait) {
    fov += 12;
    dist *= 1 + clamp(0.75 - aspect) * (dist > 6 ? 0.8 : 1.6);
    x *= 0.12;
    y = y * 0.6 + 0.08;
  }
  let target = pointAt(stageCoord(t));
  const w = revealAt(t);
  if (w > 0) {
    // Pull straight back until the whole line, which faces the camera, fills the frame.
    const half = Math.tan((fov * Math.PI) / 360);
    const o = ANCHORS[9];
    const centre = vertical ? [o[0], o[1] - 200, o[2]] : [o[0] - 200, o[1], o[2]];
    const far = vertical ? Math.max(222 / half, 105 / (half * aspect)) : Math.max(232 / (half * aspect), 135 / half);
    const near = dist;
    dist = near * Math.pow(far / near, w);
    // Move the aim in step with the distance, so the subject never leaves the frame.
    const k = clamp((dist - near) / (far - near));
    target = target.map((v, n) => lerp(v, centre[n], k));
    az = lerp(az, 0, w);
    el = lerp(el, 0, w);
    x *= 1 - w;
    y *= 1 - w;
  }
  const position = [
    target[0] + Math.sin(az) * Math.cos(el) * dist,
    target[1] + Math.sin(el) * dist,
    target[2] + Math.cos(az) * Math.cos(el) * dist,
  ];
  return { position, target, fov, dist, x, y, roll: calm ? 0 : bump * 0.05 * (at.from % 2 ? -1 : 1) * (1 - w) };
}
