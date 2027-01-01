// The dialogue, printed line by line on a delivery slip as the server answers. Its words
// are read back from the bytes of the session, never typed here.
import { clamp, smooth } from '../core/math.js';
import { lines } from './03-valnera.smtp.js';
import { outcome, cardAt } from './03-valnera.plan.js';

const CSS = `
#valnera-slip { position: fixed; left: var(--edge); top: var(--head, 72px); width: min(390px, 38vw); pointer-events: none; z-index: 1;
  padding: 9px 13px 10px; background: linear-gradient(172deg, #f1e6cb, #dfcfab); color: #2a2118; border-radius: 2px;
  font: 11.5px/1.45 var(--mono); box-shadow: 0 12px 34px rgba(0,0,0,.55); transform-origin: top left; visibility: hidden; }
#valnera-slip::after { content: ""; position: absolute; left: 0; right: 0; bottom: -5px; height: 6px;
  background: linear-gradient(135deg, #dfcfab 25%, transparent 25%) 0 0/8px 8px, linear-gradient(225deg, #dfcfab 25%, transparent 25%) 0 0/8px 8px; }
#valnera-slip h3 { font-size: 10px; font-weight: 700; letter-spacing: .14em; border-bottom: 1px dashed rgba(42,33,24,.45); padding-bottom: 3px; margin-bottom: 4px; }
#valnera-slip p { display: grid; grid-template-columns: 2.2ch 1fr; column-gap: 5px; overflow-wrap: anywhere; }
#valnera-slip p i { font-style: normal; opacity: .5; }
#valnera-slip p.c { color: #24385c; }
#valnera-slip p.no { color: #b3101c; font-weight: 700; }
#valnera-slip p.ok { color: #14663a; font-weight: 700; }
#valnera-slip p.gap { display: block; text-align: center; opacity: .6; }
#valnera-slip p span { min-height: 1.45em; white-space: pre-wrap; }
@media (orientation: landscape) {
  body[data-valnera]:not(.hex-open) #card[data-stage="3"] { left: auto; right: var(--edge); }
}
@media (orientation: portrait) {
  #valnera-slip { left: 12px; right: 12px; width: auto; font-size: 11px; }
}
@media (max-height: 520px) and (orientation: landscape) {
  #valnera-slip { font-size: 9px; line-height: 1.3; width: min(240px, 34vw); padding: 6px 9px 7px; }
  #valnera-slip h3 { font-size: 8.5px; letter-spacing: .08em; }
}
`;

const PAUSE = {
  es: { later: '⋯ 5 minutos después ⋯', early: '⋯ demasiado pronto ⋯' },
  en: { later: '⋯ 5 minutes later ⋯', early: '⋯ too soon ⋯' },
};

// What the slip shows at second u: the last lines said so far, pauses marked.
export function printed(u, decision, lang, keep) {
  const all = lines(decision);
  const retried = Math.max(...all.map((l) => l.attempt));
  const rows = [];
  let attempt = 0;
  // the connections follow one another, and so do their lines
  for (const l of all) {
    if (l.u > u) break;
    if (l.attempt > attempt) {
      attempt = l.attempt;
      rows.push({ kind: 'gap', text: PAUSE[lang][attempt < retried ? 'early' : 'later'] });
    }
    const code = l.who === 'S' ? l.text.slice(0, 3) : '';
    const kind = code === '451' ? 'no' : code === '250' && attempt > 0 && /queued|2\.1\.5/.test(l.text) ? 'ok' : l.who === 'C' ? 'c' : 's';
    rows.push({ kind, who: l.who, text: l.text });
  }
  return rows.slice(-keep);
}

// Folded to what matters: the request that went in and the server taking it.
export const folded = (u, decision, lang) => printed(u, decision, lang, Infinity).filter((r) => /^GET |queued/.test(r.text));

export function createSlip() {
  if (typeof document === 'undefined') return null;
  const style = document.createElement('style');
  style.textContent = CSS;
  const box = document.createElement('div');
  box.id = 'valnera-slip';
  box.setAttribute('aria-live', 'off');
  const title = document.createElement('h3');
  title.textContent = 'SMTP · mx.example.net:25';
  const list = document.createElement('div');
  box.append(title, list);
  document.head.append(style);
  document.body.append(box);
  let key = '';

  return {
    update(u, decision, lang) {
      // while this stage is up, its card stands on the other side from the slip
      document.body.dataset.valnera = '';
      const gone = Math.min(13.4, outcome(decision).retry + 3.8);
      const opacity = smooth(3.6, 4.2, u) * (1 - smooth(gone - 0.6, gone, u));
      box.style.visibility = opacity > 0.01 ? 'visible' : 'hidden';
      box.style.opacity = clamp(opacity).toFixed(3);
      if (opacity <= 0.01) return;
      const small = innerWidth < 600 || innerHeight < 620;
      // A phone on its side has room for little: a few lines, and two once the card is up.
      const short = innerHeight <= 520 && innerWidth > innerHeight;
      const rows = short && u >= cardAt(outcome(decision))[0] + 0.3 ? folded(u, decision, lang)
        : printed(u, decision, lang, short ? 6 : small ? 10 : 13);
      const next = `${lang}:${JSON.stringify(rows)}`;
      if (next === key) return;
      key = next;
      list.replaceChildren(...rows.map((row) => {
        const p = document.createElement('p');
        p.className = row.kind;
        if (row.kind === 'gap') p.textContent = row.text;
        else {
          const who = document.createElement('i');
          who.textContent = row.who === 'C' ? '>' : '<';
          const text = document.createElement('span');
          text.textContent = row.text;
          p.append(who, text);
        }
        return p;
      }));
    },
    hide() { box.style.visibility = 'hidden'; delete document.body.dataset.valnera; },
    dispose() { this.hide(); box.remove(); style.remove(); },
  };
}
