// What stage 9 is drawn with: five dark destinations with a cube-shaped hollow for each
// request they can take, the glass copies of the packet with their own header bytes, and a
// polished floor that gives both back. Everything is set from uniforms and attributes.
import { FLOOR, COPIES } from './09-fleet.layout.js';

const f = (n) => n.toFixed(4);
const TEAL = 'vec3(0.035, 0.87, 0.58)';
const VIOLET = 'vec3(0.26, 0.16, 1.0)';
const CYAN = 'vec3(0.050, 0.81, 1.0)'; // the packet's own colour, linear

const COMMON = /* glsl */`
#define FLOOR ${f(FLOOR)}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), k = fract(p);
  k = k * k * (3.0 - 2.0 * k);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), k.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), k.x), k.y);
}
`;

// ---------- the destinations ----------
const BODY_VERT = /* glsl */`
precision highp float;
attribute vec2 aInfo; // which destination, which part (0 shell, 1 the floor of a hollow)
uniform vec4 uPlace[5]; // x, z, how far it is up out of the ground, unused
uniform float uMirror;
varying vec3 vPos, vN, vLocal;
varying vec2 vInfo;
void main() {
  int c = int(aInfo.x + 0.5);
  vec4 at = uPlace[c];
  vec3 p = position;
  vLocal = p;
  p.y = mix(p.y - ${f(5.4)}, p.y, at.z);
  p += vec3(at.x, 0.0, at.y);
  vPos = p;
  vN = normal;
  vInfo = aInfo;
  if (uMirror > 0.5) p.y = 2.0 * ${f(FLOOR)} - p.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const BODY_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform vec3 uCam, uHero;
uniform float uMirror, uSide, uDepth, uQuiet;
uniform vec3 uLevels;
uniform vec4 uState[5]; // served, beat, strain, idle
uniform vec3 uFilled[5];
uniform float uTime, uCalm;
varying vec3 vPos, vN, vLocal;
varying vec2 vInfo;
void main() {
  if (vPos.y < FLOOR - 0.001) discard;
  int c = int(vInfo.x + 0.5);
  vec4 st = uState[c];
  vec3 fill = uFilled[c];
  vec3 tint = mod(vInfo.x, 2.0) > 0.5 ? ${VIOLET} : ${TEAL};
  vec3 n = normalize(vN);
  vec3 V = normalize(uCam - vPos);
  if (dot(n, V) < 0.0 && vInfo.y > 0.5) n = -n;

  // which hollow this point belongs to, and how far from its mouth
  float d0 = max(abs(vLocal.x), abs(vLocal.y - uLevels.x));
  float d1 = max(abs(vLocal.x), abs(vLocal.y - uLevels.y));
  float d2 = max(abs(vLocal.x), abs(vLocal.y - uLevels.z));
  float d = min(d0, min(d1, d2));
  float full = d == d0 ? fill.x : d == d1 ? fill.y : fill.z;
  float half_ = uSide * 0.5;

  // dark metal with a fine grain, lit from high on the left and faintly from the packet
  float grain = noise(vec2(vLocal.x * 2.0 + vInfo.x * 7.0, vLocal.y * 38.0)) * 0.5 + noise(vLocal.xy * 3.1 + vInfo.x * 3.0) * 0.5;
  float key = max(dot(n, normalize(vec3(-0.5, 0.7, 0.5))), 0.0);
  float fres = pow(1.0 - clamp(abs(dot(n, V)), 0.0, 1.0), 3.0);
  vec3 R = reflect(-V, n);
  vec3 col = vec3(0.0050, 0.0062, 0.0120) * (0.55 + 0.9 * grain) * (0.5 + 1.9 * key);
  col += vec3(0.020, 0.018, 0.050) * smoothstep(-0.1, 0.9, R.y) * (0.25 + fres);
  col += tint * fres * 0.10;
  // a tall soft strip it mirrors, so that the faces read as polished
  col += vec3(0.05, 0.07, 0.13) * smoothstep(0.16, 0.0, abs(R.x + 0.35)) * smoothstep(-0.4, 0.3, R.y) * 0.6;
  col += tint * 0.015 * exp(-max(vLocal.y - FLOOR, 0.0) * 1.1);
  vec3 toHero = uHero - vPos;
  col += ${CYAN} * max(dot(n, normalize(toHero)), 0.0) * 0.20 / (1.0 + dot(toHero, toHero) * 0.09);

  // the edges of the block, caught by what is behind it
  float rim = smoothstep(0.35, 0.9, 1.0 - abs(n.z)) * step(0.15, abs(n.y) + abs(n.x));
  float inside = step(d, half_ + 0.035) * step(abs(n.z), 0.6);
  col += tint * rim * (0.13 + 0.22 * st.x) * (1.0 - inside) * (0.4 + 0.6 * step(0.35, abs(n.z)));

  // the mouth of each hollow: a thin frame that waits, and blazes once it is taken
  float frame = smoothstep(0.062, 0.012, abs(d - half_ - 0.085)) * step(0.7, n.z);
  float breath = 0.75 + 0.25 * sin(uTime * 2.4 - vInfo.x * 0.9 - d2 * 0.4) * (1.0 - uCalm);
  vec3 amber = vec3(1.0, 0.36, 0.035);
  vec3 waiting = mix(tint * 0.34 * breath, vec3(0.13, 0.12, 0.34) * breath, st.w);
  col += frame * mix(waiting, mix(${CYAN}, vec3(1.0), 0.25) * (0.62 + 0.2 * st.y), full);
  col = mix(col, col + frame * amber * 0.9 + amber * 0.012 * (1.0 - smoothstep(0.0, 0.8, d - half_)), st.z);

  if (inside > 0.5) {
    // the walls of the hollow, lit by what is in it
    float deep = clamp(0.5 - vLocal.z / uDepth, 0.0, 1.0);
    col = vec3(0.0030, 0.0038, 0.0085) * (1.0 + 1.5 * key) + tint * 0.012 * (1.0 - deep);
    col += ${CYAN} * full * (0.14 + 0.46 * deep + 0.14 * st.y);
    col = mix(col, col * 0.4 + amber * (0.07 + 0.22 * deep), st.z);
  }
  if (vInfo.y > 0.5) {
    float r = length(vec2(vLocal.x, vLocal.y - (d == d0 ? uLevels.x : d == d1 ? uLevels.y : uLevels.z)));
    col = vec3(0.0012, 0.0016, 0.0040) + tint * 0.010 * smoothstep(0.5, 0.0, r);
    col += ${CYAN} * full * (0.20 + 0.16 * st.y) * (1.0 - smoothstep(0.05, 0.75, r));
    col = mix(col, amber * 0.16 * (1.0 - smoothstep(0.0, 0.7, r)), st.z);
  }

  // served: light runs up the two seams of every one of them on the same instant
  float seam = smoothstep(0.045, 0.008, abs(abs(vLocal.x) - half_ - 0.24)) * step(0.7, n.z);
  float climb = smoothstep(0.0, 0.25, st.x * 5.2 - (vLocal.y - FLOOR));
  col += seam * mix(tint * 0.028, tint * (0.4 + 0.35 * st.y), climb * st.x);
  col += tint * st.y * (0.022 + rim * 0.25) * step(0.7, n.z + rim);

  float fog = 1.0 - exp(-pow(length(uCam - vPos) * 0.017, 2.0));
  col = mix(col, vec3(0.0045, 0.0030, 0.016), fog) * uQuiet;
  if (uMirror > 0.5) col *= 0.55 * exp(-(vPos.y - FLOOR) * 0.55);
  gl_FragColor = vec4(col, 1.0);
}`;

// ---------- the copies ----------
const CUBE_VERT = /* glsl */`
precision highp float;
attribute vec4 aAt, aState; // position and yaw; size, seated, own, strain
uniform float uMirror, uEdge;
varying vec3 vN, vV, vObj, vPos, vLocal;
varying vec4 vState;
void main() {
  float c = cos(aAt.w), s = sin(aAt.w);
  // a little tipped while it travels, dead square once it is home
  float tip = 0.22 * (1.0 - aState.y);
  mat3 turn = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  mat3 lean = mat3(1.0, 0.0, 0.0, 0.0, cos(tip), sin(tip), 0.0, -sin(tip), cos(tip));
  mat3 R = lean * turn;
  vec3 p = aAt.xyz + R * (position * uEdge * aState.x);
  vPos = p;
  if (uMirror > 0.5) p.y = 2.0 * ${f(FLOOR)} - p.y;
  vec3 n = R * normal;
  vN = normalize(mat3(viewMatrix) * (uMirror > 0.5 ? vec3(n.x, -n.y, n.z) : n));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vV = -mv.xyz;
  vObj = normal;
  vLocal = position * 2.0;
  vState = aState;
  gl_Position = projectionMatrix * mv;
}`;

// far wall: smoked glass with a fine line of its own light along the edges
const CUBE_BACK = /* glsl */`
precision highp float;
varying vec3 vN, vV, vObj, vPos, vLocal;
varying vec4 vState;
void main() {
  if (vPos.y < ${f(FLOOR)}) discard;
  vec3 a = abs(vLocal);
  float edge = a.x + a.y + a.z - max(a.x, max(a.y, a.z)) - min(a.x, min(a.y, a.z));
  float line = smoothstep(0.08, 0.0, abs(edge - 0.86));
  vec3 col = vec3(0.004, 0.020, 0.032) + ${CYAN} * (line * 0.20 + smoothstep(0.6, 1.0, edge) * 0.06 + vState.y * 0.015);
  gl_FragColor = vec4(mix(col, vec3(0.030, 0.010, 0.002) + vec3(0.30, 0.10, 0.0) * line, vState.w) * (0.15 + 0.85 * vState.z), 0.12 + 0.58 * vState.z);
}`;

// near wall: what glass gives back
const CUBE_FRONT = /* glsl */`
precision highp float;
uniform float uGain;
varying vec3 vN, vV, vObj, vPos, vLocal;
varying vec4 vState;
void main() {
  if (vPos.y < ${f(FLOOR)}) discard;
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  vec3 r = reflect(-v, n);
  float fres = 0.05 + 0.95 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 4.0);
  float mx = max(max(abs(vObj.x), abs(vObj.y)), abs(vObj.z));
  float bevel = smoothstep(0.02, 0.3, 1.0 - mx);
  float glint = pow(max(dot(r, normalize(vec3(-0.5, 0.6, 0.62))), 0.0), 60.0) + 0.6 * pow(max(dot(r, normalize(vec3(0.75, -0.2, 0.55))), 0.0), 90.0);
  vec3 tint = ${CYAN};
  vec3 env = vec3(0.10, 0.08, 0.30) * smoothstep(-0.2, 0.8, r.y) + ${TEAL} * smoothstep(0.2, 0.0, abs(r.x - 0.5)) * 0.25;
  vec3 col = env * (fres + bevel * 0.3) + tint * (fres * 0.30 + bevel * 0.38 + 0.012) + vec3(1.0) * (glint * bevel * 1.2 + bevel * fres * 0.10);
  col += tint * vState.y * bevel * 0.20;
  col = mix(col, vec3(1.0, 0.36, 0.03) * (bevel * 0.42 + fres * 0.18 + 0.012) + glint * bevel * 0.3, vState.w);
  // its edges too are softer while it flies
  gl_FragColor = vec4(col * uGain * (0.14 + 0.86 * vState.z), 1.0);
}`;

// ---------- the bytes inside them ----------
const GLYPH_VERT = /* glsl */`
precision highp float;
attribute vec4 aAt, aState;
attribute vec2 aByte; // value, place among the twelve
uniform float uEdge;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float i = aByte.y;
  float col = mod(i, 4.0), row = floor(i / 4.0);
  vec3 p = aAt.xyz;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float size = uEdge * aState.x;
  mv.xy += vec2((col - 1.5) * 0.225, (1.0 - row) * 0.26) * size;
  // nearer the glass than the middle, so that the walls of a hollow never cut a byte
  mv.xyz *= 1.0 - size * 0.45 / max(length(mv.xyz), 1.0);
  mv.xy += position.xy * size * 0.265 * (1.0 - size * 0.45 / max(length(mv.xyz), 1.0));
  gl_Position = projectionMatrix * mv;
  float byte = aByte.x;
  vUv = (vec2(mod(byte, 16.0), 15.0 - floor(byte / 16.0)) + uv) / 16.0;
  // its own source port (the first two) and sequence number (the fifth to the eighth)
  float mine = i < 1.5 || (i > 3.5 && i < 7.5) ? 1.0 : 0.0;
  vColor = mix(vec3(0.05, 0.45, 0.60) * 0.75, mix(vec3(0.75, 0.97, 1.0), ${CYAN}, 0.25) * 1.05, mine);
  // until it has a connection of its own it is still the original: no header yet
  vColor = mix(vColor, vec3(1.0, 0.55, 0.16) * (0.35 + 0.55 * mine), aState.w);
  vColor *= aState.z;
}`;
const GLYPH_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tAtlas;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float a = texture2D(tAtlas, vUv).a;
  if (a < 0.02) discard;
  gl_FragColor = vec4(vColor * a, 1.0);
}`;

// ---------- the light each one carries ----------
const SPARK_VERT = /* glsl */`
precision highp float;
attribute vec4 aAt, aState;
uniform float uEdge;
varying vec2 vQ;
varying float vK, vStrain;
void main() {
  vec4 mv = modelViewMatrix * vec4(aAt.xyz - vec3(0.0, 0.24 * uEdge * aState.x, 0.0), 1.0);
  mv.xy += position.xy * vec2(1.7, 1.0) * uEdge * aState.x;
  gl_Position = projectionMatrix * mv;
  vQ = position.xy * 2.0;
  vK = aState.x * (0.7 + 0.5 * aState.y) * aState.z;
  vStrain = aState.w;
}`;
const SPARK_FRAG = /* glsl */`
precision highp float;
varying vec2 vQ;
varying float vK, vStrain;
void main() {
  float d = dot(vQ, vQ);
  vec3 c = mix(${CYAN}, vec3(1.0, 0.40, 0.05), vStrain);
  gl_FragColor = vec4(c * exp(-d * 5.0) * (1.0 - smoothstep(0.6, 1.0, d)) * 0.20 * vK, 1.0);
}`;

// ---------- the floor ----------
const FLOOR_VERT = /* glsl */`
varying vec3 vPos;
void main() {
  vPos = vec3(position.x, ${f(FLOOR)}, -position.y - 4.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
}`;
const FLOOR_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform vec3 uCam, uHero;
uniform float uPresence, uWidth;
uniform vec4 uPlace[5];
uniform vec4 uState[5];
uniform vec4 uRing; // age of the beat; of the stroke that shares them again; the answer's way back (0..1); where the cube is
uniform float uCalm;
varying vec3 vPos;
void main() {
  vec2 p = vPos.xz;
  float wet = noise(p * 0.5) * 0.6 + noise(p * 1.9) * 0.4;
  vec3 col = vec3(0.0016, 0.0018, 0.0050) * (0.6 + 0.8 * wet);
  for (int i = 0; i < 5; i++) {
    vec3 tint = mod(float(i), 2.0) > 0.5 ? ${VIOLET} : ${TEAL};
    vec4 at = uPlace[i];
    vec4 st = uState[i];
    vec2 q = p - at.xy;
    float d = length(q * vec2(1.0, 0.8));
    // the gap it came up through, and the light it throws at its feet
    vec2 b = abs(q) - vec2(uWidth * 0.5, 0.41);
    float out_ = length(max(b, 0.0));
    col += tint * smoothstep(0.07, 0.0, abs(out_ - 0.06)) * at.z * (0.035 + 0.22 * st.x);
    col += tint * exp(-d * d * 0.35) * at.z * (0.006 + 0.035 * st.x + 0.11 * st.y);
    col += vec3(1.0, 0.36, 0.035) * exp(-d * d * 0.22) * st.z * 0.045;
    // the beat goes out from every one of them at once
    if (uRing.x >= 0.0 && uRing.x < 1.5 && uCalm < 0.5) {
      float r = 0.6 + uRing.x * 7.5;
      float k = (1.0 - uRing.x / 1.5);
      col += mix(${CYAN}, tint, 0.5) * exp(-pow((d - r) / (0.09 + uRing.x * 0.14), 2.0)) * k * k * 0.22;
    }
  }
  // the answers: a soft light that runs down each lane towards the one who asked
  if (uRing.z >= 0.0) {
    for (int i = 0; i < 5; i++) {
      vec3 tint = mod(float(i), 2.0) > 0.5 ? ${VIOLET} : ${TEAL};
      float from = uPlace[i].y + 0.9;
      float z = mix(from, uRing.w - 0.6, uRing.z);
      // the lanes as received: they close in as they come near
      float x = uPlace[i].x * (1.3 + max(0.0, -p.y) * 0.2) / (1.3 - uPlace[i].y * 0.2);
      float k = exp(-pow((p.x - x) / 0.3, 2.0) - pow((p.y - z) / 1.2, 2.0));
      col += mix(${CYAN}, tint, 0.4) * k * sin(3.14159 * uRing.z) * 0.7;
    }
  }
  vec2 h = p - uHero.xz;
  col += ${CYAN} * exp(-dot(h, h) * 0.16) * 0.022;
  if (uRing.y >= 0.0 && uRing.y < 1.2 && uCalm < 0.5) {
    float k = 1.0 - uRing.y / 1.2;
    col += ${CYAN} * exp(-pow((length(h) - uRing.y * 13.0) / 0.3, 2.0)) * k * k * 0.10;
  }
  vec3 V = normalize(uCam - vPos);
  float mirror = mix(0.35, 0.72, smoothstep(0.35, 0.75, wet)) * mix(1.0, 0.65, pow(max(V.y, 0.0), 0.7));
  float edge = 1.0 - smoothstep(9.0, 30.0, length(p - vec2(0.0, -4.0)));
  float cover = (1.0 - mirror) * uPresence * edge;
  gl_FragColor = vec4(col * edge, cover);
}`;

// ---------- the glow behind them, which gives them their outline ----------
const BACK_VERT = 'varying vec2 vQ; void main(){ vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const BACK_FRAG = /* glsl */`
precision highp float;
uniform float uPresence, uLift;
varying vec2 vQ;
void main() {
  vec2 q = vQ / vec2(30.0, 11.0);
  float d = dot(q, q);
  vec3 col = mix(${VIOLET}, ${TEAL}, smoothstep(-0.5, 0.5, q.x)) * 0.5 + vec3(0.05, 0.03, 0.14);
  float k = exp(-d * 4.2) * (1.0 - smoothstep(0.6, 1.0, d));
  gl_FragColor = vec4(col * k * 0.055 * (1.0 + uLift * 0.9) * uPresence, 1.0);
}`;

// A slab with three square holes through it, closed at the back; each with its own crown.
function body(THREE, plan, kind) {
  const w = plan.width / 2, side = plan.side / 2;
  const top = plan.sockets[2] + side + 0.42;
  const s = new THREE.Shape();
  s.moveTo(-w, FLOOR);
  s.lineTo(w, FLOOR);
  s.lineTo(w, top);
  if (kind === 0) { s.lineTo(w * 0.55, top + 0.45); s.lineTo(-w * 0.55, top + 0.45); }
  else if (kind === 1) s.lineTo(0, top + 0.72);
  else if (kind === 2) s.absarc(0, top - 0.12, Math.hypot(w, 0.12), Math.atan2(0.12, w), Math.PI - Math.atan2(0.12, w), false);
  else if (kind === 3) { s.lineTo(w * 0.5, top); s.lineTo(w * 0.5, top + 0.5); s.lineTo(-w * 0.5, top + 0.5); s.lineTo(-w * 0.5, top); }
  else s.lineTo(w, top + 0.12), s.lineTo(-w, top + 0.62);
  s.lineTo(-w, top);
  s.closePath();
  for (const y of plan.sockets) {
    const h = new THREE.Path();
    h.moveTo(-side, y - side); h.lineTo(-side, y + side); h.lineTo(side, y + side); h.lineTo(side, y - side);
    h.closePath();
    s.holes.push(h);
  }
  const bevel = 0.035;
  const g = new THREE.ExtrudeGeometry(s, { depth: plan.depth - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 20 });
  g.translate(0, 0, -(plan.depth - bevel * 2) / 2);
  const backs = plan.sockets.map((y) => {
    const q = new THREE.PlaneGeometry(plan.side + 0.06, plan.side + 0.06).toNonIndexed();
    q.translate(0, y, -plan.depth / 2 + 0.03);
    return q;
  });
  return [g, ...backs];
}

function bodies(THREE, plan) {
  const parts = [];
  for (let c = 0; c < 5; c++) {
    body(THREE, plan, [0, 2, 1, 3, 4][c]).forEach((g, n) => parts.push({ g, c, part: n ? 1 : 0 }));
  }
  const total = parts.reduce((a, p) => a + p.g.attributes.position.count, 0);
  const position = new Float32Array(total * 3), normal = new Float32Array(total * 3), info = new Float32Array(total * 2);
  let o = 0;
  for (const { g, c, part } of parts) {
    const n = g.attributes.position.count;
    position.set(g.attributes.position.array, o * 3);
    normal.set(g.attributes.normal.array, o * 3);
    for (let k = 0; k < n; k++) info.set([c, part], (o + k) * 2);
    o += n;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('aInfo', new THREE.BufferAttribute(info, 2));
  return out;
}

function roundedBox(THREE, r, seg) {
  const geo = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
  const p = geo.attributes.position, n = geo.attributes.normal;
  const half = 0.5 - r;
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)];
    const q = v.map((x) => Math.max(-half, Math.min(half, x)));
    const d = new THREE.Vector3(v[0] - q[0], v[1] - q[1], v[2] - q[2]).normalize();
    p.setXYZ(i, q[0] + d.x * r, q[1] + d.y * r, q[2] + d.z * r);
    n.setXYZ(i, d.x, d.y, d.z);
  }
  return geo;
}

function atlas(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d');
  g.font = '700 40px ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  for (let b = 0; b < 256; b++) g.fillText(b.toString(16).padStart(2, '0').toUpperCase(), (b % 16) * 64 + 32, Math.floor(b / 16) * 64 + 34);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

export function createArt(THREE, plan) {
  const geos = [], mats = [], textures = [], objects = [];
  const keep = (g) => { geos.push(g); return g; };
  const material = (params) => { const m = new THREE.ShaderMaterial(params); mats.push(m); return m; };
  const add = (geo, mat, order = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = order;
    objects.push(m);
    return m;
  };
  const v4 = () => Array.from({ length: 5 }, () => new THREE.Vector4());
  const shared = {
    uCam: { value: new THREE.Vector3() }, uHero: { value: new THREE.Vector3() }, uTime: { value: 0 }, uCalm: { value: 0 },
    uPlace: { value: v4() }, uState: { value: v4() }, uFilled: { value: Array.from({ length: 5 }, () => new THREE.Vector3()) },
    uPresence: { value: 0 }, uRing: { value: new THREE.Vector4(-1, -1, 0, 0) }, uWidth: { value: plan.width }, uLift: { value: 0 },
    uQuiet: { value: 1 }, uSide: { value: plan.side }, uDepth: { value: plan.depth }, uLevels: { value: new THREE.Vector3(...plan.sockets) },
    uEdge: { value: plan.copy }, uGain: { value: 1 },
  };
  const one = { value: 1 }, none = { value: 0 };

  const slab = keep(bodies(THREE, plan));
  const bodyOf = (mirror) => material({ vertexShader: BODY_VERT, fragmentShader: BODY_FRAG, side: THREE.DoubleSide, uniforms: { ...shared, uMirror: mirror } });
  const solid = add(slab, bodyOf(none));
  const solidBelow = add(slab, bodyOf(one), -4);

  // the copies: one quad of data each, drawn three ways and sorted far to near
  const inst = (base, count) => {
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    for (const name of Object.keys(base.attributes)) g.setAttribute(name, base.attributes[name]);
    g.instanceCount = count;
    return keep(g);
  };
  const attr = (array, width) => new THREE.InstancedBufferAttribute(array, width).setUsage(THREE.DynamicDrawUsage);
  const at = attr(new Float32Array(COPIES * 4), 4);
  const state = attr(new Float32Array(COPIES * 4), 4);
  const cube = keep(roundedBox(THREE, 0.1, 8));
  const cubes = inst(cube, COPIES);
  cubes.setAttribute('aAt', at);
  cubes.setAttribute('aState', state);
  const glass = (fragmentShader, side, blending, mirror, gain = shared.uGain) => material({
    vertexShader: CUBE_VERT, fragmentShader, side, blending, transparent: true, depthWrite: false,
    uniforms: { ...shared, uMirror: mirror, uGain: gain },
  });
  const back = add(cubes, glass(CUBE_BACK, THREE.BackSide, THREE.NormalBlending, none), 1);
  const front = add(cubes, glass(CUBE_FRONT, THREE.FrontSide, THREE.AdditiveBlending, none), 4);
  const frontBelow = add(cubes, glass(CUBE_FRONT, THREE.DoubleSide, THREE.AdditiveBlending, one, { value: 0.28 }), -3);

  const quad = keep(new THREE.PlaneGeometry(1, 1));
  const PER = 12;
  const glyphs = inst(quad, COPIES * PER);
  const gAt = attr(new Float32Array(COPIES * PER * 4), 4);
  const gState = attr(new Float32Array(COPIES * PER * 4), 4);
  const byte = attr(new Float32Array(COPIES * PER * 2), 2);
  glyphs.setAttribute('aAt', gAt);
  glyphs.setAttribute('aState', gState);
  glyphs.setAttribute('aByte', byte);
  const font = atlas(THREE);
  if (font) textures.push(font);
  const words = add(glyphs, material({ vertexShader: GLYPH_VERT, fragmentShader: GLYPH_FRAG, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, uniforms: { ...shared, tAtlas: { value: font } } }), 3);
  const sparks = inst(quad, COPIES);
  sparks.setAttribute('aAt', at);
  sparks.setAttribute('aState', state);
  const light = add(sparks, material({ vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, uniforms: shared }), 2);

  const floor = add(keep(new THREE.PlaneGeometry(64, 44)), material({ vertexShader: FLOOR_VERT, fragmentShader: FLOOR_FRAG,
    transparent: true, depthWrite: false, uniforms: shared }), -2);
  const behind = add(keep(new THREE.PlaneGeometry(60, 22)), material({ vertexShader: BACK_VERT, fragmentShader: BACK_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: shared }), -5);
  behind.position.set(0, -0.6, plan.clients[0].z - 5);

  // list: [{ p: [x,y,z], size, yaw, seat, own, strain, bytes[12] }]
  function setCopies(list, cam) {
    const far = (c) => (c.p[0] - cam.x) ** 2 + (c.p[1] - cam.y) ** 2 + (c.p[2] - cam.z) ** 2;
    const sorted = list.map((c) => c).sort((a, b) => far(b) - far(a));
    sorted.forEach((c, i) => {
      at.array.set([c.p[0], c.p[1], c.p[2], c.yaw], i * 4);
      state.array.set([c.size, c.seat, c.still ?? 1, c.strain], i * 4);
      for (let k = 0; k < PER; k++) {
        const n = i * PER + k;
        gAt.array.set([c.p[0], c.p[1], c.p[2], c.yaw], n * 4);
        gState.array.set([c.size, c.seat, c.own * (0.12 + 0.88 * (c.still ?? 1)), c.strain], n * 4);
        byte.array.set([c.bytes[k], k], n * 2);
      }
    });
    for (const a of [at, state, gAt, gState, byte]) a.needsUpdate = true;
  }

  return {
    objects, uniforms: shared, setCopies, solid, solidBelow, back, front, frontBelow, words, light, floor, behind,
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
