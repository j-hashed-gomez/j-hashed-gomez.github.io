// What is written in the world: the packet's layers, laid open with their real bytes, the
// labels of the gates and the few words that follow the packet. Drawn on canvases from the
// packet model; nothing here is decoration.
import { hex } from '../core/packet.js';

const MONO = 'ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace';
export const COLOURS = { Ethernet: '#b7a8ff', IPv4: '#5fe9ff', TCP: '#ffc25a', HTTP: '#ffffff' };

const ip4 = (b) => b.join('.');
const mac = (b) => b.map(hex).join(':');
const word = (b, i) => (b[i] << 8) | b[i + 1];

export const bytesOf = (packet, name) => {
  const l = packet.layers.find((x) => x.name === name);
  return packet.bytes.slice(l.start, l.start + l.length);
};

// The fields of a header, as [bytes, name]: they add up to the whole layer.
export function fields(name, b) {
  if (name === 'Ethernet') {
    const tag = b.length > 14;
    return [[6, 'dst MAC'], [6, 'src MAC'], ...(tag ? [[2, '802.1Q'], [2, `VLAN ${word(b, 14) & 0x0fff}`]] : []), [2, 'type']];
  }
  if (name === 'IPv4') {
    return [[1, 'v/ihl'], [1, 'tos'], [2, 'length'], [2, 'id'], [2, 'flags'], [1, 'TTL'], [1, 'proto'], [2, 'checksum'], [4, 'source IP'], [4, 'dest. IP']];
  }
  return [[2, 'sport'], [2, 'dport'], [4, 'seq'], [4, 'ack'], [1, 'off'], [1, 'flags'], [2, 'window'], [2, 'checksum'], [2, 'urg']];
}

// One line that says what the header says.
export function summary(name, b, lang, chosen) {
  if (name === 'Ethernet') return `${mac(b.slice(6, 12))} → ${mac(b.slice(0, 6))}`;
  if (name === 'IPv4') return `${ip4(b.slice(12, 16))} → ${ip4(b.slice(16, 20))} · TTL ${b[8]}`;
  if (name === 'TCP') {
    const flags = [[0x04, 'RST'], [0x02, 'SYN'], [0x08, 'PSH'], [0x10, 'ACK']].filter(([m]) => b[13] & m).map(([, n]) => n).join(', ');
    return `${word(b, 0)} → ${chosen ? word(b, 2) : (lang === 'es' ? '¿puerto?' : 'port?')} · ${flags}`;
  }
  return lang === 'es' ? 'la petición, legible' : 'the request, readable';
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function textureOf(THREE, c) {
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

// The four plates. Sizes are in world units; the canvases are drawn at ppu pixels a unit.
// Returns [{ name, w, h, y, canvas }], y being each plate's centre.
export function layout(packet, { tall, lang }) {
  const ppu = 170;
  const W = tall ? 6.3 : 7.9;
  const per = tall ? 8 : 16;
  const size = tall ? { title: 0.42, row: 0.29, cap: 0.19, pad: 0.1, font: 0.215, gap: 0.12 }
    : { title: 0.34, row: 0.235, cap: 0.16, pad: 0.09, font: 0.19, gap: 0.11 };
  const names = ['Ethernet', 'IPv4', 'TCP', 'HTTP'];
  const http = bytesOf(packet, 'HTTP');
  const textLines = String.fromCharCode(...http).split('\r\n').filter((l) => l);
  const rowsOf = (name) => {
    const n = bytesOf(packet, name).length;
    if (name !== 'HTTP') return Math.ceil(n / per);
    return tall ? textLines.length + 1 : Math.ceil(n / per);
  };
  const plates = names.map((name) => {
    const rows = rowsOf(name);
    const each = name === 'HTTP' ? size.row : size.row + size.cap;
    return { name, rows, w: W, h: size.title + rows * each + size.pad * 2 + (name === 'HTTP' && tall ? 0.04 : 0) };
  });
  const total = plates.reduce((a, p) => a + p.h, 0) + size.gap * 3;
  let top = total / 2;
  for (const p of plates) {
    p.y = top - p.h / 2;
    top -= p.h + size.gap;
    p.canvas = draw(packet, p, { ppu, per, size, tall, lang, textLines });
  }
  return { plates, height: total, width: W };
}

function draw(packet, plate, { ppu, per, size, tall, lang, textLines }) {
  const c = canvas(Math.round(plate.w * ppu), Math.round(plate.h * ppu));
  const g = c.getContext('2d');
  const u = (v) => v * ppu;
  const colour = COLOURS[plate.name];
  const b = bytesOf(packet, plate.name);
  const left = u(0.2);
  g.textBaseline = 'middle';
  // title: the layer and what it says
  g.fillStyle = colour;
  g.font = `700 ${u(size.font * 1.14)}px ${MONO}`;
  const title = plate.name === 'Ethernet' ? 'Ethernet II' : plate.name === 'HTTP' ? 'HTTP/1.1' : plate.name;
  const ty = u(size.pad + size.title * 0.45);
  g.fillText(title, left, ty);
  const after = left + g.measureText(title).width + u(0.18);
  g.fillStyle = '#dfe6f4';
  const say = summary(plate.name, b, lang, false);
  let font = size.font;
  g.font = `400 ${u(font)}px ${MONO}`;
  while (font > 0.12 && after + g.measureText(say).width > c.width - u(1.0)) g.font = `400 ${u(font -= 0.008)}px ${MONO}`;
  g.fillText(say, after, ty);
  g.textAlign = 'right';
  g.fillStyle = 'rgba(223,230,244,.62)';
  g.font = `400 ${u(size.font * 0.86)}px ${MONO}`;
  g.fillText(`${b.length} B`, c.width - u(0.18), ty);
  g.textAlign = 'left';

  const offW = u(tall ? 0.62 : 0.56);
  const cell = tall ? u(0.45) : u(0.325);
  const x0 = left + offW;
  const top = u(size.pad + size.title);
  const list = plate.name === 'HTTP' ? null : fields(plate.name, b);
  // which field each byte belongs to
  const of = [];
  list?.forEach(([n], k) => { for (let i = 0; i < n; i++) of.push(k); });
  const hexRows = plate.name === 'HTTP' && tall ? 1 : Math.ceil(b.length / per);
  const step = u(plate.name === 'HTTP' ? size.row : size.row + size.cap);
  // bytes that depend on the port, unknown until it is chosen
  const open = plate.name === 'TCP' ? [2, 3, 16, 17] : [];
  for (let row = 0; row < hexRows; row++) {
    const y = top + row * step + u(size.row) / 2;
    g.font = `400 ${u(size.font * 0.86)}px ${MONO}`;
    g.fillStyle = 'rgba(223,230,244,.4)';
    g.fillText((row * per).toString(16).padStart(4, '0'), left, y);
    for (let i = row * per; i < Math.min(b.length, (row + 1) * per); i++) {
      const x = x0 + (i - row * per) * cell;
      const unknown = open.includes(i);
      g.font = `600 ${u(size.font)}px ${MONO}`;
      g.fillStyle = unknown ? '#ff4a62' : list && of[i] % 2 ? '#f1f5ff' : colour;
      g.fillText(unknown ? '??' : hex(b[i]), x, y);
    }
    if (list) {
      // field names under their bytes, a rule joining the ones that run on
      const from = row * per, to = Math.min(b.length, from + per);
      for (let i = from; i < to;) {
        const k = of[i];
        let j = i;
        while (j < to && of[j] === k) j++;
        const x = x0 + (i - from) * cell, w = (j - i) * cell - u(0.07);
        const yc = y + u(size.row * 0.5);
        g.fillStyle = k % 2 ? 'rgba(241,245,255,.45)' : colour;
        g.globalAlpha = k % 2 ? 1 : 0.55;
        g.fillRect(x, yc, w, Math.max(1, u(0.012)));
        g.globalAlpha = 1;
        let name = list[k][1];
        let f = size.cap * 0.82;
        g.font = `400 ${u(f)}px ${MONO}`;
        while (f > size.cap * 0.56 && g.measureText(name).width > w) g.font = `400 ${u(f -= 0.005)}px ${MONO}`;
        g.fillStyle = 'rgba(214,224,244,.8)';
        g.fillText(name, x, yc + u(size.cap * 0.52), w);
        i = j;
      }
    }
    if (plate.name === 'HTTP' && !tall) {
      g.font = `400 ${u(size.font * 0.95)}px ${MONO}`;
      g.fillStyle = '#ffffff';
      const text = String.fromCharCode(...b.slice(row * per, (row + 1) * per)).replace(/[\r\n]/g, '·');
      const at = x0 + per * cell + u(0.1);
      g.fillText(text, at, y, c.width - at - u(0.08));
    }
  }
  if (plate.name === 'HTTP' && tall) {
    // a narrow screen reads it as text, line by line, under the first bytes
    textLines.forEach((line, i) => {
      const y = top + (i + 1) * u(size.row) + u(size.row) / 2 + u(0.04);
      g.font = `600 ${u(size.font)}px ${MONO}`;
      g.fillStyle = '#ffffff';
      g.fillText(line, left, y, c.width - left * 2);
    });
  }
  return c;
}

// A few lines of text on a dark slip: [[text, colour, size]], size 1 being a normal line.
export function slip(lines, { align = 'center', frame = null, fill = 'rgba(7,8,13,.9)' } = {}) {
  const u = 56;
  const c = canvas(1024, 64);
  let g = c.getContext('2d');
  const font = (s, k) => `${k > 1.3 ? 700 : 500} ${Math.round(u * s)}px ${MONO}`;
  let width = 0, height = u * 0.5;
  for (const [text, , s = 1] of lines) {
    g.font = font(s, s);
    width = Math.max(width, g.measureText(text).width);
    height += u * s * 1.34;
  }
  c.width = Math.ceil(width + u * 1.3);
  c.height = Math.ceil(height);
  g = c.getContext('2d');
  g.fillStyle = fill;
  g.fillRect(0, 0, c.width, c.height);
  if (frame) {
    g.fillStyle = frame;
    g.fillRect(0, 0, c.width, 3);
    g.fillRect(0, c.height - 3, c.width, 3);
  }
  g.textBaseline = 'middle';
  g.textAlign = align;
  let y = u * 0.25;
  for (const [text, colour, s = 1] of lines) {
    y += u * s * 0.67;
    g.font = font(s, s);
    g.fillStyle = colour;
    g.fillText(text, align === 'center' ? c.width / 2 : u * 0.6, y);
    y += u * s * 0.67;
  }
  // world size at which one normal line of text is one unit tall
  return { canvas: c, w: c.width / u, h: c.height / u };
}
