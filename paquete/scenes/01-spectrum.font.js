// Letterforms drawn for this scene: 5 x 7 in an 8 x 8 cell. Each glyph is rows of five
// pixels, one hexadecimal pair per row (bit 4 is the leftmost pixel).
const GLYPHS = {
  A: '0e11111f111111', B: '1e11111e11111e', C: '0e11101010110e', D: '1c12111111121c', E: '1f10101e10101f',
  F: '1f10101e101010', G: '0e11101713110f', H: '1111111f111111', I: '0e04040404040e', J: '0702020202120c',
  K: '11121418141211', L: '1010101010101f', M: '111b1515111111', N: '11111915131111', O: '0e11111111110e',
  P: '1e11111e101010', Q: '0e11111115120d', R: '1e11111e141211', S: '0f10100e01011e', T: '1f040404040404',
  U: '1111111111110e', V: '11111111110a04', W: '1111111515150a', X: '11110a040a1111', Y: '11110a04040404',
  Z: '1f01020408101f',
  a: '00000e010f110f', b: '10101e1111111e', c: '00000f1010100f', d: '01010f1111110f', e: '00000e111f100e',
  f: '0609081c080808', g: '00000f11110f010e', h: '10101e11111111', i: '04000c0404040e', j: '0002000602020c',
  k: '10101214181412', l: '0c04040404040e', m: '00001a15151515', n: '00001e11111111', o: '00000e1111110e',
  p: '00001e11111e1010', q: '00000f11110f0101', r: '00001619101010', s: '00000f100e011e', t: '08081c08080906',
  u: '0000111111130d', v: '00001111110a04', w: '0000111115150a', x: '0000110a040a11', y: '00001111110f010e',
  z: '00001f0204081f',
  0: '0e11131519110e', 1: '040c040404040e', 2: '0e11010204081f', 3: '1f02040201110e', 4: '02060a121f0202',
  5: '1f101e0101110e', 6: '0608101e11110e', 7: '1f010204080808', 8: '0e11110e11110e', 9: '0e11110f01020c',
  ' ': '00000000000000', '.': '00000000000c0c', ',': '000000000c0408', ':': '000c0c000c0c00', '/': '00010204081000',
  '-': '0000001f000000', '"': '0a0a0a00000000', '?': '0e110102040004', '<': '02040810080402', '>': '08040201020408',
  '_': '0000000000001f', '%': '18190204081303',
};

export const hasGlyph = (c) => c in GLYPHS;

// The lit pixels of one character, as [x, y] inside its 8 x 8 cell.
export function pixels(c) {
  const rows = GLYPHS[c] ?? GLYPHS['?'];
  const out = [];
  // letters with a tail use an eighth row
  for (let y = 0; y < rows.length / 2; y++) {
    const bits = parseInt(rows.substr(y * 2, 2), 16);
    for (let x = 0; x < 5; x++) if (bits & (16 >> x)) out.push([x + 1, y]);
  }
  return out;
}

// Draws text on a 2D context where one font pixel is `size` canvas pixels.
export function print(g, text, x, y, size, colour) {
  g.fillStyle = colour;
  Array.from(text).forEach((c, i) => {
    for (const [px, py] of pixels(c)) g.fillRect((x + i * 8 + px) * size, (y + py) * size, size, size);
  });
}
