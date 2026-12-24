import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { bestOrder } from '../showcase-order.js';

// Small title pool so stats hit often and duplicates happen.
const TITLES = [
  'Teaser', 'Wedding Highlight', 'Save the Date', 'Promo Cut', 'Trailer',
  'Our Song', 'Pre-wedding Shoot', 'Prewedding Goa', 'Couple Shoot',
  'Wedding Film', 'Reception', 'Engagement', 'Haldi', 'Arun & Priya', '',
];
const titleArb = fc.oneof(
  { weight: 5, arbitrary: fc.constantFrom(...TITLES) },
  { weight: 1, arbitrary: fc.string({ maxLength: 12 }) },
);
const categoryArb = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom('', 'Teaser', 'Pre-wedding', 'Wedding') },
  { weight: 1, arbitrary: fc.string({ maxLength: 12 }) },
);

// Distinct objects (references matter), duplicate titles allowed.
const itemsArb = fc.array(fc.record({ title: titleArb, category: categoryArb }), { maxLength: 25 });

// Consistent stats: rate = min(1, halfway / opens) or 0, proven = opens >= 5.
// Opens drawn from a few values so proven strong, proven weak, unproven and rate ties all occur.
const statArb = fc
  .record({
    opens: fc.constantFrom(0, 1, 4, 5, 5, 10, 10, 20),
    halfway: fc.constantFrom(0, 1, 2, 5, 10, 25),
  })
  .map(({ opens, halfway }) => ({
    opens,
    halfway,
    rate: opens ? Math.min(1, halfway / opens) : 0,
    proven: opens >= 5,
  }));

const statsArb = fc
  .uniqueArray(fc.constantFrom(...TITLES), { maxLength: TITLES.length })
  .chain((titles) => fc.tuple(...titles.map((t) => statArb.map((s) => [t, s]))))
  .map((entries) => new Map(entries));

// Feature: showcase-bulk-videos, Property 6: Best order is stable when reapplied
// **Validates: Requirements 2.9**
test('Feature: showcase-bulk-videos, Property 6: Best order is stable when reapplied', async () => {
  // fast-check 5 returns a Promise from fc.assert; await it so a failure fails this test.
  await fc.assert(
    fc.property(itemsArb, statsArb, (items, stats) => {
      const once = bestOrder(items, stats);
      const twice = bestOrder(once, stats);
      assert.equal(twice.length, once.length);
      twice.forEach((item, i) => assert.equal(item, once[i])); // same reference at each position
    }),
    { numRuns: 300 }
  );
});
