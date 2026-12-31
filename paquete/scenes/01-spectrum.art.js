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
export const SYNC_RING = 50;
export const SPEED = { data: 2, pilot: 5 }; // cells per second: about one change a second anywhere

export function tube(portrait) {
  const cell = 0.4;
  const hw = portrait ? 4.4 : 7.6, hh = portrait ? 7.6 : 5.0, corner = portrait ? 2.0 : 2.2;
  const a = hw - corner, b = hh - corner;
  const length = 4 * a + 4 * b + 2 * Math.PI * corner;
  const around = Math.floor(length / cell);
  // a ring is shallower than a pixel is wide: more of the tape fits on the walls
  return { cell, deep: 0.24, hw, hh, corner, a, b, length, around, rings: 184 };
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

// The blocks the walls come apart into: so many across the section, each so many rings deep.
export const BLOCK = { around: 16, rings: 8 };

// The pixels of the tunnel that the next world is built from, as the shared matter's start:
// a few, standing on the joints between blocks.
export function pixelForm(form, portrait) {
  const t = tube(portrait);
  const rows = Math.floor(t.rings / BLOCK.rings);
  for (let row = 3; row < rows; row++) {
    for (let n = 0; n < BLOCK.around * 2; n++) {
      const [x, y, nx, ny] = onTube(t, ((n + 0.5) / (BLOCK.around * 2)) * t.length);
      const z = Z0 - row * BLOCK.rings * t.deep;
      const [px, py, turn] = warp(x + nx * 0.04, y + ny * 0.04, z);
      const k = depthFade(z);
      // already phosphor when it shows
      form.add([px, py, z], [t.cell * 0.8, 0.05, t.cell * 0.4], [0.004 * k, 0.06 * k, 0.016 * k], 0.5,
        [0, 0, 1, Math.atan2(ny, nx) - Math.PI / 2 + turn]);
    }
  }
  return form;
}
export const depthFade = (z) => Math.exp(-Math.max(0, 4 - z) * 0.052);

// Shared by the pixels of the walls and by the blocks they turn into, so that the swap between
// them cannot be seen.
const SIGNAL = /* glsl */`
precision highp float;
precision highp int;
uniform float uCell, uDeep, uStep, uA, uB, uR, uHw, uHh, uRoll, uDrift, uFront, uRings, uArrive, uTear, uDrop, uGain, uCard, uTall;
uniform highp sampler2D uMap;
uniform int uMapLength;
uniform vec3 uTone[4];
uniform vec3 uPacket;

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
// the tube turns on itself and bends away as it goes
mat2 spinAt(float z) { float turn = max(0.0, 6.0 - z) * 0.0055; return mat2(cos(turn), sin(turn), -sin(turn), cos(turn)); }
vec3 warp(vec2 wall, float z) { return vec3(spinAt(z) * wall + vec2(4.2, -1.4) * smoothstep(0.0, 1.0, (-2.0 - z) / 44.0), z); }

// the colour of the cell in ring r, column c, facing n
vec3 wallColour(float r, float c, vec2 n) {
  float z = ${Z0.toFixed(1)} - r * uDeep;
  float torn = floor((hash(c * 0.37 + floor(r / 8.0)) - 0.5) * uTear * 14.0 + 0.5);
  float front = uFront * uRings;
  float at = r - ${SYNC_RING.toFixed(1)} + floor(uDrift) + torn;
  int code = mod(floor((r + floor(uRoll) + torn) / ${CELLS.pilot.toFixed(1)}), 2.0) < 0.5 ? ${RED} : ${CYAN};
  if (r < front && at >= 0.0 && int(at) < uMapLength) {
    int i = int(at);
    code = int(texelFetch(uMap, ivec2(i % 256, i / 256), 0).r * 255.0 + 0.5);
  }
  vec3 col = uTone[code];
  // before the tape plays the walls are the machine's idle white, low; the tone runs in from the depth
  float edge = uRings * (1.0 - uArrive);
  if (r < edge) col = vec3(0.035);
  col = mix(col, vec3(0.22), step(abs(r - edge), 1.5) * step(0.001, uArrive) * step(uArrive, 0.999));
  // the head: one thin pale ring running into the tube
  col = mix(col, vec3(0.22), step(abs(r - front), 1.0) * step(0.001, uFront) * step(uFront, 0.999));
  // a weak signal loses pixels
  col *= 1.0 - step(hash(c * 3.71 + floor(r / 2.0) * 9.17 + 5.0), uDrop) * 0.9;
  float face = 1.0 - 0.3 * max(-n.y, 0.0) - 0.16 * max(n.y, 0.0);
  // gone into the dark before the stripes are too thin to be drawn
  return col * uGain * face * exp(-max(0.0, 4.0 - z) * 0.052) * (1.0 - smoothstep(uRings * 0.5, uRings * 0.92, r));
}
// how much the wall steps back behind the packet and behind the card
float quiet(vec4 mv, vec4 clip) {
  vec3 packet = (viewMatrix * vec4(uPacket, 1.0)).xyz;
  float off = length(normalize(mv.xyz) - normalize(packet)) * length(packet);
  vec2 s = clip.xy / max(clip.w, 0.001);
  float card = smoothstep(0.2, -0.5, s.y) * mix(smoothstep(0.3, -0.4, s.x), 1.0, uTall);
  return mix(0.2, 1.0, smoothstep(1.3, 3.4, off)) * (1.0 - 0.8 * uCard * card);
}`;

const TUNNEL_VERT = /* glsl */`
${SIGNAL}
uniform int uAround;
varying vec3 vColor, vLocal;
varying float vNear;
void main() {
  float c = float(gl_InstanceID % uAround), r = float(gl_InstanceID / uAround);
  vec4 q = onTube((c + 0.5) * uStep);
  float z = ${Z0.toFixed(1)} - r * uDeep;
  vec3 p = warp(q.xy + q.zw * 0.015, z);
  vec2 n = spinAt(z) * q.zw;
  vec3 tangent = vec3(n.y, -n.x, 0.0), normal = vec3(n, 0.0);
  vec3 local = tangent * position.x * uStep + normal * position.y * 0.03 + vec3(0.0, 0.0, position.z * uDeep);
  vec4 mv = modelViewMatrix * vec4(p + local, 1.0);
  gl_Position = projectionMatrix * mv;
  vColor = wallColour(r, c, q.zw) * quiet(mv, gl_Position);
  vLocal = position;
  vNear = -mv.z;
}`;

// The seam between columns of pixels: soft, and gone where a column is only a few pixels wide on
// screen, where thin lines would shimmer as the camera moves.
const SEAM = /* glsl */`
float seam(float x, float per) {
  float w = max(per, 0.0001);
  return 1.0 - 0.45 * smoothstep(0.45 - w, 0.45 + w, abs(x)) * (1.0 - smoothstep(0.04, 0.09, w));
}`;

const TUNNEL_FRAG = /* glsl */`
precision highp float;
varying vec3 vColor, vLocal;
varying float vNear;
${SEAM}
void main() {
  gl_FragColor = vec4(vColor * seam(vLocal.x, fwidth(vLocal.x)), 1.0);
}`;

// Leaving: the walls come apart in rows of large blocks that still carry their stripes, go
// dark, light up as phosphor and take their places as the cabinets of the next room.
const BLOCK_VERT = /* glsl */`
${SIGNAL}
uniform float uT, uCalm;
uniform int uRows;
varying vec3 vLocal, vTint;
varying vec2 vWall;
varying float vS, vRing, vStripes, vGreen, vNear, vQuiet, vLift;
void main() {
  int across = ${BLOCK.around};
  float c = float(gl_InstanceID % across), row = float(gl_InstanceID / across);
  float wide = (uA * 4.0 + uB * 4.0 + 6.2831853 * uR) / ${BLOCK.around.toFixed(1)};
  // the far rows go first; calm: all together and nothing travels
  float delay = (1.0 - row / float(uRows - 1)) * 1.0 * (1.0 - uCalm);
  // off the wall still carrying its stripes, then the light changes, then it takes its place
  float lift = smoothstep(0.0, 0.7, uT - delay) * (1.0 - uCalm);
  float turned = uCalm > 0.5 ? smoothstep(0.0, 1.6, uT) : smoothstep(0.45, 1.15, uT - delay);
  float fly = smoothstep(0.0, 1.0, (uT - 1.1 - delay) / 1.3) * (1.0 - uCalm);

  float s = (c + 0.5 + position.x * mix(1.0, 0.86, lift)) * wide;
  float mid = row * ${BLOCK.rings.toFixed(1)} - 0.5 + ${(BLOCK.rings / 2).toFixed(1)};
  float ring = mid - position.z * ${BLOCK.rings.toFixed(1)} * mix(1.0, 0.86, lift);
  float z = ${Z0.toFixed(1)} - ring * uDeep;
  vec4 q = onTube(clamp(s, 0.001, wide * ${BLOCK.around.toFixed(1)} - 0.001));
  float thick = mix(0.015, 0.45, lift);
  vec3 wall = warp(q.xy + q.zw * (0.015 + lift * 0.8 + position.y * thick), z);
  vec4 heart = onTube((c + 0.5) * wide);
  float middle = ${Z0.toFixed(1)} - mid * uDeep;
  vec3 centre = warp(heart.xy + heart.zw * (0.015 + lift * 0.8), middle);

  // each half of the section unrolls into a face of cabinets: floor lowest, ceiling on top, and
  // every row of blocks stays a row
  float right = c < ${(BLOCK.around / 2).toFixed(1)} ? 1.0 : 0.0;
  float course = right > 0.5 ? c : ${(BLOCK.around - 1).toFixed(1)} - c;
  vec2 faces = vec2(1.0 - 2.0 * right, 0.0);
  vec2 n = spinAt(middle) * heart.zw;
  float swing = atan(n.x * faces.y - n.y * faces.x, dot(n, faces)) * fly;
  vec3 offset = wall - centre;
  offset.xy = mat2(cos(swing), sin(swing), -sin(swing), cos(swing)) * offset.xy;
  // shorter once standing, so that the courses do not touch
  offset.y *= mix(1.0, 0.34, fly);
  // gone as the cabinets themselves arrive: shrunk away, so that nothing black is left in front
  float gone = smoothstep(0.0, 1.0, uCalm > 0.5 ? uT - 2.6 : uT - 3.0);
  offset *= 1.0 - gone;
  vec3 slot = vec3(9.0 - faces.x * 4.05, -6.0 + course * 1.25, -36.0 - row * 2.2);
  vec3 p = mix(centre, slot, fly) + offset;
  p.y += sin(fly * 3.14159265) * (course - 3.5) * 0.2;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  // nothing in the lens
  float near = mix(1.0, smoothstep(2.0, 9.0, -mv.z), min(1.0, fly * 4.0));
  vec4 home = modelViewMatrix * vec4(slot, 1.0);
  mv.xyz = mix(mv.xyz, mix(mv.xyz, home.xyz, 1.0 - near), fly);
  gl_Position = projectionMatrix * mv;

  vLocal = position;
  vWall = q.zw;
  vS = s;
  vRing = ring;
  // never a mixture of the two lights: the stripes go out, then the phosphor comes on
  // dimmer as soon as they move: strong stripes in motion would shimmer
  vStripes = max(0.0, 1.0 - turned * 2.0) * (1.0 - 0.8 * smoothstep(0.0, 0.3, uT - delay) * (1.0 - uCalm));
  vGreen = max(0.0, turned * 2.0 - 1.0) * (1.0 - gone);
  float id = float(gl_InstanceID);
  float lamp = step(0.86, hash(id * 13.0 + 2.0));
  vTint = vec3(0.05, 1.0, 0.22) * (0.009 + 0.012 * mod(row, 2.0) + lamp * 0.02) * mix(exp(-max(0.0, 4.0 - z) * 0.035), 0.8, fly);
  vNear = -mv.z;
  vQuiet = mix(quiet(mv, gl_Position), 1.0, fly);
  vLift = lift;
}`;

const BLOCK_FRAG = /* glsl */`
${SIGNAL}
uniform float uT;
varying vec3 vLocal, vTint;
varying vec2 vWall;
varying float vS, vRing, vStripes, vGreen, vNear, vQuiet, vLift;
${SEAM}
void main() {
  float r = floor(vRing + 0.5), c = floor(vS / uStep);
  float x = fract(vS / uStep) - 0.5;
  vec3 col = wallColour(r, c, vWall) * seam(x, fwidth(vS / uStep)) * vStripes * vQuiet;
  // phosphor blocks, drawn by their arrises
  vec3 a = abs(vLocal) * 2.0;
  float edge = max(min(a.x, a.y), max(min(a.y, a.z), min(a.x, a.z)));
  col += (vTint + vec3(0.003, 0.045, 0.015) * smoothstep(0.8, 0.97, edge)) * vGreen * vQuiet;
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
  const instanced = (box, count, faces) => {
    const geo = new THREE.InstancedBufferGeometry();
    const index = Array.from(box.index.array);
    const size = index.length / 6;
    geo.setIndex(faces.flatMap((f) => index.slice(f * size, f * size + size)));
    geo.setAttribute('position', box.getAttribute('position'));
    geo.instanceCount = count;
    box.dispose();
    return geo;
  };
  const uniforms = {
    uCell: { value: t.cell }, uDeep: { value: t.deep }, uStep: { value: t.length / t.around }, uA: { value: t.a }, uB: { value: t.b }, uR: { value: t.corner },
    uHw: { value: t.hw }, uHh: { value: t.hh }, uAround: { value: t.around }, uRings: { value: t.rings }, uRows: { value: Math.floor(t.rings / BLOCK.rings) },
    uMap: { value: texture }, uMapLength: { value: map.cells.length },
    uTone: { value: STRIPES.map((h) => new THREE.Vector3(...emit(h))) },
    uRoll: { value: 0 }, uDrift: { value: 0 }, uFront: { value: 0 }, uArrive: { value: 1 }, uTear: { value: 0 }, uDrop: { value: 0 },
    uGain: { value: 1 }, uCard: { value: 0 }, uTall: { value: portrait ? 1 : 0 }, uT: { value: 0 }, uCalm: { value: 0 }, uPacket: { value: new THREE.Vector3() },
  };
  // a wall pixel only ever shows the face turned into the tube
  const pixels = instanced(new THREE.BoxGeometry(1, 1, 1), t.around * t.rings, [2]);
  const mesh = new THREE.Mesh(pixels, new THREE.ShaderMaterial({ vertexShader: TUNNEL_VERT, fragmentShader: TUNNEL_FRAG, uniforms }));
  // a block follows the curve of the wall until it lifts off
  const slabs = instanced(new THREE.BoxGeometry(1, 1, 1, 8, 1, 1), BLOCK.around * uniforms.uRows.value, [0, 1, 2, 3, 4, 5]);
  const blocks = new THREE.Mesh(slabs, new THREE.ShaderMaterial({ vertexShader: BLOCK_VERT, fragmentShader: BLOCK_FRAG, uniforms }));
  mesh.frustumCulled = blocks.frustumCulled = false;
  blocks.visible = false;
  return { mesh, blocks, uniforms, texture, count: t.around * t.rings };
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
  const ink = INK.white;
  g.fillStyle = INK.black;
  g.fillRect(0, 0, SCREEN.w * k, SCREEN.h * k);
  const row = (text, line, colour = ink, column = 0) => print(g, text, column * 8, line * 8, k, colour);
  if (error) {
    // what got in stays on the screen, and where the tape failed it breaks into rubbish
    row('Bytes: GET /jose', 1, INK.brightWhite);
    const got = typed(s.bytes)[0] ?? '';
    row(got, 3, INK.brightYellow);
    const r = rng(1982);
    for (let line = 3; line < 20; line++) {
      for (let x = line === 3 ? got.length * 8 : 0; x < SCREEN.w;) {
        const w = 4 << Math.floor(r() * 3);
        if (r() < 0.62 - line * 0.028) {
          g.fillStyle = STRIPES[Math.floor(r() * 4)];
          g.fillRect(x * k, (line * 8 + Math.floor(r() * 3) * 2) * k, w * k, (2 + Math.floor(r() * 3) * 2) * k);
        }
        x += w;
      }
    }
    g.fillStyle = INK.white;
    g.fillRect(0, 168 * k, SCREEN.w * k, 24 * k);
    row('R Tape loading error, 0:1', 22, INK.black);
    return;
  }
  if (s.phase === 'pilot' || s.phase === 'rewind' || s.phase === 'sync') {
    row('LOAD ""CODE', 22);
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
  g.fillStyle = INK.black;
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
    g.fillStyle = lit ? (good ? INK.brightGreen : s.level < WINDOW[0] ? INK.cyan : INK.magenta) : INK.blue;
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
  // the machine's border: the paper sits inside it, and the tape shows there line by line
  const border = extra.border;
  if (border) Object.assign(uniforms, border);
  const paper = border ? /* glsl */`
      uniform highp sampler2D uTape;
      uniform int uTapeLength;
      uniform vec3 uTone[4];
      uniform float uMode, uRoll, uDrift;
      vec3 picture(vec2 uv) {
        vec2 in_ = (uv - 0.1) / 0.8;
        if (in_.x >= 0.0 && in_.x < 1.0 && in_.y >= 0.0 && in_.y < 1.0) return untone(texture2D(uMap, in_).rgb);
        // two picture lines to a cell: the pulses keep the proportions they had on the machine
        float cell = floor((1.0 - uv.y) * 120.0);
        if (uMode > 1.5) return untone(vec3(0.843)) * 0.4;
        if (uMode < 0.5) return uTone[mod(floor((cell + floor(uRoll)) / ${CELLS.pilot.toFixed(1)}), 2.0) < 0.5 ? ${RED} : ${CYAN}];
        int i = int(mod(cell + floor(uDrift), float(uTapeLength)));
        return uTone[int(texelFetch(uTape, ivec2(i % 256, i / 256), 0).r * 255.0 + 0.5)];
      }` : 'vec3 picture(vec2 uv) { return untone(texture2D(uMap, uv).rgb); }';
  const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: !extra.front, depthTest: !extra.front,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform sampler2D uMap;
      uniform float uGain, uAlpha, uRound, uAspect, uTube, uOff;
      varying vec2 vUv;
      ${UNTONE}
      ${paper}
      void main() {
        vec4 t = texture2D(uMap, vUv);
        vec2 d = max(abs(vUv - 0.5) * vec2(uAspect, 1.0) - (vec2(uAspect, 1.0) * 0.5 - uRound), 0.0);
        if (length(d) > uRound + 0.0001) discard;
        vec3 col = picture(vUv) * uGain;
        // a tube: dimmer towards its corners, a breath of light on the glass, a fine rim
        vec2 e = vUv * 2.0 - 1.0;
        col *= 1.0 - uTube * 0.34 * pow(max(abs(e.x), abs(e.y)), 4.0);
        col += uTube * vec3(0.012, 0.016, 0.026) * smoothstep(0.9, -0.2, distance(vUv, vec2(0.28, 0.86)));
        float inner = uRound - length(d);
        col += uTube * vec3(0.05, 0.09, 0.14) * (1.0 - smoothstep(0.0, 0.012, inner));
        col = mix(col, vec3(0.3, 0.38, 0.34), uOff);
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
  const signal = tunnel.uniforms;
  const screen = panel(THREE, SCREEN, {
    round: 0.07, bulge: 0.055,
    border: { uTape: signal.uMap, uTapeLength: signal.uMapLength, uTone: signal.uTone, uMode: { value: 2 }, uRoll: { value: 0 }, uDrift: { value: 0 } },
  });
  const meter = panel(THREE, METER, { round: 0.03, front: true });
  meter.mesh.renderOrder = 800;
  const glass = createGlass(THREE);
  return {
    tunnel, screen, meter, glass,
    objects: [tunnel.mesh, tunnel.blocks, screen.mesh, meter.mesh, glass.mesh],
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
