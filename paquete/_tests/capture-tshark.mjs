// jose.pcap against tshark, for many visits. Not part of `node --test` (it needs tshark):
//   nice -n 10 node paquete/_tests/capture-tshark.mjs [random visits, default 500]
//   nice -n 10 node paquete/_tests/capture-tshark.mjs downloaded.pcap ...   (files from real journeys)
// No stream may hold two years, and no packet may be read as sent again, out of order,
// acknowledged twice, on a port used before or after one not captured, unless a tap's story
// tells it. Every file must have no malformed packet, no bad checksum, no expert error, no warning or
// note beyond those listed below, and the followed stream must be the request and the CV.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { buildCapture } from '../capture/build.js';
import { httpResponse } from '../scenes/10-arrival.response.js';
import { rng } from '../core/math.js';
import { REQUEST } from '../core/packet.js';

const run = promisify(execFile);
const window = {};
new Function('window', fs.readFileSync(path.resolve(import.meta.dirname, '..', '..', 'resume-data.js'), 'utf8'))(window);
const data = window.CV_DATA;

// what the story itself explains
const EXPECTED = new Map([
  ['Connection reset (RST)', 'the firewall refuses port 23'],
  ['This frame is a (suspected) retransmission', 'sent again: only on the taps of TOLD'],
  ["Didn't find padding of zeros, and an undecoded trailer exists. There may be padding of non-zeros.", 'the hidden root cause'],
  ['This frame initiates the connection closing', 'FIN'],
  ['This frame undergoes the connection closing', 'FIN'],
]);
const WARNING = 0x00600000, NOTE = 0x00400000;
// The taps (by the year their name starts with) where the scene sends something again: the
// frame the 2011 trunk refused, and a SYN nobody answers in 2022 or 2025.
const TOLD = new Set(['2011', '2022', '2025']);
const ANALYSIS = ['retransmission', 'fast_retransmission', 'spurious_retransmission', 'out_of_order', 'duplicate_ack', 'reused_ports', 'lost_segment', 'ack_lost_segment'];

const random = rng(2026);
const pick = (list) => list[Math.floor(random() * list.length)];
function visit() {
  const history = {};
  const maybe = (key, values) => { const v = pick([undefined, ...values]); if (v !== undefined) history[key] = { value: v, at: 8 }; };
  maybe('volume1', [8, 20, 41, 42, 60, 78, 79, 100]);
  maybe('prio2', [1, 2, 3]);
  maybe('vlan4', [10, 20, 30]);
  maybe('dport5', [23, 443]);
  maybe('strike6', [1]);
  maybe('place7', [12345, 54321, 31245, 1, 5]);
  maybe('replica8', [1, 2, 3]);
  maybe('share9', [1, 2, 3, 4, 5, 6]);
  const tries = pick([[], [6.1], [7.5], [6.1, 7.5], [6.1, 6.9], [6, 7.1, 8], [6.1, 7, 9]]);
  if (tries.length) history.retry3 = { value: 1, at: tries.at(-1), ...(tries.length > 1 && { tries }) };
  return { lang: pick(['es', 'en']), history };
}
const did = (o) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value, at: 8 }]));
const FAILED = { ...did({ volume1: 95, prio2: 3, vlan4: 30, dport5: 23, strike6: 1, place7: 54321, replica8: 1, share9: 1 }),
  retry3: { value: 1, at: 6.9, tries: [6.1, 6.9] } };

const RIGHT = did({ volume1: 60, prio2: 1, vlan4: 20, dport5: 443, strike6: 1, place7: 12345, replica8: 2, share9: 6 });
const files = process.argv.slice(2).filter((a) => a.endsWith('.pcap'));
const journeys = ['es', 'en'].flatMap((lang) => [{ lang, history: {} }, { lang, history: RIGHT }, { lang, history: FAILED }]);
const visits = files.length ? files.map((file) => ({ file }))
  : [...journeys, ...Array.from({ length: Number(process.argv[2] ?? 500) }, visit)];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jose-pcap-'));
const seen = new Map();
const sentAgain = new Set();
const problems = [];
const CHECKS = ['-o', 'ip.check_checksum:TRUE', '-o', 'tcp.check_checksum:TRUE'];

async function check(n) {
  const { lang, history, file: given } = visits[n];
  const file = given ?? path.join(dir, `${n}.pcap`);
  if (!given) fs.writeFileSync(file, buildCapture({ lang, data, history }));
  const fail = (what) => problems.push(`${what}: ${given ?? `${lang} ${JSON.stringify(history)}`}`);
  const { stdout, stderr } = await run('tshark', ['-r', file, ...CHECKS, '-T', 'fields', '-E', 'separator=/t', '-E', 'aggregator=|',
    '-e', 'tcp.stream', '-e', 'ip.checksum.status', '-e', 'tcp.checksum.status', '-e', '_ws.malformed',
    '-e', '_ws.expert.severity', '-e', '_ws.expert.message', '-e', 'frame.interface_id', '-e', 'http.response.code', '-e', 'frame.interface_name', '-e', 'frame.time_epoch',
    ...ANALYSIS.flatMap((a) => ['-e', `tcp.analysis.${a}`])], { maxBuffer: 1 << 26 });
  if (stderr.trim()) fail(`tshark said ${stderr.trim()}`);
  let stream = null;
  const years = new Map();
  // (not trimmed: the last fields of a row are usually empty)
  for (const row of stdout.split('\n').filter(Boolean)) {
    const [tcpStream, ip, tcp, malformed, severities, messages, iface, code, tap, time, ...analysis] = row.split('\t');
    const year = new Date(Number(time) * 1000).getUTCFullYear();
    // (the trunk's handshake is stamped just before its first frame: the same day)
    if (!years.has(tcpStream)) years.set(tcpStream, year);
    else if (years.get(tcpStream) !== year) fail(`stream ${tcpStream} holds ${years.get(tcpStream)} and ${year}`);
    ANALYSIS.forEach((name, i) => {
      if (!analysis[i]) return;
      // a fast or spurious retransmission is one too
      if (name.endsWith('retransmission') && TOLD.has(tap.slice(0, 4))) { sentAgain.add(tap); return; }
      fail(`${name} on ${tap}`);
    });
    if (ip !== '1' || tcp !== '1') fail(`checksum status ${ip}/${tcp}`);
    if (malformed) fail('malformed');
    if (iface === '0' && code === '200') stream = tcpStream;
    severities.split('|').forEach((s, i) => {
      const severity = Number(s), message = messages.split('|')[i];
      if (severity < NOTE || message === undefined) return;
      seen.set(message, (seen.get(message) ?? 0) + 1);
      if (severity > WARNING || !EXPECTED.has(message)) fail(`expert ${severity} ${message}`);
    });
  }
  if (stream === null) return fail('no 200 OK on interface 0');
  if (given) return;
  const followed = await run('tshark', ['-r', file, '-q', '-z', `follow,tcp,raw,${stream}`], { maxBuffer: 1 << 26 });
  const lines = followed.stdout.split('\n').filter((l) => /^\t?[0-9a-f]+$/.test(l));
  const side = (back) => Buffer.from(lines.filter((l) => l.startsWith('\t') === back).join('').replace(/\t/g, ''), 'hex');
  if (side(false).toString() !== REQUEST) fail('followed stream: request differs');
  if (!side(true).equals(Buffer.from(httpResponse(data, lang).bytes))) fail('followed stream: the CV differs');
  fs.rmSync(file);
}

let next = 0;
await Promise.all(Array.from({ length: Math.min(4, os.availableParallelism()) }, async () => {
  while (next < visits.length) await check(next++);
}));
fs.rmSync(dir, { recursive: true, force: true });
console.log(`${visits.length} captures checked (${files.length ? 'given files' : `${journeys.length} journeys, ${visits.length - journeys.length} random`}), ${problems.length} problems`);
console.log(`  taps with something sent again: ${[...sentAgain].sort().join(', ') || 'none'}`);
for (const [message, count] of seen) console.log(`  ${count} × ${message} — ${EXPECTED.get(message) ?? 'UNEXPECTED'}`);
for (const p of problems.slice(0, 20)) console.log(p);
process.exitCode = problems.length ? 1 : 0;
