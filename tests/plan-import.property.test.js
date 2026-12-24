import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { planImport } from '../showcase-order.js';

// YouTube-style 11-character IDs.
const ID_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_'.split('');
const idArb = fc.array(fc.constantFrom(...ID_CHARS), { minLength: 11, maxLength: 11 }).map((cs) => cs.join(''));

// Links as extractLinks produces them: distinct IDs, in order first seen.
const linksArb = fc.uniqueArray(idArb, { maxLength: 20 }).chain((ids) =>
  fc.tuple(...ids.map((id) =>
    fc.record({
      kind: fc.constantFrom('video', 'reel'),
      title: fc.string({ maxLength: 20 }),
      category: fc.string({ maxLength: 12 }),
    }).map(({ kind, title, category }) => ({
      url: kind === 'reel' ? `https://www.youtube.com/shorts/${id}` : `https://youtu.be/${id}`,
      id, kind, title, category,
    }))
  ))
);

// Existing IDs: some taken from the links, plus unrelated IDs.
const caseArb = linksArb.chain((links) =>
  fc.tuple(
    fc.constant(links),
    fc.subarray(links.map((l) => l.id)),
    fc.array(idArb, { maxLength: 10 }),
  ).map(([ls, overlap, extra]) => ({ links: ls, existing: [...overlap, ...extra] }))
);

// Feature: showcase-bulk-videos, Property 3: Already listed videos are skipped
// **Validates: Requirements 1.11**
test('Feature: showcase-bulk-videos, Property 3: Already listed videos are skipped', async () => {
  // fast-check 5 returns a Promise from fc.assert; await it so a failure fails this test.
  await fc.assert(
    fc.property(caseArb, fc.boolean(), ({ links, existing }, asSet) => {
      const set = new Set(existing);
      const expectedAdd = links.filter((l) => !set.has(l.id));
      const expectedSkipped = links.filter((l) => set.has(l.id)).length;

      const { add, skipped } = planImport(links, asSet ? new Set(existing) : [...existing]);

      assert.equal(add.length, expectedAdd.length);
      add.forEach((l, i) => assert.equal(l, expectedAdd[i])); // same references, same order
      assert.equal(skipped, expectedSkipped);
    }),
    { numRuns: 200 }
  );
});
