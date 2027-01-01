// Ethernet / IPv4 / TCP as numbers, for the frames the scenes never had to draw: the
// handshakes, the acknowledgements and the closes. The frames seen on screen are not built
// here; they are taken from the scenes, byte for byte. Without options this gives the same
// bytes as core/packet.js ethernetFrame (see _tests/capture.test.mjs).
import { checksum } from '../core/packet.js';

export const FIN = 0x01, SYN = 0x02, RST = 0x04, PSH = 0x08, ACK = 0x10;

const u16 = (v) => [(v >> 8) & 0xff, v & 0xff];
const u32 = (v) => [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
const word = (b, i) => (b[i] << 8) | b[i + 1];
const dword = (b, i) => ((word(b, i) * 65536) + word(b, i + 2)) >>> 0;

export function segment({ srcMac, dstMac, vlan = null, src, dst, ttl, id, sport, dport, seq, ack = 0, flags, mss = null, payload = [] }) {
  // a SYN says how big a segment it takes and that it understands selective acknowledgement
  const options = mss === null ? [] : [2, 4, ...u16(mss), 1, 1, 4, 2];
  const tcp = [...u16(sport), ...u16(dport), ...u32(seq), ...u32(ack), (5 + options.length / 4) << 4, flags, ...u16(64240), 0, 0, 0, 0, ...options];
  tcp.splice(16, 2, ...u16(checksum([...src, ...dst, 0, 6, ...u16(tcp.length + payload.length), ...tcp, ...payload])));
  const ip = [0x45, 0, ...u16(20 + tcp.length + payload.length), ...u16(id & 0xffff), 0x40, 0, ttl, 6, 0, 0, ...src, ...dst];
  ip.splice(10, 2, ...u16(checksum(ip)));
  return [...dstMac, ...srcMac, ...(vlan === null ? [] : [0x81, 0x00, ...u16(vlan)]), 0x08, 0x00, ...ip, ...tcp, ...payload];
}

// The fields of a TCP frame, with or without an 802.1Q tag. Padding is not payload.
export function parse(bytes) {
  const tagged = word(bytes, 12) === 0x8100;
  const ip = tagged ? 18 : 14;
  const tcp = ip + (bytes[ip] & 0x0f) * 4;
  const data = tcp + (bytes[tcp + 12] >> 4) * 4;
  const end = ip + word(bytes, ip + 2);
  return {
    dstMac: bytes.slice(0, 6), srcMac: bytes.slice(6, 12), vlan: tagged ? word(bytes, 14) & 0x0fff : null,
    id: word(bytes, ip + 4), ttl: bytes[ip + 8], src: bytes.slice(ip + 12, ip + 16), dst: bytes.slice(ip + 16, ip + 20),
    sport: word(bytes, tcp), dport: word(bytes, tcp + 2), seq: dword(bytes, tcp + 4), ack: dword(bytes, tcp + 8), flags: bytes[tcp + 13],
    payload: bytes.slice(data, end),
  };
}
