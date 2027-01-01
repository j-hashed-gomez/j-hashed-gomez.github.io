// Stage 5, 2016: the perimeter. A wall of beams in the dark reads the packet: the cube
// parts, its layers come out of it with their real bytes, and a plane of lit air reads them
// one at a time. Then you choose the port. 23 is refused with a reset: you are thrown back,
// and the request goes again. 443 lets you through, sealed in a TLS record, to a load
// balancer that breaks the seal: behind it the HTTP can be read, which is where the capture
// of the journey is taken. Then the inner wall's beams thicken into the stones of the next
// stage.
// Everything drawn here is a function of the frame.
import { makeForm } from '../core/form.js';
import { shotAt, pointAt, stageCoord } from '../core/path.js';
import { lerp, smooth, clamp, monotone } from '../core/math.js';
import { resetFor, sealed, hex } from '../core/packet.js';
import { WORLDS } from './worlds.js';
import {
  CUE_FROM, AUTO, OPEN, READ_FROM, LAYER_TIME, FOLD, SOLIDIFY, OVER, PORTS,
  WALL_Z, BALANCER_Z, LINTEL, FLOOR, gateX, gateHalf, OTHER, outcome, inHand, sealTimes, cubePose, splitAt, sinkFrom, keepIn,
} from './05-atos.plan.js';
import { createPerimeter } from './05-atos.art.js';
import { createProps } from './05-atos.props.js';
import { bytesOf } from './05-atos.plates.js';
import { createSound } from './05-atos.sound.js';
import { createSeams } from './05-atos.seams.js';

// the card: in early enough to be read for four seconds, out as the header turns (u 17)
const CARD = [12.1, 18.4];
const CARD_GONE = 17;

const look = { bg: '030001', haze: '120205', key: 'ffc0c0', rim: 'ff2d4a', accent: 'ff4058', density: 0.02 };

const TEXT = {
  es: {
    other: 'otro origen', telnet: 'telnet', https: 'https', balancer: 'balanceador · termina TLS', sealed: 'TLS 1.3 · cifrado', plain: 'TLS terminado · HTTP en claro',
    refused: 'conexión rechazada', again: 'retransmisión', port: 'puerto',
  },
  en: {
    other: 'another host', telnet: 'telnet', https: 'https', balancer: 'load balancer · ends TLS', sealed: 'TLS 1.3 · encrypted', plain: 'TLS ended · HTTP in the clear',
    refused: 'connection refused', again: 'retransmission', port: 'port',
  },
};

export default function createScene(ctx) {
  const { THREE, anchor, group } = ctx;
  const tall = typeof innerWidth === 'number' && innerHeight > innerWidth;
  const G = gateX(tall);
  // a sideways phone: the route bar and the card take much more of the height
  const low = !tall && typeof innerHeight === 'number' && innerHeight <= 450;
  let set = null;
  let props = null;
  let sound = null;
  let seams = null;
  let form = null;
  let buttons = null;
  let state = { u: 0, plan: null, tau: -1, choices: {} };
  // what the last update left for the moment of drawing, when the camera is final
  let hud = null;

  const rig = new THREE.PerspectiveCamera();
  const plain = new THREE.PerspectiveCamera();
  const glance = new THREE.Quaternion();

  // [seconds, eye, aim, fov], relative to where the packet rests
  const BASE = tall ? [
    [1.6, [0.8, -0.8, 21], [0, 0.6, -6], 54], [2.5, [0, 0.1, 14.6], [0, 0, 0], 52], [7.9, [0, 0.1, 15], [0, -0.1, 0], 52],
    [8.8, [0, 1.4, 16], [0, -0.5, -5], 52], [12.3, [0, 1.2, 15.2], [0, -0.6, -5], 52], [18, [0, 1.2, 15], [0, -0.6, -5], 52],
  ] : [
    [1.2, [2.6, -1.7, 15.5], [-0.6, 0.6, -6], 46], [2.8, [0.25, 0.3, 10.6], [0, -0.1, 0], 40], [3.6, [-0.15, 0.15, 11.4], [0, -0.05, 0], 40], [7.9, [-0.15, 0.15, 11.2], [0, -0.05, 0], 40],
    [8.8, [0, 1.0, 11.6], [0, -0.7, -5], 43], [12.3, [0, 0.7, 10.4], [0, -0.75, -5], 43], [18, [0, 0.7, 10.2], [0, -0.75, -5], 43],
  ];
  const curves = [0, 1, 2, 3, 4, 5, 6].map((c) => monotone(BASE.map(([t, eye, aim, fov]) => [t, [...eye, ...aim, fov][c]])));
  const flat = (eye, aim, fov) => [...eye, ...aim, fov];
  // past the gate, its posts behind the lens: the balancer and what stands behind it
  // (on a wide screen it looks a little to the left, so that the machine stands clear of the card)
  const THROUGH = tall ? flat([G, 0.4, -5.9], [G, -1.5, BALANCER_Z], 80) : flat([G - 0.5, 0.6, -5.9], [G - 1.2, low ? -1.0 : -1.5, BALANCER_Z], low ? 62 : 58);
  // then it lifts a little, as the stones grow behind
  const RISE = tall ? flat([G, 0.1, -5.6], [G * 0.6, 0.6, -20], 70) : flat([G - 1.6, 0.1, -5.6], [G - 1.4, -0.3, -20], 55);
  const FACING = tall ? flat([-G * 0.3, 0.9, 13], [-G * 0.7, -0.8, WALL_Z], 50) : flat([-G * 0.2, 0.3, 7.4], [-G * 0.7, -0.7, WALL_Z], 42);
  const BACK = tall ? flat([-0.4, 1.3, 15], [-0.5, -0.8, -5], 52) : flat([-0.9, 0.9, 10.6], [-1.3, -0.9, -4], 43);
  const blend = (v, to, k) => { for (let i = 0; i < 7; i++) v[i] = lerp(v[i], to[i], k); };

  // The camera: the engine's own path on the way in and out, this scene's in between.
  function direct(frame, plan, tau) {
    const { camera, calm, u } = frame;
    const weight = smooth(0.1, 2.0, u) * (1 - smooth(15.9, 18.4, u));
    if (weight <= 0) return;
    // for less movement: the reading view, then the choosing view, and one slow change
    const v = calm
      ? curves.map((c) => lerp(c(7.9), c(12.3), smooth(7.9, 9.8, u)))
      : curves.map((c) => c(u));
    let through = 0;
    if (plan) {
      const T = plan.times;
      const speed = calm ? 1.8 : 1;
      const arrive = (from, to) => smooth(from, from + (to - from) * speed, tau);
      if (plan.refused) {
        blend(v, FACING, calm ? 0 : arrive(0, T.wall + 0.5));
        blend(v, BACK, calm ? 0 : arrive(T.back, T.back + 1.0));
        through = arrive(T.go2, T.clamp + 0.2);
      } else through = arrive(T.go, T.clamp + 0.2);
    }
    // on a screen squarer than the one the shots were set for, it stands further back
    const narrow = tall ? Math.max(1, 0.47 / camera.aspect) : Math.max(1, 1.72 / camera.aspect);
    for (let n = 0; n < 3; n++) v[n] = v[n + 3] + (v[n] - v[n + 3]) * narrow;
    if (through > 0) {
      // past the gate it cannot stand back without the posts coming in: it opens the lens
      const wider = (to) => [...to.slice(0, 6), (Math.atan(Math.tan((to[6] * Math.PI) / 360) * (tall ? narrow : Math.max(1, 1.6 / camera.aspect))) * 360) / Math.PI];
      const past = wider(THROUGH);
      // it lines up with the opening before it gets there, so that no post crosses the view
      const lined = Math.min(1, through * 2);
      for (const i of [0, 3]) v[i] = lerp(v[i], past[i], lined);
      for (const i of [1, 2, 4, 5, 6]) v[i] = lerp(v[i], past[i], through);
      blend(v, wider(RISE), smooth(SOLIDIFY + 0.9, SOLIDIFY + 2.6, u) * through);
    }

    // the same shot the engine took, to keep the visitor's own glance and its framing
    const shot = shotAt(frame.t, { calm, portrait: camera.aspect < 1, aspect: camera.aspect });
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
    if (!calm && plan?.refused) {
      // the refusal is felt once: a kick, and under three swings a second as it dies
      const s = tau - plan.times.wall;
      if (s > 0 && s < 1) {
        const k = Math.exp(-s * 5) * (1 - s) * smooth(0, 0.04, s);
        rig.rotateX(0.018 * k * Math.cos(s * 14));
        rig.rotateZ(0.012 * k * Math.cos(s * 12));
        rig.translateZ(0.8 * k);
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
      b.style.cssText = 'position:fixed;left:0;top:0;padding:0;margin:0;background:transparent;border:0;border-radius:6px;cursor:pointer;color:transparent;touch-action:none;';
      // a finger or a mouse that moves is not a press: hand it to the canvas, which is
      // where swipes and looking around are read
      let start = null, handed = false;
      b.addEventListener('pointerdown', (e) => { start = e.button > 0 ? null : { x: e.clientX, y: e.clientY }; handed = false; });
      b.addEventListener('pointermove', (e) => {
        if (!start || handed || Math.hypot(e.clientX - start.x, e.clientY - start.y) <= 10) return;
        handed = true;
        const pass = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: e.pointerId, pointerType: e.pointerType, button: 0, clientX: x, clientY: y, bubbles: true }));
        pass('pointerdown', start.x, start.y);
        pass('pointermove', e.clientX, e.clientY);
        start = null;
      });
      // a key (detail 0) is a press, whatever a finger did on this button before
      b.addEventListener('click', (e) => { e.stopPropagation(); if (!handed || e.detail === 0) ctx.act?.(port); handed = false; });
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

  // The card is gone before the header names the next year. The room it is given, and the
  // stage's own clock for it, stay as the engine has them; only the words go out.
  let faded = null;
  function clearCard(u) {
    const card = typeof document === 'undefined' ? null : document.getElementById('card');
    const k = u < CARD_GONE - 0.4 || u > 19.4 ? 1 : 1 - smooth(CARD_GONE - 0.4, CARD_GONE, u);
    if (faded) faded.style.filter = '';
    faded = null;
    if (!card || k === 1) return;
    card.style.filter = `opacity(${k.toFixed(3)})`;
    faded = card;
    // if the engine stops drawing this scene, the card is given back
    const watch = () => {
      if (!faded) return;
      if (!group.visible) { faded.style.filter = ''; faded = null; } else requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  }

  const portBytes = (port) => `${hex(port >> 8)} ${hex(port & 0xff)}`;

  // on a narrow screen on its side the gates' names hang lower, clear of the header
  const signAt = (port) => {
    const [x, y, z] = props.signAt(port);
    return [x, y - (low && innerWidth <= 700 ? 0.5 : 0), z];
  };

  // The words of the set and of the packet. Which ones, and how strongly; where those of
  // the packet go is settled at the moment of drawing (compose, below).
  function write(frame, plan, tau, pose, packet, said) {
    const { u, lang, calm } = frame;
    const t = TEXT[lang];
    const { words } = props;

    // the gates' names: dim while the layers are read and while a reset is on screen
    const answering = plan?.refused ? smooth(plan.times.wall - 0.1, plan.times.wall + 0.2, tau) * (1 - smooth(plan.times.go2, plan.times.go2 + 0.4, tau)) : 0;
    const lit = smooth(0.8, 1.5, u) * (1 - smooth(SOLIDIFY, SOLIDIFY + 0.6, u))
      * (1 - 0.9 * smooth(OPEN, OPEN + 0.4, u) * (1 - smooth(FOLD + 0.2, FOLD + 0.6, u))) * (1 - (tall ? 0.85 : 0.4) * answering);
    const signs = PORTS.map((port, i) => {
      const over = buttons?.pick === port;
      const name = port === 23 ? t.telnet : t.https;
      props.signs[i].show(`sign:${port}:${lang}:${over}`, () => words([[String(port), '#ffffff', 2.2], [name, over ? '#ffffff' : '#ff8a98', 1]], { frame: over ? '#ffffff' : '#ff2d4a' }),
        signAt(port), tall ? 0.31 : 0.33, lit);
      return lit;
    });
    const T = plan?.times;
    // only once the packet is on its way: behind the glass before that, it read as a ghost
    props.named.show(`balancer:${lang}`, () => words([[t.balancer, '#cfe0ff', 1]]), [G + (low ? 0.3 : 0), -2.68 - (calm ? 0 : sunk(u, plan)), BALANCER_Z + 1.33], 0.28,
      plan ? smooth(T.cross - 0.2, T.clamp, tau) * (1 - smooth(0, 1.2, sunk(u, plan))) : 0, tall ? 2.9 : 3.5);

    props.other.show(`other:${lang}`, () => words([
      [`${t.other} ${OTHER.from} → :23`, '#ffffff', 0.9],
      [`TCP RST · ${t.refused}`, '#ff5a6e', 1],
    ], { frame: '#ff2d4a', fill: 'rgba(14,2,5,.92)' }), said);

    const out = { pose, signs, plan, tau, calm };
    if (!plan) {
      for (const slip of [props.tag, props.answer, props.readout, props.seal]) slip.show('', null, 0);
      return out;
    }
    // under the cube: the port in the bytes, once chosen
    const port = plan.refused && tau < T.resend ? 23 : 443;
    const again = plan.refused && tau >= T.resend;
    const id = bytesOf(packet, 'IPv4').slice(4, 6).map(hex).join(' ');
    props.tag.show(`tag:${lang}:${port}:${again}:${id}`, () => words([
      ...(again ? [[`${t.again} · IP id ${id}`, '#ffd98a', 0.9]] : []),
      [`TCP dport ${portBytes(port)} = ${port}`, '#ffc25a', 1],
    ]), smooth(0, 0.3, tau) * (1 - smooth(T.cross, T.cross + 0.4, tau)));

    // what comes back from the gate that refuses
    if (plan.refused) {
      const rst = resetFor(inHand(plan, 0, frame.choices));
      const tcp = bytesOf(rst, 'TCP');
      props.answer.show(`rst:${lang}`, () => words([
        [`TCP RST · ${t.refused}`, '#ff5a6e', 1.35],
        ['198.51.100.20:23 → 192.0.2.86:49152', '#ffffff', 0.85],
        [tcp.slice(0, 10).map(hex).join(' '), '#ffc25a', 0.9],
        [tcp.slice(10).map(hex).join(' '), '#ffc25a', 0.9],
      ], { frame: '#ff2d4a', fill: 'rgba(14,2,5,.95)' }), smooth(T.wall, T.wall + 0.12, tau) * (1 - smooth(T.resend, T.resend + 0.3 * T.k, tau)));
    } else props.answer.show('', null, 0);

    // the record it travels in, and what the balancer lets be read
    const seal = sealTimes(plan);
    const record = bytesOf(sealed(inHand(null, -1, frame.choices)), 'TLS');
    props.seal.show(`seal:${lang}`, () => words([
      [t.sealed, '#dbe6ff', 1],
      [`${record.slice(0, 5).map(hex).join(' ')} ${record.slice(5, 9).map(hex).join(' ')}…`, '#8fa6ff', 0.9],
    ], { frame: '#6f8cff' }), smooth(seal.closed, seal.closed + 0.2, tau) * (1 - smooth(seal.open - 0.1, seal.open, tau)));
    const http = String.fromCharCode(...bytesOf(inHand(null, -1, frame.choices), 'HTTP')).split('\r\n');
    props.readout.show(`http:${lang}`, () => words([
      [t.plain, '#9fd4ff', 0.9],
      [http[0], '#ffffff', 1.25],
      [http[1], '#c9d6ee', 0.95],
    ], { frame: '#5fa8ff' }), smooth(T.open + 0.1, T.open + 0.35, tau) * (1 - smooth(16.1, 16.6, u)));
    return out;
  }

  // how far down the balancer has gone
  const sunk = (u, plan) => { const k = smooth(sinkFrom(plan), sinkFrom(plan) + 0.8, u); return 7 * k * k; };
  const scratch = new THREE.Vector3();

  // how far from the cube's centre, in its radii, a slip keeps: nearer, the glass bends it in
  const GLASS = 1.5;
  const at3 = new THREE.Vector3();
  const up = new THREE.Vector3();

  // Called as the world starts to be drawn: the camera is final, so the buttons, the signs
  // and the packet's words can be put where they fit.
  function compose(camera) {
    buttons?.place(camera);
    if (!hud) return;
    const { pose, signs, plan, tau, calm } = hud;
    const W = innerWidth, H = innerHeight;
    const screen = (x, y, z) => {
      at3.set(x + anchor[0], y + anchor[1], z + anchor[2]).project(camera);
      return [(at3.x * 0.5 + 0.5) * W, (0.5 - at3.y * 0.5) * H, at3.z];
    };
    // (a narrow screen on its side has the header's buttons on a second row)
    const top = tall ? 100 : W <= 640 ? 74 : H <= 600 ? 56 : 74;
    const foot = H - (tall ? 82 : 56);

    // a sign that would run under the header goes out instead
    PORTS.forEach((port, i) => {
      const mesh = props.signs[i].mesh;
      if (!mesh.visible) return;
      const at = signAt(port);
      const y = screen(at[0], at[1] + mesh.scale.y / 2, at[2])[1];
      mesh.material.uniforms.uFade.value = signs[i] * smooth(top - 34, top - 4, y);
    });
    if (!plan && !props.other.mesh.visible) return;

    const line = clamp(Math.min(W / (tall ? 24 : 58), H / (tall ? 48 : 28)), 12.5, 24);
    // Everything that is read about a packet stands in one place, under the header: the
    // stranger refused on 23, the reset, the record and what comes out of it, one at a
    // time. The gates' signs keep to the sides of it and the cube stays under it.
    const room = (slip, grow, widest) => {
      let size = slip.measure(line * grow, Math.min(W - 16, widest));
      let left = 8, right = W - 8;
      PORTS.forEach((port, i) => {
        const mesh = props.signs[i].mesh;
        if (!mesh.visible || mesh.material.uniforms.uFade.value < 0.1) return;
        const at = signAt(port);
        const [sx, high] = screen(at[0], at[1] + mesh.scale.y / 2, at[2]);
        if (high > top + size.h + 4) return; // it passes over this sign
        const edge = Math.abs(screen(at[0] + mesh.scale.x / 2, at[1], at[2])[0] - sx);
        if (port === 23) left = Math.max(left, sx + edge + 6);
        else right = Math.min(right, sx - edge - 6);
      });
      if (right - left < size.w) size = slip.measure(line * grow, Math.max(160, right - left));
      // (a side that closes in moves it over; it never leaves the screen)
      const x = clamp(clamp(W / 2, left + size.w / 2, right - size.w / 2), size.w / 2 + 8, W - size.w / 2 - 8);
      slip.place(x, top + size.h / 2 + 2, size.w, size.h);
    };
    const aside = (slip, grow, widest) => {
      // as wide as the cube leaves it, but never so narrow that the bytes cannot be read
      const [x, y] = screen(...pose.p);
      up.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(1.34 * pose.scale);
      const right = x + Math.abs(y - screen(pose.p[0] + up.x, pose.p[1] + up.y, pose.p[2] + up.z)[1]) * GLASS;
      const size = slip.measure(line * grow, Math.min(widest, Math.max(248, W - 14 - right)));
      const mesh = props.signs[1].mesh, at = signAt(443);
      const under = mesh.visible ? screen(at[0], at[1] - mesh.scale.y / 2, at[2])[1] + 4 : top;
      slip.place(W - size.w / 2 - 8, Math.max(top, under) + size.h / 2 + 2, size.w, size.h);
    };
    const widest = tall ? W - 16 : Math.max(280, W * 0.36);
    if (props.other.mesh.visible) room(props.other, 1, widest);
    if (!plan) return;

    const [cx, cy] = screen(...pose.p);
    up.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(1.34 * pose.scale);
    const R = Math.abs(cy - screen(pose.p[0] + up.x, pose.p[1] + up.y, pose.p[2] + up.z)[1]);
    const put = (slip, x, y, size) => slip.place(clamp(x, size.w / 2 + 8, W - size.w / 2 - 8), clamp(y, top + size.h / 2, foot - size.h / 2), size.w, size.h);

    if (props.tag.mesh.visible) {
      const s = props.tag.measure(line, W - 16);
      // under the cube; a sideways phone has no room there, so beside it. It does not
      // change sides as the packet travels
      if (low) put(props.tag, cx - R * GLASS - s.w / 2, cy - R * 1.1, s);
      else put(props.tag, cx, cy + R * GLASS + s.h / 2, s);
    }
    if (props.seal.mesh.visible) room(props.seal, 1, widest);
    if (props.readout.mesh.visible) room(props.readout, 1.15, widest);
    if (props.answer.mesh.visible) (low ? aside : room)(props.answer, lerp(0.85, 1.12, calm ? 1 : smooth(plan.times.wall, plan.times.back, tau)), widest);
  }

  // The four plates: out of the parted cube one after another, then read one at a time, the
  // one being read unrolled and the others folded to their title.
  function setLayers(frame, pose) {
    const { u, lang, choices } = frame;
    // the frame as it reaches the wall; the port is not chosen yet
    const packet = inHand(null, -1, choices);
    const { plates } = props.setPlates(packet, lang);
    const centre = tall ? [0, -1.2, 0] : [1.05, -0.05, 0];
    const gap = 0.1;
    const lit = plates.map((p, i) => {
      const from = READ_FROM + i * LAYER_TIME;
      const to = i === 3 ? FOLD + 1 : from + LAYER_TIME;
      return (i === 0 ? smooth(from - 0.25, from + 0.05, u) : smooth(from - 0.15, from + 0.15, u)) * (1 - smooth(to - 0.15, to + 0.15, u));
    });
    const high = plates.map((p, i) => lerp(p.head, p.h, lit[i]));
    let y = centre[1] + (high.reduce((a, h) => a + h, 0) + gap * 3) / 2;

    // the light: one pass for each layer, down through the cube and the layer it reads
    const layer = clamp(Math.floor((u - READ_FROM) / LAYER_TIME), 0, 3);
    const pass = clamp((u - READ_FROM) / LAYER_TIME - layer);
    const reading = u >= READ_FROM && u < READ_FROM + 4 * LAYER_TIME;
    const scan = reading ? smooth(0, 0.18, pass) * (1 - smooth(0.78, 0.98, pass)) : 0;
    const high0 = Math.max(pose.p[1] + 1.4, y + 0.2), low = Math.min(pose.p[1] - 1.4, y - high.reduce((a, h) => a + h, 0) - gap * 3 - 0.2);
    const scanY = lerp(high0, low, clamp(pass / 0.96));

    plates.forEach((p, i) => {
      const mesh = props.plates[i];
      const rise = smooth(OPEN + 0.25 + i * 0.14, OPEN + 0.9 + i * 0.14, u);
      const back = smooth(FOLD + (3 - i) * 0.05, FOLD + 0.35 + (3 - i) * 0.05, u);
      const out = rise * (1 - back);
      const to = [centre[0], y - high[i] / 2, (1.5 - i) * 0.12];
      y -= high[i] + gap;
      mesh.visible = out > 0.004;
      if (!mesh.visible) return;
      // from the mouth of the cube, where it stands when they leave it
      const from = back > 0 ? pose.p : [0, -0.3, 0.6];
      mesh.position.set(...from.map((v, n) => lerp(v, to[n], out)));
      const size = lerp(0.16, 1, out);
      mesh.scale.set(p.w * size, high[i] * size, 1);
      const m = mesh.material.uniforms;
      // on the way back they are gone before they could be seen through the glass
      m.uFade.value = back > 0 ? out * out * out : smooth(0, 0.35, out);
      m.uCut.value = high[i] / p.h;
      m.uLit.value = lit[i];
      m.uSize.value.set(p.w, p.h);
      m.uScanY.value = anchor[1] + scanY;
      m.uScan.value = scan;
    });
    return { scanY, scan };
  }

  return {
    look,
    style: 0,
    // the scene answers with its own sound; a click before the gates ask does not choose
    cue: { id: 'dport', hint: 'port', from: CUE_FROM, auto: AUTO, value: 443, quiet: true, strict: true },

    async load() {
      set = createPerimeter(THREE, { tall });
      seams = createSeams(THREE);
      group.add(seams.mesh);
      props = createProps(THREE, { tall });
      group.add(...set.objects, ...props.objects);
      buttons = createButtons();
      set.hardware.onBeforeRender = (renderer, scene, camera) => compose(camera);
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
      U.uPower.value = smooth(0.15, 1.4, u) * (1 - smooth(SOLIDIFY + 0.9, SOLIDIFY + 2.4, u));
      U.uGone.value = Math.max(1 - smooth(0.1, 1.0, u), smooth(SOLIDIFY + 1.6, SOLIDIFY + 3.0, u));
      U.uShort.value = smooth(SOLIDIFY + 0.2, SOLIDIFY + 1.6, u);
      U.uStone.value = smooth(SOLIDIFY, SOLIDIFY + 0.12, u);
      // the gates: both shut, until one is allowed through
      let shut443 = 1, cross = 0;
      if (plan) {
        const T = plan.times;
        if (plan.refused) {
          cross = smooth(T.wall - 0.35, T.wall, tau) * (1 - smooth(T.go2 - 0.2, T.go2 + 0.5, tau));
          shut443 = 1 - smooth(T.go2 - 0.15, T.go2 + 0.45, tau);
        } else shut443 = 1 - smooth(0, T.go + 0.35, tau);
      }
      U.uClose23.value = 1;
      U.uClose443.value = shut443;
      U.uCross.value = cross;
      let pass = 0, dim = 0;
      if (plan) {
        const T = plan.times;
        const go = plan.refused ? T.go2 : T.go;
        pass = 0.85 * smooth(go - 0.2, go + 0.3, tau);
        if (plan.refused) dim = 0.6 * smooth(0, T.wall, tau);
      }
      U.uPass.value = pass;
      U.uDim.value = dim;

      const layers = setLayers(frame, pose);
      set.update({ u, scanY: layers.scanY, scan: layers.scan, quality: frame.quality ?? 2 });
      // the cube answers the light as it goes through it
      const touched = layers.scan * Math.exp(-(((layers.scanY - pose.p[1]) / 0.75) ** 2));
      if (!calm) {
        // it swells, and is pressed flat where the light goes through it
        pose.scale *= 1 + 0.16 * touched;
        pose.squash = [pose.squash[0] * (1 + 0.1 * touched), pose.squash[1] * (1 - 0.1 * touched)];
        pose.p = [pose.p[0] + 0.09 * touched * Math.sin(u * 31), pose.p[1], pose.p[2]];
      }

      // what 23 answers to someone else: not shown over the visitor's own refusal
      const said = smooth(OTHER.hit, OTHER.hit + 0.25, u) * (1 - smooth(OTHER.hit + 1.8, OTHER.hit + 2.3, u))
        * (plan ? 1 - smooth(-0.4, 0, tau) : 1);

      // the seal and the balancer
      let dark = 0;
      if (plan) {
        const seal = sealTimes(plan);
        dark = smooth(seal.from, seal.from + 0.25, tau) * (1 - smooth(seal.open, seal.open + 0.2, tau));
      }
      let closed = 0, broken = -1, grip = 0, served = 0, hit = null;
      if (plan) {
        const T = plan.times;
        const seal = sealTimes(plan);
        closed = smooth(seal.from, seal.closed, tau);
        grip = smooth(T.clamp - 0.4, T.clamp, tau) * (1 - smooth(T.open + 0.25, T.open + 0.8, tau));
        // with less movement nothing is thrown about
        if (tau >= seal.open) broken = calm ? 9 : tau - seal.open;
        served = smooth(T.clear - 0.3, T.clear + 0.3, tau);
        if (plan.refused && !calm) hit = { at: [-G, -0.75, WALL_Z + 1.4], s: tau - T.wall };
      }
      // the stranger's blow on the gate is as big as the visitor's own, and plays until theirs
      if (!calm && u >= OTHER.hit && !(hit && hit.s >= 0)) hit = { at: [-G, FLOOR + 1.4, WALL_Z + 1.5], s: u - OTHER.hit };
      // with less movement the balancer does not sink: it goes out where it stands
      const down = sunk(u, plan);
      const fade = smooth(0.8, 1.8, u) * (1 - smooth(OVER + 0.6, OVER + 1.8, u)) * (calm ? 1 - Math.min(1, down / 7) : 1);
      props.setHardware({ cube: pose.p, scale: pose.scale, sealed: closed, broken, clamp: grip, served, fade, hit, u, calm, sunk: calm ? 0 : down, camera, scanY: layers.scanY, scan: layers.scan });
      props.traffic.draw(u, { calm, said });
      seams.draw(u, dur, time, calm);
      hud = write(frame, plan, tau, pose, packet, said);
      clearCard(u);

      group.visible = u > -0.2;
      buttons?.show(u >= CUE_FROM && !plan && u < SOLIDIFY);

      let offset = pose.p.map((v, n) => v - home[n]);
      // the stage 6 camera is coming in: the packet stays on a narrow screen
      camera.updateMatrixWorld();
      const back = keepIn(pose.p.map((v, n) => v + anchor[n]), camera, scratch);
      if (back) offset = offset.map((v, n) => v + back[n] * smooth(SOLIDIFY + 1.6, SOLIDIFY + 2.6, u));
      // the matter brings the wall in; from then on the scene draws it itself
      return { open: 0, card: CARD, cube: offset, scale: pose.scale, squash: calm ? null : pose.squash, matter: u < 1.9 && frame.mix > 0,
        split: splitAt(u), sealed: dark, scan: layers.scan > 0.001 ? [anchor[1] + layers.scanY, layers.scan] : null };
    },

    // The packet in hand: what was sent, the reset that answers 23, the request sent again.
    packet() {
      const { plan, tau, choices } = state;
      return inHand(plan, tau, choices);
    },

    sound(graph) { sound?.play(graph, state.u, state.plan); },

    leave() { buttons?.show(false); clearCard(0); },

    dispose() {
      clearCard(0);
      set?.dispose();
      seams?.dispose();
      props?.dispose();
      buttons?.dispose();
      sound?.dispose();
      set = props = buttons = sound = seams = form = hud = null;
    },
  };
}

