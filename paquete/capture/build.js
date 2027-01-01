// jose.pcap, made from what this visitor did. A pure function of { lang, data, history }:
// the same decisions give the same bytes. The frames of the scenes come through join.js
// and core/packet.js exactly as they are shown.
import { packetAt, framesAt, ascii, REQUEST, ADDR, DEFAULTS, TRUNK_VLANS } from '../core/packet.js';
import { segment, parse, FIN, SYN, ACK } from './frame.js';
import { STAGES } from '../core/timeline.js';
import { complete } from './complete.js';
import { tlsHandshake } from './tls.js';
import { pcapng } from './pcapng.js';
import { WORDS, ROOT_CAUSE } from './words.js';
import join from './join.js';

// When each tap was listening, in microseconds: fixed dates, one per year of the journey.
const WHEN = {
  mail: 1200355200e6, // 2008-01-15
  trunk: 1300060800e6, // 2011-03-14
  wall: 1539561600e6, // 2018-10-15: Atos ran from 2016 to 2019, and TLS 1.3 is of August 2018
  city: 1642377600e6, // 2022-01-17
  fleet: 1743984000e6, // 2025-04-07
  main: 1772442000e6, // 2026-03-02
};
const MINIMUM = 60; // the shortest Ethernet frame, without its check sequence

const valueOf = (history, key) => history[key]?.value ?? null;

// The choices that change bytes, as core/packet.js takes them.
export function choicesOf(history) {
  const out = {};
  for (const [name, key] of [['volume', 'volume1'], ['prio', 'prio2'], ['vlan', 'vlan4'], ['dport', 'dport5']]) {
    if (history[key]) out[name] = history[key].value;
  }
  return out;
}

// Replies carry the hops between the server and wherever the tap listens.
const replyTtl = (clientTtl) => 121 - clientTtl;
const MSS = 1460;
// A frame of a scene that is not read byte for byte on screen, with what a real one would
// carry: the segment size on a SYN, or the hops left where this tap listens.
const rewritten = (bytes, change) => segment({ ...parse(bytes), ...change });

function mailTap(history, words, sources) {
  const frames = sources.mail(history.retry3 ?? null);
  const last = Math.max(...frames.map((f) => f.attempt));
  const starts = new Map();
  let refused = 0;
  return frames.map((f, n) => {
    const opening = !starts.has(f.attempt);
    if (opening) starts.set(f.attempt, f.u);
    // a minute between hasty retries, five until the one that is accepted
    const wait = f.attempt === 0 ? 0 : f.attempt === last ? 300 : f.attempt * 60;
    let comment;
    if (f.line?.startsWith('451')) comment = refused++ ? words.early : words.greylisted;
    if (opening && f.attempt === last && last > 0) comment = words.later;
    // the tap is where the request leaves: what the server says has crossed the road back
    const change = { ...(f.who === 'S' && { ttl: replyTtl(parse(frames[0].bytes).ttl) }), ...(parse(f.bytes).flags & SYN && { mss: MSS }) };
    const bytes = Object.keys(change).length ? rewritten(f.bytes, change) : f.bytes;
    return { ts: WHEN.mail + wait * 1e6 + Math.round((f.u - starts.get(f.attempt)) * 1e6) + n * 40, bytes, comment };
  });
}

function trunkTap(choices, words) {
  const asked = choices.vlan ?? DEFAULTS.vlan;
  const refused = !TRUNK_VLANS.includes(asked);
  const frames = framesAt(3, choices).map((p, n) => ({
    ts: WHEN.trunk + n * 1e6, // the retransmission timer: one second
    bytes: p.bytes,
    comment: !refused ? words.tagged(asked) : n === 0 ? words.dropped(asked) : words.resent,
  }));
  return complete(frames, { serverTtl: replyTtl(parse(frames[0].bytes).ttl), synComment: () => (refused ? words.opened(asked) : undefined) });
}

function wallTap(choices, words) {
  const sent = framesAt(4, choices);
  const refused = sent.length > 1;
  const frames = sent.map((p, n) => ({
    ts: WHEN.wall + (refused ? [0, 2000, 1e6][n] : 0),
    bytes: p.bytes,
    comment: refused && n === 0 ? words.telnet : n === sent.length - 1 ? words.sealed : undefined,
  }));
  const opening = (port) => (port === 443 ? tlsHandshake().map((m) => ({ ...m, comment: m.hello ? words.handshake : undefined })) : []);
  return complete(frames, { serverTtl: replyTtl(parse(frames[0].bytes).ttl), opening });
}

// options(flags): what a SYN the screen does not show whole can still carry, or nothing.
function sceneTap(capture, decision, when, options) {
  if (!capture) return [];
  const frames = capture(decision && { ...decision, by: 'visitor', at: decision.at ?? 0 })
    .map((f, n) => {
      const change = options(parse(f.bytes).flags);
      return { ts: when + Math.round(f.at * 1e6) + n * 5, bytes: change ? rewritten(f.bytes, change) : f.bytes };
    });
  return complete(frames, { serverTtl: 64 });
}

// the layers the packet's own record holds: the ones really tried, not every click
const layersOf = (history) => (history.place7 ? packetAt(6, { place: history.place7 }).image.picks.join('') : '') || null;

function story(history, words, seen) {
  const choices = choicesOf(history);
  const told = {
    0: () => { const tape = packetAt(0, choices); return words.tape(tape.record.volume, tape.record.loads, tape.bytes); },
    1: () => { const job = packetAt(1, choices); return words.ebcdic(job.job.prio, !!history.prio2, job.bytes); },
    5: () => words.strike(!!history.strike6),
    6: () => words.layers(layersOf(history)),
    7: () => words.replica(valueOf(history, 'replica8')),
    8: () => words.share(valueOf(history, 'share9')),
  };
  // 2008, 2011 and 2016 tell their part in their own taps: here only if they were skipped
  const lines = STAGES.slice(0, -1).map((stage, i) => (seen(i) ? told[i]?.() : words.unseen(stage.year)));
  return [words.arrived, ...lines.filter(Boolean)].join('\n');
}

// The connection behind the balancer: the request as it arrives, and the answer.
function mainTap({ lang, data, history }, words, sources, seen) {
  const get = packetAt(9, choicesOf(history)).bytes;
  const request = parse(get);
  const response = sources.response(data, lang).map((p) => p.bytes);
  const replies = response.map(parse);
  const client = { srcMac: ADDR.clientMac, dstMac: ADDR.gatewayMac, src: ADDR.client, dst: ADDR.server, sport: request.sport, dport: request.dport, ttl: request.ttl };
  const server = { srcMac: ADDR.gatewayMac, dstMac: ADDR.clientMac, src: ADDR.server, dst: ADDR.client, sport: request.dport, dport: request.sport, ttl: replies[0].ttl };
  const asked = request.seq + REQUEST.length;
  const answered = replies.at(-1).seq + replies.at(-1).payload.length;
  const frames = [];
  let ts = WHEN.main;
  const add = (after, bytes, fromClient, comment) => frames.push({ ts: (ts += after), bytes, fromClient, comment });
  let clientId = request.id;
  const up = (after, flags, seq, ack, id, mss = null) => add(after, segment({ ...client, id, flags, seq, ack, mss }), true);
  let serverId = replies[0].id;
  const down = (after, flags, seq, ack, id, mss = null) => add(after, segment({ ...server, id, flags, seq, ack, mss }), false);

  up(0, SYN, request.seq - 1, 0, request.id - 2, 1460);
  down(180, SYN | ACK, replies[0].seq - 1, request.seq, 0, 1460);
  up(80, ACK, request.seq, replies[0].seq, request.id - 1);
  add(40, get, true, story(history, words, seen));
  down(220, ACK, replies[0].seq, asked, serverId - 1);
  response.forEach((bytes, n) => {
    add(n ? 90 : 3600, bytes, false, n ? undefined : seen(STAGES.length - 1) ? words.answer : `${words.ahead} ${words.answer}`);
    up(140, ACK, asked, replies[n].seq + replies[n].payload.length, ++clientId);
    serverId = replies[n].id;
  });
  down(400, FIN | ACK, answered, asked, ++serverId);
  up(150, ACK, asked, answered + 1, ++clientId);
  up(600, FIN | ACK, asked, answered + 1, ++clientId);
  down(180, ACK, answered + 1, asked + 1, ++serverId);

  // What the server's own card hears is padded to the Ethernet minimum, and this sender's
  // card pads with whatever it had in memory.
  const leak = ascii(ROOT_CAUSE[lang]);
  let used = 0;
  for (const f of frames) {
    if (!f.fromClient || f.bytes.length >= MINIMUM) continue;
    const short = MINIMUM - f.bytes.length;
    const tail = leak.slice(used, used + short);
    used += short;
    f.bytes = [...f.bytes, ...tail, ...new Array(short - tail.length).fill(0)];
  }
  return frames;
}

// session.seen: the stages (0 to 9) the visitor has been on; without it, all of them.
const seenIn = ({ seen }) => {
  const set = seen && new Set(seen);
  return (i) => !set || set.has(i);
};

// The taps of one visit, in the order of their interfaces. A stage the visitor did not see
// has none; the connection the file is about is always there.
export function taps(session, sources = join) {
  const { lang, history } = session;
  const words = WORDS[lang];
  const choices = choicesOf(history);
  const seen = seenIn(session);
  return [
    ['main', null, () => mainTap(session, words, sources, seen)],
    ['mail', 2, () => mailTap(history, words, sources)],
    ['trunk', 3, () => trunkTap(choices, words)],
    ['wall', 4, () => wallTap(choices, words)],
    ['city', 7, () => sceneTap(sources.city, history.replica8, WHEN.city,
      // its SYNs are on screen with no options, so the answer has none to agree to either
      () => null)],
    ['fleet', 8, () => sceneTap(sources.fleet, history.share9, WHEN.fleet, (flags) => flags & SYN && { mss: MSS })],
  ].filter(([, stage]) => stage === null || seen(stage))
    .map(([id, , make]) => ({ id, frames: make() }))
    .filter(({ frames }) => frames.length);
}

export function buildCapture(session, sources = join) {
  const words = WORDS[session.lang];
  const list = taps(session, sources);
  const packets = list.flatMap((tap, iface) => tap.frames.map((f) => ({ iface, ts: f.ts, bytes: f.bytes, comment: f.comment })));
  packets.sort((a, b) => a.ts - b.ts);
  const seen = seenIn(session);
  const skipped = STAGES.some((_, i) => !seen(i));
  return pcapng({
    comment: [words.section, ...(skipped ? [words.skipped] : []), words.limits].join('\n'),
    application: 'GET /jose',
    interfaces: list.map(({ id }) => ({ name: words.interfaces[id][0], description: words.interfaces[id][1] })),
    packets,
  });
}
