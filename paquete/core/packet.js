// The packet: the only source of the bytes shown on screen.
// Addresses are reserved for documentation: RFC 5737 (IPv4), RFC 7042 (MAC), RFC 2606 (names).

import { accepted } from '../scenes/07-openshift.plan.js';

export const ADDR = {
  client: [192, 0, 2, 86],
  server: [198, 51, 100, 20],
  clientMac: [0x00, 0x00, 0x5e, 0x00, 0x53, 0x19],
  gatewayMac: [0x00, 0x00, 0x5e, 0x00, 0x53, 0x86],
};

export const REQUEST =
  'GET /jose HTTP/1.1\r\nHost: joseluis.gomezmarin.es\r\nUser-Agent: paquete/1.0\r\nAccept: text/plain\r\n\r\n';

export const ascii = (s) => Array.from(s, (c) => c.charCodeAt(0) & 0xff);

// EBCDIC code page 037, for the characters an HTTP or SMTP line can carry.
const CP037 = (() => {
  const map = { '\t': 0x05, '\n': 0x25, '\r': 0x0d, ' ': 0x40 };
  const run = (chars, start) => Array.from(chars).forEach((c, i) => { map[c] = start + i; });
  run('abcdefghi', 0x81); run('jklmnopqr', 0x91); run('stuvwxyz', 0xa2);
  run('ABCDEFGHI', 0xc1); run('JKLMNOPQR', 0xd1); run('STUVWXYZ', 0xe2);
  run('0123456789', 0xf0);
  const punct = { '.': 0x4b, '<': 0x4c, '(': 0x4d, '+': 0x4e, '&': 0x50, '!': 0x5a, $: 0x5b, '*': 0x5c,
    ')': 0x5d, ';': 0x5e, '-': 0x60, '/': 0x61, ',': 0x6b, '%': 0x6c, _: 0x6d, '>': 0x6e, '?': 0x6f,
    ':': 0x7a, '#': 0x7b, '@': 0x7c, "'": 0x7d, '=': 0x7e, '"': 0x7f };
  return Object.assign(map, punct);
})();
export const ebcdic = (s) => Array.from(s, (c) => {
  if (!(c in CP037)) throw new Error(`no CP037 mapping for ${JSON.stringify(c)}`);
  return CP037[c];
});

export function checksum(bytes) {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 2) sum += (bytes[i] << 8) | (bytes[i + 1] || 0);
  while (sum > 0xffff) sum = (sum & 0xffff) + (sum >>> 16);
  return ~sum & 0xffff;
}

const u16 = (v) => [(v >> 8) & 0xff, v & 0xff];
const u32 = (v) => [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];

export function ethernetFrame({ payload, vlan = null, ttl = 64, src = ADDR.client, dst = ADDR.server,
  sport = 49152, dport = 80, seq = 1986, ack = 2026, flags = 0x18, id = 1986 }) {
  const eth = [...ADDR.gatewayMac, ...ADDR.clientMac, ...(vlan === null ? [] : [0x81, 0x00, ...u16(vlan)]), 0x08, 0x00];
  const tcp = [...u16(sport), ...u16(dport), ...u32(seq), ...u32(ack), 0x50, flags, ...u16(64240), 0, 0, 0, 0];
  const pseudo = [...src, ...dst, 0, 6, ...u16(tcp.length + payload.length)];
  tcp.splice(16, 2, ...u16(checksum([...pseudo, ...tcp, ...payload])));
  const ip = [0x45, 0x00, ...u16(20 + tcp.length + payload.length), ...u16(id), 0x40, 0x00, ttl, 6, 0, 0, ...src, ...dst];
  ip.splice(10, 2, ...u16(checksum(ip)));
  return { eth, ip, tcp, payload };
}

// What the trunk of stage 4's switch carries. A frame tagged with any other VLAN is
// dropped at that port, and only one of these gets any further.
export const TRUNK_VLANS = [10, 20];

// A ZX Spectrum tape block: flag byte 0xFF, data, XOR parity of both.
export function tapeBlock(data) {
  const body = [0xff, ...data];
  return { flag: [0xff], data, parity: [body.reduce((a, b) => a ^ b, 0)] };
}

export const DEFAULTS = { vlan: 20, dport: 443, prio: 2 }; // prio: 1 high, 2 normal, 3 low

// The cassette volume (percent) at which the block loads first time. Outside it the load
// fails, the tape is rewound and the block is sent again.
export const TAPE_WINDOW = [42, 78];
export const tapeLoads = (volume) => (volume >= TAPE_WINDOW[0] && volume <= TAPE_WINDOW[1] ? 1 : 2);

// The request as stage 5 sends it to port 443: one TLS 1.3 application data record, that is
// the header 17 03 03 and the length, then REQUEST plus its content type (0x17) under
// AES-128-GCM with the header as additional data, and the tag. The key and nonce are fixed
// demonstration values (no handshake is modelled), so the record is carried as a constant;
// _tests/atos.test.mjs decrypts it and encrypts it again.
export const TLS_KEY = 'paquete-demo-key';
export const TLS_NONCE = 'demo-nonce-1';
export const TLS_RECORD = (
  '17030300720a8b15906ecd3a43c259e426dab1dd5a72d69dcf5a359d6a5d753c'
  + 'f4cb64b93e23dc1cbbe16afb87ae41bf962916520ed28b5f7fa1a65717e48a3d'
  + 'd7a1769ab3eb0f58a2c2e1549b70378b21f16056ac6ce2a0e96107ada1250230'
  + '925793d0e887255d5446cc2d776e138ebd38137e949783'
).match(/../g).map((x) => parseInt(x, 16));

// What the packet is at a given stage (0..9), with the visitor's decisions applied.
// Returns { encoding, bytes, layers: [{ name, start, length }], note: {es,en} }.
export function packetAt(stage, decisions = {}) {
  const build = (encoding, parts, note) => {
    const bytes = [];
    const layers = parts.map(([name, b]) => {
      const layer = { name, start: bytes.length, length: b.length };
      bytes.push(...b);
      return layer;
    });
    return { encoding, bytes, layers, note };
  };
  if (stage === 0) {
    const t = tapeBlock(ascii(REQUEST));
    const volume = decisions.volume ?? null;
    const loads = volume === null ? 1 : tapeLoads(volume);
    const note = { es: 'bloque de cinta: marca, datos y paridad', en: 'tape block: flag, data and parity' };
    if (volume !== null) {
      note.es += ` · volumen ${volume} %${loads > 1 ? ' · cargado a la segunda' : ''}`;
      note.en += ` · volume ${volume}%${loads > 1 ? ' · loaded on the second try' : ''}`;
    }
    // what the visitor decided, for the capture built later
    return { ...build('tape', [['FLAG', t.flag], ['DATA', t.data], ['XOR', t.parity]], note), record: { volume, loads } };
  }
  if (stage === 1) {
    // every line with its CR LF, and the empty line that ends the request
    const lines = REQUEST.match(/[^\n]*\n/g);
    // the priority the visitor gave its job in the batch queue: no header carries it, the record does
    const prio = [1, 2, 3].includes(decisions.prio) ? decisions.prio : DEFAULTS.prio;
    const packet = build('ebcdic', lines.map((l, i) => [i === 0 ? 'GET' : l === '\r\n' ? 'CRLF' : l.split(':')[0].toUpperCase(), ebcdic(l)]),
      { es: 'la misma petición en EBCDIC (CP037)', en: 'the same request in EBCDIC (CP037)' });
    return { ...packet, job: { prio } };
  }
  // Stage 3 is the frame as sent (vlan: null is the frame before the switch tags it); past
  // the switch only a carried VLAN exists, and a dropped frame has been sent once more.
  const asked = decisions.vlan === undefined ? DEFAULTS.vlan : decisions.vlan;
  const refused = asked !== null && !TRUNK_VLANS.includes(asked);
  const vlan = stage === 3 ? asked : stage === 4 ? (refused ? DEFAULTS.vlan : asked) : null;
  // Every frame sent has an id of its own, and what follows carries the last good one:
  // one more for the frame resent at stage 3, one more for the request sent again after
  // stage 5's reset ('retried' at stage 5 itself).
  const resent = stage >= 3 && (decisions.resent === true || (stage > 3 && refused));
  const retried = stage === 4 ? decisions.retried === true : stage > 4 && decisions.dport === 23;
  const smtp = stage === 2;
  const payload = ascii(smtp ? 'RCPT TO:<jose@example.net>\r\n' : REQUEST);
  // TTL drops one hop per era from stage 3 on.
  const ttl = 64 - Math.max(0, stage - 2);
  const dport = smtp ? 25 : stage === 4 ? (decisions.dport ?? DEFAULTS.dport) : 80;
  // 2011 is a connection of its own: at the port and sequence number of the one at the end of
  // the journey, a capture of both would read the later one as the earlier one sent again.
  const own = stage === 3 ? { sport: 50011, seq: 2011 } : {};
  const f = ethernetFrame({ payload, vlan, ttl, dport, ...own, id: 1986 + Number(resent) + Number(retried) });
  // stage 8: which replica the visitor chose (1 the fallen one again, 2 or 3 a healthy one);
  // its frames are in scenes/08-city.wire.js
  // stage 9: how the visitor shared the copies out (1..5 all to one destination, 6 evenly);
  // their frames are in scenes/09-fleet.wire.js
  const record = stage === 7 ? { replica: decisions.replica ?? null } : stage === 8 ? { share: decisions.share ?? null } : undefined;
  const packet = build('ip', [['Ethernet', f.eth], ['IPv4', f.ip], ['TCP', f.tcp], [smtp ? 'SMTP' : 'HTTP', f.payload]], {
    es: `TTL ${ttl} · puerto ${dport}${vlan === null ? '' : ` · VLAN ${vlan}`}`,
    en: `TTL ${ttl} · port ${dport}${vlan === null ? '' : ` · VLAN ${vlan}`}`,
  });
  // the layers the visitor placed, in the order tried: no header carries it, the record does,
  // from the stage that takes them to the end of the journey
  const image = stage >= 6 && decisions.place ? { picks: accepted(decisions.place) } : null;
  // the answer at the end keeps the whole journey: what each era recorded, together
  const kept = stage === 9 ? journeyRecord(decisions) : record;
  return { ...packet, ...(kept && { record: kept }), ...(image && { image }) };
}

// What the visitor chose along the way (null: left to happen by itself).
export function journeyRecord(decisions = {}) {
  const { volume = null, prio = null, vlan = null, dport = null, place, retry, replica = null, share = null } = decisions;
  return { volume, prio, retries: retry ? retry.tries?.length ?? 1 : 0, vlan, dport,
    picks: place ? accepted(place) : null, replica, share };
}

// Every frame put on the wire at a stage, in the order sent: what a capture would hold.
// A VLAN the trunk does not carry leaves two at stage 3, the dropped one and the good one.
export function framesAt(stage, decisions = {}) {
  const { vlan } = decisions;
  if (stage === 3 && vlan !== undefined && vlan !== null && !TRUNK_VLANS.includes(vlan)) {
    return [packetAt(3, { ...decisions, resent: false }), packetAt(3, { ...decisions, vlan: DEFAULTS.vlan, resent: true })];
  }
  // Stage 5 puts the request on the wire sealed; one sent to port 23 goes in the clear, is
  // reset, and goes again to 443. The capture behind the balancer is the next stages'.
  if (stage === 4) {
    if (decisions.dport === 23) {
      const sent = packetAt(4, { ...decisions, retried: false });
      return [sent, resetFor(sent), sealed(packetAt(4, { ...decisions, dport: 443, retried: true }))];
    }
    return [sealed(packetAt(4, { ...decisions, dport: 443 }))];
  }
  return [packetAt(stage, decisions)];
}

// The same frame with its HTTP replaced by the TLS record that carries it: new lengths and
// new checksums, everything else as it was.
export function sealed(clear) {
  const of = (name) => {
    const l = clear.layers.find((x) => x.name === name);
    return clear.bytes.slice(l.start, l.start + l.length);
  };
  const eth = of('Ethernet'), ip = of('IPv4'), tcp = of('TCP');
  const word = (b, i) => (b[i] << 8) | b[i + 1];
  const dword = (b, i) => ((word(b, i) << 16) | word(b, i + 2)) >>> 0;
  const f = ethernetFrame({ payload: TLS_RECORD, ttl: ip[8], id: word(ip, 4), sport: word(tcp, 0), dport: word(tcp, 2),
    seq: dword(tcp, 4), ack: dword(tcp, 8), flags: tcp[13], vlan: eth.length > 14 ? word(eth, 14) & 0x0fff : null });
  const layers = [];
  const bytes = [];
  for (const [name, b] of [['Ethernet', eth], ['IPv4', f.ip], ['TCP', f.tcp], ['TLS', f.payload]]) {
    layers.push({ name, start: bytes.length, length: b.length });
    bytes.push(...b);
  }
  return { encoding: 'ip', bytes, layers, note: { es: `${clear.note.es} · TLS 1.3`, en: `${clear.note.en} · TLS 1.3` } };
}

// The answer a perimeter firewall that rejects (rather than drops) gives to a segment with
// ACK set: a bare TCP RST whose sequence number is the one acknowledged (RFC 793), sent in
// the server's name back the way the segment came.
export function resetFor(sent) {
  const at = (name) => sent.layers.find((l) => l.name === name);
  const bytes = (name) => sent.bytes.slice(at(name).start, at(name).start + at(name).length);
  const eth = bytes('Ethernet'), tcp = bytes('TCP');
  const word = (i) => (tcp[i] << 8) | tcp[i + 1];
  const ack = ((word(8) << 16) | word(10)) >>> 0;
  const f = ethernetFrame({ payload: [], src: ADDR.server, dst: ADDR.client, sport: word(2), dport: word(0),
    seq: ack, ack: 0, flags: 0x04, id: 0, vlan: eth.length > 14 ? ((eth[14] & 0x0f) << 8) | eth[15] : null });
  f.tcp.splice(14, 2, 0, 0); // a reset offers no window
  f.tcp.splice(16, 2, 0, 0);
  f.tcp.splice(16, 2, ...u16(checksum([...ADDR.server, ...ADDR.client, 0, 6, ...u16(f.tcp.length), ...f.tcp])));
  f.eth.splice(0, 12, ...ADDR.clientMac, ...ADDR.gatewayMac);
  const layers = [];
  const out = [];
  for (const [name, b] of [['Ethernet', f.eth], ['IPv4', f.ip], ['TCP', f.tcp]]) {
    layers.push({ name, start: out.length, length: b.length });
    out.push(...b);
  }
  const port = word(2);
  return { encoding: 'ip', bytes: out, layers, note: { es: `TCP RST · el puerto ${port} rechaza la conexión`, en: `TCP RST · port ${port} refuses the connection` } };
}

export const hex = (b) => b.toString(16).padStart(2, '0');

export function hexdump(packet, width = 16) {
  const lines = [];
  for (let o = 0; o < packet.bytes.length; o += width) {
    const row = packet.bytes.slice(o, o + width);
    lines.push({
      offset: o,
      bytes: row,
      text: row.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join(''),
    });
  }
  return lines;
}
