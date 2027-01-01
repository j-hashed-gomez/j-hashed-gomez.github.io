// The handover from 1986 to 2006 has its camera looking into the machine room while the
// packet still rides the path, which left the cube cut by the right edge of the picture.
// Both stages move the cube, and only the cube, back inside while the change lasts.
import { clamp, smooth } from '../core/math.js';

const RADIUS = 1.6; // half of what the glass spans, as seen
const MARGIN = 0.02; // of half the width, kept clear at either side

// t is the time in the piece; the correction is nothing outside the change.
export const handoverWeight = (t) => smooth(17.6, 18.7, t) * (1 - smooth(19.8, 21.2, t));

// `at` is where the cube would be in the world; shot is the engine's shift of the picture
// ({x, y} in half-widths and half-heights). Returns what to add to `at` so that the whole
// cube is in the frame.
export function keepInFrame(camera, at, shot, t) {
  const weight = handoverWeight(t);
  if (weight <= 0) return [0, 0, 0];
  camera.updateMatrixWorld();
  const m = camera.matrixWorldInverse.elements;
  const seen = (k) => m[k] * at[0] + m[k + 4] * at[1] + m[k + 8] * at[2] + m[k + 12];
  const depth = -seen(2);
  if (depth <= 0) return [0, 0, 0];
  const halfHeight = depth * Math.tan((camera.fov * Math.PI) / 360);
  // how far to move along one axis of the picture to have the cube within it
  const back = (offset, half, shift) => {
    const room = Math.max(0, 1 - MARGIN - RADIUS / half);
    const now = offset / half + shift;
    return (clamp(now, -room, room) - now) * half * weight;
  };
  const x = back(seen(0), halfHeight * camera.aspect, shot.x);
  const y = back(seen(1), halfHeight, shot.y);
  const own = camera.matrixWorld.elements;
  return [0, 1, 2].map((k) => own[k] * x + own[k + 4] * y);
}
