// The perimeter itself: black hardware on a wet floor, beams with body in the smoke,
// the two gates, the balancer behind them. No screen derivatives: ?t= must not change them.
import { rng, smooth } from '../core/math.js';
import {
  FLOOR, WALL_Z, BALANCER_Z, LINTEL, gateX, gateHalf, outerBeams, INNER, innerRod,
} from './05-atos.plan.js';

const f = (v) => v.toFixed(4);
const RED = 'vec3(1.0, 0.018, 0.06)';

// Tiled value noise, the smoke in the beams.
function smoke(THREE) {
  const N = 128;
  const r = rng(5005);
  const grids = [8, 16, 32].map((n) => ({ n, v: Array.from({ length: n * n }, () => r()) }));
  const data = new Uint8Array(N * N * 4);
  const s = (k) => k * k * (3 - 2 * k);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let sum = 0;
      grids.forEach(({ n, v }, o) => {
        const gx = (x / N) * n, gy = (y / N) * n;
        const ix = Math.floor(gx), iy = Math.floor(gy), kx = s(gx - ix), ky = s(gy - iy);
        const at = (i, j) => v[((j % n) * n) + (i % n)];
        const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * kx;
        const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * kx;
        sum += (a + (b - a) * ky) * [0.55, 0.3, 0.15][o];
      });
      data.set([sum * 255, sum * 255, sum * 255, 255], (y * N + x) * 4);
    }
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const COMMON = /* glsl */`
uniform sampler2D uNoise;
uniform float uU, uTime, uPower, uGone, uClose23, uClose443, uG, uHalf, uStone, uDim, uPass;
uniform vec3 uCamL;
float noise(vec2 p) { return texture2D(uNoise, p).r; }
`;

// ---------- the floor ----------
const FLOOR_VERT = /* glsl */`
varying vec3 vP;
void main() {
  vP = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FLOOR_FRAG = /* glsl */`
precision highp float;
${COMMON}
varying vec3 vP;
// the light of a row of upright beams, seen at x, blurred by w
float comb(float x, float w) {
  float d = abs(fract(x / 1.2 + 0.5) - 0.5) * 1.2;
  float line = exp(-d * d / (w * w));
  // the gates: nothing stands there, unless the gate is shut
  float g = abs(abs(x) - uG);
  float shut = x < 0.0 ? uClose23 : uClose443;
  return mix(line, 0.35 * shut, 1.0 - smoothstep(uHalf, uHalf + 0.3, g));
}
void main() {
  vec3 V = normalize(uCamL - vP);
  float wet = noise(vP.xz / 23.0);
  float fine = noise(vP.xz / 4.7 + 0.37);
  vec3 n = normalize(vec3((fine - 0.5) * 0.09, 1.0, (noise(vP.xz / vec2(3.1, 9.0)) - 0.5) * 0.16));
  vec3 R = reflect(-V, n);
  R.y = abs(R.y);
  float fres = 0.06 + 0.94 * pow(abs(1.0 - clamp(V.y, 0.0, 1.0)), 4.0);
  float pool = smoothstep(0.3, 0.68, wet * 0.7 + fine * 0.3);
  vec3 col = vec3(0.0016, 0.0012, 0.0018) * (0.5 + fine);
  if (R.z < -0.02) {
    float t = (${f(WALL_Z)} - vP.z) / R.z;
    if (t > 0.0) {
      vec3 hit = vP + R * t;
      float high = 1.0 - smoothstep(2.0, 11.0, hit.y);
      col += ${RED} * comb(hit.x, 0.05 + t * 0.012) * high * fres * (0.12 + 0.55 * pool) * uPower * (1.0 - max(uDim, uPass));
    }
  }
  // the pool of light each emitter lays round its foot
  float near = abs(vP.z - ${f(WALL_Z)});
  col += ${RED} * (comb(vP.x, 0.16 + near * 0.22) * exp(-near * 1.1) * 0.1 + exp(-near * 0.45) * 0.008) * uPower * (0.5 + fine) * (1.0 - max(uDim, uPass) * 0.7);
  // the cold light the balancer stands in
  vec2 bal = (vP.xz - vec2(uG, ${f(BALANCER_Z + 0.6)})) / vec2(3.4, 2.6);
  col += vec3(0.012, 0.026, 0.065) * exp(-dot(bal, bal) * 1.6) * (0.5 + fine) * uPower;
  float back = abs(vP.z + 24.5);
  col += ${RED} * exp(-back * 0.3) * 0.006 * uPower;
  float dist = length(uCamL.xz - vP.xz);
  col *= 1.0 - smoothstep(30.0, 60.0, dist);
  gl_FragColor = vec4(col, (1.0 - smoothstep(34.0, 58.0, dist)) * (1.0 - uGone));
}`;

// ---------- the beams ----------
const BEAM_VERT = /* glsl */`
precision highp float;
${COMMON}
attribute vec3 aA, aB;
attribute vec4 aInfo; // when it comes on, radius, group, seed
uniform float uCross, uShort;
varying float vX, vAlong, vLen, vGain, vGroup, vSeed;
varying vec3 vP;
void main() {
  float g = aInfo.z;
  float on = smoothstep(aInfo.x, aInfo.x + 0.55, uU);
  float from = 0.0, to = on;
  float gain = on;
  if (g > 0.5 && g < 2.5) {
    // the bars of a gate come out of its posts, or draw back into them
    float shut = g < 1.5 ? uClose23 : uClose443;
    to = on * shut;
    gain *= smoothstep(0.0, 0.08, shut);
  }
  if (g > 3.5) { to = uCross; gain = smoothstep(0.0, 0.1, uCross); }
  // turning to stone: each beam draws into itself; those of the inner wall instead give
  // their place, all at once, to the rods of the next stage, which start as thin as they are
  if (g > 2.5 && g < 3.5) gain *= 1.0 - uStone;
  else {
    from = mix(from, 0.5, uShort);
    to = mix(to, 0.5, uShort);
    gain *= 1.0 - smoothstep(0.55, 1.0, uShort);
  }
  float t = mix(from, to, position.y);
  vec3 p = mix(aA, aB, t);
  vec3 dir = normalize(aB - aA);
  vec3 side = normalize(cross(dir, uCamL - p));
  float dist = distance(uCamL, p);
  // never thinner than the eye can hold
  float radius = max(aInfo.y, dist * 0.0014) * 11.0;
  p += side * position.x * radius;
  vX = position.x;
  vLen = distance(aA, aB);
  vAlong = t * vLen;
  // a beam at the lens would fill the frame with red
  vGain = gain * smoothstep(1.2, 6.5, dist) * min(1.0, aInfo.y / max(aInfo.y, dist * 0.0014) + 0.35);
  vGroup = g;
  vSeed = aInfo.w;
  vP = p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const BEAM_FRAG = /* glsl */`
precision highp float;
${COMMON}
varying float vX, vAlong, vLen, vGain, vGroup, vSeed;
varying vec3 vP;
void main() {
  float x = abs(vX);
  // wide and soft: a thin hard line flickers wherever the camera moves across it
  float core = exp(-x * x * 80.0);
  float skin = exp(-x * x * 22.0);
  float air = max(0.0, 1.0 - x);
  // smoke drifting through the light: it is what gives the beam a body
  float s = noise(vec2(vP.x * 0.17 + vP.z * 0.11 + vSeed, vP.y * 0.13 - uTime * 0.03));
  float s2 = noise(vec2(vP.y * 0.31 - uTime * 0.014, vSeed * 3.0 + vP.x * 0.05));
  float body = smoothstep(0.25, 0.8, s) * (0.6 + 0.8 * s2);
  float mine = fract(vSeed * 7.13);
  float level = 0.5 + 0.5 * mine * mine;
  float gate = step(0.5, vGroup) * step(vGroup, 2.5);
  float inner = step(2.5, vGroup) * step(vGroup, 3.5);
  float hot = mix(0.2, 0.36, gate) * mix(1.0, 0.55, inner);
  vec3 col = ${RED} * (air * air * air * (0.006 + 0.11 * body) + skin * 0.15 * level)
    + mix(${RED}, vec3(1.0, 0.55, 0.62), 0.45) * core * hot * level * (0.85 + 0.3 * s);
  col *= mix(1.0, 1.2, gate) * mix(1.0, 0.55, inner) * vGain;
  // thin bright lines sweeping across the screen flicker: the wall is turned down while the
  // lens crosses it, and behind a gate that has just refused
  col *= 1.0 - mix(max(uDim, uPass), uPass, gate);
  // where it leaves its emitter and meets the other end
  float ends = exp(-vAlong * 2.2) + exp(-(vLen - vAlong) * 2.2);
  col *= 1.0 + ends * 0.9;
  gl_FragColor = vec4(col * (1.0 - uGone), 1.0);
}`;

// ---------- the smoke lit by the wall ----------
const FOG_VERT = FLOOR_VERT;
const FOG_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform float uDepth, uWeight;
varying vec3 vP;
void main() {
  vec2 q = vP.xy;
  float a = noise(q / 19.0 + vec2(uTime * 0.008 + uDepth, -uTime * 0.005));
  float b = noise(q / 7.0 + vec2(-uTime * 0.014, uDepth * 3.0));
  float cloud = smoothstep(0.34, 0.82, a * 0.65 + b * 0.35);
  float low = exp(-max(vP.y - ${f(FLOOR)}, 0.0) * 0.26);
  float g = abs(abs(vP.x) - uG);
  float gate = 1.0 - (1.0 - smoothstep(uHalf * 0.4, uHalf + 0.6, g)) * 0.5;
  vec3 col = ${RED} * cloud * (0.004 + low * 0.036) * gate * uWeight * uPower;
  col *= smoothstep(${f(FLOOR)}, ${f(FLOOR + 1.2)}, vP.y) * (1.0 - smoothstep(13.0, 21.0, abs(vP.x))) * (1.0 - smoothstep(5.0, 11.0, vP.y));
  col *= smoothstep(1.0, 7.0, distance(uCamL, vP));
  gl_FragColor = vec4(col * (1.0 - uGone), 1.0);
}`;

// ---------- the light that reads ----------
// A slab of lit air: the ray is followed through it, so that it has depth from wherever it
// is seen and thickness even edge on.
const SCAN_VERT = /* glsl */`
varying vec3 vP;
void main() {
  vP = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SCAN_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform float uScan, uScanY;
varying vec3 vP;
const vec3 HALF = vec3(7.2, 0.9, 1.9);
void main() {
  vec3 ro = uCamL - vec3(0.0, uScanY, 0.0);
  vec3 rd = normalize(vP - ro);
  vec3 inv = 1.0 / (rd + vec3(1e-5));
  vec3 a = (-HALF - ro) * inv, b = (HALF - ro) * inv;
  vec3 lo = min(a, b), hi = max(a, b);
  float t0 = max(max(lo.x, lo.y), max(lo.z, 0.0)), t1 = min(min(hi.x, hi.y), hi.z);
  if (t1 <= t0) discard;
  float step_ = (t1 - t0) / 20.0;
  float sum = 0.0, core = 0.0;
  for (int i = 0; i < 20; i++) {
    vec3 p = ro + rd * (t0 + (float(i) + 0.5) * step_);
    float edge = (1.0 - smoothstep(4.8, HALF.x, abs(p.x))) * (1.0 - smoothstep(1.0, HALF.z, abs(p.z)));
    // smoke rolling through it, and rays fanning from the two heads
    float s = texture2D(uNoise, vec2(p.x * 0.085 - uTime * 0.07, p.z * 0.16 + p.y * 0.2)).r;
    float rays = texture2D(uNoise, vec2((p.z + 0.4) / (abs(p.x) * 0.18 + 1.0) * 0.9, 0.31 + uTime * 0.012)).r;
    sum += edge * exp(-pow(abs(p.y / 0.55), 2.0)) * (0.1 + 2.1 * smoothstep(0.35, 0.75, s) * smoothstep(0.3, 0.8, rays));
    core += edge * exp(-pow(abs(p.y / 0.07), 2.0));
  }
  vec3 col = ${RED} * sum * step_ * 0.15 + mix(${RED}, vec3(1.0, 0.55, 0.6), 0.5) * min(core * step_ * 0.16, 0.3);
  gl_FragColor = vec4(col * uScan, 1.0);
}`;

// ---------- hardware ----------
const BOX_VERT = /* glsl */`
precision highp float;
attribute vec3 aPos, aSize;
attribute vec4 aLook; // tone, lit by the wall, group, lamp
varying vec3 vP, vN, vL, vS;
varying vec4 vLook;
void main() {
  vec3 p = aPos + position * aSize;
  vP = p;
  vN = normal;
  vL = position;
  vS = aSize;
  vLook = aLook;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const BOX_FRAG = /* glsl */`
precision highp float;
${COMMON}
varying vec3 vP, vN, vL, vS;
varying vec4 vLook;
void main() {
  vec3 n = normalize(vN);
  vec3 V = normalize(uCamL - vP);
  float key = max(dot(n, normalize(vec3(-0.55, 0.7, 0.45))), 0.0);
  float fres = pow(max(1.0 - abs(dot(n, V)), 0.0), 3.0);
  // brushed black metal: the grain shows only where light catches it
  float grain = noise(vec2(vP.x * 0.9 + vP.z * 0.7, vP.y * 0.04));
  float fine = noise(vec2(vP.x * 0.07, vP.y * 1.7 + vP.z * 0.5));
  float groove = 1.0 - 0.55 * (1.0 - smoothstep(0.03, 0.09, abs(fract(vP.y * 2.2) - 0.5))) * step(abs(n.y), 0.5);
  vec3 col = vec3(0.5, 0.58, 0.8) * vLook.x * (0.003 + key * 0.022) * (0.25 + grain * 1.3 + fine * 0.6) * groove;
  // the gloss of the paint, broken by the grain
  float gloss = pow(max(dot(reflect(-V, n), normalize(vec3(-0.45, 0.55, 0.7))), 0.0), 18.0);
  col += vec3(0.25, 0.3, 0.45) * gloss * 0.14 * (0.3 + grain);
  // edges: a fine line where the bevel would be
  vec3 d = (0.5 - abs(vL)) * vS;
  float mid = d.x + d.y + d.z - min(d.x, min(d.y, d.z)) - max(d.x, max(d.y, d.z));
  float edge = 1.0 - smoothstep(0.008, 0.035, mid);
  col += edge * (vec3(0.02, 0.026, 0.045) * (0.15 + key) + ${RED} * 0.05 * vLook.y * uPower * (0.4 + grain)) * (1.0 - uPass * 0.7);
  // red from the beams that stand beside it
  float side = 0.25 + 0.75 * max(abs(n.x), max(n.y, 0.0));
  col += ${RED} * vLook.y * uPower * (side * 0.006 + fres * 0.05) * (0.3 + grain * 1.4) * groove;
  // a steady lamp on the face that looks this way
  if (vLook.w > 0.5 && n.z > 0.5) {
    vec2 at = vL.xy * vS.xy;
    float r = length(at - vec2(0.0, vS.y * 0.12));
    col += (vLook.w > 1.5 ? vec3(0.75, 0.85, 1.0) * 0.6 : ${RED} * 0.9) * (1.0 - smoothstep(0.025, 0.055, r)) * uPower * (1.0 - uPass * 0.8);
  }
  // what the lens is about to pass through gets out of its way
  float here = mix(1.0, smoothstep(3.5, 8.5, distance(uCamL, vP)), uPass / 0.85);
  // it still writes depth: faded far enough, it must not hide what is behind
  if (here < 0.3) discard;
  gl_FragColor = vec4(col, (1.0 - uGone) * here);
}`;

function instanced(THREE, base, attrs, count) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  for (const k of Object.keys(base.attributes)) geo.setAttribute(k, base.attributes[k]);
  for (const [name, [size, data]] of Object.entries(attrs)) geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), size));
  geo.instanceCount = count;
  return geo;
}

export function createPerimeter(THREE, { tall, rails = true }) {
  const G = gateX(tall), half = gateHalf(tall);
  const noise = smoke(THREE);
  const uniforms = {
    uNoise: { value: noise }, uU: { value: 0 }, uTime: { value: 0 }, uPower: { value: 0 }, uGone: { value: 0 },
    uClose23: { value: 1 }, uClose443: { value: 1 }, uG: { value: G }, uHalf: { value: half }, uCamL: { value: new THREE.Vector3() },
    uCross: { value: 0 }, uShort: { value: 0 }, uStone: { value: 0 }, uDim: { value: 0 }, uPass: { value: 0 }, uScan: { value: 0 }, uScanY: { value: 0 },
  };
  const mat = (vertexShader, fragmentShader, extra = {}, own = {}) =>
    new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...uniforms, ...own }, ...extra });
  const glowing = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide };
  const objects = [];
  const add = (mesh, order = 0) => {
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    objects.push(mesh);
    return mesh;
  };

  // floor
  const floorGeo = new THREE.PlaneGeometry(120, 110);
  floorGeo.rotateX(-Math.PI / 2);
  floorGeo.translate(0, FLOOR, -10);
  add(new THREE.Mesh(floorGeo, mat(FLOOR_VERT, FLOOR_FRAG, { transparent: true })), 1);

  // ----- hardware -----
  const pos = [], size = [], lk = [];
  const box = (p, s, tone = 1, lit = 1, lamp = 0) => { pos.push(...p); size.push(...s); lk.push(tone, lit, 0, lamp); };
  const outer = outerBeams(tall);
  // each beam leaves an emitter head on the floor rail and ends in one under the gantry
  const TOP = 6.6;
  for (const x of outer) {
    box([x, FLOOR + 0.3, WALL_Z], [0.5, 0.6, 0.7], 1.1, 1, 1);
    box([x, FLOOR + 0.66, WALL_Z], [0.24, 0.12, 0.24], 2, 1);
    box([x, TOP + 0.16, WALL_Z], [0.42, 0.32, 0.55], 1, 1);
  }
  if (rails) {
    for (let x = -18; x <= 18; x += 2.4) {
      if (Math.abs(Math.abs(x) - G) > half + 1.2) box([x, FLOOR + 0.04, WALL_Z], [2.36, 0.12, 1.2], 0.7, 0.6);
      box([x, TOP + 0.55, WALL_Z], [2.34, 0.46, 0.8], 0.9, 0.5);
      box([x, TOP + 0.9, WALL_Z - 0.1], [2.1, 0.16, 0.5], 0.7, 0.3);
    }
    // heavy pylons every few beams, so that the wall has a structure and a scale
    for (const x of [-15.6, -10.8, 10.8, 15.6]) {
      box([x + 0.6, (TOP + FLOOR) / 2, WALL_Z - 0.2], [0.55, TOP - FLOOR + 0.6, 0.9], 1, 0.7);
      box([x + 0.6, FLOOR + 0.5, WALL_Z], [1.05, 1.0, 1.5], 1, 0.7, 1);
    }
  }
  // the two gates: posts, a lintel and the step under them
  for (const sign of [-1, 1]) {
    const x = sign * G;
    for (const s of [-1, 1]) {
      const px = x + s * (half + 0.2);
      box([px, (LINTEL + FLOOR) / 2, WALL_Z], [0.4, LINTEL - FLOOR, 1.0], 1.5, 1);
      box([px - s * 0.22, (LINTEL + FLOOR) / 2, WALL_Z + 0.1], [0.08, LINTEL - FLOOR - 0.4, 0.3], 2.4, 1);
      box([px, FLOOR + 0.35, WALL_Z], [0.75, 0.7, 1.4], 1.2, 1, 1);
      for (let k = 0; k < 8; k++) box([px, FLOOR + 1.0 + k * ((LINTEL - FLOOR - 1.35) / 7), WALL_Z + 0.51], [0.13, 0.07, 0.04], 1.6, 0.6, 1);
    }
    box([x, LINTEL + 0.62, WALL_Z], [half * 2 + 0.9, 1.24, 1.0], 1.5, 0.7);
    box([x, LINTEL + 1.34, WALL_Z], [half * 2 + 0.5, 0.2, 0.7], 1, 0.5);
    box([x, LINTEL + 0.04, WALL_Z + 0.1], [half * 2 - 0.02, 0.14, 0.9], 2.2, 1);
    box([x, FLOOR + 0.06, WALL_Z + 0.3], [half * 2 - 0.02, 0.16, 1.8], 1.3, 1);
  }
  // inner wall: emitters only, far back
  for (let rank = 0; rank < INNER.ranks; rank++) {
    for (let col = 0; col < INNER.cols; col++) {
      const [x, z] = innerRod(col, rank);
      box([x, FLOOR + 0.2, z], [0.55, 0.4, 0.6], 0.8, 0.8, rank === 0 ? 1 : 0);
    }
  }
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const hardware = add(new THREE.Mesh(instanced(THREE, unit, { aPos: [3, pos], aSize: [3, size], aLook: [4, lk] }, pos.length / 3),
    mat(BOX_VERT, BOX_FRAG, { transparent: true })), 2);

  // ----- beams -----
  const A = [], B = [], info = [];
  const r = rng(5105);
  const beam = (a, b, when, radius, group) => { A.push(...a); B.push(...b); info.push(when, radius, group, r()); };
  // they come on from the middle outwards
  for (const x of outer) beam([x, FLOOR + 0.66, WALL_Z], [x, TOP, WALL_Z], 0.45 + Math.abs(x) * 0.06, 0.035, 0);
  for (const [sign, group] of [[-1, 1], [1, 2]]) {
    const x = sign * G;
    for (let k = 0; k < 8; k++) {
      const y = FLOOR + 0.75 + k * ((LINTEL - FLOOR - 1.1) / 7);
      const from = k % 2 ? x + half : x - half;
      // 443 is open to others: its two lowest bars are only stubs, and their packets go
      // through between them
      const to = group === 2 && k < 2 ? from + (k % 2 ? -0.4 : 0.4) * half : 2 * x - from;
      beam([from, y, WALL_Z + 0.05], [to, y, WALL_Z + 0.05], 1.0 + k * 0.05, 0.028, group);
    }
    // above each gate the wall goes on
    for (let k = -1; k <= 1; k++) beam([x + k * half * 0.66, LINTEL + 1.44, WALL_Z], [x + k * half * 0.66, TOP, WALL_Z], 0.8, 0.03, 0);
  }
  // the gate that refuses also crosses its bars
  beam([-G - half, FLOOR + 0.3, WALL_Z + 0.2], [-G + half, LINTEL - 0.2, WALL_Z + 0.2], 0, 0.055, 4);
  beam([-G + half, FLOOR + 0.3, WALL_Z + 0.2], [-G - half, LINTEL - 0.2, WALL_Z + 0.2], 0, 0.055, 4);
  for (let rank = 0; rank < INNER.ranks; rank++) {
    for (let col = 0; col < INNER.cols; col++) {
      const [x, z] = innerRod(col, rank);
      beam([x, FLOOR + 0.4, z], [x, FLOOR + INNER.height, z], 1.0 + rank * 0.12 + Math.abs(col - 4.5) * 0.05, 0.04, 3);
    }
  }
  // the other stubs of that opening (drawn last, so that no other beam changes its grain)
  for (let k = 0; k < 2; k++) {
    const y = FLOOR + 0.75 + k * ((LINTEL - FLOOR - 1.1) / 7), from = k % 2 ? G - half : G + half;
    beam([from, y, WALL_Z + 0.05], [from + (k % 2 ? 0.4 : -0.4) * half, y, WALL_Z + 0.05], 1.0 + k * 0.05, 0.028, 2);
  }
  const strip = new THREE.BufferGeometry();
  strip.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  strip.setIndex([0, 1, 2, 0, 2, 3]);
  add(new THREE.Mesh(instanced(THREE, strip, { aA: [3, A], aB: [3, B], aInfo: [4, info] }, A.length / 3), mat(BEAM_VERT, BEAM_FRAG, glowing)), 4);

  // ----- the cut -----
  // The wall arrives by cutting into what is still there of the last stage: some of its
  // beams, drawn over everything, fall from the top where they will go on standing.
  const cutA = [], cutB = [], cutInfo = [];
  outer.filter((x) => Math.abs(x) < 11).forEach((x, i) => {
    if (i % 2) return;
    cutA.push(x, TOP, WALL_Z);
    cutB.push(x, FLOOR, WALL_Z);
    cutInfo.push(0.05 + ((i * 3) % 11) * 0.025, 0.085, 0, (i * 0.137) % 1);
  });
  const cutGone = { value: 1 };
  const cut = add(new THREE.Mesh(instanced(THREE, strip, { aA: [3, cutA], aB: [3, cutB], aInfo: [4, cutInfo] }, cutA.length / 3),
    mat(BEAM_VERT, BEAM_FRAG, { ...glowing, depthTest: false }, { uGone: cutGone, uDim: { value: 0 }, uPass: { value: 0 } })), 5);
  cut.visible = false;

  // ----- smoke -----
  const fogs = [[-4.2, 0.45], [-8.5, 0.9], [-17, 0.8], [-30, 1.2]].map(([z, weight], i) => {
    const geo = new THREE.PlaneGeometry(46, 20);
    geo.translate(0, FLOOR + 10, z);
    return add(new THREE.Mesh(geo, mat(FOG_VERT, FOG_FRAG, glowing, { uDepth: { value: i * 0.27 }, uWeight: { value: weight } })), 3);
  });

  // ----- the light that reads -----
  const sheetGeo = new THREE.BoxGeometry(14.4, 1.8, 3.8);
  // only its far faces: one pass, also with the camera inside it
  const sheet = add(new THREE.Mesh(sheetGeo, mat(SCAN_VERT, SCAN_FRAG, { ...glowing, side: THREE.BackSide, depthTest: false })), 11);

  return {
    objects,
    uniforms,
    update({ u, scanY, scan, quality }) {
      cutGone.value = Math.max(1 - smooth(0.02, 0.2, u), smooth(1.15, 1.8, u));
      cut.visible = cutGone.value < 0.999;
      sheet.position.y = scanY;
      sheet.visible = scan > 0.001;
      uniforms.uScan.value = scan;
      // on the lowest level, only the smoke against the wall
      fogs.forEach((m, i) => { m.visible = quality > 0 || i === 1; });
    },
    dispose() { noise.dispose(); },
    hardware,
  };
}
