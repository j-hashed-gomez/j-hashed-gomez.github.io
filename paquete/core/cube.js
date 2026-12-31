// The protagonist: a glass cube with the packet's real bytes floating inside it.
// Closed it is one cube; opened, one pane of glass per protocol layer.
import * as THREE from '../lib/three.module.min.js';
import { rng, ease, clamp } from './math.js';

const MAX_BYTES = 192;
const LAYER_COLORS = {
  tape: ['#ff4a5a', '#ffe95a', '#48f0ff'],
  ebcdic: ['#b8ffc8', '#4dff86', '#2fd06a', '#1fae58'],
  ip: ['#a996ff', '#4fe6ff', '#ffbe4a', '#ffffff'],
};

export const layerColor = (packet, i) => LAYER_COLORS[packet.encoding][i % LAYER_COLORS[packet.encoding].length];

function roundedBox(w, h, d, r, seg = 20) {
  const geo = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const half = [w / 2 - r, h / 2 - r, d / 2 - r];
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)];
    const q = v.map((x, k) => clamp(x, -half[k], half[k]));
    const dir = new THREE.Vector3(v[0] - q[0], v[1] - q[1], v[2] - q[2]).normalize();
    p.setXYZ(i, q[0] + dir.x * r, q[1] + dir.y * r, q[2] + dir.z * r);
    n.setXYZ(i, dir.x, dir.y, dir.z);
  }
  return geo;
}

const GLASS_VERT = /* glsl */`
varying vec3 vN, vV, vObj, vPos;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = -mv.xyz;
  vObj = normal;
  vPos = position;
  gl_Position = projectionMatrix * mv;
}`;

// Far faces: what lies behind, bent and split into colours by the glass.
const BACK_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tBg;
uniform vec2 uRes;
uniform vec3 uAccent;
uniform float uFade;
varying vec3 vN, vV, vObj, vPos;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 off = -n.xy * 0.05 * uFade;
  vec3 col = vec3(texture2D(tBg, uv + off * 0.85).r, texture2D(tBg, uv + off).g, texture2D(tBg, uv + off * 1.18).b);
  float facing = abs(dot(n, v));
  col = col * mix(1.0, 0.26, uFade) + uAccent * (0.003 + pow(1.0 - facing, 2.0) * 0.035) * uFade;
  float mx = max(max(abs(vObj.x), abs(vObj.y)), abs(vObj.z));
  float line = exp(-pow((1.0 - mx - 0.16) * 16.0, 2.0));
  col += uAccent * line * 0.2 * uFade;
  gl_FragColor = vec4(col, 1.0);
}`;

// Near faces: only light — rim, reflections and the bright bevels.
const FRONT_FRAG = /* glsl */`
precision highp float;
uniform vec3 uAccent;
uniform float uFade, uTime;
varying vec3 vN, vV, vObj, vPos;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  vec3 r = reflect(-v, n);
  float fres = pow(1.0 - abs(dot(n, v)), 3.0);
  float mx = max(max(abs(vObj.x), abs(vObj.y)), abs(vObj.z));
  float bevel = smoothstep(0.01, 0.2, 1.0 - mx);
  float line = exp(-pow((1.0 - mx - 0.17) * 13.0, 2.0));
  // reflections of two soft studio strips
  float strip = smoothstep(0.82, 0.99, r.y) * 0.5 + smoothstep(0.965, 1.0, dot(r, normalize(vec3(-0.7, 0.25, 0.65)))) * 0.9;
  float sheen = 0.5 + 0.5 * sin(dot(vPos, vec3(1.3, 1.9, 0.7)) * 1.6 - uTime * 0.7);
  vec3 col = uAccent * (fres * 0.55 + bevel * 0.16 + line * (0.4 + sheen * 0.8));
  col += vec3(1.0) * (line * sheen * sheen * 0.55 + strip * 0.3 + fres * 0.08);
  gl_FragColor = vec4(col * uFade, 1.0);
}`;

function atlas() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d');
  g.font = '600 34px ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  for (let b = 0; b < 256; b++) g.fillText(b.toString(16).padStart(2, '0').toUpperCase(), (b % 16) * 64 + 32, Math.floor(b / 16) * 64 + 34);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

function glow() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Where each byte sits when the cube is closed, and when its layer is pulled apart.
export function arrange(packet, portrait) {
  const count = Math.min(packet.bytes.length, MAX_BYTES);
  const side = Math.ceil(Math.cbrt(count) - 1e-9);
  const order = rng(7);
  const cells = Array.from({ length: side ** 3 }, (_, i) => i);
  const closed = [];
  for (let i = 0; i < count; i++) {
    const cell = cells.splice(Math.floor(order() * cells.length), 1)[0];
    const xyz = [cell % side, Math.floor(cell / side) % side, Math.floor(cell / side / side)];
    closed.push(xyz.map((v) => ((v + 0.5) / side - 0.5) * 1.62));
  }
  const CELL = 0.205;
  const panes = packet.layers.map((layer) => {
    const cols = Math.ceil(Math.sqrt(layer.length * (portrait ? 3.2 : 1.1)));
    const rows = Math.ceil(layer.length / cols);
    return { ...layer, cols, rows, w: cols * CELL + 0.3, h: rows * CELL + 0.3 };
  });
  const gap = portrait ? 0.66 : 0.3;
  const length = panes.reduce((a, p) => a + (portrait ? p.h : p.w), 0) + gap * (panes.length - 1);
  let at = -length / 2;
  panes.forEach((p, i) => {
    const size = portrait ? p.h : p.w;
    const mid = at + size / 2;
    p.centre = portrait ? [0, -mid, (i - panes.length / 2) * 0.12] : [mid, 0, (i - panes.length / 2) * 0.22];
    at += size + gap;
  });
  const open = [];
  panes.forEach((p) => {
    for (let k = 0; k < p.length && open.length < count; k++) {
      open.push([
        p.centre[0] + ((k % p.cols) - (p.cols - 1) / 2) * CELL,
        p.centre[1] - (Math.floor(k / p.cols) - (p.rows - 1) / 2) * CELL,
        p.centre[2],
      ]);
    }
  });
  return { count, closed, open, panes };
}

export function createCube() {
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  scene.add(group);
  const accent = new THREE.Color();
  const shared = { tBg: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uAccent: { value: accent }, uTime: { value: 0 } };
  const glass = () => {
    const fade = { value: 1 };
    const back = new THREE.ShaderMaterial({ vertexShader: GLASS_VERT, fragmentShader: BACK_FRAG, side: THREE.BackSide,
      uniforms: { ...shared, uFade: fade }, depthTest: false, depthWrite: false });
    const front = new THREE.ShaderMaterial({ vertexShader: GLASS_VERT, fragmentShader: FRONT_FRAG, uniforms: { ...shared, uFade: fade },
      transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
    return { back, front, fade };
  };

  const shellMat = glass();
  const shellGeo = roundedBox(2, 2, 2, 0.2);
  const shellBack = new THREE.Mesh(shellGeo, shellMat.back);
  const shellFront = new THREE.Mesh(shellGeo, shellMat.front);
  shellBack.renderOrder = 1;
  shellFront.renderOrder = 6;
  group.add(shellBack, shellFront);

  const panes = [0, 1, 2, 3].map(() => {
    const m = glass();
    const back = new THREE.Mesh(new THREE.BufferGeometry(), m.back);
    const front = new THREE.Mesh(back.geometry, m.front);
    back.renderOrder = 2;
    front.renderOrder = 5;
    group.add(back, front);
    return { back, front, fade: m.fade, key: '' };
  });

  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  const attr = (name, width) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BYTES * width), width);
    geo.setAttribute(name, a);
    return a;
  };
  const sides = ['A', 'B'].map((s) => ({ pos: attr(`aPos${s}`, 3), open: attr(`aOpen${s}`, 3), color: attr(`aColor${s}`, 3), byte: attr(`aByte${s}`, 1) }));
  const meta = attr('aMeta', 2);
  const r = rng(11);
  for (let i = 0; i < MAX_BYTES; i++) meta.array.set([i, r()], i * 2);
  const glyphUniforms = {
    tAtlas: { value: atlas() }, uMix: { value: 0 }, uOpen: { value: 0 }, uTime: { value: 0 }, uRead: { value: 0 },
    uCountA: { value: 1 }, uCountB: { value: 1 },
  };
  const glyphs = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: glyphUniforms, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec3 aPosA, aPosB, aOpenA, aOpenB, aColorA, aColorB;
      attribute float aByteA, aByteB;
      attribute vec2 aMeta;
      uniform float uMix, uOpen, uTime, uRead, uCountA, uCountB;
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        // Each byte is rewritten at its own moment while one world turns into the next.
        float k = clamp(uMix * 1.8 - aMeta.y * 0.8, 0.0, 1.0);
        bool next = k > 0.5;
        float byte = next ? aByteB : aByteA;
        float count = next ? uCountB : uCountA;
        float alive = step(aMeta.x, count - 0.5);
        float flip = 1.0 - sin(k * 3.14159265);
        vec3 p = mix(mix(aPosA, aPosB, k), mix(aOpenA, aOpenB, k), uOpen);
        p += vec3(sin(uTime * 0.9 + aMeta.y * 30.0), cos(uTime * 0.7 + aMeta.y * 50.0), sin(uTime * 0.6 + aMeta.y * 70.0)) * 0.035 * (1.0 - uOpen);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float read = exp(-pow(mod(aMeta.x - uRead + count * 0.5, count) - count * 0.5, 2.0) * 0.12);
        float size = mix(0.19, 0.205, uOpen) * (1.0 + read * 0.35) * length(modelMatrix[0].xyz);
        mv.xy += position.xy * vec2(size * max(flip, 0.12), size) * alive;
        gl_Position = projectionMatrix * mv;
        vUv = (vec2(mod(byte, 16.0), 15.0 - floor(byte / 16.0)) + uv) / 16.0;
        float depth = clamp(0.55 + (mv.z - (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).z) * 0.75, 0.09, 1.25);
        vColor = mix(aColorA, aColorB, k) * (mix(depth, 1.0, uOpen) + read * 1.8 + (1.0 - flip) * 1.2);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tAtlas;
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        float a = texture2D(tAtlas, vUv).a;
        if (a < 0.02) discard;
        gl_FragColor = vec4(vColor * a * 1.15, 1.0);
      }`,
  }));
  glyphs.frustumCulled = false;
  glyphs.renderOrder = 4;
  group.add(glyphs);

  const halo = glow();
  const sprite = (scale, order) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
    s.scale.setScalar(scale);
    s.renderOrder = order;
    group.add(s);
    return s;
  };
  const core = sprite(1.5, 3);
  const aura = sprite(6.5, 0);

  const loaded = [null, null];
  let shapeKey = '';
  let layout = [null, null];
  function load(side, packet, portrait) {
    const key = `${packet.encoding}:${packet.bytes.join()}:${portrait}`;
    if (loaded[side] === key) return;
    loaded[side] = key;
    const a = arrange(packet, portrait);
    layout[side] = a;
    const s = sides[side];
    const color = new THREE.Color();
    for (let i = 0; i < a.count; i++) {
      s.pos.array.set(a.closed[i], i * 3);
      s.open.array.set(a.open[i], i * 3);
      const layer = packet.layers.findIndex((l) => i >= l.start && i < l.start + l.length);
      color.set(layerColor(packet, layer));
      s.color.array.set([color.r, color.g, color.b], i * 3);
      s.byte.array[i] = packet.bytes[i];
    }
    for (const x of Object.values(s)) x.needsUpdate = true;
    (side ? glyphUniforms.uCountB : glyphUniforms.uCountA).value = a.count;
  }

  return {
    scene,
    group,
    // The panes of the layout being shown, for the labels.
    panes: () => shapeKey ? layout[shapeKey.startsWith('0') ? 0 : 1].panes : [],
    update({ from, to, mix, open, time, t, look, background, width, height, portrait, camera }) {
      load(0, from, portrait);
      load(1, to, portrait);
      shared.tBg.value = background;
      shared.uRes.value.set(width, height);
      shared.uTime.value = time;
      accent.set(`#${look.accent}`);
      const o = ease(open);
      const breathe = 1 + 0.012 * Math.sin(time * 1.7);
      // Closed it turns slowly; open it faces the camera so the bytes can be read.
      const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.34 + 0.12 * Math.sin(time * 0.31), 0.62 + time * 0.16 + mix * Math.PI / 2, 0.06 * Math.sin(time * 0.23)));
      group.quaternion.copy(spin).slerp(camera.quaternion, o);
      group.scale.multiplyScalar(breathe);
      shellMat.fade.value = 1 - clamp(o * 2.2);
      shellBack.visible = shellFront.visible = o < 0.45;
      shellBack.scale.setScalar(1 + o * 0.5);
      shellFront.scale.copy(shellBack.scale);
      glyphUniforms.uMix.value = mix;
      glyphUniforms.uOpen.value = o;
      glyphUniforms.uTime.value = time;
      glyphUniforms.uRead.value = (t * 16) % Math.max(1, (mix > 0.5 ? layout[1] : layout[0]).count);
      const side = mix > 0.5 ? 1 : 0;
      shapeKey = `${side}`;
      const list = layout[side].panes;
      panes.forEach((pane, i) => {
        const p = list[i];
        pane.back.visible = pane.front.visible = !!p && o > 0.02;
        if (!p || o <= 0.02) return;
        const key = `${p.w.toFixed(2)}x${p.h.toFixed(2)}`;
        if (pane.key !== key) {
          pane.back.geometry.dispose();
          pane.back.geometry = pane.front.geometry = roundedBox(p.w, p.h, 0.24, 0.09, 8);
          pane.key = key;
        }
        pane.back.position.set(...p.centre).multiplyScalar(o);
        pane.front.position.copy(pane.back.position);
        pane.fade.value = clamp(o * 1.4 - 0.1) * 0.5;
      });
      core.material.color.copy(accent).multiplyScalar(0.09 * (1 - o));
      aura.material.color.copy(accent).multiplyScalar(0.07 * (1 - o * 0.7));
      core.scale.setScalar(1.5 * (1 + 0.08 * Math.sin(time * 2.1)));
    },
  };
}
