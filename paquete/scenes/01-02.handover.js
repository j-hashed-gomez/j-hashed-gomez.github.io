// The handover from 1986 to 2006 has its camera looking into the machine room while the
// packet still rides the path, which left the cube cut by the right edge of the picture.
// The engine moves the cube, and only the cube, back inside while the change lasts: once a
// frame, when both stages have had their say about the camera and it has been framed.
import { clamp, smooth } from '../core/math.js';

const RADIUS = 1.6; // half of what the glass spans, as seen
const MARGIN = 0.02; // of half the width, kept clear at either side
const SOFT = 0.25; // and over how much of it the cube is slowed down

// t is the time in the piece; the correction is nothing outside the change, and, with less
// movement, outside the walk to the switch of 2011, where the still camera left the cube
// half out on the left.
export const handoverWeight = (t, calm = false) => Math.max(smooth(17.6, 18.7, t) * (1 - smooth(19.8, 21.2, t)),
  calm ? smooth(53.8, 54.8, t) * (1 - smooth(58.4, 59.6, t)) : 0);

// How much of half the picture's height the header takes on a wide picture: the packet comes
// up under its buttons there.
function headerShare() {
  if (typeof document !== 'object' || innerHeight > innerWidth) return 0;
  const button = document.getElementById('btn-cv');
  return button ? (2 * button.getBoundingClientRect().bottom) / innerHeight : 0;
}

// `at` is where the cube would be in the world, and `camera` the one that will draw it, its
// view offset and zoom set. Returns what to add to `at` so that the whole cube is in the frame.
export function keepInFrame(camera, at, t, calm, head = headerShare()) {
  const weight = handoverWeight(t, calm);
  if (weight <= 0) return [0, 0, 0];
  camera.updateMatrixWorld();
  const m = camera.matrixWorldInverse.elements, lens = camera.projectionMatrix.elements;
  const seen = (k) => m[k] * at[0] + m[k + 4] * at[1] + m[k + 8] * at[2] + m[k + 12];
  const depth = -seen(2);
  if (depth <= 0) return [0, 0, 0];
  // how far to move along one axis of the picture to have the cube within it: it slows down
  // as it nears the edge instead of stopping dead against it
  const back = (axis, scale, shift) => {
    const half = depth / scale;
    // (away from the middle of the lens a ball is seen longer than it is)
    const stretch = Math.hypot(1, seen(axis) / depth);
    const room = Math.max(0, 1 - MARGIN - (RADIUS * stretch) / half);
    // (upwards there are the header's buttons to keep clear of, not just the edge)
    const up = axis === 1 ? Math.max(0, room - head) : room;
    const now = seen(axis) / half - shift;
    const limit = now > 0 ? up : room;
    const knee = Math.min(limit, SOFT);
    const over = Math.abs(now) - (limit - knee);
    if (over <= 0 || knee <= 0) return (clamp(now, -room, up) - now) * half * weight;
    return (Math.sign(now) * (limit - knee * Math.exp(-over / knee)) - now) * half * weight;
  };
  const x = back(0, lens[0], lens[8]);
  const y = back(1, lens[5], lens[9]);
  const own = camera.matrixWorld.elements;
  return [0, 1, 2].map((k) => own[k] * x + own[k + 4] * y);
}
