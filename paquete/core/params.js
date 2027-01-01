// URL parameters, so any instant and any branch can be reviewed.
//   t=42.5      draw exactly that instant (frozen, deterministic)
//   at=42.5     start playing from that instant
//   lang=es|en  language
//   d=vlan:30,dport:23,open4:1@6   fixed decisions (stage actions: openN:1[@seconds into the stage])
//   calm=1      force the reduced-motion version
//   q=0..2      fix the quality level
//   fail=3[:update]   make scene 3 fail on purpose
//   nogl=1      behave as a browser without WebGL
//   hex=1       open the hex view
//   zoom=2      look closer (1 is the author's framing; each scene has its limit)
//   focus=0.7,0.4  the point of the screen the zoom keeps still, as fractions from the top left
export function readParams(search) {
  const q = new URLSearchParams(search);
  const num = (k) => (q.has(k) && Number.isFinite(parseFloat(q.get(k))) ? parseFloat(q.get(k)) : null);
  const decisions = {};
  for (const item of (q.get('d') || '').split(',')) {
    const m = item.match(/^([a-z]+\d*):(\d+)(?:@(\d+(?:\.\d+)?))?$/);
    if (!m) continue;
    const next = { value: Number(m[2]), at: m[3] === undefined ? null : Number(m[3]) };
    // the same key again with a time is another attempt
    const before = decisions[m[1]];
    if (before?.at != null && next.at != null) next.tries = [...(before.tries ?? [before.at]), next.at].sort((a, b) => a - b);
    decisions[m[1]] = next;
  }
  const fail = (q.get('fail') || '').match(/^(\d+)(?::(load|update))?$/);
  return {
    t: num('t'),
    at: num('at'),
    lang: ['es', 'en'].includes(q.get('lang')) ? q.get('lang') : null,
    decisions,
    calm: q.get('calm') === '1',
    quality: num('q') === null ? null : Math.max(0, Math.min(2, Math.round(num('q')))),
    fail: fail ? { stage: Number(fail[1]), when: fail[2] || 'load' } : null,
    nogl: q.get('nogl') === '1',
    hex: q.get('hex') === '1',
    zoom: Math.max(1, num('zoom') ?? 1),
    focus: (([x, y]) => [x, y].map((v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.5)))((q.get('focus') || '').split(',').map(parseFloat)),
  };
}
