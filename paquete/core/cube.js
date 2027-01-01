// The protagonist: a glass cube with the packet's real bytes floating inside it.
// Opened, the headers come out of it as panes of glass; the payload stays in the body.
import * as THREE from '../lib/three.module.min.js';
import { rng, ease, clamp } from './math.js';

const MAX_BYTES = 192;
const SHOWN = 20; // bytes that read clearly in the closed cube
const COLOUR = '#3fe8ff'; // the packet keeps its own colour in every world
const LAYER_COLORS = {
  tape: ['#ff4a5a', '#ffe95a', '#48f0ff'],
  ebcdic: ['#b8ffc8', '#4dff86', '#2fd06a', '#8affb0', '#1fae58'],
  ip: ['#a996ff', '#4fe6ff', '#ffbe4a', '#ffffff'],
};

// (a sealed payload is not the white of one that can be read)
export const layerColor = (packet, i) => (packet.layers[i]?.name === 'TLS' ? '#93a8ff' : LAYER_COLORS[packet.encoding][i % LAYER_COLORS[packet.encoding].length]);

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
uniform vec3 uHalf;
uniform float uSplit;
varying float vHalfSide;
void main() {
  // opened, the shell parts in two halves
  vHalfSide = sign(position.y);
  vec4 mv = modelViewMatrix * vec4(position + vec3(0.0, vHalfSide * uSplit, 0.0), 1.0);
  vN = normalize(normalMatrix * normal);
  vV = -mv.xyz;
  vObj = normal;
  vPos = position / uHalf;
  gl_Position = projectionMatrix * mv;
}`;

// What each era puts around the glass to be reflected.
const ENV = /* glsl */`
uniform mat3 uCamRot;
uniform float uEraA, uEraB, uEraMix, uTime;
uniform vec3 uHaze, uKey;
float band(float x, float c, float w) { return smoothstep(w, 0.0, abs(x - c)); }
vec3 era(int e, vec3 r) {
  float a = atan(r.x, r.z);
  if (e == 0) return mix(vec3(0.5, 0.01, 0.02), vec3(0.01, 0.35, 0.45), step(0.5, fract(r.y * 4.0 + uTime * 0.2))) * band(r.y, -0.25, 0.75) * 0.6;
  if (e == 1) return vec3(0.04, 0.75, 0.2) * step(0.82, fract(a * 4.0)) * step(0.6, fract(r.y * 9.0)) + vec3(0.0, 0.05, 0.01);
  if (e == 2) return vec3(1.0, 0.45, 0.08) * band(r.y, -0.12, 0.3) + vec3(0.12, 0.06, 0.02) * step(r.y, -0.2);
  if (e == 3) return vec3(0.05, 0.4, 0.9) * step(0.78, fract(a * 3.2)) * band(r.y, 0.0, 0.8);
  if (e == 4) return vec3(1.0, 0.02, 0.06) * step(0.86, fract(a * 6.0 + r.y)) * band(r.y, 0.0, 0.9);
  if (e == 5) return vec3(1.0, 0.6, 0.25) * band(a + sin(r.y * 6.0) * 0.16, 2.6, 0.1) * 1.6 + vec3(1.0, 0.6, 0.25) * band(a + sin(r.y * 9.0) * 0.1, -0.7, 0.05);
  if (e == 6) return mix(vec3(0.55, 0.03, 0.03), vec3(0.6), step(0.75, fract(r.y * 1.7))) * step(0.5, fract(r.y * 5.0)) * 0.6;
  if (e == 7) {
    vec2 cell = floor(vec2(a * 14.0, r.y * 22.0));
    float lit = step(0.8, fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453));
    return vec3(1.0, 0.55, 0.18) * lit * step(r.y, 0.05) * step(-0.55, r.y) + vec3(0.02, 0.07, 0.25) * band(r.y, 0.3, 0.6);
  }
  if (e == 8) return mix(vec3(0.02, 0.8, 0.55), vec3(0.28, 0.14, 1.0), step(0.0, sin(a * 5.0))) * band(fract(a * 5.0 / 3.14159), 0.5, 0.14) * step(r.y, 0.1);
  return vec3(0.55, 0.65, 0.85) * band(r.y, 0.05, 0.12) + vec3(0.04, 0.05, 0.1);
}
vec3 env(vec3 viewDir) {
  vec3 r = uCamRot * viewDir;
  vec3 e = mix(era(int(uEraA), r), era(int(uEraB), r), uEraMix);
  // one soft box overhead and one tall strip to the side, in every world
  float box = smoothstep(0.72, 0.95, viewDir.y) * smoothstep(0.7, 0.2, abs(viewDir.x + 0.15));
  float strip = smoothstep(0.09, 0.0, abs(viewDir.x + 0.66)) * smoothstep(0.75, 0.1, abs(viewDir.y));
  return e + uKey * (box * 0.9 + strip * 0.55) + uHaze * (0.5 + 0.5 * r.y) * 2.0;
}`;

// Far wall: the world behind, bent through a thick pane and split into colours.
const BACK_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tBg;
uniform vec2 uRes;
uniform vec3 uAccent;
uniform float uFade, uBend, uSplit, uSealed;
varying vec3 vN, vV, vObj, vPos;
varying float vHalfSide;
void main() {
  if (uSplit > 0.001 && abs(vHalfSide) < 0.999) discard;
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  if (dot(n, v) < 0.0) n = -n;
  vec3 a = abs(vPos);
  // how close to an edge of the block: the middle one of the three coordinates
  float edge = a.x + a.y + a.z - max(a.x, max(a.y, a.z)) - min(a.x, min(a.y, a.z));
  float rim = smoothstep(0.62, 0.98, edge);
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 bend = refract(-v, n, 0.66).xy + v.xy;
  bend *= uBend * (0.45 + rim * rim * 2.4);
  vec3 col = vec3(texture2D(tBg, uv + bend * 0.86).r, texture2D(tBg, uv + bend).g, texture2D(tBg, uv + bend * 1.16).b);
  // thick glass darkens where the light has furthest to go, then catches it in a fine line
  col *= mix(1.0, 0.72 - 0.42 * smoothstep(0.6, 0.86, edge), uFade);
  col += uAccent * (smoothstep(0.045, 0.0, abs(edge - 0.86)) * 0.22 + pow(abs(rim), 6.0) * 0.1) * uFade;
  col += uAccent * 0.004 * uFade;
  // sealed: the pane goes dark and opaque, and nothing behind it comes through
  col = mix(col, vec3(0.004, 0.007, 0.03) + vec3(0.03, 0.055, 0.22) * rim, uSealed * uFade);
  gl_FragColor = vec4(col, 1.0);
}`;

// Near wall: only what glass gives back — reflections, stronger at grazing angles.
const FRONT_FRAG = /* glsl */`
precision highp float;
uniform vec3 uAccent, uTint;
uniform float uFade, uGain, uEnv, uSplit, uSealed, uScanY, uScanK;
varying vec3 vN, vV, vObj, vPos;
varying float vHalfSide;
ENV
void main() {
  if (uSplit > 0.001 && abs(vHalfSide) < 0.999) discard;
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  vec3 r = reflect(-v, n);
  float fres = 0.05 + 0.95 * pow(abs(1.0 - clamp(dot(n, v), 0.0, 1.0)), 4.0);
  float mx = max(max(abs(vObj.x), abs(vObj.y)), abs(vObj.z));
  float bevel = smoothstep(0.02, 0.3, 1.0 - mx);
  float glint = pow(max(dot(r, normalize(vec3(-0.5, 0.6, 0.62))), 0.0), 90.0) + 0.6 * pow(max(dot(r, normalize(vec3(0.75, -0.2, 0.55))), 0.0), 140.0);
  // the edges and what they reflect take the colour of the era
  vec3 col = env(r) * uEnv * (fres * 1.15 + bevel * 0.3 + 0.03) * mix(vec3(1.0), uTint * 1.4, 0.5);
  col += uTint * (fres * 0.34 + bevel * 0.3) + uAccent * (fres * 0.04) + vec3(1.0) * (glint * bevel * 1.5 + bevel * fres * 0.12);
  // sealed, it gives back little of the world and shows a heavy frame of its own
  vec3 a3 = abs(vPos);
  float edge = a3.x + a3.y + a3.z - max(a3.x, max(a3.y, a3.z)) - min(a3.x, min(a3.y, a3.z));
  col = mix(col, col * 0.2 + vec3(0.12, 0.22, 0.9) * smoothstep(0.72, 0.86, edge) * 0.55 + vec3(0.5, 0.65, 1.0) * glint * bevel, uSealed);
  // a plane of light crossing it draws its outline on the glass
  col += vec3(1.0, 0.05, 0.1) * exp(-pow(abs((-vV.y - uScanY) * 5.0), 2.0)) * uScanK * (0.18 + fres * 0.5 + bevel * 0.4);
  // and the mouths of the two halves shine
  col += uAccent * smoothstep(0.75, 1.0, 1.0 - abs(vPos.y)) * step(0.001, uSplit) * min(uSplit * 2.0, 1.0) * 0.16;
  gl_FragColor = vec4(col * uFade * uGain, 1.0);
}`.replace('ENV', ENV);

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

// Where each byte sits: in the closed cube, about twenty read clearly on a face turned to
// the viewer and the rest are dust; opened, the headers move out to panes of their own.
export function arrange(packet, portrait, style = 0) {
  const count = Math.min(packet.bytes.length, MAX_BYTES);
  const body = packet.encoding === 'tape' ? 1 : packet.encoding === 'ebcdic' ? 0 : packet.layers.length - 1;
  const shownFrom = packet.layers[body].start;
  const shown = Math.min(SHOWN, packet.layers[body].length);
  // a packet with no payload shows a header in its body (a reset): lay it flat, or the
  // depth that gives text its body would set one number on top of another
  const flat = packet.layers[body].name === 'TCP';
  const r = rng(7);
  const closed = [];
  const clear = [];
  for (let i = 0; i < count; i++) {
    const k = i - shownFrom;
    if (k >= 0 && k < shown) {
      const col = k % 4, row = Math.floor(k / 4);
      const near = r();
      closed.push([(col - 1.5) * 0.37 + (r() - 0.5) * 0.04, (2 - row) * 0.29 + (r() - 0.5) * 0.03, (near - 0.5) * (flat ? 0.08 : 0.7)]);
      clear.push(flat ? 0.95 : 0.7 + near * 0.55);
    } else {
      closed.push([(r() - 0.5) * 1.6, (r() - 0.5) * 1.6, (r() - 0.5) * 1.6]);
      clear.push(0);
    }
  }
  const CELL = 0.205;
  const heads = packet.layers.map((l, i) => ({ ...l, index: i })).filter((l) => l.index !== body);
  const panes = heads.map((layer) => {
    const cols = Math.ceil(Math.sqrt(layer.length * (portrait ? 3.4 : style === 1 ? 2.4 : 1.3)));
    const rows = Math.ceil(layer.length / cols);
    return { ...layer, cols, rows, w: cols * CELL + 0.26, h: rows * CELL + 0.26 };
  });
  const gap = 0.22;
  const n = panes.length;
  if (portrait) {
    let y = 1.75;
    for (let i = n - 1; i >= 0; i--) {
      panes[i].centre = [style === 2 ? (i % 2 ? 0.35 : -0.35) : 0, y + panes[i].h / 2, i * 0.04];
      y += panes[i].h + 0.62;
    }
  } else if (style === 0) {
    // a row above the body, in the order the headers travel
    let x = -(panes.reduce((a, p) => a + p.w, 0) + gap * (n - 1)) / 2;
    for (const p of panes) { p.centre = [x + p.w / 2, 1.95 + p.h / 2, 0]; x += p.w + gap; }
  } else if (style === 1) {
    // a staircase climbing out to the left of the body
    let y = -0.9;
    for (let i = n - 1; i >= 0; i--) {
      const p = panes[i];
      p.centre = [-1.75 - p.w / 2 - (n - 1 - i) * 0.55, y + p.h / 2, (n - 1 - i) * 0.1];
      y += p.h + 0.4;
    }
  } else {
    // drawers pulled out to the right, one past another
    let x = 1.75;
    for (let i = n - 1; i >= 0; i--) {
      const p = panes[i];
      p.centre = [x + p.w / 2, (i % 2 ? 0.55 : -0.55), 0];
      x += p.w + gap;
    }
  }
  const open = closed.map((p) => p.slice());
  const out = new Array(count).fill(0);
  for (const p of panes) {
    for (let k = 0; k < p.length && p.start + k < count; k++) {
      open[p.start + k] = [p.centre[0] + ((k % p.cols) - (p.cols - 1) / 2) * CELL,
        p.centre[1] - (Math.floor(k / p.cols) - (p.rows - 1) / 2) * CELL, p.centre[2] + 0.14];
      out[p.start + k] = 1;
    }
  }
  const inside = { ...packet.layers[body], index: body, centre: [0, 0, 0], w: 2, h: 2, body: true };
  return { count, closed, clear, open, out, panes: [...panes, inside], shownFrom, shown };
}

// Draw order: the readable bytes first, in reading order, then the dust.
export function slots({ count, shownFrom, shown }) {
  const first = Array.from({ length: shown }, (_, k) => shownFrom + k);
  return [...first, ...Array.from({ length: count }, (_, i) => i).filter((i) => i < shownFrom || i >= shownFrom + shown)];
}

export function createCube() {
  const scene = new THREE.Scene();
  const group = new THREE.Group(); // always faces the camera
  const shell = new THREE.Group(); // turns
  group.add(shell);
  scene.add(group);
  const accent = new THREE.Color(COLOUR);
  const shared = {
    tBg: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uAccent: { value: accent }, uTime: { value: 0 },
    uCamRot: { value: new THREE.Matrix3() }, uEraA: { value: 0 }, uEraB: { value: 0 }, uEraMix: { value: 0 },
    uHaze: { value: new THREE.Color() }, uKey: { value: new THREE.Color() }, uTint: { value: new THREE.Color() },
    uSplit: { value: 0 }, uSealed: { value: 0 }, uScanY: { value: 0 }, uScanK: { value: 0 },
  };
  const glass = (half, bend) => {
    const fade = { value: 1 };
    // only the shell parts: the panes keep their own, at rest
    const uniforms = { ...shared, uFade: fade, uHalf: { value: new THREE.Vector3(...half) }, uBend: { value: bend }, uGain: { value: 1 }, uEnv: { value: 1 } };
    const back = new THREE.ShaderMaterial({ vertexShader: GLASS_VERT, fragmentShader: BACK_FRAG, side: THREE.BackSide, uniforms, depthTest: false, depthWrite: false });
    const front = new THREE.ShaderMaterial({ vertexShader: GLASS_VERT, fragmentShader: FRONT_FRAG, uniforms, transparent: true,
      blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
    return { back, front, fade, uniforms };
  };

  const rest = { uSplit: { value: 0 }, uSealed: { value: 0 }, uScanK: { value: 0 } };
  const shellMat = glass([1, 1, 1], 0.2);
  const shellGeo = roundedBox(2, 2, 2, 0.2);
  const shellBack = new THREE.Mesh(shellGeo, shellMat.back);
  const shellFront = new THREE.Mesh(shellGeo, shellMat.front);
  shellBack.renderOrder = 1;
  shellFront.renderOrder = 6;
  // the inner face of the glass wall: a second, faint surface gives it thickness
  const innerMat = glass([0.83, 0.83, 0.83], 0);
  innerMat.uniforms.uGain.value = 0.8;
  innerMat.uniforms.uEnv.value = 0.15;
  innerMat.uniforms.uTint = { value: accent };
  const inner = new THREE.Mesh(roundedBox(1.66, 1.66, 1.66, 0.14), innerMat.front);
  inner.renderOrder = 3;
  shell.add(shellBack, inner, shellFront);

  const panes = [0, 1, 2, 3, 4].map(() => {
    const m = glass([1, 1, 1], 0.05);
    Object.assign(m.uniforms, rest);
    const back = new THREE.Mesh(new THREE.BufferGeometry(), m.back);
    const front = new THREE.Mesh(back.geometry, m.front);
    back.renderOrder = 7;
    front.renderOrder = 8;
    group.add(back, front);
    return { back, front, mat: m, key: '' };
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
  const sides = ['A', 'B'].map((s) => ({ pos: attr(`aPos${s}`, 3), open: attr(`aOpen${s}`, 3), color: attr(`aColor${s}`, 3), info: attr(`aInfo${s}`, 3) }));
  const meta = attr('aMeta', 2);
  const r = rng(11);
  for (let i = 0; i < MAX_BYTES; i++) meta.array.set([i, r()], i * 2);
  const glyphUniforms = {
    tAtlas: { value: atlas() }, uMix: { value: 0 }, uOpen: { value: 0 }, uTime: { value: 0 }, uRead: { value: -1 },
    uCountA: { value: 1 }, uCountB: { value: 1 }, uSpin: { value: new THREE.Matrix3() },
    uScanY: shared.uScanY, uScanK: shared.uScanK, uSealed: shared.uSealed,
  };
  const glyphs = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: glyphUniforms, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec3 aPosA, aPosB, aOpenA, aOpenB, aColorA, aColorB, aInfoA, aInfoB;
      attribute vec2 aMeta;
      uniform float uMix, uOpen, uTime, uRead, uCountA, uCountB, uScanY, uScanK, uSealed;
      uniform mat3 uSpin;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vDot;
      void main() {
        // Each byte is rewritten at its own moment while one world turns into the next.
        // A few at a time: each flips quickly, so the others stay readable.
        float k = clamp((uMix - 0.06 - aMeta.y * 0.8) * 12.0, 0.0, 1.0);
        bool next = k > 0.5;
        vec3 info = next ? aInfoB : aInfoA; // byte, clarity, leaves the body
        float count = next ? uCountB : uCountA;
        float alive = step(aMeta.x, count - 0.5);
        // a byte that does not change does not turn
        float flip = aInfoA.x == aInfoB.x ? 1.0 : 1.0 - sin(k * 3.14159265);
        float clear = info.y, gone = info.z * uOpen;
        vec3 rest = next ? aPosB : aPosA;
        // dust turns with the glass; the readable bytes face the viewer and only breathe
        if (clear == 0.0) rest = uSpin * rest;
        rest += vec3(sin(uTime * 0.9 + aMeta.y * 30.0), cos(uTime * 0.7 + aMeta.y * 50.0), 0.0) * 0.014;
        vec3 p = mix(rest, next ? aOpenB : aOpenA, gone);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float read = clear > 0.0 ? exp(-pow(abs(mod(aMeta.x - uRead + count * 0.5, count) - count * 0.5), 2.0) * 0.5) : 0.0;
        float dust = clear == 0.0 ? 1.0 - gone : 0.0;
        float size = mix(clear > 0.0 ? 0.19 + 0.12 * clear : 0.3, 0.205, gone) * mix(1.0, 0.18, dust);
        size *= (1.0 + read * 0.1) * length(modelMatrix[0].xyz);
        mv.xy += position.xy * vec2(size * max(flip, 0.3), size) * alive;
        gl_Position = projectionMatrix * mv;
        float byte = info.x;
        vUv = (vec2(mod(byte, 16.0), 15.0 - floor(byte / 16.0)) + uv) / 16.0;
        vDot = dust;
        float bright = mix(clear > 0.0 ? clear * clear * 1.05 : 0.16, 1.05, gone);
        float scanned = exp(-pow(abs((mv.y - uScanY) * 3.2), 2.0)) * uScanK;
        vColor = (next ? aColorB : aColorA) * (bright + read * 0.8 + (1.0 - flip) * 0.6 + scanned * 0.9) * (1.0 + uSealed * (dust > 0.0 ? 1.5 : 0.75));
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tAtlas;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vDot;
      void main() {
        float a = texture2D(tAtlas, vUv).a;
        if (vDot > 0.5) a = smoothstep(0.5, 0.0, length(fract(vUv * 16.0) - 0.5));
        if (a < 0.02) discard;
        gl_FragColor = vec4(vColor * a, 1.0);
      }`,
  }));
  glyphs.frustumCulled = false;
  glyphs.renderOrder = 9;
  group.add(glyphs);

  const halo = glow();
  const sprite = (scale, order) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
    s.scale.setScalar(scale);
    s.renderOrder = order;
    group.add(s);
    return s;
  };
  // the light it carries, low inside it, and a breath of it in the air around
  const core = sprite(1.3, 2);
  core.position.set(0, -0.62, 0);
  core.scale.set(2.0, 0.85, 1);
  const aura = sprite(5.5, 0);

  const loaded = [null, null];
  let showing = 0;
  const layout = [null, null];
  function load(side, packet, portrait, style) {
    const key = `${packet.encoding}:${packet.bytes.join()}:${portrait}:${style}`;
    if (loaded[side] === key) return;
    loaded[side] = key;
    const a = arrange(packet, portrait, style);
    layout[side] = a;
    const s = sides[side];
    const color = new THREE.Color();
    const order = slots(a);
    // clear the slots a longer packet used before: the shader reads both sides of a change
    for (const x of Object.values(s)) x.array.fill(0);
    order.forEach((i, j) => {
      s.pos.array.set(a.closed[i], j * 3);
      s.open.array.set(a.open[i], j * 3);
      color.set(layerColor(packet, packet.layers.findIndex((l) => i >= l.start && i < l.start + l.length)));
      s.color.array.set([color.r, color.g, color.b], j * 3);
      s.info.array.set([packet.bytes[i], a.clear[i], a.out[i]], j * 3);
    });
    for (const x of Object.values(s)) x.needsUpdate = true;
    (side ? glyphUniforms.uCountB : glyphUniforms.uCountA).value = a.count;
  }

  const m4 = new THREE.Matrix4();
  const inverse = new THREE.Quaternion();
  return {
    scene,
    group,
    // The panes of the layout being shown (the body last), for framing and labels.
    panes: () => layout[showing]?.panes ?? [],
    // how the packet stands, as seen by the camera of the last update
    turn: () => shell.quaternion.clone(),
    // split: 0..1, the shell parted to let something out. sealed: 0..1, dark opaque glass.
    // scan: [world y, strength] of a
    // plane of light crossing it.
    update({ from, to, mix, eraFrom, eraTo, style, open, time, t, haze, key, tint, background, width, height, portrait, camera, split = 0, scan = null, sealed = 0, pose = 0, turn }) {
      load(0, from, portrait, style);
      load(1, to, portrait, style);
      shared.tBg.value = background;
      shared.uRes.value.set(width, height);
      shared.uTime.value = time;
      shared.uCamRot.value.setFromMatrix4(camera.matrixWorld);
      shared.uEraA.value = eraFrom;
      shared.uEraB.value = eraTo;
      shared.uEraMix.value = mix;
      shared.uHaze.value.copy(haze);
      shared.uKey.value.copy(key);
      shared.uTint.value.copy(tint);
      const o = ease(open);
      group.quaternion.copy(camera.quaternion);
      group.scale.multiplyScalar(1 + 0.01 * Math.sin(time * 1.7));
      // It turns slowly, never square to the viewer, so that three faces catch the light.
      const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3 + 0.12 * Math.sin(time * 0.31), 0.6 + time * 0.13 + mix * Math.PI / 2, 0.05 * Math.sin(time * 0.23)));
      // parted, it stops turning and shows its mouth to the viewer
      if (split > 0) spin.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.22, 0.55, 0)), clamp(split * 2));
      shell.quaternion.copy(inverse.copy(group.quaternion).invert()).multiply(spin);
      // pose, 0..1: it turns, as seen from here, to stand as it does in the first picture
      if (pose > 0 && turn) shell.quaternion.slerp(turn, pose);
      shared.uSplit.value = split * 0.72;
      shared.uScanK.value = scan ? scan[1] : 0;
      shared.uSealed.value = sealed;
      if (scan) shared.uScanY.value = new THREE.Vector3(group.position.x, scan[0], group.position.z).applyMatrix4(camera.matrixWorldInverse).y;
      glyphUniforms.uSpin.value.setFromMatrix4(m4.makeRotationFromQuaternion(shell.quaternion));
      glyphUniforms.uMix.value = mix;
      glyphUniforms.uOpen.value = o;
      glyphUniforms.uTime.value = time;
      showing = mix > 0.5 ? 1 : 0;
      const now = layout[showing];
      glyphUniforms.uRead.value = (t * 5) % now.shown;
      panes.forEach((pane, i) => {
        const p = now.panes[i];
        const visible = !!p && !p.body && o > 0.01;
        pane.back.visible = pane.front.visible = visible;
        if (!visible) return;
        const k = `${p.w.toFixed(2)}x${p.h.toFixed(2)}`;
        if (pane.key !== k) {
          pane.back.geometry.dispose();
          pane.back.geometry = pane.front.geometry = roundedBox(p.w, p.h, 0.22, 0.08, 8);
          pane.mat.uniforms.uHalf.value.set(p.w / 2, p.h / 2, 0.11);
          pane.key = k;
        }
        pane.back.position.set(...p.centre).multiplyScalar(o);
        pane.front.position.copy(pane.back.position);
        pane.back.scale.setScalar(0.35 + 0.65 * o);
        pane.front.scale.copy(pane.back.scale);
        pane.mat.fade.value = clamp(o * 1.5) * 0.8;
      });
      core.material.color.copy(accent).multiplyScalar(0.34 + 0.03 * Math.sin(time * 2.1));
      aura.material.color.copy(accent).multiplyScalar(0.028);
    },
  };
}
