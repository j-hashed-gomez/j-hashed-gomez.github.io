// Same language as the CV (resume.js): its cookie, otherwise English. ?lang wins and is
// remembered in that cookie.
export function pickLanguage(forced, cookie) {
  if (forced) return forced;
  const m = cookie.match(/(?:^|; )selectedLanguage=([^;]*)/);
  return m && (m[1] === 'es' || m[1] === 'en') ? m[1] : 'en';
}

export const STRINGS = {
  es: {
    title: 'GET /jose · el viaje de una petición',
    cv: 'Ir al CV',
    soundOn: 'Sonido activado',
    soundOff: 'Sonido apagado',
    sound: 'Sonido',
    hex: 'Bytes',
    hexTitle: 'El paquete, ahora',
    route: 'Ruta',
    you: 'Eres esta petición. Cuarenta años de viaje.',
    move: 'Rueda o flechas para avanzar · ratón para mirar · Espacio para actuar',
    moveTouch: 'Desliza para avanzar · de lado para mirar · toca para actuar',
    openHint: 'Clic o Espacio: abre el paquete',
    strikeHint: 'Clic o Espacio: golpea',
    strikeHintTouch: 'Toca: golpea',
    replicaHint: 'Clic o Espacio: salta a una réplica sana',
    replicaHintTouch: 'Toca una réplica sana',
    openHintTouch: 'Toca: abre el paquete',
    shareHint: 'Pulsa una torre: van todas a ella · Espacio: repartirlas',
    shareHintTouch: 'Toca una torre y van todas, o fuera para repartirlas',
    unfoldHint: 'Clic o Espacio: despliega la respuesta',
    unfoldHintTouch: 'Toca: despliega la respuesta',
    recreation: 'Los incidentes y averías de este viaje son recreaciones.',
    sinceWhen: 'Donde empezó todo',
    answer: 'La respuesta a tu petición',
    seeCv: 'Ver CV',
    again: 'Repetir',
    noGl: 'Este viaje necesita WebGL 2 y este navegador no lo tiene disponible.',
    lost: 'El navegador ha perdido el contexto gráfico.',
    stage: 'Etapa',
  },
  en: {
    title: 'GET /jose · the journey of a request',
    cv: 'Go to the CV',
    soundOn: 'Sound on',
    soundOff: 'Sound off',
    sound: 'Sound',
    hex: 'Bytes',
    hexTitle: 'The packet, right now',
    route: 'Route',
    you: 'You are this request. Forty years of travel.',
    move: 'Wheel or arrows to move · mouse to look · Space to act',
    moveTouch: 'Swipe to move · sideways to look · tap to act',
    openHint: 'Click or Space: open the packet',
    strikeHint: 'Click or Space: strike',
    strikeHintTouch: 'Tap: strike',
    replicaHint: 'Click or Space: jump to a healthy replica',
    replicaHintTouch: 'Tap a healthy replica',
    openHintTouch: 'Tap: open the packet',
    shareHint: 'Press a tower: all go to it · Space: share them',
    shareHintTouch: 'Tap a tower to send all, or elsewhere to share',
    unfoldHint: 'Click or Space: unfold the response',
    unfoldHintTouch: 'Tap: unfold the response',
    recreation: 'The incidents and breakdowns on this journey are recreations.',
    sinceWhen: 'Where it all began',
    answer: 'The answer to your request',
    seeCv: 'View CV',
    again: 'Replay',
    noGl: 'This journey needs WebGL 2 and this browser does not have it available.',
    lost: 'The browser lost the graphics context.',
    stage: 'Stage',
  },
};

// What to show at the end of a stage, read from resume-data.js (never copied here).
export function stageCard(data, stage, lang) {
  const first = (s) => String(s || '').split(/(?<=[.!?])\s+/)[0];
  if (!data) return null;
  if (!stage.job) {
    const about = data.about?.[lang]?.[0];
    return about ? { title: STRINGS[lang].sinceWhen, company: stage.place, period: String(stage.year), text: first(about), stack: [] } : null;
  }
  const job = data.experience?.find((e) => e.id === stage.job);
  if (!job) return null;
  return { title: job.title[lang], company: job.company, period: job.period[lang], text: first(job.description[lang]), stack: job.stack };
}
