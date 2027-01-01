// What stands or moves in front of the walls: the layer plates, the slips of text, the
// seal of TLS round the packet, the balancer that breaks it and the servers behind it.
import { BALANCER_Z, FLOOR, WALL_Z, LINTEL, gateX } from './05-atos.plan.js';
import { rng } from '../core/math.js';
import { slip, textureOf, layout, COLOURS } from './05-atos.plates.js';
import { createTraffic, slice } from './05-atos.traffic.js';

const VERT = /* glsl */`
varying vec2 vUv;
varying vec3 vW;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const SLIP_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uMap;
uniform float uFade;
varying vec2 vUv;
void main() {
  vec4 t = texture2D(uMap, vUv);
  gl_FragColor = vec4(t.rgb * 1.15, t.a * uFade);
}`;

// a slip held on the screen, whole, whatever the camera does: uRect is centre and half size
const HUD_VERT = /* glsl */`
uniform vec4 uRect;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(uRect.xy + position.xy * 2.0 * uRect.zw, 0.0, 1.0);
}`;

// A pane of dark glass with the writing on it. uCut is how much of it is unrolled, from the
// top; uLit whether it is the one being read.
const PLATE_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uMap;
uniform vec3 uColour;
uniform vec2 uSize;
uniform float uFade, uScanY, uScan, uCut, uLit;
varying vec2 vUv;
varying vec3 vW;
void main() {
  vec4 t = texture2D(uMap, vec2(vUv.x, 1.0 - (1.0 - vUv.y) * uCut));
  vec2 d = min(vUv, 1.0 - vUv) * vec2(uSize.x, uSize.y * uCut);
  float edge = 1.0 - step(0.03, min(d.x, d.y));
  float bar = 1.0 - step(0.08, vUv.x * uSize.x);
  float at = exp(-pow(abs((vW.y - uScanY) * 5.0), 2.0)) * uScan * uLit;
  vec3 glass = vec3(0.0042, 0.0048, 0.0085) + uColour * (0.004 + 0.006 * uLit) * (1.0 - vUv.y);
  vec3 col = mix(glass, t.rgb * 1.15, t.a * mix(0.3, 1.0, uLit));
  col = mix(col, uColour * (0.1 + 0.25 * uLit), edge * 0.85);
  col = mix(col, uColour * (0.25 + 0.55 * uLit), bar);
  // where the plane of light meets the pane
  col += vec3(1.0, 0.05, 0.09) * at * (0.06 + t.a * 0.7);
  gl_FragColor = vec4(col, 0.94 * uFade);
}`;

// a single ring that runs out from a blow
const RING_FRAG = /* glsl */`
precision highp float;
uniform vec3 uColour;
uniform float uK;
varying vec2 vUv;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float at = exp(-pow(abs((r - (0.1 + 0.86 * uK)) * 22.0), 2.0)) * (1.0 - uK) * (1.0 - uK);
  gl_FragColor = vec4(uColour * at * smoothstep(0.0, 0.08, uK), 1.0);
}`;

const METAL_VERT = /* glsl */`
precision highp float;
attribute vec3 aPos, aSize;
attribute vec4 aLook; // tone, lamp, glow, -
varying vec3 vN, vL, vS, vW;
varying vec4 vLook;
void main() {
  vec3 p = aPos + position * aSize;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  vN = normal;
  vL = position;
  vS = aSize;
  vLook = aLook;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const METAL_FRAG = /* glsl */`
precision highp float;
uniform float uFade;
varying vec3 vN, vL, vS, vW;
varying vec4 vLook;
void main() {
  vec3 n = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float key = max(dot(n, normalize(vec3(-0.5, 0.75, 0.42))), 0.0);
  float fres = pow(max(1.0 - abs(dot(n, V)), 0.0), 3.0);
  // black anodised metal: a cold key from above, the red of the wall from the sides
  vec3 col = vec3(0.35, 0.45, 0.75) * vLook.x * (0.0015 + key * key * key * 0.02);
  float gloss = pow(max(dot(reflect(-V, n), normalize(vec3(-0.3, 0.75, 0.55))), 0.0), 30.0);
  col += vec3(0.5, 0.65, 1.0) * gloss * 0.22;
  float side = max(n.x * sign(vW.x - cameraPosition.x) * -1.0, 0.0) + abs(n.x);
  col += vec3(1.0, 0.015, 0.05) * (side * 0.016 + fres * 0.08) * min(vLook.x, 2.0);
  vec3 d = (0.5 - abs(vL)) * vS;
  float mid = d.x + d.y + d.z - min(d.x, min(d.y, d.z)) - max(d.x, max(d.y, d.z));
  float edge = 1.0 - smoothstep(0.008, 0.03, mid);
  col += edge * (vec3(0.09, 0.15, 0.32) * (0.15 + key) + vec3(0.06, 0.003, 0.008));
  // a front panel: sockets in a row and a steady lamp over each
  if (vLook.y > 0.5 && vLook.y < 2.5 && n.z > 0.5) {
    float x = vL.x * vS.x;
    float cell = abs(fract(x / 0.3) - 0.5) * 0.3;
    float inside = step(abs(vL.x), 0.44);
    float lamp = (1.0 - smoothstep(0.024, 0.044, length(vec2(cell, (vL.y - 0.22) * vS.y)))) * inside;
    float jack = step(cell, 0.11) * step(abs((vL.y + 0.12) * vS.y), 0.085) * inside;
    col = mix(col, vec3(0.0004), jack);
    col += jack * step(abs((vL.y + 0.12) * vS.y + 0.07), 0.012) * vec3(0.1, 0.16, 0.3);
    col += (vLook.y > 1.5 ? vec3(1.0, 0.45, 0.05) : vec3(0.05, 0.75, 0.9)) * lamp * 0.9;
  }
  // a face of a machine is not flat: darker towards its foot, lit along its top
  col *= mix(0.55, 1.45, clamp(vL.y + 0.5, 0.0, 1.0));
  col += vec3(0.03, 0.05, 0.1) * max(n.y, 0.0) * min(vLook.x, 2.0);
  // 3: slats for the air; 4: a fan behind its guard
  if (vLook.y > 2.5 && n.z > 0.5) {
    vec2 p = vL.xy * vS.xy;
    if (vLook.y < 3.5) {
      float slat = smoothstep(0.012, 0.03, abs(fract(p.x / 0.14) - 0.5) * 0.14);
      col *= mix(1.0, 0.12, slat * step(abs(vL.y), 0.36) * step(abs(vL.x), 0.46));
      col += vec3(0.02, 0.035, 0.08) * (1.0 - slat) * step(abs(vL.y), 0.36);
    } else {
      float R = min(vS.x, vS.y) * 0.46, r = length(p);
      float inside = 1.0 - smoothstep(R - 0.02, R, r);
      float blade = smoothstep(-0.3, 0.3, sin(atan(p.y, p.x) * 7.0 + r * 14.0));
      col = mix(col, vec3(0.0004) + vec3(0.012, 0.022, 0.05) * blade, inside);
      col += vec3(0.07, 0.11, 0.22) * ((1.0 - smoothstep(0.008, 0.028, abs(r - R))) + (1.0 - smoothstep(R * 0.24, R * 0.3, r)) * 0.6);
    }
  }
  // and what glows of itself: negative, red
  col += (vLook.z > 0.0 ? vec3(0.4, 0.7, 1.0) * vLook.z : vec3(1.0, 0.02, 0.07) * -vLook.z);
  gl_FragColor = vec4(col, uFade);
}`;

const smoothstep01 = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

function boxes(THREE, count, uniforms) {
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = unit.index;
  geo.setAttribute('position', unit.getAttribute('position'));
  geo.setAttribute('normal', unit.getAttribute('normal'));
  const attr = (name, w) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(count * w), w);
    geo.setAttribute(name, a);
    return a;
  };
  const pos = attr('aPos', 3), size = attr('aSize', 3), look = attr('aLook', 4);
  geo.instanceCount = count;
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: METAL_VERT, fragmentShader: METAL_FRAG, uniforms, transparent: true }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  let n = 0;
  let down = 0;
  return {
    mesh,
    start() { n = 0; down = 0; },
    // what is added after this stands that much lower
    sink(d) { down = d; },
    add(p, s, tone = 1, lamp = 0, glow = 0) {
      pos.array.set([p[0], p[1] - down, p[2]], n * 3);
      size.array.set(s, n * 3);
      look.array.set([tone, lamp, glow, 0], n * 4);
      n++;
    },
    done() {
      geo.instanceCount = n;
      pos.needsUpdate = size.needsUpdate = look.needsUpdate = true;
    },
  };
}

export function createProps(THREE, { tall }) {
  const G = gateX(tall);
  const quad = new THREE.PlaneGeometry(1, 1);
  const objects = [];
  const textures = new Set();
  const materials = new Set();

  const panel = (frag, order, depthTest, uniforms) => {
    const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, transparent: true, depthTest, depthWrite: false });
    materials.add(material);
    const mesh = new THREE.Mesh(quad, material);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    mesh.visible = false;
    objects.push(mesh);
    return mesh;
  };

  // slips: a mesh of text whose words can change
  const cache = new Map();
  const words = (key, make) => {
    if (!cache.has(key)) {
      const s = make();
      const t = textureOf(THREE, s.canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      textures.add(t);
      cache.set(key, { t, w: s.w, h: s.h });
    }
    return cache.get(key);
  };
  const slipMesh = (order = 12, depthTest = false) => {
    const mesh = panel(SLIP_FRAG, order, depthTest, { uMap: { value: null }, uFade: { value: 0 } });
    return {
      mesh,
      // unit: world size of a normal line of text
      show(key, make, at, unit, fade, maxWidth = Infinity) {
        mesh.visible = fade > 0.003;
        if (!mesh.visible) return;
        const s = words(key, make);
        const k = Math.min(unit, maxWidth / s.w);
        mesh.material.uniforms.uMap.value = s.t;
        mesh.material.uniforms.uFade.value = fade;
        mesh.scale.set(s.w * k, s.h * k, 1);
        mesh.position.set(...at);
      },
    };
  };

  // slips that belong to the packet are laid on the screen: { x, y } its centre and line
  // the height of a normal line, both in CSS pixels, never wider than maxWidth
  const hudMesh = (order) => {
    const material = new THREE.ShaderMaterial({ vertexShader: HUD_VERT, fragmentShader: SLIP_FRAG, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { uMap: { value: null }, uFade: { value: 0 }, uRect: { value: new THREE.Vector4() } } });
    materials.add(material);
    const mesh = new THREE.Mesh(quad, material);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    mesh.visible = false;
    objects.push(mesh);
    let size = null;
    return {
      mesh,
      show(key, make, fade) {
        mesh.visible = fade > 0.003;
        if (!mesh.visible) return;
        size = words(key, make);
        material.uniforms.uMap.value = size.t;
        material.uniforms.uFade.value = fade;
      },
      // its size on screen at this line height
      measure(line, maxWidth = Infinity) {
        const k = Math.min(line, maxWidth / size.w);
        return { w: size.w * k, h: size.h * k };
      },
      place(x, y, w, h) {
        material.uniforms.uRect.value.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, w / innerWidth, h / innerHeight);
      },
    };
  };

  // ----- the plates -----
  const plates = ['Ethernet', 'IPv4', 'TCP', 'HTTP'].map((name) => {
    const colour = new THREE.Color(COLOURS[name]);
    return panel(PLATE_FRAG, 10, false, { uMap: { value: null }, uColour: { value: colour }, uSize: { value: new THREE.Vector2(1, 1) },
      uFade: { value: 0 }, uScanY: { value: 99 }, uScan: { value: 0 }, uCut: { value: 1 }, uLit: { value: 0 } });
  });
  let plated = null;
  let plateKey = '';
  function setPlates(packet, lang) {
    const key = `${lang}:${packet.bytes.join()}:${packet.unknown ?? ''}`;
    if (key === plateKey) return plated;
    plateKey = key;
    for (const m of plates) m.material.uniforms.uMap.value?.dispose();
    plated = layout(packet, { tall, lang });
    plated.plates.forEach((p, i) => {
      const t = textureOf(THREE, p.canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      textures.add(t);
      plates[i].material.uniforms.uMap.value = t;
      plates[i].material.uniforms.uSize.value.set(p.w, p.h);
    });
    return plated;
  }

  // ----- the gates' signs and the balancer's name -----
  const signs = [slipMesh(6, true), slipMesh(6, true)];
  const named = slipMesh(6, true);

  // ----- the rest of the traffic, on its own fade -----
  const laneUniforms = { uFade: { value: 1 } };
  const lanes = boxes(THREE, 420, laneUniforms);
  objects.push(lanes.mesh);
  const traffic = createTraffic({ tall, metal: {
    add: lanes.add,
    begin(fade) { laneUniforms.uFade.value = fade; lanes.mesh.visible = fade > 0.003; lanes.start(); },
    done: lanes.done,
  } });

  // ----- slips that follow the packet -----
  const tag = hudMesh(13);
  const answer = hudMesh(14);
  const readout = hudMesh(13);
  const seal = hudMesh(13);
  const other = hudMesh(13);

  // ----- the rings of the two blows -----
  const ring = (colour) => {
    const mesh = panel(RING_FRAG, 11, false, { uColour: { value: new THREE.Color(...colour) }, uK: { value: 0 } });
    mesh.material.blending = THREE.AdditiveBlending;
    return mesh;
  };
  const rings = [ring([1.0, 0.06, 0.1]), ring([0.14, 0.24, 0.55])];
  // what flies off them
  const r = rng(5205);
  const bits = Array.from({ length: 44 }, () => {
    const a = r() * Math.PI * 2, b = r() * 2 - 1;
    return { d: [Math.cos(a) * (0.5 + r()), b * 1.2 + 0.3, Math.sin(a) * 0.7 + r() * 0.5], v: 2.5 + r() * 6, s: 0.05 + r() * r() * 0.22, w: r() };
  });

  // ----- hardware that moves, and what stands behind the wall -----
  const metalUniforms = { uFade: { value: 1 } };
  const metal = boxes(THREE, 320, metalUniforms);
  objects.push(metal.mesh);

  // what is thrown from a blow at `from`, `s` seconds ago
  function burst(from, s, count, glow) {
    if (s < 0 || s > 1.1) return;
    const life = 1 - s / 1.1;
    const run = (1 - Math.exp(-s * 3)) / 3;
    for (let i = 0; i < count; i++) {
      const b = bits[i];
      const k = b.s * life;
      metal.add([from[0] + b.d[0] * b.v * run, from[1] + b.d[1] * b.v * run - 3 * s * s, from[2] + b.d[2] * b.v * run],
        [k * (1 + b.w * 2), k, k], 2.5, 0, glow * life * (b.w > 0.55 ? 1 : 0.06));
    }
  }

  // clamp: 0 open jaws, 1 closed on the seal; seal: 0 gone, 1 whole; broken: seconds since
  // the balancer broke it (negative before); hit: where and how long ago the gate was struck
  function setHardware({ cube, scale, sealed, broken, clamp: grip, served, fade, hit, camera, scanY, scan, sunk, u, calm }) {
    metalUniforms.uFade.value = fade;
    metal.mesh.visible = fade > 0.003;
    metal.start();
    const BZ = BALANCER_Z;
    const W = tall ? 3.5 : 5.4;
    // the two heads the reading light comes from, riding their posts
    if (scan > 0.001) {
      for (const s of [-1, 1]) {
        const x = s * (tall ? 3.45 : 7.0);
        metal.add([x + s * 0.4, -0.4, -0.2], [0.18, 9.5, 0.18], 0.9);
        metal.add([x, scanY, -0.2], [0.7, 0.52, 1.4], 1.6);
        metal.add([x - s * 0.37, scanY, -0.2], [0.05, 0.09, 1.1], 1, 0, -0.6 * scan);
      }
    }
    // from here on, the machine: it goes down through the floor when its work is done
    metal.sink(sunk);
    // the chassis: two units racked one on the other, each with its front panel
    metal.add([G, -2.68, BZ], [W, 0.52, 2.4], 1.5);
    metal.add([G, -3.34, BZ], [W, 0.68, 2.4], 1.1);
    metal.add([G, -3.92, BZ], [W * 0.9, 0.42, 2.0], 0.7, 1);
    // what stands out of the front: two fans, ports between them, slats under the name
    for (const s of [-1, 1]) {
      const x = G + s * (W / 2 - 0.46);
      metal.add([x, -3.34, BZ + 1.27], [0.66, 0.66, 0.16], 1.9, 4);
      metal.add([G + s * (W / 2 - 0.22), -2.68, BZ + 1.26], [0.3, 0.34, 0.12], 2.6, 0, 0.12);
    }
    metal.add([G - W * 0.13, -3.34, BZ + 1.26], [W * 0.34, 0.5, 0.14], 1.6, 2);
    metal.add([G + W * 0.19, -3.34, BZ + 1.24], [W * 0.22, 0.46, 0.1], 2.2, 3);
    // on the lid: the sinks for its heat
    for (const s of [-1, 1]) for (let k = 0; k < 7; k++) metal.add([G + s * (1.42 + k * 0.13) * (W / 5.4), -2.2, BZ - 0.25], [0.055, 0.3, 1.5], 2.4);
    metal.add([G, -2.38, BZ], [W + 0.16, 0.07, 2.5], 1.8);
    // the bed the packet is held over
    metal.add([G, -2.3, BZ + 0.5], [2.5, 0.1, 1.6], 1.4);
    for (const s of [-1, 1]) metal.add([G + s * 1.18, -2.22, BZ + 1.25], [0.07, 0.07, 0.07], 1, 0, 0.8);
    metal.add([G, -2.24, BZ + 1.28], [2.2, 0.035, 0.05], 1, 0, 0.1 + 0.25 * grip);
    // rack ears, handles and fins
    for (const s of [-1, 1]) {
      const x = G + s * (W / 2 + 0.14);
      metal.add([x, -3.28, BZ + 1.05], [0.24, 1.9, 0.2], 1.6);
      for (const dy of [-2.75, -3.75]) metal.add([x, dy, BZ + 1.22], [0.07, 0.07, 0.05], 1, 0, 0.35);
      metal.add([x - s * 0.34, -3.34, BZ + 1.27], [0.08, 0.5, 0.1], 2.6);
      for (let k = 0; k < 6; k++) metal.add([x + s * 0.18, -2.75 - k * 0.22, BZ], [0.16, 0.09, 2.0], 1.2);
    }
    // the two jaws, and the arms that carry them
    for (const s of [-1, 1]) {
      const x = G + s * ((tall ? 1.5 : 2.05) - (tall ? 0.28 : 0.72) * grip);
      metal.add([x + s * 0.12, -1.25, BZ + 0.7], [0.3, 2.3, 0.7], 1.3);
      metal.add([x, -0.75, BZ + 1.15], [0.34, 1.7, 0.75], 1.8);
      metal.add([x - s * 0.2, -0.75, BZ + 1.2], [0.07, 1.4, 0.5], 1, 0, -(0.05 + 0.5 * grip));
      for (const dy of [0.2, -1.7]) metal.add([x - s * 0.14, dy, BZ + 1.15], [0.6, 0.18, 0.85], 2.2);
    }
    // three servers behind it, and the cables to them; the one that answers lights
    for (const [i, dx] of [-3.3, 0, 3.3].entries()) {
      const z = BZ - 5.5;
      for (let k = 0; k < 7; k++) metal.add([G + dx, FLOOR + 0.35 + k * 0.5, z], [1.9, 0.44, 1.3], 0.9, i === 1 && served > 0.5 ? 1 : 2);
      for (const s of [-1, 1]) metal.add([G + dx + s * 1.02, FLOOR + 1.9, z + 0.6], [0.08, 3.7, 0.12], 2);
      const on = i === 1 ? served : 0;
      metal.add([G + dx * 0.33, -3.95, BZ - 1.2], [0.07, 0.07, 1.4], 1.4, 0, -0.04 - on * 0.5);
      metal.add([G + dx * 0.66, -3.95, BZ - 1.9], [Math.abs(dx) * 0.66 + 0.07, 0.07, 0.07], 1.4, 0, -0.04 - on * 0.5);
      metal.add([G + dx, -3.95, BZ - 3.4], [0.07, 0.07, 3.1], 1.4, 0, -0.04 - on * 0.5);
    }
    metal.sink(0);
    // the seal: two armoured halves closed round the glass, larger than it, so they show
    if (sealed > 0.001 && broken < 0) {
      const [x, y, z] = cube;
      const q = 1.34 * scale;
      for (const s of [-1, 1]) {
        const dx = s * (1 - sealed) * 3.2;
        const at = (px, py, pz = 0) => [x + dx + px, y + py, z + pz];
        metal.add(at(s * q, 0), [0.24 * scale, 2 * q, 0.9 * scale], 2.6);
        for (const t of [-1, 1]) {
          metal.add(at(s * q * 0.56, t * q), [q * 0.86, 0.24 * scale, 0.9 * scale], 2.6);
          metal.add(at(s * q, t * q), [0.42 * scale, 0.42 * scale, 1.0 * scale], 3.4, 0, -0.08);
        }
        metal.add(at(s * (q + 0.16 * scale), 0), [0.1 * scale, 0.9 * scale, 0.5 * scale], 1.5, 0, 0.25);
      }
    }
    // broken: it comes apart in pieces, thrown out from the packet
    if (broken >= 0 && broken < 1.1) {
      const [x, y, z] = cube;
      burst([x, y, z], broken, 26, 0.45);
      for (const s of [-1, 1]) {
        const k = 1 - Math.pow(1 - Math.min(1, broken / 0.8), 3);
        const q = 1.34 * scale;
        const size = 1 - smoothstep01(0.5, 1.0, broken);
        const at = (px, py) => [x + s * k * 2.4 + px, y - k * k * 1.6 + py, z + k * 0.8];
        metal.add(at(s * q, 0), [0.24 * scale * size, 2 * q * size, 0.9 * scale * size], 2.6);
        for (const t of [-1, 1]) metal.add(at(s * q * (0.56 + k * 0.3), t * q * (1 + k * 0.9)), [q * 0.86 * size, 0.24 * scale * size, 0.9 * scale * size], 2.6);
      }
    }
    if (hit) burst(hit.at, hit.s, 34, -0.9);
    if (scan > 0.001) slice(metal, { cube, scale, scanY, scan, u, calm });
    metal.done();
    const face = (mesh, at, s, size) => {
      mesh.visible = s >= 0 && s < 0.9;
      if (!mesh.visible) return;
      mesh.position.set(...at);
      mesh.quaternion.copy(camera.quaternion);
      mesh.scale.setScalar(size);
      mesh.material.uniforms.uK.value = 1 - Math.pow(1 - s / 0.9, 2);
    };
    face(rings[0], hit?.at ?? [0, 0, 0], hit?.s ?? -1, 9);
    face(rings[1], cube, broken, 4.5);
  }

  return {
    objects,
    plates,
    setPlates,
    signs,
    named,
    other,
    traffic,
    tag,
    answer,
    readout,
    seal,
    setHardware,
    signAt: (port) => [port === 23 ? -G : G, LINTEL + 0.66, WALL_Z + 0.53],
    words: slip,
    dispose() {
      for (const t of textures) t.dispose();
      quad.dispose();
      for (const m of materials) m.dispose();
      for (const b of [metal, lanes]) { b.mesh.geometry.dispose(); b.mesh.material.dispose(); }
    },
  };
}
