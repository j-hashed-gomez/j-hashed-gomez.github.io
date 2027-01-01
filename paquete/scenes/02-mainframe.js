// Stage 2, 2006: the night shift in a machine room. A nave of tape drives; your request runs
// under a head that writes it in EBCDIC, byte by byte; then it takes its place in the batch
// queue with the priority you give it, and waits its turn while the other reels run.
// Everything drawn here is a function of the frame.
import { makeForm } from '../core/form.js';
import { shotAt, pointAt, stageCoord } from '../core/path.js';
import { clamp, lerp, smooth, monotone } from '../core/math.js';
import { CHOICE_FROM, AUTO, FLOOR, DRIVE, ASCII, EBCDIC, STATION, THUD, station, drives, banks, startOf, jobsAhead, translated, LAST_BYTE } from './02-mainframe.plan.js';
import { createArt, PORTRAIT_LIFT, WIDE_LIFT } from './02-mainframe.art.js';
import { createConsole } from './02-mainframe.console.js';
import { createSound } from './02-mainframe.sound.js';
import { keepInFrame } from './01-02.handover.js';

// (surge: how much the lens splits the colours while this world comes apart)
const look = { bg: '000101', haze: '021009', key: 'a8ffc0', rim: '39ff7a', accent: '39ff7a', density: 0.03, surge: 0.003 };

// The camera, relative to where the packet rests. hall: keys of [seconds, eye, aim, fov] while
// the tape is read and the console asks. Then, once you have answered: queue, down the rank that
// runs before you; drive, your machine large as it takes the job; wall, over its top to the
// lamps that spell your request. Each of those is [eye, aim, fov].
const WIDE = {
  queue: [[-2.4, 6.4, 10.4], [6.6, -0.6, -12], 44],
  drive: [[-0.8, 2.3, 10.2], [-4.9, 1.4, -2.4], 46],
  // beyond your machine, with nothing between: the request stands clear on the far wall
  wall: [[-1.5, 5.5, -6], [-4, 10.1, -32], 45],
  // back down to your machine, to see its doors and its neighbours' come off
  leave: [[0.6, 6.2, 8.4], [-4.4, 1.4, -8], 50],
};
const RIGS = {
  wide: {
    // first low and looking up at what towers over you, then down to the terminal
    hall: [[-3.6, [-0.6, -2.8, 13], [-2.4, 4.6, -8], 50], [0, [-0.8, -2.85, 12.4], [-2.3, 6.4, -6], 54], [2.4, [-1.2, -2.4, 11.5], [-2.2, 3.6, -5], 50],
      [4.8, [-2.0, -0.1, 10.6], [-2.1, -1.0, -1], 44], [14, [-1.8, -0.15, 10.4], [-2.05, -1.0, -1], 44]],
    ...WIDE,
  },
  // a wide screen with little height (a phone on its side, a small window): closer on the
  // terminal, so that it can be read and its choices stay clear of the hint underneath
  short: {
    hall: [[-3.6, [-0.6, -2.6, 13], [-2.4, 3.6, -8], 50], [0, [-0.8, -2.45, 12], [-2.3, 3.4, -6], 50], [2.4, [-1.6, -1.6, 10.4], [-2.3, 0.8, -2], 45],
      [4.8, [-2.3, -1.0, 9.6], [-2.3, -2.55, 0], 45], [14, [-2.25, -1.0, 9.5], [-2.3, -2.55, 0], 45]],
    ...WIDE,
    // (little height: framed a touch higher, so that the first line of the request is not cut)
    wall: [[-1.5, 5.5, -6], [-4, 10.9, -32], 45],
  },
  tall: {
    hall: [[-3.6, [0, -2.4, 17], [0, 2.2, -5], 58], [0, [0, -2.1, 15.5], [0, 2.0, -4], 58], [2.4, [0, -1, 14], [0, 0.3, -1], 54],
      [4.8, [0, 0.4, 14.2], [0, -1.55, 0], 52], [14, [0, 0.5, 14], [0, -1.55, 0], 52]],
    queue: [[-2.5, 2.2, 16.5], [3.4, 0, -14], 56],
    drive: [[1.4, 2.2, 11.6], [0.4, 1.2, -4.4], 52],
    wall: [[-0.2, 8, 0.5], [-0.2, 14.5, -32], 72],
    leave: [[0.8, 2.6, 13], [-0.8, 1.6, -5], 56],
  },
};
const curves = (keys) => [0, 1, 2, 3, 4, 5, 6].map((c) => monotone(keys.map(([t, eye, aim, fov]) => [t, [...eye, ...aim, fov][c]])));
const HALL = { wide: curves(RIGS.wide.hall), short: curves(RIGS.short.hall), tall: curves(RIGS.tall.hall) };

// The doors and side panels of the machines as envelope-sized tiles. Arriving, the last
// world settles into them just inside the cabinets, which close over them as they come up,
// so nothing has to be switched off. Leaving, they lie on the faces and come off the hinges.
function panels(anchor, seed, portrait, proud) {
  const form = makeForm(anchor, 'none', seed);
  const r = form.rand;
  const flat = Math.SQRT1_2;
  const face = (m, width, height, turn, out, side, cols, rows) => {
    const c = Math.cos(m.yaw), s = Math.sin(m.yaw);
    const w = width / cols, h = height / rows;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const across = -width / 2 + (i + 0.5) * w;
        // on the front, or on the flank that looks at the aisle
        const lx = side ? side * out : across, lz = side ? across : out;
        // a flat tile stood up (a quarter turn about x), then turned to its face
        const yaw = (m.yaw + turn) / 2;
        const q = [Math.cos(yaw) * flat, Math.sin(yaw) * flat, -Math.sin(yaw) * flat, Math.cos(yaw) * flat];
        const angle = 2 * Math.acos(q[3]), k = Math.sin(angle / 2) || 1;
        const shade = 0.8 + r() * 0.4;
        form.add([m.x + c * lx + s * lz, FLOOR + (j + 0.5) * h, m.z - s * lx + c * lz], [w - 0.025, 0.035, h - 0.025],
          [0.012 * shade, 0.033 * shade, 0.024 * shade], 0.02, [q[0] / k, q[1] / k, q[2] / k, angle]);
      }
    }
  };
  const list = drives(portrait);
  // leaving, fewer and larger pieces: slower to read as paper, and they do not fizz
  const coarse = proud > 0;
  const inset = proud < 0 ? 1 : 0;
  for (const d of list) face(d, DRIVE.w * d.s - inset * 0.3, DRIVE.h * d.s - 0.3, 0, (DRIVE.d * d.s) / 2 + proud, 0, coarse ? 2 : 4, coarse ? 8 : 18);
  for (const d of list.slice(0, 12)) {
    const side = d.x < 0 ? 1 : -1;
    face(d, DRIVE.d * d.s - inset * 0.4, DRIVE.h * d.s - 0.3, side * Math.PI / 2, (DRIVE.w * d.s) / 2 + proud, side, coarse ? 1 : 2, coarse ? 8 : 18);
  }
  for (const b of banks(portrait)) face(b, b.w - inset * 0.4, b.h - 0.3, 0, b.d / 2 + proud, 0, coarse ? 2 : 4, coarse ? 8 : 18);
  return form.finish();
}

export default function createScene(ctx) {
  const { THREE, anchor, group } = ctx;
  const portrait = typeof innerWidth === 'number' && innerHeight > innerWidth;
  const short = !portrait && typeof innerHeight === 'number' && innerHeight <= 560;
  let art = null;
  let screen = null;
  let sound = null;
  let forms = null;
  let graph = null;
  let state = { u: 0, choice: null, at: 0, mix: 0 };

  const rig = new THREE.PerspectiveCamera();
  const plain = new THREE.PerspectiveCamera();
  const glance = new THREE.Quaternion();
  const spot = new THREE.Vector3();

  // The shot the engine would take now, with the offset it uses to place the cube.
  const engineShot = (frame) => shotAt(frame.t, { calm: frame.calm, portrait: frame.camera.aspect < 1, aspect: frame.camera.aspect });

  // Close on your cartridge drive, from above and a little to one side.
  function slotShot(tall) {
    const d = drives(portrait)[0];
    const st = station(d, portrait);
    const c = Math.cos(st.yaw), s = Math.sin(st.yaw);
    const on = (x, y, z) => [st.x + c * x + s * z, FLOOR + y, st.z - s * x + c * z];
    return tall ? [on(1.4, STATION.slot + 2.9, 7.4), on(0, STATION.slot + 0.2, 0.9), 46] : [on(2.1, STATION.slot + 2.0, 5.3), on(0, STATION.slot + 0.15, 0.9), 37];
  }

  // The camera: the engine's own path on the way in and out, this scene's in between.
  // The request on the far wall is full while the camera rests on it and low while it travels.
  function wallLight(u, start, calm) {
    const from = calm ? start - 0.5 : clamp(start + 2.4, 10.4, 10.6) - 0.5;
    const rests = calm ? start + 3.4 : from + 1.15;
    const travel = smooth(from, from + 0.5, u) * (1 - smooth(rests, rests + 0.6, u));
    return 1 - 0.94 * Math.max(travel, calm ? smooth(13.8, 14.4, u) : smooth(13.0, 13.6, u));
  }

  // The room goes down while the camera moves among the drives (and for good as the shift
  // ends): lit faces and rows of lamps sweeping past would shimmer.
  function roomLight(u, start, calm) {
    let travel = calm && start !== null ? smooth(start - 1.2, start - 0.5, u) * (1 - smooth(start + 3.8, start + 4.6, u)) : 0;
    // (a late answer leaves little time: the slot, your drive and the wall come in one long
    // move, so the room goes down for it)
    if (!calm && start !== null) travel = smooth(8.8, 9.4, start) * smooth(start - 1.2, start - 0.7, u) * (1 - smooth(11.4, 12.0, u));
    const down = Math.max(travel, calm ? smooth(13.8, 14.4, u) : smooth(13.0, 13.7, u));
    return { hush: 1 - 0.75 * down, room: 1 - 0.6 * down };
  }

  function direct(frame, u, choice, at, start) {
    const { camera, calm } = frame;
    const weight = smooth(-0.7, 2.0, u) * (1 - smooth(14.2, 17.0, u));
    if (weight <= 0) return null;
    const tall = camera.aspect < 1;
    const kind = tall ? 'tall' : short ? 'short' : 'wide';
    const v = HALL[kind].map((c) => c(calm ? 6 : u));
    const towards = ([eye, aim, fov], k) => {
      if (k <= 0) return;
      const to = [...eye, ...aim, fov];
      for (let i = 0; i < 7; i++) v[i] = lerp(v[i], to[i], k);
    };
    const at_ = { queue: 0, slot: 0, drive: 0, wall: 0, leave: 0 };
    if (start !== null) {
      const rig_ = RIGS[kind];
      if (calm) {
        // (two unhurried moves, back to your machine and over its top to the wall, and there
        // it stays; straight across would brush past the drives)
        towards(rig_.drive, (at_.drive = smooth(start - 0.6, start + 1.6, u)));
        towards(rig_.wall, (at_.wall = smooth(start + 1.6, start + 4.0, u)));
      } else {
        // the jobs ahead of yours take their turn down the rank; with none, straight to yours
        if (jobsAhead(choice)) towards(rig_.queue, (at_.queue = smooth(at, at + 0.9, u)));
        // close on the slot as your cartridge goes in
        towards(slotShot(tall), (at_.slot = smooth(start - 0.8, start - 0.1, u)));
        // your machine, large and at work
        towards(rig_.drive, (at_.drive = smooth(start + 1.0, start + 1.8, u)));
        // then past it to the wall, clear, and a slow push towards it
        const wallAt = clamp(start + 2.4, 10.4, 10.6);
        towards(rig_.wall, (at_.wall = smooth(wallAt, wallAt + 1.0, u)));
        v[2] -= Math.max(0, u - start - 1.8) * 0.16 * at_.drive;
        towards(rig_.leave, (at_.leave = smooth(13.0, 16.2, u)));
        // the thud of the cartridge going home
        const s = u - start - THUD;
        if (s > 0 && s < 1) v[4] += 0.09 * Math.exp(-s * 7) * Math.sin(s * 38);
      }
    }
    // the same shot the engine took, to keep the visitor's own glance and its framing
    const shot = engineShot(frame);
    plain.position.fromArray(shot.position);
    plain.up.set(Math.sin(shot.roll), Math.cos(shot.roll), 0);
    plain.lookAt(...shot.target);
    glance.copy(plain.quaternion).invert().multiply(camera.quaternion);

    rig.position.set(v[0] + anchor[0], v[1] + anchor[1], v[2] + anchor[2]);
    rig.up.set(0, 1, 0);
    rig.lookAt(v[3] + anchor[0], v[4] + anchor[1], v[5] + anchor[2]);
    // the engine offsets the frame to place the cube; turn back so that the aim is centred
    const tan = Math.tan((v[6] * Math.PI) / 360);
    rig.rotateY(-Math.atan(shot.x * tan * camera.aspect));
    rig.rotateX(Math.atan(shot.y * tan));

    camera.position.lerp(rig.position, weight);
    camera.quaternion.copy(plain.quaternion).slerp(rig.quaternion, weight).multiply(glance);
    camera.fov = lerp(camera.fov, v[6], weight);
    camera.updateProjectionMatrix();
    return at_;
  }

  // A point that shows at (x, y) of the screen, -1..1, at a distance from the camera.
  function seenAt(frame, x, y, distance) {
    const { camera } = frame;
    const shot = engineShot(frame);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    spot.set((x - shot.x) * tan * camera.aspect * distance, (y - shot.y) * tan * distance, -distance).applyQuaternion(camera.quaternion).add(camera.position);
    return [spot.x - anchor[0], spot.y - anchor[1], spot.z - anchor[2]];
  }

  // Where the packet rests: above the tape while it is read; then, once the tape is gone, placed
  // by where it shows on screen, large and clear of the console, the wall and your machine; and
  // back in its place to leave.
  function cubeAt(frame, u, choice, at, shots) {
    const tall = frame.camera.aspect < 1;
    const up = (tall ? PORTRAIT_LIFT : WIDE_LIFT) * smooth(0.4, 2.0, u) * (1 - smooth(11.6, 13.4, u));
    const low = !tall && short ? smooth(0.4, 2.0, u) : 0;
    let p = [low * 1.7, up * (1 - 0.92 * low), 0];
    const to = (x, y, distance, k) => {
      if (k <= 0) return;
      const q = seenAt(frame, x, y, distance);
      p = p.map((v, i) => lerp(v, q[i], k));
    };
    // (the calm version holds the console's view from the start)
    const read = frame.calm ? 1 : smooth(LAST_BYTE - 0.2, LAST_BYTE + 0.7, u);
    // (on a wide screen it is there while the tape is still being read: higher up it ran under
    // the buttons of a small screen, and over the incoming end of the tape)
    if (!tall) to(short ? 0.68 : 0.62, short ? 0.1 : 0.16, 13.5, smooth(0.4, 2.6, u));
    if (shots && choice !== null) {
      to(tall ? 0.45 : 0.55, tall ? 0.5 : 0.22, tall ? 15 : 13, shots.queue);
      to(tall ? 0.56 : 0.64, tall ? -0.44 : 0.36, tall ? 15 : 12, shots.slot);
      to(tall ? 0.56 : 0.5, tall ? 0.46 : 0.08, tall ? 14 : 12, shots.drive);
      to(tall ? 0 : 0.86, tall ? -0.4 : -0.6, tall ? 15 : 11, shots.wall);
      to(tall ? 0.5 : 0.5, tall ? 0.56 : -0.2, tall ? 15 : 13, shots.leave);
    }
    const home = smooth(14.2, 16.2, u);
    return p.map((v) => lerp(v, 0, home));
  }

  return {
    look,
    style: 1,
    // strict: a click before the console has asked does not choose for you
    cue: { id: 'prio', hint: 'priority', from: CHOICE_FROM, auto: AUTO, value: 2, quiet: true, strict: true, high: true },

    async load() {
      art = createArt(THREE, { portrait });
      screen = createConsole(THREE, { portrait, desk: art.console, onDesk: art.onDesk, list: art.list, head: art.head, group, pick: (value) => ctx.act?.(value) });
      sound = createSound();
      group.add(...art.objects, ...screen.objects);
      // the same seed, so the same tile is the same instance in both
      forms = { in: panels(anchor, 100 + ctx.index, portrait, -0.22), out: panels(anchor, 100 + ctx.index, portrait, 0.03) };
    },

    matter: (side) => forms?.[side === 'out' ? 'out' : 'in'],

    update(frame) {
      const { u, calm, camera, lang } = frame;
      const mix = u > 1.6 ? frame.mix : 0; // only the way out takes the machines apart
      // once the next stage is on screen the decision is no longer given: any will do by then
      const d = frame.decision ?? (u >= ctx.dur ? { value: 2, at: AUTO } : null);
      const choice = d ? (d.value === 1 || d.value === 3 ? d.value : 2) : null;
      const at = d ? Math.max(d.at, CHOICE_FROM) : 0;
      const start = choice === null ? null : startOf(choice, at);
      state = { u, choice, at, mix };

      const shots = direct(frame, u, choice, at, start);

      const U = art.shared;
      U.uTime.value = calm ? frame.t * 0.3 : frame.t;
      U.uCam.value.set(camera.position.x - anchor[0], camera.position.y - anchor[1], camera.position.z - anchor[2]);
      const power = smooth(0.7, 1.9, u);
      U.uDeskGlow.value = 0.4 * power;
      const desk = art.onDesk(0, 0, 0.9);
      U.uDesk.value.set(desk[0], desk[1], desk[2]);
      const wave = !calm && start !== null && u >= start ? u - start : -1;

      let cube = cubeAt(frame, u, choice, at, shots);
      // (arriving from 1986 the camera is ahead of the packet: see 01-02.handover.js)
      const home = pointAt(stageCoord(frame.t));
      const kept = keepInFrame(camera, home.map((v, i) => v + cube[i]), engineShot(frame), frame.t);
      cube = cube.map((v, i) => v + kept[i]);
      // (a short screen has little room over the console: there it is smaller while it asks)
      const small = short ? 1 - 0.26 * smooth(0.6, 2.0, u) * (1 - (choice === null ? 0 : smooth(at, at + 0.9, u))) * (1 - smooth(12, 14, u)) : 1;
      U.uCube.value.set(...cube);

      art.update({ u, choice, at, lang, read: wallLight(u, start, calm), ...roomLight(u, start, calm), quality: frame.quality ?? 2, calm, mix, wave, fade: smooth(-2.4, 0.8, u) });
      screen.update({ u, choice, at, lang, power, mix, calm });
      // the cube holds the request in ASCII until the head has written each byte in EBCDIC
      const done = translated(u);
      return { open: 0, cube, squash: [small, small], matter: frame.mix > 0, bytes: EBCDIC.map((b, i) => (i < done ? b : ASCII[i])) };
    },

    sound(next) {
      graph = next;
      sound?.play(next, state.u, state.choice, state.at, state.mix);
    },

    action() { sound?.key(graph); },

    dispose() {
      art?.dispose();
      screen?.dispose();
      sound?.dispose();
      art = screen = sound = forms = graph = null;
    },
  };
}
