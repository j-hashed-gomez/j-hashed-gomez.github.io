// Where things stand on a wide picture, worked out in screen pixels and then put back into the
// world, so that the screen, the packet, the volume control and the words never meet. No THREE
// here, so it can be tested.
import { clamp } from '../core/math.js';

export const SCREEN_RATIO = 0.75; // the screen's height to its width
export const METER_RATIO = 40 / 176;
const GAP = 12;
const EDGE = 24; // the card's distance from the side

const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// The point of the plane at depth z that the camera of a shot shows at pixel (x, y), and how
// many pixels a unit measures there.
export function place(shot, fov, size, x, y, z) {
  const { width, height } = size;
  const f = norm(shot.aim.map((v, i) => v - shot.eye[i]));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const tan = Math.tan((fov * Math.PI) / 360);
  const a = ((x / width) * 2 - 1) * tan * (width / height), b = (1 - (y / height) * 2) * tan;
  const d = f.map((v, i) => v + r[i] * a + u[i] * b);
  const t = (z - shot.eye[2]) / d[2];
  return { at: shot.eye.map((v, i) => v + d[i] * t), unit: height / (2 * tan * t) };
}

// The places, in pixels, once the screen is up. `top` and `bottom` are what the header and the
// route leave free. Two shapes: with height, the control stands under the screen; on a phone on
// its side, to its left, where the card only comes once it has gone.
export function landscape({ width, height, top, bottom }) {
  const short = height <= 520;
  const card = short ? 20 + Math.min(360, width * 0.46) : EDGE + 8 + Math.min(400, width * 0.4);
  const r = clamp(height * 0.11, 36, 96); // the packet's glass, about its centre
  const meter = short ? clamp(width * 0.2, 130, 180) : clamp(width * 0.2, 180, 290);
  const hint = short ? 62 : 52; // the hint, and the strip of the title before it
  const under = short ? 0 : meter * METER_RATIO + GAP;
  const room = bottom - top - hint - under - GAP / 2;
  const w = Math.min(width * (short ? 0.4 : 0.44), room / SCREEN_RATIO, width - card - 2 * r - 3 * GAP);
  const h = w * SCREEN_RATIO;
  const x = clamp(width / 2, card + GAP + w / 2, width - 2 * r - 2 * GAP - w / 2);
  const y = top + GAP / 2 + (short ? (bottom - hint - top - GAP / 2) / 2 : h / 2);
  return {
    screen: { x, y, w, h },
    cube: { x: x + w / 2 + GAP + r, y: y - (short ? 0 : h * 0.12), r },
    meter: short
      ? { x: clamp(card / 2, meter / 2 + GAP, x - w / 2 - GAP - meter / 2), y, w: meter }
      : { x, y: y + h / 2 + GAP / 2 + (meter * METER_RATIO) / 2, w: meter },
    // something else to look at: the cassette that is playing, above where the card will be
    cassette: short
      ? { x: Math.min(card, x - w / 2) / 2, y: top + 44, w: 118 }
      : { x: (x - w / 2) / 2, y: top + Math.min(height * 0.2, 170), w: Math.min(width * 0.17, x - w / 2 - 50, 250) },
  };
}
