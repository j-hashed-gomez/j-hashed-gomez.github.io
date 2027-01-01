// The visitor's zoom. It is a lens, not a move of the camera: the picture the author composed
// is looked at more closely, about a point of it, so nothing is ever gone through and nothing
// outside the composed frame is ever shown. Pure but for its own state.
import { clamp, smooth } from './math.js';

// How close each scene stands being looked at (1 is the author's framing).
// 1986: closer than 2.5 the loading stripes are large enough to flash. 2006: the cartridges are plain from near, and closer than
// 2 its blinking lamps are large enough to flash. 2008, 2019:
// flat cardboard and debris. 2021: its lit plates flash when closer. 2011, 2016, 2022: cables, bytes and windows reward it. 2025: the
// towers are flat panels. 2026: the ring of the packet turns into a wall of light.
export const LIMITS = [2.5, 1.6, 2.4, 3, 3, 2.4, 1.8, 3, 2.2, 2.4];
// How far towards its edges each scene may be looked at (1 is all of it). The outer parts of
// 2016 (bare wall), 2019 (rock), 2021 (floor) and the end (black corners) hold nothing.
export const REACH = [1, 1, 1, 1, 0.75, 0.75, 0.75, 1, 1, 0.75];
export const reachAt = ({ i }) => REACH[i];
const SPRING = 11; // how fast it settles, 1/s

// What is allowed at an instant: a transition starting eases it back to 1.
export function limitAt({ i, from, to, mix }) {
  if (from === to) return LIMITS[i];
  return 1 + (LIMITS[from] - 1) * (1 - smooth(0, 0.18, mix));
}

// Screen points are -1..1 from the centre, y up.
export function createZoom() {
  let log = 0, speed = 0, target = 0;
  let centre = [0, 0]; // the point of the composed picture in the middle of the screen
  let screen = [0, 0], held = [0, 0]; // what stays under the pointer: this point of it, there
  let reach = 1;
  const within = (c, z) => c.map((v) => clamp(v, -(1 - 1 / z) * reach, (1 - 1 / z) * reach));
  const anchor = (at) => {
    const z = Math.exp(log);
    screen = at;
    held = at.map((s, n) => centre[n] + s / z);
  };
  const follow = () => {
    const z = Math.exp(log);
    centre = within(held.map((p, n) => p - screen[n] / z), z);
  };
  return {
    // factor > 1 comes closer; now: at once, for a pinch or a frozen instant
    by(factor, at = [0, 0], { limit = Math.max(...LIMITS), now = false } = {}) {
      anchor(at);
      target = clamp(target + Math.log(factor), 0, Math.log(limit));
      if (now) { log = target; speed = 0; follow(); }
    },
    set(level, at = [0, 0]) {
      log = target = Math.log(Math.max(1, level));
      speed = 0;
      centre = [0, 0];
      // zooming from the composed picture: the point stays where it is
      screen = at;
      held = [...at];
      follow();
    },
    pan(dx, dy) {
      const z = Math.exp(log);
      centre = within([centre[0] - dx / z, centre[1] - dy / z], z);
      anchor(screen);
    },
    reset() { target = 0; },
    reach(r) { reach = r; },
    step(dt, limit = Infinity, calm = false) {
      target = Math.min(target, Math.log(limit));
      const x = log - target;
      if (!x && !speed) return false;
      // critically damped: it leaves gently, arrives gently and never overshoots
      const y = speed + SPRING * x, decay = Math.exp(-SPRING * dt);
      log = target + (x + y * dt) * decay;
      speed = (speed - SPRING * y * dt) * decay;
      if (calm || (Math.abs(log - target) < 1e-3 && Math.abs(speed) < 1e-2)) { log = target; speed = 0; }
      follow();
      return true;
    },
    // the lens to draw with, never beyond the limit of the instant
    view(limit = Infinity) {
      const z = Math.max(1, Math.min(Math.exp(log), limit));
      const [x, y] = within(centre, z);
      return { z, x, y };
    },
    get level() { return Math.exp(log); },
    get wanted() { return Math.exp(target); },
  };
}

// Looks at a camera's picture through the lens. At 1 the projection is not touched.
export function applyLens(camera, { z, x, y }) {
  if (z === 1) return;
  const lens = camera.projectionMatrix.clone().set(z, 0, 0, -z * x, 0, z, 0, -z * y, 0, 0, 1, 0, 0, 0, 0, 1);
  camera.projectionMatrix.premultiply(lens);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
