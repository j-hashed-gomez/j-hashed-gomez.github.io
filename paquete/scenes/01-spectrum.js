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

// Compositions: where the camera stands and looks, where the screen (its width, border and
// all), the packet and the volume control are. Scenes blend between them. Each is drawn for
// one shape of frame; a narrower one keeps its width and gains height (see `widen`).
// The camera does not move between them: stripes this strong would shimmer if it did.
const view = (of, eye, aim, fov, shots) => ({ of, ...Object.fromEntries(Object.entries(shots).map(([name, shot]) => [name, { eye, aim, fov, ...shot }])) });
const SHOTS = {
  // on a desktop and a phone held upright the card comes in below: nothing has to move for it
  wide: view(16 / 9, [0.5, 0.2, 10], [0.2, -0.15, -6], 42, {
    title: { screen: [2.7, -0.9, -30, 9], cube: [0.2, 0.7, 0], meter: [4.0, -2.3, 1.6, 3.4] },
    load: { screen: [-1.4, 1.0, -6, 8.8], cube: [4.2, 0.0, 1.6], meter: [4.0, -2.3, 1.6, 3.4] },
    card: { screen: [-1.4, 1.0, -6, 8.8], cube: [4.2, 0.0, 1.6], meter: [4.0, -2.3, 1.6, 3.4] },
  }),
  // a phone on its side: the words take much of the height, so things stand higher
  low: view(844 / 390, [0.5, 0.2, 10], [0.2, -0.15, -6], 42, {
    title: { screen: [2.7, -0.9, -30, 9], cube: [0.2, 1.1, 0], meter: [4.4, -1.4, 1.6, 3.6] },
    load: { screen: [-2.2, 0.3, -6, 9.8], cube: [4.8, 1.3, 1.6], meter: [4.6, -1.5, 1.6, 3.6] },
    card: { screen: [4.1, 1.6, -6, 9.0], cube: [7.5, -1.0, 1.0], meter: [4.6, -1.5, 1.6, 3.6] },
  }),
  tall: view(390 / 844, [0, 0.2, 14], [0, 0, -6], 52, {
    title: { screen: [0, -0.4, -30, 7], cube: [0, 0.3, 0], meter: [0, -3.8, 1, 3.8] },
    load: { screen: [0, -0.3, -3, 7.0], cube: [0, 3.7, 0], meter: [0, -3.8, 1, 3.8] },
    card: { screen: [0, -0.3, -3, 7.0], cube: [0, 3.7, 0], meter: [0, -3.8, 1, 3.8] },
  }),
};

// The vertical angle that keeps, in a frame narrower than the one drawn for, all of its width.
export const widen = (fov, of, aspect) => (aspect >= of ? fov : (Math.atan(Math.tan((fov * Math.PI) / 360) * (of / aspect)) * 360) / Math.PI);

const mixShot = (a, b, k) => Object.fromEntries(Object.keys(a).map((key) => [key, Array.isArray(a[key]) ? a[key].map((v, i) => lerp(v, b[key][i], k)) : lerp(a[key], b[key], k)]));

// The composition at second u.
export function composition(set, s, u) {
  // once the title has gone the machine's screen comes up out of the depth
  let shot = mixShot(set.title, set.load, ease((u - 2.6) / 2.6));
  // the packet is already on the right, clear of the side the card comes in on
  return mixShot(shot, set.card, ease((u - 11.2) / 2.4));
}

export default function createScene(ctx) {
  const { THREE, anchor, group } = ctx;
  const portrait = typeof innerWidth === 'number' && innerHeight > innerWidth;
  const setNow = () => SHOTS[portrait ? 'tall' : typeof innerHeight === 'number' && innerHeight < 520 ? 'low' : 'wide'];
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
  function direct(frame, shot, of, u) {
    const { camera, calm } = frame;
    // the camera stays put until the walls have given up their stripes
    const weight = 1 - smooth(LEAVE + 1.8, LEAVE + 3.8, u);
    const fov = widen(shot.fov, of, camera.aspect);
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
    const tan = Math.tan((fov * Math.PI) / 360);
    rig.rotateY(-Math.atan(engine.x * tan * camera.aspect));
    rig.rotateX(Math.atan(engine.y * tan));
    camera.position.lerp(rig.position, weight);
    camera.quaternion.copy(plain.quaternion).slerp(rig.quaternion, weight).multiply(glance);
    camera.fov = lerp(camera.fov, fov, weight);
    camera.updateProjectionMatrix();
  }

  return {
    look,
    style: 2,
    ownTape: true,
    cue: {
      // strict: nothing is recorded before the control it moves can be seen
      id: 'volume', hint: 'volume', from: HINT_FROM, auto: AUTO, quiet: true, strict: true,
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
      const set = setNow();
      const shot = composition(set, s, u);
      direct(frame, shot, set.of, u);

      const leaving = u - LEAVE;
      // on the second try the wheel is where it should be
      const level = s.attempt ? lerp(s.level, AUTO_LEVEL, smooth(s.plan.rewind, s.plan.rewind + 0.6, u)) : s.level;
      // the walls suffer a bad volume once it is set; while the wheel turns they hold still
      const set_ = s.plan ? smooth(s.plan.at, s.plan.at + 0.6, u) : 0;
      const weak = set_ * clamp((42 - level) / 34), loud = set_ * clamp((level - 78) / 22);
      const pace = calm ? 0.1 : 1;
      const U = art.tunnel.uniforms;
      U.uRoll.value = Math.min(u, HOLD) * SPEED.pilot * pace;
      // the data moves a pixel at a time; in the calm version it stays where it ends
      U.uDrift.value = (calm ? HOLD : s.drift) * SPEED.data;
      // calm: no reading head runs down the tube; it dims, the signal changes, and it returns
      U.uFront.value = calm ? Math.round(s.front) : s.front;
      const dip = calm ? 0.12 + 0.88 * Math.abs(2 * s.front - 1) ** 0.7 : 1;
      // the tape starts to play: the tone runs in from the far end (calm: it is simply there)
      U.uArrive.value = calm ? 1 : clamp((u - 0.3) / 1.6);
      U.uDrop.value = weak * 0.55;
      U.uTear.value = (calm ? 0.3 : 0.7) * loud;
      // the signal goes quiet behind the machine's report
      // calm: the stripes are low by the time the camera starts to travel across them
      const hush = calm ? 1 - 0.6 * smooth(LEAVE - 1.2, LEAVE, u) : 1;
      // the walls follow the wheel, and settle down behind the screen and the card
      const settle = smooth(10.6, 12.4, u);
      const wheel = 1 - set_ * 0.28 * (1 - clamp(level / AUTO_LEVEL));
      U.uGain.value = lerp((1 - weak * 0.62) * wheel, 0.05, s.error) * dip * hush * (1 - 0.45 * settle) * (calm ? smooth(0.3, 2, u) * 0.8 + 0.2 : 1);
      U.uCard.value = smooth(11.2, 12.4, u) * (1 - smooth(LEAVE, LEAVE + 0.6, u));
      U.uT.value = Math.max(0, leaving);
      U.uCalm.value = calm ? 1 : 0;
      art.tunnel.mesh.visible = leaving <= 0;
      art.tunnel.blocks.visible = leaving > 0 && leaving < 5;

      const S = art.screen.mesh;
      // switched off like a tube: to a line, then to nothing (calm: it only fades)
      const flat = calm ? 0 : smooth(0, 0.35, leaving), shut = calm ? 0 : smooth(0.35, 0.65, leaving);
      S.visible = leaving < 0.65;
      const [sx, sy, sz, sw] = shot.screen;
      S.position.set(sx, sy, sz);
      S.scale.set(sw * (1 - shut), sw * lerp(1, 0.012, flat), sw * (1 - flat));
      const SU = art.screen.uniforms;
      SU.uGain.value = s.phase === 'error' ? lerp(0.25, 0.82, s.error) : 1;
      // the border: white while the tape is not being read, the pilot, then the data
      // while the screen is still on its way up it stays white: moving stripes would shimmer
      SU.uMode.value = u < 5.2 || (s.attempt && u < s.plan.rewind + 1.2) || s.phase === 'error' || s.phase === 'rewind' || s.phase === 'done' ? 2 : s.phase === 'data' ? 1 : 0;
      SU.uRoll.value = U.uRoll.value;
      SU.uDrift.value = U.uDrift.value * 2;
      art.screen.uniforms.uOff.value = calm ? 0 : smooth(0.1, 0.35, leaving);
      // the far screen comes out of the dark as the tape starts to play
      art.screen.uniforms.uAlpha.value = (s.plan ? 1 : smooth(2.6, 3.8, u)) * (calm ? 1 - smooth(0, 0.65, leaving) : 1);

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

      // only once the screen is off does the packet come back to the middle
      const back = 1 - smooth(LEAVE + 0.5, LEAVE + 1.6, u);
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
