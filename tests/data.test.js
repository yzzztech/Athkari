const test = require('node:test');
const assert = require('node:assert');
const DATA = require('../js/data.js');

const cat = id => DATA.categories.find(c => c.id === id).azkar;
const all = DATA.categories.flatMap(c => c.azkar || []);

test('كل ذكر له معرّف فريد ونص وعدد ومصدر', () => {
  assert.equal(new Set(all.map(z => z.id)).size, all.length);
  for (const z of all) {
    assert.ok(z.text && z.source, `الذكر ${z.id} ناقص`);
    assert.ok(Number.isInteger(z.count) && z.count > 0, `عدد الذكر ${z.id}`);
  }
});

test('لا نص مبتور — الآيات تُعرض كاملة', () => {
  for (const z of all) assert.ok(!/\.\.\.|…/.test(z.text), `الذكر ${z.id} مبتور`);
});

test('الآيات المشتركة متطابقة في الصباح والمساء والنوم', () => {
  const quran = id => cat(id).filter(z => z.text.includes('﴿')).map(z => z.text);
  assert.equal(quran('morning').length, 4);
  assert.deepEqual(quran('evening'), quran('morning'));
  for (const v of quran('morning')) assert.ok(quran('sleep').includes(v));
  assert.deepEqual(quran('after_prayer'), quran('morning'));
});

test('أذكار الصباح لا تقول أمسينا والعكس في مطلعها', () => {
  for (const z of cat('morning')) assert.doesNotMatch(z.text, /^أَمْسَيْنَا/);
  for (const z of cat('evening')) assert.doesNotMatch(z.text, /^أَصْبَحْنَا/);
});

test('أذكار بعد الصلاة كاملة بترتيبها وأعدادها', () => {
  assert.deepEqual(cat('after_prayer').map(z => z.count), [3, 1, 1, 1, 33, 33, 33, 1, 1, 1, 1, 1, 1, 10, 1, 7]);
});

test('الصباح والمساء كاملان بترتيب حصن المسلم وأعداده', () => {
  const counts = id => cat(id).map(z => z.count);
  assert.deepEqual(counts('morning'), [1, 3, 3, 3, 1, 1, 1, 4, 1, 3, 3, 7, 1, 1, 3, 3, 1, 1, 1, 100, 100, 3, 1, 100, 10]);
  assert.deepEqual(counts('evening'), [1, 3, 3, 3, 1, 1, 1, 4, 1, 3, 3, 7, 1, 1, 3, 3, 1, 1, 1, 100, 10, 100, 3, 10]);
});

test('أذكار النوم كاملة بترتيبها وأعدادها', () => {
  assert.deepEqual(cat('sleep').map(z => z.count), [3, 3, 3, 1, 1, 1, 1, 3, 1, 33, 33, 34, 1, 1, 1, 1, 1]);
});
