import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { extractLinks } from '../showcase-order.js';

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'.split('');
const token = (min, max) => fc.array(fc.constantFrom(...ID_CHARS), { minLength: min, maxLength: max }).map((a) => a.join(''));
const videoId = token(11, 11);

const scheme = fc.constantFrom('', 'https://', 'http://');
const ytHost = fc.constantFrom('youtube.com', 'www.youtube.com', 'm.youtube.com');
const extra = fc.option(token(1, 16), { nil: null });

// One rendering of a YouTube link for the given ID. youtu.be never takes www. or m.
const link = (id) =>
  fc.oneof(
    fc.tuple(scheme, ytHost, extra).map(([s, h, si]) => `${s}${h}/watch?v=${id}${si ? `&si=${si}` : ''}`),
    fc.tuple(scheme, extra).map(([s, si]) => `${s}youtu.be/${id}${si ? `?si=${si}` : ''}`),
    fc.tuple(scheme, ytHost, extra).map(([s, h, si]) => `${s}${h}/shorts/${id}${si ? `?feature=share&si=${si}` : ''}`),
    fc.tuple(scheme, ytHost, extra).map(([s, h, si]) => `${s}${h}/embed/${id}${si ? `?si=${si}` : ''}`),
  );

// Separators: whitespace, commas, plain words and non-YouTube URLs. No "|" (Line_Format)
// and every separator starts and ends with whitespace or a comma so it can't merge into a link.
const separator = fc.constantFrom(
  '\n', '\r\n', ' ', '  ', ', ', ',', '\n\n', '\t',
  ' watch this ', ' and ', '\nOur latest film:\n', ' check out ',
  ' https://example.com/page ', ' www.instagram.com/pixcy ', '\nhttps://vimeo.com/12345\n',
  ' notyoutube.com/watch?v=AAAAAAAAAAA ', ' (see) ',
);

const pasted = fc
  .array(videoId, { minLength: 1, maxLength: 12 })
  .chain((ids) => {
    // Allow repeats by sampling from the pool.
    const seq = fc.array(fc.nat({ max: ids.length - 1 }), { minLength: 1, maxLength: 20 }).map((ix) => ix.map((i) => ids[i]));
    return seq.chain((order) =>
      fc.tuple(
        fc.constant(order),
        fc.tuple(...order.map(link)),
        fc.array(separator, { minLength: order.length + 1, maxLength: order.length + 1 }),
      ),
    );
  })
  .map(([order, rendered, seps]) => {
    let text = seps[0];
    rendered.forEach((r, i) => { text += r + seps[i + 1]; });
    return { order, text };
  });

test('Feature: showcase-bulk-videos, Property 1: Every pasted link is found once, in order', async () => {
  // **Validates: Requirements 1.2, 1.3, 1.11**
  // fast-check 5 returns a Promise from fc.assert; await it so a failure fails this test.
  await fc.assert(
    fc.property(pasted, ({ order, text }) => {
      const expected = [...new Set(order)];
      assert.deepEqual(extractLinks(text).links.map((l) => l.id), expected);
    }),
    { numRuns: 200 },
  );
});
