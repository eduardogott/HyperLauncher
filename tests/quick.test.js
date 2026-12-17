const test = require('node:test');
const assert = require('node:assert');
const Calc = require('../src/calc.js');
const Quick = require('../src/quick.js');
const Sort = require('../src/sort.js');

test('calculator does sums in the usual order', () => {
  assert.strictEqual(Calc.evaluate('2+2'), 4);
  assert.strictEqual(Calc.evaluate('2 + 3 * 4'), 14);
  assert.strictEqual(Calc.evaluate('(2+3)*4'), 20);
  assert.strictEqual(Calc.evaluate('2^3^2'), 512);
  assert.strictEqual(Calc.evaluate('-3 + 5'), 2);
  assert.strictEqual(Calc.evaluate('10 / 4'), 2.5);
  assert.strictEqual(Calc.evaluate('3,5 * 2'), 7);
  assert.strictEqual(Calc.evaluate('1,000.5 + 1'), 1001.5);
  assert.strictEqual(Calc.evaluate('15% * 80'), 12);
  assert.strictEqual(Calc.evaluate('6 × 7'), 42);
  assert.strictEqual(Calc.evaluate('2(3+1)'), 8);
});

test('calculator refuses what is not a sum', () => {
  assert.strictEqual(Calc.evaluate('2+'), null);
  assert.strictEqual(Calc.evaluate('alert(1)'), null);
  assert.strictEqual(Calc.evaluate('1/0'), null);
  assert.strictEqual(Calc.looksLikeMath('2077'), false);
  assert.strictEqual(Calc.looksLikeMath('cs2'), false);
  assert.strictEqual(Calc.looksLikeMath('cyberpunk 2077'), false);
  assert.strictEqual(Calc.looksLikeMath('12*3'), true);
  assert.strictEqual(Calc.looksLikeMath('50%'), true);
});

test('calculator results read naturally', () => {
  assert.strictEqual(Calc.format(0.1 + 0.2), '0.3');
  assert.strictEqual(Calc.format(2.5, 'pt'), '2,5');
});

test('quick commands match in both languages', () => {
  assert.deepStrictEqual(Quick.commands('desl'), ['shutdown']);
  assert.deepStrictEqual(Quick.commands('lock'), ['lock']);
  assert.deepStrictEqual(Quick.commands('reinic'), ['restart']);
  assert.deepStrictEqual(Quick.commands('config'), ['settings']);
  assert.deepStrictEqual(Quick.commands('el'), []);
  assert.deepStrictEqual(Quick.commands('elden'), []);
  assert.ok(Quick.needsConfirm('shutdown') && !Quick.needsConfirm('lock'));
  assert.strictEqual(Quick.webUrl('duckduckgo', 'a b&c'), 'https://duckduckgo.com/?q=a%20b%26c');
});

test('sorting keeps favorites first', () => {
  const items = [
    { name: 'b', playtime: 10, lastLaunched: 1 },
    { name: 'a', playtime: 5, lastLaunched: 3 },
    { name: 'c', fav: true, playtime: 1, lastLaunched: 2 },
  ];
  const names = (mode) => Sort.sortItems(items, mode).map((x) => x.name).join('');
  assert.strictEqual(names('manual'), 'cba');
  assert.strictEqual(names('name'), 'cab');
  assert.strictEqual(names('recent'), 'cab');
  assert.strictEqual(names('playtime'), 'cba');
});

test('folders sort by what is inside', () => {
  const kidsOf = { f: [{ playtime: 100, lastLaunched: 9 }] };
  const items = [{ name: 'x', playtime: 50, lastLaunched: 1 }, { name: 'f', kind: 'folder', id: 'f' }];
  const kids = (f) => kidsOf[f.id];
  assert.strictEqual(Sort.sortItems(items, 'playtime', { kids })[0].name, 'f');
  assert.strictEqual(Sort.sortItems(items, 'recent', { kids })[0].name, 'f');
  assert.strictEqual(Sort.sortItems(items, 'name', { kids, name: (a) => a.name })[0].name, 'f');
});

test('dragging in a sorted tab keeps what is shown', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((name) => ({ name }));
  const all = [a, b, c, d];
  Sort.keepOrder(all, [d, b]); // only b and d are in this tab
  assert.deepStrictEqual(all.map((x) => x.name), ['a', 'd', 'c', 'b']);
});

test('play time is rounded like people say it', () => {
  assert.strictEqual(Sort.playtime(20), null);
  assert.strictEqual(Sort.playtime(45 * 60), '45 min');
  assert.strictEqual(Sort.playtime(90 * 60), '1.5 h');
  assert.strictEqual(Sort.playtime(90 * 60, 'pt'), '1,5 h');
  assert.strictEqual(Sort.playtime(1234 * 3600, 'pt'), '1.234 h');
});
