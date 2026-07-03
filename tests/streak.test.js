const test = require('node:test');
const assert = require('node:assert');
const S = require('../js/streak.js');

test('localDateStr: تنسيق محلي بدون UTC', () => {
  assert.equal(S.localDateStr(new Date(2026, 6, 3, 0, 30)), '2026-07-03');
});

test('effectiveDate: قبل الفجر يُحسب لليوم السابق', () => {
  // الفجر 04:20 = 260 دقيقة
  assert.equal(S.effectiveDate(new Date(2026, 6, 3, 2, 30), 260), '2026-07-02');
  assert.equal(S.effectiveDate(new Date(2026, 6, 3, 5, 0), 260), '2026-07-03');
  assert.equal(S.effectiveDate(new Date(2026, 6, 3, 23, 0), 260), '2026-07-03');
});

test('mark + isComplete: صباح ومساء = يوم كامل', () => {
  let days = {};
  days = S.mark(days, '2026-07-03', 'm');
  assert.equal(S.isComplete(days['2026-07-03']), false);
  days = S.mark(days, '2026-07-03', 'e');
  assert.equal(S.isComplete(days['2026-07-03']), true);
});

test('current: سلسلة متتالية تنتهي باليوم أو أمس', () => {
  const full = { m: true, e: true };
  const days = { '2026-07-01': full, '2026-07-02': full, '2026-07-03': full };
  assert.equal(S.current(days, '2026-07-03'), 3);
  // اليوم ناقص → السلسلة تُحسب حتى أمس (اليوم لسا ما راح)
  assert.equal(S.current({ '2026-07-01': full, '2026-07-02': full }, '2026-07-03'), 2);
  // انقطاع أمس → صفر
  assert.equal(S.current({ '2026-07-01': full }, '2026-07-03'), 0);
});

test('longest: أطول سلسلة تاريخياً', () => {
  const full = { m: true, e: true };
  const days = {
    '2026-06-01': full, '2026-06-02': full, '2026-06-03': full,
    '2026-06-10': full, '2026-06-11': full,
  };
  assert.equal(S.longest(days), 3);
});

test('week: سبعة أيام تنتهي باليوم مع الحالات', () => {
  const days = { '2026-07-03': { m: true }, '2026-07-02': { m: true, e: true } };
  const w = S.week(days, '2026-07-03');
  assert.equal(w.length, 7);
  assert.equal(w[6].date, '2026-07-03');
  assert.equal(w[6].status, 'partial');
  assert.equal(w[5].status, 'complete');
  assert.equal(w[4].status, 'none');
});

test('migrate: الصيغة القديمة {date: true} تصير يوم كامل', () => {
  const days = S.migrate({ '2026-06-30': true, '2026-07-01': true });
  assert.equal(S.isComplete(days['2026-06-30']), true);
  assert.equal(S.isComplete(days['2026-07-01']), true);
});

test('عبور الشهر: prevDateStr صحيح', () => {
  assert.equal(S.prevDateStr('2026-07-01'), '2026-06-30');
  assert.equal(S.prevDateStr('2026-01-01'), '2025-12-31');
});
