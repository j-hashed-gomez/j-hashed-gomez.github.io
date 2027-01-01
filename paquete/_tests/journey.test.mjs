import test from 'node:test';
import assert from 'node:assert/strict';

// the arrival's modules read nothing from the page when only asked for their knots
const { packetAt } = await import('../core/packet.js');
const { knotsOf } = await import('../scenes/10-arrival.path.js');
const { readParams } = await import('../core/params.js');

// as main.js hands the decisions to the packet model
const choicesOf = (history) => Object.fromEntries(Object.entries(history)
  .map(([key, d]) => [key.replace(/\d+$/, ''), /^(place|retry)/.test(key) ? d : d.value]));
const visit = (d) => readParams(`?d=${d}`).decisions;

// the marks on the last line, worked out from the record alone
function marks(r) {
  let placed = 0, wrong = 0;
  for (const id of r.picks ?? []) { if (Number(id) === placed + 1) placed++; else wrong++; }
  return [r.volume !== null && (r.volume < 42 || r.volume > 78) && 'tape', r.prio === 3 && 'wait', 'greylist',
    r.vlan !== null && ![10, 20].includes(r.vlan) && 'vlan', r.dport === 23 && 'port', wrong && 'build',
    r.replica === 1 && 'replica', r.share !== null && r.share !== 6 && 'queue'].filter(Boolean);
}

test('the packet at the end holds every decision, and the marks agree with it', () => {
  const all = visit('volume1:20@5,prio2:3@9,retry3:1@6,retry3:1@8,vlan4:30@7,dport5:23@8,place7:2@3.5,place7:21@5.7,replica8:1@7,share9:3@8');
  const { record } = packetAt(9, choicesOf(all));
  assert.deepEqual({ ...record, picks: record.picks.length }, { volume: 20, prio: 3, retries: 2, vlan: 30, dport: 23, picks: 2, replica: 1, share: 3 });
  assert.deepEqual(marks(record), knotsOf(record).map((k) => k.id));
});

test('an untouched journey records nothing, and choosing again replaces what was recorded', () => {
  assert.deepEqual(packetAt(9).record, { volume: null, prio: null, retries: 0, vlan: null, dport: null, picks: null, replica: null, share: null });
  const first = visit('volume1:20@5,vlan4:30@7,dport5:23@8,share9:3@8');
  const again = { ...first, ...visit('volume1:60@4,vlan4:10@6,dport5:443@6,share9:6@5') };
  const { record } = packetAt(9, choicesOf(again));
  assert.deepEqual([record.volume, record.vlan, record.dport, record.share], [60, 10, 443, 6]);
  assert.deepEqual(marks(record), knotsOf(record).map((k) => k.id));
  assert.deepEqual(marks(record), ['greylist']);
});
