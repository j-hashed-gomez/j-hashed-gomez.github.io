// A pcapng writer (IETF draft-ietf-opsawg-pcapng): one section, one interface per place the
// request was seen from, and comments. Little-endian, timestamps in microseconds.
const utf8 = (s) => Array.from(new TextEncoder().encode(s));
const le16 = (v) => [v & 0xff, (v >> 8) & 0xff];
const le32 = (v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
const pad = (b) => b.concat(new Array((4 - (b.length % 4)) % 4).fill(0));

const options = (list) => {
  const out = [];
  for (const [code, text] of list) {
    if (!text) continue;
    const value = utf8(text);
    if (value.length > 0xffff) throw new Error('pcapng option too long');
    out.push(...le16(code), ...le16(value.length), ...pad(value));
  }
  if (out.length) out.push(0, 0, 0, 0); // opt_endofopt
  return out;
};
const block = (type, body) => [...le32(type), ...le32(body.length + 12), ...body, ...le32(body.length + 12)];

export const COMMENT = 1;
const SHB_USERAPPL = 4, IF_NAME = 2, IF_DESCRIPTION = 3;
export const ETHERNET = 1;

// interfaces: [{ name, description }]; packets: [{ iface, ts (µs), bytes, comment? }].
export function pcapng({ comment, application, interfaces, packets }) {
  const out = [];
  const add = (b) => { for (const x of b) out.push(x); };
  add(block(0x0a0d0d0a, [...le32(0x1a2b3c4d), ...le16(1), ...le16(0), 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
    ...options([[COMMENT, comment], [SHB_USERAPPL, application]])]));
  for (const i of interfaces) {
    add(block(1, [...le16(ETHERNET), 0, 0, ...le32(262144), ...options([[IF_NAME, i.name], [IF_DESCRIPTION, i.description]])]));
  }
  for (const p of packets) {
    const high = Math.floor(p.ts / 4294967296);
    add(block(6, [...le32(p.iface), ...le32(high), ...le32(p.ts - high * 4294967296), ...le32(p.bytes.length), ...le32(p.bytes.length),
      ...pad(Array.from(p.bytes)), ...options([[COMMENT, p.comment]])]));
  }
  return Uint8Array.from(out);
}
