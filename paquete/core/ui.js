// Everything written on top of the picture. Visibility derives from the current time, so
// a frozen instant always shows the same words.
import { STRINGS, stageCard } from './i18n.js';
import { STAGES, TOTAL, OUT, IN } from './timeline.js';
import { hex, hexdump } from './packet.js';
import { layerColor } from './cube.js';
import { smooth } from './math.js';

// When each stage's card comes in (seconds into the stage).
export const CARD_FROM = [12, 11.2, 11.4, 11.6, 12.1, 15.4, 8, 2.8, 7, 2.6];
// Stages whose card leaves when the scene says; in the others it stays until the world changes.
// One that lasts longer than its stage stays on while the next world lands. Each is read in
// full for four seconds at least.
const CARD_UNTIL = { 0: 17.6, 1: 17.1, 2: 16.8, 3: 17.2, 4: 17, 5: 21, 7: 10 };
// Seconds a card takes to come and to go, where it is not the usual.
const CARD_FADE = { 4: 0.4, 6: 0.4 };

const $ = (id) => document.getElementById(id);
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

// Which card is due `u` seconds into stage `i`, and how far it has come: v seen, k with
// room held for it. One still on from the stage before keeps its own clock.
export function cardAt(i, u, moved) {
  const before = STAGES[i - 1]?.dur;
  if (CARD_UNTIL[i - 1] > before && u < CARD_UNTIL[i - 1] + 0.9 - before) {
    i -= 1;
    u += before;
    moved = undefined;
  }
  // The last stage keeps its second half for the response, so its card comes early.
  const from = moved?.[0] ?? CARD_FROM[i];
  const until = moved?.[1] ?? (i === STAGES.length - 1 ? 7.8 : CARD_UNTIL[i] ?? STAGES[i].dur - OUT + 1.4);
  const fade = CARD_FADE[i];
  return {
    i,
    v: smooth(from, from + (fade ?? 0.8), u) * (1 - smooth(until - (fade ?? 0.6), until, u)),
    k: smooth(from - 1, from, u) * (1 - smooth(until, until + 0.9, u)),
  };
}

export function createUI({ data, on, touch }) {
  let lang = 'en';
  let cardKey = '';
  let hexKey = '';
  let finaleKey = '';
  let labelKey = '';
  const ticks = [];

  $('btn-cv').addEventListener('click', (e) => e.stopPropagation());
  $('btn-hex').addEventListener('click', () => on.hex());
  $('btn-sound').addEventListener('click', () => on.sound());
  // what to do while the browser holds the sound back, under its button
  const wait = el('span');
  wait.id = 'sound-wait';
  wait.setAttribute('role', 'status');
  $('btn-sound').parentNode.append(wait);
  $('btn-lang').addEventListener('click', () => on.lang());
  $('btn-again').addEventListener('click', () => on.replay());
  STAGES.forEach((stage, i) => {
    const b = el('button', 'tick');
    b.type = 'button';
    b.append(el('i'), el('span', '', String(stage.year)));
    b.addEventListener('click', () => on.jump(i));
    $('route').append(b);
    ticks.push(b);
  });

  // A button clicked with the mouse gives the keyboard back to the journey.
  document.addEventListener('click', (e) => { if (e.detail > 0) e.target.closest?.('button')?.blur(); });

  const say = () => STRINGS[lang];

  // The wheel used to move through time: whenever it turns, or while the picture is closer,
  // say what it does now and how to move, with the way back to the author's framing.
  let shownZoom = '';
  $('zoom-reset').addEventListener('click', () => on.unzoom());
  function zoomShow(z, recent, waits) {
    const close = z > 1.01;
    // a phone held upright: a narrow tab on the edge, clear of what is pinned over the scene
    const narrow = innerWidth < 600 && innerHeight > innerWidth;
    const key = `${lang}:${close ? z.toFixed(1) : ''}:${recent}:${narrow}:${waits}`;
    if (key === shownZoom) return;
    shownZoom = key;
    const s = say();
    $('zoom').hidden = !close && !recent;
    $('zoom').classList.toggle('edge', close && narrow);
    const times = z.toFixed(1).replace('.', lang === 'es' ? ',' : '.');
    // the words while the wheel is being used; after that, only how close and the way back
    $('zoom-text').textContent = close ? `${times}×${recent && !narrow ? ` · ${touch ? s.zoomMoveTouch : s.zoomMove}` : ''}` : waits ? s.zoomWaits : touch ? s.zoomWhatTouch : s.zoomWhat;
    $('zoom-reset').hidden = !close;
    $('zoom-reset').textContent = narrow ? '↺' : s.zoomReset;
    $('zoom-reset').setAttribute('aria-label', s.zoomReset);
  }

  function setLanguage(next, sound) {
    lang = next;
    const s = say();
    document.documentElement.lang = lang;
    document.title = s.title;
    $('btn-cv').textContent = s.cv;
    $('btn-hex').textContent = s.hex;
    $('btn-lang').textContent = lang === 'es' ? 'EN' : 'ES';
    $('btn-lang').lang = lang === 'es' ? 'en' : 'es';
    $('intro-you').textContent = s.you;
    $('intro-move').textContent = touch ? s.moveTouch : s.move;
    $('intro-note').textContent = s.recreation;
    $('hex-title').textContent = s.hexTitle;
    $('route').setAttribute('aria-label', s.route);
    ticks.forEach((b, i) => b.setAttribute('aria-label', `${s.stage} ${i + 1}: ${STAGES[i].year} ${STAGES[i].place}`));
    setSound(sound);
    cardKey = hexKey = finaleKey = labelKey = '';
  }

  // state: 'on', 'off' or 'waiting'
  function setSound(state) {
    const s = say();
    const waiting = state === 'waiting';
    $('btn-sound').setAttribute('aria-pressed', waiting ? 'mixed' : String(state === 'on'));
    $('btn-sound').setAttribute('aria-label', { on: s.soundOn, off: s.soundOff, waiting: s.soundWaits }[state]);
    $('btn-sound').dataset.state = state;
    $('sound-label').textContent = s.sound;
    wait.textContent = waiting ? s.soundTap : '';
    wait.classList.toggle('due', waiting);
  }

  function card(i) {
    const key = `${lang}:${i}`;
    if (key === cardKey) return !!$('card').childElementCount;
    cardKey = key;
    const c = stageCard(data, STAGES[i], lang);
    $('card').replaceChildren();
    $('card').dataset.stage = i + 1;
    if (!c) return false;
    const tags = el('ul', 'stack');
    c.stack.forEach((t) => tags.append(el('li', '', t)));
    $('card').append(el('p', 'card-when', `${c.company} · ${c.period}`), el('h2', '', c.title), el('p', 'card-text', c.text), tags);
    return true;
  }

  function finale() {
    if (finaleKey === lang) return;
    finaleKey = lang;
    const s = say();
    $('finale-status').textContent = 'HTTP/1.1 200 OK';
    $('finale-sub').textContent = s.answer;
    $('finale-name').textContent = data?.meta?.name ?? '';
    $('finale-role').textContent = data?.meta?.role?.[lang] ?? '';
    $('finale-jobs').replaceChildren(...(data?.experience ?? []).map((job) => {
      const li = el('li');
      const what = el('span', 't');
      what.append(el('strong', '', job.company.replace(/\s*\(.*\)$/, '')), el('span', 'what-title', ` · ${job.title[lang]}`));
      li.append(el('span', 'y', job.start.slice(0, 4)), what);
      return li;
    }));
    $('btn-see').textContent = s.seeCv;
    $('btn-again').textContent = s.again;
  }

  function hexView(packet) {
    const width = innerWidth < 600 ? 8 : 16;
    const key = `${lang}:${width}:${packet.encoding}:${packet.bytes.join()}:${packet.unknown ?? ''}`;
    if (key === hexKey) return;
    hexKey = key;
    const colorAt = (i) => layerColor(packet, packet.layers.findIndex((l) => i >= l.start && i < l.start + l.length));
    const legend = packet.layers.map((l, i) => {
      const item = el('li', '', `${l.name} · ${l.length}`);
      item.style.color = layerColor(packet, i);
      return item;
    });
    $('hex-legend').replaceChildren(...legend);
    $('hex-note').textContent = `${packet.bytes.length} bytes · ${packet.note[lang]}`;
    $('hex-rows').replaceChildren(...hexdump(packet, width).map((line) => {
      const row = el('div');
      row.append(el('b', '', line.offset.toString(16).padStart(4, '0')));
      const bytes = el('span');
      line.bytes.forEach((b, k) => {
        // a byte not decided yet (a port still to be chosen) is shown as such
        const cell = el('i', '', packet.unknown?.includes(line.offset + k) ? '??' : hex(b));
        cell.style.color = colorAt(line.offset + k);
        bytes.append(cell);
      });
      // The text column is the ASCII reading of each byte, as in any hex dump, whatever the encoding.
      const text = Array.from(line.text, (c, k) => (packet.unknown?.includes(line.offset + k) ? '?' : c)).join('');
      row.append(bytes, el('em', '', text));
      return row;
    }));
  }

  function labels(packet, panes, open, project) {
    const key = `${packet.encoding}:${packet.bytes.length}:${panes.length}`;
    const box = $('labels');
    if (key !== labelKey) {
      labelKey = key;
      box.replaceChildren(...packet.layers.map((l, i) => {
        const n = el('div', 'label');
        n.style.color = layerColor(packet, i);
        n.append(el('strong', '', l.name), el('span', '', `${l.length} B`));
        return n;
      }));
    }
    show(box, open > 0.7 ? (open - 0.7) / 0.3 : 0);
    if (open <= 0.7) return;
    const portrait = innerHeight > innerWidth;
    const footer = $('route').getBoundingClientRect().top - 4;
    panes.forEach((p) => {
      const node = box.children[p.index];
      if (!node) return;
      const [cx, cy, cz] = p.centre.map((v) => v * open);
      // the body's name hangs under the cube; each header's sits on its own pane
      const [x, y] = p.body ? project([0, -1.55, 0]) : project([portrait ? cx - p.w / 2 : cx, cy + p.h / 2, cz]);
      const align = p.body ? 'translate(-50%, 0)' : portrait ? 'translate(0, -100%)' : 'translate(-50%, -100%)';
      const top = p.body ? Math.min(y + 6, footer - node.offsetHeight) : y - 6;
      node.style.transform = `translate(${x}px, ${top}px) ${align}`;
    });
  }

  // Year labels on the final line: above or below their ring, never on top of one another.
  function placeMarks(marks, project) {
    const placed = [];
    STAGES.forEach((s, k) => {
      const [x, y] = project(k);
      const node = marks.children[k];
      const w = node.offsetWidth, h = node.offsetHeight;
      const tries = [[-w / 2, k % 2 ? 12 : -12 - h], [-w / 2, k % 2 ? -12 - h : 12], [14, -h / 2], [-14 - w, -h / 2]];
      const free = tries.map(([dx, dy]) => ({ x: x + dx, y: y + dy, w, h }))
        .find((a) => placed.every((b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y));
      node.style.visibility = free ? '' : 'hidden';
      if (!free) return;
      placed.push(free);
      node.style.transform = `translate(${free.x.toFixed(1)}px, ${free.y.toFixed(1)}px)`;
    });
  }

  // When each block of words is on screen (v), and when room is held for it (k).
  // Room is made before the words appear and given back after they have gone.
  function timing(at, failed) {
    const { t } = at;
    // a scene may move its card with what happens in it (frame.card = [from, until])
    const when = cardAt(at.i, at.u, at.card);
    const has = !failed && card(when.i);
    return {
      // the headline and its line go first; the controls and the notice stay on as a strip
      intro: { v: 1 - smooth(2.8, 3.5, t), k: 1 - smooth(3.5, 4.5, t), strip: 1 - smooth(4.8, 5.4, t) },
      card: { v: has ? when.v : 0, k: has ? when.k : 0 },
    };
  }

  const boxOf = (node) => ({ x: node.offsetLeft, y: node.offsetTop, w: node.offsetWidth, h: node.offsetHeight });

  // The one-line hint: how visible it is (v) and whether room is held for it (k).
  function hintAt(at, { action, decision, failed }) {
    if (!action?.hint || failed || (decision && !action.again?.(decision, at.u))) return { v: 0, k: 0 };
    const start = action.hintFrom ?? action.from;
    const card = at.card?.[0] ?? CARD_FROM[at.i];
    // a hint that is not acted on goes away before the card or the next world; it does not nag
    const next = card > start ? card - 1.1 : at.dur - OUT - 0.2;
    const end = Math.min(action.auto, start + 4.6, next);
    const clear = 1 - timing(at, false).intro.strip;
    $('hint').classList.toggle('high', !!action.high);
    $('hint').classList.toggle('aside', !!action.aside);
    $('hint').textContent = say()[`${action.hint}Hint${touch ? 'Touch' : ''}`] ?? '';
    return {
      v: smooth(start, start + 0.6, at.u) * (1 - smooth(end - 0.3, end, at.u)) * clear,
      // action.still: the scene has left the hint its room, so the picture is not moved for it
      k: action.still ? 0 : smooth(start - 0.8, start, at.u) * (1 - smooth(end, end + 0.8, at.u)),
    };
  }

  const clean = new URLSearchParams(location.search).has('clean');
  if (clean) {
    const only = document.createElement('style');
    only.textContent = 'body > :not(#stage):not(#boot):not(script) { visibility: hidden !important; } body > :not(#stage) * { visibility: hidden !important; }';
    document.head.append(only);
  }

  // The words that need room at this instant, as { k, box, centred }, and the usable height.
  function reserved(at, { failed, unfold, hint }) {
    // clean mode, for rendering: no words, and the picture uses the whole frame
    if (clean) return { top: 0, bottom: innerHeight, words: null };
    const root = document.documentElement.style;
    const header = $('btn-cv').getBoundingClientRect().bottom;
    const route = $('route').getBoundingClientRect().top;
    root.setProperty('--head', `${Math.ceil(header + 8)}px`);
    root.setProperty('--foot', `${Math.ceil(innerHeight - route + 6)}px`);
    const when = timing(at, failed);
    const top = header + 8;
    const bottom = route - 6;
    let words = null;
    if (unfold > 0) {
      finale();
      const node = $('finale');
      const box = boxOf(node);
      const centred = getComputedStyle(node).translate !== 'none';
      if (centred) box.x -= box.w / 2; // centred with a CSS translate
      words = { k: smooth(0, 0.5, unfold), box, centred, id: 'finale' };
    } else if (when.intro.k > 0) {
      const box = boxOf($('intro'));
      box.x -= box.w / 2;
      words = { k: when.intro.k, box, centred: true, id: 'intro' };
    } else if (when.card.k > 0) {
      words = { k: when.card.k, box: boxOf($('card')), centred: false, id: 'card' };
    } else if (hint.k > 0) {
      const box = boxOf($('hint'));
      box.x -= box.w / 2;
      words = { k: hint.k, box, centred: true, id: 'hint' };
    }
    return { top, bottom, words };
  }

  return {
    reserved,
    zoomShow,
    // the card's words are set down again: after a turn the browser kept them drawn as before
    resized: () => $('card').replaceChildren(...$('card').childNodes),
    hintAt,
    setLanguage,
    setSound,
    hexOpen: (open) => {
      const was = !$('hex').hidden;
      $('hex').hidden = !open;
      // the panel takes the keyboard so it can be scrolled, and gives it back when closed
      if (open && !was) $('hex').focus({ preventScroll: true });
      document.body.classList.toggle('hex-open', open);
      $('btn-hex').setAttribute('aria-pressed', String(open));
    },
    update({ at, packet, panes, open, unfold, action, decision, failed, project, reveal, heading }) {
      const { t, i, u, dur } = at;
      const stage = STAGES[heading];
      $('where-year').textContent = String(stage.year);
      // "CV" goes back to the job of the era being looked at
      const job = data?.experience.find((j) => j.start.startsWith(String(stage.year)));
      const cv = `./${lang === 'es' ? 'es/' : ''}#${job?.id ?? 'root'}`;
      if ($('btn-cv').getAttribute('href') !== cv) $('btn-cv').setAttribute('href', cv);
      $('btn-see').setAttribute('href', cv.split('#')[0]);
      $('where-place').textContent = stage.place;

      const when = timing(at, failed);
      const { v, strip } = when.intro;
      show($('intro'), strip);
      for (const node of [$('intro').querySelector('h1'), $('intro-you')]) node.style.opacity = v;
      $('intro').classList.toggle('strip', v < 0.01);
      show($('card'), when.card.v);
      $('card').style.transform = `translateX(${((when.card.v - 1) * 7).toFixed(1)}px)`;

      const hinted = hintAt(at, { action, decision, failed }).v;
      show($('hint'), hinted);
      // one hint at a time
      wait.classList.toggle('aside', hinted > 0);

      finale();
      const unfolded = smooth(0.4, 1, unfold);
      show($('finale'), unfolded);
      // it unfolds upwards from its lower edge
      $('finale').style.clipPath = unfolded < 1 ? `inset(${((1 - unfolded) * 100).toFixed(1)}% 0 0 0)` : 'none';

      ticks.forEach((b, k) => {
        b.classList.toggle('on', k === heading);
        b.classList.toggle('past', k < heading);
        if (k === heading) b.setAttribute('aria-current', 'step');
        else b.removeAttribute('aria-current');
      });
      $('progress').style.transform = `scaleX(${(t / TOTAL).toFixed(4)})`;

      if (!$('hex').hidden) hexView(packet);
      labels(packet, panes, open, project);

      // Where each era sits on the line, once it can all be seen.
      const marks = $('marks');
      const markOpacity = smooth(0.75, 1, reveal) * (1 - unfold * (innerHeight > innerWidth ? 1 : 0.75));
      show(marks, markOpacity);
      if (markOpacity > 0) {
        if (!marks.childElementCount) marks.append(...STAGES.map((s) => el('span', '', String(s.year))));
        placeMarks(marks, project);
      }
    },
  };
}

