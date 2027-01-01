// What the image is made of: five machined layers, their latches and engravings, the
// movement under the packet, the bench they close on, and the 2600 pieces that arrive as
// frames and leave as the floors of a city.
import { LAYERS, IMAGE_DIGEST, LEAVE, TAKE, GATHER } from './07-openshift.plan.js';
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
      beam(out, place, yaw, 1.6, outer, 0, 0.3, MAT.iron, 0.09);
      beam(out, place, yaw, 1.6, outer - 0.17, 0.3, h - 0.48, MAT.iron, 0.07);
      beam(out, place, yaw, 1.6, outer - 0.04, h - 0.18, 0.18, MAT.iron, 0.05);
      for (const x of [-2.1, 2.1]) block(out, place(x, h / 2 - 0.02, outer - 0.1), [0.5, h - 0.02, 0.24], MAT.iron, 0.07, yaw);
      for (const x of [-2.9, -1.2, 1.2, 2.9]) drum(out, place(x, h + 0.015, outer - 0.36), 0.1, 0.07, MAT.bright, 6, 0.02);
    });
    block(out, [0, h * 0.46, 0], [3.22, h * 0.92, 3.22], MAT.iron, 0.02);
    drum(out, [0, h * 0.92 + 0.02, 0], 1.52, 0.05, MAT.bright, 64, 0.015);
    drum(out, [0, h * 0.92 + 0.05, 0], 1.44, 0.05, MAT.iron, 64, 0.015);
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
      for (let k = -6; k <= 7; k++) {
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
  vec3 fres = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(max(1.0 - nv, 0.0), 5.0);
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
  col = mix(col, col * vec3(1.6, 0.35, 0.3) + vec3(0.16, 0.004, 0.0) * (0.4 + pow(abs(1.0 - nv), 2.0) * 1.8), uJam);
  // it starts: one band of light runs down the whole image
  float band = exp(-pow(abs((vPos.y - uRunY) * 3.2), 2.0));
  col += vec3(1.0, 0.7, 0.46) * band * uRun * (0.18 + pow(abs(1.0 - nv), 2.0) * 0.5 + inside * 0.3);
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
      g.font = '700 ' + (dark ? 86 : 58) + 'px ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace';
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
  float ring = exp(-pow(abs((box - uRing) * 3.5), 2.0));
  col += vec3(1.0, 0.38, 0.22) * ring * uRingA * 0.16;
  float fade = 1.0 - smoothstep(11.0, 24.0, d);
  gl_FragColor = vec4(col, uAlpha * fade);
}`;

// ---------- the pieces ----------
// Coming in they are the boxes of stage 6's frames; going out, the blocks of stage 8's city,
// drawn as stage 8 draws them so that it can take over without anyone seeing.
const PIECE_VERT = /* glsl */`
precision highp float;
attribute vec3 aFrame, aFrameS, aCell, aCellS, aCity, aCityS;
attribute vec4 aFrameC;
attribute vec3 aInfo;   // layer it gathers into, window seed, when it sets off on arrival
attribute vec4 aDrop;   // the block of its layer it leaves as (x, y, z), and which layer
attribute vec3 aPlate;  // the size of that block
attribute vec3 aCityI;  // the building's seed, whether it is one of the three replicas, when it sets off
uniform float uU, uTime, uResY, uCalm, uGround;
uniform vec3 uRing, uCube, uHome, uCarry;
uniform vec3 uFrom[5], uTo[5];
uniform float uScaleAt[5], uGone[5];
varying vec3 vNormal, vWorld, vLocal, vSize, vCityI;
varying vec4 vColor;
varying vec2 vUv;
varying float vPx, vCity, vSolid, vLit, vHalf, vHit, vBlock;
vec3 yawed(vec3 v, float a) { return vec3(cos(a) * v.x + sin(a) * v.z, v.y, cos(a) * v.z - sin(a) * v.x); }
vec3 metalOf(int l) { return l == 0 ? vec3(0.09, 0.06, 0.065) : l == 1 ? vec3(0.2, 0.18, 0.185) : l == 2 ? vec3(0.22, 0.115, 0.04) : l == 3 ? vec3(0.26, 0.012, 0.018) : vec3(0.4, 0.34, 0.3); }
void main() {
  vec3 p, s;
  vec4 c = vec4(0.0);
  float yaw = 0.0;
  vCity = 0.0;
  vSolid = 0.0;
  vLit = 0.0;
  vHit = 0.0;
  vBlock = 0.0;
  if (uU < ${(LEAVE - 1).toFixed(2)}) {
    int l = int(aInfo.x);
    // the frames, turning as the shared matter does, each closes in as one square
    vec3 r = aFrame - uRing;
    float a = uTime * 0.035 * (mod(floor(r.y * 1.1), 2.0) < 0.5 ? 1.0 : -1.0);
    vec3 was = uCarry + uRing + vec3(cos(a) * r.x - sin(a) * r.z, r.y, sin(a) * r.x + cos(a) * r.z);
    float k = clamp((uU - ${GATHER[0].toFixed(2)} - aInfo.z) / 1.05, 0.0, 1.0);
    float e = k * k * (3.0 - 2.0 * k);
    // first they thicken and close up: plates, not strings of beads
    float shut = smoothstep(${TAKE.toFixed(2)}, ${(TAKE + 0.7).toFixed(2)}, uU);
    vec3 solid = aFrameS;
    solid.y = mix(solid.y, 0.34, shut * step(0.001, solid.y));
    solid.xz += 0.03 * shut * step(0.001, solid.xz);
    vec3 cell = uTo[l] + aCell * uScaleAt[l];
    p = mix(was, cell, e);
    // wide of the packet on the way
    vec2 out_ = p.xz - uCube.xz;
    p.xz += out_ / max(length(out_), 0.001) * max(3.4 - length(out_), 0.0) * sin(e * 3.14159265);
    s = mix(solid, aCellS * uScaleAt[l], smoothstep(0.25, 1.0, e));
    c = mix(aFrameC, vec4(metalOf(l), 0.0), max(smoothstep(0.1, 0.8, e), shut * 0.45));
    yaw = -a * (1.0 - e);
    vSolid = max(shut, smoothstep(0.5, 1.0, e));
    // lit as plates of metal, face and all, not only along their edges
    c.rgb *= 1.0 + 0.9 * shut * (1.0 - e);
  } else {
    // each layer comes apart into thick blocks that fly to their building. A tower's floors
    // are set down one on another, lowest first; the other buildings rise a storey at a time,
    // each storey falling on the one before
    int l = int(aDrop.w);
    float go = aCityI.z;
    float tower = step(0.5, aCityI.y);
    float fly = mix(1.1, 1.3, uCalm);
    float k = clamp((uU - go) / fly, 0.0, 1.0);
    float e = k * k * (3.0 - 2.0 * k);
    vec3 from = uFrom[l] + aDrop.xyz;
    float floor_ = uGround;
    float foot = aCity.y - aCityS.y * 0.5;
    float storey = aCityS.y / 3.0;
    // on its way to just over its place
    vec3 over = vec3(aCity.x, mix(floor_ + 0.5, aCity.y + 2.4, tower), aCity.z);
    p = mix(from, over, e);
    p.y += sin(3.14159265 * e) * mix(4.0, 1.5, uCalm);
    s = mix(aPlate, vec3(aCityS.x, mix(min(storey, 0.9), aCityS.y, tower), aCityS.z), e);
    float t = uU - go - fly;
    if (tower > 0.5) {
      // down onto the floor below, gathering speed
      float q = clamp(t / mix(0.4, 0.7, uCalm), 0.0, 1.0);
      if (k >= 1.0) p.y = mix(aCity.y + 2.4, aCity.y, q * q);
      float since = t - mix(0.4, 0.7, uCalm);
      if (since > 0.0) {
        vHit = exp(-since * 5.0) * (1.0 - uCalm);
        p.y -= 0.07 * sin(min(since / 0.22, 1.0) * 3.14159265) * (1.0 - uCalm);
      }
      vLit = smoothstep(0.0, 0.5, since);
      vCity = smoothstep(0.0, 0.45, since);
    } else if (k >= 1.0) {
      float each = 0.38;
      float n = clamp(floor(t / each), 0.0, 3.0);
      float high = max(n * storey, min(0.5, aCityS.y));
      float since = t - n * each;
      if (n >= 1.0 && n < 3.0) vHit = exp(-since * 6.0) * (1.0 - uCalm);
      if (n >= 3.0) vHit = exp(-(t - 3.0 * each) * 5.0) * (1.0 - uCalm);
      high *= 1.0 - 0.1 * vHit * sin(min(since / 0.2, 1.0) * 3.14159265);
      s = vec3(aCityS.x, high, aCityS.z);
      p = vec3(aCity.x, foot + high * 0.5, aCity.z);
      vLit = smoothstep(0.0, 2.6 * each, t);
      vCity = smoothstep(0.0, 1.2 * each, t);
#ifdef CAP
      // the storey on its way down
      float q = fract(clamp(t / each, 0.0, 2.999));
      float base = min(floor(max(t, 0.0) / each), 2.0) * storey;
      if (t >= 0.0 && t < 3.0 * each) {
        s = vec3(aCityS.x - 0.04, storey * 0.96, aCityS.z - 0.04);
        p = vec3(aCity.x, foot + base + storey * 0.5 + 2.6 * (1.0 - q * q), aCity.z);
        vHit = 0.0;
        vCity = smoothstep(0.0, 1.0, q) * 0.7;
      } else s = vec3(0.0);
#endif
    }
#ifdef CAP
    if (tower > 0.5 || k < 1.0) s = vec3(0.0);
#endif
    // wide of the packet on the way
    vec3 d = p - uHome;
    float near = length(d);
    p += d / max(near, 0.001) * max(3.4 - near, 0.0) * sin(k * 3.14159265);
    s -= 0.03 * vCity;
    s *= step(0.001, aCityS.x) * step(uGone[l], uU);
    // a block keeps the colour of its layer until it is part of a building
    c = vec4(metalOf(l), 0.0);
    vSolid = 1.0;
    vBlock = 1.0;
    // a block about to fill the lens steps back
    s *= mix(1.0, smoothstep(1.5, 7.0, distance(p, cameraPosition)), sin(k * 3.14159265));
  }
#ifdef CAP
  if (uU < ${(LEAVE - 1).toFixed(2)}) s = vec3(0.0);
#endif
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
  vCityI = aCityI;
  // stage 8 measures its windows along the face and up from the street
  vec3 axis = abs(normal.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  float across = dot(position * aCityS, axis);
  vHalf = 0.5 * dot(aCityS, axis);
  vUv = abs(normal.y) > 0.5 ? position.xz * aCityS.xz : vec2(across, world.y - uGround);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const PIECE_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform float uDensity, uClock, uGround, uHush;
uniform vec3 uKey, uRim, uFog, uPacket;
varying vec3 vNormal, vWorld, vLocal, vSize, vCityI;
varying vec4 vColor;
varying vec2 vUv;
varying float vPx, vCity, vSolid, vLit, vHalf, vHit, vBlock;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), k = fract(p);
  k = k * k * (3.0 - 2.0 * k);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), k.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), k.x), k.y);
}
// the facade, as scenes/08-city.art.js paints it before anything goes wrong there
vec3 facade(vec3 n, vec3 V, vec2 grid, vec2 fw, vec2 flat_, float arris, float af) {
  float seed = vCityI.x, tower = vCityI.y;
  float diff = max(dot(n, normalize(vec3(-0.55, 0.62, 0.56))), 0.0);
  float fres = 0.04 + 0.96 * pow(abs(1.0 - max(dot(n, V), 0.0)), 4.0);
  vec3 R = reflect(-V, n);
  vec3 sky = mix(vec3(0.030, 0.045, 0.095), vec3(0.004, 0.010, 0.030), smoothstep(0.0, 0.6, R.y));
  vec3 col;
  if (abs(vLocal.y) > 0.497 && abs(n.y) > 0.5) {
    vec2 edge = vSize.xz * 0.5 - abs(vUv);
    float rim = 1.0 - smoothstep(0.08, 0.08 + max(fw.x * 0.5, 0.02), min(edge.x, edge.y));
    col = vec3(0.0042, 0.0062, 0.0125) * (0.6 + 0.8 * noise(vUv * 2.3 + seed * 20.0)) * (0.5 + diff);
    // what is up there differs: plant, panels, a lit skylight, a painted pad or only gravel
    float what = fract(seed * 13.7);
    vec2 q = vUv / max(vSize.xz, vec2(0.01));
    vec2 aa = flat_ / max(vSize.xz, vec2(0.01)) + 0.004;
    float seen = 1.0 - smoothstep(0.012, 0.05, max(aa.x, aa.y));
    if (what < 0.26) {
      vec2 a = abs(q - vec2(-0.18, 0.12)) - vec2(0.13, 0.17), b = abs(q - vec2(0.2, -0.16)) - vec2(0.15, 0.1);
      float unit = 1.0 - smoothstep(-aa.x, aa.x, min(max(a.x, a.y), max(b.x, b.y)));
      col = mix(col, vec3(0.012, 0.017, 0.030) * (0.5 + diff), unit * seen);
    } else if (what < 0.46) {
      float rows = smoothstep(0.25, 0.4, abs(fract(q.y * 5.0) - 0.5)) * step(max(abs(q.x), abs(q.y)), 0.34);
      col += vec3(0.004, 0.016, 0.045) * (1.0 - rows) * step(max(abs(q.x), abs(q.y)), 0.34) * seen;
    } else if (what < 0.62) {
      vec2 w = abs(q - vec2(0.12, 0.08)) - vec2(0.12, 0.2);
      col += vec3(0.45, 0.28, 0.12) * (1.0 - smoothstep(-aa.x, aa.x, max(w.x, w.y))) * 0.22;
    } else if (what < 0.74) {
      col += vec3(0.05, 0.07, 0.11) * (1.0 - smoothstep(0.012, 0.012 + aa.x, abs(length(q) - 0.26))) * seen;
    }
    col += vec3(0.022, 0.035, 0.070) * rim * (what > 0.8 ? 2.0 : 1.0);
  } else {
    vec2 cell = floor(grid);
    vec2 in_ = fract(grid);
    float far = smoothstep(0.12, 0.44, max(fw.x, fw.y));
    vec2 soft = max(fw, vec2(0.03));
    float margin = smoothstep(0.16, 0.16 + fw.x * 0.5, vHalf - abs(vUv.x));
    float glazing = fract(seed * 3.77);
    float side = glazing > 0.78 && tower < 0.5 ? 0.015 : glazing < 0.25 ? 0.2 : 0.1;
    float sill = glazing < 0.25 ? 0.1 : glazing > 0.78 ? 0.32 : 0.2;
    float win = smoothstep(side - soft.x, side + soft.x, in_.x) * (1.0 - smoothstep(1.0 - side - soft.x, 1.0 - side + soft.x, in_.x))
      * smoothstep(sill - soft.y, sill + soft.y, in_.y) * (1.0 - smoothstep(0.8 - soft.y, 0.8 + soft.y, in_.y));
    win = mix(win, 0.46, far) * margin;
    float face = floor(vLocal.x * 1.9) + 3.0 * floor(vLocal.z * 1.9);
    float s = seed * 317.0;
    float floorUse = hash(vec2(cell.y, s));
    float run = hash(vec2(floor((cell.x + floorUse * 7.0) / 3.0) + face * 5.0, cell.y * 7.0 + s));
    float one = hash(cell + vec2(s + face * 13.0, 3.0));
    float use = mix(0.16, 0.62, smoothstep(0.35, 0.95, floorUse)) + tower * 0.18;
    float lit = step(run, use) * step(one, 0.86);
    if (one > 0.93) lit = smoothstep(0.35, 0.65, noise(vec2(uClock * 0.16 + one * 90.0, run * 40.0)));
    lit = mix(lit, use * 0.86, far);
    float warm = hash(vec2(s, 9.0));
    vec3 light = warm > 0.74 ? vec3(0.55, 0.76, 1.0) : mix(vec3(1.0, 0.55, 0.20), vec3(1.0, 0.76, 0.46), fract(warm * 5.0));
    if (tower > 0.5) light = vec3(0.50, 0.86, 1.0);
    light *= 0.30 + 0.62 * mix(hash(vec2(run * 91.0, cell.y)), 0.5, far) + tower * 0.2;
    light *= 0.55 + 0.75 * mix(smoothstep(0.25, 0.75, in_.y), 0.55, far);
    vec3 glass = vec3(0.0016, 0.0028, 0.0065) + sky * fres * 1.25;
    vec3 wall = vec3(0.0065, 0.0095, 0.0180) * (0.35 + 1.6 * diff) + vec3(0.002, 0.003, 0.006);
    wall *= 0.8 + 0.4 * noise(vUv * vec2(0.7, 0.35) + seed * 30.0);
    wall *= 1.0 - 0.35 * (1.0 - smoothstep(0.02, 0.09, in_.y)) * (1.0 - far);
    col = mix(wall, glass, win);
    // stage 8 holds its windows a little low until its camera has crossed them
    col += light * lit * win * vLit * 0.62;
    col += vec3(1.0, 0.42, 0.10) * exp(-max(vUv.y, 0.0) / 1.5) * (0.045 - 0.03 * win);
  }
  col += vec3(0.016, 0.028, 0.062) * (1.0 - smoothstep(0.0, af, arris)) * (0.35 + diff);
  vec3 toCube = uPacket - vWorld;
  col += vec3(0.05, 0.55, 0.85) / (1.0 + dot(toCube, toCube) * 0.09) * (0.022 + 0.05 * max(dot(n, normalize(toCube)), 0.0));
  // the city's haze
  float d = length(cameraPosition - vWorld);
  float low = exp(-max(vWorld.y - uGround, 0.0) / 5.0);
  col += vec3(0.010, 0.008, 0.012) * low * smoothstep(15.0, 90.0, d);
  return mix(col, vec3(0.0030, 0.0075, 0.022) * (1.0 + low * 0.5), 1.0 - exp(-pow(d / 175.0, 1.7)));
}
void main() {
  vec3 n = normalize(vNormal);
  vec3 view = cameraPosition - vWorld;
  float dist = length(view);
  vec3 v = view / dist;
  vec3 d = (0.5 - abs(vLocal)) * vSize;
  float mid = d.x + d.y + d.z - min(d.x, min(d.y, d.z)) - max(d.x, max(d.y, d.z));
  // (derivatives are all taken here, outside any branch)
  float w = max(0.012, fwidth(mid) * 1.3);
  // not every building is glazed alike: narrow bays, wide ones, ribbons of glass
  float style = fract(vCityI.x * 7.31);
  float bay = mix(style < 0.3 ? 0.44 : style < 0.72 ? 0.5 : 0.78, 0.5, step(0.5, vCityI.y));
  vec2 grid = vec2(vUv.x / bay + 0.5, vUv.y / 0.6);
  vec2 fw = fwidth(grid), flat_ = fwidth(vUv);
  float edge = 1.0 - smoothstep(0.0, w, mid);
  edge *= mix(0.3, 1.0, smoothstep(3.0, 9.0, vPx));
  float diff = max(dot(n, normalize(vec3(-0.4, 0.8, 0.45))), 0.0);
  float fres = pow(max(1.0 - abs(dot(n, v)), 0.0), 3.0);
  float spec = pow(max(dot(reflect(-v, n), normalize(vec3(0.3, 0.5, -0.8))), 0.0), 24.0);
  vec3 base = vColor.rgb;
  vec3 col = base * (0.10 + uKey * diff * 0.55) + uRim * (fres * 0.05 + spec * 0.18);
  col += (base * 1.6 + uRim * 0.035) * edge * (0.35 + 0.65 * diff);
  col += base * vColor.a * (1.0 + edge);
  // on the way they are solid lumps with a lit side, not outlines
  vec3 heavy = base * (0.35 + diff * 0.9) + studio(reflect(-v, n), 0.45) * (0.045 + base * 0.5) + base * edge * 0.3;
  col = mix(col, heavy * 0.85, vSolid);
  col = mix(col, uFog, 1.0 - exp(-pow(dist * uDensity, 1.6)));
  if (vBlock > 0.5 && vCity < 1.0) {
    // a piece of the layer it was, with its machining: a lit lip round every face, a sunk
    // panel, rows of small windows on the sides, grooves and studs on top, grain all over
    bool top = abs(n.y) > 0.6;
    vec3 at = vLocal * vSize;
    vec2 q = top ? at.xz : vec2(abs(n.x) > abs(n.z) ? at.z : at.x, at.y);
    vec2 half_ = (top ? vSize.xz : vec2(abs(n.x) > abs(n.z) ? vSize.z : vSize.x, vSize.y)) * 0.5;
    vec2 edge_ = half_ - abs(q);
    float rim = min(edge_.x, edge_.y);
    float lip = 1.0 - smoothstep(0.035, 0.035 + w, rim);
    float sunk = smoothstep(0.11, 0.11 + w, rim);
    float light_ = 0.42 + 0.9 * diff + (top ? 0.16 : 0.0);
    float grain = noise(q * 9.0 + vCityI.x * 40.0) * 0.6 + noise(q * 31.0) * 0.4;
    if (base.g > 0.3) base *= 0.62; // the lid's white, held back
    vec3 metal = base * light_ * (0.82 + 0.36 * grain) + studio(reflect(-v, n), 0.35) * (0.03 + base * 0.35);
    metal *= 1.0 - 0.34 * sunk;
    metal += (base * 1.5 + vec3(0.05, 0.03, 0.025)) * lip * (0.5 + 0.8 * diff);
    float near_ = 1.0 - smoothstep(0.05, 0.14, w);
    if (top) {
      float groove = 1.0 - smoothstep(0.018, 0.018 + w, abs(fract(q.x / 0.24) - 0.5) * 0.24);
      metal *= 1.0 - 0.45 * groove * sunk * near_;
      vec2 stud = abs(q) - (half_ - 0.17);
      metal += vec3(0.16, 0.13, 0.11) * (1.0 - smoothstep(0.045, 0.045 + w, length(stud))) * near_;
    } else {
      vec2 cell = vec2(q.x / 0.22, (q.y + half_.y) / 0.25);
      vec2 in_ = abs(fract(cell) - 0.5);
      float win = (1.0 - smoothstep(0.22, 0.34, in_.x)) * (1.0 - smoothstep(0.18, 0.3, in_.y)) * sunk;
      float on = step(0.52, hash(floor(cell) + vCityI.x * 91.0));
      metal = mix(metal, vec3(0.012, 0.012, 0.02), win * near_);
      metal += vec3(0.95, 0.6, 0.3) * win * on * near_ * 0.55;
    }
    col = mix(metal, uFog, 1.0 - exp(-pow(dist * uDensity, 1.6)));
  }
  if (vCity > 0.0) col = mix(col, facade(n, v, grid, fw, flat_, mid, w), vCity);
  // the blow of a storey landing: its foot glows and cools
  col += vec3(1.0, 0.45, 0.16) * vHit * (1.0 - smoothstep(0.0, 0.34, (vLocal.y + 0.5) * vSize.y)) * 0.55;
  gl_FragColor = vec4(col * (1.0 - uHush), 1.0);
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
      // on the lid it is read from above, along the front of the bezel, as wide as it goes
      plate.rotation.x = -Math.PI / 2;
      plate.scale.set(0.96, 2.1, 1); // between the jewels
      plate.position.set(0, h + 0.012, (layer.inner + layer.outer) / 2 + 0.08);
    } else {
      // on the front face, at the height that has room for it
      plate.position.set(0, [0, 0.6, h - 0.11, 0.4, 0.47][layer.id], layer.outer + [0, 0.0, 0.012, 0.012, 0.012][layer.id]);
      plate.position.z += layer.id === 1 ? -0.155 : 0;
      plate.scale.setScalar([0, 1, 0.62, 0.95, 0.9][layer.id] * Math.min(1, layer.outer * 2 / 3.9));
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
    mesh.scale.set(0.83, 1, 0.83); // it fills the shaft, round the packet
    layers[0].node.add(mesh);
    return mesh;
  });

  const bars = [-1, 1].map(() => {
    const out = { pos: [], nor: [], mat: [] };
    block(out, [0, 0, 0], [0.3, 0.3, 9.4], MAT.bright, 0.07);
    for (const z of [-4.55, 4.55]) block(out, [0, 0, z], [0.5, 0.5, 0.4], MAT.lacquer, 0.1);
    const mesh = new THREE.Mesh(geometryOf(out), solid(0.3));
    mesh.visible = false;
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
  for (const [name, width] of [['aFrame', 3], ['aFrameS', 3], ['aFrameC', 4], ['aCell', 3], ['aCellS', 3], ['aCity', 3], ['aCityS', 3], ['aInfo', 3], ['aDrop', 4], ['aPlate', 3], ['aCityI', 3]]) {
    geo.setAttribute(name, new THREE.InstancedBufferAttribute(pieces[name], width));
  }
  geo.instanceCount = pieces.count;
  const vec3s = (n) => Array.from({ length: n }, () => new THREE.Vector3());
  const matter = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: PIECE_VERT, fragmentShader: PIECE_FRAG,
    uniforms: {
      uU: { value: 0 }, uTime: { value: 0 }, uResY: { value: 800 }, uCalm: { value: 0 }, uRing: { value: new THREE.Vector3() }, uCube: { value: new THREE.Vector3() }, uHome: { value: new THREE.Vector3() },
      uFrom: { value: vec3s(5) }, uTo: { value: vec3s(5) }, uScaleAt: { value: [1, 1, 1, 1, 1] }, uGone: { value: [0, 0, 0, 0, 0] },
      uCarry: { value: new THREE.Vector3() }, uGround: { value: 0 }, uClock: { value: 0 }, uHush: { value: 0 }, uPacket: { value: new THREE.Vector3() },
      uDensity: { value: 0.012 }, uKey: { value: new THREE.Color() }, uRim: { value: new THREE.Color() }, uFog: { value: new THREE.Color() },
    } }));
  matter.frustumCulled = false;
  // the storeys that are still falling: the same instances, drawn once more
  const storeys = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: PIECE_VERT, fragmentShader: PIECE_FRAG,
    defines: { CAP: 1 }, uniforms: matter.material.uniforms }));
  storeys.frustumCulled = false;

  let lang = null;
  return {
    layers, wheels, bars, bench, matter, storeys,
    write(next, names) {
      if (next === lang) return;
      lang = next;
      layers.forEach((l, i) => {
        const digest = LAYERS[i].digest.slice(0, 12);
        l.text.write(i === 4 ? `sha256:${IMAGE_DIGEST.slice(0, 12)}` : `${names[i].toUpperCase()}  ${digest}`, i === 4);
      });
    },
    dispose() { layers.forEach((l) => l.text.texture.dispose()); },
  };
}
