// Stage 10: where each name along the line goes on screen. Pure: the same boxes and obstacles
// always give the same places.

const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

// items: [{ x, y, w, h, required }] anchors and sizes, the most important first.
// blocked: boxes no name may touch (words and controls). area: { x0, y0, x1, y1 }.
// Returns, for each item, { x, y, away } (top left corner, and how far from its anchor it
// went) or null. A required one is always placed, over another name if it comes to that.
// One with `beside` (the key of an earlier item) goes right next to that name and nowhere
// else, never over a name and as clear as it can of the boxes in `avoid`; `other` is a second
// shape it may take, { w, h }, and `turned` in the answer says it did.
export function place(items, blocked, area) {
  const taken = [];
  const named = new Map();
  return items.map(({ x, y, w, h, required, key, beside, avoid = [], other }) => {
    const box = (dx, dy, bw = w, bh = h) => ({
      x: Math.max(area.x0, Math.min(area.x1 - bw, x + dx)),
      y: Math.max(area.y0, Math.min(area.y1 - bh, y + dy)),
      w: bw, h: bh,
    });
    const found = (best) => {
      taken.push(best);
      if (key !== undefined) named.set(key, best);
      const near = (v, a, b) => Math.max(a, Math.min(b, v));
      return { x: best.x, y: best.y, away: Math.hypot(near(x, best.x, best.x + best.w) - x, near(y, best.y, best.y + best.h) - y) };
    };
    const own = named.get(beside);
    if (own) {
      // the space between two boxes
      const off = (a, o) => Math.hypot(Math.max(o.x - a.x - a.w, 0, a.x - o.x - o.w), Math.max(o.y - a.y - a.h, 0, a.y - o.y - o.h));
      const shapes = [{ w, h }, ...(other ? [other] : [])];
      let best = null, cost = Infinity, turned = false;
      for (const [shape, { w, h }] of shapes.entries()) for (const gap of [2, 6, 12, 20, 28]) {
        // all round it: slid along the top and the bottom, then along both sides
        const tries = [];
        for (const k of [0.5, 0.25, 0.75, 0, 1]) {
          const px = own.x - w + 6 + k * (own.w + w - 12), py = own.y - h + 4 + k * (own.h + h - 8);
          tries.push([px, own.y + own.h + gap], [px, own.y - h - gap], [own.x + own.w + gap, py], [own.x - w - gap, py]);
        }
        for (const [px, py] of tries) {
          const b = box(px - x, py - y, w, h);
          if ([own, ...blocked, ...taken].some((o) => overlap(b, o) > 0)) continue;
          // it must not read as another year's
          const mine = off(b, own);
          if ([...named].some(([k, o]) => String(k).startsWith('era-') && o !== own && off(b, o) < mine + 4)) continue;
          // off the other scenes first, then as close as can be
          const c = avoid.reduce((sum, o) => sum + overlap(b, o), 0) + gap * 40 + shape;
          if (c < cost) { best = b; cost = c; turned = shape > 0; }
        }
      }
      // with nowhere next to its year to stand it is left out rather than told of another
      return best ? { ...found(best), turned } : null;
    }
    if (beside !== undefined) return null;
    const tries = [[-w / 2, -h / 2], [-w / 2, 5], [-w / 2, -h - 5], [9, -h / 2], [-w - 9, -h / 2]];
    for (const r of [20, 36, 54, 76, 102, 132, 170]) {
      for (const [cx, cy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
        tries.push([cx * (r + w / 2) - w / 2, cy * (r + h / 2) - h / 2]);
      }
    }
    let best = null, cost = Infinity;
    for (const [dx, dy] of tries) {
      const b = box(dx, dy);
      if (blocked.some((o) => overlap(b, o) > 0)) continue;
      const over = taken.reduce((sum, o) => sum + overlap(b, o), 0);
      if (over < cost) { best = b; cost = over; }
      if (!over) break;
    }
    if (!best || (cost > 0 && !required)) {
      if (!required) return null;
      best ??= box(-w / 2, -h / 2);
    }
    return found(best);
  });
}
