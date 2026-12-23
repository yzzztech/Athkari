const test = require('node:test');
const assert = require('node:assert');
const Smart = require('../js/smart.js');

// أوقات نموذجية: فجر 4:20، شروق 5:45، ظهر 12:20، عصر 15:40، مغرب 19:05، عشاء 20:35
const T = { fajr: 260, sunrise: 345, dhuhr: 740, asr: 940, maghrib: 1145, isha: 1235 };
const none = new Set();

test('خلال ٣٠ دقيقة بعد الأذان → أذكار بعد الصلاة', () => {
  assert.deepEqual(Smart.suggest(950, T, none), { catId: 'after_prayer', reason: 'after_asr' });
});

test('بعد الصلاة مكتملة → ينتقل للتالي في الأولوية', () => {
  const done = new Set(['after_prayer']);
  assert.equal(Smart.suggest(950, T, done).catId, 'evening');
});

test('فجر → شروق: استيقاظ ثم صباح', () => {
  assert.equal(Smart.suggest(300, T, new Set(['after_prayer'])).catId, 'wakeup');
  assert.equal(Smart.suggest(300, T, new Set(['after_prayer', 'wakeup'])).catId, 'morning');
});

test('عصر → مغرب: المساء', () => {
  assert.equal(Smart.suggest(1000, T, none).catId, 'evening');
});

test('بعد العشاء: النوم', () => {
  assert.equal(Smart.suggest(1300, T, new Set(['after_prayer', 'morning', 'evening'])).catId, 'sleep');
});

test('بدون أوقات (timings=null): قواعد ساعة الجهاز', () => {
  assert.equal(Smart.suggest(8 * 60, null, none).catId, 'morning');
  assert.equal(Smart.suggest(17 * 60, null, new Set(['morning'])).catId, 'evening');
});

test('كل شيء مكتمل → done', () => {
  const all = new Set(['wakeup', 'morning', 'evening', 'sleep', 'after_prayer']);
  assert.equal(Smart.suggest(740 + 40, T, all).catId, null);
});

test('nextPrayer: الصلاة القادمة بالدقائق', () => {
  assert.deepEqual(Smart.nextPrayer(915, T), { key: 'asr', name: 'العصر', minutes: 25 });
  // بعد العشاء → فجر الغد
  assert.equal(Smart.nextPrayer(1300, T).key, 'fajr');
  assert.equal(Smart.nextPrayer(1300, T).minutes, 24 * 60 - 1300 + 260);
  assert.equal(Smart.nextPrayer(915, null), null);
});

test('بعد منتصف الليل وقبل الفجر: النوم لا الصباح', () => {
  assert.equal(Smart.suggest(60, T, none).catId, 'sleep');
  assert.equal(Smart.suggest(60, null, none).catId, 'sleep');
  assert.equal(Smart.suggest(5 * 60, null, none).catId, 'morning');
});

test('currentPrayer: آخر صلاة دخل وقتها', () => {
  assert.equal(Smart.currentPrayer(260, T), 'fajr');
  assert.equal(Smart.currentPrayer(939, T), 'dhuhr');
  assert.equal(Smart.currentPrayer(100, T), 'isha');
  assert.equal(Smart.currentPrayer(100, null), null);
});
