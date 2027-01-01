// What is on the wire: fifteen connections, each from its own source port and with its own
// sequence number, all asking the same. The capture is taken behind the balancer, so the
// address tells which destination each one was given. A destination whose queue is full
// lets the SYN go unanswered; it is sent again after a second, and then the balancer hands
// it to another one. Addresses are reserved for documentation (RFC 5737).
import { packetAt, ethernetFrame, ascii, REQUEST } from '../core/packet.js';
import { story, assign, COPIES } from './09-fleet.layout.js';

export const DEST = [1, 2, 3, 4, 5].map((n) => [203, 0, 113, 20 + n]);
export const dotted = (a) => a.join('.');

const SYN = 0x02, PSH_ACK = 0x18;
const TTL = 58; // six hops behind it

export const sportOf = (i) => 49160 + i;
export const seqOf = (i) => (0x07e90000 + Math.imul(i + 1, 0x9e3779b1)) >>> 0;
const ackOf = (client) => (0x07ea0000 + Math.imul(client + 1, 0x7f4a7c15)) >>> 0;

export function frame(i, client, { syn = false, id = 2050 + i } = {}) {
  const f = ethernetFrame({
    payload: syn ? [] : ascii(REQUEST), ttl: TTL, dst: DEST[client], sport: sportOf(i), dport: 80,
    seq: syn ? seqOf(i) : (seqOf(i) + 1) >>> 0, ack: syn ? 0 : ackOf(client), flags: syn ? SYN : PSH_ACK, id,
  });
  return { ...f, bytes: [...f.eth, ...f.ip, ...f.tcp, ...f.payload] };
}

// Every frame of the stage, in order, with its time in seconds into the stage.
export function capture(decision) {
  const s = story(decision);
  const out = [];
  const add = (at, event, i, client, opts = {}) => out.push({ at, event, copy: i, client, ...frame(i, client, opts) });
  assign(s).forEach((a, i) => {
    const first = s.poor ? s.flooded : a.client;
    add(s.at + i * 0.002, 'syn', i, first, { syn: true });
    if (a.queue === null) {
      add(s.poor ? s.at + 1.1 : s.land, 'get', i, a.client, { id: 2070 + i });
    } else {
      add(s.at + 1 + i * 0.002, 'retransmit', i, first, { syn: true, id: 2090 + i });
      add(s.again + i * 0.002, 'redispatch', i, a.client, { syn: true, id: 2110 + i });
      add(s.land, 'get', i, a.client, { id: 2070 + i });
    }
  });
  return out.sort((a, b) => a.at - b.at || a.copy - b.copy);
}

// The twelve bytes each copy shows: the start of its own TCP header as it is at u. Source
// port, destination port, sequence number and the number it acknowledges.
export function face(i, u, s) {
  const a = assign(s)[i];
  const asked = u >= s.at;
  const answered = u >= (s.poor && a.queue === null ? s.at + 1.1 : s.land);
  const client = s.poor && a.queue !== null && u < s.again ? s.flooded : a.client;
  const f = frame(i, asked ? client : a.client, { syn: !answered });
  return f.tcp.slice(0, 12);
}

// What the packet is at u seconds into the stage: the request the others are copies of,
// with the visitor's choice and what became of each copy.
export function packetNow(u, decision, choices = {}) {
  const s = story(decision);
  const base = packetAt(8, choices);
  const record = {
    share: decision ? s.value : null,
    copies: assign(s).map((a, i) => ({ sport: sportOf(i), seq: seqOf(i), to: dotted(DEST[a.client]), waited: a.queue !== null })),
  };
  let note = base.note;
  const range = `${sportOf(0)}–${sportOf(COPIES - 1)}`;
  if (u >= s.land) note = { es: `${COPIES} conexiones atendidas a la vez · puertos ${range} · TTL ${TTL}`, en: `${COPIES} connections served at once · ports ${range} · TTL ${TTL}` };
  else if (s.poor && u >= s.again) note = { es: `el balanceador reenvía los SYN a destinos libres · TTL ${TTL}`, en: `the balancer hands the SYNs to idle destinations · TTL ${TTL}` };
  else if (s.poor && u >= s.at) note = { es: `todas a ${dotted(DEST[s.flooded])}:80 · cola llena · TTL ${TTL}`, en: `all to ${dotted(DEST[s.flooded])}:80 · queue full · TTL ${TTL}` };
  else if (u >= 3) note = { es: `la misma petición, ${COPIES} conexiones · puertos ${range} · TTL ${TTL}`, en: `one request, ${COPIES} connections · ports ${range} · TTL ${TTL}` };
  return { ...base, note, record };
}

// The one quiet line on screen, only while something is wrong.
export function readout(u, decision, lang) {
  const s = story(decision);
  if (!s.poor || u < s.at + 0.7 || u >= s.land) return null;
  const es = lang === 'es';
  const to = `SYN → ${dotted(DEST[s.flooded])}:80`;
  if (u >= s.again) return { text: es ? 'el balanceador los reparte entre los libres' : 'the balancer shares them among the idle ones', bad: false };
  if (u >= s.at + 1) return { text: `${to} · ${es ? 'cola llena · reintento a 1 s' : 'queue full · retry after 1 s'}`, bad: true };
  return { text: `${to} · ${es ? 'cola llena' : 'queue full'}`, bad: true };
}
