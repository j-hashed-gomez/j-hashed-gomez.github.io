// What stands or moves in front of the walls: the layer plates, the slips of text, the
// seal of TLS round the packet, the balancer that breaks it and the servers behind it.
import { BALANCER_Z, FLOOR, WALL_Z, LINTEL, gateX } from './05-atos.plan.js';
import { slip, textureOf, layout, COLOURS } from './05-atos.plates.js';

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

// A pane of dark glass with the writing on it, read by the scan from the top down.
const PLATE_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uMap;
uniform vec3 uColour;
uniform vec2 uSize;
uniform float uFade, uScanY, uScan;
varying vec2 vUv;
varying vec3 vW;
void main() {
  vec4 t = texture2D(uMap, vUv);
  vec2 d = min(vUv, 1.0 - vUv) * uSize;
  float edge = 1.0 - step(0.022, min(d.x, d.y));
  float bar = 1.0 - step(0.06, vUv.x * uSize.x);
  float read = smoothstep(-0.02, 0.16, vW.y - uScanY);
  float at = exp(-pow((vW.y - uScanY) * 13.0, 2.0)) * uScan;
  vec3 glass = vec3(0.0042, 0.0048, 0.0085) + uColour * 0.004 * (1.0 - vUv.y);
  vec3 col = mix(glass, t.rgb * 1.15, t.a * mix(0.22, 1.0, read));
  col = mix(col, uColour * 0.2, edge * 0.8);
  col = mix(col, uColour * 0.75, bar);
  // where the sheet of light meets the pane
  col += vec3(1.0, 0.05, 0.09) * at * (0.32 + t.a * 1.2) + vec3(1.0, 0.6, 0.62) * exp(-pow((vW.y - uScanY) * 60.0, 2.0)) * uScan * 0.45;
  gl_FragColor = vec4(col, 0.94 * uFade);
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
  float key = max(dot(n, normalize(vec3(-0.55, 0.7, 0.45))), 0.0);
  float fres = pow(1.0 - abs(dot(n, V)), 3.0);
  float brush = 0.8 + 0.2 * sin(vW.y * 41.0 + sin(vW.x * 3.0) * 2.0);
  vec3 col = vec3(0.5, 0.6, 0.85) * vLook.x * (0.004 + key * key * 0.045) * brush;
  float gloss = pow(max(dot(reflect(-V, n), normalize(vec3(-0.45, 0.55, 0.7))), 0.0), 22.0);
  col += vec3(0.3, 0.36, 0.55) * gloss * 0.12;
  vec3 d = (0.5 - abs(vL)) * vS;
  float mid = d.x + d.y + d.z - min(d.x, min(d.y, d.z)) - max(d.x, max(d.y, d.z));
  float edge = 1.0 - smoothstep(0.01, 0.045, mid);
  col += edge * vec3(0.05, 0.07, 0.13) * (0.25 + key) + vec3(0.25, 0.01, 0.03) * fres * 0.2;
  // lamps along the front, all steady
  if (vLook.y > 0.5 && n.z > 0.5) {
    float x = vL.x * vS.x;
    float cell = abs(fract(x / 0.3) - 0.5) * 0.3;
    float lamp = (1.0 - smoothstep(0.035, 0.06, length(vec2(cell, (vL.y - 0.12) * vS.y)))) * step(abs(vL.x), 0.42);
    float jack = step(cell, 0.1) * step(abs((vL.y + 0.16) * vS.y), 0.08) * step(abs(vL.x), 0.42);
    col = mix(col, vec3(0.001), jack);
    col += vec3(0.55, 0.8, 1.0) * lamp * 0.7;
  }
  col += vec3(0.55, 0.75, 1.0) * vLook.z;
  gl_FragColor = vec4(col, uFade);
}`;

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
  return {
    mesh,
    start() { n = 0; },
    add(p, s, tone = 1, lamp = 0, glow = 0) {
      pos.array.set(p, n * 3);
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

  // ----- the plates -----
  const plates = ['Ethernet', 'IPv4', 'TCP', 'HTTP'].map((name) => {
    const colour = new THREE.Color(COLOURS[name]);
    return panel(PLATE_FRAG, 10, false, { uMap: { value: null }, uColour: { value: colour }, uSize: { value: new THREE.Vector2(1, 1) },
      uFade: { value: 0 }, uScanY: { value: 99 }, uScan: { value: 0 } });
  });
  let plated = null;
  let plateKey = '';
  function setPlates(packet, lang) {
    const key = `${lang}:${packet.bytes.join()}`;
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

  // ----- slips that follow the packet -----
  const tag = slipMesh(13);
  const answer = slipMesh(13);
  const readout = slipMesh(12);
  const seal = slipMesh(12);

  // ----- hardware that moves, and what stands behind the wall -----
  const metalUniforms = { uFade: { value: 1 } };
  const metal = boxes(THREE, 90, metalUniforms);
  objects.push(metal.mesh);

  // clamp: 0 open jaws, 1 closed on the seal; seal: 0 gone, 1 whole; broken: how far its halves have parted
  function setHardware({ cube, scale, sealed, broken, clamp: grip, served, fade, scanY, scan }) {
    metalUniforms.uFade.value = fade;
    metal.mesh.visible = fade > 0.003;
    metal.start();
    const BZ = BALANCER_Z;
    // the two heads that throw the reading sheet, riding their posts
    if (scan > 0.001) {
      for (const s of [-1, 1]) {
        const x = s * (tall ? 3.35 : 6.6);
        metal.add([x + s * 0.35, -0.4, -0.3], [0.16, 9, 0.16], 0.8);
        metal.add([x, scanY, -0.3], [0.62, 0.34, 0.7], 2);
        metal.add([x - s * 0.34, scanY, -0.3], [0.08, 0.07, 0.5], 1, 0, 0.25 * scan);
      }
    }
    // louvres and a lid: it is a machine, not a block
    for (let k = -8; k <= 8; k++) metal.add([G + k * 0.27, -3.85, BZ + 1.02], [0.09, 0.36, 0.06], 1.8);
    metal.add([G, -2.39, BZ], [5.3, 0.07, 2.5], 2.4);
    // the balancer: a long chassis under the place where it holds the packet, two jaws over it
    metal.add([G, -3.0, BZ], [5.2, 1.15, 2.4], 1.6, 1);
    metal.add([G, -3.85, BZ], [4.4, 0.55, 2.0], 0.8);
    metal.add([G, -2.34, BZ + 0.3], [3.6, 0.18, 1.6], 2.2);
    for (const s of [-1, 1]) {
      const x = G + s * (2.25 - 0.62 * grip);
      metal.add([x, -0.95, BZ + 1.1], [0.42, 2.6, 0.9], 2);
      metal.add([x - s * 0.26, -0.95, BZ + 1.2], [0.14, 1.9, 0.6], 3, 0, 0.012 + 0.16 * grip * sealed);
      metal.add([G + s * 2.3, -2.0, BZ + 0.6], [0.5, 1.0, 1.0], 1.4);
    }
    // three servers behind it, and the line to the one that answers
    for (const [i, dx] of [-3.3, 0, 3.3].entries()) {
      const z = BZ - 6.5;
      for (let k = 0; k < 4; k++) metal.add([G + dx, FLOOR + 0.45 + k * 0.62, z], [2.2, 0.55, 1.4], 1.1, 1);
      const on = i === 1 ? served : 0;
      metal.add([G + dx * 0.5, -3.55, (BZ + z) / 2], [0.05, 0.05, 4.6], 1, 0, 0.02 + on * 0.5);
      metal.add([G + dx, -3.55, z + 2.2], [0.05, 0.05, 2.9], 1, 0, 0.02 + on * 0.5);
    }
    // the seal: two armoured halves closed round the glass, larger than it, so they show
    if (sealed > 0.001) {
      const [x, y, z] = cube;
      const r = 1.34 * scale;
      for (const s of [-1, 1]) {
        const dx = s * (broken * 1.5 + (1 - sealed) * 3.2 * (1 - broken));
        const dy = -broken * broken * 4.2;
        const at = (px, py, pz = 0) => [x + dx + px, y + dy + py, z + pz];
        metal.add(at(s * r, 0), [0.24 * scale, 2 * r, 0.9 * scale], 2.6);
        for (const t of [-1, 1]) {
          metal.add(at(s * r * 0.56, t * r), [r * 0.86, 0.24 * scale, 0.9 * scale], 2.6);
          metal.add(at(s * r, t * r), [0.42 * scale, 0.42 * scale, 1.0 * scale], 3.4);
        }
        metal.add(at(s * (r + 0.16 * scale), 0), [0.1 * scale, 0.9 * scale, 0.5 * scale], 1.5, 0, 0.1);
      }
    }
    metal.done();
  }

  return {
    objects,
    plates,
    setPlates,
    signs,
    named,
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
      metal.mesh.geometry.dispose();
      metal.mesh.material.dispose();
    },
  };
}
