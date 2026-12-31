// The piece as a function of time: which stage, how far into it, and which
// transition is under way. Everything on screen derives from these values.
import { clamp } from './math.js';

export const STAGES = [
  { id: '01-spectrum', year: 1986, place: 'Spectrum 128K', job: null, dur: 19 },
  { id: '02-mainframe', year: 2006, place: 'IBM', job: 'ibm_2006', dur: 17 },
  { id: '03-valnera', year: 2008, place: 'Valnera', job: 'valnera_2008', dur: 17 },
  { id: '04-ambar', year: 2011, place: 'Ambar', job: 'ambar_2011', dur: 17 },
  { id: '05-atos', year: 2016, place: 'Atos', job: 'atos_2016', dur: 18 },
  { id: '06-monolith', year: 2019, place: 'Ingram Micro Cloud', job: 'ingram_cloud_2019', dur: 22 },
  { id: '07-openshift', year: 2021, place: 'Red Hat', job: 'redhat_2021', dur: 16 },
  { id: '08-city', year: 2022, place: 'Ingram Micro Cloud', job: 'ingram_sre_2022', dur: 18 },
  { id: '09-fleet', year: 2025, place: 'CloudAppi', job: 'cloudappi_2025', dur: 15 },
  { id: '10-arrival', year: 2026, place: 'CloudBlue', job: 'cloudblue_2026', dur: 21 },
];

export const OUT = 3.6; // seconds of a transition spent in the old stage
export const IN = 1.6; // and in the new one

export const STARTS = STAGES.reduce((a, s, i) => (a.push(i ? a[i - 1] + STAGES[i - 1].dur : 0), a), []);
export const TOTAL = STARTS[STAGES.length - 1] + STAGES[STAGES.length - 1].dur;

// Time at which a jump to a stage lands: the transition into it is over.
export const landing = (i) => (i === 0 ? 0 : STARTS[i] + IN + 0.001);

export function locate(time) {
  const t = clamp(time, 0, TOTAL);
  let i = STAGES.length - 1;
  while (i > 0 && t < STARTS[i]) i--;
  const u = t - STARTS[i];
  const dur = STAGES[i].dur;
  let from = i;
  let to = i;
  let mix = 0;
  if (i < STAGES.length - 1 && u > dur - OUT) {
    to = i + 1;
    mix = (u - (dur - OUT)) / (OUT + IN);
  } else if (i > 0 && u < IN) {
    from = i - 1;
    mix = (OUT + u) / (OUT + IN);
  }
  return { t, i, u, dur, from, to, mix: clamp(mix) };
}
