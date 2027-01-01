// Wheel, keys, mouse and touch, turned into four intentions: move, jump, act, look.
export function createInput(surface, on) {
  let down = null;
  addEventListener('wheel', (e) => {
    const panel = e.target.closest?.('.scrolls');
    if (panel && panel.scrollHeight > panel.clientHeight) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
    const delta = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * unit;
    on.scrub(Math.max(-3, Math.min(3, delta * 0.012)));
  }, { passive: false });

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
    else if (e.key === 'Escape') on.hex(false);
    else return;
    e.preventDefault();
  });

  surface.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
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
