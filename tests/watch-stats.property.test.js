// Feature: showcase-bulk-videos, Property 4: Watch stats match a direct count
// **Validates: Requirements 3.2, 3.3**
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { watchStats } from '../showcase-order.js';

const TITLES = ['Ravi & Priya Teaser', 'Full Wedding Film', 'Pre-wedding Song', 'Reception'];
const SUFFIXES = [' (25%)', ' (50%)', ' (75%)', ' (100%)'];
const OTHER_KINDS = ['pdf', 'visit', 'contact', 'video_play'];

const title = fc.constantFrom(...TITLES);
const suffixed = fc.tuple(title, fc.constantFrom(...SUFFIXES)).map(([t, s]) => t + s);

// "video" and "video_progress" are weighted up so titles often reach 5+ opens with a small pool.
const event = fc.oneof(
  { weight: 5, arbitrary: title.map((item) => ({ kind: 'video', item })) },
  { weight: 4, arbitrary: suffixed.map((item) => ({ kind: 'video_progress', item })) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constantFrom(...OTHER_KINDS), item: fc.oneof(title, suffixed) }) },
);

// size: 'max' uses the whole 0..80 length range; fast-check's default keeps arrays near 10 events.
const events = fc.array(event, { maxLength: 80, size: 'max' });

// Independent count: opens by exact item, halfway by exact "<title> (50%)" item.
function directCount(events, t) {
  const opens = events.filter((e) => e.kind === 'video' && e.item === t).length;
  const halfway = events.filter((e) => e.kind === 'video_progress' && e.item === `${t} (50%)`).length;
  return { opens, halfway, rate: opens === 0 ? 0 : Math.min(1, halfway / opens), proven: opens >= 5 };
}

test('Feature: showcase-bulk-videos, Property 4: Watch stats match a direct count', async () => {
  // fast-check 5's fc.assert returns a Promise; await it so a failure fails this test.
  await fc.assert(
    fc.property(events, (evs) => {
      const stats = watchStats(evs);
      for (const t of TITLES) {
        const want = directCount(evs, t);
        const got = stats.get(t);
        if (want.opens > 0 || want.halfway > 0) {
          assert.ok(got, `missing stats for "${t}"`);
          assert.deepEqual(got, want);
        } else if (got) {
          // A title seen only in uncounted events may be omitted; if present it must be all zero.
          assert.deepEqual(got, { opens: 0, halfway: 0, rate: 0, proven: false });
        }
      }
      // No keys other than real titles (e.g. "Title (25%)" must never become a key).
      for (const key of stats.keys()) assert.ok(TITLES.includes(key), `unexpected key "${key}"`);
    }),
    { numRuns: 300 },
  );
});

test('Property 4 generator reaches proven titles', async () => {
  // Sanity check that the generator exercises proven = true, not just the low-open path.
  // fast-check 5's fc.sample returns a Promise.
  const samples = await fc.sample(events, 200);
  const hits = samples.filter((evs) => TITLES.some((t) => directCount(evs, t).proven)).length;
  assert.ok(hits > 20, `only ${hits} of 200 samples had a proven title`);
});
