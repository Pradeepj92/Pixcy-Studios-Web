import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { extractLinks } from '../showcase-order.js';

// Feature: showcase-bulk-videos, Property 2: Shorts become reels, everything else becomes films
// **Validates: Requirements 1.4, 1.5**

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'.split('');
const idArb = fc.array(fc.constantFrom(...ID_CHARS), { minLength: 11, maxLength: 11 }).map((a) => a.join(''));
const siArb = fc.option(fc.stringMatching(/^[A-Za-z0-9]{4,16}$/), { nil: null });
const FORMS = ['watch', 'short', 'shorts', 'embed'];

// One occurrence of an ID rendered as a YouTube link in a random form.
const occurrenceArb = (ids) => fc.record({
  id: fc.constantFrom(...ids),
  form: fc.constantFrom(...FORMS),
  scheme: fc.constantFrom('', 'https://', 'http://'),
  sub: fc.constantFrom('', 'www.', 'm.'),
  si: siArb,
});

function render({ id, form, scheme, sub, si }) {
  if (form === 'short') return `${scheme}youtu.be/${id}${si ? `?si=${si}` : ''}`;
  const host = `${scheme}${sub}youtube.com`;
  if (form === 'watch') return `${host}/watch?v=${id}${si ? `&si=${si}` : ''}`;
  return `${host}/${form}/${id}${si ? `?si=${si}` : ''}`;
}

// Separators never contain "|" and always break a URL (whitespace or comma at both ends).
const separatorArb = fc.constantFrom(
  '\n', ' ', ', ', ',', '\r\n', '  \n ',
  ' check this out ', ' wedding film: ', '\nsee https://example.com/page also ',
  ' and ', ' 👉 ',
);

const textArb = fc.uniqueArray(idArb, { minLength: 1, maxLength: 6 }).chain((ids) =>
  fc.array(fc.tuple(occurrenceArb(ids), separatorArb), { minLength: 1, maxLength: 15 }));

test('Feature: showcase-bulk-videos, Property 2: Shorts become reels, everything else becomes films', async () => {
  // fast-check 5 returns a Promise from fc.assert; await it so a failure fails this test.
  await fc.assert(
    fc.property(textArb, (parts) => {
      const text = parts.map(([occ, sep]) => render(occ) + sep).join('');
      const firstForm = new Map();
      for (const [occ] of parts) if (!firstForm.has(occ.id)) firstForm.set(occ.id, occ.form);

      const { links } = extractLinks(text);
      assert.equal(links.length, firstForm.size);
      for (const l of links) {
        assert.ok(firstForm.has(l.id), `unexpected id ${l.id}`);
        const expected = firstForm.get(l.id) === 'shorts' ? 'reel' : 'video';
        assert.equal(l.kind, expected, `id ${l.id} in text: ${JSON.stringify(text)}`);
      }
    }),
    { numRuns: 200 },
  );
});
