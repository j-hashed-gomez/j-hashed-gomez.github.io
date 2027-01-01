// The picture and the words each have their own area. When words are on screen, the camera
// frames the subject (the cube, its open layers or the line) into what they leave free.
import { clamp, lerp } from './math.js';

// The free rectangle: beside the words on wide screens, above them on tall ones.
export function freeArea({ width, height, top, bottom, words, centred }) {
  const gap = 16;
  if (!centred && width > height * 1.05) {
    // words standing on the right leave the left side free
    const onRight = words.x + words.w / 2 > width / 2;
    const x = onRight ? gap / 2 : words.x + words.w + gap;
    return { x, y: top, w: (onRight ? words.x - gap : width - gap / 2) - x, h: bottom - top };
  }
  return { x: gap / 2, y: top, w: width - gap, h: Math.min(bottom, words.y - gap) - top };
}

// Zoom and pixel shift that put the box {x,y,w,h} inside the free area; k eases it in (0..1).
export function fit(box, free, width, height, k) {
  if (k <= 0 || free.w <= 0 || free.h <= 0) return { zoom: 1, dx: 0, dy: 0 };
  const wanted = clamp(Math.min(free.w / box.w, free.h / box.h), 0.05, 1);
  const zoom = lerp(1, wanted, k);
  // where the box centre lands after zooming about the middle of the screen
  const cx = width / 2 + (box.x + box.w / 2 - width / 2) * zoom;
  const cy = height / 2 + (box.y + box.h / 2 - height / 2) * zoom;
  // Stay where it is if it already fits; otherwise move just inside.
  const hw = (box.w * zoom) / 2, hh = (box.h * zoom) / 2;
  const gx = clamp(cx, free.x + Math.min(hw, free.w / 2), free.x + free.w - Math.min(hw, free.w / 2));
  const gy = clamp(cy, free.y + Math.min(hh, free.h / 2), free.y + free.h - Math.min(hh, free.h / 2));
  return { zoom, dx: (cx - gx) * k, dy: (cy - gy) * k };
}
