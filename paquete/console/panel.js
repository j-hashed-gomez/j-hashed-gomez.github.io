// The console on screen: a small dialog over the picture, closed unless asked for. Closed,
// it only listens for the key that opens it.
import { run } from './commands.js';

// The key left of 1: ` on an English keyboard, º on a Spanish one (where ` is a dead key).
export const opens = (e) => !e.ctrlKey && !e.metaKey && !e.altKey && (e.code === 'Backquote' || e.key === '`' || e.key === 'º' || e.key === 'ª');
// The grave accent of a Spanish keyboard, right of P: a dead key, so it says nothing of what it
// is. It only opens, and never from a line being typed in, where it is there to accent.
export const opensDead = (e) => e.key === 'Dead' && e.code === 'BracketLeft' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey
  && !/^(INPUT|TEXTAREA)$/.test(e.target?.tagName ?? '') && !e.target?.isContentEditable;

const WORDS = {
  es: { title: 'Consola', input: 'Orden', close: 'Cerrar la consola', hello: 'Consola del paquete. Escribe help. Esc cierra.' },
  en: { title: 'Console', input: 'Command', close: 'Close the console', hello: 'Packet console. Type help. Esc closes.' },
};
const CHIPS = ['help', 'ttl', 'traceroute', 'hexdump', 'set dport 23'];
const KEPT = 200; // lines of output

const CSS = `
#console { position: fixed; z-index: 20; left: max(8px, env(safe-area-inset-left)); top: var(--head, 72px); width: min(660px, calc(100vw - 16px));
  max-height: min(62vh, 520px); max-height: min(62dvh, 520px); display: flex; flex-direction: column; border: 1px solid rgba(190,215,255,.32); border-radius: 8px;
  background: rgba(2, 6, 12, .95); box-shadow: 0 18px 60px rgba(0,0,0,.6); font: 12.5px/1.5 var(--mono); color: var(--ink); }
#console header { display: flex; justify-content: space-between; align-items: center; padding: 2px 4px 2px 12px; border-bottom: 1px solid rgba(255,255,255,.14); color: var(--dim); }
#console header button { min-width: 36px; min-height: 32px; color: var(--ink); }
#console-out { flex: 1; min-height: 3em; overflow: auto; overscroll-behavior: contain; padding: 8px 12px; }
#console-out p { white-space: pre-wrap; overflow-wrap: anywhere; }
#console-out p.typed { color: #8fe9ff; margin-top: 4px; }
#console-out p.table { white-space: pre; overflow-wrap: normal; }
#console .chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 10px; border-top: 1px solid rgba(255,255,255,.14); }
#console .chips button { min-height: 32px; padding: 0 10px; font: 12px var(--mono); color: var(--dim); border: 1px solid var(--faint); border-radius: 4px; }
#console form { display: flex; align-items: center; gap: 8px; padding: 4px 12px; border-top: 1px solid rgba(255,255,255,.14); }
#console input { flex: 1; min-width: 0; min-height: 36px; background: none; border: 0; color: var(--ink); font: 16px var(--mono); }
@media (max-height: 520px) {
  #console { max-height: calc(100vh - var(--head, 60px) - 8px); max-height: calc(100dvh - var(--head, 60px) - 8px); }
  #console .chips { flex: none; flex-wrap: nowrap; overflow-x: auto; padding: 4px 8px; }
  #console .chips button { flex: none; min-height: 30px; }
}
@media (pointer: coarse) {
  #console header button { min-width: 44px; min-height: 44px; }
  #console .chips button { min-height: 44px; }
  #console input { min-height: 44px; }
}
`;

const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

// state(): { lang, stage, packet }; act(action): what the page does with a command.
export function createConsole({ opener, state, act, touch }) {
  let box = null;
  let out = null;
  let input = null;
  const typed = [];
  let recall = 0;

  function print(text, cls) {
    out.append(el('p', { className: cls ?? '', textContent: text }));
    while (out.childElementCount > KEPT) out.firstChild.remove();
  }

  function submit(typedLine) {
    // (the accent that opened the console lands in front of the first letter)
    const line = typedLine.replace(/^[`´]+/, '');
    if (!line.trim()) return;
    typed.push(line);
    recall = typed.length;
    print(`> ${line}`, 'typed');
    const echo = out.lastChild;
    const now = state();
    const { lines, action } = run(line, { ...now, narrow: innerWidth < 600 });
    // columns are kept; prose wraps
    const table = /^\s*(traceroute|tracert|hexdump|xxd)\b/i.test(line);
    lines.forEach((text, n) => print(text, table && n ? 'table' : ''));
    out.scrollTop = lines.length > 8 ? echo.offsetTop - out.offsetTop : out.scrollHeight;
    if (action?.type === 'clear') out.replaceChildren();
    else if (action?.type === 'close') close();
    else if (action) act(action, close);
  }

  function build() {
    const style = el('style', { textContent: CSS });
    box = el('section', { id: 'console', hidden: true });
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    const header = el('header');
    const shut = el('button', { type: 'button', textContent: '✕' });
    // (pressed with a key, focus goes back to the button that opens it)
    shut.addEventListener('click', (e) => close(!e.detail));
    header.append(el('span'), shut);
    out = el('div', { id: 'console-out', className: 'scrolls', tabIndex: 0 });
    out.setAttribute('role', 'log');
    out.setAttribute('aria-live', 'polite');
    const chips = el('div', { className: 'chips' });
    for (const command of CHIPS) {
      const chip = el('button', { type: 'button', textContent: command });
      chip.addEventListener('click', () => submit(command));
      chips.append(chip);
    }
    const form = el('form', { autocomplete: 'off' });
    input = el('input', { type: 'text', spellcheck: false });
    for (const [name, value] of [['autocapitalize', 'off'], ['autocorrect', 'off'], ['enterkeyhint', 'send']]) input.setAttribute(name, value);
    const prompt = el('span', { textContent: '>' });
    prompt.setAttribute('aria-hidden', 'true');
    form.append(prompt, input);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const line = input.value;
      input.value = '';
      submit(line);
    });
    // what is typed or scrolled in here is not for the journey
    box.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    box.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.target === input && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && typed.length) {
        e.preventDefault();
        recall = Math.max(0, Math.min(typed.length, recall + (e.key === 'ArrowUp' ? -1 : 1)));
        input.value = typed[recall] ?? '';
      }
    });
    box.append(header, out, chips, form);
    document.head.append(style);
    document.body.append(box);
  }

  function words() {
    const w = WORDS[state().lang] ?? WORDS.en;
    box.setAttribute('aria-label', w.title);
    box.querySelector('header span').textContent = w.title;
    box.querySelector('header button').setAttribute('aria-label', w.close);
    input.setAttribute('aria-label', w.input);
    return w;
  }

  function open() {
    if (!box) build();
    const w = words();
    if (!box.hidden) return;
    box.hidden = false;
    opener.setAttribute('aria-expanded', 'true');
    if (!out.childElementCount) print(w.hello);
    // on a phone the keyboard waits until the line is tapped
    if (touch) box.querySelector('header button').focus();
    else input.focus();
  }

  // keyboard: closed with a key, so focus goes back to GET /jose. A pointer leaves none behind,
  // and Space goes on acting on the journey.
  function close(keyboard = true) {
    if (!box || box.hidden) return;
    const inside = box.contains(document.activeElement);
    box.hidden = true;
    opener.setAttribute('aria-expanded', 'false');
    if (keyboard) opener.focus();
    else if (inside) document.activeElement.blur();
  }

  // While it is open, Tab goes round inside it.
  function tab(e) {
    const stops = [...box.querySelectorAll('button, input, [tabindex="0"]')];
    const at = stops.indexOf(document.activeElement);
    const next = at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length;
    stops[next].focus();
  }

  const isOpen = () => !!box && !box.hidden;
  const toggle = () => (isOpen() ? close() : open());

  // Before the journey's own keys see them.
  addEventListener('keydown', (e) => {
    if (opens(e)) toggle();
    else if (!isOpen() && opensDead(e)) open();
    else if (e.key === 'Escape' && isOpen()) close();
    else if (e.key === 'Tab' && isOpen()) tab(e);
    else {
      // open, nothing typed outside it reaches the journey (the browser's own keys do)
      if (isOpen() && !box.contains(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey) e.stopImmediatePropagation();
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  // Nor does a click or a tap on the picture behind it: it only closes the console.
  // (a click made by script, as a download is, is let through)
  for (const type of ['pointerdown', 'click']) {
    addEventListener(type, (e) => {
      if (!e.isTrusted || !isOpen() || box.contains(e.target) || (e.target === opener || opener.contains(e.target))) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (type === 'click') close(false);
    }, true);
  }
  // A click or a tap leaves no focus behind, so Space goes on acting on the journey; who got
  // here with the keyboard is given their place back.
  opener.addEventListener('click', (e) => {
    if (e.detail) opener.blur();
    if (isOpen()) close(!e.detail);
    else open();
  });

  return { open, close, isOpen, relabel: () => { if (box) words(); } };
}
