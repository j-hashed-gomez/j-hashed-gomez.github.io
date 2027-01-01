// jose.pcap against tshark, for many visits. Not part of `node --test` (it needs tshark):
//   nice -n 10 node paquete/_tests/capture-tshark.mjs [random visits, default 500]
// Every file must have no malformed packet, no bad checksum, no expert error, no warning or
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
  ['This frame is a (suspected) retransmission', 'a dropped VLAN or an unanswered SYN, sent again'],
  ['A new tcp session is started with the same ports as an earlier session in this trace', 'the same connection seen at another tap'],
  ["Didn't find padding of zeros, and an undecoded trailer exists. There may be padding of non-zeros.", 'the hidden root cause'],
  ['This frame initiates the connection closing', 'FIN'],
  ['This frame undergoes the connection closing', 'FIN'],
]);
const WARNING = 0x00600000, NOTE = 0x00400000;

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

const visits = [...['es', 'en'].flatMap((lang) => [{ lang, history: {} }, { lang, history: FAILED }]),
  ...Array.from({ length: Number(process.argv[2] ?? 500) }, visit)];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jose-pcap-'));
const seen = new Map();
const problems = [];
const CHECKS = ['-o', 'ip.check_checksum:TRUE', '-o', 'tcp.check_checksum:TRUE'];

async function check(n) {
  const { lang, history } = visits[n];
  const file = path.join(dir, `${n}.pcap`);
  fs.writeFileSync(file, buildCapture({ lang, data, history }));
  const fail = (what) => problems.push(`${what}: ${lang} ${JSON.stringify(history)}`);
  const { stdout, stderr } = await run('tshark', ['-r', file, ...CHECKS, '-T', 'fields', '-E', 'separator=/t', '-E', 'aggregator=|',
    '-e', 'tcp.stream', '-e', 'ip.checksum.status', '-e', 'tcp.checksum.status', '-e', '_ws.malformed',
    '-e', '_ws.expert.severity', '-e', '_ws.expert.message', '-e', 'frame.interface_id', '-e', 'http.response.code'], { maxBuffer: 1 << 26 });
  if (stderr.trim()) fail(`tshark said ${stderr.trim()}`);
  let stream = null;
  for (const row of stdout.trim().split('\n')) {
    const [tcpStream, ip, tcp, malformed, severities, messages, iface, code] = row.split('\t');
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
console.log(`${visits.length} captures checked (4 fixed visits, ${visits.length - 4} random), ${problems.length} problems`);
for (const [message, count] of seen) console.log(`  ${count} × ${message} — ${EXPECTED.get(message) ?? 'UNEXPECTED'}`);
for (const p of problems.slice(0, 20)) console.log(p);
process.exitCode = problems.length ? 1 : 0;
