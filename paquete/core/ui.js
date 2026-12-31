// Everything written on top of the picture. Visibility derives from the current time, so
// a frozen instant always shows the same words.
import { STRINGS, stageCard } from './i18n.js';
import { STAGES, TOTAL, OUT, IN } from './timeline.js';
import { hex, hexdump } from './packet.js';
import { layerColor } from './cube.js';
import { smooth } from './math.js';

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

  function setLanguage(next, soundOn) {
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
    setSound(soundOn);
    cardKey = hexKey = finaleKey = labelKey = '';
  }

  function setSound(soundOn) {
    const s = say();
    $('btn-sound').setAttribute('aria-pressed', String(soundOn));
    $('btn-sound').setAttribute('aria-label', soundOn ? s.soundOn : s.soundOff);
    $('sound-label').textContent = s.sound;
  }

  function card(i) {
    const key = `${lang}:${i}`;
    if (key === cardKey) return !!$('card').childElementCount;
    cardKey = key;
    const c = stageCard(data, STAGES[i], lang);
    $('card').replaceChildren();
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
    $('finale-note').textContent = s.recreation;
  }

  function hexView(packet) {
    const width = innerWidth < 600 ? 8 : 16;
    const key = `${lang}:${width}:${packet.encoding}:${packet.bytes.join()}`;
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
        const cell = el('i', '', hex(b));
        cell.style.color = colorAt(line.offset + k);
        bytes.append(cell);
      });
      // The text column is the ASCII reading of each byte, as in any hex dump, whatever the encoding.
      row.append(bytes, el('em', '', line.text));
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
    panes.forEach((p, i) => {
      const node = box.children[i];
      if (!node) return;
      const portrait = innerHeight > innerWidth;
      const [cx, cy, cz] = p.centre.map((v) => v * open);
      const [x, y] = project([portrait ? cx - p.w / 2 : cx, cy + p.h / 2, cz]);
      node.style.transform = portrait ? `translate(${x}px, ${y - 4}px) translate(0, -100%)` : `translate(${x}px, ${y - 10}px) translate(-50%, -100%)`;
    });
  }

  // When each block of words is on screen (v), and when room is held for it (k).
  // Room is made before the words appear and given back after they have gone.
  function timing(at, failed) {
    const { t, i, u, dur } = at;
    // The last stage keeps its second half for the response, so its card comes early.
    const last = i === STAGES.length - 1;
    const from = i === 0 ? 10 : last ? IN + 1 : Math.max(IN + 1.6, dur * 0.4);
    const until = last ? 7.8 : dur - OUT + 1.4;
    const has = !failed && card(i);
    return {
      intro: { v: 1 - smooth(6.2, 7.4, t), k: 1 - smooth(7.4, 8.8, t) },
      card: {
        v: has ? smooth(from, from + 0.8, u) * (1 - smooth(until - 0.6, until, u)) : 0,
        k: has ? smooth(from - 1, from, u) * (1 - smooth(until, until + 0.9, u)) : 0,
      },
    };
  }

  const boxOf = (node) => ({ x: node.offsetLeft, y: node.offsetTop, w: node.offsetWidth, h: node.offsetHeight });

  // The words that need room at this instant, as { k, box, centred }, and the usable height.
  function reserved(at, { failed, unfold }) {
    const when = timing(at, failed);
    const top = $('btn-cv').getBoundingClientRect().bottom + 8;
    const bottom = $('route').getBoundingClientRect().top - 6;
    let words = null;
    if (unfold > 0) {
      finale();
      const node = $('finale');
      const box = boxOf(node);
      box.x -= box.w / 2; // centred with a CSS translate
      words = { k: smooth(0, 0.5, unfold), box, centred: true, id: 'finale' };
    } else if (when.intro.k > 0) {
      const box = boxOf($('intro'));
      box.x -= box.w / 2;
      words = { k: when.intro.k, box, centred: true, id: 'intro' };
    } else if (when.card.k > 0) {
      words = { k: when.card.k, box: boxOf($('card')), centred: false, id: 'card' };
    }
    return { top, bottom, words };
  }

  return {
    reserved,
    setLanguage,
    setSound,
    hexOpen: (open) => {
      $('hex').hidden = !open;
      document.body.classList.toggle('hex-open', open);
      $('btn-hex').setAttribute('aria-pressed', String(open));
    },
    update({ at, packet, panes, open, unfold, action, decision, failed, project, reveal, heading }) {
      const { t, i, u, dur } = at;
      const stage = STAGES[heading];
      $('where-year').textContent = String(stage.year);
      $('where-place').textContent = stage.place;

      const when = timing(at, failed);
      const intro = when.intro.v;
      show($('intro'), intro);
      show($('card'), when.card.v);
      $('card').style.transform = `translateY(${((1 - when.card.v) * 14).toFixed(1)}px)`;

      let hint = 0;
      if (action && !decision && !failed) {
        hint = smooth(action.from, action.from + 0.6, u) * (1 - smooth(action.auto - 0.3, action.auto, u));
        $('hint').textContent = say()[`${action.hint}Hint${touch ? 'Touch' : ''}`] ?? '';
      }
      show($('hint'), hint * (1 - intro));

      finale();
      const unfolded = smooth(0.4, 1, unfold);
      show($('finale'), unfolded);
      $('finale').style.transform = `translateY(${((1 - unfolded) * 40).toFixed(1)}px)`;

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
        STAGES.forEach((s, k) => {
          const [x, y] = project(k);
          marks.children[k].style.transform = `translate(${x}px, ${y}px) translate(-50%, ${k % 2 ? '14px' : '-30px'})`;
        });
      }
    },
  };
}

