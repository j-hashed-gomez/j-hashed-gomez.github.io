// Stage 4, 2011: an aisle of racks in an own datacentre. The frame comes to a switch with
// its header laid open byte by byte; you pick the VLAN of the port it goes in by, the four
// bytes of an 802.1Q tag are clamped into it, and it crosses: every link light in the aisle
// changes to show one path. A VLAN the trunk does not carry is dropped there, in silence,
// and the request is sent again. Then the racks come apart into the next stage's wall.
// Everything drawn here is a function of the frame.
import { makeForm } from '../core/form.js';
import { shotAt, pointAt, stageCoord } from '../core/path.js';
import { lerp, smooth, clamp, monotone } from '../core/math.js';
import { packetAt } from '../core/packet.js';
import { WORLDS } from './worlds.js';
import {
  CUE_FROM, AUTO, RIDE, VLANS, outcome, inHand, packetPose, waveRadius,
} from './04-ambar.plan.js';
import { createAisle } from './04-ambar.art.js';
import { createSwitch } from './04-ambar.switch.js';
import { createDeparture } from './04-ambar.depart.js';
import { createSound } from './04-ambar.sound.js';

const look = { bg: '010306', haze: '041420', key: 'bfe4ff', rim: '29c7ff', accent: '29c7ff', density: 0.03 };
const HANDED = 1.3;
const SIDEWAYS_AIM = -0.06; // height the camera looks at on a sideways phone // from here the aisle is all ours

// The camera, relative to where the packet rests: [seconds, eye, aim, fov].
const RIGS = {
  wide: {
    walk: [[1.6, [0, 0.3, 15.5], [0, -0.1, -10], 40], [3.0, [0, 0.25, 11.5], [0, -0.15, -10], 40],
      [5.0, [1.2, 0.2, -1.05], [4.3, -0.08, -2.85], 40], [8.4, [1.42, 0.2, -1.3], [4.3, -0.08, -2.75], 39], [17, [1.6, 0.2, -1.45], [4.3, -0.08, -2.72], 39]],
    // the frame close up while its tag goes in: [eye, aim, fov]
    tag: [[1.5, 0.42, -1.8], [4.2, 0.16, -2.6], 40],
    after: [[-1.9, 1.15, 9.4], [1.25, 0.1, -8], 45],
    later: [[-0.75, 0.55, 3.6], [0.75, 0.2, -10], 45],
  },
  tall: {
    walk: [[1.6, [0, 0.6, 19], [0, -0.2, -10], 52], [3.0, [0, 0.5, 14], [0, -0.2, -10], 52],
      [5.0, [-1.75, 0.55, -2.15], [4.3, 0.34, -2.6], 52], [8.4, [-1.45, 0.55, -2.2], [4.3, 0.34, -2.6], 52], [17, [-1.3, 0.55, -2.25], [4.3, 0.34, -2.6], 52]],
    tag: [[-1.1, 0.75, -2.55], [4.3, 0.55, -2.6], 52],
    after: [[-1.6, 1.6, 12], [1.0, 0.2, -9], 55],
    later: [[-1.1, 1.2, 10], [0.8, 0.2, -10], 55],
  },
};
const curves = (keys) => [0, 1, 2, 3, 4, 5, 6].map((c) => monotone(keys.map(([t, eye, aim, fov]) => [t, [...eye, ...aim, fov][c]])));
const WALK = { wide: curves(RIGS.wide.walk), tall: curves(RIGS.tall.walk) };
const flat = ([eye, aim, fov]) => [...eye, ...aim, fov];

export default function createScene(ctx) {
  const { THREE, anchor, group } = ctx;
  const tall = typeof innerWidth === 'number' && innerHeight > innerWidth;
  let aisle = null;
  let gear = null;
  let leaving = null;
  let sound = null;
  let form = null;
  let buttons = null;
  let state = { u: 0, plan: null, tau: -1 };

  const shared = {
    uTime: { value: 0 }, uWave: { value: -1 }, uChosen: { value: 0 }, uCalm: { value: 0 }, uPower: { value: 0 }, uLeave: { value: 0 },
    uCam: { value: new THREE.Vector3() }, uCube: { value: new THREE.Vector3() }, uOrigin: { value: new THREE.Vector3(...anchor) },
  };
  const rig = new THREE.PerspectiveCamera();
  const plain = new THREE.PerspectiveCamera();
  const glance = new THREE.Quaternion();
  const way = new THREE.Vector3();

  // The camera: the engine's own path on the way in and out, this scene's in between.
  function direct(frame, plan, tau) {
    const { camera, calm, u } = frame;
    const weight = smooth(0.1, 2.4, u) * (1 - smooth(14.0, 17.8, u));
    if (weight <= 0) return;
    const upright = camera.aspect < 1;
    const kind = upright ? 'tall' : 'wide';
    // the calm version does not travel: one view of the aisle, one of the switch
    const v = WALK[kind].map((c) => c(calm ? 8.4 : u));
    if (calm) {
      // from half way down, not from the door, and slowly
      const far = WALK[kind].map((c) => c(3.0));
      const k = smooth(1.2, 7.4, u);
      for (let i = 0; i < 7; i++) v[i] = lerp(far[i], v[i], lerp(upright ? 1 : 0.86, 1, k));
    }
    if (plan) {
      const T = plan.times;
      // close on the header while the four bytes go in
      const closer = calm ? 0 : smooth(0.05, 0.6, tau) * (1 - smooth(1.6, 2.0, tau));
      const tag = flat(RIGS[kind].tag);
      for (let i = 0; i < 7; i++) v[i] = lerp(v[i], tag[i], closer);
      // lean towards the uplink while it says nothing
      if (plan.dropped && !calm && !upright) {
        const lean = smooth(T.offer - 0.3, T.drop, tau) * (1 - smooth(T.resend - 0.1, T.resend + 0.5, tau));
        v[5] += 0.55 * lean;
        v[2] += 0.2 * lean;
      }
      // back into the aisle to see it answer, then on, slowly, down the path
      // (and is there before the change starts running down it)
      const back = calm ? smooth(T.wave - 1.4, T.wave, tau) : smooth(T.wave - 0.85, T.wave + 0.1, tau);
      const on = calm ? 0 : smooth(T.wave + 0.8, T.wave + 5.2, tau);
      const after = flat(RIGS[kind].after), later = flat(RIGS[kind].later);
      for (let i = 0; i < 7; i++) v[i] = lerp(v[i], lerp(after[i], later[i], on), back);
    }

    // a sideways phone has little height: at the switch, step back and centre what is read,
    // from the drop lines above to the port names below, between header and timeline
    if (!upright && typeof innerHeight === 'number' && innerHeight < 520) {
      const turned = plan ? smooth(plan.times.wave - 0.85, plan.times.wave + 0.1, tau) : 0;
      const atSwitch = (calm ? smooth(1.8, 6.4, u) : smooth(3.0, 5.0, u)) * (1 - turned);
      v[4] = lerp(v[4], SIDEWAYS_AIM, atSwitch);
      v[6] *= 1 + 0.27 * atSwitch;
    }

    // the same shot the engine took, to keep the visitor's own glance and its framing
    const shot = shotAt(frame.t, { calm, portrait: upright, aspect: camera.aspect });
    plain.position.fromArray(shot.position);
    plain.up.set(Math.sin(shot.roll), Math.cos(shot.roll), 0);
    plain.lookAt(...shot.target);
    glance.copy(plain.quaternion).invert().multiply(camera.quaternion);

    rig.position.set(v[0] + anchor[0], v[1] + anchor[1], v[2] + anchor[2]);
    rig.lookAt(v[3] + anchor[0], v[4] + anchor[1], v[5] + anchor[2]);
    // the engine offsets the frame to place the cube; turn back so that the aim is centred
    const tan = Math.tan((v[6] * Math.PI) / 360);
    rig.rotateY(-Math.atan(shot.x * tan * camera.aspect));
    rig.rotateX(Math.atan(shot.y * tan));

    camera.position.lerp(rig.position, weight);
    camera.quaternion.copy(plain.quaternion).slerp(rig.quaternion, weight).multiply(glance);
    camera.fov = lerp(camera.fov, v[6], weight);
    camera.updateProjectionMatrix();
  }

  // Real buttons over the three port blocks, for the mouse, the finger and the keyboard.
  function createButtons() {
    const canvas = document.getElementById('stage');
    if (!canvas) return null;
    const box = document.createElement('div');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'VLAN');
    box.style.cssText = 'position:fixed;left:0;top:0;display:none;';
    let hover = 0, focus = 0, swiped = false;
    // A swipe that starts on a button still moves the journey: past a few pixels it is
    // handed to the canvas, which takes the pointer from there.
    const swipes = (b) => {
      let from = null;
      const pass = (type, e, at) => canvas.dispatchEvent(new PointerEvent(type, {
        pointerId: e.pointerId, pointerType: e.pointerType, clientX: at.clientX, clientY: at.clientY, button: 0, bubbles: true,
      }));
      b.addEventListener('pointerdown', (e) => { swiped = false; from = { clientX: e.clientX, clientY: e.clientY }; });
      b.addEventListener('pointermove', (e) => {
        if (!from || Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) <= 10) return;
        swiped = true;
        pass('pointerdown', e, from);
        pass('pointermove', e, e);
        from = null;
      });
      for (const type of ['pointerup', 'pointercancel']) b.addEventListener(type, () => { from = null; });
    };
    const list = VLANS.map((vlan) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.vlan = String(vlan);
      b.textContent = `VLAN ${vlan}`;
      b.style.cssText = 'position:fixed;left:0;top:0;padding:0;margin:0;background:transparent;border:0;border-radius:6px;cursor:pointer;color:transparent;touch-action:none;';
      b.addEventListener('click', (e) => { e.stopPropagation(); if (!swiped || e.detail === 0) ctx.act?.(vlan); swiped = false; });
      swipes(b);
      b.addEventListener('focus', () => { focus = vlan; });
      b.addEventListener('blur', () => { focus = 0; });
      b.addEventListener('pointerenter', () => { hover = vlan; });
      b.addEventListener('pointerleave', () => { hover = 0; });
      box.append(b);
      return b;
    });
    canvas.after(box);
    let watching = 0;
    // if the engine stops drawing this scene, the buttons must go with it
    const watch = () => {
      watching = 0;
      if (!group.visible) box.style.display = 'none';
      if (box.style.display !== 'none') watching = requestAnimationFrame(watch);
    };
    const corner = new THREE.Vector3();
    return {
      get pick() { return hover || focus; },
      show(on) {
        box.style.display = on ? 'block' : 'none';
        if (on && !watching) watching = requestAnimationFrame(watch);
      },
      // placed with the camera that really draws the frame, after the engine has framed it
      place(camera) {
        if (box.style.display === 'none') return;
        VLANS.forEach((vlan, i) => {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const p of gear.corners(vlan)) {
            corner.set(p[0] + anchor[0], p[1] + anchor[1], p[2] + anchor[2]).project(camera);
            const x = (corner.x * 0.5 + 0.5) * innerWidth, y = (0.5 - corner.y * 0.5) * innerHeight;
            x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
          }
          const st = list[i].style;
          st.transform = `translate(${x0.toFixed(1)}px, ${y0.toFixed(1)}px)`;
          st.width = `${(x1 - x0).toFixed(1)}px`;
          st.height = `${Math.max(44, y1 - y0).toFixed(1)}px`;
        });
      },
      dispose() {
        cancelAnimationFrame(watching);
        box.remove();
      },
    };
  }

  return {
    look,
    style: 1,
    // the scene answers with its own sound; a click before the ports ask does not choose
    // on a sideways phone the ports sit low: the hint goes under the header
    cue: { id: 'vlan', hint: 'vlan', from: CUE_FROM, auto: AUTO, value: 20, quiet: true, strict: true, aside: true,
      get high() { return typeof innerWidth === 'number' && innerHeight < 600 && innerWidth > innerHeight; } },

    async load() {
      aisle = createAisle(THREE, { shared });
      gear = createSwitch(THREE, { shared, tall });
      leaving = createDeparture(THREE, { shared, list: aisle.list, fronts: aisle.fronts, anchor });
      group.add(...aisle.objects, ...gear.objects, ...leaving.objects);
      buttons = createButtons();
      const probe = gear.objects[0].children[0];
      probe.onBeforeRender = (renderer, scene, camera) => buttons?.place(camera);
      sound = createSound();
      // the same boxes the river of stage 3 files itself into
      form = makeForm(anchor, 'blink', 100 + ctx.index);
      WORLDS.aisle.build(form, ctx);
      form.finish();
    },

    matter: () => form,

    update(frame) {
      const { t, u, calm, camera, lang, dur } = frame;
      // once the next stage is on screen the decision is no longer given: it is all done
      const decision = frame.decision ?? (u >= dur ? { value: frame.choices?.vlan ?? 20, at: AUTO } : null);
      const plan = outcome(decision);
      const tau = plan ? u - plan.at : -1;
      state = { u, plan, tau, dur };
      const mix = u > dur / 2 ? frame.mix : 0; // only the way out takes the aisle apart

      direct(frame, plan, tau);

      const time = calm ? t * 0.3 : t;
      const home = pointAt(stageCoord(t)).map((v, n) => v - anchor[n]);
      const upright = camera.aspect < 1;
      // upright and with reduced motion, the packet waits where the lens can see it
      let seen = null;
      if (calm && upright) {
        const shot = shotAt(t, { calm, portrait: true, aspect: camera.aspect });
        const tan = Math.tan((camera.fov * Math.PI) / 360);
        way.set((0.06 - shot.x) * tan * camera.aspect, (0.46 - shot.y) * tan, -1).applyQuaternion(camera.quaternion).normalize();
        seen = [0, 1, 2].map((n) => camera.position.getComponent(n) - anchor[n] + way.getComponent(n) * 11);
      }
      const pose = packetPose(u, plan, home, upright, calm, seen);
      // and it lets go of the packet as the path sets off again
      const free = 1 - smooth(12.8, 13.8, u);
      const offset = pose.p.map((v, n) => (v - home[n]) * free);
      const scale = lerp(1, pose.scale, free);

      shared.uTime.value = time;
      shared.uCalm.value = calm ? 1 : 0;
      shared.uCam.value.set(camera.position.x - anchor[0], camera.position.y - anchor[1], camera.position.z - anchor[2]);
      shared.uCube.value.set(home[0] + offset[0], home[1] + offset[1], home[2] + offset[2]);
      shared.uPower.value = smooth(-0.6, 1.6, u);
      shared.uLeave.value = smooth(0.06, 0.6, mix);
      const radius = waveRadius(u, plan);
      shared.uWave.value = radius;
      shared.uChosen.value = radius < 0 ? 0 : plan.carried;

      const height = frame.height ?? 800;
      const quality = frame.quality ?? 2;
      const departing = mix > 0;
      aisle.update({
        calm, mix, in: smooth(-0.2, 1.5, u), surge: 1 - smooth(1.5, 3.2, u), tall: camera.aspect < 1, height, quality, departing, mine: plan?.carried ?? 20,
        run: plan && tau >= plan.times.exit ? clamp((tau - plan.times.exit) / (calm ? 0.01 : RIDE)) : -1,
      });
      gear.update({ u, plan, tau, lang, calm, hover: buttons?.pick ?? 0 });
      // the switch comes out of its rack with everything else
      gear.objects[0].position.x = gear.home ?? (gear.home = gear.objects[0].position.x);
      gear.objects[0].position.x -= 1.75 * smooth(0.02, 0.3, mix);
      // and, once out, draws into itself
      gear.objects[0].scale.setScalar(Math.max(0.001, 1 - smooth(0.18, 0.42, mix)));
      gear.objects[0].visible = mix < 0.42;
      // the wall is built on the axis of the screen, which the engine offsets to place the cube
      const shot = shotAt(t, { calm, portrait: camera.aspect < 1, aspect: camera.aspect });
      const tan = Math.tan((camera.fov * Math.PI) / 360);
      way.set(-shot.x * tan * camera.aspect, -shot.y * tan, -1).applyQuaternion(camera.quaternion);
      leaving.update({ mix, height, on: departing, lens: { at: shared.uCam.value.toArray(), way: way.toArray() } });
      group.visible = u > -0.1;
      buttons?.show(u >= CUE_FROM && !plan && mix === 0 && u < dur - 3.6);

      return { open: 0, cube: offset, scale, matter: u < HANDED };
    },

    // The frame in hand: untagged until the clamp, then with the tag it was given.
    packet() {
      const { u, plan, tau, dur } = state;
      if (!plan) return packetAt(3, { vlan: null });
      if (u >= dur) return packetAt(3, { vlan: plan.carried, resent: plan.dropped });
      return packetAt(3, inHand(plan, tau));
    },

    sound(graph) { sound?.play(graph, state.u, state.plan, state.dur ?? ctx.dur); },

    leave() { buttons?.show(false); },

    dispose() {
      aisle?.dispose();
      gear?.dispose();
      buttons?.dispose();
      sound?.dispose();
      aisle = gear = leaving = buttons = sound = form = null;
    },
  };
}
