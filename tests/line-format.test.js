// Unit tests for Line_Format parsing and empty input in extractLinks.
// Requirements 1.9 and 1.13.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractLinks } from '../showcase-order.js';

const URL_A = 'https://youtu.be/AAA11111111';

test('title-only Line_Format line keeps the title and leaves category empty', () => {
  const { links, invalid } = extractLinks(`Riya teaser | ${URL_A}`);
  assert.equal(invalid, 0);
  assert.equal(links.length, 1);
  assert.equal(links[0].id, 'AAA11111111');
  assert.equal(links[0].url, URL_A);
  assert.equal(links[0].kind, 'video');
  assert.equal(links[0].title, 'Riya teaser');
  assert.equal(links[0].category, '');
});

test('title and category Line_Format line keeps both', () => {
  const { links, invalid } = extractLinks(`Riya teaser | ${URL_A} | Teaser`);
  assert.equal(invalid, 0);
  assert.equal(links.length, 1);
  assert.equal(links[0].title, 'Riya teaser');
  assert.equal(links[0].category, 'Teaser');
});

test('Line_Format line with empty title keeps the category', () => {
  const { links } = extractLinks(`| ${URL_A} | Wedding`);
  assert.equal(links.length, 1);
  assert.equal(links[0].title, '');
  assert.equal(links[0].category, 'Wedding');
});

test('link-only line has empty title and category', () => {
  const { links, invalid } = extractLinks(URL_A);
  assert.equal(invalid, 0);
  assert.equal(links.length, 1);
  assert.equal(links[0].id, 'AAA11111111');
  assert.equal(links[0].title, '');
  assert.equal(links[0].category, '');
});

test('Line_Format lines mixed with plain links are each read correctly', () => {
  const text = [
    `Riya teaser | ${URL_A} | Teaser`,
    'https://www.youtube.com/watch?v=BBB22222222',
    'Song | youtube.com/shorts/CCC33333333',
  ].join('\n');
  const { links, invalid } = extractLinks(text);
  assert.equal(invalid, 0);
  assert.deepEqual(
    links.map(({ id, kind, title, category }) => ({ id, kind, title, category })),
    [
      { id: 'AAA11111111', kind: 'video', title: 'Riya teaser', category: 'Teaser' },
      { id: 'BBB22222222', kind: 'video', title: '', category: '' },
      { id: 'CCC33333333', kind: 'reel', title: 'Song', category: '' },
    ],
  );
});

test('empty string gives no links and no invalid pieces', () => {
  assert.deepEqual(extractLinks(''), { links: [], invalid: 0 });
});

test('blank lines only gives no links and no invalid pieces', () => {
  assert.deepEqual(extractLinks('\n  \n\r\n'), { links: [], invalid: 0 });
});

test('text with no YouTube links gives no links', () => {
  assert.deepEqual(extractLinks('hello https://example.com world'), { links: [], invalid: 0 });
});

test('Line_Format line with no valid link counts as invalid', () => {
  const { links, invalid } = extractLinks('Riya teaser | not a link | Teaser');
  assert.deepEqual(links, []);
  assert.equal(invalid, 1);
});

test('Line_Format line with an unreadable YouTube link counts as invalid once', () => {
  assert.deepEqual(extractLinks('Broken | youtube.com/watch | Teaser'), { links: [], invalid: 1 });
});

test('invalid Line_Format line does not stop valid lines from being read', () => {
  const { links, invalid } = extractLinks(`Broken | https://example.com/video\nRiya teaser | ${URL_A}`);
  assert.equal(invalid, 1);
  assert.equal(links.length, 1);
  assert.equal(links[0].title, 'Riya teaser');
});
