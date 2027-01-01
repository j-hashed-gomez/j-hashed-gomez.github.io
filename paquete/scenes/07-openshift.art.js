// What the image is made of: five machined layers, their latches and engravings, the
// movement under the packet, the bench they close on, and the 2600 pieces that arrive as
// frames and leave as the floors of a city.
import { LAYERS, IMAGE_DIGEST, LEAVE } from './07-openshift.plan.js';
import { rng } from '../core/math.js';

// ---------- geometry ----------
// A box with its twelve edges planed off, so that every one of them catches the light.
function block(out, [cx, cy, cz], [w, h, d], mat, bevel = 0.05, yaw = 0) {
  const b = Math.min(bevel, w * 0.3, h * 0.3, d * 0.3);
  const half = [w / 2, h / 2, d / 2];
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const turn = ([x, y, z]) => [x * cos + z * sin, y, z * cos - x * sin];
  const push = (pts, n) => {
    const a = pts.map((p) => turn(p)).map((p) => [p[0] + cx, p[1] + cy, p[2] + cz]);
    const u = [0, 1, 2].map((k) => a[1][k] - a[0][k]), v = [0, 1, 2].map((k) => a[2][k] - a[0][k]);
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const m = turn(n);
    if (cross[0] * m[0] + cross[1] * m[1] + cross[2] * m[2] < 0) a.reverse();
    for (let i = 1; i < a.length - 1; i++) {
      for (const p of [a[0], a[i], a[i + 1]]) {
        out.pos.push(...p);
        out.nor.push(...m);
        out.mat.push(mat);
      }
    }
  };
  // a corner of the box on the face of axis k: full on that axis, set back on the others
  const at = (signs, k) => signs.map((s, i) => s * (half[i] - (i === k ? 0 : b)));
  for (let k = 0; k < 3; k++) {
    const [i, j] = [0, 1, 2].filter((x) => x !== k);
    for (const s of [-1, 1]) {
      const quad = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => {
        const signs = [0, 0, 0];
        signs[k] = s; signs[i] = a; signs[j] = c;
        return at(signs, k);
      });
      const n = [0, 0, 0];
      n[k] = s;
      push(quad, n);
    }
    // the four edges that run along axis k
    for (const a of [-1, 1]) {
      for (const c of [-1, 1]) {
        const ends = [-1, 1].map((s) => { const signs = [0, 0, 0]; signs[k] = s; signs[i] = a; signs[j] = c; return signs; });
        const n = [0, 0, 0];
        n[i] = a * Math.SQRT1_2; n[j] = c * Math.SQRT1_2;
        push([at(ends[0], i), at(ends[1], i), at(ends[1], j), at(ends[0], j)], n);
      }
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const s = [x, y, z];
    push([at(s, 0), at(s, 1), at(s, 2)], s.map((v) => v / Math.sqrt(3)));
  }
}

// A round thing standing on its axis: pins, wheels, jewels.
function drum(out, [cx, cy, cz], r, h, mat, sides = 14, bevel = 0.03) {
  const ring = (radius, y) => Array.from({ length: sides + 1 }, (_, k) => {
    const a = (k / sides) * Math.PI * 2;
    return [cx + Math.cos(a) * radius, cy + y, cz + Math.sin(a) * radius, a];
  });
  const b = Math.min(bevel, r * 0.4, h * 0.4);
  const rows = [[ring(r - b, -h / 2), -0.7], [ring(r, -h / 2 + b), 0], [ring(r, h / 2 - b), 0], [ring(r - b, h / 2), 0.7]];
  const vertex = (p, ny) => {
    const k = Math.sqrt(1 - ny * ny);
    out.pos.push(p[0], p[1], p[2]);
    out.nor.push(Math.cos(p[3]) * k, ny, Math.sin(p[3]) * k);
    out.mat.push(mat);
  };
  for (let row = 0; row < 3; row++) {
    const [lo, a] = rows[row], [hi, c] = rows[row + 1];
    for (let k = 0; k < sides; k++) {
      const ny = row === 1 ? 0 : (a || c);
      vertex(lo[k], ny); vertex(hi[k + 1], ny); vertex(lo[k + 1], ny);
      vertex(lo[k], ny); vertex(hi[k], ny); vertex(hi[k + 1], ny);
    }
  }
  const top = rows[3][0];
  for (let k = 0; k < sides; k++) {
    for (const p of [[cx, cy + h / 2, cz], top[k + 1], top[k]]) {
      out.pos.push(p[0], p[1], p[2]);
      out.nor.push(0, 1, 0);
      out.mat.push(mat);
    }
  }
}

// Something made for one side of a square, repeated on all four.
function around(make) {
  for (let side = 0; side < 4; side++) {
    const a = side * Math.PI / 2;
    const cos = Math.cos(a), sin = Math.sin(a);
    // along the side, up, and out from the middle
    make((x, y, z) => [x * cos + z * sin, y, z * cos - x * sin], a, side);
  }
}

// One side of a square ring, as a beam; the four meet without overlapping.
const beam = (out, place, yaw, inner, outer, y, h, mat, bevel) => {
  const width = outer - inner;
  block(out, place(width / 2 - 0.002, y + h / 2, (inner + outer) / 2), [outer + inner - 0.004, h, width], mat, bevel, yaw);
};

export const MAT = { iron: 0, steel: 1, brass: 2, lacquer: 3, ceramic: 4, bright: 5, lamp: 6, inlay: 7 };

// Each layer in its own frame: x and z about the middle of the shaft, y from its underside.
function layerShape(id) {
  const out = { pos: [], nor: [], mat: [] };
  const { inner, outer, y0, y1 } = LAYERS[id - 1];
  const h = y1 - y0;
  if (id === 1) {
    // a casting: a foot, a deep wall, a floor with the seat of the movement, and buttresses
    around((place, yaw) => {
      beam(out, place, yaw, 2.15, outer, 0, 0.3, MAT.iron, 0.09);
      beam(out, place, yaw, 2.15, outer - 0.17, 0.3, h - 0.48, MAT.iron, 0.07);
      beam(out, place, yaw, 2.15, outer - 0.04, h - 0.18, 0.18, MAT.iron, 0.05);
      for (const x of [-2.1, 2.1]) block(out, place(x, h / 2 - 0.02, outer - 0.1), [0.5, h - 0.02, 0.24], MAT.iron, 0.07, yaw);
      for (const x of [-2.9, -1.2, 1.2, 2.9]) drum(out, place(x, h + 0.015, outer - 0.36), 0.1, 0.07, MAT.bright, 6, 0.02);
    });
    block(out, [0, h * 0.46, 0], [4.34, h * 0.92, 4.34], MAT.iron, 0.02);
    drum(out, [0, h * 0.92 + 0.02, 0], 2.02, 0.05, MAT.bright, 64, 0.015);
    drum(out, [0, h * 0.92 + 0.05, 0], 1.9, 0.05, MAT.iron, 64, 0.015);
  } else if (id === 2) {
    // turned steel: three plates held apart by pins
    around((place, yaw) => {
      beam(out, place, yaw, inner, outer, 0.005, 0.22, MAT.steel, 0.05);
      beam(out, place, yaw, inner + 0.22, outer - 0.3, 0.225, h - 0.445, MAT.steel, 0.04);
      beam(out, place, yaw, inner, outer, h - 0.22, 0.215, MAT.steel, 0.05);
      for (let k = -3; k <= 3; k++) drum(out, place(k * 0.9, h / 2, outer - 0.14), 0.085, h - 0.44, MAT.bright, 10, 0.02);
    });
  } else if (id === 3) {
    // packages: separate modules, each its own height, on one rail
    const r = rng(73);
    around((place, yaw) => {
      beam(out, place, yaw, inner, inner + 0.22, 0.005, h - 0.01, MAT.steel, 0.03);
      const span = outer + inner + 0.22;
      const n = 7;
      for (let k = 0; k < n; k++) {
        const w = (outer + inner) / n;
        const x = -inner - 0.22 + (k + 0.5) * w + 0.11;
        const tall = h - 0.02 - (r() < 0.4 ? 0.11 : 0);
        const deep = outer - inner - 0.24 - (r() < 0.35 ? 0.14 : 0);
        block(out, place(x, tall / 2, inner + 0.23 + deep / 2), [Math.min(w, span) - 0.07, tall, deep], MAT.brass, 0.045, yaw);
        block(out, place(x, tall + 0.012, inner + 0.23 + deep * 0.5), [w * 0.42, 0.025, deep * 0.42], MAT.bright, 0.008, yaw);
      }
    });
  } else if (id === 4) {
    // one deep lacquered piece with a fine warm line let into it
    around((place, yaw) => {
      beam(out, place, yaw, inner, outer, 0.005, 0.2, MAT.lacquer, 0.08);
      beam(out, place, yaw, inner + 0.06, outer - 0.09, 0.205, 0.055, MAT.inlay, 0.012);
      beam(out, place, yaw, inner, outer, 0.26, h - 0.265, MAT.lacquer, 0.16);
    });
  } else {
    // the lid: a white bezel with its graduations and four red jewels
    around((place, yaw) => {
      beam(out, place, yaw, inner + 0.1, outer - 0.06, 0.005, 0.17, MAT.steel, 0.03);
      beam(out, place, yaw, inner, outer, 0.175, h - 0.18, MAT.ceramic, 0.07);
      for (let k = -9; k <= 9; k++) {
        const long = k % 3 === 0;
        block(out, place(k * 0.24 + 0.14, h + 0.004, inner + 0.07 + (long ? 0.08 : 0.05)), [0.028, 0.016, long ? 0.16 : 0.1], MAT.iron, 0.004, yaw);
      }
      drum(out, place(outer - 0.27, h + 0.04, outer - 0.27), 0.18, 0.08, MAT.bright, 20, 0.025);
      drum(out, place(outer - 0.27, h + 0.09, outer - 0.27), 0.1, 0.05, MAT.lamp, 16, 0.025);
    });
  }
  return out;
}

// The four latches of a layer: they drop over the joint with the one below.
function latchShape(id) {
  const out = { pos: [], nor: [], mat: [] };
  const { outer } = LAYERS[id - 1];
  around((place, yaw) => {
    for (const x of [-outer + 0.62, outer - 0.62]) {
      if (x < 0) continue;
      block(out, place(x, 0.12, outer + 0.07), [0.34, 0.5, 0.14], MAT.bright, 0.04, yaw);
      block(out, place(x, 0.3, outer + 0.155), [0.16, 0.1, 0.05], MAT.iron, 0.015, yaw);
    }
    block(out, place(-outer + 0.62, 0.12, outer + 0.07), [0.34, 0.5, 0.14], MAT.bright, 0.04, yaw);
    block(out, place(-outer + 0.62, 0.3, outer + 0.155), [0.16, 0.1, 0.05], MAT.iron, 0.015, yaw);
  });
  return out;
}

// The movement under the packet: a balance wheel with its spokes, and a toothed rim.
function wheelShape() {
  const rim = { pos: [], nor: [], mat: [] };
  const balance = { pos: [], nor: [], mat: [] };
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2;
    block(rim, [Math.cos(a) * 1.72, 0, Math.sin(a) * 1.72], [0.17, 0.09, 0.15], MAT.brass, 0.02, -a);
    block(rim, [Math.cos(a) * 1.57, 0, Math.sin(a) * 1.57], [0.16, 0.07, 0.23], MAT.brass, 0.015, -a);
  }
  for (let k = 0; k < 40; k++) {
    const a = (k / 40) * Math.PI * 2;
    block(balance, [Math.cos(a) * 1.23, 0.02, Math.sin(a) * 1.23], [0.14, 0.11, 0.215], MAT.bright, 0.025, -a);
  }
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    block(balance, [Math.cos(a) * 0.6, 0.02, Math.sin(a) * 0.6], [1.2, 0.07, 0.14], MAT.bright, 0.02, -a);
    drum(balance, [Math.cos(a) * 1.23, 0.1, Math.sin(a) * 1.23], 0.085, 0.08, MAT.lamp, 12);
  }
  drum(balance, [0, 0.05, 0], 0.22, 0.14, MAT.brass, 20);
  return { rim, balance };
}

// ---------- shading ----------
const COMMON = /* glsl */`
float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// a dark studio: a wide soft box overhead, two tall strips, a red glow from the floor
vec3 studio(vec3 r, float rough) {
  float w = 0.05 + rough * 0.7;
  float top = smoothstep(0.86 - w, 0.86 + w, r.y) * (0.45 + 0.55 * smoothstep(-0.2 - w, 0.5 + w, r.x + r.z * 0.4));
  float az = atan(r.x, r.z);
  float left = smoothstep(0.16 + w, 0.04, abs(az + 1.15)) * smoothstep(0.85, 0.1, abs(r.y - 0.2));
  float right = smoothstep(0.1 + w, 0.02, abs(az - 1.95)) * smoothstep(0.8, 0.1, abs(r.y - 0.1));
  float front = smoothstep(0.5 + w, 0.0, abs(az - 0.35)) * smoothstep(0.5 + w, 0.0, abs(r.y - 0.42));
  float low = smoothstep(0.35, -0.85, r.y);
  float soft = 1.0 / (1.0 + rough * 1.6);
  return vec3(1.0, 0.93, 0.86) * (top * 1.5 * soft + left * 1.25 * soft + front * 0.34)
    + vec3(1.0, 0.16, 0.1) * (right * 1.5 * soft + low * 0.2) + vec3(0.028, 0.02, 0.022);
}`;

const SOLID_VERT = /* glsl */`
attribute float aMat;
varying vec3 vPos, vN, vObj, vObjN;
varying float vMat;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPos = world.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vObj = position;
  vObjN = normal;
  vMat = aMat;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const SOLID_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform float uH, uOuter, uSeam, uJam, uRunY, uRun, uLive, uCut, uDim, uOpacity;
uniform vec3 uCube;
varying vec3 vPos, vN, vObj, vObjN;
varying float vMat;
void main() {
  int m = int(vMat + 0.5);
  vec3 n = normalize(vN);
  vec3 V = normalize(cameraPosition - vPos);
  // which way along the surface, for the direction of the tool marks
  vec3 on = abs(vObjN);
  float along = on.y > 0.5 ? (abs(vObj.x) > abs(vObj.z) ? vObj.z : vObj.x) : (on.x > on.z ? vObj.z : vObj.x);
  float across = on.y > 0.5 ? (abs(vObj.x) > abs(vObj.z) ? vObj.x : vObj.z) : vObj.y;
  float grain = noise3(vObj * 5.0);
  float fine = noise3(vObj * 17.0);
  float scratch = noise3(vec3(along * 1.3, across * 55.0, dot(floor(vObjN * 1.5), vec3(3.0, 5.0, 7.0))));
  vec3 albedo = vec3(0.0), f0 = vec3(0.04), emit = vec3(0.0);
  float rough = 0.5;
  if (m == 0) { // cast iron: heavy, dull, pitted
    albedo = vec3(0.028, 0.022, 0.024) * (0.65 + grain * 0.5 + fine * 0.35);
    f0 = vec3(0.16, 0.13, 0.13) * (0.7 + fine * 0.6);
    rough = 0.62 + grain * 0.2;
    n = normalize(n + (vec3(noise3(vObj * 11.0), noise3(vObj * 11.0 + 7.0), noise3(vObj * 11.0 + 13.0)) - 0.5) * 0.35);
  } else if (m == 1) { // turned steel
    albedo = vec3(0.02);
    f0 = vec3(0.5, 0.49, 0.5) * (0.72 + scratch * 0.42);
    rough = 0.24 + scratch * 0.14;
  } else if (m == 2) { // brass, darkened
    albedo = vec3(0.018, 0.01, 0.004);
    f0 = vec3(0.72, 0.43, 0.19) * (0.7 + scratch * 0.3 + grain * 0.2);
    rough = 0.3 + grain * 0.14;
  } else if (m == 3) { // red lacquer, deep
    albedo = vec3(0.23, 0.006, 0.008) * (0.9 + grain * 0.15);
    f0 = vec3(0.055);
    rough = 0.08;
  } else if (m == 4) { // warm white ceramic
    albedo = vec3(0.43, 0.38, 0.33) * (0.94 + fine * 0.08);
    f0 = vec3(0.045);
    rough = 0.18;
  } else if (m == 5) { // polished bolts
    albedo = vec3(0.02);
    f0 = vec3(0.78, 0.74, 0.72);
    rough = 0.14;
  } else if (m == 6) { // jewels: they light when it runs
    albedo = vec3(0.12, 0.004, 0.006);
    f0 = vec3(0.06);
    rough = 0.06;
    emit = vec3(1.0, 0.09, 0.05) * (0.12 + uLive * 1.1) * (0.6 + 0.4 * max(dot(n, V), 0.0));
  } else { // the inlay
    albedo = vec3(0.35, 0.28, 0.2);
    f0 = vec3(0.5, 0.4, 0.3);
    rough = 0.25;
    emit = vec3(1.0, 0.72, 0.46) * uLive * 0.55;
  }
  vec3 key = normalize(vec3(-0.5, 0.8, 0.42));
  float nl = max(dot(n, key), 0.0);
  float nv = max(dot(n, V), 0.0);
  vec3 fres = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
  vec3 R = reflect(-V, n);
  vec3 H = normalize(key + V);
  float shine = 2.0 / max(rough * rough * rough, 0.002);
  float spec = pow(max(dot(n, H), 0.0), shine) * min(shine, 260.0) * 0.012;
  // the inside of the shaft is darker the deeper it goes, and each joint holds a shadow
  float inside = on.y < 0.5 ? step(dot(vObj.xz, vObjN.xz), 0.0) : 0.0;
  float ao = mix(1.0, 0.2 + 0.42 * smoothstep(0.0, uH, vObj.y), inside) * (on.y < 0.5 ? 0.6 + 0.4 * smoothstep(0.0, 0.16, vObj.y) : 1.0);
  vec3 col = albedo * (0.16 + nl * 1.0 * vec3(1.0, 0.93, 0.87) + max(n.y, 0.0) * 0.2 + max(dot(n, vec3(0.7, 0.1, -0.6)), 0.0) * vec3(0.5, 0.08, 0.05));
  col += studio(R, rough) * fres * 1.05 + spec * fres * nl;
  col *= ao;
  // the light the packet carries, on what is near it
  vec3 toCube = uCube - vPos;
  float far = length(toCube);
  col += (albedo * 1.4 + f0 * 0.14) * vec3(0.25, 0.85, 1.0) * max(dot(n, toCube / max(far, 0.01)), 0.0) * 0.7 / (1.0 + far * far * 0.2) * ao;
  // the joint it has just closed, hot and cooling
  float seam = smoothstep(0.13, 0.0, vObj.y) * (1.0 - on.y);
  col += vec3(1.0, 0.25, 0.1) * seam * uSeam * 1.7 + vec3(1.0, 0.55, 0.3) * uSeam * uSeam * 0.05;
  // refused: the whole piece takes on the alarm, without blinking
  col = mix(col, col * vec3(1.6, 0.35, 0.3) + vec3(0.16, 0.004, 0.0) * (0.4 + pow(1.0 - nv, 2.0) * 1.8), uJam);
  // it starts: one band of light runs down the whole image
  float band = exp(-pow((vPos.y - uRunY) * 3.2, 2.0));
  col += vec3(1.0, 0.7, 0.46) * band * uRun * (0.18 + pow(1.0 - nv, 2.0) * 0.5 + inside * 0.3);
  // and once running, a low warm light stays in the shaft
  col += vec3(0.5, 0.17, 0.07) * inside * uLive * 0.14;
  // cut into floor plates: the cut lines open before it comes apart
  vec2 tile = abs(fract(vObj.xz / 0.62 + 0.5) - 0.5) * 0.62;
  float cut = 1.0 - smoothstep(0.012, 0.035, min(tile.x, tile.y));
  col += vec3(1.0, 0.42, 0.2) * cut * uCut * 0.16;
  gl_FragColor = vec4(col * uDim, uOpacity);
}`;

// ---------- the engravings ----------
function engraving(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 96;
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return {
    texture,
    write(text, dark) {
      const g = canvas.getContext('2d');
      g.clearRect(0, 0, 1024, 96);
      g.font = '700 58px ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      // cut into the metal: a shadowed side and a lit lip
      g.fillStyle = dark ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.85)';
      g.fillText(text, 512, 51, 990);
      g.fillStyle = dark ? 'rgba(40,6,4,.95)' : 'rgba(255,232,214,.86)';
      g.fillText(text, 512, 48, 990);
      texture.needsUpdate = true;
    },
  };
}

// ---------- the bench ----------
const BENCH_VERT = /* glsl */`
varying vec3 vPos;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPos = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const BENCH_FRAG = /* glsl */`
precision highp float;
uniform vec3 uCentre;
uniform float uAlpha, uPool, uShade, uRing, uRingA;
varying vec3 vPos;
void main() {
  vec2 p = vPos.xz - uCentre.xz;
  float d = length(p);
  float box = max(abs(p.x), abs(p.y));
  float w = fwidth(box) * 1.2;
  // square tracks, as on the bed of a machine tool
  float lane = abs(fract(box / 2.2 + 0.5) - 0.5) * 2.2;
  float line = (1.0 - smoothstep(0.012, 0.012 + w, lane)) * smoothstep(4.0, 5.0, box) * exp(-d * 0.09);
  vec3 col = vec3(0.09, 0.012, 0.012) * exp(-d * d * 0.008) * (0.55 + uPool);
  col += vec3(0.4, 0.09, 0.06) * line * (0.35 + uPool * 0.5);
  // the shadow of what stands on it
  col *= 1.0 - uShade * 0.86 * (1.0 - smoothstep(3.4, 6.2, box));
  // the shock of a layer seating
  float ring = exp(-pow((box - uRing) * 3.5, 2.0));
  col += vec3(1.0, 0.38, 0.22) * ring * uRingA * 0.16;
  float fade = 1.0 - smoothstep(11.0, 24.0, d);
  gl_FragColor = vec4(col, uAlpha * fade);
}`;

// ---------- the pieces ----------
// They are, at each end, exactly the shared matter of that world: same boxes, same shading.
const PIECE_VERT = /* glsl */`
precision highp float;
attribute vec3 aFrame, aFrameS, aCell, aCellS, aCity, aCityS;
attribute vec4 aFrameC, aCityC;
attribute vec3 aInfo;  // layer it gathers into, window seed, when it sets off on arrival
attribute vec4 aDrop;  // its place on a floor plate (x, z), the level, a small ripple
attribute vec2 aPlate; // its size on the plate
uniform float uU, uTime, uResY, uCalm;
uniform vec3 uRing, uCube, uHome;
uniform vec3 uFrom[5], uTo[5];
uniform float uScaleAt[5];
varying vec3 vNormal, vWorld, vLocal, vSize;
varying vec4 vColor;
varying float vPx, vSeed, vCity, vSolid, vDim, vRise;
vec3 yawed(vec3 v, float a) { return vec3(cos(a) * v.x + sin(a) * v.z, v.y, cos(a) * v.z - sin(a) * v.x); }
vec3 metalOf(int l) { return l == 0 ? vec3(0.06, 0.04, 0.045) : l == 1 ? vec3(0.17, 0.15, 0.155) : l == 2 ? vec3(0.17, 0.09, 0.032) : l == 3 ? vec3(0.2, 0.008, 0.012) : vec3(0.36, 0.31, 0.27); }
void main() {
  vec3 p, s;
  vec4 c;
  float yaw = 0.0;
  vCity = 0.0;
  vSolid = 0.0;
  vDim = 1.0;
  vRise = 0.0;
  if (uU < ${(LEAVE - 1).toFixed(2)}) {
    int l = int(aInfo.x);
    // the frames, turning as the shared matter does, each closes in as one square
    vec3 r = aFrame - uRing;
    float a = uTime * 0.035 * (mod(floor(r.y * 1.1), 2.0) < 0.5 ? 1.0 : -1.0);
    vec3 was = uRing + vec3(cos(a) * r.x - sin(a) * r.z, r.y, sin(a) * r.x + cos(a) * r.z);
    float k = clamp((uU - 1.3 - aInfo.z) / 1.05, 0.0, 1.0);
    float e = k * k * (3.0 - 2.0 * k);
    vec3 cell = uTo[l] + aCell * uScaleAt[l];
    p = mix(was, cell, e);
    // wide of the packet on the way
    vec2 out_ = p.xz - uCube.xz;
    p.xz += out_ / max(length(out_), 0.001) * max(3.4 - length(out_), 0.0) * sin(e * 3.14159265);
    s = mix(aFrameS, aCellS * uScaleAt[l], smoothstep(0.25, 1.0, e));
    c = mix(aFrameC, vec4(metalOf(l), 0.0), smoothstep(0.1, 0.8, e));
    yaw = -a * (1.0 - e);
    vSolid = smoothstep(0.5, 1.0, e);
  } else {
    // floor plates: each level leaves its layer whole and is slapped flat on the ground,
    // opening into streets; then the floors shoot up, street after street, into towers
    int level = int(aDrop.z);
    int l = int(min(floor(aDrop.z / 2.0), 4.0));
    float go = ${LEAVE.toFixed(2)} + aDrop.z * 0.12;
    float land = go + 1.35;
    float k = clamp((uU - go) / (land - go), 0.0, 1.0);
    vec3 from = uFrom[l] + vec3(aDrop.x, 0.25 + 0.3 * mod(aDrop.z, 2.0), aDrop.y);
    float ground = -11.0 + uRing.y + aDrop.z * 0.012;
    vec3 flat_ = vec3(aCity.x, ground, aCity.z);
    float e = smoothstep(0.06, 1.0, k);
    p = mix(from, flat_, e);
    p.y = mix(from.y - 0.5 * smoothstep(0.0, 0.1, k), ground, e * e);
    float open_ = smoothstep(0.1, 0.8, k);
    s = mix(vec3(aPlate.x, 0.14, aPlate.y), vec3(aCityS.x, min(aCityS.y, 0.05), aCityS.z), open_);
    s *= step(0.001, uU - go);
    // the rise: the nearer streets first
    float start = 14.1 + aDrop.w * 1.85;
    float r = clamp((uU - start + 0.4 * uCalm) / mix(0.85, 1.5, uCalm), 0.0, 1.0);
    float up = r * r * (3.0 - 2.0 * r);
    p.y = mix(p.y, aCity.y, up + 0.14 * (1.0 - uCalm) * sin(r * 3.14159265) * r);
    s.y = mix(s.y, aCityS.y, up);
    vec3 d = p - uHome;
    float near = length(d);
    p += d / max(near, 0.001) * max(3.4 - near, 0.0) * sin(k * 3.14159265);
    // a plate takes the material of its layer and cools to concrete where it lands
    c = mix(vec4(metalOf(l) * (l == 4 ? 0.34 : 0.65), 0.0), aCityC, 0.55 * smoothstep(0.5, 1.0, k) + 0.45 * up);
    vRise = max(sin(r * 3.14159265), 0.4 * k * (1.0 - up)) * step(0.001, uU - go) * (1.0 - 0.75 * uCalm);
    // with less movement the windows stay low until the shot has come to rest
    vCity = smoothstep(0.75, 1.0, r) * (1.0 - 0.6 * uCalm * (1.0 - smoothstep(16.7, 17.6, uU)));
    vSolid = 1.0 - smoothstep(0.0, 1.0, r);
    // a piece about to fill the lens steps back
    float mid_ = sin(k * 3.14159265);
    vDim = mix(1.0, smoothstep(3.0, 13.0, distance(p, cameraPosition)), mid_);
    s *= mix(1.0, smoothstep(1.5, 7.0, distance(p, cameraPosition)), mid_);
  }
  vPx = 100.0;
  if (s.x > 0.0) {
    float away = distance(p, cameraPosition);
    float unit = away / (projectionMatrix[1][1] * uResY * 0.5);
    float middle = s.x + s.y + s.z - max(s.x, max(s.y, s.z)) - min(s.x, min(s.y, s.z));
    s = max(s, vec3(unit * 2.0));
    float wide = max(middle, unit * 2.0);
    c.rgb *= mix(1.0, max(middle / wide, 0.4), 0.8);
    vPx = wide / unit;
  }
  vec3 local = yawed(position * s, yaw);
  vec4 world = vec4(p + local, 1.0);
  vNormal = yawed(normal, yaw);
  vWorld = world.xyz;
  vLocal = position;
  vSize = s;
  vColor = c;
  vSeed = aInfo.y;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const PIECE_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform float uDensity;
uniform vec3 uKey, uRim, uFog;
varying vec3 vNormal, vWorld, vLocal, vSize;
varying vec4 vColor;
varying float vPx, vSeed, vCity, vSolid, vDim, vRise;
void main() {
  vec3 n = normalize(vNormal);
  vec3 view = cameraPosition - vWorld;
  float dist = length(view);
  vec3 v = view / dist;
  vec3 d = (0.5 - abs(vLocal)) * vSize;
  float mid = d.x + d.y + d.z - min(d.x, min(d.y, d.z)) - max(d.x, max(d.y, d.z));
  float w = max(0.012, fwidth(mid) * 1.3);
  float edge = 1.0 - smoothstep(0.0, w, mid);
  edge *= mix(0.3, 1.0, smoothstep(3.0, 9.0, vPx));
  float diff = max(dot(n, normalize(vec3(-0.4, 0.8, 0.45))), 0.0);
  float fres = pow(1.0 - abs(dot(n, v)), 3.0);
  float spec = pow(max(dot(reflect(-v, n), normalize(vec3(0.3, 0.5, -0.8))), 0.0), 24.0);
  vec3 base = vColor.rgb;
  vec3 col = base * (0.10 + uKey * diff * 0.55) + uRim * (fres * 0.05 + spec * 0.18);
  col += (base * 1.6 + uRim * 0.035) * edge * (0.35 + 0.65 * diff);
  col += base * vColor.a * (1.0 + edge);
  // on the way they are solid lumps with a lit side, not outlines
  vec3 heavy = base * (0.35 + diff * 0.9) + studio(reflect(-v, n), 0.45) * (0.045 + base * 0.5) + base * edge * 0.6;
  col = mix(col, heavy * 0.7, vSolid) * vDim;
  // a floor on its way up carries the last of the red along its arrises
  col += vec3(0.75, 0.16, 0.07) * edge * vRise * 0.8;
  // lit windows, once a floor is in place
  vec2 g = vec2(dot(vLocal.xz * vSize.xz, vec2(abs(n.z), abs(n.x))), vLocal.y * vSize.y);
  vec2 cell = floor(g * vec2(5.0, 6.0) + 0.5);
  vec2 f = abs(fract(g * vec2(5.0, 6.0) + 0.5) - 0.5);
  float h = fract(sin(dot(cell + floor(vWorld.xz * 0.6), vec2(12.9898, 78.233)) + vSeed * 17.0) * 43758.5453);
  float lit = step(0.72, h) * step(f.x, 0.26) * step(f.y, 0.22) * step(abs(n.y), 0.5);
  col += mix(vec3(1.0, 0.55, 0.18), vec3(0.2, 0.75, 1.0), step(0.91, h)) * lit * 1.5 * vCity;
  float fog = 1.0 - exp(-pow(dist * uDensity, 1.6));
  gl_FragColor = vec4(mix(col, uFog, fog), 1.0);
}`;

export function createArt(THREE, { pieces }) {
  const geometryOf = (shape) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(shape.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(shape.nor, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(shape.mat, 1));
    return g;
  };
  const solid = (h, extra = {}) => new THREE.ShaderMaterial({
    vertexShader: SOLID_VERT, fragmentShader: SOLID_FRAG, ...extra,
    uniforms: {
      uH: { value: h }, uOuter: { value: 1 }, uSeam: { value: 0 }, uJam: { value: 0 }, uRunY: { value: 9 }, uRun: { value: 0 },
      uLive: { value: 0 }, uCut: { value: 0 }, uDim: { value: 1 }, uOpacity: { value: 1 }, uCube: { value: new THREE.Vector3() },
    },
  });

  const layers = LAYERS.map((layer) => {
    const node = new THREE.Group();
    const body = new THREE.Mesh(geometryOf(layerShape(layer.id)), solid(layer.y1 - layer.y0));
    node.add(body);
    // the base has nothing under it to latch on to
    const latch = layer.id > 1 ? new THREE.Mesh(geometryOf(latchShape(layer.id)), solid(1)) : null;
    if (latch) node.add(latch);
    const text = engraving(THREE);
    const h = layer.y1 - layer.y0;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 0.347),
      new THREE.MeshBasicMaterial({ map: text.texture, transparent: true, depthWrite: false }));
    if (layer.id === 5) {
      // on the lid it is read from above, along the front of the bezel
      plate.rotation.x = -Math.PI / 2;
      plate.scale.setScalar(0.74);
      plate.position.set(0, h + 0.012, (layer.inner + layer.outer) / 2 + 0.08);
    } else {
      // on the front face, at the height that has room for it
      plate.position.set(0, [0, 0.6, h - 0.11, 0.4, 0.47][layer.id], layer.outer + [0, 0.0, 0.012, 0.012, 0.012][layer.id]);
      plate.position.z += layer.id === 1 ? -0.155 : 0;
      plate.scale.setScalar([0, 1, 0.62, 0.95, 0.9][layer.id]);
    }
    node.add(plate);
    return { node, body, latch, plate, text };
  });

  const { rim, balance } = wheelShape();
  const base = LAYERS[0];
  const seat = (base.y1 - base.y0) * 0.92 + 0.14;
  const wheels = [rim, balance].map((shape, i) => {
    const mesh = new THREE.Mesh(geometryOf(shape), solid(0.2));
    mesh.position.y = seat + i * 0.02;
    layers[0].node.add(mesh);
    return mesh;
  });

  const bench = new THREE.Mesh(new THREE.PlaneGeometry(50, 50).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({ vertexShader: BENCH_VERT, fragmentShader: BENCH_FRAG, transparent: true, depthWrite: false,
      uniforms: { uCentre: { value: new THREE.Vector3() }, uAlpha: { value: 0 }, uPool: { value: 0 }, uShade: { value: 0 }, uRing: { value: 0 }, uRingA: { value: 0 } } }));
  bench.position.y = LAYERS[0].y0 - 1.9;
  bench.renderOrder = -1;

  const box = new THREE.BoxGeometry(1, 1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = box.index;
  geo.setAttribute('position', box.getAttribute('position'));
  geo.setAttribute('normal', box.getAttribute('normal'));
  for (const [name, width] of [['aFrame', 3], ['aFrameS', 3], ['aFrameC', 4], ['aCell', 3], ['aCellS', 3], ['aCity', 3], ['aCityS', 3], ['aCityC', 4], ['aInfo', 3], ['aDrop', 4], ['aPlate', 2]]) {
    geo.setAttribute(name, new THREE.InstancedBufferAttribute(pieces[name], width));
  }
  geo.instanceCount = pieces.count;
  const vec3s = (n) => Array.from({ length: n }, () => new THREE.Vector3());
  const matter = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: PIECE_VERT, fragmentShader: PIECE_FRAG,
    uniforms: {
      uU: { value: 0 }, uTime: { value: 0 }, uResY: { value: 800 }, uCalm: { value: 0 }, uRing: { value: new THREE.Vector3() }, uCube: { value: new THREE.Vector3() }, uHome: { value: new THREE.Vector3() },
      uFrom: { value: vec3s(5) }, uTo: { value: vec3s(5) }, uScaleAt: { value: [1, 1, 1, 1, 1] },
      uDensity: { value: 0.012 }, uKey: { value: new THREE.Color() }, uRim: { value: new THREE.Color() }, uFog: { value: new THREE.Color() },
    } }));
  matter.frustumCulled = false;

  let lang = null;
  return {
    layers, wheels, bench, matter,
    write(next, names) {
      if (next === lang) return;
      lang = next;
      layers.forEach((l, i) => {
        const digest = LAYERS[i].digest.slice(0, 12);
        l.text.write(i === 4 ? `sha256:${IMAGE_DIGEST.slice(0, 20)}` : `${names[i].toUpperCase()}  ${digest}`, i === 4);
      });
    },
    dispose() { layers.forEach((l) => l.text.texture.dispose()); },
  };
}
