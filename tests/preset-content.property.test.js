import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { PER_PRESET, mergePresetContent, splitPresetContent } from '../showcase-order.js';

const SHARED_KEYS = ['pdfs', 'instagram', 'reviews', 'whatsapp'];
const FALLBACK_KEYS = PER_PRESET.filter((k) => k !== 'videos'); // reels, cover, headline

// JSON-like values, sometimes an explicit undefined (a key that is present but unset).
const valueArb = fc.jsonValue({ maxDepth: 2 });
const maybeUndefined = (arb) => fc.option(arb, { nil: undefined, freq: 6 });

const itemArb = fc.record(
  { title: fc.string({ maxLength: 12 }), url: fc.webUrl(), cover: fc.string({ maxLength: 8 }), category: fc.string({ maxLength: 8 }), pages: fc.array(fc.nat(30), { maxLength: 3 }) },
  { requiredKeys: ['title', 'url'] },
);
const itemsArb = fc.array(itemArb, { maxLength: 4 });
const textArb = fc.oneof(fc.string({ maxLength: 20 }), fc.webUrl(), fc.constant(''));

// Random extra keys: lowercase letters only (no __proto__), never a fixed key.
const FIXED = new Set([...PER_PRESET, ...SHARED_KEYS]);
const extraKeyArb = fc
  .string({ unit: fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'), minLength: 1, maxLength: 8 })
  .filter((k) => !FIXED.has(k));
const extrasArb = fc.dictionary(extraKeyArb, maybeUndefined(valueArb), { maxKeys: 4 });

const sharedFieldsArb = {
  pdfs: maybeUndefined(fc.array(fc.record({ name: fc.string({ maxLength: 10 }), url: fc.webUrl() }), { maxLength: 3 })),
  instagram: maybeUndefined(textArb),
  reviews: maybeUndefined(fc.array(valueArb, { maxLength: 3 })),
  whatsapp: maybeUndefined(textArb),
};

// Preset content: films are an array (the saved data model), every key optional.
const contentArb = fc
  .tuple(
    fc.record(
      {
        videos: maybeUndefined(itemsArb),
        reels: maybeUndefined(itemsArb),
        cover: maybeUndefined(textArb),
        headline: maybeUndefined(textArb),
        ...sharedFieldsArb,
      },
      { requiredKeys: [] },
    ),
    extrasArb,
  )
  .map(([fixed, extras]) => ({ ...extras, ...fixed }));

// Old Shared_Settings: anything may be there, including a stray videos list from older saves.
const oldSharedArb = fc
  .tuple(
    fc.record(
      {
        videos: maybeUndefined(fc.oneof(itemsArb, valueArb)),
        reels: maybeUndefined(itemsArb),
        cover: maybeUndefined(textArb),
        headline: maybeUndefined(textArb),
        ...sharedFieldsArb,
      },
      { requiredKeys: [] },
    ),
    extrasArb,
  )
  .map(([fixed, extras]) => ({ ...extras, ...fixed }));

// Deep copy that keeps each object's prototype (fast-check makes null-prototype objects,
// which structuredClone would turn into plain ones and fail the strict comparison).
const clone = (v) => {
  if (Array.isArray(v)) return v.map(clone);
  if (!v || typeof v !== 'object') return v;
  const out = Object.create(Object.getPrototypeOf(v));
  for (const k of Object.keys(v)) Object.defineProperty(out, k, { value: clone(v[k]), enumerable: true, writable: true, configurable: true });
  return out;
};

// Feature: showcase-bulk-videos, Property 10: Preset content round trip
// **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5**
test('Feature: showcase-bulk-videos, Property 10: Preset content round trip', async () => {
  await fc.assert(
    fc.property(contentArb, oldSharedArb, (content, oldShared) => {
      const contentCopy = clone(content);
      const oldCopy = clone(oldShared);

      const { own, shared } = splitPresetContent(content, oldShared);
      const merged = mergePresetContent(own, shared);

      // Every set value in the saved content comes back when the preset is opened (Req 5.1, 5.4, 5.5).
      for (const k of Object.keys(content)) {
        if (content[k] !== undefined) assert.deepStrictEqual(merged[k], content[k], `merged.${k}`);
      }

      // Films never go to Shared_Settings (Req 5.2).
      assert.ok(!Object.hasOwn(shared, 'videos'), 'shared has a videos key');

      // Shared keys from this save go to Shared_Settings (Req 5.5).
      for (const k of Object.keys(content)) {
        if (!PER_PRESET.includes(k)) assert.deepStrictEqual(shared[k], content[k], `shared.${k}`);
      }

      // Reels, cover and headline already in Shared_Settings stay there as a fallback (Req 5.3),
      // and fill in for a preset that doesn't have its own (Req 5.4).
      for (const k of FALLBACK_KEYS) {
        if (oldShared[k] === undefined) continue;
        assert.deepStrictEqual(shared[k], oldShared[k], `shared.${k} kept from old`);
        if (content[k] === undefined) assert.deepStrictEqual(merged[k], oldShared[k], `merged.${k} fallback`);
      }

      // Inputs are not changed.
      assert.deepStrictEqual(content, contentCopy, 'content mutated');
      assert.deepStrictEqual(oldShared, oldCopy, 'oldShared mutated');
    }),
    { numRuns: 300 },
  );
});
