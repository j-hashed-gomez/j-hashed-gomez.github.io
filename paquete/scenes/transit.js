// The restrained version of a stage: its world's matter, the packet crossing it and the
// one thing you can do anywhere: open the packet and look at its layers.
// A stage built in full replaces its own file and keeps the same interface (see SCENES.txt).
import { makeForm } from '../core/form.js';
import { WORLDS } from './worlds.js';

export default function transit(name) {
  return function createScene(ctx) {
    const world = WORLDS[name];
    let form = null;
    return {
      look: world.look,
      cue: { id: 'open', hint: 'open', from: 2.6, auto: 6.2, hold: 5.5 },
      async load() {
        form = makeForm(ctx.anchor, world.motion, 100 + ctx.index);
        world.build(form, ctx);
        form.finish();
      },
      matter: () => form,
      // 0 = closed cube, 1 = layers floating apart.
      update(frame) {
        const d = frame.decision;
        if (!d) return { open: 0 };
        const since = frame.u - d.at;
        const hold = Math.min(this.cue.hold, ctx.dur - 4.2 - d.at);
        const k = Math.min(1, Math.max(0, since / 1.5)) * Math.min(1, Math.max(0, (hold + 1.2 - since) / 1.2));
        return { open: k * k * (3 - 2 * k) };
      },
      dispose() { form = null; },
    };
  };
}
