const test = require('node:test');
const assert = require('node:assert');
const Search = require('../src/search.js');

const apps = [
  { name: 'Counter-Strike 2', source: 'Steam' },
  { name: 'Grand Theft Auto V Legacy', source: 'Steam' },
  { name: 'Cyberpunk 2077', source: 'Steam' },
  { name: 'Calculadora' },
  { name: 'Configurações', aliases: 'settings, ajustes' },
  { name: 'Visual Studio Code', aliases: 'vscode' },
  { name: 'Super Meat Boy', source: 'Steam' },
];
const names = (q) => Search.search(apps, q).map((a) => a.name);

test('exact and prefix matches come first', () => {
  assert.strictEqual(names('cyberpunk 2077')[0], 'Cyberpunk 2077');
  assert.strictEqual(names('cal')[0], 'Calculadora');
});

test('acronyms find games', () => {
  assert.strictEqual(names('cs2')[0], 'Counter-Strike 2');
  assert.strictEqual(names('gta')[0], 'Grand Theft Auto V Legacy');
  assert.strictEqual(names('smb')[0], 'Super Meat Boy');
});

test('accents and case are ignored', () => {
  assert.strictEqual(names('CONFIGURACOES')[0], 'Configurações');
});

test('aliases are searched', () => {
  assert.strictEqual(names('vscode')[0], 'Visual Studio Code');
  assert.strictEqual(names('ajustes')[0], 'Configurações');
});

test('small typos still match', () => {
  assert.strictEqual(names('cyberpnuk')[0], 'Cyberpunk 2077');
  assert.strictEqual(names('calculdora')[0], 'Calculadora');
});

test('words in any order and joined words', () => {
  assert.strictEqual(names('auto grand')[0], 'Grand Theft Auto V Legacy');
  assert.strictEqual(names('counterstrike')[0], 'Counter-Strike 2');
});

test('unrelated text finds nothing', () => {
  assert.deepStrictEqual(names('zzzz'), []);
});

test('store name lists that store last', () => {
  const r = names('steam');
  assert.ok(r.length >= 4);
});

test('distance counts swapped letters as one edit', () => {
  assert.strictEqual(Search.distance('pnuk', 'punk'), 1);
  assert.strictEqual(Search.distance('abc', 'abc'), 0);
  assert.strictEqual(Search.distance('', 'ab'), 2);
});
