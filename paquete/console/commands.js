// The console's commands, as a pure function of the line typed and the state of the packet
// at that moment. Returns { lines, action? }; action is what the page is asked to do:
// { type: 'dport', value } | { type: 'zoom', factor, x?, y? } (factor null: back) |
// { type: 'capture' } | { type: 'clear' } | { type: 'close' }.
// Nothing is evaluated and nothing is sent anywhere.
import { hexdump, hex, ADDR } from '../core/packet.js';
import { STAGES } from '../core/timeline.js';

// One hop per era: documentation addresses (RFC 5737), names under .example (RFC 2606).
export const HOPS = [
  ['spectrum', '192.0.2.1'], ['mainframe', '192.0.2.6'], ['mx', '198.51.100.8'], ['switch', '198.51.100.11'], ['perimeter', '198.51.100.16'],
  ['aks', '203.0.113.19'], ['openshift', '203.0.113.17'], ['pod', '203.0.113.12'], ['fleet', '203.0.113.21'], ['jose', ADDR.server.join('.')],
];

const T = {
  es: {
    help: ['help        esta lista', 'ttl         cuántos saltos te quedan', 'traceroute  el camino, época a época', 'set dport N cambia el puerto de destino',
      'hexdump     los bytes, ahora mismo', 'zoom F [x y] acerca la imagen (F > 1), hacia el paquete o un punto; zoom reset', 'clear, exit', 'Y alguna cosa más que no se anuncia.'],
    noIp: (stage) => (stage === 0 ? 'Sin TTL: en 1986 eres sonido en una cinta. La cinta no tiene TTL, tiene volumen.' : 'Sin TTL: ahora eres EBCDIC en la cola de un mainframe. La cabecera IP llega en 2008.'),
    ttl: (ttl) => [`TTL ${ttl}. Saltos gastados: ${64 - ttl}.`, 'Cada router resta uno; al llegar a 0 te descarta y avisa con un ICMP Time Exceeded. Así funciona traceroute.'],
    back: (ttl) => [`TTL ${ttl}. Esto ya es la respuesta, recién salida del servidor.`],
    trace: 'traceroute a jose (198.51.100.20), 10 saltos como mucho',
    years: 'años', here: '◀ estás aquí',
    usage: 'uso: set dport N (1-65535)',
    zoomUsage: 'uso: zoom F [x y] (F mayor que 0; x, y en píxeles) o zoom reset',
    zoom: (f) => (f === null ? 'La imagen vuelve a como estaba.' : `zoom ×${String(f).replace('.', ',')}: cada época tiene su tope.`),
    port: (n) => [`dport = ${n}. Volvemos al perímetro: mira lo que te hace.`],
    closed: { 22: 'SSH no. Ningún paquete abre sesión en este perímetro.', 80: 'El 80 queda detrás del balanceador. Aquí fuera se habla con el 23 o con el 443.' },
    filtered: (n) => `El ${n} no está en este cortafuegos. Prueba 23 (a ver qué pasa) o 443.`,
    empty: 'nada que mostrar todavía',
    tape: ['R Tape loading error, 0:1', 'A unos 1500 bit/s, la respuesta de este viaje serían más de treinta segundos de pitidos. Rebobina.'],
    loop: ['64 bytes from 127.0.0.1: icmp_seq=1 ttl=64 time=0.041 ms', 'El loopback nunca pierde un paquete: no sale de casa. RFC 1122 se lo prohíbe.'],
    ping: 'Desde esta página no sale nada. Ni un ping. Prueba con 127.0.0.1.',
    whois: ['NetRange: 192.0.2.0 - 192.0.2.255', 'NetName:  TEST-NET-1 (RFC 5737)', 'Reservada para documentación: eres, oficialmente, un ejemplo.'],
    whoisOther: 'Solo conozco direcciones de documentación. Prueba whois 192.0.2.86.',
    sudo: ['guest is not in the sudoers file. This incident will be reported.', '(A /dev/null: de tu navegador no sale nada.)'],
    udp: ['Te contaría un chiste sobre UDP, pero quizá no te llegue.'],
    vim: ['E37: No write since last change (add ! to override)'],
    dump: ['tcpdump: escuchando detrás del balanceador, link-type EN10MB (Ethernet)', 'Descargando jose.pcap.', 'Aviso: las tramas cortas se rellenan. No todo el mundo rellena con ceros (CVE-2003-0001).'],
    unknown: [(c) => `${c}: orden no encontrada. Verdad 3 de la RFC 1925: con suficiente empuje, los cerdos vuelan. Esta orden, no.`,
      (c) => `${c}: orden no encontrada. Has probado a apagarlo y encenderlo. Yo aún no. help`,
      (c) => `${c}: orden no encontrada. No es el DNS. Esta vez. help`],
  },
  en: {
    help: ['help        this list', 'ttl         how many hops you have left', 'traceroute  the road, era by era', 'set dport N change the destination port',
      'hexdump     the bytes, right now', 'zoom F [x y] come closer (F > 1), towards the packet or a point; zoom reset', 'clear, exit', 'And a thing or two that are not advertised.'],
    noIp: (stage) => (stage === 0 ? 'No TTL: in 1986 you are sound on a tape. A tape has no TTL, it has a volume.' : 'No TTL: right now you are EBCDIC in a mainframe queue. The IP header arrives in 2008.'),
    ttl: (ttl) => [`TTL ${ttl}. Hops spent: ${64 - ttl}.`, 'Every router takes one off; at 0 it drops you and says so with an ICMP Time Exceeded. That is how traceroute works.'],
    back: (ttl) => [`TTL ${ttl}. This is already the answer, fresh from the server.`],
    trace: 'traceroute to jose (198.51.100.20), 10 hops max',
    years: 'years', here: '◀ you are here',
    usage: 'usage: set dport N (1-65535)',
    zoomUsage: 'usage: zoom F [x y] (F above 0; x, y in pixels) or zoom reset',
    zoom: (f) => (f === null ? 'The picture is back as it was.' : `zoom ×${f}: each era has its limit.`),
    port: (n) => [`dport = ${n}. Back to the perimeter: watch what it does to you.`],
    closed: { 22: 'No SSH. No packet gets a shell at this perimeter.', 80: 'Port 80 lives behind the balancer. Out here it is 23 or 443.' },
    filtered: (n) => `This firewall has never heard of ${n}. Try 23 (see what happens) or 443.`,
    empty: 'nothing to show yet',
    tape: ['R Tape loading error, 0:1', 'At about 1500 bit/s, the answer to this journey would be over thirty seconds of screeching. Rewind.'],
    loop: ['64 bytes from 127.0.0.1: icmp_seq=1 ttl=64 time=0.041 ms', 'Loopback never loses a packet: it never leaves home. RFC 1122 forbids it.'],
    ping: 'Nothing leaves this page. Not even a ping. Try 127.0.0.1.',
    whois: ['NetRange: 192.0.2.0 - 192.0.2.255', 'NetName:  TEST-NET-1 (RFC 5737)', 'Reserved for documentation: you are, officially, an example.'],
    whoisOther: 'I only know documentation addresses. Try whois 192.0.2.86.',
    sudo: ['guest is not in the sudoers file. This incident will be reported.', '(To /dev/null: nothing leaves your browser.)'],
    udp: ['I would tell you a UDP joke, but you might not get it.'],
    vim: ['E37: No write since last change (add ! to override)'],
    dump: ['tcpdump: listening behind the balancer, link-type EN10MB (Ethernet)', 'Downloading jose.pcap.', 'Note: short frames get padded. Not everyone pads with zeros (CVE-2003-0001).'],
    unknown: [(c) => `${c}: command not found. RFC 1925, truth 3: with sufficient thrust, pigs fly. This command does not.`,
      (c) => `${c}: command not found. Have you tried turning it off and on again? I have not. help`,
      (c) => `${c}: command not found. It is not DNS. This time. help`],
  },
};

function traceroute(state, t) {
  return [t.trace, ...STAGES.map((stage, n) => {
    const [name, address] = HOPS[n];
    const years = `${stage.year - STAGES[0].year} ${t.years}`;
    const here = n === state.stage;
    // a phone held upright has no room for the domain nor for the words of the mark
    if (state.narrow) return `${String(n + 1).padStart(2)} ${name.padEnd(9)} ${address.padEnd(13)} ${years}${here ? ' ◀' : ''}`;
    return `${String(n + 1).padStart(2)}  ${`${name}.example`.padEnd(18)} (${address})  ${years}${here ? `  ${t.here}` : ''}`;
  })];
}

function ttl(state, t) {
  const ip = state.packet?.layers.find((l) => l.name === 'IPv4');
  if (!ip) return [t.noIp(state.stage)];
  const value = state.packet.bytes[ip.start + 8];
  const source = state.packet.bytes.slice(ip.start + 12, ip.start + 16);
  return source.join() === ADDR.server.join() ? t.back(value) : t.ttl(value);
}

function dump(state, t) {
  const p = state.packet;
  if (!p) return [t.empty];
  const width = state.narrow ? 8 : 16;
  const layers = p.layers.map((l) => `${l.name} ${l.length}`).join(' · ');
  return [layers, ...hexdump(p, width).map((row) => {
    // a byte not decided yet is shown as the panel shows it
    const cells = row.bytes.map((b, k) => (p.unknown?.includes(row.offset + k) ? '??' : hex(b)));
    const text = Array.from(row.text, (c, k) => (p.unknown?.includes(row.offset + k) ? '?' : c)).join('');
    return `${row.offset.toString(16).padStart(4, '0')}  ${cells.join(' ').padEnd(width * 3 - 1)}  ${text}`;
  })];
}

// state: { lang, stage, packet, narrow }
export function run(input, state) {
  const t = T[state.lang] ?? T.en;
  const line = input.trim().replace(/\s+/g, ' ');
  if (!line) return { lines: [] };
  const [word, ...args] = line.toLowerCase().split(' ');
  const say = (lines, action) => (action ? { lines, action } : { lines });

  if (word === 'help' || word === 'ayuda' || word === '?') return say(t.help);
  if (word === 'ttl') return say(ttl(state, t));
  if (word === 'traceroute' || word === 'tracert') return say(traceroute(state, t));
  if (word === 'hexdump' || word === 'xxd') return say(dump(state, t));
  if (word === 'set') {
    const n = args[0] === 'dport' && /^\d+$/.test(args[1] ?? '') ? Number(args[1]) : 0;
    if (n < 1 || n > 65535) return say([t.usage]);
    if (n === 23 || n === 443) return say(t.port(n), { type: 'dport', value: n });
    return say([Object.hasOwn(t.closed, n) ? t.closed[n] : t.filtered(n)]);
  }
  if (word === 'zoom') {
    if (args.join(' ') === 'reset') return say([t.zoom(null)], { type: 'zoom', factor: null });
    const [factor, x, y] = args.map(Number);
    if (!(factor > 0) || !Number.isFinite(factor) || (args.length !== 1 && (args.length !== 3 || !Number.isFinite(x) || !Number.isFinite(y)))) return say([t.zoomUsage]);
    return say([t.zoom(factor)], { type: 'zoom', factor, ...(args.length === 3 && { x, y }) });
  }
  if (word === 'clear') return say([], { type: 'clear' });
  if (word === 'exit' || word === 'quit' || word === 'salir' || word === ':q!' || word === ':wq') return say([], { type: 'close' });

  // what is not on the list
  if (word === 'load') return say(t.tape);
  if (word === 'ping') return say(args[0] === '127.0.0.1' || args[0] === 'localhost' ? t.loop : [t.ping]);
  if (word === 'whois') return say(/^192\.0\.2\.\d{1,3}$/.test(args[0] ?? '') ? t.whois : [t.whoisOther]);
  if (word === 'sudo') return say(t.sudo);
  if (word === 'udp') return say(t.udp);
  if (word === ':q' || word === 'vim' || word === 'vi') return say(t.vim);
  if (word === 'tcpdump' || word === 'wireshark' || line.toLowerCase() === 'wget jose.pcap') return say(t.dump, { type: 'capture' });

  const name = line.split(' ')[0].slice(0, 24);
  return say([t.unknown[name.length % t.unknown.length](name)]);
}
