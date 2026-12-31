// The base version of a stage: its world's matter, the packet crossing it and the one
// thing you can do in any of them: open the packet and see its headers come out.
import { makeForm } from '../core/form.js';
import { WORLDS } from './worlds.js';

// self: seconds into the stage at which it opens by itself (only some do).
// from: when the hint appears; hint: null keeps the scene quiet (the action still works).
// style: how the headers leave the body (0 above, 1 staircase, 2 drawers).
export default function transit(name, { self = Infinity, style = 0, from = 2.4, hint = 'open' } = {}) {
  return function createScene(ctx) {
    const world = WORLDS[name];
    let form = null;
    return {
      look: world.look,
      style,
      cue: { id: 'open', hint, from, auto: self, hold: 4.4 },
      async load() {
        form = makeForm(ctx.anchor, world.motion, 100 + ctx.index);
        world.build(form, ctx);
        form.finish();
      },
      matter: () => form,
      // 0 = closed cube, 1 = headers out.
      update(frame) {
        const d = frame.decision;
        if (!d) return { open: 0 };
        const since = frame.u - d.at;
        const hold = Math.min(this.cue.hold, ctx.dur - 4.2 - d.at);
        const k = Math.min(1, Math.max(0, since / 1.3)) * Math.min(1, Math.max(0, (hold + 1.1 - since) / 1.1));
        return { open: k * k * (3 - 2 * k) };
      },
      dispose() { form = null; },
    };
  };
}
