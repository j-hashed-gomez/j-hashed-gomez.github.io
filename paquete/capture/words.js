// The words inside jose.pcap, in the language of the page. Every sentence about what
// happened comes from a decision of this visit or from what the scene did by itself.
const hexOf = (bytes) => bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ');

export const WORDS = {
  es: {
    section: 'GET /jose: una petición y sus cuarenta años de viaje. Es una recreación. La captura se toma en el servidor, detrás del balanceador que termina el TLS (interfaz 0), por eso el HTTP se lee sin claves. El balanceador conserva la dirección del cliente. Las demás interfaces son capturas anteriores del mismo viaje, tomadas en otros puntos y unidas a esta: sus fechas son los años del recorrido. Direcciones de documentación (RFC 5737 y 7042).',
    interfaces: {
      main: ['detras-del-balanceador', 'Lado del servidor, detrás del balanceador que termina el TLS. Aquí se toma la captura.'],
      mail: ['2008-correo', 'Toma anterior: el servidor de correo.'],
      trunk: ['2011-switch', 'Toma anterior: el puerto del switch donde la trama recibe su etiqueta 802.1Q.'],
      wall: ['2016-perimetro', 'Toma anterior: el cortafuegos del perímetro, antes y después del balanceador.'],
      city: ['2022-replicas', 'Toma anterior: las conexiones del balanceador a las réplicas.'],
      fleet: ['2025-destinos', 'Toma anterior: las copias de la petición hacia cinco destinos.'],
    },
    arrived: 'Así ha llegado hasta aquí:',
    tape: (volume, loads, bytes) => `1986 · bloque de cinta, ${volume === null ? 'volumen ajustado solo' : `volumen ${volume} %`}, ${loads > 1 ? 'cargado a la segunda (antes, R Tape loading error)' : 'cargado a la primera'}: ${hexOf(bytes)}`,
    ebcdic: (prio, chosen, bytes) => `2006 · en EBCDIC (CP037), prioridad ${['', 'alta', 'normal', 'baja'][prio]}${chosen ? '' : ' (por defecto)'}: ${hexOf(bytes)}`,
    strike: (struck) => `2019 · el monolito ${struck ? 'se rompió al golpearlo' : 'se rompió solo'} en microservicios.`,
    layers: (order) => `2021 · capas de la imagen ${order ? `probadas en este orden: ${order.split('').join(', ')}` : 'colocadas solas, en orden'}.`,
    replica: (value) => `2022 · el pod cayó; ${value === 1 ? 'se insistió en el mismo y al final respondió otra réplica' : value === null ? 'el cliente pasó solo a una réplica sana' : 'se saltó a una réplica sana'}.`,
    share: (value) => `2025 · la petición se multiplicó; ${value === null ? 'las copias se repartieron solas' : value === 6 ? 'repartiste las copias entre los cinco destinos' : `enviaste todas las copias al destino ${value}: cola llena y reparto del balanceador`}.`,
    answer: 'La respuesta: 200 OK con el CV en texto. Seguir → flujo TCP.',
    greylisted: 'Greylisting: el primer intento se rechaza con un 451 y pide volver más tarde.',
    early: 'Demasiado pronto: 451 otra vez.',
    later: 'Reintento pasado el plazo: ahora lo aceptan.',
    dropped: (vlan) => `Etiquetada en la VLAN ${vlan}, que el trunk no transporta: se descarta en el puerto.`,
    resent: 'Retransmitida en la VLAN 20 al vencer el temporizador.',
    tagged: (vlan) => `Trama etiquetada en la VLAN ${vlan}.`,
    telnet: 'Puerto 23: en claro. El cortafuegos responde con un RST.',
    sealed: 'Puerto 443: la petición va cifrada (TLS 1.3). El balanceador lo termina.',
    handshake: 'Negociación TLS 1.3 reconstruida: el viaje solo enseña la petición cifrada. Los números aleatorios y las claves públicas son inventados y lo que iría cifrado es relleno, así que no se puede descifrar.',
    opened: (vlan) => `Esta conexión se abrió antes de que el puerto pasara a la VLAN ${vlan}, cuando etiquetaba en la 20. Por eso la negociación va en la 20 y solo se pierde la trama de datos.`,
  },
  en: {
    section: 'GET /jose: one request and its forty years of travel. It is a recreation. The capture is taken on the server side, behind the balancer that ends TLS (interface 0), so HTTP reads without keys. The balancer keeps the client address. The other interfaces are earlier captures of the same journey, taken elsewhere and merged into this one: their dates are the years along the way. Documentation addresses (RFC 5737 and 7042).',
    interfaces: {
      main: ['behind-the-balancer', 'Server side, behind the balancer that ends TLS. This is where the capture is taken.'],
      mail: ['2008-mail', 'Earlier tap: the mail server.'],
      trunk: ['2011-switch', 'Earlier tap: the switch port where the frame gets its 802.1Q tag.'],
      wall: ['2016-perimeter', 'Earlier tap: the perimeter firewall, before and after the balancer.'],
      city: ['2022-replicas', 'Earlier tap: the balancer’s connections to the replicas.'],
      fleet: ['2025-destinations', 'Earlier tap: the copies of the request towards five destinations.'],
    },
    arrived: 'How it got here:',
    tape: (volume, loads, bytes) => `1986 · tape block, ${volume === null ? 'volume set by itself' : `volume ${volume}%`}, ${loads > 1 ? 'loaded on the second try (first, R Tape loading error)' : 'loaded first time'}: ${hexOf(bytes)}`,
    ebcdic: (prio, chosen, bytes) => `2006 · in EBCDIC (CP037), ${['', 'high', 'normal', 'low'][prio]} priority${chosen ? '' : ' (default)'}: ${hexOf(bytes)}`,
    strike: (struck) => `2019 · the monolith ${struck ? 'broke under your blow' : 'broke by itself'} into microservices.`,
    layers: (order) => `2021 · image layers ${order ? `tried in this order: ${order.split('').join(', ')}` : 'placed by themselves, in order'}.`,
    replica: (value) => `2022 · the pod went down; ${value === 1 ? 'you insisted on the same one and another replica answered in the end' : value === null ? 'the client moved to a healthy replica by itself' : 'you jumped to a healthy replica'}.`,
    share: (value) => `2025 · the request became many; ${value === null ? 'the copies shared themselves out' : value === 6 ? 'you shared the copies among five destinations' : `you sent every copy to destination ${value}: queue full, and the balancer shared them out`}.`,
    answer: 'The answer: 200 OK with the CV as text. Follow → TCP stream.',
    greylisted: 'Greylisting: the first attempt is turned away with a 451, to come back later.',
    early: 'Too soon: 451 again.',
    later: 'A retry late enough: accepted now.',
    dropped: (vlan) => `Tagged VLAN ${vlan}, which the trunk does not carry: dropped at the port.`,
    resent: 'Sent again on VLAN 20 when the timer ran out.',
    tagged: (vlan) => `Frame tagged VLAN ${vlan}.`,
    telnet: 'Port 23: in the clear. The firewall answers with a RST.',
    sealed: 'Port 443: the request goes sealed (TLS 1.3). The balancer ends it.',
    handshake: 'TLS 1.3 handshake, reconstructed: the journey only shows the sealed request. The random numbers and public keys are made up and what would be encrypted is filler, so nothing here can be decrypted.',
    opened: (vlan) => `This connection was opened before the port moved to VLAN ${vlan}, while it tagged VLAN 20. That is why the handshake is on VLAN 20 and only the data frame is lost.`,
  },
};

// Hidden in the padding of the frames that reach the server (see build.js). ASCII only.
export const ROOT_CAUSE = {
  es: 'causa raiz: 1986, mis padres y un Spectrum',
  en: 'root cause: 1986, my parents gave me a Spectrum',
};
