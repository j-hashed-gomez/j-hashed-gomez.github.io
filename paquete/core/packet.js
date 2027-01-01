// The packet: the only source of the bytes shown on screen.
// Addresses are reserved for documentation: RFC 5737 (IPv4), RFC 7042 (MAC), RFC 2606 (names).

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
  const vlan = stage === 3 || stage === 4 ? (decisions.vlan ?? DEFAULTS.vlan) : null;
  const smtp = stage === 2;
  const payload = ascii(smtp ? 'RCPT TO:<jose@example.net>\r\n' : REQUEST);
  // TTL drops one hop per era from stage 3 on.
  const ttl = 64 - Math.max(0, stage - 2);
  const dport = smtp ? 25 : stage === 4 ? (decisions.dport ?? DEFAULTS.dport) : 80;
  const f = ethernetFrame({ payload, vlan, ttl, dport });
  return build('ip', [['Ethernet', f.eth], ['IPv4', f.ip], ['TCP', f.tcp], [smtp ? 'SMTP' : 'HTTP', f.payload]], {
    es: `TTL ${ttl} · puerto ${dport}${vlan === null ? '' : ` · VLAN ${vlan}`}`,
    en: `TTL ${ttl} · port ${dport}${vlan === null ? '' : ` · VLAN ${vlan}`}`,
  });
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
