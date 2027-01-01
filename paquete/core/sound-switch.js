// Whether there is sound. It is on by default, off for whoever muted it (kept in this browser's
// localStorage, never sent) and waiting while the browser asks for a gesture before it plays.
// A frozen picture has none, and makes no audio context.
const KEY = 'paquete-sound';
// what a browser may take as leave to play; the wheel and scrolling never are
export const GESTURES = ['pointerdown', 'pointerup', 'mousedown', 'touchend', 'click', 'keydown'];

// A browser that keeps nothing (or refuses to) just starts with the sound on every time.
const storage = {
  get: () => { try { return localStorage.getItem(KEY); } catch { return null; } },
  set: (value) => { try { localStorage.setItem(KEY, value); } catch { /* not kept */ } },
};

export function createSoundSwitch(audio, { frozen = false, store = storage, show = () => {} } = {}) {
  let wanted = !frozen && store.get() !== 'off';
  let started = false;
  const state = () => (!wanted ? 'off' : audio.running ? 'on' : 'waiting');
  const tell = () => show(state());
  const follow = () => {
    if (audio.on !== wanted) audio.toggle();
    tell();
  };
  return {
    get state() { return state(); },
    tell,
    // the journey has begun: try at once
    start() {
      if (frozen || started) return;
      started = true;
      if (wanted) audio.start();
      tell();
    },
    // M or the button, also before it has begun
    toggle() {
      if (frozen) return;
      wanted = !wanted;
      store.set(wanted ? 'on' : 'off');
      if (started) follow(); else tell();
    },
    // any gesture on the page, except the one that is muting it
    gesture(e) {
      if (!started || !wanted || audio.running) return;
      // a finger going down is not yet a tap: browsers take it when it lifts
      if (e.type === 'pointerdown' && e.pointerType === 'touch') return;
      if (e.type === 'keydown' && /^(m|M|Escape)$/.test(e.key)) return;
      if (e.target?.closest?.('#btn-sound')) return;
      audio.unlock();
    },
  };
}
