// Stage 1, 1986: you are sound. The packet rides inside a cathode tube whose walls are the
// loading stripes, built cell by cell from the real tape signal of the request. The one thing
// to do is set the cassette's volume: wrong, and the machine says so, the tape is rewound and
// it loads again. Everything drawn here is a function of the frame.
import { makeForm } from '../core/form.js';
import { pointAt, stageCoord, shotAt } from '../core/path.js';
import { clamp, lerp, smooth, ease } from '../core/math.js';
import { HINT_FROM, METER_FROM, AUTO, AUTO_LEVEL, HOLD, stateAt, sweep } from './01-spectrum.tape.js';
import { createArt, pixelForm, SPEED } from './01-spectrum.art.js';
import { createSound } from './01-spectrum.sound.js';

const look = { bg: '000000', haze: '05030a', key: 'ffffff', rim: '5a7890', accent: '3fe8ff', density: 0.03 };
const LEAVE = 15.4; // the pixels start to go

// Compositions: where the camera stands and looks, where the screen, the packet and the
// volume control are. Scenes blend between them.
const SHOTS = {
  wide: {
    title: { eye: [0.9, 0.5, 11.4], aim: [0, -1.0, -6], fov: 46, screen: [2.7, -0.9, -30, 8], cube: [0, 0, 0], meter: [0, -2.35, 1, 4.6] },
    ready: { eye: [0, 0.3, 9.4], aim: [0, -0.7, -5], fov: 43, screen: [2.0, -0.6, -22, 7], cube: [0, 0.15, 0], meter: [0, -2.05, 1, 4.6] },
    load: { eye: [0.5, 0.2, 10], aim: [0.2, -0.15, -6], fov: 42, screen: [-1.4, 0.15, -6, 8.4], cube: [4.2, -0.5, 1.6], meter: [4.0, -2.3, 1.6, 3.4] },
    card: { eye: [-0.3, 0.2, 10.6], aim: [-0.5, -0.1, -6], fov: 43, screen: [0.7, 0.7, -6, 7.8], cube: [4.7, -1.4, 1.0], meter: [4.0, -2.3, 1.6, 3.4] },
    error: { eye: [0, 0.1, 10], aim: [0, 0, -6], fov: 42, screen: [-1.7, 0.1, -2, 8.8], cube: [5.1, 1.3, 0.5], meter: [4.0, -1.5, 1.2, 3.2] },
  },
  tall: {
    title: { eye: [0.4, 0.5, 14], aim: [0, -1.4, -6], fov: 54, screen: [0, -0.4, -30, 6], cube: [0, 0.3, 0], meter: [0, -2.4, 1, 3.6] },
    ready: { eye: [0, 0.3, 13], aim: [0, -0.5, -5], fov: 52, screen: [0, -0.4, -22, 6], cube: [0, 0.3, 0], meter: [0, -2.2, 1, 3.8] },
    load: { eye: [0, 0.2, 14], aim: [0, 0, -6], fov: 52, screen: [0, -0.7, -3, 6], cube: [0, 3.3, 0], meter: [0, -4.4, 1, 3.8] },
    card: { eye: [0, 0.2, 15], aim: [0, -0.8, -6], fov: 52, screen: [0, 0.4, -3, 6], cube: [0, 4.1, 0], meter: [0, -4.4, 1, 3.8] },
    error: { eye: [0, 0.2, 13.5], aim: [0, 0, -6], fov: 52, screen: [0, -0.6, -1, 6], cube: [0, 3.5, 0], meter: [0, -4.4, 1, 3.8] },
  },
};

const mixShot = (a, b, k) => Object.fromEntries(Object.keys(a).map((key) => [key, Array.isArray(a[key]) ? a[key].map((v, i) => lerp(v, b[key][i], k)) : lerp(a[key], b[key], k)]));

// The composition at second u.
export function composition(set, s, u) {
  const p = s.plan;
  let shot = mixShot(set.title, set.ready, ease((u - 1) / (METER_FROM - 1)));
  if (p) {
    shot = mixShot(shot, set.load, ease((u - p.first.sync) / 2.4));
    if (!p.ok) {
      const gone = ease((u - p.fail + 0.05) / 0.6) * (1 - ease((u - p.rewind - 0.1) / 1.0));
      shot = mixShot(shot, set.error, gone);
    }
  }
  // the packet is already on the right, clear of the side the card comes in on
  return mixShot(shot, set.card, ease((u - 11.2) / 2.4));
}

export default function createScene(ctx) {
  const { THREE, anchor, group } = ctx;
  const portrait = typeof innerWidth === 'number' && innerHeight > innerWidth;
  const set = SHOTS[portrait ? 'tall' : 'wide'];
  let art = null;
  let sound = null;
  let form = null;
  let now = { u: 0, state: null };

  const eye = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const rig = new THREE.PerspectiveCamera();
  const plain = new THREE.PerspectiveCamera();
  const glance = new THREE.Quaternion();

  // This scene's camera, handed back to the engine's path before the transition.
  function direct(frame, shot, u) {
    const { camera, calm } = frame;
    const weight = 1 - smooth(13.8, LEAVE + 0.8, u);
    if (weight <= 0) return;
    const engine = shotAt(frame.t, { calm, portrait, aspect: camera.aspect });
    plain.position.fromArray(engine.position);
    plain.lookAt(...engine.target);
    glance.copy(plain.quaternion).invert().multiply(camera.quaternion);
    eye.set(shot.eye[0] + anchor[0], shot.eye[1] + anchor[1], shot.eye[2] + anchor[2]);
    aim.set(shot.aim[0] + anchor[0], shot.aim[1] + anchor[1], shot.aim[2] + anchor[2]);
    rig.position.copy(eye);
    rig.lookAt(aim);
    // the engine offsets the frame to place the packet; turn back so that the aim is centred
    const tan = Math.tan((shot.fov * Math.PI) / 360);
    rig.rotateY(-Math.atan(engine.x * tan * camera.aspect));
    rig.rotateX(Math.atan(engine.y * tan));
    camera.position.lerp(rig.position, weight);
    camera.quaternion.copy(plain.quaternion).slerp(rig.quaternion, weight).multiply(glance);
    camera.fov = lerp(camera.fov, shot.fov, weight);
    camera.updateProjectionMatrix();
  }

  return {
    look,
    style: 2,
    ownTape: true,
    cue: {
      id: 'volume', hint: 'volume', from: HINT_FROM, auto: AUTO, quiet: true,
      // what a click records: where the wheel is at this moment
      get value() { return sweep(now.u); },
    },

    async load() {
      art = createArt(THREE, { portrait });
      group.add(...art.objects);
      form = pixelForm(makeForm(anchor, 'none', 100 + ctx.index), portrait).finish();
      sound = createSound();
    },

    matter: () => form,

    update(frame) {
      const { t, u, calm, camera } = frame;
      const decided = frame.decision && frame.decision.by === 'auto' ? { ...frame.decision, value: AUTO_LEVEL } : frame.decision;
      const s = stateAt(u, decided, ctx.dur);
      now = { u, state: s };
      const shot = composition(set, s, u);
      direct(frame, shot, u);

      const leaving = u - LEAVE;
      // on the second try the wheel is where it should be
      const level = s.attempt ? lerp(s.level, AUTO_LEVEL, smooth(s.plan.rewind, s.plan.rewind + 0.6, u)) : s.level;
      const weak = clamp((42 - level) / 34), loud = clamp((level - 78) / 22);
      const pace = calm ? 0.1 : 1;
      const U = art.tunnel.uniforms;
      U.uRoll.value = Math.min(u, HOLD) * SPEED.pilot * pace;
      // the data moves a pixel at a time; in the calm version it stays where it ends
      U.uDrift.value = (calm ? HOLD : s.drift) * SPEED.data;
      // calm: no reading head runs down the tube; it dims, the signal changes, and it returns
      U.uFront.value = calm ? Math.round(s.front) : s.front;
      const dip = calm ? 0.12 + 0.88 * Math.abs(2 * s.front - 1) ** 0.7 : 1;
      U.uAmp.value = 0.08 + 0.64 * (level / 100);
      art.tunnel.flat((frame.quality ?? 2) === 0);
      U.uDrop.value = weak * 0.55;
      U.uTear.value = (calm ? 0.3 : 0.7) * loud;
      // the signal goes quiet behind the machine's report
      // calm: the stripes are low by the time the camera starts to travel across them
      const hush = calm ? 1 - 0.6 * smooth(LEAVE - 1.2, LEAVE, u) : 1;
      U.uGain.value = lerp(1 - weak * 0.62, 0.05, s.error) * dip * hush;
      U.uT.value = Math.max(0, leaving);
      U.uCalm.value = calm ? 1 : 0;
      art.tunnel.mesh.visible = leaving < 4.9;

      const S = art.screen.mesh;
      // switched off like a tube: to a line, then to nothing (calm: it only fades)
      const flat = calm ? 0 : smooth(0, 0.35, leaving), shut = calm ? 0 : smooth(0.35, 0.65, leaving);
      S.visible = leaving < 0.65;
      const [sx, sy, sz, sw] = shot.screen;
      S.position.set(sx, sy, sz);
      S.scale.set(sw * (1 - shut), sw * lerp(1, 0.012, flat), sw * (1 - flat));
      art.screen.uniforms.uGain.value = s.phase === 'error' ? lerp(0.25, 0.82, s.error) : 1;
      art.screen.uniforms.uOff.value = calm ? 0 : smooth(0.1, 0.35, leaving);
      // the far screen comes out of the dark as the tape starts to play
      art.screen.uniforms.uAlpha.value = (s.plan ? 1 : smooth(3.5, 6, u)) * (calm ? 1 - smooth(0, 0.65, leaving) : 1);

      const M = art.meter.mesh;
      const shown = smooth(METER_FROM - 0.2, METER_FROM + 0.5, u) * (s.plan?.ok ? 1 - smooth(s.plan.first.data + 1.6, s.plan.first.data + 2.3, u) : 1)
        * (s.plan && !s.plan.ok ? 1 - smooth(s.plan.second.data + 1.2, s.plan.second.data + 1.9, u) : 1) * (1 - smooth(11.6, 12.1, u));
      M.visible = shown > 0.01;
      const home = pointAt(stageCoord(t));
      const [mx, my, mz, mw] = shot.meter;
      M.position.set(mx + home[0] - anchor[0], my + home[1] - anchor[1], mz);
      M.quaternion.copy(camera.quaternion);
      M.scale.set(mw, mw, 1);
      art.meter.uniforms.uAlpha.value = shown;

      art.paint({ ...s, level: Math.round(level), counter: Math.min(u, HOLD) * 4 - (s.rewinding * 4 * (s.plan ? s.plan.rewind - s.plan.first.data : 0)) }, frame.lang);

      art.glass.mesh.visible = leaving < 2.4;
      art.glass.uniforms.uStrength.value = 1 - smooth(0.3, 2.4, leaving);
      art.glass.uniforms.uSize.value.set(Math.round((frame.height * camera.aspect)), frame.height);

      const back = 1 - smooth(LEAVE - 1, LEAVE, u);
      const cube = shot.cube.map((v) => v * back);
      U.uPacket.value.set(home[0] + cube[0], home[1] + cube[1], home[2] + cube[2]);
      return { open: 0, cube, matter: frame.mix > 0 };
    },

    sound(graph) { sound?.play(graph, now.u, now.state); },

    dispose() {
      art?.dispose();
      sound?.stop();
      art = form = sound = null;
    },
  };
}
