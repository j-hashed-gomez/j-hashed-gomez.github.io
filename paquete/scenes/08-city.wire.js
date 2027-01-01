// What is really on the wire while a pod goes down: a connection that gets no answer, the
// same SYN sent again after one second and after two more, the client giving up, a new
// connection to another address, and only then the request. Addresses are reserved for
// documentation (RFC 5737); the capture is taken behind the balancer.
import { packetAt, ethernetFrame, ascii, ADDR, REQUEST } from '../core/packet.js';
import { story, FAIL } from './08-city.layout.js';

export const PODS = { 1: [203, 0, 113, 11], 2: [203, 0, 113, 12], 3: [203, 0, 113, 13] };
export const dotted = (a) => a.join('.');

const SYN = 0x02, SYN_ACK = 0x12, ACK = 0x10, PSH_ACK = 0x18;
const TTL = 59; // five hops behind it by now
const SEND = 3.2; // the packet turns to its replica
const SYNS = [FAIL + 0.3, FAIL + 1.3, FAIL + 3.3]; // initial timeout of 1 s, then doubled

function frame({ pod, sport, seq, ack = 0, flags, id, payload = [], back = false }) {
  const f = ethernetFrame({ payload, ttl: back ? 64 : TTL, src: back ? PODS[pod] : ADDR.client, dst: back ? ADDR.client : PODS[pod],
    sport: back ? 80 : sport, dport: back ? sport : 80, seq, ack, flags, id });
  if (back) f.eth = [...ADDR.clientMac, ...ADDR.gatewayMac, 0x08, 0x00];
  return f;
}

// Every frame of the stage, in order, with its time in seconds into the stage.
export function capture(decision) {
  const s = story(decision);
  const out = [];
  const add = (at, event, opts) => {
    const f = frame(opts);
    out.push({ at, event, pod: opts.pod, back: !!opts.back, flags: opts.flags, bytes: [...f.eth, ...f.ip, ...f.tcp, ...f.payload], parts: f });
  };
  // the first try, at the pod that is going down
  const first = { pod: 1, sport: 49153, seq: 2022, flags: SYN };
  SYNS.forEach((at, n) => { if (at < s.at) add(at, n ? 'retransmit' : 'syn', { ...first, id: 2022 + n }); });
  // asked for the same one again: the endpoint is still gone
  if (s.dead) {
    const again = { pod: 1, sport: 49154, seq: 2122, flags: SYN };
    add(s.at, 'syn', { ...again, id: 2030 });
    add(s.at + 1, 'retransmit', { ...again, id: 2031 });
  }
  const conn = { pod: s.target, sport: 49155, seq: 2222 };
  add(s.jump, 'connect', { ...conn, flags: SYN, id: 2040 });
  // the handshake takes milliseconds; the request leaves when the packet is seen to arrive
  add(s.jump + 0.002, 'answer', { ...conn, seq: 8086, ack: 2223, flags: SYN_ACK, id: 1, back: true });
  add(s.jump + 0.0021, 'ack', { ...conn, seq: 2223, ack: 8087, flags: ACK, id: 2041 });
  add(s.land, 'get', { ...conn, seq: 2223, ack: 8087, flags: PSH_ACK, id: 2042, payload: ascii(REQUEST) });
  return out;
}

const model = (parts, note, record) => {
  const names = [['Ethernet', parts.eth], ['IPv4', parts.ip], ['TCP', parts.tcp], ['HTTP', parts.payload]].filter(([, b]) => b.length);
  const bytes = [];
  const layers = names.map(([name, b]) => {
    const layer = { name, start: bytes.length, length: b.length };
    bytes.push(...b);
    return layer;
  });
  return { encoding: 'ip', bytes, layers, note, record };
};

// What the packet is at u seconds into the stage.
export function packetNow(u, decision, choices = {}) {
  const s = story(decision);
  // (only a choice of the visitor is recorded as one; left alone, the client's own retry is noted as that)
  const record = { replica: decision?.by === 'visitor' ? s.value : null, by: decision?.by ?? null, answered: s.target };
  if (u < SEND) return { ...packetAt(7, choices), record };
  const frames = capture(decision).filter((f) => !f.back && f.event !== 'ack');
  // before the first of them has left, it is the one being got ready
  let now = frames[0];
  for (const f of frames) if (f.at <= u) now = f;
  const tries = frames.filter((f) => f.pod === now.pod && f.at <= u && f.parts.tcp[1] === now.parts.tcp[1]).length - 1;
  const address = `${dotted(PODS[now.pod])}:80`;
  const note = now.event === 'get'
    ? { es: `GET a ${address} · conexión aceptada · TTL ${TTL}`, en: `GET to ${address} · connection accepted · TTL ${TTL}` }
    : tries > 0
      ? { es: `SYN a ${address} sin respuesta · retransmisión ${tries} · TTL ${TTL}`, en: `SYN to ${address} unanswered · retransmission ${tries} · TTL ${TTL}` }
      : { es: `SYN a ${address} · TTL ${TTL}`, en: `SYN to ${address} · TTL ${TTL}` };
  return model(now.parts, note, record);
}

// The one quiet line on screen that says what is happening to it.
export function readout(u, decision, lang) {
  const s = story(decision);
  const es = lang === 'es';
  const to = (p) => `SYN → ${dotted(PODS[p])}:80`;
  if (u >= s.land) return { text: `SYN-ACK ← ${dotted(PODS[s.target])} · GET /jose`, bad: false };
  if (u >= s.jump) {
    return { text: `${to(s.target)} · ${es ? 'otra dirección' : 'another address'}`, bad: false };
  }
  if (s.dead && u >= s.at) {
    return { text: `${to(1)} · ${es ? 'sin respuesta' : 'no answer'}${u >= s.at + 1 ? (es ? ' · reintento' : ' · retry') : ''}`, bad: true };
  }
  if (u >= SYNS[2]) return { text: `${to(1)} · ${es ? 'reintento a los 2 s · sin respuesta' : 'retry after 2 s · no answer'}`, bad: true };
  if (u >= SYNS[1]) return { text: `${to(1)} · ${es ? 'reintento a 1 s · sin respuesta' : 'retry after 1 s · no answer'}`, bad: true };
  if (u >= SYNS[0]) return { text: `${to(1)} · ${es ? 'sin respuesta' : 'no answer'}`, bad: true };
  return null;
}
