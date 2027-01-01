// Writes index.html (English), es/index.html and sitemap.xml from ../resume-data.js.
// Run it after editing the data:  node _cv/build.mjs
// The test in test/drift.test.mjs fails when the committed pages fall behind.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { basename } from 'node:path';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

// Before the move this folder is the site (_cv/). After it, the folder is `_cv/` (not
// published by Pages) and the pages are written at the root, one level up.
export const AT_ROOT = basename(here('.')) === '_cv';
export const OUT = new URL(AT_ROOT ? '../' : './', import.meta.url);

export function readData(file = here('../resume-data.js')) {
  const sandbox = { window: {} };
  vm.runInNewContext(readFileSync(file, 'utf8'), sandbox);
  return sandbox.window.CV_DATA;
}

const SITE = 'https://joseluis.gomezmarin.es';

// The card a pasted address shows. Change the version with the picture: chats and networks keep
// the old one by its address.
export const CARD = 'v1';
export const cardFile = (name) => `assets/card-${name}-${CARD}.jpg`;
const SHARE = {
  en: { url: `${SITE}/`, locale: 'en_GB', other: 'es_ES', description: 'Senior DevOps Engineer. Open to senior leadership roles', alt: 'Jose Luis Gómez Marín, DevOps · SRE · Tech Lead, under a glowing cube of bytes' },
  es: { url: `${SITE}/es/`, locale: 'es_ES', other: 'en_GB', description: 'Senior DevOps Engineer. Busco un puesto de liderazgo senior', alt: 'Jose Luis Gómez Marín, DevOps · SRE · Tech Lead, bajo un cubo de bytes encendido' },
};
export function cardTags(lang) {
  const c = SHARE[lang];
  const title = 'Jose Luis Gómez Marín — DevOps · SRE · Tech Lead';
  const image = `${SITE}/${cardFile(lang)}`;
  return [
    ['og:type', 'profile'], ['og:site_name', 'Jose Luis Gómez Marín'], ['og:title', title], ['og:description', c.description], ['og:url', c.url],
    ['og:image', image], ['og:image:type', 'image/jpeg'], ['og:image:width', '1200'], ['og:image:height', '630'], ['og:image:alt', c.alt],
    ['og:locale', c.locale], ['og:locale:alternate', c.other],
  ].map(([k, v]) => `<meta property="${k}" content="${v}">`).concat([
    ['twitter:card', 'summary_large_image'], ['twitter:title', title], ['twitter:description', c.description], ['twitter:image', image], ['twitter:image:alt', c.alt],
  ].map(([k, v]) => `<meta name="${k}" content="${v}">`)).join('\n');
}

// What the journey needs to know about each job. `clip` is its moving fragment and `at` the
// instant of paquete.html that fragment starts on (its poster). The recent jobs take a whole
// screen, the older ones about 60% of one; two break the pattern (`flip`, `bleed`).
const ERAS = {
  cloudblue_2026: { short: 'CloudBlue', color: '#e8f1ff', at: 171.6, clip: 'arrival', size: 'tall now' },
  cloudappi_2025: { short: 'CloudAppi', color: '#9a7bff', at: 153.8, clip: 'fleet', size: 'tall' },
  ingram_sre_2022: { short: 'Ingram Micro Cloud', color: '#4fa8ff', at: 130.5, clip: 'city', size: 'tall flip' },
  redhat_2021: { short: 'Red Hat', color: '#ff6a5a', at: 113.5, clip: 'redhat', size: 'tall' },
  ingram_cloud_2019: { short: 'Ingram Micro Cloud', color: '#ffd9a0', at: 97.8, clip: 'monolith', size: 'bleed' },
  atos_2016: { short: 'ATOS', color: '#ff4058', at: 80, clip: 'atos', size: 'short' },
  ambar_2011: { short: 'Ambar', color: '#29c7ff', at: 55.2, clip: 'ambar', size: 'short' },
  valnera_2008: { short: 'Valnera', color: '#ffb04a', at: 42.6, clip: 'mail', size: 'short' },
  ibm_2006: { short: 'IBM Global Services', color: '#39ff7a', at: 29.3, clip: 'ibm', size: 'short' },
};

// Where each era stands on the journey's last frame, in per cent of the picture (wide, then the
// phone's crop of it).
const STATIONS = [
  [1986, [44.4, 28.1], [16, 16.5], 'root'], [2006, [58.1, 24.9], [37.2, 5.6], 'ibm_2006'],
  [2008, [72, 29.9], [14.9, 27.1], 'valnera_2008'], [2011, [85.7, 26], [45.6, 16.9], 'ambar_2011'],
  [2016, [90.9, 53.9], [47.3, 44.9], 'atos_2016'], [2019, [73.3, 54.6], [64.0, 34.6], 'ingram_cloud_2019'],
  [2021, [58.5, 54.6], [43.9, 65.7], 'redhat_2021'], [2022, [46.1, 94], [79.3, 52.3], 'ingram_sre_2022'],
  [2025, [66.6, 89.5], [59.7, 75.2], 'cloudappi_2025'], [2026, [83.1, 93.9], [80.5, 90.1], 'cloudblue_2026'],
];

const T = {
  en: {
    code: 'en', other: 'es', otherName: 'Español', otherHref: 'es/', base: '',
    title: 'Jose Luis Gómez Marín — DevOps · SRE · Tech Lead',
    meta: 'Senior DevOps Engineer at CloudBlue, open to senior leadership roles. Cantabria, remote, B2B.',
    skip: 'Skip to the experience', now: 'Now', seeking: 'Open to', seekingValue: 'senior leadership roles',
    place: 'Cantabria · Remote · B2B', door: 'Travel through 40 years', doorTime: '3 min', pdf: 'PDF', email: 'Email me',
    render: '3D recreation', enter: (y) => `See ${y} in the journey`, experience: 'Experience', present: 'Present',
    root: 'Root cause: in 1986, my parents gave me a Spectrum.', next: 'What came of it', about: 'About me', toContact: 'Contact', ar: 'See it in AR',
    certs: 'Certifications', trainings: 'Training', hours: 'h', langs: 'Languages', skills: 'Skills', project: 'Side project',
    openProject: 'Open Holoflota', contact: 'Contact', name: 'Name', mail: 'Your email', message: 'Message', send: 'Send message',
    sending: 'Sending…', sent: 'Message sent. Thank you.', failed: 'It could not be sent. Write to the address above instead.',
    noForm: 'The form needs JavaScript; the email address works without it.', route: 'The route through forty years, from 1986 to 2026',
    ruler: 'Career to scale', career: 'Career', pause: 'Pause motion', play: 'Play motion', top: 'Back to the top', download: 'Download the CV (PDF)',
    alt: { city: 'The request flying over a city of services', monolith: 'The request before a huge monolith, light in its cracks', mail: 'The request at a shut gate over a river of mail', tape: 'The request in a tunnel of tape loading stripes', arrival: 'The request reaching the end of the line', fleet: 'The request over a fleet of five racks', redhat: 'The request among floating container layers', atos: 'The request before two firewall gates', ambar: 'The request in a datacentre aisle', ibm: 'The request beside a mainframe tape drive', last: 'The request on its way, the line behind it' },
  },
  es: {
    code: 'es', other: 'en', otherName: 'English', otherHref: '../', base: '../',
    title: 'Jose Luis Gómez Marín — DevOps · SRE · Tech Lead',
    meta: 'Senior DevOps Engineer en CloudBlue, busco un puesto de liderazgo senior. Cantabria, remoto, B2B.',
    skip: 'Ir a la experiencia', now: 'Ahora', seeking: 'Busco', seekingValue: 'un puesto de liderazgo senior',
    place: 'Cantabria · Remoto · B2B', door: 'Recorrer 40 años', doorTime: '3 min', pdf: 'PDF', email: 'Escríbeme',
    render: 'Recreación 3D', enter: (y) => `Entrar en ${y} en el viaje`, experience: 'Experiencia', present: 'Presente',
    root: 'Causa raíz: en 1986, mis padres me regalaron un Spectrum.', next: 'Lo que vino de aquello', about: 'Sobre mí', toContact: 'Contacto', ar: 'Verlo en AR',
    certs: 'Certificaciones', trainings: 'Formación', hours: 'h', langs: 'Idiomas', skills: 'Competencias', project: 'Proyecto propio',
    openProject: 'Abrir Holoflota', contact: 'Contacto', name: 'Nombre', mail: 'Tu email', message: 'Mensaje', send: 'Enviar mensaje',
    sending: 'Enviando…', sent: 'Mensaje enviado. Gracias.', failed: 'No se ha podido enviar. Escribe a la dirección de arriba.',
    noForm: 'El formulario necesita JavaScript; el email funciona sin él.', route: 'El camino por cuarenta años, de 1986 a 2026',
    ruler: 'Trayectoria a escala', career: 'Trayectoria', pause: 'Pausar movimiento', play: 'Reanudar movimiento', top: 'Volver arriba', download: 'Descargar el CV (PDF)',
    alt: { city: 'La petición sobrevolando una ciudad de servicios', monolith: 'La petición ante un monolito enorme, con luz en sus grietas', mail: 'La petición ante una puerta cerrada sobre un río de correo', tape: 'La petición en un túnel de franjas de carga de cinta', arrival: 'La petición llegando al final de la línea', fleet: 'La petición sobre una flota de cinco armarios', redhat: 'La petición entre capas de contenedor flotantes', atos: 'La petición ante dos puertas de cortafuegos', ambar: 'La petición en un pasillo de un centro de datos', ibm: 'La petición junto a una unidad de cinta de mainframe', last: 'La petición en camino, con la línea detrás' },
  },
};

// Whoever comes back gets their language, as the present site gives it: ?lang, then the cookie
// selectedLanguage, and English for everybody else (a first visit, a search engine, no script).
// It runs before anything is painted. ?lang is a choice, so it is written down and then taken off
// the address. /es/ is an address somebody asked for by name: only ?lang=en takes them from it.
const language = (lang) => `<script>(function(){var q=new URLSearchParams(location.search),p=q.get('lang');p=p==='es'||p==='en'?p:null;
if(p){document.cookie='selectedLanguage='+p+';max-age=31536000;path=/;SameSite=Lax';q.delete('lang')}
var c=document.cookie.match(/(?:^|; )selectedLanguage=(es|en)/),s=q.toString(),t=(s?'?'+s:'')+location.hash;
var to=${lang === 'en' ? "(p||(c&&c[1]))==='es'?'es/':null" : "p==='en'?'../':null"};
if(to){document.documentElement.style.cssText='visibility:hidden;background:#04060d';location.replace(to+t)}
else if(p)history.replaceState(history.state,'',location.pathname+t)})()</script>`;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Only what resume-data.js says.
function person(data, lang) {
  const current = data.experience[0];
  return {
    '@context': 'https://schema.org', '@type': 'Person', name: data.meta.name, jobTitle: current.title[lang], url: `${SITE}/`,
    email: `mailto:${data.meta.email}`, worksFor: { '@type': 'Organization', name: current.company },
    address: { '@type': 'PostalAddress', addressRegion: 'Cantabria', addressCountry: 'ES' },
    sameAs: [data.meta.linkedin, data.meta.github],
    knowsLanguage: data.languages.map((l) => l.code),
  };
}

export function page(data, lang) {
  const s = T[lang];
  const b = s.base; // from this page to the folder that holds assets/
  const up = AT_ROOT ? b : `${b}../`; // and to the root of the site
  const journey = (at) => `${up}paquete.html?at=${at}&amp;lang=${lang}`;
  const media = `${b}assets/media`;
  const meta = data.meta;
  const current = data.experience[0];
  const pdf = `${b}assets/pdf/cv-${lang}.pdf`;

  // The clip a page in this language shows: the mail river has words painted in it.
  // these scenes have words in them, so the English page has its own footage
  const clipName = (c) => (lang === 'en' && ['ibm', 'mail', 'atos', 'redhat'].includes(c) ? `${c}-en` : c);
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
  <div class="copy">${era.size === 'short' ? '<div class="head">' : ''}
    <p class="year"><span class="sr">${year}</span><span aria-hidden="true">${digits}</span></p>
    <p class="period">${esc(j.period[lang])}</p>
    <h3 id="h-${j.id}">${esc(j.title[lang]).replaceAll(' — ', '&nbsp;— ')}</h3>
    <p class="company">${esc(j.company)}</p>${era.size === 'short' ? '</div><div class="told">' : ''}
    <p>${esc(j.description[lang])}</p>${bullets.length ? `
    <ul>${bullets.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    <p class="stack">${j.stack.map(esc).join(' · ')}</p>
    <p class="go"><a class="enter" href="${journey(era.at)}" data-at="${era.at}">${esc(s.enter(year))} <span aria-hidden="true">→</span></a></p>${era.size === 'short' ? '</div>' : ''}
  </div>
  <figure class="frag" data-clip="${clipName(era.clip)}" data-kind="${era.clip}">
    <a class="enter" href="${journey(era.at)}" data-at="${era.at}" tabindex="-1" aria-hidden="true">${picture(clipName(era.clip), s.alt[era.clip], era.size === 'short' ? { w: 960, h: 640, pw: 780, ph: 480 } : era.size === 'bleed' ? { w: 1280, h: 720, pw: 600, ph: 1150 } : {})}</a>
    <figcaption>${s.render}</figcaption>
  </figure>${era.size === 'bleed' ? '' : `
  <i class="thread" aria-hidden="true"><b></b></i>`}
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
  const ruler = `<nav class="ruler" aria-label="${s.ruler}" aria-keyshortcuts="ArrowLeft ArrowRight"><ol>
<li style="--x:0;--w:${x('1987-01')};--era:#3fe8ff" class="origin"><a href="#root" tabindex="-1"><span>1986</span></a></li>
<li style="--x:${x('1987-01')};--w:${+(x(oldest.start) - x('1987-01')).toFixed(3)}" class="gap" aria-hidden="true"></li>
${[...data.experience].reverse().map((j, i) => {
    const end = j.end ? x(j.end) : 100;
    return `<li style="--x:${x(j.start)};--w:${+(end - x(j.start)).toFixed(3)};--era:${ERAS[j.id].color}" class="${i % 2 ? 'low' : 'high'}"><a href="#${j.id}" tabindex="-1" title="${esc(ERAS[j.id].short)} · ${esc(j.period[lang])}"><span>${j.start.slice(0, 4)}</span></a></li>`;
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
${language(lang)}
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${cardTags(lang)}
${AT_ROOT ? '' : '<meta name="robots" content="noindex, nofollow">\n'}<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#04060D">
<title>${s.title}</title>
<meta name="description" content="${esc(s.meta)}">
<link rel="canonical" href="${SITE}/${lang === 'es' ? 'es/' : ''}">
<script type="application/ld+json">${JSON.stringify(person(data, lang)).replace(/</g, '\\u003c')}</script>
<link rel="icon" type="image/svg+xml" href="${up}favicon.svg">
<link rel="alternate" hreflang="en" href="${SITE}/">
<link rel="alternate" hreflang="es" href="${SITE}/es/">
<link rel="alternate" hreflang="x-default" href="${SITE}/">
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
    <a class="to-contact" href="#contact">${s.toContact}</a>
    <button type="button" id="motion" hidden>${s.pause}</button>
    <a id="lang" href="${s.otherHref}" lang="${s.other}" hreflang="${s.other}">${s.otherName}</a>
  </nav>
</header>
${ruler}

<main>
<section class="hero" id="top" aria-labelledby="name">
  <div class="sheet">
    <div class="response">
      <p class="status">HTTP/1.1 <strong>200 OK</strong></p>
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
      <span><b>${s.door}</b> <small>${s.doorTime}</small></span>
      <span aria-hidden="true">→</span>
    </a>
  </div>
  <figure class="route" data-clip="route" data-kind="route" aria-label="${s.route}">
    <div class="map">
      ${picture('route', s.route, { eager: true, w: 1440, h: 900, pw: 712, ph: 616 })}
      <nav class="stations" aria-label="${s.route}">${stations}</nav>
    </div>
    <figcaption>${s.render}</figcaption>
  </figure>
</section>

<h2 class="sr" id="experience">${s.experience}</h2>
${data.experience.map(job).join('\n')}

<section class="root" id="root" aria-labelledby="h-root" style="--era:#3fe8ff">
  <figure class="tape" data-clip="tape" data-kind="tape">
    <a class="enter" href="${journey(2.4)}" data-at="2.4" tabindex="-1" aria-hidden="true">${picture('tape', s.alt.tape, { w: 1600, h: 600 })}</a>
    <figcaption>${s.render}</figcaption>
  </figure>
  <div class="cause">
    <h2 id="h-root">${s.root}</h2>
    <p>${esc(data.about[lang][0])}</p>
    <p class="go"><a class="enter" href="${journey(0)}" data-at="0">${esc(s.enter(1986))} <span aria-hidden="true">→</span></a></p>
  </div>
</section>

<div class="day">
<section class="about" id="about" aria-labelledby="h-about">
  <h2 id="h-about">${s.next}</h2>
  ${data.about[lang].slice(1).map((p) => `<p>${esc(p)}</p>`).join('\n  ')}
</section>
<div class="facts">
  <section class="certs" id="certs" aria-labelledby="h-certs">
    <h2 id="h-certs">${s.certs}</h2>
    <ul>${data.certifications.map((c) => `<li><span>${c.year}</span> ${esc(c.name)}</li>`).join('\n')}</ul>
  </section>
  <section class="trainings" id="trainings" aria-labelledby="h-trainings">
    <h2 id="h-trainings">${s.trainings}</h2>
    <ul>${data.trainings.map((t) => `<li>${esc(t.name[lang])} <span>${esc(t.provider)}, ${t.hours} ${s.hours}</span></li>`).join('\n')}</ul>
  </section>
  <section class="skills" id="skills" aria-labelledby="h-skills">
    <h2 id="h-skills">${s.skills}</h2>
    <dl>${data.skills[lang].map((g) => `<div><dt>${esc(g.group)}</dt> <dd>${g.items.map(esc).join(' · ')}</dd></div>`).join('\n')}</dl>
  </section>
  <section class="langs" id="languages" aria-labelledby="h-langs">
    <h2 id="h-langs">${s.langs}</h2>
    <ul>${data.languages.map((l) => `<li><b>${esc(l.name[lang])}</b> <span>${esc(l.level[lang])}</span></li>`).join('')}</ul>
  </section>
</div>
<section class="project" id="project" aria-labelledby="h-project">
  <a class="shot" href="${up}${project.link}"><img src="${up}${project.media.poster[lang]}" width="1280" height="720" alt="${esc(project.title[lang])}" loading="lazy" decoding="async"></a>
  <div>
    <p class="kicker">${s.project} · ${esc(project.status[lang])}</p>
    <h2 id="h-project">${esc(project.title[lang])}</h2>
    <p>${esc(project.description[lang])}</p>
    <p><a href="${up}${project.link}">${s.openProject} <span aria-hidden="true">→</span></a> <span class="print-only">${SITE}/${project.link}</span></p>
    <p><a href="${up}${project.ar.link}">${s.ar} <span aria-hidden="true">→</span></a> <span class="print-only">${SITE}/${project.ar.link}</span></p>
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
</div>
<figure class="last">
  <a class="enter" href="${journey(0)}" data-at="0">${picture('last', s.alt.last, { w: 1600, h: 680, pw: 700, ph: 1300 })}<span>${esc(s.door)} <span aria-hidden="true">→</span></span></a>
  <figcaption>${s.render}</figcaption>
</figure>
<p class="end"><a href="#top">${s.top}</a></p>
</main>
</body>
</html>
`;
}

// the CV's own pages, and no other: the journey is not for search engines
export const sitemap = () => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${['', 'es/'].map((p) => `  <url><loc>${SITE}/${p}</loc>${[['en', ''], ['es', 'es/'], ['x-default', '']].map(([l, q]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${SITE}/${q}"/>`).join('')}</url>`).join('\n')}
</urlset>
`;

export const OUTPUTS = [['index.html', 'en'], ['es/index.html', 'es']];

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const data = readData();
  mkdirSync(new URL('es/', OUT), { recursive: true });
  for (const [file, lang] of OUTPUTS) writeFileSync(new URL(file, OUT), page(data, lang));
  if (AT_ROOT) writeFileSync(new URL('sitemap.xml', OUT), sitemap());
}
