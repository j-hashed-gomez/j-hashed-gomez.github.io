// The TLS 1.3 handshake that comes before the sealed request of stage 5 (Atos). The scene only shows the
// request, so this is reconstructed around it: the record layer and the two hellos are real
// TLS, the random numbers and key shares are made up, and what a real handshake would send
// encrypted is filler of the usual sizes. Nothing in it can be decrypted, and the capture says so.
import { ascii, REQUEST } from '../core/packet.js';
import { rng } from '../core/math.js';

const MSS = 1460;
const u16 = (v) => [(v >> 8) & 0xff, v & 0xff];
const u24 = (v) => [(v >> 16) & 0xff, ...u16(v)];
const sized = (bytes) => [...u16(bytes.length), ...bytes];
const record = (type, body, version = 0x0303) => [type, ...u16(version), ...sized(body)];
const handshake = (type, body) => [type, ...u24(body.length), ...body];
const extension = (type, body) => [...u16(type), ...sized(body)];

export function tlsHandshake() {
  const random = rng(8446);
  const noise = (n) => Array.from({ length: n }, () => Math.floor(random() * 256));
  const host = ascii(REQUEST.match(/Host: ([^\r\n]+)/)[1]);
  const clientRandom = noise(32), session = noise(32), clientKey = noise(32), serverRandom = noise(32), serverKey = noise(32);
  const clientHello = handshake(1, [
    0x03, 0x03, ...clientRandom, session.length, ...session,
    ...sized([0x13, 0x02, 0x13, 0x01, 0x13, 0x03]), 1, 0,
    ...sized([
      ...extension(0, sized([0, ...sized(host)])),
      ...extension(10, sized(u16(0x001d))),
      ...extension(13, sized([0x04, 0x03, 0x08, 0x04])),
      ...extension(16, sized([8, ...ascii('http/1.1')])),
      ...extension(43, [2, 0x03, 0x04]),
      ...extension(51, sized([...u16(0x001d), ...sized(clientKey)])),
    ]),
  ]);
  const serverHello = handshake(2, [
    0x03, 0x03, ...serverRandom, session.length, ...session, 0x13, 0x02, 0,
    ...sized([...extension(43, [0x03, 0x04]), ...extension(51, [...u16(0x001d), ...sized(serverKey)])]),
  ]);
  const ccs = record(20, [1]);
  // extensions, certificate chain, its verification and the server's Finished, sealed
  const flight = [...record(22, serverHello), ...ccs, ...record(23, noise(2300))];
  const answer = [];
  for (let at = 0; at < flight.length; at += MSS) answer.push({ fromClient: false, payload: flight.slice(at, at + MSS) });
  return [
    { fromClient: true, payload: record(22, clientHello, 0x0301), hello: true },
    ...answer,
    { fromClient: true, payload: [...ccs, ...record(23, noise(65))] },
  ];
}
