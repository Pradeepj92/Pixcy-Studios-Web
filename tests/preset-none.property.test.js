import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { bestOrder } from '../showcase-order.js';

// Titles mix preset keywords (and aliases) with group words, so a preset-aware sort would
// reorder them if it were wrongly switched on.
const TITLES = [
  'Soulful Brahmin Wedding Teaser', 'Hindu Wedding Film', 'Iyer Wedding Highlight',
  'Church Wedding Teaser', 'Christian Wedding Film', 'Nikah Highlight', 'Muslim Reception',
  'Baby Shower Promo', 'Seemantham Song', 'Our Song', 'Pre-wedding Shoot', 'Couple Shoot',
  'Teaser', 'Wedding Film', 'Save the Date', 'Arun & Priya', '',
];
const titleArb = fc.oneof(
  { weight: 5, arbitrary: fc.constantFrom(...TITLES) },
  { weight: 1, arbitrary: fc.string({ maxLength: 12 }) },
);
const categoryArb = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom('', 'Teaser', 'Pre-wedding', 'Wedding', 'Hindu', 'church') },
  { weight: 1, arbitrary: fc.string({ maxLength: 12 }) },
);
// Distinct objects (references matter), duplicate titles allowed.
const itemsArb = fc.array(fc.record({ title: titleArb, category: categoryArb }), { maxLength: 25 });

// Consistent stats: rate = min(1, halfway / opens) or 0, proven = opens >= 5.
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

const presetsArb = fc.array(
  fc.oneof(
    { weight: 4, arbitrary: fc.constantFrom('Hindu', 'Brahmin', 'Christian', 'Muslim', 'Baby Shower', 'Hindu copy', 'church') },
    { weight: 1, arbitrary: fc.string({ maxLength: 10 }) },
  ),
  { maxLength: 6 },
);

const sameOrder = (actual, expected) => {
  assert.equal(actual.length, expected.length);
  actual.forEach((item, i) => assert.equal(item, expected[i])); // same reference at each position
};

// Feature: showcase-bulk-videos, Property 9: No preset means the old order
// **Validates: Requirements 4.7**
test('Feature: showcase-bulk-videos, Property 9: No preset means the old order', async () => {
  await fc.assert(
    fc.property(itemsArb, statsArb, presetsArb, (items, stats, presets) => {
      const base = bestOrder(items, stats);
      sameOrder(bestOrder(items, stats, {}), base);
      sameOrder(bestOrder(items, stats, { presets }), base);
      sameOrder(bestOrder(items, stats, { preset: '', presets }), base);
      sameOrder(bestOrder(items, stats, { preset: '   ', presets }), base);
    }),
    { numRuns: 300 }
  );
});
