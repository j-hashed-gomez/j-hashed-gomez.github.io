// A scene shows the frames that tell its moment: often just the request. A capture of a real
// connection also holds the handshake, the acknowledgements and the close, so they are added
// here around the frames of one tap, never changing them.
import { segment, parse, FIN, SYN, RST, ACK } from './frame.js';

const STEP = 120; // microseconds between the frames added
const MSS = 1460;

const key = (f) => [f.src.join('.'), f.sport, f.dst.join('.'), f.dport].join(' ');
const reverse = (f) => [f.dst.join('.'), f.dport, f.src.join('.'), f.sport].join(' ');

// frames: [{ ts, bytes, comment? }] of one tap, in order. Returns them with the rest added,
// sorted by time. serverTtl: the hop count a reply carries where this tap listens.
export function complete(frames, { serverTtl }) {
  const conversations = new Map();
  for (const frame of frames) {
    const f = parse(frame.bytes);
    // the client is whoever sent the first frame of the conversation
    const mine = conversations.has(reverse(f)) ? reverse(f) : key(f);
    if (!conversations.has(mine)) conversations.set(mine, []);
    conversations.get(mine).push({ ...f, ts: frame.ts, client: mine === key(f) });
  }
  const added = [];
  for (const list of conversations.values()) added.push(...around(list, serverTtl));
  return frames.concat(added).sort((a, b) => a.ts - b.ts);
}

function around(list, serverTtl) {
  const data = list.filter((f) => f.client && f.payload.length);
  const syn = list.find((f) => f.client && f.flags === SYN);
  const answered = list.some((f) => !f.client && (f.flags & SYN));
  const reset = list.some((f) => f.flags & RST);
  // a SYN nobody answered stays unanswered; a segment refused with a reset had no connection
  if (!data.length || (reset && !syn)) return [];
  const first = data[0];
  const last = data.at(-1); // a frame resent after a drop is the one that got through
  const out = [];
  let id = 1;
  const send = (ts, client, flags, seq, ack, extra = {}) => {
    const own = client ? last : { src: last.dst, dst: last.src, srcMac: last.dstMac, dstMac: last.srcMac, sport: last.dport, dport: last.sport };
    out.push({
      ts,
      bytes: segment({ ...own, payload: [], vlan: last.vlan, ttl: client ? last.ttl : serverTtl, id: extra.id ?? (client ? last.id + id++ : id++), flags, seq: seq >>> 0, ack: ack >>> 0, mss: flags & SYN ? MSS : null }),
    });
  };
  const serverSeq = first.ack; // what the client expects next from the other side
  if (!answered) {
    const at = syn ? syn.ts : first.ts - STEP * 4;
    if (!syn) send(at, true, SYN, first.seq - 1, 0, { id: first.id - 2 });
    send(at + STEP, false, SYN | ACK, serverSeq - 1, first.seq, { id: 0 });
    send(at + STEP * 2, true, ACK, first.seq, serverSeq, { id: first.id - 1 });
  }
  if (list.some((f) => f.flags & (FIN | RST))) return out;
  const end = last.seq + last.payload.length;
  let ts = Math.max(...list.map((f) => f.ts)) + STEP;
  send(ts, false, ACK, serverSeq, end);
  send((ts += STEP * 8), true, FIN | ACK, end, serverSeq);
  send((ts += STEP), false, FIN | ACK, serverSeq, end + 1);
  send((ts += STEP), true, ACK, end + 1, serverSeq + 1);
  return out;
}

