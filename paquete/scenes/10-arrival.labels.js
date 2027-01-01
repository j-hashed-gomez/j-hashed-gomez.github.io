// Stage 10: where each name along the line goes on screen. Pure: the same boxes and obstacles
// always give the same places.

const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

// items: [{ x, y, w, h, required }] anchors and sizes, the most important first.
// blocked: boxes no name may touch (words and controls). area: { x0, y0, x1, y1 }.
// Returns, for each item, { x, y, away } (top left corner, and how far from its anchor it
// went) or null. A required one is always placed, over another name if it comes to that.
export function place(items, blocked, area) {
  const taken = [];
  return items.map(({ x, y, w, h, required }) => {
    const box = (dx, dy) => ({
      x: Math.max(area.x0, Math.min(area.x1 - w, x + dx)),
      y: Math.max(area.y0, Math.min(area.y1 - h, y + dy)),
      w, h,
    });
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
    taken.push(best);
    const near = (v, a, b) => Math.max(a, Math.min(b, v));
    return { x: best.x, y: best.y, away: Math.hypot(near(x, best.x, best.x + w) - x, near(y, best.y, best.y + h) - y) };
  });
}
