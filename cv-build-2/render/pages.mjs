// BASE=<address the repository is served on> node render/pages.mjs
// What is made from the built page itself: the two PDFs and the three cards a shared link shows.
// Addresses in them are the public ones, as they will be once the site is at the root.
import { browser, sleep } from './cdp.mjs';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE;
if (!BASE) throw new Error('set BASE to the address the repository is served on');
const SITE = 'https://joseluis.gomezmarin.es';
import { AT_ROOT, OUT, cardFile } from '../build.mjs';
const out = (p) => fileURLToPath(new URL(p, OUT));
const DIR = AT_ROOT ? '/' : '/cv-build-2/';
const b = await browser();
for (const lang of ['en', 'es']) {
  const url = `${BASE}${DIR}${lang === 'es' ? 'es/' : ''}`;
  await b.s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await b.size(1200, 900);
  await b.go(url);
  await b.ev('document.fonts.ready.then(()=>1)');
  await sleep(1500);
  await b.ev(`(()=>{for(const a of document.querySelectorAll('a[href]')){const u=new URL(a.href);
    if(u.origin===location.origin)a.href='${SITE}'+u.pathname.replace('${DIR}','/')+u.search+u.hash}})()`);
  await b.ev(`new Promise((r)=>{const i=new Image();i.onload=i.onerror=()=>r(1);i.src='${url}${lang === 'es' ? '../' : ''}assets/photo.jpg'})`);
  const pdf = Buffer.from((await b.s('Page.printToPDF', { preferCSSPageSize: true, printBackground: true, generateTaggedPDF: true })).data, 'base64');
  writeFileSync(out(`assets/pdf/cv-${lang}.pdf`), pdf);
  console.log(lang, 'pages', (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length, 'bytes', pdf.length);
}
// The cards: 1200x630, drawn from the footage, with the words inside the middle square (some
// chats show only that). Made to be read as a thumbnail, so nothing small in them.
// [file, footage, its place in the frame, zoom, shade, big lines, small line]
const CARDS = [
  ...['en', 'es'].map((lang) => [lang, 'tape-d', '50% 50%', 1, 'transparent 30%,rgba(4,6,13,.72) 58%,#04060d 97%', 'Jose Luis<br>Gómez Marín', 'DevOps · SRE · Tech Lead']),
  ['journey', 'monolith-d', '50% 40%', 1.15, 'transparent 52%,rgba(4,6,13,.75) 72%,#04060d 98%', 'GET /jose', 'Jose Luis Gómez Marín'],
];
await b.size(1200, 630);
await b.go(`${BASE}${DIR}es/`);
for (const [name, footage, place, zoom, shade, big, line] of CARDS) {
  await b.ev(`(async()=>{document.documentElement.innerHTML='<head><link rel="stylesheet" href="${BASE}${DIR}assets/page.css"></head><body style="margin:0;width:1200px;height:630px;min-height:0;overflow:hidden;background:#04060d;position:relative"><img src="${BASE}${DIR}assets/media/${footage}.webp" style="position:absolute;width:1200px;height:630px;object-fit:cover;object-position:${place};transform:scale(${zoom})"><div style="position:absolute;inset:0;background:linear-gradient(${shade})"></div><div style="position:absolute;left:285px;width:630px;bottom:34px;text-align:center;color:#fff;text-shadow:0 2px 16px #04060d"><div style="font:700 96px/1 Archivo,sans-serif;letter-spacing:-.02em">${big}</div><div style="font:400 44px/1 Plex,sans-serif;margin-top:22px;white-space:nowrap">${line}</div></div></body>';
    await new Promise((r)=>setTimeout(r,500));await document.fonts.load('400 44px Plex');await document.fonts.ready;await Promise.all([...document.images].map((i)=>i.decode()))})()`);
  const shot = await b.s('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
  writeFileSync(out(cardFile(name)), Buffer.from(shot.data, 'base64'));
  console.log(cardFile(name), Buffer.from(shot.data, 'base64').length, 'bytes');
}
await b.close();
