import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { run, HOPS } from '../console/commands.js';
import { opens, opensDead } from '../console/panel.js';
import { packetAt, hex } from '../core/packet.js';
import { STAGES } from '../core/timeline.js';
import { httpResponse } from '../scenes/10-arrival.response.js';

const window = {};
new Function('window', fs.readFileSync(path.resolve(import.meta.dirname, '..', '..', 'resume-data.js'), 'utf8'))(window);
const at = (stage, extra = {}) => ({ lang: 'en', stage, packet: packetAt(stage, extra) });
const text = (input, state) => run(input, state).lines.join('\n');

test('ttl is read from the packet of the moment and goes down as it travels', () => {
  assert.match(text('ttl', at(0)), /no TTL/i);
  assert.match(text('ttl', at(1)), /EBCDIC/);
  let last = 65;
  for (let stage = 2; stage < 10; stage++) {
    const value = Number(text('ttl', at(stage)).match(/TTL (\d+)/)[1]);
    assert.ok(value < last);
    last = value;
  }
});

test('traceroute lists the ten eras as hops on documentation addresses, and where you are', () => {
  const lines = run('traceroute jose', at(3)).lines;
  assert.equal(lines.length, 1 + STAGES.length);
  for (const [, address] of HOPS) assert.match(address, /^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d+$/);
  assert.ok(lines[4].includes('you are here'));
  assert.equal(lines.filter((l) => l.includes('you are here')).length, 1);
});

test('hexdump prints the real bytes, every one of them, and hides what is not yet decided', () => {
  for (const stage of [0, 1, 4, 9]) {
    const p = packetAt(stage);
    const printed = run('hexdump', at(stage)).lines.slice(1).map((l) => l.slice(6, 6 + 16 * 3 - 1).trim()).join(' ');
    assert.equal(printed, p.bytes.map(hex).join(' '));
    assert.equal(run('hexdump', { ...at(stage), narrow: true }).lines.length - 1, Math.ceil(p.bytes.length / 8));
  }
  assert.match(text('hexdump', { ...at(4), packet: { ...packetAt(4), unknown: [36, 37] } }), /\?\? \?\?/);
});

test('set dport asks for a visible change only for the ports the perimeter knows', () => {
  for (const port of [23, 443]) assert.deepEqual(run(`set dport ${port}`, at(2)).action, { type: 'dport', value: port });
  for (const bad of ['set dport 80', 'set dport 22', 'set dport 8080', 'set dport 0', 'set dport 70000', 'set dport x', 'set ttl 3', 'set']) {
    assert.equal(run(bad, at(2)).action, undefined, bad);
    assert.ok(run(bad, at(2)).lines.length === 1, bad);
  }
});

test('every command and secret answers in both languages, and an unknown one with one line', () => {
  for (const input of ['help', 'ttl', 'traceroute', 'hexdump', 'set dport 23', 'load ""', 'ping 127.0.0.1', 'ping 192.0.2.1', 'whois 192.0.2.86', 'whois x',
    'sudo rm -rf /', 'udp', ':q', 'vim', 'tcpdump']) {
    for (const lang of ['es', 'en']) assert.ok(run(input, { ...at(3), lang }).lines.length > 0, input);
  }
  for (const input of ['frobnicate', 'constructor', '__proto__', 'toString', 'alert(1)', '<img src=x onerror=1>', 'x'.repeat(500)]) {
    const { lines, action } = run(input, at(3));
    assert.equal(lines.length, 1, input);
    assert.equal(action, undefined);
    assert.ok(lines[0].length < 200);
  }
  assert.deepEqual(run('set dport constructor', at(3)).lines.length, 1);
  assert.deepEqual(run('   ', at(3)).lines, []);
  assert.deepEqual(run(':q!', at(3)).action, { type: 'close' });
  assert.deepEqual(run('wget jose.pcap', at(3)).action, { type: 'capture' });
});

test('the tape joke is true: the answer is over thirty seconds at 1500 bit/s', () => {
  for (const lang of ['es', 'en']) assert.ok((httpResponse(window.CV_DATA, lang).bytes.length * 8) / 1500 > 30);
});

test('the key left of 1 opens it on English and Spanish keyboards, and no key of the journey does', () => {
  assert.ok(opens({ key: '`', code: 'Backquote' }));
  assert.ok(opens({ key: 'º', code: 'Backquote' }));
  assert.ok(opens({ key: 'º', code: 'IntlBackslash' }));
  for (const key of [' ', 'Enter', 'Escape', 'ArrowDown', 'h', 'm', '1', '0']) assert.ok(!opens({ key, code: key }), key);
  assert.ok(!opens({ key: '`', code: 'Backquote', ctrlKey: true }));
});

test('zoom asks for what window.paquete.zoom does', () => {
  assert.deepEqual(run('zoom 2', at(3)).action, { type: 'zoom', factor: 2 });
  assert.deepEqual(run('zoom 1.5 300 200', at(3)).action, { type: 'zoom', factor: 1.5, x: 300, y: 200 });
  assert.deepEqual(run('zoom reset', at(3)).action, { type: 'zoom', factor: null });
  for (const bad of ['zoom', 'zoom 0', 'zoom -2', 'zoom x', 'zoom 2 300', 'zoom 2 a b']) assert.equal(run(bad, at(3)).action, undefined, bad);
  assert.ok(run('help', at(0)).lines.some((l) => l.startsWith('zoom ')));
});

test('on a narrow screen no row of traceroute needs scrolling sideways', () => {
  for (const lang of ['es', 'en']) {
    for (let stage = 0; stage < 10; stage++) {
      const rows = run('traceroute', { ...at(stage), lang, narrow: true }).lines.slice(1);
      // 37 characters of the console's type fit on a screen 320 px wide
      for (const row of rows) assert.ok(row.length <= 37, row);
      assert.ok(rows[stage].endsWith('◀'));
    }
  }
});

test('the Spanish grave accent opens it, but not from a line being typed in', () => {
  const dead = { key: 'Dead', code: 'BracketLeft', target: { tagName: 'BODY' } };
  assert.ok(opensDead(dead));
  assert.ok(!opensDead({ ...dead, shiftKey: true }));
  assert.ok(!opensDead({ ...dead, target: { tagName: 'INPUT' } }));
  assert.ok(!opensDead({ ...dead, code: 'Quote' }));
});
