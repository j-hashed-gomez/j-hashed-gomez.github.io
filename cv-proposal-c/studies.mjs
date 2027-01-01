// Writes the study pages from resume-data.js, so no text is retyped. Run: node cv-proposal-c/studies.mjs
import fs from 'node:fs';
const here = new URL('.', import.meta.url);
const window = {};
new Function('window', fs.readFileSync(new URL('../resume-data.js', here), 'utf8'))(window);
const D = window.CV_DATA, M = D.meta;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

const UI = {
  es: { other: 'EN', otherName: 'English', travel: 'Recorrer el viaje', read: 'Leer', contact: 'Contactar', pdf: 'Imprimir / PDF', remote: 'Remoto',
        span: '1986 — hoy', enter: 'Entrar en esta escena', back: 'Volver a esta etapa', prev: 'Volver a la primera pantalla', door: 'La petición que cruza cuarenta años',
        study: 'Estudio: aquí se abre paquete.html en este mismo instante, ya en movimiento.', months: 'meses' },
  en: { other: 'ES', otherName: 'Español', travel: 'Travel the journey', read: 'Read', contact: 'Contact', pdf: 'Print / PDF', remote: 'Remote',
        span: '1986 — today', enter: 'Enter this scene', back: 'Back to this job', prev: 'Back to the first screen', door: 'The request that crosses forty years',
        study: 'Study: paquete.html opens here at this very instant, already moving.', months: 'months' },
};
// Era inks: the journey's accents, darkened until they read on paper (ratios in PROPOSAL.md).
const INK = { ibm_2006: '#17703a', valnera_2008: '#8f5300', ambar_2011: '#0a648f', atos_2016: '#a8132a', ingram_cloud_2019: '#7a5712',
  redhat_2021: '#b02a1c', ingram_sre_2022: '#1357a6', cloudappi_2025: '#0b6f5f', cloudblue_2026: '#14171f' };

// The request line, exactly as the journey's cube carries it.
const BYTES = [...Buffer.from('GET /jose HTTP/1.1\r\n')].map((b) => b.toString(16).toUpperCase().padStart(2, '0'));
const face = (cls, from) => `<i class="${cls}">${BYTES.slice(from, from + 16).map((b) => `<b>${b}</b>`).join('')}</i>`;
const cube = `<div class="cube-wrap" aria-hidden="true"><div class="cube">${face('f', 0)}<i class="t"></i>${face('r', 16)}<i class="l"></i><i class="bk"></i><i class="bt"></i></div></div>`;

const NOW = [2027, 1]; // the study's "today"; the page would compute it when it is written
const months = (j) => { const [y, m] = j.start.split('-').map(Number); const [y2, m2] = j.end ? j.end.split('-').map(Number) : NOW; return (y2 - y) * 12 + m2 - m; };
const ruler = (l, href) => {
  const u = UI[l];
  const jobs = [...D.experience].reverse();
  return `<nav class="ruler" aria-label="${u.span}"><a class="gap" style="--m:240" href="#"><span>1986 · Sinclair Spectrum 128k</span></a>${jobs.map((j) =>
    `<a style="--m:${months(j)};--c:${j.id === 'cloudblue_2026' ? '#14171f' : INK[j.id]}" href="${href(j)}" title="${esc(j.company)} · ${esc(j.period[l])}"><span${months(j) < 12 && j.end ? ' class="short"' : ''}>${j.start.slice(0, 4)}</span><em>${esc(j.company)}, ${esc(j.period[l])}</em></a>`).join('')}</nav>`;
};

const head = (l, title, extra = '') => `<!doctype html>
<html lang="${l}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<meta name="description" content="${esc(D.about[l][2])}">
<link rel="preload" href="stills/serif.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="study.css">
${extra}</head>`;

const bar = (l, file) => `<header class="bar"><p class="ok"><b>200 OK</b> GET /jose</p><nav><a href="${file(l === 'es' ? 'en' : 'es')}" hreflang="${l === 'es' ? 'en' : 'es'}" aria-label="${UI[l].otherName}">${UI[l].other}</a><a href="${M.github}">GitHub</a><a href="${M.linkedin}">LinkedIn</a></nav></header>`;

const first = (l) => {
  const u = UI[l], file = (x) => (x === 'es' ? 'index.html' : 'index.en.html'), job = file(l).replace('index', 'job');
  return `${head(l, `${M.name} — ${M.role[l]}`)}
<body class="first">
${bar(l, file)}
<main class="hero">
  <section class="who">
    <h1><span>Jose Luis</span> <span>Gómez Marín</span></h1>
    <p class="role">${esc(M.role[l])} <small>${l === 'es' ? '20+ años en TI' : '20+ years in IT'}</small></p>
    <p class="lead">${esc(D.about[l][2].split(/(?<=\.) /)[0])}</p>
    <p class="status">${esc(M.status[l])}</p>
    <p class="actions"><a class="btn" href="mailto:${M.email}">${u.contact}</a><button class="btn ghost" type="button" onclick="print()">${u.pdf}</button></p>
    <p class="meta"><a href="mailto:${M.email}">${M.email}</a> · ${M.location} · ${u.remote} · B2B</p>
  </section>
  <aside class="night">
    <picture><source media="(max-width: 800px)" srcset="stills/route-tall.webp" width="780" height="600"><img src="stills/route-wide.webp" width="1000" height="1100" alt="" fetchpriority="high"></picture>
    ${cube}
    <p class="door"><span>${u.door}</span><span class="doors"><a class="btn light" href="../paquete.html?lang=${l}">${u.travel} <small>3 min</small></a><a class="btn line" href="${job}">${u.read} ↓</a></span></p>
  </aside>
  ${ruler(l, (j) => (j.id === 'ingram_sre_2022' ? `${job}#${j.id}` : job))}
</main>
<article class="print-only">${D.experience.map((j) => `<h2>${esc(j.title[l])}</h2><p class="co">${esc(j.company)} · ${esc(j.period[l])}</p><p>${esc(j.description[l])}</p>${j.bullets[l].length ? `<ul>${j.bullets[l].map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}<p class="stack">${j.stack.map(esc).join(' · ')}</p>`).join('')}
<h2>${esc(D.ui_labels[l].certs_h)}</h2><ul>${D.certifications.map((c) => `<li>${c.year} · ${esc(c.name)}</li>`).join('')}</ul>
<h2>${esc(D.ui_labels[l].languages_h)}</h2><p>${D.languages.map((x) => `${esc(x.name[l])}: ${esc(x.level[l])}`).join(' · ')}</p></article>
</body>
</html>
`;
};

// The neighbours on the line: the year above (newer) and below (older).
const near = (l, j, step, home) => { const n = D.experience[D.experience.indexOf(j) + step];
  return `<p class="near" style="--c:${INK[n.id]}"><a href="${home}"><b>${n.start.slice(0, 4)}</b> ${esc(n.company)} · ${esc(n.title[l])}</a></p>`; };

const jobPage = (l) => {
  const u = UI[l], j = D.experience.find((x) => x.id === 'ingram_sre_2022');
  const file = (x) => (x === 'es' ? 'job.html' : 'job.en.html'), scene = file(l).replace('job', 'scene'), home = file(l).replace('job', 'index');
  return `${head(l, `${j.company} — ${M.name}`)}
<body class="job-page" style="--c:${INK[j.id]}">
${bar(l, file)}
<main>
  <p class="trace"><a href="${home}">↑ ${u.prev}</a></p>
  ${near(l, j, -1, home)}
  <article class="job" id="${j.id}">
    <div class="spine" aria-hidden="true"><i></i><div class="rider">${cube}</div></div>
    <div class="year"><b>2022</b><span>${esc(j.period[l])}</span></div>
    <div class="text">
      <h2>${esc(j.title[l])}</h2>
      <p class="co">${esc(j.company)}</p>
      <p class="lead">${esc(j.description[l])}</p>
      <ul class="does">${j.bullets[l].map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
      <p class="stack">${j.stack.map(esc).join(' · ')}</p>
    </div>
    <figure class="window">
      <a href="${scene}" aria-label="${u.enter}: ${esc(j.company)}, 2022"><picture><source media="(max-width: 800px)" srcset="stills/city-tall.webp" width="700" height="820"><img src="stills/city-wide.webp" width="1400" height="860" alt="" style="view-transition-name:scene-2022"></picture><span class="btn light">${u.enter} →</span></a>
    </figure>
  </article>
  ${near(l, j, 1, home)}
</main>
</body>
</html>
`;
};

const scenePage = (l) => {
  const u = UI[l], job = l === 'es' ? 'job.html' : 'job.en.html';
  return `${head(l, 'GET /jose · 2022')}
<body class="scene">
<picture><source media="(max-width: 800px)" srcset="stills/city-tall.webp"><img src="stills/city-wide.webp" alt="" style="view-transition-name:scene-2022"></picture>
<p class="door"><span>${u.study}</span><a class="btn light" href="${job}#ingram_sre_2022">← ${u.back}</a></p>
</body>
</html>
`;
};

for (const l of ['es', 'en']) {
  const s = l === 'es' ? '' : '.en';
  fs.writeFileSync(new URL(`index${s}.html`, here), first(l));
  fs.writeFileSync(new URL(`job${s}.html`, here), jobPage(l));
  fs.writeFileSync(new URL(`scene${s}.html`, here), scenePage(l));
}
