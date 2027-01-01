// The SMTP dialogue of stage 3 as real frames: what the screen shows is the payload of
// these bytes, and jose.pcap can be written from the same list later.
// Names are RFC 2606 examples; addresses come from core/packet.js (documentation ranges).
import { ADDR, ascii, ethernetFrame } from '../core/packet.js';
import { T451, outcome } from './03-valnera.plan.js';

const GREYLISTED = '451 4.7.1 Greylisting in action, please come back later';

const OPENING = [
  ['S', '220 mx.example.net ESMTP'],
  ['C', 'EHLO mail.example.org'],
  ['S', '250 mx.example.net'],
  ['C', 'MAIL FROM:<paquete@example.org>'],
  ['S', '250 2.1.0 Ok'],
  ['C', 'RCPT TO:<jose@example.net>'],
];
const REFUSED = [...OPENING, ['S', GREYLISTED], ['C', 'QUIT'], ['S', '221 2.0.0 Bye']];
const MESSAGE = 'Subject: GET /jose\r\n\r\nGET /jose HTTP/1.1\r\n.\r\n';
const ACCEPTED = [
  ...OPENING,
  ['S', '250 2.1.5 Ok'],
  ['C', 'DATA'],
  ['S', '354 End data with <CR><LF>.<CR><LF>'],
  ['C', MESSAGE],
  ['S', '250 2.0.0 Ok: queued as 7A1E0086'],
  ['C', 'QUIT'],
  ['S', '221 2.0.0 Bye'],
];

const SYN = 0x02, ACK = 0x10, PSH = 0x08, FIN = 0x01;

// One TCP connection: handshake, the lines, an orderly close. The first one numbers its
// RCPT TO so that it is, byte for byte, the frame the cube carries (packetAt(2)).
function connection(n, script, at, gap) {
  const rcpt = script.findIndex(([, line]) => line.startsWith('RCPT'));
  const before = (who) => script.slice(0, rcpt).filter(([w]) => w === who).reduce((a, [, l]) => a + l.length + 2, 0);
  const seq = { C: (n === 0 ? 1986 : 1986 + n * 64000) - before('C') - 1, S: (n === 0 ? 2026 : 2026 + n * 64000) - before('S') - 1 };
  const port = 49152 + n;
  let id = 1982; // the RCPT TO is the fifth thing the client sends, and takes 1986
  const frames = [];
  const send = (who, flags, text, u, line = null) => {
    const client = who === 'C';
    const payload = ascii(text);
    const other = client ? 'S' : 'C';
    const f = ethernetFrame({
      payload, dport: client ? 25 : port, sport: client ? port : 25,
      src: client ? ADDR.client : ADDR.server, dst: client ? ADDR.server : ADDR.client,
      seq: seq[who], ack: flags & ACK ? seq[other] : 0, flags, id: client ? (id++ + n * 100) & 0xffff : (500 + frames.length + n * 100) & 0xffff,
    });
    // the reply travels the other way on the wire
    const eth = client ? f.eth : [...ADDR.clientMac, ...ADDR.gatewayMac, 0x08, 0x00];
    frames.push({ u, who, line, attempt: n, bytes: [...eth, ...f.ip, ...f.tcp, ...f.payload] });
    seq[who] += payload.length + (flags & (SYN | FIN) ? 1 : 0);
  };
  send('C', SYN, '', at);
  send('S', SYN | ACK, '', at);
  send('C', ACK, '', at);
  let u = at;
  script.forEach(([who, text], i) => {
    u = at + i * gap;
    send(who, PSH | ACK, text.endsWith('\r\n') ? text : `${text}\r\n`, u, text.replace(/\r\n$/, ''));
  });
  send('C', FIN | ACK, '', u);
  send('S', FIN | ACK, '', u);
  send('C', ACK, '', u);
  return frames;
}

// Every frame of the stage for one decision, in order, each with the second it happens.
export function session(decision) {
  const plan = outcome(decision);
  const frames = [];
  // the refusal lands exactly at T451
  const gap = 0.3;
  frames.push(...connection(0, REFUSED, T451 - 6 * gap, gap));
  let n = 1;
  for (const refused of plan.early) frames.push(...connection(n++, REFUSED, refused - 6 * 0.08, 0.08));
  // the 250 for the recipient comes as the shutter starts to rise
  frames.push(...connection(n, ACCEPTED, plan.retry + 0.5 - 6 * 0.08, 0.08));
  return frames;
}

// The dialogue as text, read back out of the payload of each frame, one row per line of it.
export function lines(decision) {
  return session(decision).filter((f) => f.line !== null).flatMap((f) => {
    const text = String.fromCharCode(...f.bytes.slice(14 + 20 + 20)).replace(/\r\n$/, '');
    return text.split('\r\n').map((line) => ({ u: f.u, who: f.who, attempt: f.attempt, text: line }));
  });
}
