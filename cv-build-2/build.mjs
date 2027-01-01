// Writes index.html (English) and es/index.html from ../resume-data.js.
// Run it after editing the data:  node cv-build-2/build.mjs
// The test in test/drift.test.mjs fails when the committed pages fall behind.
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

export function readData(file = here('../resume-data.js')) {
  const sandbox = { window: {} };
  vm.runInNewContext(readFileSync(file, 'utf8'), sandbox);
  return sandbox.window.CV_DATA;
}

const SITE = 'https://joseluis.gomezmarin.es';

// What the journey needs to know about each job. `clip` is its moving fragment and `at` the
// instant of paquete.html that fragment starts on (its poster).
const ERAS = {
  cloudblue_2026: { short: 'CloudBlue', color: '#e8f1ff', at: 171.6, clip: 'arrival', size: 'short now' },
  cloudappi_2025: { short: 'CloudAppi', color: '#9a7bff', at: 155.6, clip: 'fleet', size: 'tall' },
  ingram_sre_2022: { short: 'Ingram Micro Cloud', color: '#4fa8ff', at: 130.6, clip: 'city', size: 'tall' },
  redhat_2021: { short: 'Red Hat', color: '#ff6a5a', at: 118.2, clip: 'redhat', size: 'short' },
  ingram_cloud_2019: { short: 'Ingram Micro Cloud', color: '#ffd9a0', at: 97.5, clip: 'mono', size: 'tall' },
  atos_2016: { short: 'ATOS', color: '#ff4058', at: 80, clip: 'atos', size: 'short' },
  ambar_2011: { short: 'Ambar', color: '#29c7ff', at: 55.2, clip: 'ambar', size: 'short' },
  valnera_2008: { short: 'Valnera', color: '#ffb04a', at: 44, clip: 'mail', size: 'short' },
  ibm_2006: { short: 'IBM Global Services', color: '#39ff7a', at: 29.3, clip: 'ibm', size: 'short' },
};

// Where each era stands on the final route, in per cent of the frame (wide, then phone).
const STATIONS = [
  [1986, [18.7, 23.6], [18.7, 28.8], 'root'], [2006, [37.4, 21.7], [37.4, 27], 'ibm_2006'],
  [2008, [58, 25.4], [57.5, 30.3], 'valnera_2008'], [2011, [77, 23.5], [76.1, 28.8], 'ambar_2011'],
  [2016, [90, 46.9], [88, 49.7], 'atos_2016'], [2019, [59.3, 49.9], [58.4, 52.3], 'ingram_cloud_2019'],
  [2021, [35.1, 44.8], [35.3, 47.9], 'redhat_2021'], [2022, [11, 80.8], [12.8, 78.5], 'ingram_sre_2022'],
  [2025, [45.8, 86.8], [45.6, 81.5], 'cloudappi_2025'], [2026, [79, 92], [75.9, 88.2], 'cloudblue_2026'],
];

const T = {
  en: {
    code: 'en', other: 'es', otherName: 'Español', otherHref: 'es/', base: '',
    title: 'Jose Luis Gómez Marín — DevOps · SRE · Tech Lead',
    meta: 'Senior DevOps Engineer at CloudBlue, looking for senior leadership. Cantabria, remote, B2B.',
    skip: 'Skip to the experience', now: 'Now', seeking: 'Looking for', seekingValue: 'senior leadership',
    place: 'Cantabria · Remote · B2B', door: 'Travel 40 years', doorTime: '3 min', pdf: 'PDF', email: 'Email me',
    render: '3D recreation', enter: (y) => `Enter ${y} in the journey`, experience: 'Experience', present: 'Present',
    root: 'Root cause: in 1986, my parents gave me a Spectrum.', next: 'What came of it', about: 'About me',
    certs: 'Certifications', trainings: 'Training', hours: 'h', langs: 'Languages', skills: 'Skills', project: 'Side project',
    openProject: 'Open Holoflota', contact: 'Contact', name: 'Name', mail: 'Your email', message: 'Message', send: 'Send message',
    sending: 'Sending…', sent: 'Message sent. Thank you.', failed: 'It could not be sent. Write to the address above instead.',
    noForm: 'The form needs JavaScript; the email address works without it.', route: 'The route through forty years, from 1986 to 2026',
    ruler: 'Career to scale', career: 'Career', pause: 'Pause motion', play: 'Play motion', top: 'Back to the top', download: 'Download the CV (PDF)',
    alt: { city: 'The request flying over a city of services', mono: 'A monolith breaking apart in front of the request', mail: 'The request at a shut gate over a river of mail', tape: 'The request in a tunnel of tape loading stripes', arrival: 'The request reaching the end of the line', fleet: 'The request over a fleet of five racks', redhat: 'The request among floating container layers', atos: 'The request before two firewall gates', ambar: 'The request in a datacentre aisle', ibm: 'The request beside a mainframe tape drive' },
  },
  es: {
    code: 'es', other: 'en', otherName: 'English', otherHref: '../', base: '../',
    title: 'Jose Luis Gómez Marín — DevOps · SRE · Tech Lead',
    meta: 'Senior DevOps Engineer en CloudBlue, busco liderazgo senior. Cantabria, remoto, B2B.',
    skip: 'Ir a la experiencia', now: 'Ahora', seeking: 'Busco', seekingValue: 'liderazgo senior',
    place: 'Cantabria · Remoto · B2B', door: 'Recorrer 40 años', doorTime: '3 min', pdf: 'PDF', email: 'Escríbeme',
    render: 'Recreación 3D', enter: (y) => `Entrar en ${y} en el viaje`, experience: 'Experiencia', present: 'Presente',
    root: 'Causa raíz: en 1986, mis padres me regalaron un Spectrum.', next: 'Lo que vino de aquello', about: 'Sobre mí',
    certs: 'Certificaciones', trainings: 'Formación', hours: 'h', langs: 'Idiomas', skills: 'Competencias', project: 'Proyecto propio',
    openProject: 'Abrir Holoflota', contact: 'Contacto', name: 'Nombre', mail: 'Tu email', message: 'Mensaje', send: 'Enviar mensaje',
    sending: 'Enviando…', sent: 'Mensaje enviado. Gracias.', failed: 'No se ha podido enviar. Escribe a la dirección de arriba.',
    noForm: 'El formulario necesita JavaScript; el email funciona sin él.', route: 'El camino por cuarenta años, de 1986 a 2026',
    ruler: 'Trayectoria a escala', career: 'Trayectoria', pause: 'Pausar movimiento', play: 'Reanudar movimiento', top: 'Volver arriba', download: 'Descargar el CV (PDF)',
    alt: { city: 'La petición sobrevolando una ciudad de servicios', mono: 'Un monolito que se rompe frente a la petición', mail: 'La petición ante una puerta cerrada sobre un río de correo', tape: 'La petición en un túnel de franjas de carga de cinta', arrival: 'La petición llegando al final de la línea', fleet: 'La petición sobre una flota de cinco armarios', redhat: 'La petición entre capas de contenedor flotantes', atos: 'La petición ante dos puertas de cortafuegos', ambar: 'La petición en un pasillo de un centro de datos', ibm: 'La petición junto a una unidad de cinta de mainframe' },
  },
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function page(data, lang) {
  const s = T[lang];
  const b = s.base; // from this page to cv-build-2/
  const journey = (at) => `${b}../paquete.html?at=${at}&amp;lang=${lang}`;
  const media = `${b}assets/media`;
  const meta = data.meta;
  const current = data.experience[0];
  const pdf = `${b}assets/pdf/cv-${lang}.pdf`;

  // The clip a page in this language shows: the mail river has words painted in it.
  const clipName = (c) => (c === 'mail' && lang === 'en' ? 'mail-en' : c);
  const picture = (name, alt, { eager = false, w = 960, h = 960, pw = 780, ph = 600 } = {}) => `<picture><source media="(max-width: 760px)" srcset="${media}/${name}-p.webp" width="${pw}" height="${ph}"><img src="${media}/${name}-d.webp" width="${w}" height="${h}" alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async"></picture>`;

  const job = (j, i) => {
    const era = ERAS[j.id];
    if (!era) throw new Error(`no era for ${j.id}: add it to ERAS in build.mjs`);
    const year = j.start.slice(0, 4);
    // the digits that change from the job read just before this one roll into place
    const before = data.experience[i - 1]?.start.slice(0, 4);
    const digits = [...year].map((d, k) => (before && before[k] !== d ? `<i class="roll" data-from="${before[k]}"><b>${d}</b></i>` : `<i>${d}</i>`)).join('');
    const bullets = j.bullets[lang];
    return `
<section class="job ${era.size}" id="${j.id}" style="--era:${era.color}" data-year="${year}" aria-labelledby="h-${j.id}">
  <div class="copy">
    <p class="year"><span class="sr">${year}</span><span aria-hidden="true">${digits}</span></p>
    <p class="period">${esc(j.period[lang])}</p>
    <h3 id="h-${j.id}">${esc(j.title[lang])}</h3>
    <p class="company">${esc(j.company)}</p>
    <p>${esc(j.description[lang])}</p>${bullets.length ? `
    <ul>${bullets.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    <p class="stack">${j.stack.map(esc).join(' · ')}</p>
    <p class="go"><a class="enter" href="${journey(era.at)}" data-at="${era.at}">${esc(s.enter(year))} <span aria-hidden="true">→</span></a></p>
  </div>
  <figure class="frag" data-clip="${clipName(era.clip)}" data-kind="${era.clip}">
    <a class="enter" href="${journey(era.at)}" data-at="${era.at}" tabindex="-1" aria-hidden="true">${picture(clipName(era.clip), s.alt[era.clip])}</a>
    <figcaption>${s.render}</figcaption>
  </figure>
</section>`;
  };

  // The ruler: 1986 to 2027 to scale; each job as wide as its months.
  const FROM = 1986;
  const TO = 2027;
  const x = (ym) => {
    const [y, m] = ym.split('-').map(Number);
    return +(((y + (m - 1) / 12 - FROM) / (TO - FROM)) * 100).toFixed(3);
  };
  const oldest = data.experience.at(-1);
  const ruler = `<nav class="ruler" aria-label="${s.ruler}"><ol>
<li style="--x:0;--w:${x('1987-01')};--era:#3fe8ff" class="origin"><a href="#root"><span>1986</span></a></li>
<li style="--x:${x('1987-01')};--w:${+(x(oldest.start) - x('1987-01')).toFixed(3)}" class="gap" aria-hidden="true"></li>
${[...data.experience].reverse().map((j, i) => {
    const end = j.end ? x(j.end) : 100;
    return `<li style="--x:${x(j.start)};--w:${+(end - x(j.start)).toFixed(3)};--era:${ERAS[j.id].color}" class="${i % 2 ? 'low' : 'high'}"><a href="#${j.id}" title="${esc(ERAS[j.id].short)} · ${esc(j.period[lang])}"><span>${j.start.slice(0, 4)}</span></a></li>`;
  }).join('\n')}
</ol></nav>`;

  const stations = STATIONS.map(([year, d, p, id]) => `<a href="#${id}" style="--dx:${d[0]}%;--dy:${d[1]}%;--px:${p[0]}%;--py:${p[1]}%;--era:${id === 'root' ? '#3fe8ff' : ERAS[id].color}">${year}</a>`).join('');

  const links = (cls) => `<ul class="${cls}">
<li class="mail"><a class="button" href="mailto:${meta.email}"><span class="screen">${meta.email}</span></a></li>
<li><a href="${meta.linkedin}" rel="me noopener">LinkedIn</a></li>
<li><a href="${meta.github}" rel="me noopener">GitHub</a></li>
<li><a href="${pdf}" download>${s.pdf}</a></li>
</ul>`;

  const project = data.projects[0];
  // each certification year wears the colour of the job held then
  const eraOf = (year) => ERAS[data.experience.find((j) => +j.start.slice(0, 4) <= year).id].color;
  const certYears = [...new Set(data.certifications.map((c) => c.year))];

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#04060D">
<title>${s.title}</title>
<meta name="description" content="${esc(s.meta)}">
<link rel="icon" type="image/svg+xml" href="${b}../favicon.svg">
<link rel="alternate" hreflang="en" href="${lang === 'en' ? './' : '../'}">
<link rel="alternate" hreflang="es" href="${lang === 'es' ? './' : 'es/'}">
<link rel="preload" href="${b}assets/fonts/archivo-700.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${b}assets/fonts/plex-sans-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${b}assets/page.css">
<script src="${b}assets/page.js" defer></script>
</head>
<body data-pause="${s.pause}" data-play="${s.play}" data-media="${media}" data-sending="${s.sending}" data-sent="${s.sent}" data-failed="${s.failed}">
<a class="skip" href="#experience">${s.skip}</a>
<header class="bar">
  <p><b>GET /jose</b></p>
  <nav>
    <button type="button" id="motion" hidden>${s.pause}</button>
    <a id="lang" href="${s.otherHref}" lang="${s.other}" hreflang="${s.other}">${s.otherName}</a>
  </nav>
</header>

<main>
<section class="hero" id="top" aria-labelledby="name">
  <div class="sheet">
    <div class="response">
      <p class="status">HTTP/1.1 <strong>200 OK</strong></p>
      <p class="headers" aria-hidden="true">Content-Type: text/plain; charset=utf-8<br>Content-Language: ${lang}<br>Connection: keep-alive</p>
    </div>
    <h1 id="name">${esc(meta.name)}</h1>
    <p class="role">${esc(meta.role[lang])}</p>
    <dl>
      <dt>${s.now}</dt><dd>${esc(current.title[lang])}, ${esc(ERAS[current.id].short)}</dd>
      <dt>${s.seeking}</dt><dd>${s.seekingValue}</dd>
    </dl>
    ${links('contact-links')}
    <p class="place">${s.place}</p>
    <p class="print-only">${SITE}/</p>
    <nav class="trace" aria-labelledby="trace-title">
      <p id="trace-title">${s.career}</p>
      <ol>${data.experience.map((j) => `<li style="--era:${ERAS[j.id].color}"><a href="#${j.id}"><span>${j.start.slice(0, 4)}</span> ${esc(ERAS[j.id].short)}</a></li>`).join('')}</ol>
    </nav>
    <a class="door enter" href="${journey(0)}" data-at="0">
      <span class="door-mark" aria-hidden="true"></span>
      <span><b>${s.door}</b> · ${s.doorTime}</span>
      <span aria-hidden="true">→</span>
    </a>
  </div>
  <figure class="route" data-clip="route" data-kind="route" aria-label="${s.route}">
    <div class="map">
      ${picture('route', s.route, { eager: true, w: 1152, h: 886, pw: 780, ph: 660 })}
      <nav class="stations" aria-label="${s.route}">${stations}</nav>
    </div>
    <figcaption>${s.render}</figcaption>
  </figure>
</section>

<h2 class="sr" id="experience">${s.experience}</h2>
${data.experience.map(job).join('\n')}

<section class="root" id="root" aria-labelledby="h-root" style="--era:#3fe8ff">
  <figure class="tape" data-clip="tape" data-kind="tape">
    <a class="enter" href="${journey(3)}" data-at="3" tabindex="-1" aria-hidden="true">${picture('tape', s.alt.tape, { w: 1600, h: 600 })}</a>
    <figcaption>${s.render}</figcaption>
  </figure>
  <div class="cause">
    <h2 id="h-root">${s.root}</h2>
    <p>${esc(data.about[lang][0])}</p>
    <p class="go"><a class="enter" href="${journey(0)}" data-at="0">${esc(s.enter(1986))} <span aria-hidden="true">→</span></a></p>
  </div>
</section>

<div class="day">
<section class="about" aria-labelledby="h-about">
  <h2 id="h-about">${s.next}</h2>
  ${data.about[lang].slice(1).map((p) => `<p>${esc(p)}</p>`).join('\n  ')}
</section>
<section class="facts" aria-labelledby="h-certs">
  <div class="certs">
    <h2 id="h-certs">${s.certs}</h2>
    <ol>${certYears.map((y) => `<li style="--era:${eraOf(y)}"><p>${y}</p><ul>${data.certifications.filter((c) => c.year === y).map((c) => `<li>${esc(c.name)}</li>`).join('')}</ul></li>`).join('\n')}</ol>
  </div>
  <div class="trainings">
    <h2>${s.trainings}</h2>
    <ul>${data.trainings.map((t) => `<li><b>${esc(t.name[lang])}</b> <span>${esc(t.provider)}</span> <span>${t.hours} ${s.hours}</span></li>`).join('\n')}</ul>
  </div>
  <div class="skills">
    <h2>${s.skills}</h2>
    <dl>${data.skills[lang].map((g) => `<div><dt>${esc(g.group)}</dt>${g.items.map((i) => `<dd>${esc(i)}</dd>`).join(' ')}</div>`).join('\n')}</dl>
  </div>
  <div class="langs">
    <h2>${s.langs}</h2>
    <ul>${data.languages.map((l) => `<li><b>${esc(l.name[lang])}</b> <span>${esc(l.level[lang])}</span></li>`).join('')}</ul>
  </div>
</section>
<section class="project" aria-labelledby="h-project">
  <a class="shot" href="${b}../${project.link}"><img src="${b}../${project.media.poster[lang]}" width="1280" height="720" alt="${esc(project.title[lang])}" loading="lazy" decoding="async"></a>
  <div>
    <p class="kicker">${s.project} · ${esc(project.status[lang])}</p>
    <h2 id="h-project">${esc(project.title[lang])}</h2>
    <p>${esc(project.description[lang])}</p>
    <p><a href="${b}../${project.link}">${s.openProject} <span aria-hidden="true">→</span></a> <span class="print-only">${SITE}/${project.link}</span></p>
  </div>
</section>
<section class="contact" id="contact" aria-labelledby="h-contact">
  <h2 id="h-contact">${s.contact}</h2>
  <p class="big"><a href="mailto:${meta.email}">${meta.email}</a></p>
  <div>
    <ul>
      <li><a href="${meta.linkedin}" rel="me noopener">LinkedIn</a> <span class="print-only">${meta.linkedin}</span></li>
      <li><a href="${meta.github}" rel="me noopener">GitHub</a> <span class="print-only">${meta.github}</span></li>
      <li><a href="${pdf}" download>${s.download}</a></li>
    </ul>
    <p>${s.place}</p>
  </div>
  <noscript><p>${s.noForm}</p></noscript>
  <form id="form" hidden>
    <label>${s.name}<input name="name" autocomplete="name" required></label>
    <label>${s.mail}<input name="email" type="email" autocomplete="email" required></label>
    <label>${s.message}<textarea name="message" rows="4" required></textarea></label>
    <button type="submit" class="button">${s.send}</button>
    <p id="form-state" role="status"></p>
  </form>
</section>
<p class="end"><a href="#top">${s.top}</a></p>
</div>
</main>
<i class="thread" aria-hidden="true"><b></b></i>
${ruler}
</body>
</html>
`;
}

export const OUTPUTS = [['index.html', 'en'], ['es/index.html', 'es']];

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const data = readData();
  for (const [file, lang] of OUTPUTS) writeFileSync(here(file), page(data, lang));
}
