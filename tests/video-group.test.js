// Unit tests for videoGroup and bestOrder with no watch stats.
// Requirements 2.3, 3.5.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { videoGroup, bestOrder } from '../showcase-order.js';

test('videoGroup maps every guessCategory value', () => {
  const expected = {
    Reception: 2,
    Teaser: 0,
    Engagement: 2,
    'Pre-wedding': 1,
    Wedding: 2,
    Birthday: 2,
    'Baby shower': 2,
  };
  for (const [category, group] of Object.entries(expected)) {
    assert.equal(videoGroup('Some film', category), group, `category ${category}`);
  }
});

test('videoGroup falls back to the title when the category is empty', () => {
  const cases = [
    ['Arun & Divya Highlight', 0],
    ['Save the Date | Ram', 0],
    ['Official Trailer', 0],
    ['Couple shoot at Mahabalipuram', 1],
    ['Our song', 1],
    ['Prewedding in Ooty', 1],
    ['Full wedding film', 2],
    ['', 2],
  ];
  for (const [title, group] of cases) {
    assert.equal(videoGroup(title, ''), group, `title ${title}`);
    assert.equal(videoGroup(title, undefined), group, `title ${title} (no category)`);
    assert.equal(videoGroup(title, '   '), group, `title ${title} (blank category)`);
  }
});

test('videoGroup lets the category win over the title', () => {
  assert.equal(videoGroup('Teaser', 'Wedding'), 2);
  assert.equal(videoGroup('Full wedding film', 'Teaser'), 0);
  assert.equal(videoGroup('Highlight', 'Pre-wedding'), 1);
});

test('bestOrder with no stats sorts by group only and keeps order inside each group', () => {
  const items = [
    { title: 'Wedding film A', category: 'Wedding' },
    { title: 'Couple shoot', category: '' },
    { title: 'Teaser A', category: 'Teaser' },
    { title: 'Reception film', category: 'Reception' },
    { title: 'Highlight B', category: '' },
    { title: 'Song', category: 'Pre-wedding' },
    { title: 'Teaser C', category: 'Teaser' },
    { title: 'Birthday film', category: 'Birthday' },
  ];
  const expected = [
    items[2], items[4], items[6], // teasers, input order
    items[1], items[5],           // pre-wedding, input order
    items[0], items[3], items[7], // full films, input order
  ];
  for (const stats of [new Map(), undefined]) {
    const before = items.slice();
    const out = bestOrder(items, stats);
    assert.equal(out.length, items.length);
    out.forEach((item, i) => assert.equal(item, expected[i], `position ${i}`));
    assert.deepEqual(items, before, 'input array is unchanged');
  }
});

test('bestOrder returns an empty array for empty or missing input', () => {
  assert.deepEqual(bestOrder([], new Map()), []);
  assert.deepEqual(bestOrder(undefined, new Map()), []);
});
