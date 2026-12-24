import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { bestOrder, videoGroup } from '../showcase-order.js';

// Titles covering every Video_Group word plus plain names. Repeats are common so stats apply.
const TITLES = [
  'Arjun & Priya Teaser', 'Reception Highlight', 'Wedding Promo', 'Save the Date',
  'Our Song', 'Pre-wedding Film', 'Couple Shoot', 'Wedding Film', 'Reception', 'Haldi', 'Meera',
];
const titleArb = fc.oneof(fc.constantFrom(...TITLES), fc.string({ maxLength: 12 }));
const categoryArb = fc.oneof(
  fc.constantFrom('', 'Teaser', 'Pre-wedding', 'Wedding'),
  fc.string({ maxLength: 12 }),
);

const itemsArb = fc
  .array(fc.record({ title: titleArb, category: categoryArb }), { maxLength: 30 })
  .map((rows) => rows.map((r, i) => ({ ...r, id: i }))); // id = input index

// Consistent stats: rate = min(1, halfway / opens) or 0, proven = opens >= 5.
const fromCounts = ({ opens, halfway }) => ({
  opens, halfway, rate: opens ? Math.min(1, halfway / opens) : 0, proven: opens >= 5,
});
const statArb = fc.oneof(
  // Small counts give many exact ties and rates around 0.2 (1/5, 2/10).
  fc.record({ opens: fc.integer({ min: 0, max: 12 }), halfway: fc.integer({ min: 0, max: 15 }) }),
  // Rate exactly 0.2 for a proven title.
  fc.integer({ min: 1, max: 20 }).map((k) => ({ opens: 5 * k, halfway: k })),
  // Just below 0.2.
  fc.integer({ min: 2, max: 20 }).map((k) => ({ opens: 5 * k, halfway: k - 1 })),
  fc.integer({ min: 0, max: 200 }).chain((opens) =>
    fc.integer({ min: 0, max: opens + 10 }).map((halfway) => ({ opens, halfway }))),
).map(fromCounts);

const statsArb = fc.oneof(
  fc.constant(new Map()),
  fc.array(fc.tuple(fc.constantFrom(...TITLES), statArb), { maxLength: TITLES.length })
    .map((pairs) => new Map(pairs)),
);

// Keys computed in the test from the stats map, independent of showcase-order.js internals.
function keyOf(item, stats) {
  const s = stats.get(item.title);
  const group = videoGroup(item.title, item.category);
  if (!s || !s.proven) return { group, tier: 1, rate: 0 }; // New: all equal within a group
  return { group, tier: s.rate >= 0.2 ? 0 : 2, rate: s.rate };
}

function checkRules(items, stats) {
  const out = bestOrder(items, stats);
  assert.equal(out.length, items.length);
  const keys = out.map((it) => keyOf(it, stats));

  for (let i = 0; i + 1 < out.length; i++) {
    const a = keys[i], b = keys[i + 1];
    assert.ok(a.group <= b.group, `group out of order at ${i}: ${a.group} > ${b.group}`);
    if (a.group !== b.group) continue;
    assert.ok(a.tier <= b.tier, `tier out of order at ${i}: ${a.tier} > ${b.tier}`);
    if (a.tier === b.tier && a.tier !== 1) {
      assert.ok(a.rate >= b.rate, `rate out of order at ${i}: ${a.rate} < ${b.rate}`);
    }
  }

  // Stability: any two items with equal (group, tier, rate) keep their input order.
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      const a = keys[i], b = keys[j];
      if (a.group === b.group && a.tier === b.tier && a.rate === b.rate) {
        assert.ok(out[i].id < out[j].id, `tie not stable: input ${out[i].id} placed before ${out[j].id}`);
      }
    }
  }
}

// Feature: showcase-bulk-videos, Property 7: Best order follows group, tier and rate
// **Validates: Requirements 2.3, 2.4, 2.5, 2.6, 2.7, 3.5**
test('Feature: showcase-bulk-videos, Property 7: Best order follows group, tier and rate', async () => {
  // fast-check 5 returns a Promise from fc.assert; await it so a failure fails this test.
  await fc.assert(fc.property(itemsArb, statsArb, (items, stats) => checkRules(items, stats)), { numRuns: 300 });
});

// Req 3.5: with no watch history every item is New, so the order is by group only and stable.
test('Feature: showcase-bulk-videos, Property 7: Best order follows group, tier and rate (empty stats)', async () => {
  await fc.assert(fc.property(itemsArb, (items) => checkRules(items, new Map())), { numRuns: 200 });
});
