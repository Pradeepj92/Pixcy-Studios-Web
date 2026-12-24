import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { bestOrder, presetMatch, videoGroup } from '../showcase-order.js';

// Preset keywords and aliases, near misses that must not match, and Video_Group words.
const KEYWORDS = [
  'brahmin', 'iyer', 'iyengar', 'christian', 'church', 'muslim', 'nikah', 'nikkah',
  'hindu', 'birthday', 'baby shower', 'baby  shower', 'baby\tshower', 'seemantham', 'valaikappu',
];
const NEAR_MISSES = ['Hinduja', 'Churchill', 'Iyerz', 'babyshower', 'Brahmins', 'xhindu'];
const KIND_WORDS = ['teaser', 'highlight', 'song', 'pre-wedding', 'wedding', 'reception', 'film', 'trailer'];
const NAMES = ['Arjun & Priya', 'Meera', 'Ravi'];

const recase = (s, mode) =>
  mode === 0 ? s.toLowerCase()
    : mode === 1 ? s.toUpperCase()
      : s.replace(/(^|\s)(\p{L})/gu, (_, sp, c) => sp + c.toUpperCase());

const wordArb = fc
  .tuple(
    fc.oneof(
      { weight: 4, arbitrary: fc.constantFrom(...KEYWORDS) },
      { weight: 1, arbitrary: fc.constantFrom(...NEAR_MISSES) },
      { weight: 3, arbitrary: fc.constantFrom(...KIND_WORDS) },
      { weight: 1, arbitrary: fc.constantFrom(...NAMES) },
    ),
    fc.integer({ min: 0, max: 2 }),
  )
  .map(([w, mode]) => recase(w, mode));

const titleArb = fc.oneof(
  { weight: 6, arbitrary: fc.array(wordArb, { minLength: 1, maxLength: 4 }).map((ws) => ws.join(' ')) },
  { weight: 1, arbitrary: fc.string({ maxLength: 12 }) },
);
const categoryArb = fc.oneof(
  fc.constantFrom('', '', 'Teaser', 'Pre-wedding', 'Wedding'),
  wordArb,
  fc.string({ maxLength: 8 }),
);

const itemsArb = fc
  .array(fc.record({ title: titleArb, category: categoryArb }), { maxLength: 30 })
  .map((rows) => rows.map((r, i) => ({ ...r, id: i }))); // id = input index

// Stats keyed by titles that actually appear, so tiers vary. Consistent with watchStats.
const fromCounts = ({ opens, halfway }) => ({
  opens, halfway, rate: opens ? Math.min(1, halfway / opens) : 0, proven: opens >= 5,
});
const statArb = fc.oneof(
  fc.record({ opens: fc.integer({ min: 0, max: 12 }), halfway: fc.integer({ min: 0, max: 15 }) }),
  fc.integer({ min: 1, max: 20 }).map((k) => ({ opens: 5 * k, halfway: k })), // exactly 0.2
  fc.integer({ min: 2, max: 20 }).map((k) => ({ opens: 5 * k, halfway: k - 1 })), // just below
).map(fromCounts);

const PRESET_NAMES = ['Brahmin', 'Christian', 'Hindu', 'Muslim', 'Birthday', 'Baby shower', 'Hindu copy'];
const presetNameArb = fc.oneof(
  { weight: 5, arbitrary: fc.constantFrom(...PRESET_NAMES) },
  { weight: 1, arbitrary: fc.constantFrom('Reception', 'Engagement', 'Haldi', 'Hinduja') },
  { weight: 1, arbitrary: fc.string({ maxLength: 8 }) },
);

const caseArb = itemsArb.chain((items) => {
  const titles = [...new Set(items.map((it) => it.title))];
  const statsArb = titles.length
    ? fc.array(fc.tuple(fc.constantFrom(...titles), statArb), { maxLength: titles.length })
      .map((pairs) => new Map(pairs))
    : fc.constant(new Map());
  const presetsArb = fc.array(presetNameArb, { minLength: 1, maxLength: 8 });
  return fc.tuple(fc.constant(items), statsArb, presetsArb).chain(([its, stats, presets]) =>
    fc.integer({ min: 0, max: presets.length - 1 }).map((i) => ({ items: its, stats, presets, preset: presets[i] })));
});

const MATCH_RANK = { own: 0, neutral: 1, other: 2 };

// Keys computed in the test, independent of bestOrder's internals.
function keyOf(item, stats, preset, presets) {
  const match = presetMatch(item.title, item.category, preset, presets);
  const part = match === 'other' ? 1 : 0;
  const group = videoGroup(item.title, item.category);
  const s = stats.get(item.title);
  if (!s || !s.proven) return { match, part, group, tier: 1, rate: 0 };
  return { match, part, group, tier: s.rate >= 0.2 ? 0 : 2, rate: s.rate };
}

function checkRules({ items, stats, presets, preset }) {
  const out = bestOrder(items, stats, { preset, presets });
  assert.equal(out.length, items.length);
  const keys = out.map((it) => keyOf(it, stats, preset, presets));

  for (let i = 0; i + 1 < out.length; i++) {
    const a = keys[i], b = keys[i + 1];
    assert.ok(a.part <= b.part, `other item at ${i} before ${b.match} item`);
    if (a.part !== b.part) continue;
    assert.ok(a.group <= b.group, `group out of order at ${i}: ${a.group} > ${b.group}`);
    if (a.group !== b.group) continue;
    assert.ok(MATCH_RANK[a.match] <= MATCH_RANK[b.match], `${a.match} before ${b.match} at ${i}`);
    if (a.match !== b.match) continue;
    assert.ok(a.tier <= b.tier, `tier out of order at ${i}: ${a.tier} > ${b.tier}`);
    if (a.tier === b.tier && a.tier !== 1) {
      assert.ok(a.rate >= b.rate, `rate out of order at ${i}: ${a.rate} < ${b.rate}`);
    }
  }

  // No other item anywhere before an own or neutral item (covers non-adjacent pairs too).
  const firstOther = keys.findIndex((k) => k.part === 1);
  if (firstOther !== -1) assert.ok(keys.slice(firstOther).every((k) => k.part === 1), 'own/neutral after other');

  // Stability: equal (part, group, match, tier, rate) keep input order. All New items in a group are equal.
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      const a = keys[i], b = keys[j];
      if (a.part === b.part && a.group === b.group && a.match === b.match && a.tier === b.tier && a.rate === b.rate) {
        assert.ok(out[i].id < out[j].id, `tie not stable: input ${out[i].id} placed before ${out[j].id}`);
      }
    }
  }
}

// Feature: showcase-bulk-videos, Property 8: Other-preset videos never lead
// **Validates: Requirements 4.1, 4.2, 4.3, 4.5, 4.6**
test('Feature: showcase-bulk-videos, Property 8: Other-preset videos never lead', async () => {
  // fast-check 5 returns a Promise from fc.assert; await it so a failure fails this test.
  await fc.assert(fc.property(caseArb, (c) => checkRules(c)), { numRuns: 300 });
});
