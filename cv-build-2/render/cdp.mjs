// Minimal DevTools-protocol driver: one browser, one page. Closes it by its own PID.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export async function browser() {
  const dir = mkdtempSync(join(tmpdir(), 'render-'));
  const p = spawn('nice', ['-n', '10', 'chromium', '--headless=new', '--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((res, rej) => { let buf = ''; p.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on (\S+)/); if (m) res(m[1]); }); p.on('exit', () => rej(new Error(buf))); });
  const ws = new WebSocket(url);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0; const wait = new Map(); const listeners = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); } else listeners.forEach((f) => f(m)); };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { wait.set(++id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, pa) => send(m, pa, sessionId);
  await s('Page.enable'); await s('Runtime.enable'); await s('Log.enable'); await s('Network.enable');
  const log = [];
  listeners.push((m) => {
    if (m.method === 'Runtime.exceptionThrown') log.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) log.push(m.params.type + ' ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') log.push('LOG ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
  });
  const ev = async (expression) => { const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const size = (w, h, opts = {}) => s('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: opts.dpr || 1, mobile: !!opts.mobile });
  const go = async (u) => { const loaded = new Promise((r) => { const f = (m) => { if (m.method === 'Page.loadEventFired') { listeners.splice(listeners.indexOf(f), 1); r(); } }; listeners.push(f); }); await s('Page.navigate', { url: u }); await loaded; };
  const until = async (expr, ms = 60000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await ev(expr)) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error('timeout ' + expr); };
  const close = async () => { try { await send('Browser.close'); } catch {} await new Promise((r) => { if (p.exitCode !== null) r(); else { p.on('exit', r); setTimeout(() => { p.kill('SIGKILL'); r(); }, 5000); } }); ws.close(); rmSync(dir, { recursive: true, force: true }); };
  return { s, ev, size, go, until, close, log, listeners, pid: p.pid };
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
