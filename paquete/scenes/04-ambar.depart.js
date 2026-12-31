// The way out of stage 4. The server units slide out of their racks, draw out thin into
// wires of light and string the wall of beams that stage 5 begins with, landing on its
// boxes one for one. Every front starts exactly where it was, wearing the same drawing.
import { makeForm } from '../core/form.js';
import { ANCHORS } from '../core/path.js';
import { WORLDS, LOOKS } from './worlds.js';
import { shader, instanced, FRONT, FACE_X, WIDE, ROWS } from './04-ambar.art.js';
import { RACKS, SWITCH, rackZ, unitY } from './04-ambar.plan.js';

const COUNT_MIN = 2600;
const NEXT = 4; // the stage this one hands over to

// The wall as stage 5 builds it, relative to this stage: [{ p, s, q, c }].
export function wall(anchor, index = 3) {
  const next = ANCHORS[NEXT];
  const form = makeForm(next, 'laser', 100 + NEXT);
  WORLDS.laser.build(form, { index: NEXT, anchor: next.slice(), dur: 18, stage: index });
  form.finish();
  const out = [];
  for (let k = 0; k < form.scale.length / 3; k++) {
    if (!(form.scale[k * 3] > 0)) continue;
    out.push({
      p: [0, 1, 2].map((n) => form.pos[k * 3 + n] - anchor[n]),
      s: Array.from(form.scale.subarray(k * 3, k * 3 + 3)),
      q: Array.from(form.quat.subarray(k * 4, k * 4 + 4)),
      c: Array.from(form.color.subarray(k * 4, k * 4 + 4)),
    });
  }
  return out;
}

// Which part of which unit becomes which box of the wall. Each unit is cut into slices
// along its front; left stays left, so the paths do not cross. Spare slices double up on
// a box, where they cannot be told apart.
export function pairs(list, targets) {
  const slices = Math.ceil(COUNT_MIN / list.length);
  const from = [];
  for (const d of list) {
    for (let n = 0; n < slices; n++) {
      const x = d.side * (FACE_X + 0.6);
      const y = unitY(d.u) + ((d.units - 1) * RACKS.unit) / 2;
      const z = rackZ(d.k) + ((n + 0.5) / slices - 0.5) * WIDE;
      from.push({ d, n, slices, p: [x, y, z] });
    }
  }
  const angle = (p) => Math.atan2(p[0], 14 - p[2]);
  const order = (items) => items.map((it, i) => i).sort((a, b) => angle(items[a].p) - angle(items[b].p) || items[a].p[1] - items[b].p[1] || a - b);
  const sources = order(from), goals = order(targets);
  return sources.map((i, rank) => ({ from: from[i], to: targets[goals[Math.floor((rank * goals.length) / sources.length)]] }));
}

const VERT = /* glsl */`
attribute vec4 aFrom, aBox, aCut; // xyz side ; height row units shade ; slice width, across0, across1, order
attribute vec3 aToP, aToS;
attribute vec4 aToQ, aToC;
uniform float uMix, uRes;
varying vec3 vP, vN, vLocal, vSize;
varying vec4 vBox, vColor;
varying vec2 vAcross;
varying float vK, vSide, vPx;

vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }

void main() {
  float k = clamp((uMix - aCut.w * 0.26) / 0.74, 0.0, 1.0);
  float side = aFrom.w;
  float out_ = smoothstep(0.02, 0.3, k);    // the unit slides out on its rails
  float thin = smoothstep(0.24, 0.52, k);   // draws out into a wire
  float stand = smoothstep(0.4, 0.82, k);  // the wire stands up in its place
  float take = smoothstep(0.7, 1.0, k);     // and takes the colour of the wall

  // the wall's own motion, exactly as the engine moves it (core/matter.js, 'laser')
  vec3 to = aToP;
  vec4 c = aToC;
  vec3 r = aToP - ORIGIN;
  if (length(r.xz) < 3.3 && abs(r.y) < 0.05) to.y += 1.45 * sin(uTime * 1.3);
  else {
    float d = (r.y - 6.0 * sin(uTime * 0.55)) * 1.1;
    c.a *= 0.55 + 2.6 * exp(-d * d);
  }

  vec3 p = aFrom.xyz;
  p.x -= side * 1.75 * out_ * out_ * (3.0 - 2.0 * out_);
  p.z = aFrom.z;
  vec3 size = vec3(1.2, aBox.x, aCut.x + 0.002);
  // a wire: the whole depth of the unit goes into its length
  vec3 wire = vec3(0.03, 0.03, 3.0);
  size = mix(size, wire, thin);
  vec3 lane = vec3(mix(p.x, to.x, 0.45), mix(p.y, to.y, 0.3), mix(p.z, to.z, 0.3));
  p = mix(mix(p, lane, thin), to, stand);
  p.y += sin(stand * 3.14159) * 1.1;
  size = mix(size, aToS, take);
  vec4 goal = aToQ;
  // wires lie along the aisle until they stand: the wall's beams are boxes standing up
  vec4 q = normalize(mix(vec4(0.0, 0.0, 0.0, 1.0), goal.w < 0.0 ? -goal : goal, take));
  if (dot(aToS.yy, aToS.yy) > 2.0 * dot(aToS.zz, aToS.zz)) {
    // a beam: its length goes from along the aisle (z) to upright (y)
    size = mix(mix(vec3(1.2, aBox.x, aCut.x + 0.002), wire, thin), aToS.xzy, smoothstep(0.48, 0.74, k));
    float a = smoothstep(0.42, 0.72, k) * 1.5708;
    q = vec4(sin(a * 0.5), 0.0, 0.0, cos(a * 0.5));
    if (k > 0.74) { size = aToS; q = vec4(0.0, 0.0, 0.0, 1.0); }
  }

  // the way stays clear round the packet
  float mid = sin(k * 3.14159);
  vec3 away = p - uCube;
  float l = length(away);
  if (l < 3.2) p = uCube + away / max(l, 0.001) * mix(l, 3.2, mid);
  size *= mix(1.0, smoothstep(1.5, 8.0, distance(p, uCam)), mid);

  vec3 wireColor = vec3(0.012, 0.26, 0.55);
  vec4 col = vec4(mix(wireColor, c.rgb, take), mix(0.3, c.a, take));
  // never thinner than two pixels, as the engine's boxes (vPx is its width in pixels)
  float dist = distance(p, uCam);
  float unit = dist / (projectionMatrix[1][1] * uRes * 0.5);
  float middle = size.x + size.y + size.z - max(size.x, max(size.y, size.z)) - min(size.x, min(size.y, size.z));
  size = max(size, vec3(unit * 2.0) * step(0.0001, size.x));
  float wide = max(middle, unit * 2.0);
  col.rgb *= mix(1.0, max(middle / wide, 0.4), 0.8);
  vPx = wide / unit;

  // red only takes its full strength once it has stopped travelling
  col.a *= mix(1.0, 0.45 + 0.55 * smoothstep(0.86, 1.0, k), take);
  col.rgb *= mix(1.0, 0.6 + 0.4 * smoothstep(0.86, 1.0, k), take);

  // the calm version has no flights: the units draw into themselves, and each beam grows
  // where it will stand, once the camera has arrived
  if (uCalm > 0.5) {
    float leaveNow = smoothstep(0.02, 0.4, k);
    float grow = smoothstep(0.62, 1.0, uMix);
    bool gone = uMix < 0.62;
    p = gone ? aFrom.xyz : to;
    size = gone ? vec3(1.2, aBox.x, aCut.x + 0.002) * (1.0 - leaveNow) : aToS * grow;
    q = gone ? vec4(0.0, 0.0, 0.0, 1.0) : aToQ;
    col = gone ? vec4(c.rgb, 0.0) : vec4(c.rgb, c.a * grow);
    vPx = 100.0;
    k = gone ? 0.0 : 1.0;
  }

  vec3 world = p + turn(q, position * size);
  vP = world;
  vN = turn(q, normal);
  vLocal = position;
  vSize = size;
  vBox = aBox;
  vColor = col;
  vAcross = aCut.yz;
  vK = k;
  vSide = side;
  gl_Position = projectionMatrix * viewMatrix * vec4(world + uOrigin, 1.0);
}`;

const FRAG = /* glsl */`
FRONT
uniform vec3 uKey, uRim, uFog;
uniform float uDensity;
varying vec3 vP, vN, vLocal, vSize;
varying vec4 vBox, vColor;
varying vec2 vAcross;
varying float vK, vSide, vPx;

void main() {
  vec3 n = normalize(vN);
  vec3 view = uCam - vP;
  float dist = length(view);
  vec3 v = view / dist;

  // as the unit it was
  float across = mix(vAcross.x, vAcross.y, vSide > 0.0 ? vLocal.z + 0.5 : 0.5 - vLocal.z);
  vec3 drawn = front(vP, n, across, vLocal.y + 0.5, vBox.y, vBox.z, vBox.w, vSide);
  // out of the rack its flanks show: brushed sheet with a row of pressed ribs
  float rib = 0.7 + 0.3 * smoothstep(0.2, 0.5, abs(fract(vLocal.x * 5.0) - 0.5));
  vec3 sheet = lit(vP, n, vec3(0.085, 0.1, 0.125) * vBox.w * rib, 0.7);
  vec3 unitColor = air(mix(sheet, drawn, step(n.x * vSide, -0.5)), vP);

  // as the box of the wall it will be (the engine's shading, core/matter.js)
  vec3 d = (0.5 - abs(vLocal)) * vSize;
  float mid = d.x + d.y + d.z - min(d.x, min(d.y, d.z)) - max(d.x, max(d.y, d.z));
  float w = max(0.012, fwidth(mid) * 1.3);
  float edge = 1.0 - smoothstep(0.0, w, mid);
  float diff = max(dot(n, normalize(vec3(-0.4, 0.8, 0.45))), 0.0);
  float fres = pow(1.0 - abs(dot(n, v)), 3.0);
  float spec = pow(max(dot(reflect(-v, n), normalize(vec3(0.3, 0.5, -0.8))), 0.0), 24.0);
  vec3 base = vColor.rgb;
  edge *= mix(0.3, 1.0, smoothstep(3.0, 9.0, vPx));
  vec3 col = base * (0.10 + uKey * diff * 0.55) + uRim * (fres * 0.05 + spec * 0.18);
  col += (base * 1.6 + uRim * 0.035) * edge * (0.35 + 0.65 * diff);
  col += base * vColor.a * (1.0 + edge);
  col = mix(col, uFog, 1.0 - exp(-pow(dist * uDensity, 1.6)));

  // while it draws out, its arrises light up first
  float becoming = smoothstep(0.3, 0.6, vK); // it stays metal while it slides and draws out
  vec3 both = mix(unitColor + vec3(0.02, 0.2, 0.38) * edge * smoothstep(0.14, 0.4, vK) * 0.22, col, becoming);
  gl_FragColor = vec4(both, 1.0);
}`;

export function createDeparture(THREE, { shared, list, fronts, anchor }) {
  const all = pairs(list, wall(anchor));
  const count = all.length;
  const make = (w) => new Float32Array(count * w);
  const a = { aFrom: [4, make(4)], aBox: [4, make(4)], aCut: [4, make(4)], aToP: [3, make(3)], aToS: [3, make(3)], aToQ: [4, make(4)], aToC: [4, make(4)] };
  all.forEach(({ from, to }, i) => {
    const { d, n, slices, p } = from;
    a.aFrom[1].set([...p, d.side], i * 4);
    a.aBox[1].set([d.units * RACKS.unit - 0.022, ROWS[d.type], d.units, d.shade], i * 4);
    // the front reads left to right whichever wall it is on
    const lo = d.side > 0 ? n / slices : 1 - (n + 1) / slices;
    const order = Math.min(1, Math.hypot(p[0] - SWITCH.centre[0], p[2] - SWITCH.centre[2]) / 36);
    a.aCut[1].set([WIDE / slices, lo, lo + 1 / slices, order], i * 4);
    a.aToP[1].set(to.p, i * 3);
    a.aToS[1].set(to.s, i * 3);
    a.aToQ[1].set(to.q, i * 4);
    a.aToC[1].set(to.c, i * 4);
  });
  const look = LOOKS[NEXT];
  const uniforms = {
    ...shared, uFronts: { value: fronts }, uMix: { value: 0 }, uRes: { value: 800 },
    uKey: { value: new THREE.Color(`#${look.key}`) }, uRim: { value: new THREE.Color(`#${look.rim}`) },
    uFog: { value: new THREE.Color(`#${look.haze}`).multiplyScalar(0.55) }, uDensity: { value: look.density },
  };
  const rel = ANCHORS[NEXT].map((v, n) => v - anchor[n]);
  const vertex = `#define ORIGIN vec3(${rel.map((v) => v.toFixed(4)).join(', ')})\n${VERT}`;
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.Mesh(instanced(THREE, unit, count, a), shader(THREE, vertex, FRAG.replace('FRONT', FRONT), uniforms));
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    objects: [mesh],
    count,
    update({ mix, height, on }) {
      mesh.visible = on;
      uniforms.uMix.value = mix;
      uniforms.uRes.value = height;
    },
  };
}
