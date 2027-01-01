// Everything here is an addition: the page reads, links and prints without it.
'use strict';
(() => {
  const body = document.body;
  document.documentElement.classList.add('js');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 760px)');
  const saving = () => !!navigator.connection?.saveData;
  // Each fragment runs once, forwards, and holds its last frame:
  // [first instant, last instant, seconds] (see render/clips.mjs)
  const CLOCK = { route: [177.5, 180, 5], arrival: [171.6, 174.2, 6], fleet: [153.8, 156, 6], city: [130.5, 132, 6], redhat: [113.5, 114, 6],
    monolith: [97.8, 97.8, 6], atos: [80, 82.2, 5], ambar: [55.2, 57, 5], ibm: [29.3, 29.9, 5], mail: [42.6, 44.4, 5], tape: [2.4, 3.5, 5] };
  const LAMPS = ['city', 'ambar'];
  const AV1 = 'video/mp4; codecs="av01.0.08M.08"';
  const H264 = 'video/mp4; codecs="avc1.640028"';

  // ---------- fragments: only what is in view, and only one at a time ----------
  const figures = [...document.querySelectorAll('[data-clip]')];
  const button = document.getElementById('motion');
  const can = document.createElement('video').canPlayType;
  const supported = !!(can && (document.createElement('video').canPlayType(AV1) || document.createElement('video').canPlayType(H264)));
  const KEEP = 'cv-paused';
  let paused = false;
  try { paused = localStorage.getItem(KEEP) === '1'; } catch { /* private mode */ }
  let playing = null;
  const allowed = () => supported && !still.matches && !saving();
  const shape = () => (phone.matches ? 'p' : 'd');

  function videoOf(figure) {
    let video = figure.querySelector('video');
    if (video && video.dataset.shape === shape()) return video;
    video?.remove();
    quiet(figure);
    video = document.createElement('video');
    Object.assign(video, { muted: true, playsInline: true, preload: 'auto', disablePictureInPicture: true });
    video.setAttribute('aria-hidden', 'true');
    video.setAttribute('tabindex', '-1');
    video.dataset.shape = shape();
    const name = `${body.dataset.media}/${figure.dataset.clip}-${shape()}`;
    for (const [src, type] of [[`${name}.av1.mp4`, AV1], [`${name}.mp4`, H264]]) {
      const source = document.createElement('source');
      Object.assign(source, { src, type });
      video.append(source);
    }
    // shown only once it has a picture: the poster stays underneath, so there is never a blank
    video.style.visibility = 'hidden';
    video.addEventListener('playing', () => { video.style.visibility = ''; });
    video.addEventListener('ended', () => { video.classList.add('held'); enliven(figure, video); });
    const picture = figure.querySelector('picture');
    picture.after(video);
    return video;
  }

  // A held scene goes on living. Its bright parts are copied once onto a canvas over it, and the
  // stylesheet runs a band of light across them; nothing in the picture moves back.
  function enliven(figure, source) {
    quiet(figure);
    if (!allowed() || paused) return;
    const w = source.videoWidth || source.naturalWidth;
    const h = source.videoHeight || source.naturalHeight;
    if (!w) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'life';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = Math.min(640, w);
    canvas.height = Math.round(h * canvas.width / w);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.drawImage(source, 0, 0, canvas.width, canvas.height);
    const image = g.getImageData(0, 0, canvas.width, canvas.height);
    const p = image.data;
    // "bright" is relative to the scene: its lightest tenth or so
    const count = new Uint32Array(256);
    for (let i = 0; i < p.length; i += 4) count[Math.max(p[i], p[i + 1], p[i + 2])]++;
    let floor = 255;
    for (let n = 0; floor > 90 && n < p.length / 4 * 0.1; floor--) n += count[floor];
    for (let i = 0; i < p.length; i += 4) {
      const v = Math.max(p[i], p[i + 1], p[i + 2]);
      p[i + 3] = v <= floor ? 0 : Math.min(255, (v - floor) * 255 / Math.max(24, 255 - floor) * 1.4);
      // (the tape is saturated already: only towards white can it be seen to light up)
      for (let k = 0; k < 3; k++) p[i + k] = Math.min(255, figure.dataset.kind === 'tape' ? p[i + k] * 0.4 + 165 : p[i + k] * 1.5 + 24);
    }
    g.putImageData(image, 0, 0);
    const lay = (node) => source.closest('picture')?.after(node) ?? source.after(node);
    if (!LAMPS.includes(figure.dataset.kind)) { lay(canvas); return; }
    // lamps: the small lights, shared out among three layers by where they are
    const CELL = 12;
    const layers = [0, 1, 2].map(() => {
      const layer = Object.assign(canvas.cloneNode(), { className: 'life lamps' });
      return [layer, layer.getContext('2d')];
    });
    for (let y = 0; y < canvas.height; y += CELL) {
      for (let x = 0; x < canvas.width; x += CELL) {
        let on = 0;
        for (let dy = y; dy < Math.min(y + CELL, canvas.height); dy++) {
          for (let dx = x; dx < Math.min(x + CELL, canvas.width); dx++) if (p[(dy * canvas.width + dx) * 4 + 3] > 60) on++;
        }
        // a large lit surface is not a lamp
        if (!on || on > CELL * CELL * 0.45) continue;
        const which = ((x / CELL * 7 + y / CELL * 13 + (x * y) / 97) | 0) % 3;
        layers[which][1].drawImage(canvas, x, y, CELL, CELL, x, y, CELL, CELL);
      }
    }
    // each goes right after the picture, so the last laid comes first: the three stay together
    for (const [layer] of layers) lay(layer);
  }
  const quiet = (figure) => { for (const n of figure?.querySelectorAll('.life') ?? []) n.remove(); };

  function seen(figure) {
    const r = figure.getBoundingClientRect();
    const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    return r.width && r.height ? h / Math.min(r.height, innerHeight) * (h / innerHeight) : 0;
  }

  function choose() {
    let best = null;
    let most = 0.12;
    if (allowed() && !paused && !document.hidden) {
      for (const f of figures) {
        const part = seen(f);
        if (part > most) { most = part; best = f; }
      }
    }
    if (best !== playing) {
      playing?.querySelector('video')?.pause();
      playing = best;
    }
    // Only the current video is fetched. One left behind stays while it can still be seen (its
    // last picture does not jump back to the first) and goes once it is out of sight.
    for (const video of document.querySelectorAll('[data-clip] video')) {
      const f = video.closest('[data-clip]');
      if (f !== best && (seen(f) === 0 || !whole(video))) { video.remove(); quiet(f); }
    }
    // the closing picture is a still: it lives from the moment it is seen
    const last = document.querySelector('.last');
    const img = last.querySelector('img');
    if (seen(last) === 0 || paused || !allowed()) quiet(last);
    else if (!last.querySelector('.life') && img.complete && img.naturalWidth) enliven(last, img);
    if (best) {
      const video = videoOf(best);
      if (video.paused && !video.ended) video.play().catch(() => {});
    }
  }
  const whole = (video) => video.buffered.length > 0 && video.buffered.end(video.buffered.length - 1) >= video.duration - 0.1;

  // The next two posters are asked for before they are needed, so no scene arrives black.
  const pictures = [...document.querySelectorAll('[data-clip]:not(.route), .last')];
  let ahead = false;
  function fetchAhead() {
    if (!ahead) return;
    const from = pictures.findIndex((f) => f.getBoundingClientRect().bottom > 0);
    if (from < 0) return;
    // the one on screen, if there is one, and the two that follow it (and the one just left)
    const shown = pictures[from].getBoundingClientRect().top < innerHeight / 2;
    for (const f of pictures.slice(Math.max(0, from - 1), from + (shown ? 3 : 2))) {
      f.classList.add('near');
      const img = f.querySelector('img');
      if (img.loading === 'lazy') img.loading = 'eager';
    }
  }
  // once the first screen is complete, or the moment the visitor moves, whichever comes first
  const start = () => { if (ahead) return; ahead = true; fetchAhead(); };
  for (const type of ['scroll', 'pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(type, start, { once: true, passive: true });
  addEventListener('load', () => setTimeout(start, 1200));

  function motion() {
    button.hidden = !allowed();
    button.textContent = paused ? body.dataset.play : body.dataset.pause;
    if (!allowed()) for (const v of document.querySelectorAll('[data-clip] video')) v.remove();
    if (!allowed() || paused) for (const n of document.querySelectorAll('.life')) n.remove();
    else for (const v of document.querySelectorAll('[data-clip] video.held')) enliven(v.closest('[data-clip]'), v);
    playing = null;
    choose();
  }
  button.addEventListener('click', () => {
    paused = !paused;
    try { localStorage.setItem(KEEP, paused ? '1' : '0'); } catch { /* private mode */ }
    for (const v of document.querySelectorAll('[data-clip] video')) v.pause();
    motion();
  });
  still.addEventListener('change', motion);
  phone.addEventListener('change', motion);
  addEventListener('visibilitychange', choose);

  // ---------- the change of era: the line crosses, the year turns, the scene opens ----------
  if ('IntersectionObserver' in window && !still.matches) {
    // what is already on screen when the page opens is simply there: only what arrives later moves
    let first = true;
    const arrive = new IntersectionObserver((all) => {
      for (const e of all) if (e.isIntersecting) e.target.classList.add(first ? 'there' : 'turn');
      first = false;
    }, { rootMargin: '0px 0px -10% 0px' });
    const gone = new IntersectionObserver((all) => {
      for (const e of all) if (!e.isIntersecting) e.target.classList.remove('turn', 'there');
    });
    for (const s of document.querySelectorAll('.job')) { arrive.observe(s); gone.observe(s); }
    body.classList.add('turns');
  }

  // ---------- where you are ----------
  const jobs = [...document.querySelectorAll('.job, .root')];
  const ticks = [...document.querySelectorAll('.ruler a')];
  const day = document.querySelector('.day');
  let here = null;
  let spot = null; // the part of the page being read, for the other language
  const parts = [...document.querySelectorAll('.job, .root, .day section, .last')];
  const stations = [...document.querySelectorAll('.stations a')];
  const trace = document.querySelector('.trace');
  // each year once in the order of the keyboard: the list on the sheet where it shows, else the map
  const once = () => { for (const a of stations) a.tabIndex = trace.offsetParent ? -1 : 0; };
  addEventListener('resize', once);
  once();
  function place() {
    const middle = innerHeight * 0.5;
    const now = jobs.find((s) => { const r = s.getBoundingClientRect(); return r.top <= middle && r.bottom > middle; });
    // the part whose top was passed last; of two side by side, the first
    let passed = -Infinity;
    spot = null;
    for (const s of parts) {
      const { top } = s.getBoundingClientRect();
      if (top <= innerHeight * 0.3 && top > passed + 1) { passed = top; spot = s.id || null; }
    }
    body.classList.toggle('past', scrollY > innerHeight * 0.6);
    // after 1986 comes daylight, which is not an era
    const id = now?.id ?? (day.getBoundingClientRect().top > middle ? ticks.at(-1).hash.slice(1) : null);
    if (id !== here) {
      here = id;
      for (const a of ticks) {
        if (a.hash === `#${id}`) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      }
    }
    for (const job of jobs) job.classList.toggle('here', job === now);
    const first = jobs[0].getBoundingClientRect().top;
    const last = jobs.at(-1).getBoundingClientRect().top;
    document.documentElement.style.setProperty('--at', Math.max(0, Math.min(1, (middle - first) / (last - first))).toFixed(4));
    rove();
  }

  // ---------- by keyboard, from anywhere: one stop on the ruler, and the arrows ----------
  const rulerLinks = [...document.querySelectorAll('.ruler a')]; // oldest first
  let held = null;
  function rove(link) {
    // not on the first screen, whose own list of years is already in the order
    const stop = link ?? held ?? (body.classList.contains('past') ? rulerLinks.find((a) => a.getAttribute('aria-current')) ?? rulerLinks.at(-1) : null);
    for (const a of rulerLinks) a.tabIndex = a === stop ? 0 : -1;
  }
  function jump(step) {
    const middle = innerHeight * 0.5;
    // the era on screen; above the first job, one before it; in daylight, one after the oldest
    let from = jobs.findIndex((s) => s.getBoundingClientRect().bottom > middle);
    if (from < 0) from = jobs.length;
    else if (jobs[from].getBoundingClientRect().top > middle) from -= step > 0 ? 1 : 0;
    const to = jobs[Math.max(0, Math.min(jobs.length - 1, from + step))];
    to.scrollIntoView({ behavior: still.matches ? 'instant' : 'smooth' });
    to.tabIndex = -1;
    to.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target.closest('input, textarea, select')) return;
    const on = rulerLinks.indexOf(event.target);
    if (on >= 0) {
      const to = { ArrowLeft: on - 1, ArrowRight: on + 1, Home: 0, End: rulerLinks.length - 1 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      held = rulerLinks[Math.max(0, Math.min(rulerLinks.length - 1, to))];
      rove(held);
      held.focus();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      // left is earlier, as on the ruler: further down the page
      event.preventDefault();
      jump(event.key === 'ArrowLeft' ? 1 : -1);
    }
  });
  document.querySelector('.ruler').addEventListener('focusout', (e) => { if (!e.currentTarget.contains(e.relatedTarget)) held = null; });

  let queued = false;
  const later = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; place(); choose(); fetchAhead(); });
  };
  addEventListener('scroll', later, { passive: true });
  addEventListener('resize', later);

  // The other language opens at the same job.
  const other = document.getElementById('lang');
  // Choosing it is said in the address, so that the page that opens writes the cookie again (also
  // in a new tab) before deciding anything.
  other.search = `?lang=${other.lang}`;
  other.addEventListener('click', () => { if (spot && scrollY > innerHeight / 2) other.hash = spot; });

  // ---------- into the journey, and back ----------
  const KEY = 'cv-left';
  const FRAME = 'cv-frame';
  const clipFigure = (link) => link.closest('figure') ?? link.closest('section')?.querySelector('figure');

  // The second the visitor is looking at, if the fragment is running.
  function instant(link, figure) {
    const video = figure?.querySelector('video');
    const clock = CLOCK[figure?.dataset.kind];
    // the door starts the story from the beginning
    if (link.dataset.at === '0' || !clock || !video || video.style.visibility) return null;
    const [from, to, length] = clock;
    return +(from + (to - from) * (1 - (1 - Math.min(1, video.currentTime / length)) ** 1.6)).toFixed(1);
  }

  // A copy of what the figure shows, as a still that can be moved about.
  function copyOf(figure) {
    const video = figure.querySelector('video');
    if (video && !video.style.visibility && video.videoWidth) {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0);
      return canvas;
    }
    const img = figure.querySelector('img');
    return Object.assign(document.createElement('img'), { src: img.currentSrc || img.src, alt: '' });
  }
  const box = (r) => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  const screen = () => box({ left: 0, top: 0, width: innerWidth, height: innerHeight });
  // nothing is laid over the page unless there is a picture to lay
  const ready = (figure) => {
    const video = figure.querySelector('video');
    const img = figure.querySelector('img');
    return (video && !video.style.visibility && video.videoWidth > 0) || (img.complete && img.naturalWidth > 0);
  };
  function move(figure, from, to, done) {
    if (!ready(figure)) { done(); return null; }
    const node = copyOf(figure);
    node.className = 'grow';
    node.setAttribute('aria-hidden', 'true');
    Object.assign(node.style, from);
    body.append(node);
    const run = node.animate([from, to], { duration: 520, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' });
    run.finished.then(done, done);
    // if the animation never runs, the copy still leaves
    setTimeout(() => node.remove(), 2500);
    return node;
  }

  // The journey shows it until its own first frame is drawn (see journey/journey.patch).
  function handOver(figure) {
    try {
      sessionStorage.removeItem(FRAME);
      if (!figure || !ready(figure)) return;
      let picture = copyOf(figure);
      if (picture.tagName === 'IMG') {
        const img = figure.querySelector('img');
        picture = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
        picture.getContext('2d').drawImage(img, 0, 0);
      }
      sessionStorage.setItem(FRAME, picture.toDataURL('image/jpeg', 0.85));
    } catch { /* private mode, or no room: the journey shows its loading card */ }
  }

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a.enter');
    if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const section = link.closest('section') ?? link.closest('figure');
    const figure = link.closest('.sheet') ? document.querySelector('.route') : clipFigure(link);
    const url = new URL(link.href);
    const at = instant(link, figure);
    if (at !== null) url.searchParams.set('at', at);
    // so that Back, or a return from the journey, comes to this job
    try { sessionStorage.setItem(KEY, section.id); } catch { /* private mode */ }
    history.replaceState(null, '', !section.id || section.id === 'top' ? location.pathname : `#${section.id}`);
    event.preventDefault();
    if (link.dataset.at !== '0') handOver(figure);
    if (still.matches || !figure) { location.assign(url); return; }
    move(figure, box(figure.getBoundingClientRect()), screen(), () => location.assign(url));
  });

  addEventListener('pageswap', (event) => {
    for (const p of [event.viewTransition?.ready, event.viewTransition?.finished, event.viewTransition?.updateCallbackDone]) p?.catch(() => {});
    const url = event.activation?.entry?.url;
    if (url && new URL(url).pathname.endsWith('paquete.html')) event.viewTransition?.skipTransition();
  });

  // Coming back: the journey folds into the job it was entered from, and the words slide onto it.
  function comeBack() {
    for (const n of document.querySelectorAll('.grow')) n.remove();
    let id = null;
    try { id = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch { /* private mode */ }
    if (!id) return;
    const section = document.getElementById(id);
    const figure = section?.querySelector('figure');
    if (!figure || still.matches) return;
    section.scrollIntoView({ behavior: 'instant' });
    move(figure, screen(), box(figure.getBoundingClientRect()), () => document.querySelector('.grow')?.remove());
    const words = section.querySelector('.copy, .sheet');
    words?.animate([{ transform: 'translateX(-100%)' }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
  addEventListener('pageshow', (event) => {
    if (event.persisted || performance.getEntriesByType('navigation')[0]?.type === 'back_forward') comeBack();
    motion();
    place();
  });

  // ---------- contact form: the same endpoint the present CV uses ----------
  const form = document.getElementById('form');
  const state = document.getElementById('form-state');
  form.hidden = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    // spaces are not a name or a message
    const blank = [...form.querySelectorAll('input, textarea')].find((field) => !field.value.trim());
    if (blank) { blank.value = ''; blank.reportValidity(); return; }
    const send = form.querySelector('button');
    send.disabled = true;
    state.textContent = body.dataset.sending;
    try {
      const data = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
      const response = await fetch('https://telegram-contact-form.jose-gnu.workers.dev', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      });
      if (!(await response.json()).success) throw new Error('refused');
      state.textContent = body.dataset.sent;
      form.reset();
    } catch {
      state.textContent = body.dataset.failed;
    } finally {
      send.disabled = false;
    }
  });
})();
