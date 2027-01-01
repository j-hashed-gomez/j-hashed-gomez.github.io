// Stage 10, the words: the response that grows out of the end of the line (status, headers
// and the CV as its body, with how to reach him and the three things to do next), the names along the line and the
// closing sentence.
// Everything shown derives from the values given each frame.
import { httpResponse } from './10-arrival.response.js';
import { READY, downloadCapture } from './10-arrival.capture.js';
import { place } from './10-arrival.labels.js';
import { ERA_COLORS } from './worlds.js';
import { clamp, smooth } from '../core/math.js';

export const TEXT = {
  es: { see: 'Ver CV', get: 'Descargar jose.pcap', soon: 'pronto', again: 'Repetir', label: 'Respuesta HTTP con el CV',
    root: 'Causa raíz: en 1986, mis padres me regalaron un Spectrum.' },
  en: { see: 'View CV', get: 'Download jose.pcap', soon: 'soon', again: 'Replay', label: 'HTTP response with the CV',
    root: 'Root cause: in 1986, my parents gave me a Spectrum.' },
};

const CSS = `
@font-face { font-family: CvHead; src: url(assets/fonts/archivo-700.woff2) format('woff2'); font-weight: 700; }
@font-face { font-family: CvText; src: url(assets/fonts/plex-sans-400.woff2) format('woff2'); font-weight: 400; }
@font-face { font-family: CvMono; src: url(assets/fonts/plex-mono-400.woff2) format('woff2'); font-weight: 400; }
#arrival { position: fixed; inset: 0; pointer-events: none; }
#arrival .tag { position: absolute; left: 0; top: 0; white-space: nowrap; font: 600 13px var(--mono); line-height: 1.25; text-align: center;
  text-shadow: 0 0 10px #000, 0 0 3px #000, 0 1px 2px #000; }
#arrival .tag small { display: block; font-weight: 400; font-size: 10.5px; color: var(--dim); }
#arrival .knot { font-weight: 400; font-size: 11.5px; padding: 2px 7px; border: 1px solid currentColor; border-radius: 3px; background: rgba(2,5,14,.72); }
#arrival .root { white-space: normal; width: max-content; font: 500 16px/1.35 var(--sans); color: var(--ink); text-align: left;
  border-left: 2px solid #ff3a44; padding: 3px 0 3px 10px; background: linear-gradient(90deg, rgba(2,4,12,.78), rgba(2,4,12,.35)); }
#arrival .era.plain small { display: none; }
#arrival .knot.one { white-space: nowrap; max-width: none; }
#arrival .way { font-size: 38px; line-height: 1.1; padding: 4px 18px 6px; border-radius: 4px; background: rgba(2,5,14,.74); }
#arrival .way small { font-size: 15px; color: var(--ink); }
#arrival .lead, #arrival .tether { position: absolute; left: 0; top: 0; height: 1px; transform-origin: 0 50%; }
#arrival .tether { height: 2px; background: linear-gradient(90deg, #dbe9ff, #8fc4ff); box-shadow: 0 0 8px 1px rgba(143,196,255,.8); }
/* a slab of the same night as the road, with the road's own colours down the side facing it */
#response { position: absolute; display: flex; flex-direction: column; pointer-events: auto; border: 1px solid rgba(160,200,255,.2); border-radius: 4px;
  background: linear-gradient(180deg, rgba(8,16,40,.86), rgba(2,5,15,.9)); overflow: hidden; color-scheme: dark; }
#response .edge { position: absolute; pointer-events: none; }
#response.left .edge { right: 0; top: 0; bottom: 0; width: 3px; --to: to bottom; }
#response.below .edge { left: 0; right: 0; top: 0; height: 3px; --to: to right; }
#response .body { scrollbar-width: thin; scrollbar-color: rgba(143,196,255,.35) transparent; }
#arrival .cause { position: absolute; margin: 0; padding: 2px 8px 2px 9px; border-left: 2px solid #ff3a44; font: 500 12.5px/1.35 var(--sans); color: var(--ink);
  background: linear-gradient(90deg, rgba(2,4,12,.82), rgba(2,4,12,.55)); }
#response header { padding: 12px 18px 9px; flex: none; font: 12px/1.5 var(--mono); color: var(--dim); border-bottom: 1px solid rgba(255,255,255,.13); }
#response header strong { display: block; color: #7dffa8; font-size: 16px; }
#response header span { display: block; overflow-wrap: anywhere; }
#response .body { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 12px 18px 18px; font: 13px/1.45 var(--sans); overflow-wrap: break-word; }
/* the list scrolls: its last rows fade out, so none is ever seen cut through */
#response .body { -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 30px), transparent calc(100% - 2px)); mask-image: linear-gradient(to bottom, #000 calc(100% - 30px), transparent calc(100% - 2px)); }
#response .body::after { content: ''; display: block; height: 22px; }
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
#response .contact { display: flex; flex: none; flex-wrap: wrap; align-items: center; column-gap: 16px; margin: 0; padding: 10px 14px 0; border-top: 1px solid #252d45; }
#response .contact a { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; font-size: 14px; color: #edf1fa; text-underline-offset: .2em; }
#response .contact .mail { flex: 1 1 150px; padding: 0 10px; background: var(--ink); color: #04070f; border-radius: 6px; font-weight: 600; text-decoration: none; }
#response .actions { display: flex; flex: none; gap: 8px; margin: 0; padding: 8px 14px 10px; }
#response .actions > * { flex: 1 1 auto; justify-content: center; min-height: 40px; padding: 0 12px; font-size: 13px; white-space: nowrap; }
#response .actions button[aria-disabled="true"] { color: var(--faint); cursor: default; }
#response .actions em { margin-left: 6px; font: normal 10px var(--mono); text-transform: uppercase; }
#response.small header { padding: 6px 12px; font-size: 10px; line-height: 1.35; }
#response.small header strong { font-size: 13px; }
#response.small header span { display: inline; margin-right: 8px; }
#response.small .body { padding: 8px 12px; font-size: 12px; }
#response.small .body .name { font-size: 17px; }
#response.small .contact { padding: 6px 8px 0; column-gap: 10px; }
#response.small .contact a { min-height: 34px; font-size: 12.5px; }
#response.small .actions { padding: 6px 8px; gap: 6px; }
#response.narrow .actions > * { padding: 0 5px; font-size: 11.5px; }
#response.narrow .actions em { margin-left: 4px; font-size: 9px; }
#response.small .actions > * { min-height: 34px; padding: 0 8px; font-size: 12px; }
/* the CV page's sheet: same ground, line, type and place */
#response { background: #0b1020; border: 1px solid #252d45; border-radius: 10px; font-family: CvText, var(--sans); }
/* the screen shows the status line alone; the headers stay in the response and in the capture */
#response header span, #response.small header span { display: none; }
#response header { padding: 14px 26px 12px; font: 12px/1.5 CvMono, var(--mono); color: #a9b3c7; border-bottom-color: #252d45; }
#response header strong { font: 400 20px CvMono, var(--mono); color: #edf1fa; margin-bottom: 4px; }
#response header strong b { font-weight: 400; color: #7dffa8; }
#response .body { padding: 18px 26px; color: #edf1fa; font-family: CvText, var(--sans); }
#response .body .name { font: 700 clamp(40px, min(4.4vw, 8.6vh), 84px)/.96 CvHead, var(--sans); letter-spacing: -.028em; text-wrap: balance; }
#response .body .role { font-size: clamp(19px, 1.5vw, 26px); margin-top: 16px; }
#response.below header { padding: 8px 16px; font-size: 12px; }
#response.below .body { padding: 10px 16px; }
#response.below .body .name { font-size: clamp(30px, 9.4vw, 54px); letter-spacing: -.02em; }
#response.below .body .role { font-size: 17px; margin-top: 4px; }
@media (max-width: 640px) {
  #arrival .tag { font-size: 11px; }
  #arrival .tag small { font-size: 9px; }
  /* two short lines find room next to their year where one long one would not */
  #arrival .knot { font-size: 10px; padding: 1px 5px; white-space: normal; width: max-content; max-width: 15ch; }
  #arrival .root { font-size: 13.5px; }
  #response.below header { padding-top: 5px; padding-bottom: 5px; font-size: 9.5px; }
  #arrival .cause { font-size: 11.5px; }
}
@media (max-width: 380px) {
  #arrival .knot { font-size: 9.5px; max-width: 13ch; }
}
@media (max-height: 560px) {
  #arrival .tag { font-size: 11.5px; }
  #arrival .root { font-size: 12.5px; }
  #arrival .way { font-size: 28px; }
  #arrival .way small { font-size: 12px; }
  #arrival .knot { font-size: 10px; padding: 0 4px; }
  #response.small header { font-size: 9.5px; line-height: 1.3; padding-top: 4px; padding-bottom: 4px; }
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
    // the CV page on a phone: bar 46, route 36% of the height (30% on short phones), sheet below
    const y = 46 + Math.round(Math.max(height <= 700 ? 170 : 230, height * (height <= 700 ? 0.3 : 0.36))) + 4;
    return { x: 10, y, w: width - 20, h: height - y - 58, side: 'below', small: width < 640 };
  }
  if (height <= 560) return { x: 8, y: top, w: Math.round(width * 0.52), h: bottom - top, side: 'left', small: true };
  // the rectangle of the CV page's sheet, so that one turns into the other
  const w = Math.round(Math.min(580, Math.max(400, width * 0.334)));
  return { x: 18, y: 52, w, h: height - 52 - 68, side: 'left', small: height < 660 };
}

export function createSheet({ data, history, seen }) {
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
  see.href = './';
  see.style.cssText = 'display:inline-flex;align-items:center;background:none;color:var(--ink);border:1px solid var(--faint);border-radius:6px;font-weight:400;text-decoration:none';
  const get = el('button');
  const again = el('button');
  for (const b of [get, again]) {
    b.type = 'button';
    b.style.cssText = 'display:inline-flex;align-items:center;border:1px solid var(--faint);border-radius:6px';
  }
  if (!READY) get.setAttribute('aria-disabled', 'true');
  let lang = null;
  get.addEventListener('click', () => downloadCapture({ lang, data, history: history(), seen: seen() }));
  // the engine's own replay control does the going back
  again.addEventListener('click', () => document.getElementById('btn-again')?.click());
  actions.append(see, get, again);
  // how to reach him: always in sight, ahead of the three buttons
  const contact = el('p', 'contact');
  const reach = [['mail', `mailto:${data.meta.email}`, data.meta.email], ['', data.meta.linkedin, 'LinkedIn'], ['', data.meta.github, 'GitHub']];
  contact.append(...reach.map(([cls, href, text]) => {
    const a = el('a', cls, text);
    a.href = href;
    // a new tab, so that the end of the journey is still here on the way back
    if (!cls) Object.assign(a, { target: '_blank', rel: 'me noopener' });
    return a;
  }));
  const plain = new Set([data.meta.email, data.meta.linkedin, data.meta.github]);
  const edge = el('i', 'edge');
  const cause = el('p', 'cause');
  response.append(header, body, contact, actions, edge);
  const tether = el('i', 'tether');
  const rootLine = el('p', 'tag root');
  root.append(tags, tether, rootLine, response, cause);
  document.head.append(style);
  document.body.insertBefore(root, document.getElementById('hex'));
  show(response, 0);
  show(rootLine, 0);
  show(tether, 0);
  show(cause, 0);

  function write(next) {
    if (next === lang) return;
    lang = next;
    const t = TEXT[lang];
    const answer = httpResponse(data, lang);
    see.href = lang === 'es' ? 'es/' : './';
    const status = el('strong', null, answer.status.replace(/ 200 OK$/, ' '));
    status.append(el('b', null, '200 OK'));
    header.replaceChildren(status, ...answer.headers.map(([k, v]) => el('span', null, `${k}: ${v}`)));
    body.replaceChildren(...answer.lines.filter(([kind, text]) => kind !== 'meta' || !plain.has(text)).map(([kind, text]) => el('p', kind, text)));
    body.scrollTop = 0;
    body.setAttribute('aria-label', t.label);
    see.textContent = t.see;
    again.textContent = t.again;
    rootLine.textContent = t.root;
    cause.textContent = t.root;
    shortened = null;
  }

  // on a narrow sheet the three things to do stay on one row
  let shortened = null;
  function download(narrow) {
    if (narrow === shortened) return;
    shortened = narrow;
    get.replaceChildren(document.createTextNode(narrow ? 'jose.pcap' : TEXT[lang].get), ...(READY ? [] : [el('em', null, TEXT[lang].soon)]));
  }

  const pool = new Map();
  const tag = (key, cls) => {
    let entry = pool.get(key);
    if (!entry) {
      entry = { node: el('p'), lead: el('i', 'lead') };
      pool.set(key, entry);
      tags.append(entry.lead, entry.node);
    }
    entry.node.className = `tag ${cls}`;
    return entry;
  };
  const hideTag = (entry) => { show(entry.node, 0); show(entry.lead, 0); };

  // a straight stroke from a to b
  const stroke = (node, a, b) => {
    node.style.width = `${Math.hypot(b.x - a.x, b.y - a.y).toFixed(1)}px`;
    node.style.transform = `translate(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px) rotate(${Math.atan2(b.y - a.y, b.x - a.x).toFixed(4)}rad)`;
  };

  // The panel: first a thread of light runs from the end of the line, then the response
  // grows from where it lands.
  function panel({ unfold, fade, room, end, strip }) {
    const rect = sheetRect(room);
    const below = rect.side === 'below';
    for (const [name, on] of [['small', rect.small], ['below', below], ['left', !below], ['narrow', rect.w < 420]]) response.classList.toggle(name, on);
    // under the card on tall screens, never on top of it: the card gives up that much height
    cause.style.display = below ? 'block' : 'none';
    Object.assign(cause.style, { left: `${rect.x}px`, width: `${rect.w}px` });
    const h = below ? rect.h - cause.offsetHeight - 4 : rect.h;
    cause.style.top = `${rect.y + h + 4}px`;
    Object.assign(response.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${h}px` });
    edge.style.background = `linear-gradient(${below ? 'to right' : 'to bottom'}, ${ERA_COLORS.map((c) => `#${c}`).join()})`;
    edge.style.width = below ? '' : '2px';
    download(rect.w < 420);
    const foot = below
      ? { x: clamp(end?.x ?? rect.x + rect.w / 2, rect.x + 24, rect.x + rect.w - 24), y: rect.y }
      : { x: rect.x + rect.w, y: clamp(end?.y ?? rect.y + rect.h / 2, rect.y + 24, rect.y + rect.h - 24) };
    const grown = smooth(0.2, 1, unfold);
    response.style.transformOrigin = `${(foot.x - rect.x).toFixed(1)}px ${(foot.y - rect.y).toFixed(1)}px`;
    response.style.transform = grown >= 1 ? 'none' : `scale(${(0.03 + 0.97 * grown).toFixed(4)})`;
    show(response, smooth(0.2, 0.34, unfold) * fade);
    show(cause, below ? smooth(0.85, 1, unfold) * fade : 0);
    const reach = smooth(0, 0.22, unfold);
    if (end) stroke(tether, end, { x: end.x + (foot.x - end.x) * reach, y: end.y + (foot.y - end.y) * reach });
    // once the panel is out the thread stays, quieter
    show(tether, end ? smooth(0, 0.05, unfold) * (1 - 0.5 * smooth(0.85, 1, unfold)) * fade : 0);
    return grown > 0 ? rect : null;
  }

  return {
    // unfold: 0..1 of the sheet; end: where the line ends on screen; strip: the room left at
    // the top for the closing sentence; labels: [{ key, cls, title, sub, color, x, y, opacity,
    // required }], the most important first; cause: { opacity, x, width }
    update({ lang: next, unfold, fade = 1, room, hinting, end, cause: closing, card, labels }) {
      write(next);
      const rect = panel({ unfold, fade, room, end });

      const blocked = [];
      if (rect) blocked.push(rect);
      if (hinting) blocked.push({ x: room.width / 2 - 150, y: room.bottom - 48, w: 300, h: 48 });
      if (card) blocked.push(card);
      rootLine.style.maxWidth = `${Math.floor(closing.width)}px`;
      if (closing.opacity >= 0.01) {
        const w = rootLine.offsetWidth, h = rootLine.offsetHeight;
        const box = { x: clamp(closing.x - w / 2, 6, room.width - w - 6), y: room.top, w, h };
        blocked.push(box);
        // whole pixels: text is rastered the same way however the frame was reached
        rootLine.style.transform = `translate(${Math.round(box.x)}px, ${Math.round(box.y)}px)`;
      }
      show(rootLine, closing.opacity);

      const seen = new Set();
      const shown = [];
      for (const label of labels) {
        const entry = tag(label.key, label.cls);
        seen.add(entry);
        const key = `${label.title}|${label.sub ?? ''}`;
        if (entry.node.dataset.text !== key) {
          entry.node.dataset.text = key;
          entry.node.replaceChildren(document.createTextNode(label.title), ...(label.sub ? [el('small', null, label.sub)] : []));
        }
        entry.node.style.color = label.color;
        if (label.opacity < 0.01) { hideTag(entry); continue; }
        const size = () => ({ w: entry.node.offsetWidth, h: entry.node.offsetHeight });
        const item = { ...label, entry, ...size() };
        if (label.beside) {
          entry.node.classList.add('one');
          item.other = size();
          entry.node.classList.remove('one');
        }
        shown.push(item);
      }
      const places = place(shown, blocked, { x0: 4, y0: room.top, x1: room.width - 4, y1: room.bottom });
      shown.forEach(({ entry, x, y, w, h, opacity, color }, i) => {
        const at = places[i];
        if (!at) { hideTag(entry); return; }
        if (at.turned) { entry.node.classList.add('one'); ({ offsetWidth: w, offsetHeight: h } = entry.node); }
        entry.node.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
        show(entry.node, opacity);
        // one that had to move away is tied back to what it names
        if (at.away > 14) {
          entry.lead.style.background = color;
          stroke(entry.lead, { x, y }, { x: clamp(x, at.x, at.x + w), y: clamp(y, at.y, at.y + h) });
          show(entry.lead, opacity * 0.55);
        } else show(entry.lead, 0);
      });
      for (const entry of pool.values()) if (!seen.has(entry)) hideTag(entry);
    },
    hide() { show(response, 0); show(cause, 0); show(rootLine, 0); show(tether, 0); for (const entry of pool.values()) hideTag(entry); },
    dispose() { root.remove(); style.remove(); },
  };
}
