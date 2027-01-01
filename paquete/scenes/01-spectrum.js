// Stage 1, 1986: you are sound. The packet rides inside a cathode tube whose walls are the
// loading stripes, built cell by cell from the real tape signal of the request. The one thing
// to do is set the cassette's volume: wrong, and the machine says so, the tape is rewound and
// it loads again. Everything drawn here is a function of the frame.
import { makeForm } from '../core/form.js';
import { pointAt, stageCoord, shotAt, ANCHORS } from '../core/path.js';
import { clamp, lerp, smooth, ease } from '../core/math.js';
import { HINT_FROM, METER_FROM, AUTO, AUTO_LEVEL, HOLD, stateAt, sweep, waveAt } from './01-spectrum.tape.js';
import { createArt, pixelForm, flight, homing, seat, SPEED, Z0, tube } from './01-spectrum.art.js';
import { place, landscape } from './01-spectrum.layout.js';
import { createSound } from './01-spectrum.sound.js';

const look = { bg: '000000', haze: '05030a', key: 'ffffff', rim: '5a7890', accent: '3fe8ff', density: 0.03 };
const LEAVE = 15.4; // the pixels start to go
const CARD = [11.5, 17]; // the card: whole for four seconds, from 12.3
const FIXED_AT = 6.45; // when a volume given in the address without a time is set
const WAVE = 190; // rings a second that a wave runs from the screen
// where the next stage rests, seen from here
const ROOM = ANCHORS[1].map((v, i) => v - ANCHORS[0][i]);

// Compositions: where the camera stands and looks, where the screen (its width, border and
// all), the packet (`size` of its full one) and the volume control are. Scenes blend between
// them. Each is drawn for one shape of frame; a narrower one keeps its width and gains height
// (see `widen`). The camera does not move between them: stripes this strong would shimmer if
// it did. With the screen up everything stands on one axis: packet, screen, control.
const view = (of, eye, aim, fov, shots) => ({ of, ...Object.fromEntries(Object.entries(shots).map(([name, shot]) => [name, { eye, aim, fov, ...shot }])) });
export const SHOTS = {
  wide: view(16 / 9, [0.5, 0.2, 10], [0.2, -0.15, -6], 42, {
    title: { screen: [0.2, -0.3, -14, 8.8], cube: [0.2, 0.7, 0], size: 1, meter: [0.34, -0.86, 1.6, 2.6] },
    load: { screen: [0.2, 0.85, -6, 6.2], cube: [0.34, 2.7, 1.6], size: 0.5, meter: [0.34, -0.86, 1.6, 2.6] },
  }),
  // landscape with little height (a short window)
  low: view(844 / 390, [0.5, 0.2, 10], [0.2, -0.15, -6], 42, {
    title: { screen: [0.2, -0.3, -14, 8.0], cube: [0.2, 0.9, 0], size: 1, meter: [0.34, -0.86, 1.6, 2.6] },
    load: { screen: [0.2, 0.85, -6, 5.9], cube: [0.34, 2.7, 1.6], size: 0.5, meter: [0.34, -0.86, 1.6, 2.6] },
  }),
  tall: view(390 / 844, [0, 0.2, 14], [0, 0, -6], 52, {
    title: { screen: [0, -0.3, -14, 7.0], cube: [0, 0.3, 0], size: 1, meter: [0, -3.3, 1, 3.8] },
    load: { screen: [0, -0.1, -3, 7.0], cube: [0, 3.98, 0], size: 1, meter: [0, -3.3, 1, 3.8] },
  }),
  // a small phone held upright: everything higher, the packet further off, so that the card
  // fits underneath
  squat: view(0.6, [0, 0.2, 14], [0, 0, -6], 52, {
    title: { screen: [0, 2.4, -14, 6.5], cube: [0, 0.3, 0], size: 1, meter: [0, -1.85, 1, 3.8] },
    load: { screen: [0, 1.2, -3, 6.3], cube: [0, 5.6, -5], size: 0.85, meter: [0, -1.85, 1, 3.8] },
  }),
};

// A phone on its side: the words reach up under the screen there, so the control stands to its
// left and the packet, small, to its right, the three on one line.
const across = (shot, cube, size) => ({ ...shot, screen: [shot.screen[0], 0.35, shot.screen[2], shot.screen[3]], cube, size, meter: [-3.75, 0.25, 1.6, 3.0] });
SHOTS.side = { ...SHOTS.low, title: across(SHOTS.low.title, SHOTS.low.title.cube, 1), load: across(SHOTS.low.load, [4.55, 0.25, 1.6], 0.55) };

// The vertical angle that keeps, in a frame narrower than the one drawn for, all of its width.
export const widen = (fov, of, aspect) => (aspect >= of ? fov : (Math.atan(Math.tan((fov * Math.PI) / 360) * (of / aspect)) * 360) / Math.PI);

const mixShot = (a, b, k) => Object.fromEntries(Object.keys(a).map((key) => [key, Array.isArray(a[key]) ? a[key].map((v, i) => lerp(v, b[key][i], k)) : lerp(a[key], b[key], k)]));

// The composition at second u: once the title has gone the machine's screen comes up out of the
// depth, and there it stays.
// The packet gets out of the way as the title leaves, and only then does the screen come up,
// so that the one never passes behind the other.
// In the calm version nothing slides: screen and packet are in their places from the start.
export function composition(set, u, calm = false) {
  if (calm) {
    const [x, y, z] = set.load.cube;
    return { ...set.load, cube: [x, set.beside ? y : Math.max(y, set.title.cube[1]), z] };
  }
  // (the screen is not there before the title goes: it opens where it is going to stay)
  const shot = mixShot(set.title, set.load, set.beside ? (u < 3.6 ? 0 : 1) : ease((u - 3.6) / 1.4));
  const k = ease((u - 3.3) / 0.8);
  return { ...shot, cube: set.title.cube.map((v, i) => lerp(v, set.load.cube[i], k)) };
}

export default function createScene(ctx) {
  const { THREE, anchor, group } = ctx;
  const portrait = typeof innerWidth === 'number' && innerHeight > innerWidth;
  const setNow = () => {
    const height = typeof innerHeight === 'number' ? innerHeight : 800;
    if (portrait) return SHOTS[height < 740 ? 'squat' : 'tall'];
    return SHOTS[height < 520 ? 'side' : height < 640 ? 'low' : 'wide'];
  };
  let art = null;
  let sound = null;
  let form = null;
  let now = { u: 0, state: null };

  // What the header and the route leave free.
  const free = (height) => {
    const node = (id) => (typeof document === 'object' ? document.getElementById(id) : null);
    const head = node('btn-cv')?.getBoundingClientRect().bottom, route = node('route')?.getBoundingClientRect().top;
    return { top: (head ?? 54) + 8, bottom: (route ?? height - 60) - 6 };
  };
  // A wide picture is laid out in pixels (see 01-spectrum.layout.js) and put back in the world.
  function framed(set, aspect) {
    if (portrait) return set;
    const height = typeof innerHeight === 'number' ? innerHeight : 800;
    const size = { width: height * aspect, height };
    const fov = widen(set.load.fov, set.of, aspect);
    const px = landscape({ ...size, ...free(height) });
    const at = ({ x, y }, z) => place(set.load, fov, size, x, y, z);
    const s = at(px.screen, -6), c = at(px.cube, 1.6), m = at(px.meter, 1.6);
    return {
      ...set, beside: true, px, size,
      load: { ...set.load, screen: [...s.at, px.screen.w / s.unit], cube: c.at, size: px.cube.r / (1.6 * c.unit), meter: [...m.at, px.meter.w / m.unit] },
    };
  }

  const eye = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const rig = new THREE.PerspectiveCamera();
  const plain = new THREE.PerspectiveCamera();
  const glance = new THREE.Quaternion();

  // This scene's camera, handed back to the engine's path before the transition.
  function direct(frame, shot, of, u) {
    const { camera, calm } = frame;
    // handed back to the engine once the next stage's machines are up
    const weight = 1 - smooth(ctx.dur, ctx.dur + 1.2, u);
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
      id: 'volume', hint: 'volume', from: HINT_FROM, fixedAt: FIXED_AT, auto: AUTO, quiet: true, strict: true,
      // what a click records: where the wheel is at this moment
      get value() { return sweep(now.u); },
    },

    async load() {
      art = createArt(THREE, { portrait, room: ROOM });
      group.add(...art.objects);
      // for the check that nothing on screen meets: it asks for what is drawn
      globalThis.spectrumProbe?.(art);
      form = pixelForm(makeForm(anchor, 'none', 100 + ctx.index), portrait).finish();
      sound = createSound();
    },

    matter: () => form,

    update(frame) {
      const { t, u, calm, camera } = frame;
      const decided = frame.decision && frame.decision.by === 'auto' ? { ...frame.decision, value: AUTO_LEVEL } : frame.decision;
      const s = stateAt(u, decided, ctx.dur);
      now = { u, state: s };
      const set = framed(setNow(), camera.aspect);
      let shot = composition(set, u, calm);
      const loadShot = shot;
      // leaving: after the blocks have set off, the camera follows them into the machine room
      // It goes no further than where the engine has it when the next stage takes the packet
      // (the end of this one), and looks from there into the room.
      // (calm: the same way in, begun with the first blocks and spread over much longer, so that
      // neither the room nor the packet is left far off and small)
      const follow = calm ? ease((u - LEAVE - 0.8) / 3.0) : ease((u - LEAVE - 1.4) / 1.4);
      if (follow > 0) {
        const arrive = shotAt(ctx.dur, { calm, portrait, aspect: camera.aspect });
        const eyeThere = arrive.position.map((v, i) => v - anchor[i]);
        const aimThere = [ROOM[0] - 0.5, ROOM[1] + 1.5, ROOM[2] - 10];
        shot = { ...shot, eye: shot.eye.map((v, i) => lerp(v, eyeThere[i], follow)), aim: shot.aim.map((v, i) => lerp(v, aimThere[i], follow)), fov: lerp(shot.fov, arrive.fov, follow) };
      }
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
      // the walls change by waves that come out of the screen; in the calm version all at once
      const wave = waveAt(u, s.plan);
      const cells = (byte) => (byte < 0 ? -1 : art.tunnel.starts[byte]);
      U.uSource.value = (Z0 - shot.screen[2]) / tube(portrait).deep;
      U.uFrom.value = cells(wave.from);
      U.uTo.value = cells(wave.to);
      U.uWave.value = calm ? 1000 : wave.since * WAVE;
      U.uPale.value = !calm && wave.hit ? 1 - smooth(0.5, 0.75, wave.since) : 0;
      U.uDrift.value = calm || wave.to < 0 ? 0 : Math.max(0, Math.min(u, HOLD) - (u - wave.since)) * SPEED.data;
      // the start of the load hits: a swell of light with the first wave
      const hit = !calm && wave.hit && s.phase !== 'error' ? 0.4 * smooth(0, 0.15, wave.since) * (1 - smooth(0.15, 1.1, wave.since)) : 0;
      U.uDrop.value = weak * 0.55;
      U.uTear.value = (calm ? 0.3 : 0.7) * loud;
      // the signal goes quiet behind the machine's report
      // calm: the stripes are low by the time the camera starts to travel across them
      // (and they come up lit again as they leave)
      const hush = calm ? 1 - 0.6 * smooth(LEAVE - 1.2, LEAVE, u) : 1;
      // the walls follow the wheel, and settle down behind the screen and the card
      const settle = smooth(10.6, 12.4, u);
      const wheel = 1 - set_ * 0.28 * (1 - clamp(level / AUTO_LEVEL));
      // while the wheel turns, the screen and the control are the brightest things there are:
      // the walls stand back until the load hits them
      const waiting = smooth(METER_FROM - 0.4, METER_FROM + 0.6, u) * (s.plan ? 1 - smooth(s.plan.first.data - 0.05, s.plan.first.data + 0.15, u) : 1);
      U.uGain.value = lerp((1 - weak * 0.62) * wheel, 0.05, s.error) * (1 - 0.55 * waiting) * hush * (1 - 0.45 * settle) * (1 + hit) * (1 + 0.25 * smooth(LEAVE, LEAVE + 0.6, u));
      U.uCard.value = smooth(11.2, 12.4, u) * (1 - smooth(LEAVE, LEAVE + 0.6, u));
      U.uT.value = Math.max(0, leaving);
      U.uCalm.value = calm ? 1 : 0;
      art.tunnel.mesh.visible = leaving <= 0;
      art.tunnel.blocks.visible = leaving > 0 && leaving < 3.2;
      art.tunnel.room.visible = leaving > 0 && leaving < 5.2;
      // what lies beyond the tube stays dark until the walls have begun to come away
      art.shutter.mesh.visible = leaving > 0 && leaving < 1.6;
      art.shutter.mesh.material.opacity = 1 - smooth(0.9, 1.6, leaving);

      // a good load: its first bytes leave the screen, each bit a pixel, and go into the walls
      flight(art.pixels, calm ? null : s.plan, u, shot.screen, portrait);

      const S = art.screen.mesh;
      // switched off like a tube: to a line, then to nothing (calm: it only fades)
      const flat = calm ? 0 : smooth(0, 0.35, leaving), shut = calm ? 0 : smooth(0.35, 0.65, leaving);
      S.visible = leaving < 0.65 && (!!s.plan || u >= 3.8);
      const [sx, sy, sz, sw] = shot.screen;
      S.position.set(sx, sy, sz);
      // and it comes on the same way, a line that opens
      const wide_ = calm || s.plan ? 1 : smooth(3.8, 4.1, u), high = calm || s.plan ? 1 : smooth(4.05, 4.4, u);
      S.scale.set(sw * (1 - shut) * wide_, sw * lerp(1, 0.012, flat) * lerp(0.012, 1, high), sw * (1 - flat) * high);
      const SU = art.screen.uniforms;
      SU.uGain.value = s.phase === 'error' ? lerp(0.25, 0.82, s.error) : 1;
      // the border: white while the tape is not being read, the pilot, then the data
      // while the screen is still on its way up it stays white: moving stripes would shimmer
      // loaded, the tape stops and its last stripes stay on the border
      SU.uMode.value = u < 5.2 || (s.attempt && u < s.plan.rewind + 1.2) || s.phase === 'error' || s.phase === 'rewind' ? 2 : s.phase === 'data' || s.phase === 'done' ? 1 : 0;
      SU.uRoll.value = U.uRoll.value;
      SU.uDrift.value = (calm ? HOLD : s.done ? (s.attempt ? s.plan.second : s.plan.first).end : s.drift) * SPEED.data * 2;
      art.screen.uniforms.uOff.value = calm ? 0 : smooth(0.1, 0.35, leaving);
      // the far screen comes out of the dark as the tape starts to play
      art.screen.uniforms.uAlpha.value = (s.plan ? 1 : smooth(3.8, 3.95, u)) * (calm ? 1 - smooth(0, 0.5, leaving) : 1);

      const M = art.meter.mesh;
      const shown = smooth(METER_FROM - 0.2, METER_FROM + 0.5, u) * (s.plan?.ok ? 1 - smooth(s.plan.first.data + 1.6, s.plan.first.data + 2.3, u) : 1)
        * (s.plan && !s.plan.ok ? 1 - smooth(s.plan.second.data + 1.2, s.plan.second.data + 1.9, u) : 1)
        // (on a phone on its side it stands where the card comes: gone before it does)
        * (1 - (portrait || innerHeight <= 520 ? smooth(10.9, 11.4, u) : smooth(11.6, 12.1, u)));
      M.visible = shown > 0.01;
      const home = pointAt(stageCoord(t));
      const [mx, my, mz, mw] = shot.meter;
      M.position.set(mx, my, mz);
      M.quaternion.copy(camera.quaternion);
      M.scale.set(mw, mw, 1);
      art.meter.uniforms.uAlpha.value = shown;

      art.paint({ ...s, close: camera.userData?.lens?.z > 1.5, level: Math.round(level), counter: Math.min(u, HOLD) * 4 - (s.rewinding * 4 * (s.plan ? s.plan.rewind - s.plan.first.data : 0)) }, frame.lang);

      art.glass.mesh.visible = leaving < 2.4;
      art.glass.uniforms.uStrength.value = 1 - smooth(0.3, 2.4, leaving);
      art.glass.uniforms.uSize.value.set(Math.round((frame.height * camera.aspect)), frame.height);

      // The packet, as an offset from where the engine rests it. With the screen up it is where
      // the layout puts it; leaving, it crosses to the middle, small, while the room appears,
      // and at the end goes to where the next stage will take it.
      const taken = pointAt(stageCoord(ctx.dur));
      let cube = shot.cube.map((v) => v);
      let scale = shot.size;
      // (the title's place is an offset from the packet's rest; the laid out one is a place)
      if (set.beside) {
        // (with less motion it does not travel: it is beside the screen once there is one)
        const k = calm ? Number(!!s.plan || u >= 3.8) : ease((u - 3.3) / 0.8);
        cube = loadShot.cube.map((v, i) => v + anchor[i] - home[i]);
        if (leaving <= 0) cube = set.title.cube.map((v, i) => lerp(v, set.load.cube[i] + anchor[i] - home[i], k));
        if (calm && !k) scale = set.title.size;
      }
      if (leaving > 0 && !calm) {
        const H = typeof innerHeight === 'number' ? innerHeight : 800, size = { width: H * camera.aspect, height: H };
        const fov = widen(shot.fov, set.of, camera.aspect);
        // (a fixed way in front of the eye, wherever the camera has got to)
        const ahead = shot.eye[2] + ((shot.aim[2] - shot.eye[2]) / Math.hypot(...shot.aim.map((v, i) => v - shot.eye[i]))) * 9;
        const middle = place(shot, fov, size, size.width * (portrait ? 0.5 : 0.56), H * (portrait ? 0.3 : 0.34), ahead);
        const cross = smooth(LEAVE + 0.3, LEAVE + 1.4, u);
        cube = cube.map((v, i) => lerp(v, middle.at[i] + anchor[i] - home[i], cross));
        const small = Math.min(H * 0.1, size.width * 0.14) / (1.6 * middle.unit);
        scale = lerp(scale, small, cross);
        const over = smooth(LEAVE + 2.8, ctx.dur, u);
        cube = cube.map((v, i) => lerp(v, taken[i] - home[i], over));
        scale = lerp(scale, 1, over);
      } else if (leaving > 0) {
        cube = cube.map((v, i) => lerp(v, taken[i] - home[i], follow));
        // (with less motion it keeps its way, and only draws in while the room appears)
        const aside = smooth(LEAVE + 0.3, LEAVE + 1.4, u) * (1 - smooth(LEAVE + 2.8, ctx.dur, u));
        scale = lerp(scale, 1, follow) * (1 - 0.45 * aside);
      }

      // the load done, its bytes come off the screen and go into the packet
      const held = [home[0] + cube[0] - anchor[0], home[1] + cube[1] - anchor[1], cube[2]];
      const taking = homing(art.returns, calm ? null : s.plan, u, shot.screen, held);
      scale *= 1 + 0.1 * taking;
      // one of them, larger, goes on to become part of the first machine of the next stage
      seat(art.keeper, Math.max(0, leaving), calm, held);

      // light from the screen on the walls, and from the walls on the screen
      art.light(s, { shot, u, leaving, calm, px: set.px, portrait, camera, place: (x, y, z) => place(shot, widen(shot.fov, set.of, camera.aspect), set.size, x, y, z) });

      U.uPacket.value.set(home[0] + cube[0], home[1] + cube[1], home[2] + cube[2]);
      return { open: 0, cube, scale, card: CARD, matter: frame.mix > 0, light: U.uPacket.value };
    },

    sound(graph) { sound?.play(graph, now.u, now.state); },

    dispose() {
      art?.dispose();
      sound?.stop();
      art = form = sound = null;
    },
  };
}
