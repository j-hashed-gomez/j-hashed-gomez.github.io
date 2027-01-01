// Wheel, keys, mouse and touch, turned into intentions: move, jump, act, look, zoom.
// The wheel and a pinch zoom; time is moved by the arrows, a swipe, the route and Shift + wheel.
export function createInput(surface, on) {
  let down = null;
  addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) return; // the browser's own zoom
    const panel = e.target.closest?.('.scrolls');
    if (panel && panel.scrollHeight > panel.clientHeight) return;
    e.preventDefault();
    // with the console open the journey behind it stays where and as it is
    if (document.querySelector('#console:not([hidden])')) return;
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
    const delta = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * unit;
    if (e.shiftKey) return on.scrub(Math.max(-3, Math.min(3, delta * 0.012)));
    // a trackpad sent sideways moves across the picture once it is closer
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) on.pan(-e.deltaX * unit, 0);
    else on.zoom(Math.exp(-Math.max(-160, Math.min(160, delta)) * 0.0018), e.clientX, e.clientY);
  }, { passive: false });

  // Two fingers: pinch to zoom, drag them to move across. While they are down, and until the
  // last one leaves, nothing else is a swipe or a tap.
  const fingers = new Map();
  let pinch = null;
  let pinched = false;
  const between = () => {
    const [a, b] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) };
  };
  // over the card, the header's buttons and the route a pinch is the browser's: it enlarges the page
  const ofPage = (target) => !!target.closest?.('#card, .bar, footer');
  addEventListener('pointerdown', (e) => {
    // (a mouse after a pinch clicks again)
    if (e.pointerType !== 'touch') { pinched = false; return; }
    if (ofPage(e.target)) return;
    if (e.isPrimary) { fingers.clear(); pinched = false; }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size < 2) return;
    pinched = true;
    pinch = between();
    down = null;
    on.look(0, 0);
  }, true);
  addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!pinch || fingers.size < 2) return;
    const now = between();
    on.zoom(now.d / pinch.d, now.x, now.y, true);
    on.pan(now.x - pinch.x, now.y - pinch.y);
    pinch = now;
  }, true);
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => {
    fingers.delete(e.pointerId);
    if (fingers.size < 2) pinch = null;
  }, true);
  // (a finger of a pinch that began on a button does not press it)
  addEventListener('click', (e) => { if (pinched && e.detail > 0) { e.stopPropagation(); e.preventDefault(); } }, true);
  addEventListener('gesturestart', (e) => { if (!ofPage(e.target)) e.preventDefault(); });

  // A route tick answers Space and Enter only if the visitor went to it with Tab. A scene that
  // hands the focus back to the route (its own button has gone) must not arm it.
  let tabbing = false;
  let chosen = null;
  addEventListener('keydown', (e) => { if (e.key !== 'Shift') tabbing = e.key === 'Tab'; }, true);
  addEventListener('pointerdown', () => { tabbing = false; }, true);
  addEventListener('focusin', (e) => { chosen = tabbing ? e.target : null; });

  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    let control = e.target.closest?.('button, a');
    if ((e.key === ' ' || e.key === 'Enter') && control?.closest('#route') && control !== chosen) {
      control.blur();
      control = null;
    }
    // inside a panel that scrolls, the arrows and paging keys belong to the panel
    if (e.target.closest?.('.scrolls') && /^(Arrow|Page|Home|End| )/.test(e.key)) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') on.step(4);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') on.step(-4);
    else if (e.key === 'Home') on.jump(0);
    else if (/^[0-9]$/.test(e.key)) on.jump((Number(e.key) + 9) % 10);
    else if ((e.key === ' ' || e.key === 'Enter') && !control) on.act();
    else if (e.key === 'h' || e.key === 'H') on.hex();
    else if (e.key === 'm' || e.key === 'M') on.sound();
    else if (e.key === 'Escape') { on.hex(false); on.unzoom(); }
    else if (e.key === '+' || e.key === '=') on.zoom(1.4);
    else if (e.key === '-' || e.key === '_') on.zoom(1 / 1.4);
    else return;
    e.preventDefault();
  });

  surface.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || pinched && fingers.size > 1) return;
    down = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, axis: null, touch: e.pointerType !== 'mouse' };
    surface.setPointerCapture?.(e.pointerId);
  });
  surface.addEventListener('pointermove', (e) => {
    if (!down) {
      if (e.pointerType === 'mouse') on.look((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
      return;
    }
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    if (!down.axis && Math.hypot(dx, dy) > 10) down.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    // closer than the author's framing, a mouse drags the picture
    if (!down.touch && down.axis && on.zoomed()) {
      on.pan(e.clientX - down.lastX, e.clientY - down.lastY);
      down.lastX = e.clientX;
      down.lastY = e.clientY;
      return;
    }
    if (down.axis === 'x') on.look(Math.max(-1, Math.min(1, -dx / (innerWidth * 0.35))), 0);
    if (down.axis === 'y') on.scrub((down.lastY - e.clientY) * (down.touch ? 0.035 : 0.02));
    down.lastX = e.clientX;
    down.lastY = e.clientY;
  });
  const end = (e) => {
    if (!down) return;
    if (!down.axis && e.type === 'pointerup') on.act();
    if (down.axis === 'x' || down.touch) on.look(0, 0);
    down = null;
  };
  surface.addEventListener('pointerup', end);
  surface.addEventListener('pointercancel', end);
}
