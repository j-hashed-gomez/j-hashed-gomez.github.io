// Stage 10, the arrival: seen from outside, the journey is one line of light, and the
// response unfolds from it. The closing action replaces "open the packet".
import transit from './transit.js';

const base = transit('line');

export default function createScene(ctx) {
  const scene = base(ctx);
  scene.cue = { id: 'unfold', hint: 'unfold', from: 8, auto: 11.5 };
  scene.update = (frame) => ({ open: 0, unfold: frame.decision ? Math.min(1, Math.max(0, (frame.u - frame.decision.at) / 1.4)) : 0 });
  return scene;
}
