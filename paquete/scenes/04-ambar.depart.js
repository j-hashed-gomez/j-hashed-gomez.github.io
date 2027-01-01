// The way out of stage 4. The server units slide out of their racks, fly down the aisle at
// their own size and brick up a wall of fronts where stage 5 stands, its two gateways left
// open. Then the wall narrows into stage 5's posts, emitters and rods, landing on its boxes
// one for one. Every front starts exactly where it was, wearing the same drawing.
import { makeForm } from '../core/form.js';
import { ANCHORS } from '../core/path.js';
import { WORLDS, LOOKS } from './worlds.js';
import { shader, instanced, FRONT, FACE_X, WIDE, ROWS, ATLAS } from './04-ambar.art.js';
import { RACKS, SWITCH, rackZ, unitY } from './04-ambar.plan.js';
import { FLOOR as WALL_FLOOR, WALL_Z, LINTEL, gateX, gateHalf } from './05-atos.plan.js';

const COUNT_MIN = 2600;
const f = (n) => n.toFixed(4);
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

// The wall the units build on the way: columns of fronts, left rack row to the left half,
// the gates of stage 5 left open. Returns where each unit of `list` goes (same order), in
// stage 5's own coordinates, with the order in which it gets there (low courses first).
const COLUMNS = 16;
const ROW = 4; // units to a course of the wall: they land course by course
export const AHEAD = { wide: 31, tall: 33 }; // how far in front of the lens the wall is built
export const COLUMN = WIDE + 0.03;
export function bricks(list, tall = false) {
  const gate = Math.ceil((LINTEL - WALL_FLOOR) / RACKS.unit);
  const cols = Array.from({ length: COLUMNS }, (_, i) => {
    const x = (i - (COLUMNS - 1) / 2) * COLUMN;
    const open = Math.abs(Math.abs(x) - gateX(tall)) < gateHalf(tall);
    return { x, base: open ? gate : 0, used: 0 };
  });
  const order = list.map((d, i) => i).sort((a, b) => list[a].side - list[b].side || list[a].k - list[b].k || list[a].u - list[b].u);
  const out = new Array(list.length);
  let top = 0;
  for (const i of order) {
    const d = list[i];
    const half = d.side < 0 ? cols.slice(0, COLUMNS / 2) : cols.slice(COLUMNS / 2);
    const c = half.reduce((low, o) => (o.base + o.used < low.base + low.used ? o : low));
    const u = c.base + c.used;
    c.used += d.units;
    top = Math.max(top, u + d.units);
    out[i] = { p: [c.x, WALL_FLOOR + (u + d.units / 2) * RACKS.unit, WALL_Z], course: u };
  }
  const rows = Math.floor(top / ROW);
  out.forEach((b, i) => { b.order = Math.min(rows, Math.floor((b.course + list[i].units / 2) / ROW)) / rows; });
  return out;
}

// Which part of which unit becomes which box of the wall. Each unit is cut into slices
// along its front; left stays left, so the paths do not cross. Spare slices double up on
// a box, where they cannot be told apart.
export function pairs(list, targets, tall = false) {
  const slices = Math.ceil(COUNT_MIN / list.length);
  const built = bricks(list, tall);
  const from = [];
  list.forEach((d, i) => {
    for (let n = 0; n < slices; n++) {
      const x = d.side * (FACE_X + 0.6);
      const y = unitY(d.u) + ((d.units - 1) * RACKS.unit) / 2;
      const z = rackZ(d.k) + ((n + 0.5) / slices - 0.5) * WIDE;
      // where its slice stands in the wall, left to right
      const across = d.side > 0 ? (n + 0.5) / slices : 1 - (n + 0.5) / slices;
      from.push({ d, n, slices, p: [x, y, z], brick: built[i], at: [built[i].p[0] + (across - 0.5) * WIDE, built[i].p[1]] });
    }
  });
  const order = (items, at) => items.map((it, i) => i).sort((a, b) => at(items[a])[0] - at(items[b])[0] || at(items[a])[1] - at(items[b])[1] || a - b);
  const sources = order(from, (s) => s.at), goals = order(targets, (t) => t.p);
  return sources.map((i, rank) => ({ from: from[i], to: targets[goals[Math.floor((rank * goals.length) / sources.length)]] }));
}

const VERT = /* glsl */`
attribute vec4 aFrom, aBox, aCut; // xyz side ; height row units shade ; slice width, across0, across1, order
attribute vec4 aBrick; // where the whole unit stands in the wall, and when it gets there
attribute vec3 aToP, aToS;
attribute vec4 aToC;
uniform float uMix, uRes;
uniform vec3 uWall; // where the wall stands while it is built, from where it ends up
uniform float uFace; // and how far it is turned to face the lens
varying vec3 vP, vN, vLocal, vSize, vFace;
varying vec4 vBox, vColor;
varying vec2 vAcross;
varying float vFly, vTake, vSide, vPx, vLanded;

vec3 along(vec3 a, vec3 b, vec3 c, vec3 d, float t) {
  float s = 1.0 - t;
  return a * s * s * s + 3.0 * b * s * s * t + 3.0 * c * s * t * t + d * t * t * t;
}

void main() {
  float side = aFrom.w;
  float mid = (aCut.y + aCut.z) * 0.5 - 0.5; // of the slice across its unit
  float dz = mid * ${WIDE.toFixed(4)} * side;
  // the unit slides out on its rails, the ones by the switch first
  float slide = smoothstep(0.05 + aCut.w * 0.07, 0.2 + aCut.w * 0.07, uMix);
  // then flies down the aisle and takes its course in the wall: a whole course lands at
  // once, the lowest first
  float f = clamp((uMix - 0.09 - aBrick.w * 0.23) / 0.16, 0.0, 1.0);
  float fly = f * f * (3.0 - 2.0 * f);
  vec3 start = vec3(aFrom.x - side * 1.75 * slide, aFrom.y, aFrom.z - dz);
  vec3 axis = vec3(cos(uFace), 0.0, -sin(uFace)); // along the wall
  vec3 hinge = vec3(ORIGIN.x, aBrick.y, aBrick.z);
  vec3 goal = hinge + uWall + axis * (aBrick.x - ORIGIN.x);
  vec3 c1 = vec3(side * 3.1, start.y, start.z - 20.0);
  vec3 c2 = vec3(goal.x * 0.75, goal.y, goal.z + 22.0);
  // about its own upright axis, so that its front ends up facing back up the aisle
  float yaw = (side * 1.5708 + uFace) * smoothstep(0.12, 0.88, fly);
  vec3 p = along(start, c1, c2, goal, fly);
  // it reaches its height first and comes in level, so that the courses read as courses
  p.y = mix(start.y, goal.y, smoothstep(0.0, 0.5, f));
  p += vec3(sin(yaw), 0.0, cos(yaw)) * dz;
  vec3 size = vec3(mix(1.2, 0.5, smoothstep(0.0, 0.5, fly)), aBox.x, aCut.x + 0.002);

  // the way stays clear round the packet
  float flying = sin(fly * 3.14159);
  vec3 away = p - uCube;
  float l = length(away);
  p += away / max(l, 0.001) * max(2.6 - l, 0.0) * flying;
  size *= mix(1.0, smoothstep(1.5, 6.0, distance(p, uCam)), flying);

  // the wall's own motion, exactly as the engine moves it (core/matter.js, 'laser')
  vec3 to = aToP;
  vec4 c = aToC;
  vec3 r = aToP - ORIGIN;
  if (length(r.xz) < 3.3 && abs(r.y) < 0.05) to.y += 1.45 * sin(uTime * 1.3);
  else {
    float d = (r.y - 6.0 * sin(uTime * 0.55)) * 1.1;
    c.a *= 0.55 + 2.6 * exp(-d * d);
  }
  // it has stood as a wall for a moment; now it narrows into posts, emitters and rods
  float take = smoothstep(0.0, 1.0, clamp((uMix - 0.76 - aCut.w * 0.05) / 0.19, 0.0, 1.0));
  vec3 becomes = vec3(aToS.z, aToS.y, aToS.x); // seen in the turned unit's own axes
  // first it narrows where it stands, so the wall opens into bars; then the bars settle
  float narrow = smoothstep(0.0, 0.55, take), settle = smoothstep(0.25, 1.0, take);
  p = mix(p, to, settle);
  size = vec3(mix(size.x, becomes.x, narrow), mix(size.y, becomes.y, settle), mix(size.z, becomes.z, narrow));
  float turned = side * 1.5708;
  yaw = mix(yaw, turned, settle);

  // the calm version has no flights: units draw into themselves, the wall grows where it
  // stands, and each box of the next one grows where it will be
  if (uCalm > 0.5) {
    float gone = smoothstep(0.06, 0.34, uMix);
    float built = smoothstep(0.4 + aBrick.w * 0.1, 0.56 + aBrick.w * 0.1, uMix);
    float shut = smoothstep(0.74, 0.85, uMix);
    float grown = smoothstep(0.85, 0.98, uMix);
    bool early = uMix < 0.37, late = uMix > 0.85;
    yaw = early ? 0.0 : late ? turned : turned + uFace;
    p = early ? aFrom.xyz : late ? to : goal + axis * mid * ${WIDE.toFixed(4)};
    size = early ? vec3(1.2, aBox.x, aCut.x + 0.002) * (1.0 - gone)
      : late ? becomes * grown : vec3(0.5, aBox.x * built, aCut.x + 0.002) * (1.0 - shut) * step(0.001, built);
    fly = early ? 0.0 : 1.0;
    take = late ? 1.0 : 0.0;
  }

  vec4 col = vec4(c.rgb, mix(0.0, c.a, take));
  // never thinner than two pixels, as the engine's boxes (vPx is its width in pixels)
  float dist = distance(p, uCam);
  float unit = dist / (projectionMatrix[1][1] * uRes * 0.5);
  float middle = size.x + size.y + size.z - max(size.x, max(size.y, size.z)) - min(size.x, min(size.y, size.z));
  size = max(size, vec3(unit * 2.0) * step(0.0001, size.x));
  float wide = max(middle, unit * 2.0);
  col.rgb *= mix(1.0, max(middle / wide, 0.4), 0.8 * take);
  vPx = wide / unit;
  // red only takes its full strength once it has arrived
  col.a *= 0.45 + 0.55 * smoothstep(0.93, 1.0, uMix);
  col.rgb *= 0.6 + 0.4 * smoothstep(0.93, 1.0, uMix);

  vec2 turn = vec2(cos(yaw), sin(yaw));
  vec3 local = position * size;
  vec3 world = p + vec3(turn.x * local.x + turn.y * local.z, local.y, turn.x * local.z - turn.y * local.x);
  vP = world;
  vN = vec3(turn.x * normal.x + turn.y * normal.z, normal.y, turn.x * normal.z - turn.y * normal.x);
  vFace = normal;
  vLocal = position;
  vSize = size;
  // the course that has just landed shows its edge for a moment
  vLanded = step(0.25 + aBrick.w * 0.23, uMix) * (1.0 - smoothstep(0.0, 0.07, uMix - 0.25 - aBrick.w * 0.23));
  vBox = aBox;
  vColor = col;
  vAcross = aCut.yz;
  vFly = fly;
  vTake = take;
  vSide = side;
  gl_Position = projectionMatrix * viewMatrix * vec4(world + uOrigin, 1.0);
}`;

const FRAG = /* glsl */`
FRONT
uniform vec3 uKey, uRim, uFog;
uniform float uDensity;
varying vec3 vP, vN, vLocal, vSize, vFace;
varying vec4 vBox, vColor;
varying vec2 vAcross;
varying float vFly, vTake, vSide, vPx, vLanded;

void main() {
  vec3 n = normalize(vN);
  vec3 view = uCam - vP;
  float dist = length(view);
  vec3 v = view / dist;
  float isFront = step(vFace.x * vSide, -0.5);

  // as the unit it was
  float across = mix(vAcross.x, vAcross.y, vSide > 0.0 ? vLocal.z + 0.5 : 0.5 - vLocal.z);
  vec3 drawn = front(vP, n, across, vLocal.y + 0.5, vBox.y, vBox.z, vBox.w, vSide);
  // out of the rack its flanks show: brushed sheet with a row of pressed ribs
  float rib = 0.7 + 0.3 * smoothstep(0.2, 0.5, abs(fract(vLocal.x * 5.0) - 0.5));
  vec3 sheet = lit(vP, n, vec3(0.085, 0.1, 0.125) * vBox.w * rib, 0.7);
  vec3 unitColor = air(mix(sheet, drawn, isFront), vP);

  // as a brick of the wall: the same front under a high soft light, still steel
  vec2 uv = vec2(across, 1.0 - (vBox.y + (0.5 - vLocal.y) * vBox.z) * ${f(ATLAS.row / ATLAS.h)});
  vec4 t = texture2D(uFronts, uv);
  vec3 metal = mix(vec3(0.014, 0.018, 0.024), vec3(0.2, 0.22, 0.25), t.r * t.r * 1.8) * vBox.w;
  vec3 high = normalize(vec3(-0.25, 0.6, 0.75));
  float diff = max(dot(n, high), 0.0);
  // pooled: brightest round the packet, falling off towards the ends of the wall
  vec3 toCube = uCube - vP;
  // a key from above the middle, falling away to the ends and down to the floor, so that
  // it has a shape and is not a lit poster
  float rise = clamp((vP.y - (ORIGIN.y - 4.6)) / 12.0, 0.0, 1.0);
  float wx = vP.x - uCam.x;
  float pool = (0.3 + 1.25 * exp(-wx * wx * 0.006)) * (0.35 + 0.9 * rise * rise);
  vec3 built = mix(metal * 0.35, metal * (1.0 - 0.9 * t.b), isFront) * (0.4 + 2.5 * diff) * pool * vec3(0.76, 0.9, 1.1);
  // and the packet throws its own colour on the courses behind it
  built += metal * vec3(0.05, 0.7, 1.0) * 1.6 * exp(-dot(toCube.xy, toCube.xy) * 0.07) * isFront * (1.0 - t.b);
  // lamps at its foot wash up the fronts, and the brushed steel catches them
  built += vec3(0.05, 0.1, 0.16) * t.g * (1.0 - t.b) * isFront * exp(-max(vP.y - (ORIGIN.y - 4.6), 0.0) * 0.45) * 2.2;
  // a lit upper lip on every unit, a shadow under it
  float lip = smoothstep(0.5 - 0.035 / vSize.y, 0.5, vLocal.y) * isFront;
  built += vec3(0.16, 0.25, 0.34) * lip * pool * (t.g + vLanded * 1.4);
  // and its power light
  vec2 q = vec2((across - 0.93) * ${f(WIDE)}, vLocal.y * vSize.y);
  built += vec3(0.02, 0.5, 0.2) * (1.0 - smoothstep(0.018, 0.035, length(q))) * isFront * step(0.35, fract(vBox.w * 17.0));
  built = mix(built, uFog, 1.0 - exp(-pow(abs(dist / 190.0), 2.0)));

  // as the box of the wall it will be (the engine's shading, core/matter.js)
  vec3 d = (0.5 - abs(vLocal)) * vSize;
  float midd = d.x + d.y + d.z - min(d.x, min(d.y, d.z)) - max(d.x, max(d.y, d.z));
  float w = max(0.012, fwidth(midd) * 1.3);
  float edge = (1.0 - smoothstep(0.0, w, midd)) * mix(0.3, 1.0, smoothstep(3.0, 9.0, vPx));
  float key = max(dot(n, normalize(vec3(-0.4, 0.8, 0.45))), 0.0);
  float fres = pow(max(1.0 - abs(dot(n, v)), 0.0), 3.0);
  float spec = pow(max(dot(reflect(-v, n), normalize(vec3(0.3, 0.5, -0.8))), 0.0), 24.0);
  vec3 base = vColor.rgb;
  vec3 col = base * (0.10 + uKey * key * 0.55) + uRim * (fres * 0.05 + spec * 0.18);
  col += (base * 1.6 + uRim * 0.035) * edge * (0.35 + 0.65 * key);
  col += base * vColor.a * (1.0 + edge);
  col = mix(col, uFog, 1.0 - exp(-pow(dist * uDensity, 1.6)));

  vec3 both = mix(unitColor, built, smoothstep(0.02, 0.3, vFly));
  gl_FragColor = vec4(mix(both, col, vTake), 1.0);
}`;

export function createDeparture(THREE, { shared, list, fronts, anchor }) {
  const tall = typeof innerWidth === 'number' && innerHeight > innerWidth;
  const all = pairs(list, wall(anchor), tall);
  const rel = ANCHORS[NEXT].map((v, n) => v - anchor[n]);
  const count = all.length;
  const make = (w) => new Float32Array(count * w);
  const a = { aFrom: [4, make(4)], aBox: [4, make(4)], aCut: [4, make(4)], aToP: [3, make(3)], aToS: [3, make(3)], aBrick: [4, make(4)], aToC: [4, make(4)] };
  all.forEach(({ from, to }, i) => {
    const { d, n, slices, p, brick } = from;
    a.aFrom[1].set([...p, d.side], i * 4);
    a.aBox[1].set([d.units * RACKS.unit - 0.022, ROWS[d.type], d.units, d.shade], i * 4);
    // the front reads left to right whichever wall it is on
    const lo = d.side > 0 ? n / slices : 1 - (n + 1) / slices;
    const order = Math.min(1, Math.hypot(p[0] - SWITCH.centre[0], p[2] - SWITCH.centre[2]) / 36);
    a.aCut[1].set([WIDE / slices, lo, lo + 1 / slices, order], i * 4);
    a.aToP[1].set(to.p, i * 3);
    a.aToS[1].set(to.s, i * 3);
    a.aBrick[1].set([...brick.p.map((v, j) => v + rel[j]), brick.order], i * 4);
    a.aToC[1].set(to.c, i * 4);
  });
  const look = LOOKS[NEXT];
  const uniforms = {
    ...shared, uFronts: { value: fronts }, uMix: { value: 0 }, uRes: { value: 800 }, uWall: { value: new THREE.Vector3() }, uFace: { value: 0 },
    uKey: { value: new THREE.Color(`#${look.key}`) }, uRim: { value: new THREE.Color(`#${look.rim}`) },
    uFog: { value: new THREE.Color(`#${look.haze}`).multiplyScalar(0.55) }, uDensity: { value: look.density },
  };
  const vertex = `#define ORIGIN vec3(${rel.map((v) => v.toFixed(4)).join(', ')})\n${VERT}`;
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const fragment = `#define ORIGIN vec3(${rel.map((v) => v.toFixed(4)).join(', ')})\n${FRAG.replace('FRONT', FRONT)}`;
  const mesh = new THREE.Mesh(instanced(THREE, unit, count, a), shader(THREE, vertex, fragment, uniforms));
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    objects: [mesh],
    count,
    // lens: where the camera is and where the middle of the screen looks, from this stage
    update({ mix, height, on, lens }) {
      if (lens) {
        const end = rel[2] + WALL_Z;
        const z = Math.max(end, lens.at[2] - (tall ? AHEAD.tall : AHEAD.wide));
        const x = lens.at[0] + (lens.way[0] / Math.min(lens.way[2], -0.2)) * (z - lens.at[2]);
        uniforms.uWall.value.set(x - rel[0], 0, z - end);
        uniforms.uFace.value = Math.atan2(-lens.way[0], -lens.way[2]);
      }
      mesh.visible = on;
      uniforms.uMix.value = mix;
      uniforms.uRes.value = height;
    },
  };
}
