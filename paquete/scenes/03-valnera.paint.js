// Everything drawn on paper in stage 3, on canvases: the envelopes (our own designs, no
// real brands), the notice on the shutter, the 451 stamp and the name over the arch.
import { rng } from '../core/math.js';

const SANS = 'system-ui, "Segoe UI", Roboto, "DejaVu Sans", sans-serif';
const MONO = 'ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace';
const SERIF = 'Georgia, "DejaVu Serif", "Times New Roman", serif';
const W = 256, H = 170;

export const WORDS = {
  es: {
    junk: ['¡¡HAS GANADO!!', 'GANA $$$ YA', '100% GRATIS', 'Re: Re: URGENTE', 'PÍLDORAS MILAGRO', 'HAZ CLIC AQUÍ', 'HERENCIA PARA TI', 'ÚLTIMA OFERTA'],
    later: ['VUELVA', 'MÁS TARDE'],
  },
  en: {
    junk: ['YOU WON!!!', 'MAKE $$$ NOW', '100% FREE', 'Re: Re: URGENT', 'MIRACLE PILLS', 'CLICK HERE', 'YOUR INHERITANCE', 'LAST CHANCE'],
    later: ['COME BACK', 'LATER'],
  },
};

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function stamp(g, x, y, kind, r) {
  const tone = ['#3b6ea8', '#a84a3b', '#4f7d4a', '#8a5aa0'][kind % 4];
  g.fillStyle = '#f7f0dd';
  g.fillRect(x, y, 46, 54);
  g.fillStyle = '#c9bd9c';
  for (let k = 0; k < 8; k++) {
    for (const [dx, dy] of [[k * 6 + 3, 0], [k * 6 + 3, 54], [0, k * 7 + 3], [46, k * 7 + 3]]) { g.beginPath(); g.arc(x + dx, y + dy, 2.2, 0, 7); g.fill(); }
  }
  g.fillStyle = tone;
  g.fillRect(x + 5, y + 5, 36, 44);
  // a little cube, the packet's own stamp
  g.strokeStyle = '#f7f0dd';
  g.lineWidth = 2;
  g.strokeRect(x + 12, y + 20, 17, 17);
  g.strokeRect(x + 18, y + 14, 17, 17);
  for (const [a, b] of [[12, 20], [29, 20], [12, 37], [29, 37]]) { g.beginPath(); g.moveTo(x + a, y + b); g.lineTo(x + a + 6, y + b - 6); g.stroke(); }
  // postmark, not quite on it
  g.strokeStyle = 'rgba(40,36,48,.55)';
  g.lineWidth = 1.6;
  const px = x - 8 + r() * 10, py = y + 30 + r() * 10;
  g.beginPath(); g.arc(px, py, 22, 0, 7); g.stroke();
  g.beginPath(); g.arc(px, py, 15, 0, 7); g.stroke();
  for (let k = 0; k < 4; k++) {
    g.beginPath();
    for (let s = 0; s <= 40; s += 4) g.lineTo(px - 66 + s, py - 9 + k * 6 + Math.sin(s * 0.45) * 2.4);
    g.stroke();
  }
  g.fillStyle = 'rgba(40,36,48,.65)';
  g.font = `700 9px ${MONO}`;
  g.textAlign = 'center';
  g.fillText('2008', px, py + 3);
  g.textAlign = 'left';
}

function scribble(g, x, y, w, r) {
  g.strokeStyle = 'rgba(32,36,70,.72)';
  g.lineWidth = 2.1;
  g.beginPath();
  g.moveTo(x, y);
  for (let s = 0; s < w; s += 5) g.lineTo(x + s + r() * 4, y + (r() - 0.5) * 8 * (s % 35 < 28 ? 1 : 0));
  g.stroke();
}

function front(g, n, r) {
  const paper = ['#efe6d2', '#e9dcc0', '#c99d68', '#dbe3ea', '#f2ecdf', '#e4d3b0', '#eee3cd', '#cfae7e'][n];
  g.fillStyle = paper;
  g.fillRect(0, 0, W, H);
  if (n === 3 || n === 6) {
    // airmail border
    for (let k = -2; k < 40; k++) {
      g.fillStyle = k % 2 ? '#b8434a' : '#35558f';
      for (const [y0, y1] of [[0, 11], [H - 11, H]]) {
        g.beginPath(); g.moveTo(k * 18, y0); g.lineTo(k * 18 + 10, y0); g.lineTo(k * 18 - 1, y1); g.lineTo(k * 18 - 11, y1); g.fill();
      }
    }
  }
  stamp(g, W - 66, 18, n, r);
  g.fillStyle = 'rgba(34,32,52,.85)';
  g.font = `600 15px ${MONO}`;
  const to = ['jose@example.net', 'root@example.com', 'info@example.org', 'ana@example.net', 'soporte@example.com', 'noc@example.net', 'luis@example.org', 'ventas@example.com'][n];
  g.fillText(to, 70, 106);
  scribble(g, 70, 122, 130, r);
  scribble(g, 70, 138, 90, r);
  g.fillStyle = 'rgba(34,32,52,.5)';
  scribble(g, 16, 26, 70, r);
  scribble(g, 16, 40, 50, r);
  if (n === 5) {
    g.fillStyle = 'rgba(190,205,215,.75)';
    g.fillRect(58, 90, 172, 56);
    scribble(g, 70, 112, 140, r);
    scribble(g, 70, 130, 100, r);
  }
}

function back(g, n) {
  const paper = ['#e8dec8', '#c6975f', '#d9e0e6', '#eadfc4'][n];
  g.fillStyle = paper;
  g.fillRect(0, 0, W, H);
  // lower flaps, then the closing flap with the shadow it casts
  g.strokeStyle = 'rgba(60,40,20,.28)';
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, H); g.lineTo(W * 0.42, H * 0.46); g.moveTo(W, H); g.lineTo(W * 0.58, H * 0.46); g.stroke();
  g.shadowColor = 'rgba(40,24,8,.45)';
  g.shadowBlur = 9;
  g.shadowOffsetY = 5;
  g.fillStyle = paper;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W / 2 + 14, H * 0.6); g.quadraticCurveTo(W / 2, H * 0.66, W / 2 - 14, H * 0.6); g.closePath(); g.fill();
  g.shadowColor = 'transparent';
  g.strokeStyle = 'rgba(255,255,255,.35)';
  g.stroke();
  if (n === 1 || n === 3) {
    g.fillStyle = '#8e2b2b';
    g.beginPath(); g.arc(W / 2, H * 0.6, 17, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,190,170,.4)';
    g.beginPath(); g.arc(W / 2 - 4, H * 0.6 - 4, 9, 0, 7); g.fill();
  }
}

function fitted(g, text, x, y, width, size, font) {
  g.font = `900 ${size}px ${font}`;
  const w = g.measureText(text).width;
  if (w > width) g.font = `900 ${Math.floor((size * width) / w)}px ${font}`;
  g.fillText(text, x, y);
}

function junk(g, n, text) {
  const [paper, ink, burst] = [['#d80f26', '#fff6e0', '#ffd21f'], ['#ff2f45', '#fff200', '#ffffff'], ['#f2c21a', '#b80018', '#e8102c'], ['#b0001d', '#ffffff', '#ff4a3c']][n % 4];
  g.fillStyle = paper;
  g.fillRect(0, 0, W, H);
  g.fillStyle = burst;
  g.save();
  g.translate(n % 2 ? 46 : W - 46, 40);
  g.beginPath();
  for (let k = 0; k < 28; k++) { const a = (k / 28) * Math.PI * 2, d = k % 2 ? 24 : 44; g.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
  g.fill();
  g.fillStyle = paper;
  g.font = `900 30px ${SANS}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(['%', '!!', '$', '★'][n % 4], 0, 2);
  g.restore();
  g.textAlign = 'center';
  g.fillStyle = ink;
  g.save();
  g.translate(W / 2, H * 0.66);
  g.rotate(n % 2 ? 0.05 : -0.06);
  fitted(g, text, 0, 0, W - 22, 44, SANS);
  g.font = `800 20px ${SANS}`;
  g.fillText(['$$$ $$$ $$$', '!!! !!! !!!', '>>> >>> >>>', '*** *** ***'][(n + 1) % 4], 0, 34);
  g.restore();
  g.textAlign = 'left';
}

// 4 x 6 drawings: 0-7 fronts, 8-11 backs, 12-19 junk.
export function atlas(lang) {
  const [c, g] = canvas(W * 4, H * 6);
  const r = rng(808);
  for (let cell = 0; cell < 20; cell++) {
    g.save();
    g.translate((cell % 4) * W, Math.floor(cell / 4) * H);
    g.beginPath(); g.rect(0, 0, W, H); g.clip();
    if (cell < 8) front(g, cell, r);
    else if (cell < 12) back(g, cell - 8);
    else junk(g, cell - 12, WORDS[lang].junk[cell - 12]);
    g.restore();
  }
  return c;
}

// The enamelled notice hung on the shutter.
export function notice(lang) {
  const [c, g] = canvas(512, 256);
  g.fillStyle = '#e9dfc6';
  g.beginPath(); g.roundRect(6, 6, 500, 244, 16); g.fill();
  g.strokeStyle = '#3a2a1a';
  g.lineWidth = 6;
  g.beginPath(); g.roundRect(18, 18, 476, 220, 9); g.stroke();
  g.fillStyle = '#2a1d12';
  g.textAlign = 'center';
  WORDS[lang].later.forEach((line, i) => fitted(g, line, 256, 108 + i * 90, 430, 82, SERIF));
  return c;
}

// The rubber stamp.
export function refusal() {
  const [c, g] = canvas(512, 320);
  // a pale slip pasted on, so that the number reads against the metal
  g.fillStyle = 'rgba(244,232,205,.9)';
  g.beginPath(); g.roundRect(16, 16, 480, 288, 26); g.fill();
  g.strokeStyle = g.fillStyle = '#c8101a';
  g.lineWidth = 16;
  g.beginPath(); g.roundRect(16, 16, 480, 288, 26); g.stroke();
  g.lineWidth = 5;
  g.beginPath(); g.roundRect(38, 38, 436, 244, 14); g.stroke();
  g.textAlign = 'center';
  g.font = `900 176px ${SANS}`;
  g.fillText('451', 256, 196);
  g.font = `800 46px ${MONO}`;
  g.fillText('4.7.1 GREYLIST', 256, 258);
  // worn rubber
  const r = rng(451);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 2600; i++) { g.globalAlpha = r() * 0.8; g.beginPath(); g.arc(r() * 512, r() * 320, r() * r() * 5, 0, 7); g.fill(); }
  return c;
}

// The name of the server, on a plate over its arch.
export function plate() {
  const [c, g] = canvas(512, 96);
  g.fillStyle = '#15110e';
  g.beginPath(); g.roundRect(3, 3, 506, 90, 12); g.fill();
  g.strokeStyle = '#a98a52';
  g.lineWidth = 4;
  g.beginPath(); g.roundRect(9, 9, 494, 78, 8); g.stroke();
  g.fillStyle = '#f0d9a0';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 40px ${MONO}`;
  g.fillText('mx.example.net :25', 256, 50);
  return c;
}
