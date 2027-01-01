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
    soundWaitsTap: 'Toca para oírlo. Sonido esperando un toque',
    soundWaitsClick: 'Pulsa para oírlo. Sonido esperando un toque',
    soundTap: 'Toca para oírlo',
    soundClick: 'Pulsa para oírlo',
    sound: 'Sonido',
    hex: 'Bytes',
    hexTitle: 'El paquete, ahora',
    route: 'Ruta',
    you: 'Eres esta petición. Cuarenta años de viaje.',
    move: 'Flechas o los años para avanzar · la rueda hace zoom · Espacio para actuar',
    moveTouch: 'Desliza para avanzar · pellizca para hacer zoom · toca para actuar',
    zoomWhat: 'La rueda hace zoom · para avanzar: ← → o Mayús + rueda',
    zoomWhatTouch: 'Pellizca para hacer zoom · desliza para avanzar',
    zoomMove: '← → para avanzar · arrastra para moverte',
    zoomMoveTouch: 'dos dedos para moverte',
    zoomReset: 'Restablecer',
    zoomWaits: 'El zoom vuelve tras el cambio de época',
    openHint: 'Clic o Espacio: abre el paquete',
    strikeHint: 'Clic o Espacio: golpea',
    strikeHintTouch: 'Toca: golpea',
    retryHint: 'Clic o Espacio: vuelve a intentarlo',
    retryHintTouch: 'Toca: vuelve a intentarlo',
    openHintTouch: 'Toca: abre el paquete',
    priorityHint: 'Elige la prioridad de tu trabajo · Espacio: normal',
    priorityHintTouch: 'Toca la prioridad de tu trabajo',
    volumeHint: 'Clic o Espacio: fija el volumen de la cinta',
    volumeHintTouch: 'Toca: fija el volumen de la cinta',
    placeHint: 'Coloca las capas, de abajo arriba: clic en una',
    placeHintTouch: 'Coloca las capas, de abajo arriba: toca una',
    replicaHint: 'Clic o Espacio: salta a una réplica sana',
    replicaHintTouch: 'Toca una réplica sana',
    shareHint: 'Pulsa una torre: van todas a ella · Espacio: repartirlas',
    shareHintTouch: 'Toca una torre: van todas a ella · Toca fuera: se reparten',
    unfoldHint: 'Clic o Espacio: despliega la respuesta',
    unfoldHintTouch: 'Toca: despliega la respuesta',
    recreation: 'Los incidentes y averías de este viaje son recreaciones.',
    sinceWhen: 'Donde empezó todo',
    answer: 'La respuesta a tu petición',
    seeCv: 'Ver CV',
    again: 'Repetir',
    vlanHint: 'Elige por qué VLAN entra tu trama · Espacio: la 20',
    vlanHintTouch: 'Toca la VLAN por la que entra tu trama',
    noGl: 'Este viaje necesita WebGL 2 y este navegador no lo tiene disponible.',
    lost: 'El navegador ha perdido el contexto gráfico.',
    stage: 'Etapa',
    portHint: 'Elige puerto: 23 o 443 · Espacio: 443',
    portHintTouch: 'Toca un puerto: 23 o 443',
  },
  en: {
    title: 'GET /jose · the journey of a request',
    cv: 'Go to the CV',
    soundOn: 'Sound on',
    soundOff: 'Sound off',
    soundWaitsTap: 'Tap to turn sound on',
    soundWaitsClick: 'Click to turn sound on',
    soundTap: 'Tap for sound',
    soundClick: 'Click for sound',
    sound: 'Sound',
    hex: 'Bytes',
    hexTitle: 'The packet, right now',
    route: 'Route',
    you: 'You are this request. Forty years of travel.',
    move: 'Arrows or the years to move · the wheel zooms · Space to act',
    moveTouch: 'Swipe to move · pinch to zoom · tap to act',
    zoomWhat: 'The wheel zooms · to move: ← → or Shift + wheel',
    zoomWhatTouch: 'Pinch to zoom · swipe to move',
    zoomMove: '← → to move · drag to look around',
    zoomMoveTouch: 'two fingers to look around',
    zoomReset: 'Reset',
    zoomWaits: 'Zoom returns once the era has changed',
    openHint: 'Click or Space: open the packet',
    strikeHint: 'Click or Space: strike',
    strikeHintTouch: 'Tap: strike',
    retryHint: 'Click or Space: try again',
    retryHintTouch: 'Tap: try again',
    openHintTouch: 'Tap: open the packet',
    priorityHint: 'Pick your job’s priority · Space: normal',
    priorityHintTouch: 'Tap your job’s priority',
    volumeHint: 'Click or Space: set the tape volume',
    volumeHintTouch: 'Tap: set the tape volume',
    placeHint: 'Place the layers, bottom first: click one',
    placeHintTouch: 'Place the layers, bottom first: tap one',
    replicaHint: 'Click or Space: jump to a healthy replica',
    replicaHintTouch: 'Tap a healthy replica',
    shareHint: 'Pick a tower to send them all there · Space: spread them out',
    shareHintTouch: 'Tap a tower: all go there · Tap outside: spread them',
    unfoldHint: 'Click or Space: unfold the response',
    unfoldHintTouch: 'Tap: unfold the response',
    recreation: 'The incidents and breakdowns on this journey are recreations.',
    sinceWhen: 'Where it all began',
    answer: 'The answer to your request',
    seeCv: 'View CV',
    again: 'Replay',
    vlanHint: 'Pick the VLAN your frame enters on · Space: 20',
    vlanHintTouch: 'Tap the VLAN your frame enters on',
    noGl: 'This journey needs WebGL 2 and this browser does not have it available.',
    lost: 'The browser lost the graphics context.',
    stage: 'Stage',
    portHint: 'Pick a port: 23 or 443 · Space: 443',
    portHintTouch: 'Tap a port: 23 or 443',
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
