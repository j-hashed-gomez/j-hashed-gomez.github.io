// Stage 5, 2016: the perimeter. A wall of beams in the dark reads the packet: the cube
// opens and its layers float apart with their real bytes while a sheet of light goes down
// them. Then you choose the port. 23 is refused with a reset: you are thrown back, and the
// request goes again. 443 lets you through, sealed in TLS, to a load balancer that breaks
// the seal: behind it the HTTP can be read, which is where the capture of the journey is
// taken. Then the inner wall's beams turn into the stones of the next stage.
// Everything drawn here is a function of the frame.
import { makeForm } from '../core/form.js';
import { shotAt, pointAt, stageCoord } from '../core/path.js';
import { lerp, smooth, clamp, monotone } from '../core/math.js';
import { resetFor, hex } from '../core/packet.js';
import { WORLDS } from './worlds.js';
import {
  CUE_FROM, AUTO, OPEN, READ_FROM, READ_TO, FOLD, SOLIDIFY, PORTS,
  WALL_Z, BALANCER_Z, LINTEL, FLOOR, gateX, gateHalf, outcome, inHand, cubePose,
} from './05-atos.plan.js';
import { createPerimeter } from './05-atos.art.js';
import { createProps } from './05-atos.props.js';
import { bytesOf } from './05-atos.plates.js';
import { createSound } from './05-atos.sound.js';

const look = { bg: '030001', haze: '120205', key: 'ffc0c0', rim: 'ff2d4a', accent: 'ff4058', density: 0.02 };

const TEXT = {
  es: {
    telnet: 'telnet', https: 'https', balancer: 'balanceador · termina TLS', sealed: 'TLS · cifrado', plain: 'TLS terminado · HTTP en claro',
    refused: 'conexión rechazada', again: 'retransmisión', port: 'puerto',
  },
  en: {
    telnet: 'telnet', https: 'https', balancer: 'load balancer · ends TLS', sealed: 'TLS · encrypted', plain: 'TLS ended · HTTP in the clear',
    refused: 'connection refused', again: 'retransmission', port: 'port',
  },
};

export default function createScene(ctx) {
  const { THREE, anchor, group } = ctx;
  const tall = typeof innerWidth === 'number' && innerHeight > innerWidth;
  // a sideways phone: the header takes much more of the height
  const low = !tall && typeof innerHeight === 'number' && innerHeight <= 600;
  const G = gateX(tall);
  let set = null;
  let props = null;
  let sound = null;
  let form = null;
  let buttons = null;
  let state = { u: 0, plan: null, tau: -1, choices: {} };

  const rig = new THREE.PerspectiveCamera();
  const plain = new THREE.PerspectiveCamera();
  const glance = new THREE.Quaternion();

  // [seconds, eye, aim, fov], relative to where the packet rests
  const BASE = tall ? [
    [1.6, [0.8, -0.8, 21], [0, 0.6, -6], 54], [2.7, [0, 0.1, 15.3], [0, 0, 0], 52], [6.3, [0, 0.1, 15], [0, 0, 0], 52],
    [7.2, [0, 1.4, 16], [0, -0.5, -5], 52], [9.4, [0, 1.2, 15.2], [0, -0.6, -5], 52], [15, [0, 1.2, 15], [0, -0.6, -5], 52],
  ] : [
    [1.6, [2.6, -1.7, 15.5], [-0.6, 0.6, -6], 46], [2.7, [0.25, 0.25, 11.7], [0, -0.05, 0], 40], [6.3, [-0.15, 0.15, 11.3], [0, -0.05, 0], 40],
    [7.2, [0, 1.0, 11.6], [0, -0.7, -5], 43], [9.4, [0, 0.7, 10.4], [0, -0.75, -5], 43], [15, [0, 0.7, 10.2], [0, -0.75, -5], 43],
  ];
  const curves = [0, 1, 2, 3, 4, 5, 6].map((c) => monotone(BASE.map(([t, eye, aim, fov]) => [t, [...eye, ...aim, fov][c]])));
  const flat = (eye, aim, fov) => [...eye, ...aim, fov];
  // looking through the open gate at the balancer
  const THROUGH = tall ? flat([G * 0.95, 0.7, 3.8], [G * 0.95, -0.9, BALANCER_Z], 52) : flat([G * 0.82, 0.3, -0.3], [G * 0.58, -0.9, BALANCER_Z], 46);
  const AFTER = tall ? flat([G * 0.95, 0.5, 2.5], [G * 0.95, -0.8, -12], 52) : flat([G * 0.8, 0.15, -1.4], [G * 0.42, -0.9, -12], 46);
  const FACING = tall ? flat([-G * 0.5, 0.9, 12.5], [-G * 0.75, -0.8, WALL_Z], 49) : flat([-G * 0.45, 0.2, 5.6], [-G * 0.82, -0.7, WALL_Z], 40);
  const BACK = tall ? flat([-0.4, 1.3, 14.5], [-0.5, -0.8, -5], 52) : flat([-1.4, 0.9, 10], [-1.6, -0.9, -4], 42);
  const blend = (v, to, k) => { for (let i = 0; i < 7; i++) v[i] = lerp(v[i], to[i], k); };

  // The camera: the engine's own path on the way in and out, this scene's in between.
  function direct(frame, plan, tau) {
    const { camera, calm, u } = frame;
    const weight = smooth(0.1, 2.0, u) * (1 - smooth(13.4, 16.8, u));
    if (weight <= 0) return;
    // for less movement: the reading view, then the choosing view, and one slow change
    const v = calm
      ? curves.map((c) => lerp(c(6.3), c(9.4), smooth(6.3, 8.2, u)))
      : curves.map((c) => c(u));
    if (plan) {
      const T = plan.times;
      const speed = calm ? 1.8 : 1;
      const arrive = (from, to) => smooth(from, from + (to - from) * speed, tau);
      if (plan.refused) {
        blend(v, FACING, calm ? 0 : arrive(T.go, T.wall));
        blend(v, BACK, calm ? 0 : arrive(T.back, T.back + 0.7));
        blend(v, THROUGH, arrive(T.go2, T.clamp));
        blend(v, AFTER, arrive(T.clamp, T.clear));
      } else {
        blend(v, THROUGH, arrive(T.go, T.clamp));
        blend(v, AFTER, arrive(T.clamp, T.clear));
      }
    }

    // the same shot the engine took, to keep the visitor's own glance and its framing
    const shot = shotAt(frame.t, { calm, portrait: camera.aspect < 1, aspect: camera.aspect });
    plain.position.fromArray(shot.position);
    plain.up.set(Math.sin(shot.roll), Math.cos(shot.roll), 0);
    plain.lookAt(...shot.target);
    glance.copy(plain.quaternion).invert().multiply(camera.quaternion);

    // on a screen squarer than the one the shots were set for, it stands further back
    const narrow = tall ? Math.max(1, 0.47 / camera.aspect) : Math.max(1, 1.72 / camera.aspect);
    rig.position.set(v[0], v[1], v[2]);
    const aim = [v[3], v[4], v[5]];
    rig.position.set(...[0, 1, 2].map((n) => aim[n] + (v[n] - aim[n]) * narrow + anchor[n]));
    rig.lookAt(aim[0] + anchor[0], aim[1] + anchor[1], aim[2] + anchor[2]);
    // the engine offsets the frame to place the cube; turn back so that the aim is centred
    const tan = Math.tan((v[6] * Math.PI) / 360);
    rig.rotateY(-Math.atan(shot.x * tan * camera.aspect));
    rig.rotateX(Math.atan(shot.y * tan));
    if (!calm && plan?.refused) {
      // the refusal is felt once
      const s = tau - plan.times.wall;
      if (s > 0 && s < 0.8) {
        const k = Math.exp(-s * 6) * (1 - s / 0.8) * smooth(0, 0.03, s);
        rig.rotateX(0.014 * k * Math.cos(s * 30));
        rig.translateZ(0.5 * k);
      }
    }
    camera.position.lerp(rig.position, weight);
    camera.quaternion.copy(plain.quaternion).slerp(rig.quaternion, weight).multiply(glance);
    camera.fov = lerp(camera.fov, v[6], weight);
    camera.updateProjectionMatrix();
  }

  // Real buttons over the two gates, for the mouse, the finger and the keyboard.
  function createButtons() {
    const canvas = document.getElementById('stage');
    if (!canvas) return null;
    const box = document.createElement('div');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'TCP port');
    box.style.cssText = 'position:fixed;left:0;top:0;display:none;';
    let hover = 0, focus = 0;
    const list = PORTS.map((port) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.port = String(port);
      b.textContent = `${port}`;
      b.setAttribute('aria-label', `TCP ${port}`);
      b.style.cssText = 'position:fixed;left:0;top:0;padding:0;margin:0;background:transparent;border:0;border-radius:6px;cursor:pointer;color:transparent;touch-action:manipulation;';
      b.addEventListener('click', (e) => { e.stopPropagation(); ctx.act?.(port); });
      b.addEventListener('focus', () => { focus = port; });
      b.addEventListener('blur', () => { focus = 0; });
      b.addEventListener('pointerenter', () => { hover = port; });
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
        const half = gateHalf(tall) + 0.4;
        PORTS.forEach((port, i) => {
          const x = port === 23 ? -G : G;
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const [dx, y] of [[-half, FLOOR], [half, FLOOR], [-half, LINTEL + 1.3], [half, LINTEL + 1.3]]) {
            corner.set(x + dx + anchor[0], y + anchor[1], WALL_Z + 0.5 + anchor[2]).project(camera);
            const px = (corner.x * 0.5 + 0.5) * innerWidth, py = (0.5 - corner.y * 0.5) * innerHeight;
            x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
          }
          x0 = Math.max(0, x0);
          x1 = Math.min(innerWidth, x1);
          // clear of the header and of the route at the foot
          y0 = Math.max(96, y0);
          y1 = Math.min(innerHeight - 110, y1);
          const st = list[i].style;
          st.transform = `translate(${x0.toFixed(1)}px, ${y0.toFixed(1)}px)`;
          st.width = `${Math.max(44, x1 - x0).toFixed(1)}px`;
          st.height = `${Math.max(44, y1 - y0).toFixed(1)}px`;
        });
      },
      dispose() {
        cancelAnimationFrame(watching);
        box.remove();
      },
    };
  }

  const portBytes = (port) => `${hex(port >> 8)} ${hex(port & 0xff)}`;

  // The words in the world.
  function write(frame, plan, tau, pose, packet) {
    const { u, lang, calm } = frame;
    const t = TEXT[lang];
    const { words } = props;
    const [x, y, z] = pose.p;
    const r = 1.34 * pose.scale;
    const unit = tall ? 0.3 : 0.25;
    // the slips that follow the packet keep their size on screen wherever the camera stands
    const eye = frame.camera.position;
    const held = (p) => unit * clamp(Math.hypot(eye.x - anchor[0] - p[0], eye.y - anchor[1] - p[1], eye.z - anchor[2] - p[2]) / (tall ? 15 : 11.5), 0.45, 1.3);

    // no slip wider than the screen is at its depth
    const across = (p) => 1.84 * frame.camera.aspect * Math.tan((frame.camera.fov * Math.PI) / 360)
      * Math.hypot(eye.x - anchor[0] - p[0], eye.y - anchor[1] - p[1], eye.z - anchor[2] - p[2]);

    // the gates' names
    const lit = smooth(2.0, 2.8, u) * (1 - smooth(SOLIDIFY, SOLIDIFY + 0.6, u));
    PORTS.forEach((port, i) => {
      const over = buttons?.pick === port;
      const name = port === 23 ? t.telnet : t.https;
      props.signs[i].show(`sign:${port}:${lang}:${over}`, () => words([[String(port), '#ffffff', 2.2], [name, over ? '#ffffff' : '#ff8a98', 1]], { frame: over ? '#ffffff' : '#ff2d4a' }),
        props.signAt(port), tall ? 0.31 : 0.33, lit * (1 - 0.85 * smooth(OPEN, OPEN + 0.5, u) * (1 - smooth(FOLD, FOLD + 0.5, u))));
    });
    props.named.show(`balancer:${lang}`, () => words([[t.balancer, '#cfe0ff', 1]]), [G, -3.02, BALANCER_Z + 1.25], 0.34, lit, tall ? 2.7 : 3.3);

    // under the cube: the port in the bytes, once chosen
    if (!plan) {
      props.tag.show('none', () => words([[' ', '#000']]), [0, 0, 0], unit, 0);
    } else {
      const T = plan.times;
      const port = plan.refused && tau < T.resend ? 23 : 443;
      const again = plan.refused && tau >= T.resend;
      const fade = smooth(0, 0.3, tau) * (1 - smooth(T.cross - 0.4, T.cross, tau));
      const id = bytesOf(packet, 'IPv4').slice(4, 6).map(hex).join(' ');
      props.tag.show(`tag:${lang}:${port}:${again}`, () => words([
        ...(again ? [[`${t.again} · IP id ${id}`, '#ffd98a', 0.85]] : []),
        [`TCP dport ${portBytes(port)} = ${port}`, COLOURS_TCP, 1],
      ]), [x, y - r - 0.45 * (again ? 1.3 : 1), z], held([x, y, z]), fade, across([x, y, z]));
    }

    // what comes back from the gate that refuses
    if (plan?.refused) {
      const T = plan.times;
      const sent = inHand(plan, 0, frame.choices);
      const rst = resetFor(sent);
      const tcp = bytesOf(rst, 'TCP');
      const fade = smooth(T.wall, T.wall + 0.15, tau) * (1 - smooth(T.go2 + 0.2, T.go2 + 0.6, tau));
      // it leaves the gate and travels to the packet
      const k = smooth(T.wall + 0.1, T.back + 0.15, tau);
      const from = [-G, 0.55, WALL_Z + 1];
      const to = tall ? [x + 0.1, y + r + 1.0, z] : [x + r + 3.1 * held([x, y, z]) / unit, y + 0.3, z];
      const at = from.map((n, i) => lerp(n, to[i], calm ? 1 : k));
      props.answer.show(`rst:${lang}`, () => words([
        [`TCP RST · ${t.refused}`, '#ff5a6e', 1.35],
        ['198.51.100.20:23 → 192.0.2.86:49152', '#ffffff', 0.85],
        [tcp.slice(0, 10).map(hex).join(' '), '#ffc25a', 0.85],
        [tcp.slice(10).map(hex).join(' '), '#ffc25a', 0.85],
      ], { frame: '#ff2d4a', fill: 'rgba(14,2,5,.94)' }), at, held(at) * lerp(0.75, 1, k), fade, Math.min(tall ? across(at) : across(at) * 0.42, 9));
    } else {
      props.answer.show('none', () => words([[' ', '#000']]), [0, 0, 0], unit, 0);
    }

    // the seal, and what the balancer lets be read
    if (plan) {
      const T = plan.times;
      const start = plan.refused ? T.go2 : T.fold;
      const on = smooth(start, start + 0.45, tau);
      const sealedFade = on * (1 - smooth(T.clamp, T.open, tau));
      props.seal.show(`seal:${lang}`, () => words([[t.sealed, '#dbe6ff', 1]]), [x, y + r + 0.45, z], held([x, y, z]), sealedFade, 5);
      const read = smooth(T.open, T.open + 0.5, tau) * (1 - smooth(SOLIDIFY - 0.3, SOLIDIFY + 0.3, u));
      const http = String.fromCharCode(...bytesOf(inHand(null, -1, frame.choices), 'HTTP')).split('\r\n');
      const where = tall ? [G * 0.95, 1.55, -9.4] : [G * 0.95, low ? 1.2 : 1.55, -9.6];
      props.readout.show(`http:${lang}`, () => words([
        [t.plain, '#9fd4ff', 0.9],
        [http[0], '#ffffff', 1.25],
        [http[1], '#c9d6ee', 0.95],
      ], { frame: '#5fa8ff' }), where, low ? 0.25 : 0.27, read, tall ? Math.min(4.4, across(where)) : 6);
    } else {
      props.seal.show('none', () => words([[' ', '#000']]), [0, 0, 0], unit, 0);
      props.readout.show('none', () => words([[' ', '#000']]), [0, 0, 0], unit, 0);
    }
  }

  function setLayers(frame, pose) {
    const { u, lang, choices } = frame;
    // the frame as it reaches the wall; the port is not chosen yet
    const packet = inHand(null, -1, choices);
    const { plates, height } = props.setPlates(packet, lang);
    const centre = tall ? [0, -1.05, 0] : [0.95, -0.05, 0];
    // the sheet goes down from above the top pane to below the last
    const top = centre[1] + height / 2 + 0.35, bottom = centre[1] - height / 2 - 0.35;
    const read = clamp((u - READ_FROM) / (READ_TO - READ_FROM));
    const eased = read * read * (3 - 2 * read) * 0.35 + read * 0.65;
    const scanY = u < READ_FROM ? top : lerp(top, bottom, eased);
    const scan = smooth(READ_FROM - 0.5, READ_FROM - 0.1, u) * (1 - smooth(READ_TO + 0.05, READ_TO + 0.4, u));
    plates.forEach((p, i) => {
      const mesh = props.plates[i];
      // out of the cube one after another, the outermost layer first; back the same way
      const out = smooth(OPEN + i * 0.13, OPEN + 0.65 + i * 0.13, u) * (1 - smooth(FOLD + (3 - i) * 0.06, FOLD + 0.4 + (3 - i) * 0.06, u));
      mesh.visible = out > 0.004;
      if (!mesh.visible) return;
      const to = [centre[0], centre[1] + p.y, (1.5 - i) * 0.12];
      mesh.position.set(...pose.p.map((v, n) => lerp(v, to[n], out)));
      const s = lerp(0.12, 1, out);
      mesh.scale.set(p.w * s, p.h * s, 1);
      const m = mesh.material.uniforms;
      m.uFade.value = smooth(0, 0.6, out);
      m.uScanY.value = anchor[1] + scanY;
      m.uScan.value = scan;
    });
    // with no pane out there is nothing for the sheet to read but the cube
    return { scanY, scan };
  }

  return {
    look,
    style: 0,
    // the scene answers with its own sound; a click before the gates ask does not choose
    cue: { id: 'dport', hint: 'port', from: CUE_FROM, auto: AUTO, value: 443, quiet: true, strict: true },

    async load() {
      set = createPerimeter(THREE, { tall });
      props = createProps(THREE, { tall });
      group.add(...set.objects, ...props.objects);
      buttons = createButtons();
      set.hardware.onBeforeRender = (renderer, scene, camera) => buttons?.place(camera);
      sound = createSound();
      form = makeForm(anchor, 'laser', 100 + ctx.index);
      WORLDS.laser.build(form, ctx);
      form.finish();
    },

    matter: () => form,

    update(frame) {
      const { t, u, calm, camera, dur } = frame;
      // once the next stage is on screen the decision is no longer given: it is all done
      const decision = frame.decision ?? (u >= dur ? { value: frame.choices?.dport ?? 443, at: AUTO } : null);
      const plan = outcome(decision);
      const tau = plan ? u - plan.at : -1;
      state = { u, plan, tau, choices: frame.choices ?? {} };

      direct(frame, plan, tau);

      const time = calm ? t * 0.3 : t;
      const home = pointAt(stageCoord(t)).map((v, n) => v - anchor[n]);
      const pose = cubePose(u, plan, tall, calm, home);
      const packet = inHand(plan, tau, frame.choices);

      const U = set.uniforms;
      U.uU.value = u;
      U.uTime.value = time;
      U.uCamL.value.set(camera.position.x - anchor[0], camera.position.y - anchor[1], camera.position.z - anchor[2]);
      U.uPower.value = smooth(1.2, 3.0, u) * (1 - smooth(SOLIDIFY + 0.2, SOLIDIFY + 1.2, u));
      U.uGone.value = Math.max(1 - smooth(0.6, 1.7, u), smooth(SOLIDIFY + 0.4, SOLIDIFY + 1.8, u));
      U.uShort.value = smooth(SOLIDIFY - 0.1, SOLIDIFY + 0.9, u);
      // the gates: both shut, until one is allowed through
      let shut23 = 1, shut443 = 1, cross = 0;
      if (plan) {
        const T = plan.times;
        if (plan.refused) {
          cross = smooth(T.wall - 0.35, T.wall + 0.05, tau) * (1 - smooth(T.go2 - 0.2, T.go2 + 0.5, tau));
          shut443 = 1 - smooth(T.go2 - 0.15, T.go2 + 0.45, tau);
        } else shut443 = 1 - smooth(T.fold, T.go + 0.35, tau);
      }
      U.uClose23.value = shut23;
      U.uClose443.value = shut443;
      U.uCross.value = cross;

      const layers = setLayers(frame, pose);
      set.update({ scanY: layers.scanY, scan: layers.scan, quality: frame.quality ?? 2 });

      // the seal and the balancer
      let sealed = 0, broken = 0, grip = 0, served = 0;
      if (plan) {
        const T = plan.times;
        const start = plan.refused ? T.go2 : T.fold;
        sealed = smooth(start, start + 0.45, tau) * (1 - smooth(T.open + 0.55, T.open + 0.75, tau));
        grip = smooth(T.clamp - 0.45, T.clamp, tau) * (1 - smooth(T.open + 0.5, T.open + 1.1, tau));
        broken = smooth(T.open, T.open + 0.8, tau);
        served = smooth(T.clear - 0.3, T.clear + 0.3, tau);
      }
      const fade = smooth(0.8, 1.8, u) * (1 - smooth(SOLIDIFY, SOLIDIFY + 1.1, u));
      props.setHardware({ cube: pose.p, scale: pose.scale, sealed, broken, clamp: grip, served, fade, scanY: layers.scanY, scan: layers.scan });
      write(frame, plan, tau, pose, packet);

      group.visible = u > -0.2;
      buttons?.show(u >= CUE_FROM && !plan && u < dur - 4);

      const offset = pose.p.map((v, n) => v - home[n]);
      // the matter brings the wall in; from then on the scene draws it itself
      return { open: 0, cube: offset, scale: pose.scale, squash: calm ? null : pose.squash, matter: u < 1.9 && frame.mix > 0 };
    },

    // The packet in hand: what was sent, the reset that answers 23, the request sent again.
    packet() {
      const { u, plan, tau, choices } = state;
      return inHand(plan, u < SOLIDIFY ? tau : 99, choices);
    },

    sound(graph) { sound?.play(graph, state.u, state.plan); },

    leave() { buttons?.show(false); },

    dispose() {
      set?.dispose();
      props?.dispose();
      buttons?.dispose();
      sound?.dispose();
      set = props = buttons = sound = form = null;
    },
  };
}

const COLOURS_TCP = '#ffc25a';
