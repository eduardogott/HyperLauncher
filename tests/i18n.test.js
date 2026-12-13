const test = require('node:test');
const assert = require('node:assert');

globalThis.window = globalThis;
require('../src/i18n.js');
const { _dicts: dicts, error, t } = window.I18n;

test('both languages have the same texts', () => {
  const en = Object.keys(dicts.en).sort();
  const pt = Object.keys(dicts.pt).sort();
  assert.deepStrictEqual(pt.filter((k) => !en.includes(k)), [], 'only in Portuguese');
  assert.deepStrictEqual(en.filter((k) => !pt.includes(k)), [], 'only in English');
});

test('placeholders match between languages', () => {
  const holes = (s) => (typeof s === 'string' ? (s.match(/\{\w+\}/g) || []).sort() : []);
  for (const k of Object.keys(dicts.en)) assert.deepStrictEqual(holes(dicts.pt[k]), holes(dicts.en[k]), k);
});

test('Rust error codes become sentences', () => {
  assert.strictEqual(error('not_found|C:\\x.exe'), 'Could not find “C:\\x.exe”');
  assert.strictEqual(error('something else'), 'something else');
  assert.strictEqual(t('results', { n: 1, q: 'cs' }), '1 result for “cs” across all tabs');
});
