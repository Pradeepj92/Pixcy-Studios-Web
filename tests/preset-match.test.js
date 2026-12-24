// Unit tests for presetKeywords and presetMatch (showcase-bulk-videos, task 8.4).
// Requirements: 4.1, 4.2, 4.3, 4.4
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { presetKeywords, presetMatch, bestOrder, PRESET_ALIASES } from '../showcase-order.js';

const presets = ['Brahmin', 'Christian', 'Hindu', 'Muslim', 'Birthday', 'Baby shower'];

test('presetKeywords drops a trailing "copy" and lowercases', () => {
  assert.deepEqual(presetKeywords('Hindu copy'), ['hindu']);
  assert.deepEqual(presetKeywords('HINDU'), ['hindu']);
});

test('presetKeywords includes each alias', () => {
  for (const [name, aliases] of Object.entries(PRESET_ALIASES)) {
    const kw = presetKeywords(name);
    assert.equal(kw[0], name);
    for (const a of aliases) assert.ok(kw.includes(a), `${name} should include ${a}`);
  }
  assert.ok(presetKeywords('Brahmin').includes('iyer'));
  assert.ok(presetKeywords('Brahmin').includes('iyengar'));
  assert.ok(presetKeywords('Christian').includes('church'));
  assert.ok(presetKeywords('Muslim').includes('nikah'));
  assert.ok(presetKeywords('Muslim').includes('nikkah'));
  assert.ok(presetKeywords('Baby shower').includes('seemantham'));
  assert.ok(presetKeywords('Baby shower').includes('valaikappu'));
});

test('presetKeywords of an empty name is empty', () => {
  assert.deepEqual(presetKeywords(''), []);
});

test('presetMatch ignores case (Req 4.4)', () => {
  assert.equal(presetMatch('HINDU wedding teaser', '', 'Hindu', presets), 'own');
});

test('presetMatch matches whole words only (Req 4.4)', () => {
  assert.equal(presetMatch('Hinduja Teaser', '', 'Hindu', presets), 'neutral');
});

test('presetMatch: another preset alias gives Other (Req 4.2)', () => {
  assert.equal(presetMatch('Iyer Wedding Highlights', '', 'Hindu', presets), 'other');
  assert.equal(presetMatch('Church wedding film', '', 'Hindu', presets), 'other');
});

test('presetMatch: own alias gives Own (Req 4.1)', () => {
  assert.equal(presetMatch('Nikah highlights', '', 'Muslim', presets), 'own');
});

test('presetMatch: multi-word keyword matches extra spaces', () => {
  assert.equal(presetMatch('Baby  shower day', '', 'Baby shower', presets), 'own');
  assert.equal(presetMatch('Baby  shower day', '', 'Hindu', presets), 'other');
});

test('presetMatch: title naming both current and another preset is Own (Req 4.1)', () => {
  assert.equal(presetMatch('Hindu Brahmin wedding teaser', '', 'Hindu', presets), 'own');
});

test('presetMatch reads the category too (Req 4.2)', () => {
  assert.equal(presetMatch('Ram & Sita', 'Brahmin', 'Hindu', presets), 'other');
});

test('presetMatch with no current preset is Neutral (Req 4.3)', () => {
  assert.equal(presetMatch('Soulful Brahmin Wedding Teaser', 'Teaser', '', presets), 'neutral');
});

test('screenshot case: Brahmin teaser is Other in Hindu and never first', () => {
  const items = [
    { title: 'Soulful Brahmin Wedding Teaser', category: 'Teaser' },
    { title: 'Hindu Wedding Teaser', category: 'Teaser' },
    { title: 'Ram & Sita Highlights', category: '' },
    { title: 'Full Wedding Film', category: 'Wedding' },
  ];
  assert.equal(presetMatch(items[0].title, items[0].category, 'Hindu', presets), 'other');
  const out = bestOrder(items, new Map(), { preset: 'Hindu', presets });
  assert.equal(out[0].title, 'Hindu Wedding Teaser');
  assert.equal(out.at(-1).title, 'Soulful Brahmin Wedding Teaser');
});
