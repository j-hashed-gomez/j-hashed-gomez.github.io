// Renders and measures the sound in a headless Chromium. From the repository root:
//   node paquete/_tests/sound-render.mjs <out dir> [journey...] [--root <tree>] [--pictures]
// Journeys: auto, refused, jumps, twice. --root measures another checkout with this harness.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
const pictures = args.includes('--pictures') && !!args.splice(args.indexOf('--pictures'), 1);
const rootAt = args.indexOf('--root');
const root = resolve(rootAt < 0 ? join(here, '../..') : args.splice(rootAt, 2)[1]);
const out = resolve(args.shift() ?? join(tmpdir(), 'paquete-sound'));
const { STARTS, TOTAL } = await import(join(root, 'paquete/core/timeline.js'));

// What the visitor does in each telling. at: seconds into the stage.
const JOURNEYS = {
  auto: { length: TOTAL + 12 },
  refused: {
    length: TOTAL + 12,
    decisions: {
      volume1: { value: 12, at: 6 }, prio2: { value: 1, at: 5.6 }, retry3: { value: 1, at: 7.6, tries: [6.2, 7.6] },
      vlan4: { value: 30, at: 5 }, dport5: { value: 23, at: 8.6 }, strike6: { value: 1, at: 3 },
      place7: { value: 21345, at: 7, tries: [2.6, 3.6, 5, 6, 7] }, replica8: { value: 1, at: 7 }, share9: { value: 3, at: 5 }, unfold10: { value: 1, at: 11 },
    },
  },
  // the untouched journey up to the Monolith, rendered twice and compared
  twice: { length: 100, twice: true },
  // seconds of the recording, piece time there, rate: forwards, back, a scrub, a mute, the end
  jumps: {
    length: 60,
    time: [[0, 0, 1], [8, STARTS[3] + 7, 1], [14, STARTS[1] + 6, 1], [20, STARTS[5] + 8, 1], [26, STARTS[5] + 14, -3], [28, STARTS[5] + 8, 1], [33, STARTS[1] + 2, 9], [36, STARTS[7] + 3, 1], [44, TOTAL - 6, 1]],
    mute: [40, 42],
  },
};

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(req.url.split('?')[0]));
  if (path === '/') {
    res.writeHead(200, { 'content-type': 'text/html' });
    // the page's own elements, which some scenes build on, without the piece that draws
    const page = (await readFile(join(root, 'paquete.html'), 'utf8')).replace(/<script[^>]*main\.js[^>]*><\/script>/, '');
    return res.end(page.replace('</body>', '<script type="module" src="/paquete/_tests/sound-page.js"></script></body>'));
  }
  // the harness comes from this checkout, everything it measures from the one asked for
  const file = /^\/paquete\/_tests\/sound-/.test(path) ? join(here, path.split('/').pop()) : join(root, path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));

const profile = await mkdtemp(join(tmpdir(), 'paquete-chromium-'));
const browser = spawn(process.env.CHROMIUM ?? 'chromium', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--window-size=1280,720', '--no-first-run', '--autoplay-policy=no-user-gesture-required', `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore' });
try {
  let port = null;
  for (let i = 0; i < 100 && !port; i++) {
    await new Promise((done) => setTimeout(done, 100));
    port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0] || null;
  }
  let page = null;
  for (let i = 0; i < 100 && !page; i++) {
    page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page' && p.url.startsWith('http'));
    if (!page) await new Promise((done) => setTimeout(done, 100));
  }
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done) => { socket.onopen = done; });
  let id = 0;
  const waiting = new Map();
  socket.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); };
  const send = (method, params) => new Promise((done) => { waiting.set(++id, done); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async (expression) => {
    const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (m.result?.exceptionDetails || m.error) throw new Error(JSON.stringify(m.result?.exceptionDetails ?? m.error).slice(0, 2000));
    return m.result.result.value;
  };
  for (let i = 0; i < 100 && !(await evaluate('window.soundReady === true')); i++) await new Promise((done) => setTimeout(done, 100));
  await mkdir(out, { recursive: true });
  for (const name of args.length ? args : ['auto']) {
    const result = await evaluate(`window.soundRun(${JSON.stringify(JOURNEYS[name])}, ${pictures})`);
    for (const [part, url] of Object.entries(result.pictures ?? {})) await writeFile(join(out, `${name}-${part}.png`), Buffer.from(url.split(',')[1], 'base64'));
    delete result.pictures;
    await writeFile(join(out, `${name}.json`), JSON.stringify(result));
    const show = (r) => `I ${r.integrated.toFixed(1)}  phone ${r.phone.toFixed(1)}  S ${r.shortMax.toFixed(1)}  TP ${r.truePeak.toFixed(1)}  floor ${r.floor.toFixed(0)} top ${r.top.toFixed(0)}  quiet ${Math.round(r.quiet * 100)}%  bands ${r.bands.join('/')}`;
    console.log(`== ${name}  ${result.apart === null ? '' : `two renders differ by ${result.apart.toFixed(0)} dBFS at most`}  clicks ${result.clickCount}  live max ${Math.max(0, ...result.nodes.map((n) => n[1]))}  last ${result.nodes.at(-1)?.slice(1)}`);
    console.log(`whole         ${show(result.whole)}`);
    for (const s of result.scenes) console.log(`${s.id.padEnd(13)} ${show(s)}`);
    if (result.errors.length) console.log(result.errors.join('\n'));
  }
  socket.close();
} finally {
  browser.kill();
  await new Promise((done) => browser.once('exit', done));
  server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
