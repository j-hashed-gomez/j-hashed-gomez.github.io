// The switch of stage 4 and what happens at it: the ports of three VLANs, the uplink, the
// patch leads, and above it the frame's own header, byte by byte, as machined blocks that
// part to take the four bytes of an 802.1Q tag. Every byte comes from the packet model.
// Inside the group, x runs along the face, y is up and z comes out into the aisle.
import { rng, clamp, lerp, smooth } from '../core/math.js';
import { packetAt } from '../core/packet.js';
import { shader, instanced, linear, PLAIN_VERT } from './04-ambar.art.js';
import {
  SWITCH, BLOCKS, TRUNK_S, PORT_V, VLANS, VLAN_HEX, TRUNK_VLANS, CLAMP, onSwitch,
} from './04-ambar.plan.js';

const W = 2.34;
const H = 1.07;
const FRONT_Z = 0.07; // the face stands a little proud of the servers
const PX = 1024 / W;
const CW = 1024;
const CH = Math.round(H * PX);
const toX = (s) => (s + W / 2) * PX;
const toY = (v) => (H / 2 - v) * PX;
const FONT = 'ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace';

export const BLOCK_W = 0.5;
const PORT = { w: 0.092, h: 0.082, dx: 0.115, dy: 0.135 };
const ports = () => {
  const out = [];
  for (const vlan of VLANS) {
    for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) out.push({ s: BLOCKS[vlan] + (i - 1.5) * PORT.dx, v: PORT_V + (0.5 - j) * PORT.dy, w: PORT.w, h: PORT.h, vlan });
  }
  for (let j = 0; j < 2; j++) out.push({ s: TRUNK_S, v: PORT_V + (0.5 - j) * PORT.dy, w: 0.17, h: PORT.h, vlan: 0, live: j === 0 });
  return out;
};

// The plain account of a drop is two lines each: on a phone they are set one under the other.
const TEXT = {
  es: {
    dst: 'MAC destino', src: 'MAC origen', type: 'tipo · IPv4',
    notes: (v) => [['el troncal no lleva', `la VLAN ${v}`], ['trama descartada,', 'sin aviso'], ['sin respuesta: se retransmite', 'por el puerto de la VLAN 20']],
  },
  en: {
    dst: 'destination MAC', src: 'source MAC', type: 'type · IPv4',
    notes: (v) => [['the trunk does not', `carry VLAN ${v}`], ['frame dropped,', 'no notice'], ['no answer: retransmitting', 'by the VLAN 20 port']],
  },
};

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

// The face: its metal (colour) and what glows on it (labels and the frames of the VLANs).
function paintFace() {
  const [base, g] = canvas(CW, CH);
  const [lit, e] = canvas(CW, CH);
  const r = rng(4200);
  g.fillStyle = '#4a525c';
  g.fillRect(0, 0, CW, CH);
  for (let i = 0; i < 900; i++) {
    const tone = 56 + r() * 50;
    g.fillStyle = `rgb(${tone},${tone + 6},${tone + 14})`;
    g.fillRect(r() * CW, r() * CH, 20 + r() * 160, 1);
  }
  g.fillStyle = '#c9d4e0';
  g.fillRect(0, 0, CW, 3);
  g.fillStyle = '#06080b';
  g.fillRect(0, CH - 7, CW, 7);
  e.fillStyle = '#000';
  e.fillRect(0, 0, CW, CH);

  // the ports nobody is asking about
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 24; i++) {
      const x = 46 + i * 37 + Math.floor(i / 6) * 12, y = 36 + j * 40;
      g.fillStyle = '#aab4c0';
      g.fillRect(x - 2, y - 2, 30, 32);
      g.fillStyle = '#020304';
      g.fillRect(x, y, 26, 28);
      g.fillStyle = '#3c3a26';
      g.fillRect(x + 5, y + 2, 16, 4);
    }
  }
  for (const vlan of VLANS) {
    const x = toX(BLOCKS[vlan] - BLOCK_W / 2), w = BLOCK_W * PX;
    const y = toY(PORT_V + 0.175), h = 0.35 * PX;
    g.fillStyle = '#10141a';
    g.fillRect(x, y, w, h);
    e.strokeStyle = `#${VLAN_HEX[vlan]}`;
    e.lineWidth = 5;
    e.strokeRect(x, y, w, h);
    e.fillStyle = `#${VLAN_HEX[vlan]}`;
    e.textAlign = 'center';
    e.textBaseline = 'middle';
    e.font = `700 50px ${FONT}`;
    e.fillText(`VLAN ${vlan}`, toX(BLOCKS[vlan]), toY(PORT_V - 0.295));
  }
  // the uplink says what it carries, as a port description would
  e.textAlign = 'center';
  e.textBaseline = 'middle';
  e.fillStyle = '#eaf4ff';
  e.strokeStyle = '#9fb4c8';
  e.lineWidth = 4;
  e.strokeRect(toX(TRUNK_S - 0.135), toY(PORT_V + 0.175), 0.27 * PX, 0.35 * PX);
  e.font = `700 38px ${FONT}`;
  e.fillText('TRUNK', toX(TRUNK_S), toY(PORT_V - 0.245));
  e.font = `700 34px ${FONT}`;
  e.fillText(TRUNK_VLANS.join(' · '), toX(TRUNK_S), toY(PORT_V - 0.355));
  return [base, lit];
}

const FACE_FRAG = /* glsl */`
uniform sampler2D tBase, tGlow;
uniform float uMineVlan, uPick, uAsk;
varying vec3 vP, vN;
varying vec2 vUv;
void main() {
  vec3 t = texture2D(tBase, vUv).rgb;
  vec4 g = texture2D(tGlow, vUv);
  vec3 col = lit(vP, vN, t * t * 0.34, t.g * t.g * 0.7);
  float s = (vUv.x - 0.5) * ${W.toFixed(3)};
  float block = s < ${(BLOCKS[10] + 0.29).toFixed(3)} ? 10.0 : s < ${(BLOCKS[20] + 0.29).toFixed(3)} ? 20.0 : s < ${(BLOCKS[30] + 0.29).toFixed(3)} ? 30.0 : 0.0;
  float level = 0.8;
  // asking: the three breathe in turn; answered: yours stays
  if (block > 0.0) {
    level += uAsk * 0.35 * (0.5 + 0.5 * sin(uTime * 2.4 - block * 0.21));
    if (uPick > 0.0) level = abs(block - uPick) < 1.0 ? 1.7 : 0.55;
    if (uMineVlan > 0.0) level = abs(block - uMineVlan) < 1.0 ? 1.7 : 0.14;
  }
  col += pow(g.rgb, vec3(2.2)) * level * uPower;
  gl_FragColor = vec4(air(col, vP), 1.0);
}`;

const PART_VERT = /* glsl */`
attribute vec3 aTint;
varying vec3 vP, vN, vTint;
void main() {
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vP = world.xyz - uOrigin;
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  vTint = aTint;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const PART_FRAG = /* glsl */`
uniform float uGloss;
varying vec3 vP, vN, vTint;
void main() {
  vec3 col = lit(vP, normalize(vN), vTint, uGloss);
  gl_FragColor = vec4(air(col, vP), 1.0);
}`;

const CABLE_VERT = /* glsl */`
attribute vec3 aTint;
varying vec3 vP, vN, vTint;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vP = world.xyz - uOrigin;
  vN = normalize(mat3(modelMatrix) * normal);
  vTint = aTint;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const LAMP_VERT = /* glsl */`
attribute vec4 aLamp; // s v vlan seed
uniform float uMineVlan;
varying vec3 vColor;
void main() {
  float vlan = aLamp.z;
  float busy = step(0.62, fract(aLamp.w * 7.3 + floor(uTime * (uCalm > 0.5 ? 0.5 : 6.0)) * 0.618 * (0.4 + aLamp.w)))
    * step(0.35, fract(uTime * (0.23 + aLamp.w * 0.2) + aLamp.w));
  vec3 c = vlan > 0.0 ? vlanColor(vlan) : vec3(0.5, 0.75, 1.0);
  float level = 0.25 + busy * 1.1;
  if (uMineVlan > 0.0 && vlan > 0.0) level = abs(vlan - uMineVlan) < 1.0 ? 1.2 + busy : 0.02;
  vColor = c * level * uPower * (1.0 - smoothstep(0.0, 0.4, uLeave));
  vec3 p = vec3(aLamp.x, aLamp.y, ${(FRONT_Z + 0.004).toFixed(3)}) + position * vec3(0.03, 0.012, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const LAMP_FRAG = /* glsl */`
varying vec3 vColor;
void main() { gl_FragColor = vec4(vColor, 1.0); }`;

// ---------- the bytes ----------
function paintHex() {
  const [c, g] = canvas(1024, 1024);
  g.font = `700 40px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  for (let b = 0; b < 256; b++) g.fillText(b.toString(16).padStart(2, '0').toUpperCase(), (b % 16) * 64 + 32, Math.floor(b / 16) * 64 + 35);
  return c;
}

const TILE_VERT = /* glsl */`
attribute vec4 aPos, aLook; // x y z scale ; byte, tagged, light, turn
attribute vec2 aSize;
varying vec3 vP, vN, vLocal;
varying vec4 vLook;
varying vec2 vSize;
void main() {
  float a = aLook.w;
  mat3 turn = mat3(1.0, 0.0, 0.0, 0.0, cos(a), sin(a), 0.0, -sin(a), cos(a));
  vec3 p = aPos.xyz + turn * (position * vec3(aSize, 0.07)) * aPos.w;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vP = world.xyz - uOrigin;
  vN = normalize(mat3(modelMatrix) * (turn * normal));
  vLocal = position;
  vLook = aLook;
  vSize = aSize;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const TILE_FRAG = /* glsl */`
uniform sampler2D uHex;
uniform vec3 uMine;
varying vec3 vP, vN, vLocal;
varying vec4 vLook;
varying vec2 vSize;
void main() {
  float tag = vLook.y;
  vec3 metal = mix(vec3(0.022, 0.032, 0.048), uMine * 0.16 * min(vLook.z, 1.0), tag);
  vec3 col = lit(vP, normalize(vN), metal, 0.45);
  // a chamfer: the upper edges catch the light, the lower ones fall away
  vec2 d = (0.5 - abs(vLocal.xy)) * vSize;
  float edge = 1.0 - smoothstep(0.006, 0.012, min(d.x, d.y));
  vec3 rim = mix(vec3(0.16, 0.34, 0.52), uMine * 1.1, tag);
  col += rim * edge * (d.y < d.x && vLocal.y < 0.0 ? 0.25 : 1.0) * vLook.z;
  // the byte, engraved and lit: both characters, never squeezed
  float front = step(0.45, vLocal.z);
  // the pair fills about two thirds of the block, so neighbours never run together
  vec2 q = vec2(vLocal.x, vLocal.y * vSize.y / vSize.x) * 1.08;
  float inside = step(abs(q.x), 0.5) * step(abs(q.y), 0.5);
  float byte = vLook.x;
  vec2 uv = (vec2(mod(byte, 16.0), 15.0 - floor(byte / 16.0)) + clamp(q + 0.5, 0.0, 1.0)) / 16.0;
  float ink = texture2D(uHex, uv).a * inside * front;
  col = mix(col, mix(vec3(0.72, 0.83, 0.95), vec3(0.95) + uMine * 0.25, tag) * vLook.z * 1.05, ink);
  gl_FragColor = vec4(col * uPower * (1.0 - smoothstep(0.0, 0.3, uLeave)), 1.0);
}`;

const WORD_FRAG = /* glsl */`
uniform sampler2D uWords;
uniform vec3 uColor;
uniform float uShow, uRow, uSpan, uRows;
varying vec3 vP, vN;
varying vec2 vUv;
void main() {
  float a = texture2D(uWords, vec2(vUv.x, 1.0 - (uRow + uSpan * (1.0 - vUv.y)) / uRows)).a;
  gl_FragColor = vec4(uColor * a * uShow * (1.0 - smoothstep(0.0, 0.2, uLeave)), 1.0);
}`;

const RING_FRAG = /* glsl */`
uniform float uFill, uShow;
varying vec3 vP, vN;
varying vec2 vUv;
void main() {
  vec2 q = vUv - 0.5;
  float r = length(q);
  float a = fract(atan(q.x, q.y) / 6.2832 + 1.0);
  float band = smoothstep(0.035, 0.022, abs(r - 0.42));
  vec3 col = vec3(0.04, 0.09, 0.14) * band + vec3(0.75, 0.88, 1.0) * band * step(a, uFill) * 1.1;
  gl_FragColor = vec4(col * uShow, 1.0);
}`;

// Where each of the frame's first bytes sits. Wide: one row. Tall: destination, source,
// then tag and type. `open` is how far the gap for the tag has parted.
export function strip(tall, open) {
  const out = []; // for all 18, tagged order: dst 0..5, src 6..11, tag 12..15, type 16..17
  if (tall) {
    const pitch = 0.2, v = [1.73, 1.33, 0.93];
    for (let i = 0; i < 6; i++) out.push([(i - 2.5) * pitch, v[0]]);
    for (let i = 0; i < 6; i++) out.push([(i - 2.5) * pitch, v[1]]);
    for (let i = 0; i < 4; i++) out.push([(i - 2.5) * pitch - 0.035, v[2]]);
    for (let i = 0; i < 2; i++) out.push([lerp((i - 0.5) * pitch, (i + 1.5) * pitch + 0.035, open), v[2]]);
    return { at: out, size: [0.18, 0.23] };
  }
  const pitch = 0.121, gap = 0.05, v = 0.83;
  const full = 18 * pitch + 3 * gap, short = 14 * pitch + 2 * gap;
  const left = -lerp(short, full, open) / 2 + pitch / 2;
  for (let i = 0; i < 6; i++) out.push([left + i * pitch, v]);
  for (let i = 0; i < 6; i++) out.push([left + (6 + i) * pitch + gap, v]);
  for (let i = 0; i < 4; i++) out.push([left + (12 + i) * pitch + 2 * gap, v]);
  for (let i = 0; i < 2; i++) out.push([left + (12 + i) * pitch + 2 * gap + open * (4 * pitch + gap), v]);
  return { at: out, size: [0.106, 0.18] };
}

export function header(choices) {
  const packet = packetAt(3, choices);
  return packet.bytes.slice(0, packet.layers[0].length);
}

export function createSwitch(THREE, { shared, tall }) {
  const root = new THREE.Group();
  root.position.fromArray(SWITCH.centre);
  root.rotation.y = -Math.PI / 2;
  const textures = [];
  const texture = (c) => { const t = new THREE.CanvasTexture(c); t.anisotropy = 8; textures.push(t); return t; };
  const add = (mesh, order = 0, parent = root) => { mesh.frustumCulled = false; mesh.renderOrder = order; parent.add(mesh); return mesh; };
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const m = new THREE.Matrix4();

  const [base, glowing] = paintFace();
  const uMineVlan = { value: 0 }, uPick = { value: 0 }, uAsk = { value: 0 };
  const face = add(new THREE.Mesh(new THREE.PlaneGeometry(W, H), shader(THREE, PLAIN_VERT, FACE_FRAG,
    { ...shared, tBase: { value: texture(base) }, tGlow: { value: texture(glowing) }, uMineVlan, uPick, uAsk })));
  face.position.z = FRONT_Z;

  // the chassis behind it, and a rim round every port so that they have depth
  const list = ports();
  const parts = [];
  const part = (x, y, z, w, h, d, tint) => parts.push([x, y, z, w, h, d, tint]);
  const steel = [0.09, 0.105, 0.13], hollow = [0.0012, 0.0015, 0.002], gold = [0.16, 0.12, 0.03];
  part(0, 0, FRONT_Z - 0.36, W - 0.01, H - 0.005, 0.7, [0.02, 0.025, 0.033]);
  part(0, H / 2 - 0.012, FRONT_Z + 0.012, W, 0.024, 0.05, steel);
  part(0, -H / 2 + 0.012, FRONT_Z + 0.012, W, 0.024, 0.05, steel);
  for (const sx of [-1, 1]) {
    part(sx * (W / 2 + 0.035), 0, FRONT_Z + 0.02, 0.07, H, 0.03, steel);
    for (const sy of [-1, 1]) part(sx * (W / 2 + 0.035), sy * (H / 2 - 0.09), FRONT_Z + 0.045, 0.035, 0.035, 0.03, [0.2, 0.22, 0.25]);
  }
  for (const p of list) {
    part(p.s, p.v, FRONT_Z + 0.002, p.w, p.h, 0.004, hollow);
    for (const sy of [-1, 1]) part(p.s, p.v + sy * (p.h / 2 + 0.005), FRONT_Z + 0.022, p.w + 0.02, 0.01, 0.044, steel);
    for (const sx of [-1, 1]) part(p.s + sx * (p.w / 2 + 0.005), p.v, FRONT_Z + 0.022, 0.01, p.h, 0.044, steel);
    if (p.vlan) for (let k = 0; k < 6; k++) part(p.s + (k - 2.5) * 0.009, p.v + p.h * 0.3, FRONT_Z + 0.008, 0.004, p.h * 0.26, 0.006, gold);
    part(p.s, p.v - p.h * 0.36, FRONT_Z + 0.012, p.w * 0.45, p.h * 0.2, 0.016, [0.012, 0.016, 0.022]);
  }
  // the plugs of the leads that are already in
  const leads = [[2, 0, 10], [3, 1, 20], [8, 0, 30], [13, 0, 10], [17, 1, 20], [21, 0, 30]];
  const smallPort = (i, j) => [((46 + i * 37 + Math.floor(i / 6) * 12 + 13) / PX) - W / 2, H / 2 - (36 + j * 40 + 14) / PX];
  for (const [i, j, vlan] of leads) {
    const [x, y] = smallPort(i, j);
    part(x, y, FRONT_Z + 0.04, 0.055, 0.058, 0.08, linear(VLAN_HEX[vlan]).map((c) => c * 0.22));
  }
  const chassis = new THREE.InstancedMesh(unit.clone(), shader(THREE, PART_VERT, PART_FRAG, { ...shared, uGloss: { value: 0.5 } }), parts.length);
  const tints = new Float32Array(parts.length * 3);
  parts.forEach(([x, y, z, w, h, d, tint], i) => {
    chassis.setMatrixAt(i, m.makeScale(w, h, d).setPosition(x, y, z));
    tints.set(tint, i * 3);
  });
  chassis.geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 3));
  add(chassis);

  // the leads hang out of the small ports and drop into the rack's side channel
  const cable = { pos: [], normal: [], tint: [], index: [] };
  let at = 0;
  const lay = (points, radius, color) => {
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 36, radius, 6, false);
    cable.pos.push(...tube.attributes.position.array);
    cable.normal.push(...tube.attributes.normal.array);
    for (let i = 0; i < tube.attributes.position.count; i++) cable.tint.push(...color);
    for (const i of tube.index.array) cable.index.push(i + at);
    at += tube.attributes.position.count;
    tube.dispose();
  };
  leads.forEach(([i, j, vlan], n) => {
    const [x, y] = smallPort(i, j);
    const out = i < 12 ? -1 : 1;
    const color = linear(VLAN_HEX[vlan]).map((c) => c * 0.1);
    lay([[x, y, FRONT_Z + 0.07], [x + out * 0.03, y + 0.02, FRONT_Z + 0.2 + (n % 3) * 0.03], [x + out * 0.22, y - 0.14, FRONT_Z + 0.24],
      [out * (W / 2 + 0.02), y - 0.55 - (n % 3) * 0.12, FRONT_Z + 0.14], [out * (W / 2 + 0.11), y - 1.5 - n * 0.1, FRONT_Z + 0.02], [out * (W / 2 + 0.11), -3.3, FRONT_Z - 0.04]], 0.017, color);
  });
  const cableGeo = new THREE.BufferGeometry();
  cableGeo.setAttribute('position', new THREE.Float32BufferAttribute(cable.pos, 3));
  cableGeo.setAttribute('normal', new THREE.Float32BufferAttribute(cable.normal, 3));
  cableGeo.setAttribute('aTint', new THREE.Float32BufferAttribute(cable.tint, 3));
  cableGeo.setIndex(cable.index);
  add(new THREE.Mesh(cableGeo, shader(THREE, CABLE_VERT, PART_FRAG, { ...shared, uGloss: { value: 0.3 } })));

  // one lamp over every port
  const r = rng(4201);
  const lamps = [];
  for (const p of list) lamps.push(p.s - p.w * 0.25, p.v + p.h / 2 + 0.022, p.vlan, r());
  for (let j = 0; j < 2; j++) for (let i = 0; i < 24; i++) {
    const [x, y] = smallPort(i, j);
    lamps.push(x, y + (j ? -0.045 : 0.045), 0, r());
  }
  add(new THREE.Mesh(instanced(THREE, new THREE.PlaneGeometry(1, 1), lamps.length / 4, { aLamp: [4, new Float32Array(lamps)] }),
    shader(THREE, LAMP_VERT, LAMP_FRAG, { ...shared, uMineVlan })), 3);

  // ---------- the header, byte by byte ----------
  const COUNT = 18;
  const pos = new Float32Array(COUNT * 4), look = new Float32Array(COUNT * 4), size = new Float32Array(COUNT * 2);
  const tileGeo = instanced(THREE, unit, COUNT, { aPos: [4, pos], aLook: [4, look], aSize: [2, size] });
  const uMine = { value: new THREE.Color() };
  add(new THREE.Mesh(tileGeo, shader(THREE, TILE_VERT, TILE_FRAG, { ...shared, uHex: { value: texture(paintHex()) }, uMine })), 2);

  // the clamp that closes over the four bytes once they are in
  const jaws = [0, 1, 2, 3].map(() => add(new THREE.Mesh(unit.clone(), shader(THREE, PLAIN_VERT, /* glsl */`
    uniform vec3 uMine; uniform float uHot; varying vec3 vP, vN; varying vec2 vUv;
    void main() { gl_FragColor = vec4((lit(vP, normalize(vN), vec3(0.1, 0.12, 0.15), 0.8) + uMine * uHot) * (1.0 - uLeave), 1.0); }`,
    { ...shared, uMine, uHot: { value: 0 } }))));

  // words: under each group, and the plain account of a frame that was dropped
  const [wordCanvas, wg] = canvas(1024, 1024);
  const words = texture(wordCanvas);
  const ROWS = 16;
  const word = (row, span, width) => {
    const uniforms = { ...shared, uWords: { value: words }, uColor: { value: new THREE.Color() }, uShow: { value: 0 },
      uRow: { value: row }, uSpan: { value: span }, uRows: { value: ROWS } };
    const mesh = add(new THREE.Mesh(new THREE.PlaneGeometry(width, (width * span) / 16), shader(THREE, PLAIN_VERT, WORD_FRAG, uniforms,
      { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), 5);
    return { mesh, uniforms };
  };
  const under = tall ? 0.2 : 0.085;
  const labels = [0, 1, 2, 3].map((row) => word(row, 1, tall ? 2.15 : 1.15));
  const notes = [0, 1, 2].map((i) => word(4 + i * 2, tall ? 2 : i === 2 ? 2 : 1, tall ? 2.05 : 2.3));
  let written = '';
  const write = (lang, vlan, mine) => {
    const key = `${lang}:${vlan}:${mine}`;
    if (key === written) return;
    written = key;
    const t = TEXT[lang];
    wg.clearRect(0, 0, 1024, 1024);
    wg.textAlign = 'center';
    wg.textBaseline = 'middle';
    wg.fillStyle = '#fff';
    const line = (text, row, weight, size) => {
      wg.font = `${weight} ${size}px ${FONT}`;
      wg.fillText(text, 512, row * 64 + 34, 1010);
    };
    [t.dst, t.src, `802.1Q · VLAN ${vlan}`, t.type].forEach((text, row) => line(text, row, row === 2 ? 700 : 500, row === 2 ? 48 : 48));
    t.notes(mine).forEach((pair, i) => {
      const size = tall ? 60 : 44;
      if (tall || i === 2) pair.forEach((text, k) => line(text, 4 + i * 2 + k, 700, size));
      else line(pair.join(' '), 4 + i * 2, 700, size);
    });
    words.needsUpdate = true;
  };

  const ring = add(new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), shader(THREE, PLAIN_VERT, RING_FRAG,
    { ...shared, uFill: { value: 0 }, uShow: { value: 0 } }, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), 4);
  ring.position.set(TRUNK_S, PORT_V, FRONT_Z + 0.09);

  const rgb = (vlan) => linear(VLAN_HEX[vlan]);
  const colour = (word_, hex, show) => {
    word_.uniforms.uColor.value.setRGB(...linear(hex));
    word_.uniforms.uShow.value = show;
    word_.mesh.visible = show > 0.005;
  };

  return {
    objects: [root],
    ports: list,
    // s: { u, plan, tau, hover, lang, calm, quality }
    update(s) {
      const { u, plan, tau, hover, lang, calm } = s;
      const chosen = plan?.chosen ?? 20;
      const resent = !!plan?.dropped && tau >= plan.times.resend;
      const vlan = resent ? 20 : chosen;
      uMineVlan.value = !plan || tau < 0.1 ? 0 : plan.dropped && tau >= plan.times.resend + 0.35 ? 20 : chosen;
      uPick.value = plan ? 0 : hover;
      uAsk.value = plan || u < 4.4 ? 0 : smooth(4.4, 4.8, u);
      uMine.value.setRGB(...rgb(vlan));
      write(lang, vlan, chosen);

      // ----- the strip -----
      const tagged = plan ? (resent ? tau - plan.times.clamp + CLAMP : tau) : -1;
      const open = plan ? smooth(0.3, 0.75, tagged) : 0;
      const { at: slots, size: [tw, th] } = strip(tall, open);
      // the Ethernet header only, straight from the packet model
      const bare = header({ vlan: null });
      const full = header({ vlan, resent });
      const appear = smooth(3.5, 4.5, u);
      // the end: the strip goes down into the switch with the frame it belongs to
      let sent = 0, lost = 0;
      if (plan) {
        sent = smooth(plan.times.exit - 0.25, plan.times.exit + 0.3, tau);
        if (plan.dropped && tau < plan.times.resend) lost = smooth(plan.times.offer - 0.15, plan.times.drop + 0.1, tau);
      }
      const back = resent ? smooth(plan.times.resend + 0.3, plan.times.resend + 0.6, tau) : 1;
      const jolt = !calm && tagged > CLAMP && tagged < CLAMP + 0.5 ? Math.sin((tagged - CLAMP) * 30) * Math.exp(-(tagged - CLAMP) * 9) * 0.035 : 0;
      for (let i = 0; i < COUNT; i++) {
        const isTag = i >= 12 && i < 16;
        const [x0, y0] = slots[i];
        let x = x0, y = y0, z = 0.3, turn = 0;
        // each tile rises out of the face on its own beat
        const born = calm ? appear : clamp(appear * 1.6 - (i / COUNT) * 0.6); // calm: all at once
        let k = smooth(0, 1, born) * back;
        let byte = isTag ? full[i] : i < 12 ? bare[i] : bare[i - 4];
        let light = 1;
        if (isTag) {
          // four new bytes come down into the gap, one after another, and seat
          const start = CLAMP - 0.5 + (i - 12) * 0.07;
          const d = clamp((tagged - start) / 0.29);
          if (calm) k = smooth(CLAMP - 0.5, CLAMP, tagged); // reduced motion: they come on where they sit
          else {
            k = tagged > start ? smooth(0, 0.3, d) : 0;
            y += (1 - d * d) * (tall ? 0.75 : 0.9);
            z += (1 - d * d) * 0.35;
            turn = (1 - d) * (1 - d) * -1.5;
            // dim on the way down and lit as it seats: four bright blocks crossing a zoomed view
            // one after another would flash
            const seated = smooth(start + 0.24, start + 0.55, tagged);
            light = 0.06 + seated * (0.94 + Math.max(0, 1 - Math.abs(tagged - CLAMP) / 0.5) * 0.6);
          }
        } else y += jolt * (i < 12 ? 1 : -1);
        if (!calm) { y += (1 - k) * -0.25; z -= (1 - k) * 0.2; }
        const pull = Math.max(sent, lost);
        if (pull > 0 && calm) {
          // reduced motion: it goes out where it sits
          k *= 1 - smooth(0, 1, pull);
        } else if (pull > 0) {
          // out through the uplink; or, refused, stopped there and gone dark
          const own = clamp(pull * 1.5 - ((17 - i) / COUNT) * 0.5);
          const e = own * own * (3 - 2 * own);
          x = lerp(x, TRUNK_S, e);
          y = lerp(y, PORT_V, e * e);
          z = lerp(z, FRONT_Z, e);
          k *= 1 - smooth(0.7, 1, own);
          if (lost > 0) light *= 1 - 0.85 * smooth(0, 0.5, own);
        }
        pos.set([x, y, z, k], i * 4);
        look.set([byte, isTag ? 1 : 0, light, turn], i * 4);
        size.set([tw, th], i * 2);
      }
      for (const name of ['aPos', 'aLook', 'aSize']) tileGeo.attributes[name].needsUpdate = true;

      // ----- the clamp -----
      const shut = !plan ? 0 : calm ? smooth(CLAMP, CLAMP + 0.3, tagged) : smooth(CLAMP - 0.04, CLAMP + 0.1, tagged);
      const gone = Math.max(sent, lost);
      const [t0x, ty] = slots[12], t1x = slots[15][0];
      const mid = (t0x + t1x) / 2, span = t1x - t0x + tw + 0.014;
      jaws.forEach((jaw, i) => {
        jaw.visible = shut > 0 && gone < 0.05 && back > 0.95;
        const sign = i % 2 ? 1 : -1;
        if (i < 2) {
          jaw.position.set(mid, ty + sign * (th / 2 + 0.018 + (calm ? 0 : 1 - shut) * 0.16), 0.31);
          jaw.scale.set(span, 0.022, 0.1);
        } else {
          jaw.position.set(mid + sign * (span / 2 + (calm ? 0 : 1 - shut) * 0.12), ty, 0.31);
          jaw.scale.set(0.01, th + 0.058, 0.1);
        }
        jaw.material.uniforms.uHot.value = calm ? 0.12 * shut : Math.max(0, 1 - (tagged - CLAMP) / 0.6) * 0.9 + 0.12;
      });

      // ----- the words -----
      const groups = [[0, 5], [6, 11], [12, 15], [16, 17]];
      const shown = appear * (1 - smooth(0, 0.5, gone)) * back;
      groups.forEach(([a, b], g) => {
        const x = (slots[a][0] + slots[b][0]) / 2;
        const y = slots[a][1] - th / 2 - under * 0.55;
        const label = labels[g];
        if (tall) label.mesh.position.set(g === 3 ? x + 0.13 : g === 2 ? x - 0.07 : x, y, 0.32);
        else label.mesh.position.set(g === 3 ? x + 0.1 : x, g === 2 ? slots[a][1] + th / 2 + 0.095 : y, 0.32);
        label.mesh.scale.setScalar(g === 2 ? (tall ? 0.84 : 1.2) : tall ? (g === 3 ? 0.76 : 0.94) : g === 3 ? 0.74 : 0.92);
        const hex = g === 2 ? VLAN_HEX[vlan] : '9fc4e4';
        colour(label, hex, shown * (g === 2 ? smooth(CLAMP, CLAMP + 0.3, tagged) * 1.3 : 0.9));
      });
      // dropped: said in words where the frame was, and the retransmission timer at the port
      const W3 = plan?.dropped ? plan.times : null;
      const from = W3 ? smooth(W3.drop - 0.15, W3.drop + 0.2, tau) : 0;
      const until = W3 ? 1 - smooth(W3.resend - 0.35, W3.resend - 0.05, tau) : 0;
      const line = tall ? [1.8, 1.45, 1.08] : [1.04, 0.86, 0.62];
      // the last line stays on as the frame goes in by the other port; then the strip is back
      const stay = W3 ? 1 - smooth(W3.resend + 0.05, W3.resend + 0.3, tau) : 0;
      notes.forEach((note, i) => {
        note.mesh.position.set(0, line[i], 0.34);
        const late = i === 2 && W3 ? smooth(W3.drop + 0.3, W3.drop + 0.55, tau) : 1;
        colour(note, i === 0 ? VLAN_HEX[30] : 'dcecff', from * (i === 2 ? stay : until) * late * (i === 0 ? 1.2 : 0.95));
      });
      const waiting = W3 ? smooth(W3.drop, W3.drop + 0.2, tau) * until : 0;
      ring.visible = waiting > 0.005;
      ring.material.uniforms.uShow.value = waiting;
      ring.material.uniforms.uFill.value = W3 ? clamp((tau - W3.drop) / (W3.resend - W3.drop)) : 0;
    },
    // Where a VLAN's port block is, for the button laid over it: its corners, relative to the stage.
    corners: (vlan) => [-1, 1].flatMap((x) => [PORT_V + 0.175, PORT_V - 0.37].map((v) => onSwitch(BLOCKS[vlan] + x * BLOCK_W / 2, v, FRONT_Z + 0.02))),
    dispose() { textures.forEach((t) => t.dispose()); },
  };
}
