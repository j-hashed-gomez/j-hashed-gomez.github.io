// Stage 10, its sound: a deep swell as the view pulls out, every era's note in turn as its
// stretch lights, a rising rush while the answer runs the line, and one open chord.

// A note for each era, 1986 lowest: they sound from the arrival backwards.
export const NOTES = [130.81, 146.83, 164.81, 196, 220, 261.63, 293.66, 329.63, 392, 440];
const CHORD = [65.41, 130.81, 196, 293.66, 329.63, 440, 587.33];

export function createSound() {
  let last = null;

  function voice(graph, freq, length, gain, { type = 'sine', delay = 0, attack = 0.02, end = freq } = {}) {
    const { ctx, out } = graph;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(end, t + length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + length + 0.05);
  }

  return {
    // now: { u, front, answer (seconds since the action, or null), rewind }
    play(graph, now) {
      const before = last;
      last = now;
      if (!graph || !before) return;
      const step = now.u - before.u;
      // played forward, not jumped
      const playing = step >= 0 && step < 0.5;
      if (playing) {
        const crossed = (at) => before.u < at && now.u >= at;
        if (crossed(3.2)) {
          voice(graph, 49, 7.5, 0.16, { attack: 3.5, end: 65.41 });
          voice(graph, 98.4, 7.5, 0.05, { attack: 4, end: 130.81, type: 'triangle' });
        }
        for (let era = 9; era >= 0; era--) {
          if (before.front > era + 0.25 && now.front <= era + 0.25) {
            voice(graph, NOTES[era], 2.6, 0.075, { type: 'triangle' });
            voice(graph, NOTES[era] * 2.001, 1.4, 0.022);
          }
        }
        if (now.answer !== null && (before.answer === null || before.answer > now.answer)) {
          // the answer runs the line, from the first day to this one
          NOTES.forEach((f, i) => voice(graph, f * 2, 0.5, 0.035, { delay: i * 0.2, type: 'triangle' }));
        }
        if (now.answer !== null && before.answer !== null && before.answer < 2.1 && now.answer >= 2.1) {
          voice(graph, 82, 1.6, 0.3, { end: 38 });
          CHORD.forEach((f, i) => voice(graph, f, 7, 0.075 / (1 + i * 0.22), { attack: 0.05 + i * 0.05, delay: i * 0.035, type: i < 3 ? 'triangle' : 'sine' }));
        }
      }
      if (before.rewind === 0 && now.rewind > 0) voice(graph, 880, 3, 0.09, { attack: 0.4, end: 55, type: 'triangle' });
    },
  };
}
