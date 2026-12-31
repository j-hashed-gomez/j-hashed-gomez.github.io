// What stage 1 draws: the tunnel of fat pixels that is the tape signal, the machine's screen
// at the far end, the cassette's volume control and the glass of the tube in front of it all.
import { RED, CYAN, BLUE, YELLOW, CELLS, BLOCK_BYTES, TEXT_BYTES, WINDOW, HOLD, tapeMap } from './01-spectrum.tape.js';
import { print } from './01-spectrum.font.js';
import { rng, smooth } from '../core/math.js';

// The machine's colours: normal (D7) and bright (FF).
export const INK = {
  black: '#000000', blue: '#0000d7', red: '#d70000', magenta: '#d700d7', green: '#00d700', cyan: '#00d7d7', yellow: '#d7d700', white: '#d7d7d7',
  brightBlue: '#0000ff', brightRed: '#ff0000', brightMagenta: '#ff00ff', brightGreen: '#00ff00', brightCyan: '#00ffff', brightYellow: '#ffff00', brightWhite: '#ffffff',
};
const STRIPES = [INK.red, INK.cyan, INK.blue, INK.yellow];

// The light that the final pass's tone curve turns back into a given screen colour.
export function emit(hex) {
  return [1, 3, 5].map((i) => {
    const y = Math.min(0.9, Math.pow(parseInt(hex.substr(i, 2), 16) / 255, 2.2));
    const a = 2.43 * y - 2.51, b = 0.59 * y - 0.03, c = 0.14 * y;
    return Math.max(0, (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a)) / 1.05;
  });
}
const UNTONE = /* glsl */`
vec3 untone(vec3 s) {
  vec3 y = min(pow(s, vec3(2.2)), vec3(0.9));
  vec3 a = 2.43 * y - 2.51, b = 0.59 * y - 0.03, c = 0.14 * y;
  return max((-b - sqrt(max(b * b - 4.0 * a * c, 0.0))) / (2.0 * a), 0.0) / 1.05;
}`;

export const Z0 = 13; // the nearest ring, behind the camera
export const SYNC_RING = 30;
export const SPEED = { data: 2, pilot: 8 }; // cells per second: under three changes a second anywhere

export function tube(portrait) {
  const cell = 0.4;
  const hw = portrait ? 4.4 : 7.6, hh = portrait ? 7.6 : 5.0, corner = portrait ? 2.0 : 2.2;
  const a = hw - corner, b = hh - corner;
  const length = 4 * a + 4 * b + 2 * Math.PI * corner;
  const around = Math.floor(length / cell);
  return { cell, hw, hh, corner, a, b, length, around, rings: 140 };
}

// Point and inward normal at distance s along the rounded rectangle, starting at the middle
// of the floor and going round through the right wall. Mirrored in the vertex shader.
export function onTube(t, s) {
  const { a, b, corner: R, hw, hh } = t;
  const arc = (Math.PI / 2) * R;
  const bend = (cx, cy, from, d) => { const g = from + d / R; return [cx + Math.cos(g) * R, cy + Math.sin(g) * R, -Math.cos(g), -Math.sin(g)]; };
  if (s < a) return [s, -hh, 0, 1];
  s -= a;
  if (s < arc) return bend(a, -b, -Math.PI / 2, s);
  s -= arc;
  if (s < 2 * b) return [hw, -b + s, -1, 0];
  s -= 2 * b;
  if (s < arc) return bend(a, b, 0, s);
  s -= arc;
  if (s < 2 * a) return [a - s, hh, 0, -1];
  s -= 2 * a;
  if (s < arc) return bend(-a, b, Math.PI / 2, s);
  s -= arc;
  if (s < 2 * b) return [-hw, b - s, 1, 0];
  s -= 2 * b;
  if (s < arc) return bend(-a, -b, Math.PI, s);
  s -= arc;
  return [-a + s, -hh, 0, 1];
}

// The colour code of the cell in ring r, column c, once the tape has loaded and stopped.
export function loadedCode(map, t, r) {
  const i = r - SYNC_RING + Math.floor(HOLD * SPEED.data);
  if (i >= 0 && i < map.cells.length) return map.cells[i];
  return Math.floor(r / CELLS.pilot) % 2 ? CYAN : RED;
}

// The tube is not straight: it turns on itself and bends away as it goes. Mirrored in the shader.
export function warp(x, y, z) {
  const turn = Math.max(0, 6 - z) * 0.0055;
  const k = smooth(0, 1, (-2 - z) / 44);
  return [x * Math.cos(turn) - y * Math.sin(turn) + 4.2 * k, x * Math.sin(turn) + y * Math.cos(turn) - 1.4 * k, turn];
}

// The pixels of the tunnel that the next world is built from, as the shared matter's start.
const RIDGE = 0.46; // how far a high pulse stands out from the wall at a good volume
export function pixelForm(form, portrait) {
  const t = tube(portrait);
  const map = tapeMap(BLOCK_BYTES);
  const r = rng(1986);
  const step = t.length / t.around;
  for (let n = 0; n < 2600; n++) {
    const ring = 14 + Math.floor(r() * 70);
    const col = Math.floor(r() * t.around);
    const [x, y, nx, ny] = onTube(t, (col + 0.5) * step);
    const code = loadedCode(map, t, ring);
    const lift = code === CYAN || code === YELLOW ? RIDGE : 0.04;
    const z = Z0 - ring * t.cell;
    const [px, py, turn] = warp(x + nx * lift, y + ny * lift, z);
    const k = depthFade(z) * (0.4 + r() * 0.6);
    // already on its way to being phosphor when it shows
    form.add([px, py, z], [t.cell * 0.8, 0.05, t.cell * 0.8], [0.004 * k, 0.06 * k, 0.016 * k], 0.5,
      [0, 0, 1, Math.atan2(ny, nx) - Math.PI / 2 + turn]);
  }
  return form;
}
export const depthFade = (z) => Math.exp(-Math.max(0, 4 - z) * 0.052);

const TUNNEL_VERT = /* glsl */`
precision highp float;
uniform float uCell, uStep, uA, uB, uR, uHw, uHh, uRoll, uDrift, uFront, uRings, uAmp, uTear, uDrop, uGain, uT, uCalm;
uniform int uAround;
uniform highp sampler2D uMap;
uniform int uMapLength;
uniform vec3 uTone[4];
uniform vec3 uPacket;
varying vec3 vColor, vLocal, vSize;
varying float vGreen, vNear;

float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
vec4 bend(vec2 c, float from, float d) { float g = from + d / uR; vec2 v = vec2(cos(g), sin(g)); return vec4(c + v * uR, -v); }
vec4 onTube(float s) {
  float arc = 1.5707963 * uR;
  if (s < uA) return vec4(s, -uHh, 0.0, 1.0);
  s -= uA; if (s < arc) return bend(vec2(uA, -uB), -1.5707963, s);
  s -= arc; if (s < 2.0 * uB) return vec4(uHw, -uB + s, -1.0, 0.0);
  s -= 2.0 * uB; if (s < arc) return bend(vec2(uA, uB), 0.0, s);
  s -= arc; if (s < 2.0 * uA) return vec4(uA - s, uHh, 0.0, -1.0);
  s -= 2.0 * uA; if (s < arc) return bend(vec2(-uA, uB), 1.5707963, s);
  s -= arc; if (s < 2.0 * uB) return vec4(-uHw, uB - s, 1.0, 0.0);
  s -= 2.0 * uB; if (s < arc) return bend(vec2(-uA, -uB), 3.14159265, s);
  s -= arc; return vec4(-uA + s, -uHh, 0.0, 1.0);
}

void main() {
  int ci = gl_InstanceID % uAround;
  float c = float(ci), r = float(gl_InstanceID / uAround);
  float h1 = hash(c * 7.13 + r * 1.91), h2 = hash(c * 3.71 + r * 9.17 + 5.0), h3 = hash(c * 11.3 + r * 0.73 + 9.0);
  vec4 q = onTube((c + 0.5) * uStep);
  vec2 n = q.zw;
  float z = ${Z0.toFixed(1)} - r * uCell;

  // the signal in this cell: the tape where the reading head has passed, the pilot tone beyond
  float torn = floor((hash(c * 0.37 + floor(r / 6.0)) - 0.5) * uTear * 9.0 + 0.5);
  float front = uFront * uRings;
  float at = r - ${SYNC_RING.toFixed(1)} + floor(uDrift) + torn;
  int code = mod(floor((r + floor(uRoll) + torn) / ${CELLS.pilot.toFixed(1)}), 2.0) < 0.5 ? ${RED} : ${CYAN};
  if (r < front && at >= 0.0 && int(at) < uMapLength) {
    int i = int(at);
    code = int(texelFetch(uMap, ivec2(i % 256, i / 256), 0).r * 255.0 + 0.5);
  }
  float high = code == ${CYAN} || code == ${YELLOW} ? 1.0 : -1.0;
  vec3 col = uTone[code];
  // the head: one thin pale ring running into the tube
  col = mix(col, vec3(0.22), step(abs(r - front), 1.0) * step(0.001, uFront) * step(uFront, 0.999));
  // a weak signal loses pixels
  col *= 1.0 - step(h2, uDrop) * 0.9;
  float face = 1.0 - 0.3 * max(n.y * -1.0, 0.0) - 0.16 * max(n.y, 0.0);
  col *= uGain * face * exp(-max(0.0, 4.0 - z) * 0.052) * (1.0 - smoothstep(uRings * 0.72, uRings - 1.0, r));

  // a high pulse stands out from the wall: the walls are the square wave itself
  float ridge = high > 0.0 ? uAmp : 0.03;
  float far = smoothstep(10.0, 34.0, 9.0 - z);
  vec3 size = vec3(uCell * mix(0.88, 1.05, far), ridge, uCell * mix(0.88, 1.05, far));
  vec2 wall = q.xy + n * ridge * 0.5;
  float turn = max(0.0, 6.0 - z) * 0.0055;
  mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  float away = smoothstep(0.0, 1.0, (-2.0 - z) / 44.0);
  vec3 p = vec3(spin * wall + vec2(4.2, -1.4) * away, z);
  n = spin * n;
  vec3 tangent = vec3(n.y, -n.x, 0.0), normal = vec3(n, 0.0), deep = vec3(0.0, 0.0, 1.0);

  // Leaving: each pixel gains depth, turns phosphor, and goes to stand in a cabinet.
  // (calm: no travelling wave, they all turn together)
  float delay = ((1.0 - r / uRings) * 0.9 + h1 * 0.25) * (1.0 - uCalm);
  float grow = smoothstep(0.0, 0.7, uT - delay);
  float green = smoothstep(0.15, 0.9, uT - delay);
  float chosen = step(h3, 0.56);
  float column = floor(hash(h1 * 31.0) * 8.0), level = floor(hash(h2 * 57.0) * 23.0), row = floor(hash(h3 * 91.0) * 15.0);
  // the lowest courses land first
  // (calm: no flight; a few at a time they fade out here and in there)
  float swap = 1.3 + h1 * 1.4;
  float fly = uCalm > 0.5 ? step(swap, uT) : smoothstep(0.0, 1.0, (uT - 1.0 - delay * 0.4 - level * 0.042) / 1.5);
  size.y += grow * uCell * (0.6 + 1.9 * h2 * h2) * (1.0 - fly);
  p += normal * grow * size.y * 0.5 * (1.0 - fly);
  float side = q.x < 0.0 ? -1.0 : 1.0;
  // the faces of the two rows of cabinets, round where the next stage rests
  vec3 slot = vec3(9.0 + side * 4.05, -6.6 + level * 0.4, -36.0 - row * 3.4 + (column - 3.5) * 0.37);
  vec3 way = mix(p, slot, fly);
  way.y += sin(fly * 3.14159265) * (h2 - 0.35) * 1.4;
  p = mix(p, way, chosen);
  tangent = normalize(mix(tangent, vec3(0.0, 0.0, 1.0), fly * chosen));
  normal = normalize(mix(normal, vec3(-side, 0.0, 0.0), fly * chosen));
  deep = normalize(cross(tangent, normal));
  size = mix(size, vec3(0.32, 0.14, 0.3), fly * chosen);
  size *= 1.0 - (1.0 - chosen) * smoothstep(0.0, 0.7, uT - 1.3 - delay);
  size *= mix(1.0, smoothstep(0.0, 0.45, abs(uT - swap)), uCalm * chosen);
  // gone as the cabinets themselves arrive
  size *= 1.0 - smoothstep(0.0, 1.0, uCalm > 0.5 ? uT - 3.4 : uT - 3.9 - h1 * 0.4);
  // nothing in the lens, and nothing in front of the packet while flying
  size *= mix(1.0, smoothstep(2.0, 9.0, distance(p, cameraPosition - (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz)), smoothstep(0.3, 1.2, uT));

  // phosphor: a few steps of one green, the lamps among them bright
  float lamp = step(0.9, hash(h1 * 13.0 + h2));
  float shade = 0.012 + 0.035 * floor(h2 * 3.0) * 0.5 + lamp * 0.62;
  vec3 phosphor = vec3(0.05, 1.0, 0.22) * shade * mix(1.0, exp(-max(0.0, 4.0 - z) * 0.035), 1.0 - fly);
  vColor = mix(col, phosphor, green);
  vGreen = green;

  vec3 local = tangent * position.x * size.x + normal * position.y * size.y + deep * position.z * size.z;
  vLocal = position;
  vSize = size;
  vec4 mv = modelViewMatrix * vec4(p + local, 1.0);
  vNear = -mv.z;
  // whatever is behind the packet steps back, so its bytes stay legible
  vec3 packet = (viewMatrix * vec4(uPacket, 1.0)).xyz;
  float off = length(normalize(mv.xyz) - normalize(packet)) * length(packet);
  vColor *= mix(1.0, mix(0.2, 1.0, smoothstep(1.3, 3.4, off)), 1.0 - fly);
  gl_Position = projectionMatrix * mv;
}`;

const TUNNEL_FRAG = /* glsl */`
precision highp float;
varying vec3 vColor, vLocal, vSize;
varying float vGreen, vNear;
void main() {
  // which face of the pixel this is, and where on it
  vec3 a = abs(vLocal);
  float top = step(max(a.x, a.z), a.y - 0.001);
  vec2 face = a.y >= max(a.x, a.z) - 0.001 ? vLocal.xz : a.x > a.z ? vLocal.yz : vLocal.xy;
  // a phosphor cell: round-shouldered, a little hotter in the middle
  float d = max(abs(face.x), abs(face.y)) * 2.0;
  float soft = 1.0 - smoothstep(12.0, 30.0, vNear);
  float spot = 1.0 - soft * (0.34 * d * d * d);
  vec3 col = vColor * spot;
  // the sides of a ridge or a block fall into shade, so the relief reads
  col *= mix(a.x > a.z ? 0.3 : 0.5, 1.0, top);
  // a phosphor block is drawn by its arrises
  col += vec3(0.02, 0.4, 0.1) * vGreen * smoothstep(0.84, 0.99, d) * (1.0 - smoothstep(18.0, 60.0, vNear)) * 0.7;
  gl_FragColor = vec4(col, 1.0);
}`;

function createTunnel(THREE, portrait) {
  const t = tube(portrait);
  const map = tapeMap(BLOCK_BYTES);
  const rows = Math.ceil(map.cells.length / 256);
  const texels = new Uint8Array(256 * rows);
  texels.set(map.cells);
  const texture = new THREE.DataTexture(texels, 256, rows, THREE.RedFormat, THREE.UnsignedByteType);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  // the face turned into the tube first, so the lowest quality can stop there; the back is never seen
  const faces = Array.from(box.index.array);
  geo.setIndex([2, 0, 1, 4, 5].flatMap((f) => faces.slice(f * 6, f * 6 + 6)));
  geo.setAttribute('position', box.getAttribute('position'));
  box.dispose();
  geo.instanceCount = t.around * t.rings;
  const uniforms = {
    uCell: { value: t.cell }, uStep: { value: t.length / t.around }, uA: { value: t.a }, uB: { value: t.b }, uR: { value: t.corner },
    uHw: { value: t.hw }, uHh: { value: t.hh }, uAround: { value: t.around }, uRings: { value: t.rings },
    uMap: { value: texture }, uMapLength: { value: map.cells.length },
    uTone: { value: STRIPES.map((h) => new THREE.Vector3(...emit(h))) },
    uRoll: { value: 0 }, uDrift: { value: 0 }, uFront: { value: 0 }, uAmp: { value: 0.4 }, uTear: { value: 0 }, uDrop: { value: 0 },
    uGain: { value: 1 }, uT: { value: 0 }, uCalm: { value: 0 }, uPacket: { value: new THREE.Vector3() },
  };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: TUNNEL_VERT, fragmentShader: TUNNEL_FRAG, uniforms }));
  mesh.frustumCulled = false;
  // the lowest quality draws flat pixels
  const flat = (yes) => geo.setDrawRange(0, yes ? 6 : Infinity);
  return { mesh, uniforms, texture, flat, count: t.around * t.rings };
}

// ---------- the machine's screen ----------
export const SCREEN = { w: 256, h: 192, scale: 3 };

// The request as the screen shows it: one row per line.
export function typed(count) {
  return String.fromCharCode(...TEXT_BYTES.slice(0, count)).split('\r\n');
}

export function drawScreen(g, s) {
  const k = SCREEN.scale;
  const error = s.phase === 'error';
  const ink = error ? INK.black : INK.white;
  g.fillStyle = error ? INK.white : INK.black;
  g.fillRect(0, 0, SCREEN.w * k, SCREEN.h * k);
  const row = (text, line, colour = ink, column = 0) => print(g, text, column * 8, line * 8, k, colour);
  if (error) {
    row('Bytes: GET /jose', 1);
    row('R Tape loading error, 0:1', 22);
    return;
  }
  if (s.phase === 'pilot' || s.phase === 'rewind' || s.phase === 'sync') {
    row('LOAD ""', 22);
    if (s.phase === 'pilot' && !s.plan) return;
  }
  if (s.phase === 'data' || s.phase === 'done') row('Bytes: GET /jose', 1, INK.brightWhite);
  // while the tape winds back there is nothing to show
  if (s.phase === 'rewind') return;
  const lines = typed(s.bytes);
  lines.forEach((line, i) => row(line, 3 + i * 2, i === 0 ? INK.brightYellow : ink));
  // a cursor that does not blink
  if (s.phase === 'data') {
    g.fillStyle = INK.brightWhite;
    g.fillRect(lines[lines.length - 1].length * 8 * k, (3 + (lines.length - 1) * 2) * 8 * k, 8 * k, 8 * k);
  }
  // the byte coming off the tape, and the pulses that carried it: long for 1, short for 0
  if (s.bytes > 0 && (s.phase === 'data' || s.phase === 'done')) {
    const byte = TEXT_BYTES[s.bytes - 1];
    row(`${byte.toString(16).toUpperCase().padStart(2, '0')}  ${byte.toString(2).padStart(8, '0')}`, 15, INK.brightCyan);
    let x = 0;
    for (let bit = 7; bit >= 0; bit--) {
      const w = (byte >> bit) & 1 ? 12 : 6;
      g.fillStyle = INK.yellow;
      g.fillRect(x * k, 136 * k, w * k, 20 * k);
      g.fillStyle = INK.blue;
      g.fillRect((x + w) * k, 152 * k, w * k, 4 * k);
      x += w * 2;
    }
  }
  if (s.phase === 'done') row('0 OK, 0:1', 22, INK.brightWhite);
}

// ---------- the cassette's volume control ----------
export const METER = { w: 176, h: 40, scale: 4, steps: 20 };

export function drawMeter(g, s, lang) {
  const k = METER.scale;
  g.clearRect(0, 0, METER.w * k, METER.h * k);
  g.fillStyle = 'rgba(0,0,0,0.86)';
  g.fillRect(0, 0, METER.w * k, METER.h * k);
  g.fillStyle = INK.white;
  for (const y of [0, METER.h - 1]) g.fillRect(0, y * k, METER.w * k, k);
  for (const x of [0, METER.w - 1]) g.fillRect(x * k, 0, k, METER.h * k);
  print(g, lang === 'es' ? 'VOLUMEN' : 'VOLUME', 8, 5, k, INK.brightWhite);
  if (s.phase === 'rewind') print(g, `<< ${String(Math.floor(s.counter) % 1000).padStart(3, '0')}`, METER.w - 56, 5, k, INK.brightWhite);
  else print(g, `${String(s.level).padStart(3, ' ')}%`, METER.w - 40, 5, k, INK.white);
  const inside = (v) => v >= WINDOW[0] && v <= WINDOW[1];
  for (let i = 0; i < METER.steps; i++) {
    const v = ((i + 0.5) / METER.steps) * 100;
    const lit = v <= s.level + 2.5;
    const good = inside(s.level);
    g.fillStyle = lit ? (good ? INK.brightGreen : s.level < WINDOW[0] ? INK.cyan : INK.magenta) : '#262626';
    g.fillRect((8 + i * 8) * k, 17 * k, 6 * k, 11 * k);
  }
  // where the wheel should stop
  const x0 = 8 + (WINDOW[0] / 100) * METER.steps * 8, x1 = 8 + (WINDOW[1] / 100) * METER.steps * 8 - 2;
  g.fillStyle = INK.brightGreen;
  g.fillRect(x0 * k, 32 * k, (x1 - x0) * k, 2 * k);
  g.fillRect(x0 * k, 30 * k, 2 * k, 4 * k);
  g.fillRect((x1 - 2) * k, 30 * k, 2 * k, 4 * k);
}

function panel(THREE, spec, extra = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = spec.w * spec.scale;
  canvas.height = spec.h * spec.scale;
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  const uniforms = { uMap: { value: texture }, uGain: { value: 1 }, uAlpha: { value: 1 }, uRound: { value: extra.round ?? 0 }, uAspect: { value: spec.w / spec.h }, uTube: { value: extra.bulge ? 1 : 0 }, uOff: { value: 0 } };
  const ratio = spec.h / spec.w;
  const shape = new THREE.PlaneGeometry(1, ratio, extra.bulge ? 24 : 1, extra.bulge ? 18 : 1);
  if (extra.bulge) {
    const at = shape.attributes.position;
    for (let i = 0; i < at.count; i++) at.setZ(i, extra.bulge * (1 - (2 * at.getX(i)) ** 2) * (1 - ((2 * at.getY(i)) / ratio) ** 2));
  }
  const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: !extra.front, depthTest: !extra.front,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform sampler2D uMap;
      uniform float uGain, uAlpha, uRound, uAspect, uTube, uOff;
      varying vec2 vUv;
      ${UNTONE}
      void main() {
        vec4 t = texture2D(uMap, vUv);
        vec2 d = max(abs(vUv - 0.5) * vec2(uAspect, 1.0) - (vec2(uAspect, 1.0) * 0.5 - uRound), 0.0);
        if (length(d) > uRound + 0.0001) discard;
        vec3 col = untone(t.rgb) * uGain;
        // a tube: dimmer towards its corners, a breath of light on the glass, a fine rim
        vec2 e = vUv * 2.0 - 1.0;
        col *= 1.0 - uTube * 0.34 * pow(max(abs(e.x), abs(e.y)), 4.0);
        col += uTube * vec3(0.012, 0.016, 0.026) * smoothstep(0.9, -0.2, distance(vUv, vec2(0.28, 0.86)));
        float inner = uRound - length(d);
        col += uTube * vec3(0.05, 0.09, 0.14) * (1.0 - smoothstep(0.0, 0.012, inner));
        col = mix(col, vec3(0.75, 0.9, 0.8), uOff);
        gl_FragColor = vec4(col, t.a * uAlpha);
      }`,
  }));
  mesh.frustumCulled = false;
  return { mesh, uniforms, texture, g: canvas.getContext('2d'), key: '' };
}

// The glass in front: scan lines, the rounded face of the tube, its darkened corners.
function createGlass(THREE) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const uniforms = { uSize: { value: new THREE.Vector2(1, 1) }, uStrength: { value: 1 } };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform vec2 uSize;
      uniform float uStrength;
      void main() {
        vec2 uv = gl_FragCoord.xy / uSize;
        float pitch = max(3.0, floor(uSize.y / 250.0));
        float line = 0.5 - 0.5 * cos(6.2831853 * gl_FragCoord.y / pitch);
        float k = mix(1.0, 0.66 + 0.34 * line, uStrength) ;
        // the aperture mask, three phosphors wide
        float m = mod(floor(gl_FragCoord.x), 3.0);
        vec3 mask = mix(vec3(1.0), vec3(m == 0.0 ? 1.12 : 0.9, m == 1.0 ? 1.12 : 0.9, m == 2.0 ? 1.12 : 0.9), uStrength);
        vec2 p = uv * 2.0 - 1.0;
        float corner = pow(pow(abs(p.x), 6.0) + pow(abs(p.y), 6.0), 1.0 / 6.0);
        float tube = 1.0 - smoothstep(0.9, 1.08, corner) * uStrength * 0.92;
        gl_FragColor = vec4(mask * k * tube, 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 900;
  return { mesh, uniforms };
}

export function createArt(THREE, { portrait }) {
  const tunnel = createTunnel(THREE, portrait);
  const screen = panel(THREE, SCREEN, { round: 0.07, bulge: 0.055 });
  const meter = panel(THREE, METER, { round: 0.03, front: true });
  meter.mesh.renderOrder = 800;
  const glass = createGlass(THREE);
  return {
    tunnel, screen, meter, glass,
    objects: [tunnel.mesh, screen.mesh, meter.mesh, glass.mesh],
    paint(s, lang) {
      const sk = `${s.phase}:${s.bytes}:${!!s.plan}`;
      if (screen.key !== sk) { screen.key = sk; drawScreen(screen.g, s); screen.texture.needsUpdate = true; }
      const mk = `${s.level}:${Math.floor(s.counter)}:${s.phase === 'rewind'}:${lang}`;
      if (meter.key !== mk) { meter.key = mk; drawMeter(meter.g, s, lang); meter.texture.needsUpdate = true; }
    },
    dispose() {
      tunnel.texture.dispose();
      screen.texture.dispose();
      meter.texture.dispose();
    },
  };
}
