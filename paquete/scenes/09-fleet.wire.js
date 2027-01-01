// What is on the wire: fifteen connections, each from its own source port and with its own
// sequence number, all asking the same. The capture is taken behind the balancer, so the
// address tells which destination each one was given. A destination whose queue is full
// lets the SYN go unanswered; it is sent again after a second, and then the balancer hands
// it to another one. Addresses are reserved for documentation (RFC 5737).
import { packetAt, ethernetFrame, ascii, ADDR, REQUEST } from '../core/packet.js';
import { story, assign, COPIES, AUTO } from './09-fleet.layout.js';

export const DEST = [1, 2, 3, 4, 5].map((n) => [203, 0, 113, 20 + n]);
export const dotted = (a) => a.join('.');

const SYN = 0x02, ACK = 0x10, SYN_ACK = 0x12, PSH_ACK = 0x18;
const TTL = 58; // six hops behind it

export const sportOf = (i) => 49160 + i;
export const seqOf = (i) => (0x07e90000 + Math.imul(i + 1, 0x9e3779b1)) >>> 0;
// the destination's own starting number for that connection
export const isnOf = (i, client) => (0x07ea0000 + Math.imul(client + 1, 0x7f4a7c15) + Math.imul(i, 64013)) >>> 0;

// kind: 'syn', 'get' (the request), 'ack' (the third of the handshake) or 'synack' (the
// destination's answer, going the other way).
export function frame(i, client, { syn = false, kind = syn ? 'syn' : 'get', id = 2050 + i } = {}) {
  const next = (seqOf(i) + 1) >>> 0, theirs = (isnOf(i, client) + 1) >>> 0;
  const back = kind === 'synack';
  const f = ethernetFrame(back
    ? { payload: [], ttl: 64, src: DEST[client], dst: ADDR.client, sport: 80, dport: sportOf(i), seq: isnOf(i, client), ack: next, flags: SYN_ACK, id }
    : {
      payload: kind === 'get' ? ascii(REQUEST) : [], ttl: TTL, dst: DEST[client], sport: sportOf(i), dport: 80,
      seq: kind === 'syn' ? seqOf(i) : next, ack: kind === 'syn' ? 0 : theirs, flags: kind === 'syn' ? SYN : kind === 'ack' ? ACK : PSH_ACK, id,
    });
  // on the way back the two cards change places
  const eth = back ? [...ADDR.clientMac, ...ADDR.gatewayMac, 0x08, 0x00] : f.eth;
  return { ...f, eth, bytes: [...eth, ...f.ip, ...f.tcp, ...f.payload] };
}

// Every frame of the stage, in order, with its time in seconds into the stage.
export function capture(decision) {
  const s = story(decision);
  const out = [];
  const add = (at, event, i, client, opts = {}) => out.push({ at, event, copy: i, client, ...frame(i, client, opts) });
  assign(s).forEach((a, i) => {
    const first = s.poor ? s.flooded : a.client;
    add(s.at + i * 0.002, 'syn', i, first, { syn: true });
    // the answer to the SYN that got through, the ACK that closes the handshake, the request
    // (the handshake takes milliseconds; the request leaves when the copy is seen to arrive)
    const open = (sent, at) => {
      add(sent + 0.0018, 'synack', i, a.client, { kind: 'synack', id: 3000 + i });
      add(sent + 0.0019, 'ack', i, a.client, { kind: 'ack', id: 2130 + i });
      add(at, 'get', i, a.client, { id: 2070 + i });
    };
    if (a.queue === null) {
      open(s.at + i * 0.002, s.poor ? s.at + 1.1 : s.land);
    } else {
      add(s.at + 1 + i * 0.002, 'retransmit', i, first, { syn: true, id: 2090 + i });
      add(s.again + i * 0.002, 'redispatch', i, a.client, { syn: true, id: 2110 + i });
      open(s.again + i * 0.002, s.land);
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
  // what the visitor chose stays chosen when the journey is wound back past the choice (it
  // will happen again at the same instant), so the record tells the same as the engine's
  const chosen = decision ? s.value : (choices.share ?? null);
  const told = decision || chosen === null ? s : story({ value: chosen, at: AUTO });
  const record = {
    share: chosen,
    copies: assign(told).map((a, i) => ({ sport: sportOf(i), seq: seqOf(i), to: dotted(DEST[a.client]), waited: a.queue !== null })),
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
