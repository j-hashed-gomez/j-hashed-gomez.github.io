// Every fragment. a and b are instants of paquete.html: the loop opens on a (its poster),
// reaches b half way and comes back. d and p are the desktop and phone frames.
export const FPS = 24;
const job = { d: [900, 900], p: [780, 600] };
export const CLIPS = {
  route:     { a: 171.6, b: 173.4, len: 4, sway: [1.5, 0, 2], d: [1152, 886], p: [780, 660] },
  arrival:   { a: 171.6, b: 173.6, len: 4, base: [50, -35, -90], basep: [50, -35, -84], sway: [4, 0, 6], ...job },
  fleet:     { a: 155.6, b: 153.8, len: 4, sway: [1.2, 0, 1.2], ...job },
  city:      { a: 130.6, b: 132.2, len: 5, sway: [0.8, 0, 0], ...job },
  redhat:    { a: 118.2, b: 115.6, len: 4.5, sway: [0.6, 0, 0], ...job },
  mono:      { a: 97.5, b: 96.9, len: 4, sway: [0.8, 0, 0], ...job },
  atos:      { a: 80,    b: 82.2,  len: 4, sway: [0.9, 0, 0.5], ...job },
  ambar:     { a: 55.2,  b: 57,    len: 4, sway: [0.5, 0, 0], ...job },
  ibm:       { a: 29.3,  b: 29.42, len: 4, sway: [0.6, 0, 0], ...job },
  mail:      { a: 44,    b: 42.6,  len: 5, sway: [0.5, 0, 0], ...job },
  'mail-en': { a: 44,    b: 42.6,  len: 5, sway: [0.5, 0, 0], lang: 'en', ...job },
  tape:      { a: 3.5,   b: 2.6,   len: 5, d: [1600, 600], p: [780, 600] },
};
