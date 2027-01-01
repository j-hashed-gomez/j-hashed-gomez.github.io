// Stage 10, the words: the response that unfolds (status, headers and the CV as its body,
// with the three things to do next), the names along the line and the closing sentence.
// Everything shown derives from the values given each frame.
import { httpResponse } from './10-arrival.response.js';
import { READY, downloadCapture } from './10-arrival.capture.js';

export const TEXT = {
  es: { see: 'Ver CV', get: 'Descargar jose.pcap', soon: 'pronto', again: 'Repetir', label: 'Respuesta HTTP con el CV',
    root: 'Causa raíz: en 1986, mis padres me regalaron un Spectrum.' },
  en: { see: 'View CV', get: 'Download jose.pcap', soon: 'soon', again: 'Replay', label: 'HTTP response with the CV',
    root: 'Root cause: in 1986, my parents gave me a Spectrum.' },
};

const CSS = `
#arrival { position: fixed; inset: 0; pointer-events: none; }
#arrival .tag { position: absolute; left: 0; top: 0; white-space: nowrap; font: 600 13px var(--mono); line-height: 1.25; text-align: center;
  text-shadow: 0 0 10px #000, 0 0 3px #000, 0 1px 2px #000; }
#arrival .tag small { display: block; font-weight: 400; font-size: 10.5px; color: var(--dim); }
#arrival .knot { font-weight: 400; font-size: 11.5px; padding: 2px 7px; border: 1px solid currentColor; border-radius: 3px; background: rgba(2,5,14,.72); }
#arrival .root { white-space: normal; width: max-content; max-width: min(340px, 74vw); font: 500 16px/1.4 var(--sans); color: var(--ink); text-align: left;
  border-left: 2px solid #ff3a44; padding: 4px 0 4px 10px; background: linear-gradient(90deg, rgba(2,4,12,.78), rgba(2,4,12,.35)); }
#response { position: absolute; display: flex; flex-direction: column; pointer-events: auto; border: 1px solid rgba(190,215,255,.28); border-radius: 10px;
  background: rgba(3, 7, 20, .9); box-shadow: 0 18px 60px rgba(0,0,0,.5); overflow: hidden; }
#response header { padding: 12px 18px 9px; font: 12px/1.5 var(--mono); color: var(--dim); border-bottom: 1px solid rgba(255,255,255,.13); }
#response header strong { display: block; color: #7dffa8; font-size: 16px; }
#response header span { display: block; overflow-wrap: anywhere; }
#response .body { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 12px 18px 18px; font: 13px/1.45 var(--sans); overflow-wrap: break-word; }
#response .body p { white-space: pre-wrap; }
#response .body .gap { height: .8em; }
#response .body .name { font-size: 22px; font-weight: 700; line-height: 1.2; }
#response .body .role { font-size: 14px; }
#response .body .meta { color: var(--dim); font-size: 12px; }
#response .body .section { font: 600 11px var(--mono); letter-spacing: .14em; color: #8fc4ff; margin-bottom: 4px; }
#response .body .stop { padding-left: 6.2ch; text-indent: -6.2ch; margin-bottom: 2px; }
#response .body .job { font-weight: 650; }
#response .body .company, #response .body .stack { color: var(--dim); font-size: 12px; }
#response .body .bullet { padding-left: 1.2ch; text-indent: -1.2ch; }
#response .actions { display: flex; flex-wrap: wrap; gap: 8px; padding: 10px 14px; border-top: 1px solid rgba(255,255,255,.13); }
#response .actions > * { flex: 1 1 auto; justify-content: center; min-height: 40px; padding: 0 12px; font-size: 13px; white-space: nowrap; }
#response .actions button[aria-disabled="true"] { color: var(--faint); cursor: default; }
#response .actions em { margin-left: 6px; font: normal 10px var(--mono); text-transform: uppercase; }
#response.small header { padding: 6px 12px; font-size: 10px; line-height: 1.35; }
#response.small header strong { font-size: 13px; }
#response.small header span { display: inline; margin-right: 8px; }
#response.small .body { padding: 8px 12px; font-size: 12px; }
#response.small .body .name { font-size: 17px; }
#response.small .actions { padding: 6px 8px; gap: 6px; }
#response.small .actions > * { min-height: 34px; padding: 0 8px; font-size: 12px; }
@media (max-width: 640px) {
  #arrival .tag { font-size: 11px; }
  #arrival .tag small { font-size: 9px; }
  #arrival .knot { font-size: 10px; padding: 1px 5px; }
  #arrival .root { font-size: 13.5px; }
}
body.hex-open #arrival { display: none; }
`;

const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};
const show = (node, opacity) => {
  const o = opacity < 0.01 ? 0 : Math.min(1, opacity);
  node.style.opacity = o.toFixed(3);
  node.style.visibility = o ? 'visible' : 'hidden';
};

// Where the words may go: between the header and the route.
export function usable() {
  const width = innerWidth, height = innerHeight;
  const head = Math.ceil((document.getElementById('btn-cv')?.getBoundingClientRect().bottom ?? 60) + 8);
  const route = document.getElementById('route')?.getBoundingClientRect().top ?? height - 60;
  return { width, height, top: head, bottom: Math.floor(route - 6) };
}

// The sheet's place: beside the line on wide screens, under it on tall ones.
export function sheetRect({ width, height, top, bottom }) {
  if (height >= width * 0.95) {
    const h = Math.round((bottom - top) * 0.54);
    return { x: 8, y: bottom - h, w: width - 16, h, side: 'below', small: width < 640 };
  }
  if (height <= 560) return { x: 8, y: top, w: Math.round(width * 0.52), h: bottom - top, side: 'left', small: true };
  const x = Math.max(16, Math.round(width * 0.02));
  return { x, y: top, w: Math.round(Math.min(480, width * 0.4)), h: bottom - top, side: 'left', small: height < 660 };
}

export function createSheet({ data, history }) {
  const style = el('style', null, CSS);
  const root = el('div');
  root.id = 'arrival';
  const tags = el('div');
  const response = el('section', 'scrolls-host');
  response.id = 'response';
  const header = el('header');
  const body = el('div', 'body scrolls');
  body.tabIndex = 0;
  const actions = el('p', 'actions');
  const see = el('a');
  see.href = 'resume.html';
  see.style.cssText = 'display:inline-flex;align-items:center;background:var(--ink);color:#04070f;border:1px solid var(--ink);border-radius:6px;font-weight:600;text-decoration:none';
  const get = el('button');
  const again = el('button');
  for (const b of [get, again]) {
    b.type = 'button';
    b.style.cssText = 'display:inline-flex;align-items:center;border:1px solid var(--faint);border-radius:6px';
  }
  if (!READY) get.setAttribute('aria-disabled', 'true');
  let lang = null;
  get.addEventListener('click', () => downloadCapture({ lang, data, history: history() }));
  // the engine's own replay control does the going back
  again.addEventListener('click', () => document.getElementById('btn-again')?.click());
  actions.append(see, get, again);
  response.append(header, body, actions);
  const rootLine = el('p', 'tag root');
  root.append(tags, rootLine, response);
  document.head.append(style);
  document.body.insertBefore(root, document.getElementById('hex'));
  show(response, 0);
  show(rootLine, 0);

  function write(next) {
    if (next === lang) return;
    lang = next;
    const t = TEXT[lang];
    const answer = httpResponse(data, lang);
    header.replaceChildren(el('strong', null, answer.status), ...answer.headers.map(([k, v]) => el('span', null, `${k}: ${v}`)));
    body.replaceChildren(...answer.lines.map(([kind, text]) => el('p', kind, text)));
    body.scrollTop = 0;
    body.setAttribute('aria-label', t.label);
    see.textContent = t.see;
    get.replaceChildren(document.createTextNode(t.get), ...(READY ? [] : [el('em', null, t.soon)]));
    again.textContent = t.again;
    rootLine.textContent = t.root;
  }

  const pool = new Map();
  const tag = (key, cls) => {
    let node = pool.get(key);
    if (!node) {
      node = el('p', `tag ${cls}`);
      pool.set(key, node);
      tags.append(node);
    }
    return node;
  };

  return {
    // unfold: 0..1 of the sheet; labels: [{ key, cls, title, sub, color, x, y, opacity, root }]
    update({ lang: next, unfold, room, hinting, labels }) {
      write(next);
      const rect = sheetRect(room);
      Object.assign(response.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
      response.classList.toggle('small', rect.small);
      show(response, Math.min(1, unfold * 2.2));
      // it unfolds from the side that faces the line
      const rest = ((1 - unfold) * 100).toFixed(1);
      response.style.clipPath = unfold >= 1 ? 'none' : rect.side === 'below' ? `inset(${rest}% 0 0 0)` : `inset(0 0 ${rest}% 0)`;

      // the names never cover one another, the sheet, or leave the picture
      const taken = [];
      if (unfold > 0.01) taken.push({ x: rect.x, y: rect.y, w: rect.w, h: rect.h });
      if (hinting) taken.push({ x: room.width / 2 - 150, y: room.bottom - 48, w: 300, h: 48 });
      const seen = new Set();
      for (const label of labels) {
        const node = label.root ? rootLine : tag(label.key, label.cls);
        seen.add(node);
        if (!label.root) {
          const key = `${label.title}|${label.sub ?? ''}`;
          if (node.dataset.text !== key) {
            node.dataset.text = key;
            node.replaceChildren(document.createTextNode(label.title), ...(label.sub ? [el('small', null, label.sub)] : []));
          }
          node.style.color = label.color;
        }
        if (label.opacity < 0.01) { show(node, 0); continue; }
        const w = node.offsetWidth, h = node.offsetHeight;
        const inside = (x, y) => ({ x: Math.max(6, Math.min(room.width - w - 6, x)), y: Math.max(room.top, Math.min(room.bottom - h, y)), w, h });
        const tries = label.strip ? [[-w / 2, 0]] : label.root
          ? [[-w / 2, -h / 2], [-w / 2, 30], [-w / 2, -h - 30], [-12, -h - 60]]
          : [[-w / 2, -h], [-w / 2, 6], [12, -h / 2], [-w - 12, -h / 2]];
        const free = tries.map(([dx, dy]) => inside(label.x + dx, label.y + dy))
          .find((a) => taken.every((b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y));
        if (!free) { show(node, 0); continue; }
        taken.push(free);
        node.style.transform = `translate(${free.x.toFixed(1)}px, ${free.y.toFixed(1)}px)`;
        show(node, label.opacity);
      }
      for (const node of [...pool.values(), rootLine]) if (!seen.has(node)) show(node, 0);
    },
    hide() { show(response, 0); show(rootLine, 0); for (const node of pool.values()) show(node, 0); },
    dispose() { root.remove(); style.remove(); },
  };
}
