// Measurements of rendered sound (mono, 48 kHz), used by sound-render.mjs and sound.test.mjs.
export const RATE = 48000;

function biquad(x, b0, b1, b2, a1, a2) {
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
// The K weighting of ITU-R BS.1770, at 48 kHz.
export const kWeighted = (x) => biquad(biquad(x, 1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585), 1, -2, 1, -1.99004745483398, 0.99007225036621);

// What a telephone's speaker leaves of it: nothing much under 200 Hz (24 dB an octave).
export function phone(x, hz = 200, rate = RATE) {
  let out = x;
  for (const q of [0.5412, 1.3066]) {
    const w = (2 * Math.PI * hz) / rate, alpha = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + alpha;
    out = biquad(out, (1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, (-2 * c) / a0, (1 - alpha) / a0);
  }
  return out;
}

const lufs = (power) => (power > 0 ? -0.691 + 10 * Math.log10(power) : -Infinity);
function blocks(k, from, to, length, step) {
  const out = [];
  for (let a = from; a + length <= to; a += step) {
    let sum = 0;
    for (let i = a; i < a + length; i++) sum += k[i] * k[i];
    out.push(sum / length);
  }
  return out;
}
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

// Loudness of the stretch [from, to) in seconds of a K-weighted signal.
export function loudness(k, from, to, rate = RATE) {
  const a = Math.round(from * rate), b = Math.min(k.length, Math.round(to * rate));
  const short = blocks(k, a, b, 0.4 * rate, 0.1 * rate);
  const loud = short.filter((p) => lufs(p) > -70);
  const gate = loud.length ? lufs(mean(loud)) - 10 : 0;
  const kept = loud.filter((p) => lufs(p) > gate);
  const sorted = short.map(lufs).sort((x, y) => x - y);
  return {
    // the level of what is always there, and of what stands out of it
    floor: sorted[Math.floor(sorted.length * 0.2)],
    top: sorted[Math.floor(sorted.length * 0.95)],
    integrated: kept.length ? lufs(mean(kept)) : -Infinity,
    shortMax: Math.max(-Infinity, ...blocks(k, a, b, 3 * rate, 0.5 * rate).map(lufs)),
    momentaryMax: Math.max(-Infinity, ...short.map(lufs)),
    quiet: short.length ? short.filter((p) => lufs(p) < -50).length / short.length : 1,
  };
}

// True peak, dBTP: four times oversampled with a windowed sinc.
export function truePeak(x, from = 0, to = x.length) {
  const taps = 12;
  const phases = [1, 2, 3].map((p) => Array.from({ length: taps }, (_, n) => {
    const d = n - taps / 2 + 1 - p / 4;
    return (Math.sin(Math.PI * d) / (Math.PI * d)) * (0.5 + 0.5 * Math.cos((Math.PI * d) / (taps / 2)));
  }));
  let peak = 0;
  for (let i = from; i < to; i++) {
    peak = Math.max(peak, Math.abs(x[i]));
    if (Math.abs(x[i]) < peak * 0.6) continue;
    for (const h of phases) {
      let v = 0;
      for (let n = 0; n < taps; n++) v += h[n] * (x[i + n - taps / 2 + 1] || 0);
      peak = Math.max(peak, Math.abs(v));
    }
  }
  return 20 * Math.log10(peak || 1e-9);
}

// Steps in the signal that stand far above how fast it was moving just around them.
export function clicks(x, rate = RATE) {
  const out = [];
  const half = Math.round(rate * 0.005);
  for (let i = 1; i < x.length; i++) {
    const d = Math.abs(x[i] - x[i - 1]);
    if (d < 0.08) continue;
    let sum = 0, n = 0;
    for (let j = Math.max(1, i - half); j < Math.min(x.length, i + half); j++) {
      if (Math.abs(j - i) < 3) continue;
      sum += (x[j] - x[j - 1]) ** 2;
      n++;
    }
    const around = Math.sqrt(sum / n);
    if (d > around * 10) { out.push({ at: i / rate, step: d, ratio: d / (around || 1e-9) }); i += half; }
  }
  return out;
}

export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const w = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(w * k), s = Math.sin(w * k), a = i + k, b = a + len / 2;
        const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}
function power(x, at, size) {
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let i = 0; i < size; i++) re[i] = (x[at + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  fft(re, im);
  return Float64Array.from({ length: size / 2 }, (_, i) => re[i] * re[i] + im[i] * im[i]);
}

export const BANDS = [0, 120, 500, 2000, 6000, 24000];
// Share of the energy in each band, in percent.
export function spectrum(x, from, to, rate = RATE) {
  const size = 8192;
  const sum = new Array(BANDS.length - 1).fill(0);
  for (let at = Math.round(from * rate); at + size <= Math.min(x.length, to * rate); at += size / 2) {
    power(x, at, size).forEach((p, i) => {
      const f = (i * rate) / size;
      sum[BANDS.findIndex((b) => f < b) - 1] += p;
    });
  }
  const total = sum.reduce((a, b) => a + b, 0) || 1;
  return sum.map((v) => Math.round((1000 * v) / total) / 10);
}

// A picture of it: time across, 40 Hz to 16 kHz upwards (logarithmic), 80 dB of range.
export function spectrogram(canvas, x, from, to, marks = [], rate = RATE) {
  const W = 1600, H = 360, size = 4096;
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const image = g.createImageData(W, H);
  for (let col = 0; col < W; col++) {
    const p = power(x, Math.round((from + ((to - from) * col) / W) * rate), size);
    for (let row = 0; row < H; row++) {
      const f = 40 * Math.pow(400, (H - 1 - row) / (H - 1));
      const next = 40 * Math.pow(400, (H - row) / (H - 1));
      const a = Math.floor((f * size) / rate), b = Math.max(a + 1, Math.floor((next * size) / rate));
      let m = 0;
      for (let i = a; i < b; i++) m = Math.max(m, p[i] || 0);
      const v = Math.max(0, Math.min(1, (10 * Math.log10(m / (size * size / 16) + 1e-12) + 80) / 80));
      image.data.set([255 * Math.min(1, v * 1.8), 255 * Math.max(0, v * 1.8 - 0.7), 255 * Math.max(0.05, Math.sin(v * 3.1) * 0.6), 255], (row * W + col) * 4);
    }
  }
  g.putImageData(image, 0, 0);
  g.fillStyle = '#fff';
  g.font = '11px sans-serif';
  for (const [t, label] of marks) {
    const px = ((t - from) / (to - from)) * W;
    if (px < 0 || px > W) continue;
    g.fillRect(px, 0, 1, H);
    g.fillText(label, px + 3, 12);
  }
  for (const f of [120, 1000, 6000]) {
    const row = H - 1 - (Math.log(f / 40) / Math.log(400)) * (H - 1);
    g.globalAlpha = 0.35; g.fillRect(0, row, W, 1); g.globalAlpha = 1;
    g.fillText(`${f} Hz`, 3, row - 3);
  }
}
