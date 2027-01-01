// Stage 8, 2022: a city of services at night. Every building is a service, its windows are
// its work and what moves in the streets are requests. The replica the packet was going to
// goes down in front of it, what leaned on it dims and queues; the packet gets no answer,
// gives up and tries another address, and the city comes back. Then it comes apart into the
// packets of the next world. Everything drawn here is a function of the frame.
import { makeForm } from '../core/form.js';
import { createMatter } from '../core/matter.js';
import { shotAt, pointAt, stageCoord, ANCHORS } from '../core/path.js';
import { rng, clamp, lerp, smooth, monotone } from '../core/math.js';
import {
  GROUND, FLOOR, FAIL, CUE_FROM, AUTO, ALARM_SPEED, HEAL_SPEED, REBUILD, READY, SWAP, STUMP,
  story, trio, buildings, blocks, traffic, cubeAt, squash,
} from './08-city.layout.js';
import { createArt, CLUSTERS } from './08-city.art.js';
import { createPanel } from './08-city.panel.js';
import { createSound } from './08-city.sound.js';
import { packetNow } from './08-city.wire.js';
import { WORLDS, LOOKS } from './worlds.js';

const look = { bg: '01030a', haze: '081633', key: 'b8ccff', rim: '5aa0ff', accent: '4fd0ff', density: 0.012 };

// ---------- the camera, relative to where the packet rests ----------
// [seconds, eye, aim, fov]: first the whole city, down to the replicas, and up as the alarm
// spreads. `back` is keyed on the seconds since the packet lands.
const RIGS = {
  wide: {
    keys: [[0, [36, 24, 56], [-3, -5, -24], 40], [2.6, [21, 13, 35], [-1, -5, -18], 40], [4.6, [4.6, 2.6, 13], [0, -2.4, -9], 43],
      [6.3, [2.6, 1.6, 13.5], [0, -3.1, -9], 45], [8.6, [6, 11.5, 22], [0, -4.4, -11], 44], [11, [5, 12, 22.5], [0, -4.4, -11], 44]],
    back: [[0, [2.5, 9, 18.5], [-1.5, -3, -10], 44], [2, [3.5, 10.5, 20.5], [-1.2, -3.5, -11], 44], [7, [8, 16, 29], [-1.5, -5, -17], 44]],
  },
  tall: {
    keys: [[0, [22, 34, 74], [0, -6, -22], 54], [2.6, [15, 23, 54], [0, -5, -18], 54], [4.6, [5, 5.5, 22], [0, -2.5, -9], 55],
      [6.3, [3, 4, 22], [0, -3.2, -9], 56], [8.6, [3, 19, 31], [0, -5, -11], 56], [11, [3.5, 20, 32], [0, -5, -11], 56]],
    back: [[0, [2.5, 17, 31], [-0.5, -4.5, -11], 56], [2, [3, 19, 33], [-0.5, -5, -12], 56], [7, [5, 28, 44], [0, -6, -17], 55]],
  },
};
const curves = (keys) => [0, 1, 2, 3, 4, 5, 6].map((c) => monotone(keys.map(([t, eye, aim, fov]) => [t, [...eye, ...aim, fov][c]])));
const CURVES = Object.fromEntries(Object.entries(RIGS).map(([k, v]) => [k, { keys: curves(v.keys), back: curves(v.back) }]));

// ---------- the packets of the next world ----------
// The same boxes the next stage's world builds, moved exactly as its matter moves them, so
// that the city can gather into them and hand them over without anything jumping.
export function fleetForm(anchor, ctx = {}) {
  const world = WORLDS.fleet;
  const form = makeForm(anchor, world.motion, 100 + 8);
  world.build(form, ctx);
  return form.finish();
}
const FADE = (z) => smooth(-44, -34, z) * (1 - smooth(6, 12, z));
// Where instance i of that form is at time s, and how large it is drawn there.
export function laneAt(form, seeds, i, s) {
  const [ox, , oz] = form.origin;
  const x = form.pos[i * 3] - ox, y = form.pos[i * 3 + 1], rz = form.pos[i * 3 + 2] - oz;
  const run = 12 - rz + s * (1.6 + seeds[i * 4 + 2] * 0.3);
  const z = 12 - (run - 56 * Math.floor(run / 56));
  const was = 1.3 + Math.max(0, -rz) * 0.2, will = 1.3 + Math.max(0, -z) * 0.2;
  return [ox + (x / was) * will, y, oz + z, FADE(z)];
}
// the per-instance numbers the matter shader draws with
export function matterSeeds() {
  const r = rng(424242);
  const seeds = new Float32Array(2600 * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = r();
  return seeds;
}
export function packetsOf(form) {
  const ids = [];
  for (let i = 0; i < form.scale.length / 3; i++) if (Math.abs(form.scale[i * 3] - 0.36) < 1e-4) ids.push(i);
  return ids;
}

// The five lanes are -2..2: which one each packet of that form runs in.
const STREETS = [-2.6, -1.35, 0, 1.35, 2.6];
export function lanesOf(form, ids) {
  return ids.map((i) => {
    const x = form.pos[i * 3] - form.origin[0], z = form.pos[i * 3 + 2] - form.origin[2];
    const at = x / (1.3 + Math.max(0, -z) * 0.2);
    return STREETS.reduce((best, s, n) => (Math.abs(s - at) < Math.abs(STREETS[best] - at) ? n : best), 0) - 2;
  });
}

export default function createScene(ctx) {
  const { THREE, anchor, group } = ctx;
  const portrait = typeof innerWidth === 'number' && innerHeight > innerWidth;
  const next = ANCHORS[ctx.index + 1];
  let art = null;
  let panel = null;
  let sound = null;
  let forms = null;
  let fleet = null; // { matter, ids, seeds, scale }
  let graph = null;
  let state = { u: 0, decision: null, story: story(null), choices: {} };

  const rig = new THREE.PerspectiveCamera();
  const plain = new THREE.PerspectiveCamera();
  const glance = new THREE.Quaternion();
  const colour = new THREE.Color();

  // The camera: the engine's own path on the way in and out, this scene's in between.
  function direct(frame, u, s) {
    const { camera, calm } = frame;
    const weight = smooth(-1.5, 1.4, u) * (1 - smooth(14.2, 17.2, u));
    if (weight <= 0) return;
    const tall = camera.aspect < 1;
    const set = CURVES[tall ? 'tall' : 'wide'];
    let v;
    if (calm) {
      // one unhurried move, from the whole city to a view of the three, and back out
      const near = set.keys.map((c) => c(8.6)), far = set.back.map((c) => c(2.6));
      v = set.keys.map((c, i) => lerp(c(2.6), near[i], smooth(2.5, 6, u)));
      v = v.map((x, i) => lerp(x, far[i], smooth(s.land, s.land + 3.5, u)));
    } else {
      v = set.keys.map((c) => c(Math.min(u, s.at + 0.5)));
      const turn = smooth(s.jump - 0.5, s.land + 0.9, u);
      if (turn > 0) {
        const back = set.back.map((c) => c(u - s.land));
        v = v.map((x, i) => lerp(x, back[i], turn));
      }
    }
    // The card takes the lower left of a wide screen: the packet is framed right of it, so
    // that the engine never has to slide the whole picture to clear it.
    if (!tall) {
      const aside = (trio(false)[s.target - 1].x - 6.5 - v[3]) * smooth(s.jump, s.land + 2.2, u);
      v[0] += aside;
      v[3] += aside;
    }
    // the same shot the engine took, to keep the visitor's own glance and its framing
    const shot = shotAt(frame.t, { calm, portrait: tall, aspect: camera.aspect });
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
    if (!calm) {
      // the ground takes the fall of the building, and the landing
      // (one dip and back, never a rattle: a shaking camera over lit windows strobes)
      for (const [at, size] of [[FAIL + 1.05, 0.016], [s.land, 0.012]]) {
        const q = (u - at) / 0.5;
        if (q < 0 || q > 1) continue;
        const k = size * Math.sin(Math.PI * Math.sqrt(q)) * (1 - q);
        rig.rotateX(-k);
        rig.rotateZ(k * 0.4);
      }
    }

    camera.position.lerp(rig.position, weight);
    camera.quaternion.copy(plain.quaternion).slerp(rig.quaternion, weight).multiply(glance);
    camera.fov = lerp(camera.fov, v[6], weight);
    camera.updateProjectionMatrix();
  }

  // Crowns, rings and what the three replicas are doing.
  function replicas(u, s, calm) {
    const healthy = [0.16, 0.74, 1.0], down = [1.0, 0.04, 0.02], warn = [1.0, 0.45, 0.05], good = [0.35, 1.0, 0.62];
    const rebuild = u - s.land - REBUILD;
    const tops = art.towers.map((t) => {
      if (t.id === 1) {
        if (u < FAIL) return [healthy, 1.4, t.top];
        if (u >= s.land + READY) return [healthy, 1.4, t.top];
        if (rebuild > 0) return [warn, 1.2, GROUND + clamp(rebuild / 1.6) * t.floors * FLOOR];
        const y = u - FAIL - 0.4;
        return [down, lerp(1.6, 0.5, smooth(0.5, 2, y)), Math.max(GROUND + STUMP, t.top - 7.5 * Math.max(0, u - FAIL - 0.45) ** 2)];
      }
      const mine = t.id === s.target && u >= s.land;
      return [mine ? good : healthy, mine ? 2.0 : u >= CUE_FROM && u < s.at ? 2.1 : 1.4, t.top];
    });
    art.setCrowns(tops);

    const rings = [];
    // calls to the address that no longer answers: they open on nothing and are gone
    const calls = [FAIL + 0.3, FAIL + 1.3, FAIL + 3.3].filter((at) => at < s.at);
    if (s.dead) calls.push(s.at + 0.05, s.at + 1);
    let n = 0;
    for (const at of calls) {
      const q = (u - at) / 0.85;
      if (q < 0 || q > 1 || n >= 2) continue;
      rings[n++] = { at: [0, GROUND + STUMP + 0.25, art.towers[0].z], size: 1 + q * 7.5, thick: 0.1, colour: down, k: (1 - q) * (1 - q) * 0.9 * smooth(0, 0.1, q) };
    }
    // touch down: a ring off the roof and one along the ground
    const goal = art.towers[s.target - 1];
    const q = (u - s.land) / 1.1;
    if (q >= 0 && q < 1) {
      const fall = (1 - q) * (1 - q) * smooth(0, 0.06, q);
      rings[2] = { at: [goal.x, goal.top + 0.15, goal.z], size: goal.w + q * (calm ? 3 : 9), thick: 0.16, colour: good, k: fall * 1.1 };
      rings[3] = { at: [goal.x, GROUND + 0.08, goal.z], size: goal.w + q * (calm ? 5 : 18), thick: 0.26, colour: healthy, k: fall * 0.55 };
    }
    // while it waits for the visitor, the two that answer are marked at their feet
    if (u >= CUE_FROM && u < s.at) {
      const k = smooth(CUE_FROM, CUE_FROM + 0.5, u) * 0.5;
      [1, 2].forEach((i) => { rings[3 + i] = { at: [art.towers[i].x, GROUND + 0.06, art.towers[i].z], size: art.towers[i].w + 0.9, thick: 0.12, colour: healthy, k }; });
    }
    art.setRings(rings);
    return rebuild;
  }

  // The city gathering into the next world's packets, and their lanes drawn behind them.
  function formation(frame, u, cube) {
    const time = frame.calm ? frame.t * 0.3 : frame.t;
    const clusters = art.uniforms.uClusters.value;
    if (u < 13.5) return;
    const { form, ids, seeds } = fleet;
    for (let c = 0; c < CLUSTERS; c++) {
      const [x, y, z, k] = laneAt(form, seeds, ids[c], time);
      clusters[c].set(x - anchor[0], y - anchor[1], z - anchor[2], k);
    }
    const grow = smooth(17.4, 19.0, u);
    const shown = u >= 17.4 && u < SWAP;
    fleet.matter.mesh.visible = shown;
    if (!shown) return;
    // its packets fill out as the city's pieces close up into them, and the lanes with them
    const cubes = smooth(18.6, 19.05, u);
    for (let i = 0; i < form.scale.length; i++) fleet.scale[i] = form.scale[i] * grow;
    for (let i = 0; i < form.scale.length / 3; i++) {
      // the solid ones (packet and core) come as the pieces close up
      if (form.scale[i * 3] > 0.1) for (let j = 0; j < 3; j++) fleet.scale[i * 3 + j] = form.scale[i * 3 + j] * cubes;
    }
    fleet.matter.set(0, { ...form, scale: fleet.scale });
    const U = fleet.matter.uniforms;
    const w = LOOKS[8];
    U.uTime.value = time;
    U.uCalm.value = frame.calm ? 1 : 0;
    U.uResY.value = frame.height ?? 800;
    U.uDensity.value = w.density;
    U.uCube.value.set(cube[0] + anchor[0], cube[1] + anchor[1], cube[2] + anchor[2]);
    U.uKey.value.set(`#${w.key}`);
    U.uRim.value.set(`#${w.rim}`);
    U.uFog.value.set(`#${w.haze}`).multiplyScalar(0.55);
  }

  return {
    look,
    style: 0,
    // strict: nothing counts before the replicas can be chosen
    cue: { id: 'replica', hint: 'replica', from: CUE_FROM, auto: AUTO, value: 2, quiet: true, strict: true },

    async load() {
      const list = buildings();
      const form = fleetForm(next, ctx);
      const ids = packetsOf(form);
      art = createArt(THREE, { list, blocks: blocks(list), portrait, lanes: lanesOf(form, ids), next: next.map((v, i) => v - anchor[i]) });
      panel = createPanel({ THREE, anchor, towers: art.towers, pick: (value) => ctx.act?.(value) });
      sound = createSound();
      const matter = createMatter();
      matter.set(0, form);
      matter.set(1, form);
      matter.mesh.visible = false;
      fleet = { matter, form, ids, seeds: matterSeeds(), scale: new Float32Array(form.scale.length) };
      // placed with the camera that really draws the frame
      art.ground.onBeforeRender = (renderer, scene, camera) => panel?.place(camera, group);
      group.add(...art.objects, matter.mesh);

      // what arrives: the engine raises the city itself out of the layers, block by block
      const arriving = makeForm(anchor, 'none', 100 + ctx.index);
      const linear = (hex) => [0, 2, 4].map((i) => Math.pow(parseInt(hex.substr(i, 2), 16) / 255, 2.2));
      const concrete = linear('0b1222');
      for (const b of [...art.towers.flatMap((t) => Array.from({ length: t.floors }, (_, i) =>
        ({ x: t.x, y: GROUND + (i + 0.5) * FLOOR, z: t.z, w: t.w, h: FLOOR - 0.04, d: t.d }))), ...blocks(list)]) {
        // (a hair inside the city's own faces, so that the two never fight while both are drawn)
        arriving.add([b.x, b.y, b.z], [b.w - 0.03, b.h - 0.03, b.d - 0.03], concrete, 0);
      }
      forms = { in: arriving.finish(), out: form };
    },

    matter: (side) => forms?.[side === 'out' ? 'out' : 'in'],

    update(frame) {
      const { t, u, calm, camera, lang } = frame;
      // once the next stage is on screen the decision is no longer given: any will do by then
      const decision = frame.decision ?? (u >= ctx.dur ? { value: 2, at: AUTO, by: 'auto' } : null);
      const s = story(decision);
      state = { u, decision, story: s, choices: frame.choices ?? {} };

      direct(frame, u, s);
      camera.updateMatrixWorld();

      const homeAt = pointAt(stageCoord(t)).map((x, i) => x - anchor[i]);
      const cube = cubeAt(u, s, homeAt, camera.aspect < 1, calm);

      const U = art.uniforms;
      U.uU.value = U.uWakeAll.value = u;
      U.uClock.value = calm ? 0 : t;
      U.uCalm.value = calm ? 1 : 0;
      U.uCam.value.set(camera.position.x - anchor[0], camera.position.y - anchor[1], camera.position.z - anchor[2]);
      U.uCube.value.set(...cube);
      // the alarm runs out from the fallen one; the all clear from where the packet lands
      U.uAlarm.value = u > FAIL + 0.5 ? (u - FAIL - 0.5) * ALARM_SPEED : -100;
      U.uHeal.value = u > s.land ? (u - s.land) * HEAL_SPEED : -100;
      U.uLand.value = s.land;
      U.uDown.value = smooth(FAIL, FAIL + 1, u) * (1 - smooth(s.land + 0.8, s.land + 2.6, u));
      U.uTargets.value.set(s.target === 2 ? 1 : 0, s.target === 3 ? 1 : 0);
      U.uPresence.value = smooth(-1.6, 1.0, u) * (1 - smooth(15.2, 17.6, u));
      U.uSince.value = u - FAIL - 0.5;

      const rebuild = replicas(u, s, calm);
      U.uRebuild.value = rebuild;

      art.setTraffic(u > 0.6 && u < 15.2 ? traffic(u, s.land, camera.aspect < 1) : []);
      const quality = frame.quality ?? 2;
      const built = u >= 1.15;
      art.city.visible = built && u < 19.1;
      art.cityBelow.visible = built && quality > 0 && u < 16.5;
      art.sky.visible = art.ground.visible = U.uPresence.value > 0;
      art.cars.visible = u > 1.2 && u < 15.5;
      art.carsBelow.visible = art.pools.visible = art.cars.visible && quality > 0;
      art.crowns.visible = built && u < 14.6;
      art.rings.visible = u > FAIL && u < 15;
      art.puffs.visible = u > FAIL + 0.4 && u < FAIL + 5.2;
      art.puffs.geometry.instanceCount = quality > 0 ? 90 : 45;
      art.rocks.visible = !calm && u > FAIL + 0.9 && u < 14.6;
      if (art.rocks.visible) art.setRocks(u - FAIL - 0.4);
      formation(frame, u, cube);

      panel?.set({ u, lang, calm, decision, story: s, open: u >= CUE_FROM && u < AUTO && !frame.decision });

      return {
        open: 0,
        cube: cube.map((v, i) => v - homeAt[i]),
        squash: calm ? null : squash(u, s.land),
        // the engine's matter until the city stands, and again once the packets are its packets
        matter: u < 1.55 || u >= SWAP,
        // the card waits until the city is back
        card: [12.6, 15.4],
      };
    },

    // the packet as it is on the wire at this instant
    packet: () => packetNow(state.u, state.decision, state.choices),

    sound(next_) {
      graph = next_;
      sound?.play(next_, state.u, state.story);
    },

    dispose() {
      art?.dispose();
      panel?.dispose();
      sound?.dispose();
      art = panel = sound = forms = fleet = graph = null;
    },
  };
}
