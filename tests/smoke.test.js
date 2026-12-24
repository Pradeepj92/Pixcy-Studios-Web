import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';

test('test runner and fast-check are wired up', async () => {
  // fast-check 5 returns a Promise from fc.assert; await it so a failure fails this test.
  await fc.assert(fc.property(fc.integer(), (n) => assert.equal(n + 0, n)), { numRuns: 100 });
});
