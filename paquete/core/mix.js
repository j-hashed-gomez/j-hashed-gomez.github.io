// The one mix: what each stage is trimmed by. Measured with _tests/sound-render.mjs; the
// scenes keep their own levels and are brought together here.
//   level  gain on everything of the stage        low   low-pass on the scene's sounds, Hz
//   scene  on the scene's own sounds              body  low notes said again above 140 Hz,
//   bed    on the drone under it                        for speakers that have no bass
//   music  on the motif                                 shelf  cut under 130 Hz, dB
const row = (level, scene = 1, bed = 1, music = 1, low = 9000, body = 0, shelf = -5) => ({ level, scene, bed, music, low, body, shelf });

export const MIX = [
  // 1986: square waves all the way, so the top is taken off; and it is the first thing heard,
  // by someone who did not ask for it, so the set and the tape stay back
  row(0.88, 0.6, 1, 1, 3200),
  row(1, 1, 1, 1.15, 8000, 1.4, -14),
  row(1.45),
  row(2.25),
  row(2.2, 1.1, 1, 1, 9000, 0.2),
  row(1, 1, 1, 1.1, 9000, 1.4, -9), // 2019: its blows are mostly sub-bass
  // 7 to 10 are trimmed for their scenes' own sounds (the review branches, not merged here)
  row(1.25, 1, 1, 1, 9000, 0.3),
  row(1.45, 1, 0.85, 1.1, 9000, 0.6),
  row(1.6, 1, 0.9, 1.25),
  row(1.15),
];
