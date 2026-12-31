// Loads, keeps and releases the scenes, and contains their failures: a scene that
// throws is marked as failed, a fallback takes its place and the journey goes on.
export function createStages({ count, load, context, release, warn = console.warn, onChange = () => {} }) {
  const slots = new Array(count).fill(null);
  const failed = new Set();

  function fail(i, error) {
    if (failed.has(i)) return;
    failed.add(i);
    warn(`paquete: stage ${i + 1} failed and is skipped (${error && error.message})`);
    onChange();
  }

  function call(i, method, ...args) {
    const slot = slots[i];
    if (!slot?.ready || failed.has(i)) return undefined;
    try {
      return slot.scene[method]?.(...args);
    } catch (error) {
      fail(i, error);
      return undefined;
    }
  }

  function ensure(i) {
    if (i < 0 || i >= count) return Promise.resolve();
    if (slots[i]) return slots[i].promise;
    const slot = { ready: false, gone: false, scene: null, ctx: null };
    slots[i] = slot;
    slot.promise = (async () => {
      try {
        const create = await load(i);
        if (slot.gone) return;
        slot.ctx = context(i);
        slot.scene = create(slot.ctx);
        await slot.scene.load?.();
        if (slot.gone) { slot.scene.dispose?.(); return; }
        slot.ready = true;
        onChange();
      } catch (error) {
        fail(i, error);
      }
    })();
    return slot.promise;
  }

  function drop(i) {
    const slot = slots[i];
    if (!slot) return;
    slot.gone = true;
    if (slot.ready) {
      try { slot.scene.dispose?.(); } catch (error) { warn(`paquete: stage ${i + 1} did not dispose cleanly (${error.message})`); }
    }
    if (slot.ctx) release(slot.ctx);
    slots[i] = null;
  }

  return {
    ensure,
    drop,
    call,
    fail,
    failed: (i) => failed.has(i),
    scene: (i) => (slots[i]?.ready && !failed.has(i) ? slots[i].scene : null),
    ctx: (i) => slots[i]?.ctx,
    held: () => slots.map((s, i) => (s ? i : -1)).filter((i) => i >= 0),
    // Keep the neighbourhood of what is on screen; release the rest.
    keep(wanted) {
      slots.forEach((s, i) => { if (s && !wanted.has(i)) drop(i); });
      return Promise.all([...wanted].map(ensure));
    },
  };
}
