// The operator's screen: the batch queue in green phosphor, drawn on a canvas and put on the
// glass of the terminal, with real buttons laid over its three choices so that they can be
// clicked, tapped and reached with Tab. Also the job plates on the drives.
import { DRIVE, FLOOR, OWN, CHOICE_FROM, PRIORITIES, RELEASE, LAST_BYTE, DEADLINE, jobsAhead, queueAt, clockAt, startsAt } from './02-mainframe.plan.js';

export const SCREEN = {
  es: {
    title: 'BATCH · TOPE', job: 'TRABAJO', prty: 'PRTY', after: 'TRAS', start: 'INICIO', state: 'ESTADO',
    run: 'EJECUTANDO', wait: 'EN COLA', held: 'RETENIDO', end: 'TERMINADO',
    ask: 'PRIORIDAD PARA JOSEGET', choices: ['ALTA', 'NORMAL', 'BAJA'], ahead: (n) => (n ? `${n} DELANTE` : 'EL SIGUIENTE'),
    queued: (n) => (n ? `JOSEGET EN COLA · ${n} DELANTE` : 'JOSEGET ES EL SIGUIENTE'), active: 'JOSEGET EN EJECUCIÓN',
    label: (name, n) => `Prioridad ${name.toLowerCase()}: ${n ? `${n} trabajos delante` : 'tu trabajo es el siguiente'}`,
    group: 'Prioridad de tu trabajo en la cola',
  },
  en: {
    title: 'BATCH · DEADLINE', job: 'JOB', prty: 'PRTY', after: 'AFTER', start: 'START', state: 'STATUS',
    run: 'EXECUTING', wait: 'QUEUED', held: 'HELD', end: 'ENDED',
    ask: 'PRIORITY FOR JOSEGET', choices: ['HIGH', 'NORMAL', 'LOW'], ahead: (n) => (n ? `${n} AHEAD` : 'RUNS NEXT'),
    queued: (n) => (n ? `JOSEGET QUEUED · ${n} AHEAD` : 'JOSEGET RUNS NEXT'), active: 'JOSEGET EXECUTING',
    label: (name, n) => `${name.toLowerCase()} priority: ${n ? `${n} jobs ahead of yours` : 'your job runs next'}`,
    group: 'Priority of your job in the queue',
  },
};

const FONT = 'ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace';

// Where the three choices sit on the canvas, as [x, y, w, h] in its pixels.
export const layoutOf = (portrait) => {
  // (a phone gets fewer pixels across and no AFTER column, so that the rows can be read)
  const W = portrait ? 700 : 1024, H = portrait ? 680 : 604;
  const pad = portrait ? 24 : 42, gap = portrait ? 14 : 24;
  const w = (W - pad * 2 - gap * 2) / 3, h = portrait ? 134 : 108;
  const y = H - h - (portrait ? 92 : 80);
  return { W, H, pad, buttons: [0, 1, 2].map((i) => [pad + i * (w + gap), y, w, h]) };
};

// What the screen says at this instant; it is redrawn only when this changes.
export function screenState({ u, choice, at, lang, portrait, focus }) {
  const rows = queueAt(u, choice, at);
  const own = rows.findIndex((r) => r.name === OWN);
  return {
    lang, portrait, rows, choice, starts: startsAt(choice, at), focus: choice === null ? focus : 0,
    clock: clockAt(u, choice, at),
    live: u >= CHOICE_FROM && choice === null,
    released: choice !== null && u >= Math.max(at, CHOICE_FROM) + RELEASE,
    cursor: Math.floor(u * 1.6) % 2 === 0,
    // those still in the queue ahead of yours, counted as the choices count them
    ahead: choice === null ? null : rows.slice(0, own).filter((r) => r.state === 'wait').length,
  };
}

export function drawScreen(g, state) {
  const s = SCREEN[state.lang], p = state.portrait;
  const { W, H, pad, buttons } = layoutOf(p);
  const green = (a) => `rgba(96,255,140,${a})`;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.textBaseline = 'middle';
  const text = (str, x, y, size, alpha, align = 'left', weight = 600) => {
    g.font = `${weight} ${size}px ${FONT}`;
    g.textAlign = align;
    g.fillStyle = green(alpha);
    g.shadowColor = green(alpha * 0.8);
    g.shadowBlur = size * 0.3;
    g.fillText(str, x, y);
    g.shadowBlur = 0;
  };
  const rule = (y) => { g.fillStyle = green(0.35); g.fillRect(pad, y, W - pad * 2, 2); };
  const size = p ? 35 : 32, line = p ? 47 : 42;
  text(`${s.title} ${DEADLINE}`, pad, p ? 46 : 42, p ? 31 : 32, 0.95);
  text(state.clock, W - pad, p ? 46 : 42, p ? 30 : 32, 0.75, 'right', 400);
  rule(p ? 72 : 66);
  let y = p ? 102 : 94;
  // order, the chain of dependencies, job, priority, predecessor, status
  const node = p ? 54 : 82, step = p ? 20 : 28;
  const col = p ? { job: 86, prty: 290, start: 326, state: W - pad } : { job: 134, prty: 362, after: 406, start: 586, state: W - pad };
  text(s.job, col.job, y, size * 0.68, 0.5);
  text(s.prty, col.prty, y, size * 0.68, 0.5, 'center');
  if (!p) text(s.after, col.after, y, size * 0.68, 0.5);
  text(s.start, col.start, y, size * 0.68, 0.5);
  text(s.state, col.state, y, size * 0.68, 0.5, 'right');
  y += line * 0.9;
  const top = y;
  // a job hangs from the one it waits for; yours branches off to a rail of its own
  const at = (name) => {
    const i = state.rows.findIndex((r) => r.name === name);
    return [node + (name === OWN ? step : 0), top + i * line];
  };
  for (const row of state.rows) {
    const mine = row.name === OWN, running = row.state === 'run';
    const alpha = row.state === 'end' ? 0.3 : running || mine ? 1 : 0.65;
    if (mine) {
      // your line, in reverse video once it runs
      g.fillStyle = green(running ? 0.9 : 0.14);
      g.fillRect(col.job - 10, y - line / 2 + 2, W - pad - col.job + 20, line - 4);
    }
    const ink = (str, x, align) => {
      if (!(mine && running)) return text(str, x, y, size, alpha, align);
      g.font = `700 ${size}px ${FONT}`; g.textAlign = align; g.fillStyle = '#001a08'; g.fillText(str, x, y);
    };
    const [nx] = at(row.name);
    if (row.after) {
      const [px, py] = at(row.after);
      g.fillStyle = green(mine ? 0.95 : 0.45);
      const x = mine ? nx : px;
      g.fillRect(x - 1, py, 3, y - py);
      g.fillRect(Math.min(px, nx) - 1, mine ? py - 1 : y - 1, Math.abs(nx - px) + 3, 3);
      if (nx !== x) g.fillRect(Math.min(x, nx), y - 1, Math.abs(nx - x) + 1, 3);
    }
    g.fillStyle = green(running ? 1 : mine ? 0.9 : alpha * 0.7);
    g.fillRect(nx - 6, y - 6, 13, 13);
    text(String(state.rows.indexOf(row) + 1), pad, y, size * 0.8, alpha * 0.85);
    ink(row.name, col.job, 'left');
    ink(row.prty === null ? '--' : String(row.prty).padStart(2, '0'), col.prty, 'center');
    if (!p) ink(row.after ?? '-', col.after, 'left');
    ink(row.state === 'held' && state.choice === null ? '--:--' : state.starts[row.name], col.start, 'left');
    ink(s[row.state], col.state, 'right');
    y += line;
  }
  const [, by, , bh] = buttons[0];
  rule(by - (p ? 62 : 56));
  const head = state.choice === null ? s.ask : state.rows.some((r) => r.name === OWN && r.state === 'run') ? s.active : s.queued(state.ahead);
  if (state.live || state.choice !== null) text(head, pad, by - (p ? 30 : 27), p ? 29 : 28, 0.95);
  buttons.forEach(([x, , w], i) => {
    const value = i + 1;
    const taken = state.choice === value;
    const lit = taken || (state.live && state.focus === value);
    const alpha = state.choice === null ? (state.live ? 1 : 0.3) : taken ? 1 : 0.22;
    g.lineWidth = 3;
    g.strokeStyle = green(alpha * 0.8);
    g.strokeRect(x, by, w, bh);
    if (lit) { g.fillStyle = green(taken ? 0.85 : 0.2); g.fillRect(x, by, w, bh); }
    const mid = x + w / 2;
    if (taken) {
      g.textAlign = 'center'; g.fillStyle = '#001a08';
      g.font = `700 ${p ? 36 : 35}px ${FONT}`; g.fillText(s.choices[i], mid, by + bh * 0.34);
      g.font = `600 ${p ? 22 : 23}px ${FONT}`; g.fillText(s.ahead(jobsAhead(value)), mid, by + bh * 0.72);
    } else {
      text(s.choices[i], mid, by + bh * 0.34, p ? 36 : 35, alpha, 'center', 700);
      text(s.ahead(jobsAhead(value)), mid, by + bh * 0.72, p ? 22 : 23, alpha * 0.75, 'center', 400);
    }
  });
  // the two commands: the new priority, then the release of the held job (JES2 takes them on one line)
  const command = state.choice === null ? '' : `$TJ(${OWN}),P=${PRIORITIES[state.choice]}${state.released ? `;$AJ(${OWN})` : ''}`;
  text(`===> ${command}${state.cursor ? '_' : ''}`, pad, H - (p ? 42 : 36), p ? 28 : 27, 0.8, 'left', 400);
}

export function createConsole(THREE, { portrait, desk, onDesk, list, head, group, pick }) {
  const layout = layoutOf(portrait);
  const canvas = document.createElement('canvas');
  canvas.width = layout.W;
  canvas.height = layout.H;
  // (the glass is a little shorter than the canvas is tall on wide screens)
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  texture.minFilter = THREE.LinearMipmapLinearFilter;

  // the glass bulges a little
  const geo = new THREE.PlaneGeometry(desk.w, desk.h, 24, 16);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / (desk.w / 2), y = p.getY(i) / (desk.h / 2);
    p.setZ(i, 0.075 * (1 - x * x * 0.8) * (1 - y * y * 0.8));
  }
  const screen = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { tMap: { value: texture }, uPower: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: /* glsl */`
      uniform sampler2D tMap; uniform float uPower, uTime; varying vec2 vUv; varying vec3 vV;
      void main() {
        vec2 c = vUv - 0.5;
        vec4 t = texture2D(tMap, vUv);
        vec3 col = vec3(pow(t.r, 2.2), pow(t.g, 2.2), pow(t.b, 2.2));
        float lines = fract(vUv.y * ${(layout.H / 4).toFixed(1)});
        float fine = 1.0 - smoothstep(0.2, 0.55, fwidth(vUv.y * ${(layout.H / 4).toFixed(1)}));
        col *= 1.0 - 0.28 * fine * smoothstep(0.3, 0.5, abs(lines - 0.5));
        float corner = 1.0 - smoothstep(0.16, 0.5, dot(c * c, c * c) * 9.0 + dot(c, c) * 0.35);
        col = col * 1.15 * uPower + vec3(0.0015, 0.011, 0.005) * (0.4 + uPower) * (1.0 - dot(c, c));
        // the room in the glass
        col += vec3(0.006, 0.016, 0.012) * smoothstep(0.2, 0.0, abs(vUv.x * 0.6 + vUv.y - 1.05));
        float round_ = 1.0 - smoothstep(0.0, 0.006, length(max(abs(c) - vec2(0.465, 0.45), 0.0)) - 0.035);
        gl_FragColor = vec4(col * (0.55 + 0.45 * corner), round_);
      }`,
    transparent: true,
  }));
  screen.position.fromArray(onDesk(0, 0, -0.015));
  screen.rotation.set(desk.tilt, desk.yaw, 0, 'YXZ');
  screen.frustumCulled = false;
  screen.renderOrder = 2;

  // ---------- the real buttons ----------
  const box = document.createElement('div');
  box.setAttribute('role', 'group');
  box.style.cssText = 'position:fixed;left:0;top:0;display:none;';
  let focus = 2, hover = 0, held = 0;
  const buttons = [1, 2, 3].map((value) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.priority = String(value);
    b.style.cssText = 'position:fixed;left:0;top:0;padding:0;margin:0;background:transparent;border:0;border-radius:4px;cursor:pointer;color:transparent;touch-action:manipulation;';
    b.addEventListener('click', (e) => { e.stopPropagation(); pick(value); });
    b.addEventListener('focus', () => { held = value; });
    b.addEventListener('blur', () => { held = 0; });
    b.addEventListener('pointerenter', () => { hover = value; });
    b.addEventListener('pointerleave', () => { hover = 0; });
    box.append(b);
    return b;
  });
  const stage = document.getElementById('stage');
  stage.after(box);
  let watching = 0;
  // If the engine stops drawing this scene, the buttons must go with it.
  const watch = () => {
    if (box.style.display === 'none') { watching = 0; return; }
    if (!group.visible) { box.style.display = 'none'; watching = 0; return; }
    watching = requestAnimationFrame(watch);
  };

  let live = false;
  const corner = new THREE.Vector3();
  // placed with the camera that really draws the frame, after the engine has framed it
  screen.onBeforeRender = (renderer, scene, camera) => {
    if (!live) return;
    screen.updateMatrixWorld();
    const { W, H } = layout;
    layout.buttons.forEach(([x, y, w, h], i) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
        corner.set((px / W - 0.5) * desk.w, (0.5 - py / H) * desk.h, 0.04).applyMatrix4(screen.matrixWorld).project(camera);
        const sx = (corner.x * 0.5 + 0.5) * innerWidth, sy = (0.5 - corner.y * 0.5) * innerHeight;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      const st = buttons[i].style;
      st.transform = `translate(${x0.toFixed(1)}px, ${y0.toFixed(1)}px)`;
      st.width = `${(x1 - x0).toFixed(1)}px`;
      st.height = `${Math.max(44, y1 - y0).toFixed(1)}px`;
    });
  };

  // ---------- the job plates on the drives ----------
  const jobs = list.filter((d) => d.job);
  const plates = document.createElement('canvas');
  plates.width = 256;
  plates.height = 64 * jobs.length;
  const pg = plates.getContext('2d');
  pg.fillStyle = '#fff';
  pg.textAlign = 'center';
  pg.textBaseline = 'middle';
  pg.font = `700 38px ${FONT}`;
  jobs.forEach((d, i) => pg.fillText(d.job, 128, i * 64 + 34));
  const plateTexture = new THREE.CanvasTexture(plates);
  plateTexture.anisotropy = 4;
  const signs = jobs.map((d, i) => {
    const big = d.job === OWN ? d.s : d.s * 1.35;
    const plane = new THREE.PlaneGeometry(1.7 * big, 0.425 * big);
    const uv = plane.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / jobs.length);
    const mesh = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      uniforms: { tMap: { value: plateTexture }, uLit: { value: 0 }, uMine: { value: d.job === OWN ? 1 : 0 }, uFade: { value: 1 }, uRows: { value: jobs.length } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        uniform sampler2D tMap; uniform float uLit, uMine, uFade, uRows; varying vec2 vUv;
        void main() {
          float ink = texture2D(tMap, vUv).a;
          float row = fract(vUv.y * uRows);
          float edge = step(vUv.x, 0.015) + step(0.985, vUv.x) + step(row, 0.06) + step(0.94, row);
          vec3 idle = mix(vec3(0.03, 0.16, 0.08), vec3(0.05, 0.42, 0.55), uMine);
          vec3 amber = vec3(1.0, 0.52, 0.06);
          vec3 col = vec3(0.001, 0.004, 0.003) + amber * uLit * 0.07 + mix(idle, amber * 1.7, uLit) * (ink + min(edge, 1.0) * 0.5);
          gl_FragColor = vec4(col, uFade);
        }`,
      transparent: true,
    }));
    const out = (DRIVE.d / 2 + 0.035) * d.s;
    mesh.position.set(d.x + Math.sin(d.yaw) * out, FLOOR + 2.3 * d.s, d.z + Math.cos(d.yaw) * out);
    mesh.rotation.y = d.yaw;
    mesh.renderOrder = 2;
    return { mesh, job: d.job };
  });

  // ---------- what is on each side of the head ----------
  const codes = document.createElement('canvas');
  codes.width = 512;
  codes.height = 128;
  const cg = codes.getContext('2d');
  cg.textBaseline = 'middle';
  cg.font = `700 34px ${FONT}`;
  cg.textAlign = 'right';
  cg.fillStyle = '#5cff8c';
  cg.fillText('EBCDIC · CP037', 500, 32);
  cg.textAlign = 'left';
  cg.fillStyle = '#9fd4ff';
  cg.fillText('ASCII', 12, 96);
  const codeTexture = new THREE.CanvasTexture(codes);
  codeTexture.anisotropy = 4;
  const marks = [0, 1].map((side) => {
    const plane = new THREE.PlaneGeometry(2.0, 0.25);
    const uv = plane.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) / 2 + (side ? 0 : 0.5));
    const mesh = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: codeTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    mesh.position.set(head[0] + (side ? 1.22 : -1.22), head[1] + 0.72, head[2]);
    mesh.renderOrder = 6;
    return mesh;
  });

  let key = '';
  return {
    objects: [screen, ...signs.map((s) => s.mesh), ...marks],

    update({ u, choice, at, lang, power, mix, calm }) {
      live = u >= CHOICE_FROM && choice === null && mix === 0;
      const state = screenState({ u, choice, at, lang, portrait, focus: held || hover || focus });
      if (calm) state.cursor = true;
      const next = JSON.stringify(state);
      if (next !== key) {
        key = next;
        drawScreen(g, state);
        texture.needsUpdate = true;
        const s = SCREEN[lang];
        box.setAttribute('aria-label', s.group);
        buttons.forEach((b, i) => {
          b.setAttribute('aria-label', s.label(s.choices[i], jobsAhead(i + 1)));
          b.textContent = s.choices[i];
        });
      }
      const gone = Math.min(1, Math.max(0, (mix - 0.02) / 0.2));
      screen.material.uniforms.uPower.value = power * (1 - gone);
      // nothing floats before the machine that carries it has come up
      const here = Math.min(1, Math.max(0, (u - 0.3) / 0.8));
      screen.visible = gone < 1 && u > 0.2;
      for (const { mesh, job } of signs) {
        const running = state.rows.some((r) => r.name === job && r.state === 'run');
        mesh.material.uniforms.uLit.value = running ? 1 : 0;
        mesh.material.uniforms.uFade.value = (1 - gone) * here;
        mesh.visible = gone < 1 && here > 0;
      }
      for (const m of marks) {
        m.material.opacity = 0.9 * Math.min(1, Math.max(0, (u - 1.7) * 2)) * Math.min(1, Math.max(0, (LAST_BYTE + 0.3 - u) * 2)) * (1 - gone);
        m.visible = m.material.opacity > 0.01;
      }
      box.style.display = live ? 'block' : 'none';
      if (live && !watching) watching = requestAnimationFrame(watch);
    },

    dispose() {
      cancelAnimationFrame(watching);
      box.remove();
      texture.dispose();
      plateTexture.dispose();
      codeTexture.dispose();
      screen.onBeforeRender = () => {};
    },
  };
}
