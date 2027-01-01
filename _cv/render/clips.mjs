// Every fragment. Time only goes forward: the scene runs from a to b once, the camera goes from
// `from` to `to` and comes to rest, and the page holds the last frame. The poster is frame 0.
export const FPS = 24;
const job = { d: [900, 900], p: [780, 600] };
const short = { d: [960, 640], p: [780, 480] };
const still = [0, 0, 0, 0, 0];
export const CLIPS = {
  // the journey's own last frame (words hidden, camera where the words leave it), cropped on a phone
  route:     { a: 177.5, b: 180, len: 5, finale: true, d: [1440, 900], p: [390, 844], crop: [34, 76, 356, 308], dprp: 2 },
  arrival:   { a: 171.6, b: 174.2, len: 6, from: [52, -35, -86, 0, 0], to: [48, -35, -94, 0, 0], fromp: [52, -35, -80, 0, 0], top: [48, -35, -88, 0, 0], ...job },
  fleet:     { a: 153.8, b: 156, len: 6, from: [-1.4, 0, 1.6, 0, 0], to: still, ...job },
  city:      { a: 130.5, b: 132.0, len: 6, from: [-1, 0, 1, 0, 0], to: still, ...job },
  redhat:    { a: 113.5, b: 114, len: 6, orbit: [-0.3, 0.12, 12], ...job },
  // the instant the journey shows it cracked, lit and still standing: only the camera moves. The
  // phone starts far enough back to see its whole shape, and comes to rest where the journey opens.
  monolith:  { a: 97.8, b: 97.8, len: 6, from: [0, 2, 36, 0, 0], to: still, fromp: [0, 10, 110, 0, 0], d: [1280, 720], p: [600, 1150] },
  atos:      { a: 80, b: 82.2, len: 5, from: [-1, 0, 1, 0, 0], to: still, ...short },
  ambar:     { a: 55.2, b: 57, len: 5, from: [0, 0, 1, 0, 0], to: still, ...short },
  ibm:       { a: 29.3, b: 29.9, len: 5, from: [-0.8, 0, 0.6, 0, 0], to: still, ...short },
  mail:      { a: 42.6, b: 44.4, len: 5, from: [-0.6, 0, 0.6, 0, 0], to: still, ...short },
  'mail-en': { a: 42.6, b: 44.4, len: 5, from: [-0.6, 0, 0.6, 0, 0], to: still, lang: 'en', ...short },
  tape:      { a: 2.4, b: 3.5, len: 5, d: [1600, 600], p: [780, 600] },
};
// the other scenes with words in them, as the English page shows them
for (const n of ['redhat', 'atos', 'ibm']) CLIPS[`${n}-en`] = { ...CLIPS[n], lang: 'en' };
Object.assign(CLIPS, {
  // the closing picture: the packet riding the braided line out into the dark
  last:      { a: 161, b: 161, len: 1 / FPS, still: true, d: [1600, 680], p: [700, 1300] },
});
