import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { bestOrder } from '../showcase-order.js';

// Small title pool so stats apply and titles repeat.
const TITLES = ['Wedding Teaser', 'Pre-wedding Song', 'Full Film', 'Reception Highlights', 'Haldi', 'Untitled film'];
const titleArb = fc.oneof(fc.constantFrom(...TITLES), fc.string({ maxLength: 12 }));
const categoryArb = fc.oneof(
  fc.constantFrom('', 'Teaser', 'Pre-wedding', 'Wedding', 'Reception'),
  fc.string({ maxLength: 12 }),
);

// Rows as applyBestOrder builds them, plus extra fields that must be carried untouched.
const itemArb = fc.record({
  title: titleArb,
  category: categoryArb,
  url: fc.string({ maxLength: 20 }),
  row: fc.nat(1000),
});
const itemsArb = fc.array(itemArb, { maxLength: 25 });

// Consistent stats for one title: proven strong, proven weak, or new.
const statArb = fc.oneof(
  fc.integer({ min: 5, max: 200 }).chain((opens) =>
    fc.integer({ min: Math.ceil(opens * 0.2), max: opens }).map((halfway) => ({ opens, halfway }))),
  fc.integer({ min: 5, max: 200 }).chain((opens) =>
    fc.integer({ min: 0, max: Math.max(0, Math.ceil(opens * 0.2) - 1) }).map((halfway) => ({ opens, halfway }))),
  fc.integer({ min: 0, max: 4 }).chain((opens) =>
    fc.integer({ min: 0, max: opens }).map((halfway) => ({ opens, halfway }))),
).map(({ opens, halfway }) => ({
  opens, halfway, rate: opens ? Math.min(1, halfway / opens) : 0, proven: opens >= 5,
}));

const statsArb = fc.oneof(
  fc.constant(undefined),
  fc.constant(new Map()),
  fc.array(fc.tuple(fc.constantFrom(...TITLES), statArb), { maxLength: TITLES.length }).map((pairs) => new Map(pairs)),
);

// Feature: showcase-bulk-videos, Property 5: Best order only reorders
// **Validates: Requirements 2.8**
test('Feature: showcase-bulk-videos, Property 5: Best order only reorders', async () => {
  // fast-check 5 returns a promise from fc.assert, so it must be awaited.
  await fc.assert(
    fc.property(itemsArb, statsArb, (items, stats) => {
      const refs = [...items];
      // fc.record makes null-prototype objects, so snapshot own entries rather than cloning.
      const entries = (it) => Object.entries(it);
      const snapshot = items.map(entries);

      const out = bestOrder(items, stats);

      assert.ok(Array.isArray(out));
      assert.notEqual(out, items); // a new array
      assert.equal(out.length, items.length);

      // Same object references, each exactly once.
      const counts = new Map();
      for (const it of items) counts.set(it, (counts.get(it) || 0) + 1);
      for (const it of out) {
        assert.ok(counts.has(it), 'output contains an object not in the input');
        counts.set(it, counts.get(it) - 1);
      }
      for (const n of counts.values()) assert.equal(n, 0);

      // Input array and its objects are unchanged.
      assert.equal(items.length, refs.length);
      items.forEach((it, i) => assert.equal(it, refs[i]));
      assert.deepStrictEqual(items.map(entries), snapshot);
    }),
    { numRuns: 300 }
  );
});
