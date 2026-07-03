# خطة تنفيذ أذكاري v3 — البطاقات والشاشة الذكية

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** تحويل أذكاري إلى تجربة بطاقات swipe مع شاشة رئيسية ذكية بأوقات الصلاة، streak صباح+مساء، وPWA كامل قابل للتثبيت.

**Architecture:** vanilla JS بدون build step. وحدات جديدة معزولة (streak, smart, prayer-times, cards, home, notify, sw) تُضاف جنب app.js الحالي الذي يتوقف نموّه. المنطق الصرف (streak/smart) قابل للاختبار بـ node، والـ UI يُتحقق منه يدوياً بالمتصفح.

**Tech Stack:** HTML/CSS/JS خام، Aladhan API (أم القرى method=4)، localStorage، Service Worker، `node --test` للاختبارات.

**Spec:** `docs/superpowers/specs/2026-07-03-athkari-v3-cards-design.md`

## Global Constraints

- **بدون مكتبات ولا build step** — كل ملف يُحمّل بـ `<script src>` عادي.
- **كل المسارات نسبية** — الموقع يُنشر على GitHub Pages تحت `https://yzzztech.github.io/Athkari/`. ممنوع أي مسار يبدأ بـ `/`.
- **النشر = push إلى main** (Pages من فرع main، جذر المستودع).
- واجهة عربية RTL بالكامل. نصوص الأذكار لا تُعدّل أبداً — تُعرض عبر `renderMD()` الموجود في app.js.
- مفاتيح localStorage كلها بادئة `athkari_`. مفاتيح العدادات الحالية `${catId}-${z.id}` تبقى كما هي (توافق خلفي).
- حقول الذكر في data.js: `id, text, count, source, when, fadl, meaning`. فئات الأذكار كلها لها `id, name, icon` + الأذكار في مصفوفة `azkar` (فئتا `quran` و `prayer` خاصتان — بدون `azkar`).
- دوال موجودة في app.js يعاد استخدامها: `renderMD(text)`, `escapeHTML(str)`, `state`, `saveState()`, `showToast(msg)`.
- الاختبارات: `node --test tests/` — ملفات المنطق الصرف تُصدّر عبر `if (typeof module !== 'undefined' && module.exports) module.exports = X;`.
- المعاينة المحلية: `python3 -m http.server 8000` من جذر المشروع ثم `http://localhost:8000`.
- كل مهمة تنتهي بتطبيق شغّال و commit. رسائل الـ commit بالعربية (اتباع سجل المستودع).

---

### Task 1: إصلاح manifest لمسار GitHub Pages الفرعي

**Files:**
- Modify: `manifest.json`

**Interfaces:**
- Produces: manifest صالح للتثبيت تحت `/Athkari/`.

- [ ] **Step 1: إصلاح start_url وإضافة scope و id**

في `manifest.json` استبدل السطر `"start_url": "/",` بـ:

```json
  "start_url": "./",
  "scope": "./",
  "id": "athkari",
```

- [ ] **Step 2: تحقق من صحة JSON**

Run: `python3 -c "import json; json.load(open('manifest.json')); print('OK')"`
Expected: `OK`

- [ ] **Step 3: Commit**

```bash
git add manifest.json
git commit -m "إصلاح manifest: مسارات نسبية لـ GitHub Pages تحت ‎/Athkari/‎"
```

---

### Task 2: منطق الـ Streak (streak.js) — TDD

**Files:**
- Create: `js/streak.js`
- Test: `tests/streak.test.js`

**Interfaces:**
- Produces:
  - `StreakLogic` (صرف، يُختبر بـ node): `localDateStr(Date) → "YYYY-MM-DD"`, `effectiveDate(Date, fajrMinutes) → dateStr`, `mark(days, dateStr, 'm'|'e') → days`, `isComplete(entry) → bool`, `prevDateStr(dateStr) → dateStr`, `current(days, todayStr) → number`, `longest(days) → number`, `week(days, todayStr) → [{date, status}]`, `migrate(oldObj) → days`.
  - `StreakStore` (متصفح فقط): `load()`, `onCategoryCompleted(catId)`, `current() → number`, `week() → array`, `todayEntry() → {m,e}|undefined`.
  - شكل البيانات: `days = { "2026-07-03": { m: true, e: true } }` تحت مفتاح `athkari_streak_v2`.
- Consumes: متغير عام `PT_TODAY` (يُعرّف في Task 4؛ قبل ذلك `undefined` والافتراضي فجر = 240 دقيقة).

- [ ] **Step 1: اكتب الاختبارات (تفشل أولاً)**

أنشئ `tests/streak.test.js`:

```js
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
```

- [ ] **Step 2: شغّل الاختبارات — لازم تفشل**

Run: `node --test tests/streak.test.js`
Expected: FAIL — `Cannot find module '../js/streak.js'`

- [ ] **Step 3: اكتب js/streak.js**

```js
/* ═══════════════════════════════════════
   أذكاري — منطق الـ Streak
   StreakLogic: دوال صرفة (تُختبر بـ node)
   StreakStore: التخزين والترحيل (متصفح فقط)
   ═══════════════════════════════════════ */

const StreakLogic = {
  // "YYYY-MM-DD" بالتوقيت المحلي — لا نستخدم toISOString (UTC يكسر ما بعد منتصف الليل)
  localDateStr(d) {
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  },

  // اليوم الفعلي يبدأ من الفجر: قبل الفجر = ما زلنا في اليوم السابق (قاعدة الإنقاذ)
  effectiveDate(now, fajrMinutes) {
    const d = new Date(now);
    if (d.getHours() * 60 + d.getMinutes() < fajrMinutes) d.setDate(d.getDate() - 1);
    return this.localDateStr(d);
  },

  // days: { "2026-07-03": { m: true, e: true } } — بدون تعديل بالمكان
  mark(days, date, part) {
    const entry = Object.assign({}, days[date]);
    entry[part] = true;
    return Object.assign({}, days, { [date]: entry });
  },

  isComplete(entry) { return !!(entry && entry.m && entry.e); },

  prevDateStr(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return this.localDateStr(new Date(y, m - 1, d - 1));
  },

  // السلسلة الحالية: تنتهي باليوم إن اكتمل، وإلا تُحسب حتى أمس
  current(days, todayStr) {
    let d = this.isComplete(days[todayStr]) ? todayStr : this.prevDateStr(todayStr);
    let n = 0;
    while (this.isComplete(days[d])) { n++; d = this.prevDateStr(d); }
    return n;
  },

  longest(days) {
    const dates = Object.keys(days).filter(k => this.isComplete(days[k])).sort();
    let best = 0, run = 0, prev = null;
    for (const d of dates) {
      run = (prev && this.prevDateStr(d) === prev) ? run + 1 : 1;
      if (run > best) best = run;
      prev = d;
    }
    return best;
  },

  // آخر ٧ أيام تنتهي باليوم
  week(days, todayStr) {
    const out = [];
    let d = todayStr;
    for (let i = 0; i < 7; i++) {
      const e = days[d];
      out.unshift({ date: d, status: this.isComplete(e) ? 'complete' : (e ? 'partial' : 'none') });
      d = this.prevDateStr(d);
    }
    return out;
  },

  // ترحيل athkari_streak القديم { "date": true } — اليوم القديم يُعامل ككامل
  migrate(old) {
    const days = {};
    for (const k in old) if (old[k] === true) days[k] = { m: true, e: true };
    return days;
  },
};

// ─── التخزين (متصفح فقط) ────────────────
const StreakStore = {
  KEY: 'athkari_streak_v2',
  data: null,

  load() {
    try { this.data = JSON.parse(localStorage.getItem(this.KEY)); } catch (e) {}
    if (!this.data || !this.data.days) {
      let old = {};
      try { old = JSON.parse(localStorage.getItem('athkari_streak')) || {}; } catch (e) {}
      this.data = { days: StreakLogic.migrate(old) };
      this.save();
    }
  },

  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch (e) {}
  },

  fajrMinutes() {
    return (typeof PT_TODAY !== 'undefined' && PT_TODAY && PT_TODAY.timings)
      ? PT_TODAY.timings.fajr : 240; // افتراضي 04:00 حين لا أوقات
  },

  todayStr() { return StreakLogic.effectiveDate(new Date(), this.fajrMinutes()); },

  todayEntry() { return this.data.days[this.todayStr()]; },

  onCategoryCompleted(catId) {
    const part = catId === 'morning' ? 'm' : catId === 'evening' ? 'e' : null;
    if (!part) return;
    this.data.days = StreakLogic.mark(this.data.days, this.todayStr(), part);
    this.save();
  },

  current() { return StreakLogic.current(this.data.days, this.todayStr()); },
  week() { return StreakLogic.week(this.data.days, this.todayStr()); },
};

if (typeof module !== 'undefined' && module.exports) module.exports = StreakLogic;
```

- [ ] **Step 4: شغّل الاختبارات — لازم تنجح**

Run: `node --test tests/streak.test.js`
Expected: PASS — 8 اختبارات

- [ ] **Step 5: Commit**

```bash
git add js/streak.js tests/streak.test.js
git commit -m "إضافة منطق streak v2: يوم فجر→فجر، صباح+مساء، ترحيل الصيغة القديمة + اختبارات"
```

---

### Task 3: منطق الاقتراح الذكي (smart.js) — TDD

**Files:**
- Create: `js/smart.js`
- Test: `tests/smart.test.js`

**Interfaces:**
- Produces: `Smart.suggest(nowMin, timings, doneSet) → {catId, reason}` و `Smart.nextPrayer(nowMin, timings) → {key, name, minutes}|null`.
  - `timings`: `{fajr, sunrise, dhuhr, asr, maghrib, isha}` دقائق من منتصف الليل، أو `null`.
  - `doneSet`: `Set` بفئات مكتملة اليوم.
  - `reason` قيمها: `'after_fajr'|'after_dhuhr'|'after_asr'|'after_maghrib'|'after_isha'|'dawn'|'evening'|'night'|'clock'|'catchup'|'done'`.
- Consumes: لا شيء — صرف بالكامل.

- [ ] **Step 1: اكتب الاختبارات (تفشل أولاً)**

أنشئ `tests/smart.test.js`:

```js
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
```

- [ ] **Step 2: شغّل — لازم تفشل**

Run: `node --test tests/smart.test.js`
Expected: FAIL — `Cannot find module '../js/smart.js'`

- [ ] **Step 3: اكتب js/smart.js**

```js
/* ═══════════════════════════════════════
   أذكاري — الاقتراح الذكي (دوال صرفة)
   قواعد صريحة: الوقت + المكتمل → الفئة المقترحة
   ═══════════════════════════════════════ */

const Smart = {
  PRAYER_NAMES: { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' },

  suggest(nowMin, timings, done) {
    const has = id => done.has(id);
    if (timings) {
      const t = timings;
      // خلال ٣٠ دقيقة بعد أي أذان → أذكار بعد الصلاة
      for (const k of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) {
        if (nowMin >= t[k] && nowMin < t[k] + 30 && !has('after_prayer')) {
          return { catId: 'after_prayer', reason: 'after_' + k };
        }
      }
      if (nowMin >= t.fajr && nowMin < t.sunrise) {
        if (!has('wakeup')) return { catId: 'wakeup', reason: 'dawn' };
        if (!has('morning')) return { catId: 'morning', reason: 'dawn' };
      }
      if (nowMin >= t.asr && nowMin < t.maghrib && !has('evening')) {
        return { catId: 'evening', reason: 'evening' };
      }
      if (nowMin >= t.isha && !has('sleep')) {
        return { catId: 'sleep', reason: 'night' };
      }
    } else {
      // بدون أوقات صلاة: ساعة الجهاز فقط — التطبيق لا يتعطل أبداً
      if (nowMin < 11 * 60 && !has('morning')) return { catId: 'morning', reason: 'clock' };
      if (nowMin >= 15 * 60 && nowMin < 19 * 60 && !has('evening')) return { catId: 'evening', reason: 'clock' };
      if (nowMin >= 21 * 60 && !has('sleep')) return { catId: 'sleep', reason: 'clock' };
    }
    // الافتراضي: أقرب ورد أساسي ناقص
    if (!has('morning')) return { catId: 'morning', reason: 'catchup' };
    if (!has('evening')) return { catId: 'evening', reason: 'catchup' };
    return { catId: null, reason: 'done' };
  },

  nextPrayer(nowMin, timings) {
    if (!timings) return null;
    for (const k of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) {
      if (timings[k] > nowMin) return { key: k, name: this.PRAYER_NAMES[k], minutes: timings[k] - nowMin };
    }
    return { key: 'fajr', name: 'الفجر', minutes: 24 * 60 - nowMin + timings.fajr };
  },
};

if (typeof module !== 'undefined' && module.exports) module.exports = Smart;
```

- [ ] **Step 4: شغّل — لازم تنجح**

Run: `node --test tests/smart.test.js`
Expected: PASS — 8 اختبارات

- [ ] **Step 5: Commit**

```bash
git add js/smart.js tests/smart.test.js
git commit -m "إضافة منطق الاقتراح الذكي: وقت + إنجاز اليوم → الفئة المقترحة + اختبارات"
```

---

### Task 4: وحدة أوقات الصلاة (prayer-times.js)

**Files:**
- Create: `js/prayer-times.js`

**Interfaces:**
- Produces: `PrayerTimes` بواجهة: `CITIES` (قائمة مدن `{id, name, lat, lon}`), `getLocation()`, `setLocation(loc)`, `requestGeolocation() → Promise<loc|null>`, `getToday() → Promise<{timings, hijri}|null>`, `toMinutes('HH:MM') → number`.
  - `timings`: `{fajr, sunrise, dhuhr, asr, maghrib, isha}` دقائق. `hijri`: نص عربي جاهز للعرض.
- Consumes: لا شيء من بقية الوحدات. الشبكة: `api.aladhan.com` method=4 (أم القرى).

- [ ] **Step 1: اكتب js/prayer-times.js**

```js
/* ═══════════════════════════════════════
   أذكاري — أوقات الصلاة
   Aladhan API بطريقة أم القرى (method=4)
   كاش اليوم + الغد في localStorage — يعمل offline
   ═══════════════════════════════════════ */

const PrayerTimes = (() => {
  const CACHE_KEY = 'athkari_ptimes_v1';
  const LOC_KEY = 'athkari_location_v1';

  const CITIES = [
    { id: 'makkah',  name: 'مكة المكرمة',    lat: 21.4225, lon: 39.8262 },
    { id: 'madinah', name: 'المدينة المنورة', lat: 24.4672, lon: 39.6111 },
    { id: 'riyadh',  name: 'الرياض',          lat: 24.7136, lon: 46.6753 },
    { id: 'jeddah',  name: 'جدة',             lat: 21.5433, lon: 39.1728 },
    { id: 'dammam',  name: 'الدمام',          lat: 26.4207, lon: 50.0888 },
    { id: 'abha',    name: 'أبها',            lat: 18.2465, lon: 42.5117 },
    { id: 'tabuk',   name: 'تبوك',            lat: 28.3838, lon: 36.5550 },
  ];

  function getLocation() {
    try { return JSON.parse(localStorage.getItem(LOC_KEY)); } catch (e) { return null; }
  }

  function setLocation(loc) {
    localStorage.setItem(LOC_KEY, JSON.stringify(loc));
    localStorage.removeItem(CACHE_KEY); // موقع جديد = كاش قديم باطل
  }

  function requestGeolocation() {
    return new Promise(resolve => {
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        pos => {
          const loc = { lat: +pos.coords.latitude.toFixed(4), lon: +pos.coords.longitude.toFixed(4), label: 'موقعي الحالي' };
          setLocation(loc);
          resolve(loc);
        },
        () => resolve(null),
        { timeout: 8000, maximumAge: 3600000 }
      );
    });
  }

  function toMinutes(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  // Aladhan يطلب DD-MM-YYYY
  function dateKey(d) {
    return String(d.getDate()).padStart(2, '0') + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' + d.getFullYear();
  }

  async function fetchDay(d, loc) {
    const url = `https://api.aladhan.com/v1/timings/${dateKey(d)}?latitude=${loc.lat}&longitude=${loc.lon}&method=4`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('aladhan ' + res.status);
    const json = await res.json();
    const t = json.data.timings;
    const h = json.data.date.hijri;
    return {
      timings: {
        fajr: toMinutes(t.Fajr), sunrise: toMinutes(t.Sunrise), dhuhr: toMinutes(t.Dhuhr),
        asr: toMinutes(t.Asr), maghrib: toMinutes(t.Maghrib), isha: toMinutes(t.Isha),
      },
      hijri: `${h.day} ${h.month.ar} ${h.year}هـ`,
    };
  }

  function readCache() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch (e) { return {}; }
  }

  function writeCache(cache) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch (e) {}
  }

  // كاش أولاً؛ عند الجلب نجلب الغد أيضاً بالخلفية
  async function getToday() {
    const today = new Date();
    const k = dateKey(today);
    const cache = readCache();
    if (cache[k]) { prefetchTomorrow(cache); return cache[k]; }
    const loc = getLocation();
    if (!loc) return null;
    try {
      const day = await fetchDay(today, loc);
      const fresh = { [k]: day }; // نحتفظ باليوم فقط + الغد لاحقاً — لا تراكم
      writeCache(fresh);
      prefetchTomorrow(fresh);
      return day;
    } catch (e) {
      return null; // فشل شبكة وكاش فارغ → الواجهة تشتغل بدون أوقات
    }
  }

  async function prefetchTomorrow(cache) {
    const loc = getLocation();
    if (!loc) return;
    const tm = new Date(Date.now() + 86400000);
    const k = dateKey(tm);
    if (cache[k]) return;
    try {
      cache[k] = await fetchDay(tm, loc);
      writeCache(cache);
    } catch (e) {}
  }

  return { CITIES, getLocation, setLocation, requestGeolocation, getToday, toMinutes };
})();
```

- [ ] **Step 2: تحقق يدوي سريع من الـ API**

Run: `curl -s "https://api.aladhan.com/v1/timings/03-07-2026?latitude=24.7136&longitude=46.6753&method=4" | python3 -c "import json,sys; d=json.load(sys.stdin)['data']; print(d['timings']['Fajr'], d['date']['hijri']['month']['ar'])"`
Expected: وقت فجر بصيغة `HH:MM` + اسم شهر هجري عربي.

- [ ] **Step 3: Commit**

```bash
git add js/prayer-times.js
git commit -m "إضافة وحدة أوقات الصلاة: أم القرى عبر Aladhan + كاش يومين + geolocation ومدن بديلة"
```

---

### Task 5: محرك البطاقات (cards.js + CSS + الحاوية)

**Files:**
- Create: `js/cards.js`
- Modify: `index.html` (إضافة حاوية شاشة البطاقات + تحميل السكربتات الجديدة)
- Modify: `css/style.css` (إلحاق أنماط البطاقات في نهاية الملف)

**Interfaces:**
- Produces: `Cards.open(catId)` و `Cards.close()`. عند إتمام فئة يستدعي `StreakStore.onCategoryCompleted(catId)` وعند الإغلاق يستدعي `window.onCardsClosed?.()` (تربطه الشاشة الرئيسية في Task 7).
- Consumes: `AZKAR_DATA`, `state`, `saveState()`, `renderMD()`, `escapeHTML()`, `StreakStore` (Task 2), `Smart` (للاقتراح التالي في شاشة الاحتفال — إن غاب `PT_TODAY` يمرر `null`).

- [ ] **Step 1: أضف حاوية شاشة البطاقات في index.html**

قبل `<!-- Toast -->` مباشرة:

```html
  <!-- Cards Screen (fullscreen overlay) -->
  <div class="cards-screen" id="cardsScreen" aria-hidden="true">
    <header class="cards-top">
      <button class="icon-btn" id="cardsCloseBtn" aria-label="إغلاق">✕</button>
      <div class="cards-progress"><div class="cards-progress-fill" id="cardsProgressFill"></div></div>
      <span class="cards-progress-text" id="cardsProgressText"></span>
    </header>
    <div class="cards-stack" id="cardsStack"></div>
    <p class="cards-hint">اضغط البطاقة للتسبيح · اسحب يميناً للتالي · يساراً للسابق</p>
  </div>
```

وبدّل تحميل السكربتات في نهاية `<body>` إلى (الترتيب مهم — app.js أخيراً):

```html
  <script src="js/data.js"></script>
  <script src="js/streak.js"></script>
  <script src="js/smart.js"></script>
  <script src="js/prayer-times.js"></script>
  <script src="js/cards.js"></script>
  <script src="js/app.js"></script>
```

- [ ] **Step 2: اكتب js/cards.js**

```js
/* ═══════════════════════════════════════
   أذكاري — محرك البطاقات
   ضغطة = تسبيحة · سحب يمين = التالي · سحب يسار = السابق
   يعتمد على: AZKAR_DATA, state, saveState, renderMD, escapeHTML, StreakStore, Smart
   ═══════════════════════════════════════ */

const Cards = (() => {
  const CIRC = 2 * Math.PI * 26; // محيط حلقة العداد
  let cat = null;
  let idx = 0;
  let drag = null;

  const screen = () => document.getElementById('cardsScreen');
  const stack = () => document.getElementById('cardsStack');
  const keyFor = z => `${cat.id}-${z.id}`;

  function open(catId) {
    cat = AZKAR_DATA.categories.find(c => c.id === catId);
    if (!cat || !cat.azkar || !cat.azkar.length) return;
    const first = cat.azkar.findIndex(z => !state.completed[keyFor(z)]);
    idx = first === -1 ? cat.azkar.length : first; // كله مكتمل → احتفال مباشرة
    screen().classList.add('open');
    screen().setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    render();
  }

  function close() {
    screen().classList.remove('open');
    screen().setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (typeof window.onCardsClosed === 'function') window.onCardsClosed();
  }

  function ringOffset(current, target) {
    return CIRC * (1 - Math.min(current / target, 1));
  }

  function render() {
    if (idx >= cat.azkar.length) return celebrate();
    const s = stack();
    s.innerHTML = '';
    // الخلفية أولاً في DOM حتى تكون العليا فوق
    for (let depth = Math.min(2, cat.azkar.length - 1 - idx); depth >= 0; depth--) {
      s.appendChild(buildCard(cat.azkar[idx + depth], depth));
    }
    updateProgress();
    const top = s.querySelector('.zcard:not(.zcard-back)');
    if (top) top.addEventListener('pointerdown', onDown);
  }

  function buildCard(z, depth) {
    const el = document.createElement('article');
    el.className = 'zcard' + (depth ? ' zcard-back' : '');
    el.style.setProperty('--depth', depth);
    const current = state.counters[keyFor(z)] || 0;
    el.innerHTML = `
      <div class="zcard-body">
        <div class="zcard-text">${renderMD(z.text)}</div>
        ${z.source ? `<div class="zcard-source">${escapeHTML(z.source)}</div>` : ''}
        ${z.fadl ? `<details class="zcard-fadl"><summary>الفضل</summary><p>${renderMD(z.fadl)}</p></details>` : ''}
      </div>
      <div class="zcard-counter" aria-live="polite">
        <svg viewBox="0 0 64 64" class="zcard-ring" aria-hidden="true">
          <circle cx="32" cy="32" r="26" class="ring-bg"/>
          <circle cx="32" cy="32" r="26" class="ring-fill"
                  style="stroke-dasharray: ${CIRC}; stroke-dashoffset: ${ringOffset(current, z.count)}"/>
        </svg>
        <span class="zcard-count">${current}/${z.count}</span>
      </div>`;
    return el;
  }

  function updateProgress() {
    const total = cat.azkar.length;
    const done = Math.min(idx, total);
    document.getElementById('cardsProgressFill').style.width = (done / total * 100) + '%';
    document.getElementById('cardsProgressText').textContent = `${done}/${total}`;
  }

  // ─── السحب واللمس ─────────────────────
  function onDown(e) {
    const el = e.currentTarget;
    drag = { el, startX: e.clientX, dx: 0, t: Date.now(), moved: false, pid: e.pointerId };
    el.setPointerCapture(e.pointerId);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.style.transition = 'none';
  }

  function onMove(e) {
    if (!drag) return;
    drag.dx = e.clientX - drag.startX;
    if (Math.abs(drag.dx) > 10) drag.moved = true;
    drag.el.style.transform = `translateX(${drag.dx}px) rotate(${drag.dx / 25}deg)`;
  }

  function onUp(e) {
    if (!drag) return;
    const { el, dx, t, moved } = drag;
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onUp);
    drag = null;
    const w = window.innerWidth;
    const velocity = Math.abs(dx) / Math.max(Date.now() - t, 1);
    if (!moved && Date.now() - t < 400) return tap(el);
    if (dx > w * 0.3 || (dx > 40 && velocity > 0.6)) return flyOut(el);   // يمين (فيزيائي) = التالي
    if (dx < -w * 0.3 || (dx < -40 && velocity > 0.6)) return goBack(el); // يسار = السابق
    el.style.transition = 'transform .25s ease';
    el.style.transform = '';
  }

  function tap(el) {
    // الضغط على "الفضل" أو رابط داخلي لا يُحسب تسبيحة
    const z = cat.azkar[idx];
    const key = keyFor(z);
    if (state.completed[key]) return flyOut(el); // مكتملة أصلاً → التالي
    const current = Math.min((state.counters[key] || 0) + 1, z.count);
    state.counters[key] = current;
    if (navigator.vibrate) navigator.vibrate(10);
    el.classList.remove('zcard-pulse');
    void el.offsetWidth; // إعادة تشغيل الأنيميشن
    el.classList.add('zcard-pulse');
    el.querySelector('.ring-fill').style.strokeDashoffset = ringOffset(current, z.count);
    el.querySelector('.zcard-count').textContent = `${current}/${z.count}`;
    if (current >= z.count) {
      state.completed[key] = true;
      if (navigator.vibrate) navigator.vibrate([20, 50, 20]);
      setTimeout(() => flyOut(el), 250);
    }
    saveState();
  }

  function flyOut(el) {
    const z = cat.azkar[idx];
    const key = keyFor(z);
    if (!state.completed[key]) { // سحب يدوي قبل الإتمام = إتمام مبكر
      state.counters[key] = z.count;
      state.completed[key] = true;
      saveState();
    }
    el.style.transition = 'transform .3s ease-in, opacity .3s';
    el.style.transform = `translateX(${window.innerWidth * 1.2}px) rotate(20deg)`;
    el.style.opacity = '0';
    setTimeout(() => { idx++; render(); }, 280);
  }

  function goBack(el) {
    if (idx === 0) { // لا سابق — رجوع مرن
      el.style.transition = 'transform .25s ease';
      el.style.transform = '';
      return;
    }
    el.style.transition = 'transform .3s ease-in, opacity .3s';
    el.style.transform = `translateX(-${window.innerWidth * 1.2}px) rotate(-20deg)`;
    el.style.opacity = '0';
    setTimeout(() => { idx--; render(); }, 280); // التقدم المحفوظ يبقى — مراجعة فقط
  }

  // ─── الاحتفال ─────────────────────────
  function celebrate() {
    updateProgress();
    StreakStore.onCategoryCompleted(cat.id);
    if (typeof window.onCategoryCompleted === 'function') window.onCategoryCompleted(cat.id);

    // الاقتراح التالي
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const timings = (typeof PT_TODAY !== 'undefined' && PT_TODAY) ? PT_TODAY.timings : null;
    const next = Smart.suggest(nowMin, timings, completedCategoriesToday());
    const nextCat = next.catId ? AZKAR_DATA.categories.find(c => c.id === next.catId) : null;

    const streak = StreakStore.current();
    stack().innerHTML = `
      <div class="zcard zcard-done">
        <div class="done-icon">✨</div>
        <h2>أتممت ${escapeHTML(cat.name)}</h2>
        <p class="done-sub">تقبّل الله منك</p>
        ${streak > 0 ? `<div class="done-streak">🔥 سلسلتك: ${streak} ${streak === 1 ? 'يوم' : 'أيام'}</div>` : ''}
        ${nextCat ? `<button class="primary-btn" id="nextSuggestBtn">${nextCat.icon} التالي: ${escapeHTML(nextCat.name)}</button>` : ''}
        <button class="ghost-btn" id="doneCloseBtn">إغلاق</button>
      </div>`;
    const nextBtn = document.getElementById('nextSuggestBtn');
    if (nextBtn) nextBtn.addEventListener('click', () => open(next.catId));
    document.getElementById('doneCloseBtn').addEventListener('click', close);
    if (navigator.vibrate) navigator.vibrate([30, 60, 30, 60, 80]);
  }

  // الفئات المكتملة (كل أذكارها منجزة) — لتغذية الاقتراح
  function completedCategoriesToday() {
    const done = new Set();
    AZKAR_DATA.categories.forEach(c => {
      if (c.azkar && c.azkar.length && c.azkar.every(z => state.completed[`${c.id}-${z.id}`])) done.add(c.id);
    });
    return done;
  }

  function init() {
    document.getElementById('cardsCloseBtn').addEventListener('click', close);
  }

  return { open, close, init, completedCategoriesToday };
})();
```

- [ ] **Step 3: ألحق أنماط البطاقات في نهاية css/style.css**

```css
/* ═══ شاشة البطاقات ═══ */
.cards-screen {
  position: fixed; inset: 0; z-index: 200;
  background: var(--bg, #f8fafb);
  display: none; flex-direction: column;
  padding: env(safe-area-inset-top) 16px env(safe-area-inset-bottom);
}
.cards-screen.open { display: flex; }

.cards-top {
  display: flex; align-items: center; gap: 12px;
  padding: 12px 4px;
}
.cards-progress {
  flex: 1; height: 4px; border-radius: 2px;
  background: rgba(13, 148, 136, 0.15); overflow: hidden;
}
.cards-progress-fill {
  height: 100%; width: 0; border-radius: 2px;
  background: var(--accent, #0D9488);
  transition: width .3s ease;
}
.cards-progress-text { font-size: 13px; opacity: .7; min-width: 40px; text-align: left; }

.cards-stack {
  position: relative; flex: 1;
  display: grid; place-items: center;
  touch-action: pan-y; /* السحب الأفقي لنا، العمودي للنص الطويل */
}
.zcard {
  position: absolute; inset: 8px 0;
  max-width: 560px; margin: 0 auto; width: 100%;
  background: var(--card-bg, #fff);
  border-radius: 24px;
  box-shadow: 0 8px 32px rgba(0,0,0,.10);
  display: flex; flex-direction: column;
  padding: 28px 22px 20px;
  user-select: none; -webkit-user-select: none;
  cursor: grab; overflow: hidden;
  will-change: transform;
}
.zcard:active { cursor: grabbing; }
.zcard-back {
  transform: translateY(calc(var(--depth) * 12px)) scale(calc(1 - var(--depth) * 0.04));
  opacity: calc(1 - var(--depth) * 0.35);
  pointer-events: none;
}
.zcard-body { flex: 1; overflow-y: auto; }
.zcard-text {
  font-family: 'Noto Naskh Arabic', serif;
  font-size: clamp(19px, 5vw, 26px); line-height: 2;
  text-align: center;
}
.zcard-source {
  margin-top: 14px; text-align: center;
  font-size: 13px; opacity: .6;
}
.zcard-fadl { margin-top: 10px; font-size: 14px; opacity: .85; }
.zcard-fadl summary { cursor: pointer; color: var(--accent, #0D9488); }

.zcard-counter {
  position: relative; margin: 14px auto 0;
  width: 72px; height: 72px; flex-shrink: 0;
}
.zcard-ring { width: 100%; height: 100%; transform: rotate(-90deg); }
.ring-bg { fill: none; stroke: rgba(13,148,136,.15); stroke-width: 5; }
.ring-fill {
  fill: none; stroke: var(--accent, #0D9488); stroke-width: 5;
  stroke-linecap: round; transition: stroke-dashoffset .2s ease;
}
.zcard-count {
  position: absolute; inset: 0; display: grid; place-items: center;
  font-size: 15px; font-weight: 600;
}

@keyframes zpulse { 0% { transform: scale(1); } 40% { transform: scale(1.015); } 100% { transform: scale(1); } }
.zcard-pulse { animation: zpulse .18s ease; }

.cards-hint { text-align: center; font-size: 12px; opacity: .5; padding: 8px 0 14px; }

/* بطاقة الاحتفال */
.zcard-done { justify-content: center; align-items: center; text-align: center; gap: 10px; }
.done-icon { font-size: 56px; }
.done-sub { opacity: .7; }
.done-streak { font-size: 18px; font-weight: 600; margin: 8px 0; }
.primary-btn {
  background: var(--accent, #0D9488); color: #fff; border: none;
  border-radius: 14px; padding: 14px 28px; font-size: 16px; font-weight: 600;
  cursor: pointer; font-family: inherit;
}
.ghost-btn {
  background: none; border: none; opacity: .6; padding: 10px;
  cursor: pointer; font-family: inherit; font-size: 14px;
}
```

ملاحظة للمنفذ: إن كانت متغيرات CSS الحالية بأسماء مختلفة (افحص أعلى style.css عن `--bg`/`--card-bg`/`--accent` أو ما يعادلها في `:root` و `[data-theme="dark"]`)، استخدم أسماء المشروع الفعلية بدل القيم الاحتياطية أعلاه.

- [ ] **Step 4: وصّل init مؤقتاً للتجربة**

في نهاية `init()` في app.js أضف سطرين:

```js
  Cards.init();
  window.testCards = id => Cards.open(id); // مؤقت — يُحذف في Task 6
```

- [ ] **Step 5: تحقق يدوي بالمتصفح**

Run: `python3 -m http.server 8000` ثم افتح `http://localhost:8000`.
في console: `testCards('morning')`.
Expected:
- شاشة بطاقات ملء الشاشة، بطاقة عليا + حافتا بطاقتين خلفها.
- ضغطة → العداد يزيد والحلقة تمتلئ. الوصول للعدد → البطاقة تطير يميناً وتدخل التالية.
- سحب يمين → التالي. سحب يسار → السابق. شريط التقدم يتحدث.
- آخر بطاقة → شاشة احتفال مع زر «التالي المقترح» وزر إغلاق.
- اختبر بوضع الجوال في DevTools (لمس).

- [ ] **Step 6: Commit**

```bash
git add js/cards.js index.html css/style.css js/app.js
git commit -m "إضافة محرك البطاقات: ضغطة تسبيحة، سحب يمين/يسار، حلقة عداد، شاشة احتفال"
```

---

### Task 6: ربط البطاقات كواجهة أساسية للأذكار

**Files:**
- Modify: `js/app.js` (`setActiveCategory`, `init`, استبدال منطق streak القديم)

**Interfaces:**
- Consumes: `Cards.open(catId)` (Task 5), `StreakStore` (Task 2).
- Produces: فئات الأذكار كلها تفتح بطاقات. `updateStreakDisplay()` يقرأ من `StreakStore.current()`.

- [ ] **Step 1: حوّل setActiveCategory لفتح البطاقات**

في `js/app.js` عدّل `setActiveCategory`:

```js
function setActiveCategory(catId) {
  state.activeCategory = catId;
  renderTabs();
  document.getElementById('emptyState').style.display = 'none';

  if (catId === 'quran') {
    renderQuran();
    document.getElementById('progressSection').style.display = 'none';
  } else if (catId === 'prayer') {
    document.getElementById('progressSection').style.display = 'none';
    renderPrayer();
  } else {
    // فئات الأذكار → بطاقات ملء الشاشة (v3)
    document.getElementById('progressSection').style.display = 'none';
    Cards.open(catId);
  }
}
```

- [ ] **Step 2: بدّل منطق الـ streak القديم**

1. في `init()`: أضف `StreakStore.load();` بعد `loadState();` واحذف `loadStreaks();`. احذف السطر المؤقت `window.testCards = ...` (يبقى `Cards.init()`).
2. استبدل جسم `updateStreakDisplay()` بالكامل:

```js
function updateStreakDisplay() {
  const streakEl = document.getElementById('streakDisplay');
  if (!streakEl) return;
  const n = StreakStore.current();
  if (n > 0) {
    streakEl.innerHTML = `🔥 ${n}`;
    streakEl.style.display = 'inline';
  } else {
    streakEl.style.display = 'none';
  }
}
```

3. احذف دالتي `loadStreaks()` و `saveStreak()` واستبدل كل استدعاء `saveStreak()` في `toggleSingle/increment/completeAll` بـ `updateStreakDisplay()` (الـ streak الحقيقي صار يُسجّل من `Cards.celebrate` عبر `StreakStore.onCategoryCompleted` — إتمام فئة، مش إتمام ذكر واحد).
4. أضف بعد تعريف `updateStreakDisplay` ربط الحدث:

```js
window.onCategoryCompleted = () => updateStreakDisplay();
```

- [ ] **Step 3: تصفير التقدم اليومي عند بداية يوم جديد (فجر)**

الـ spec: «التقدم يُصفّر مع بداية نافذة اليوم الجديدة (الفجر)» — بدونه كل الأذكار تظهر مكتملة غداً. أضف في app.js:

```js
// تصفير عدادات الأذكار مع بداية اليوم الفعلي (فجر → فجر)
function resetDailyProgress() {
  const today = StreakStore.todayStr();
  let last = null;
  try { last = localStorage.getItem('athkari_progress_day'); } catch (e) {}
  if (last === today) return;
  AZKAR_DATA.categories.forEach(c => (c.azkar || []).forEach(z => {
    const key = `${c.id}-${z.id}`;
    delete state.completed[key];
    delete state.counters[key];
  }));
  saveState();
  try { localStorage.setItem('athkari_progress_day', today); } catch (e) {}
}
```

واستدعها في `init()` بعد `StreakStore.load();` مباشرة: `resetDailyProgress();`

للتحقق: غيّر `localStorage.athkari_progress_day` يدوياً في console لتاريخ أمس + أعد التحميل → العدادات صفر والـ streak باقٍ.

- [ ] **Step 4: تحقق يدوي**

Run: `python3 -m http.server 8000` وافتح الموقع.
Expected:
- الضغط على تبويب «أذكار الصباح» يفتح البطاقات مباشرة. إغلاقها يرجعك للصفحة.
- «المصحف» و«الصلاة» يفتحان الواجهة القديمة كما هي.
- أتمم الصباح كاملاً ثم المساء (استخدم السحب للإسراع) → 🔥 1 يظهر أعلى الصفحة.
- localStorage فيه `athkari_streak_v2`.

- [ ] **Step 5: اختبارات الانحدار**

Run: `node --test tests/`
Expected: PASS — كل الاختبارات.

- [ ] **Step 6: Commit**

```bash
git add js/app.js
git commit -m "البطاقات واجهة الأذكار الأساسية + streak v2 + تصفير التقدم اليومي عند الفجر"
```

---

### Task 7: الشاشة الرئيسية الذكية (home.js)

**Files:**
- Create: `js/home.js`
- Modify: `index.html` (قسم الشاشة الرئيسية + سكربت home.js + إخفاء التبويبات افتراضياً)
- Modify: `js/app.js` (`init` يفتح الرئيسية، زر رجوع من واجهة التصفح)
- Modify: `css/style.css` (أنماط الرئيسية)

**Interfaces:**
- Consumes: `Smart`, `PrayerTimes`, `StreakStore`, `Cards`, `setActiveCategory()`, `AZKAR_DATA`.
- Produces: `Home.render()`, `Home.show()`, `Home.hide()`, متغير عام `PT_TODAY` (يقرأه `StreakStore` و `Cards` و لاحقاً `Notify`), `window.onCardsClosed` (يرجع للرئيسية ويحدثها).

- [ ] **Step 1: أضف قسم الرئيسية في index.html**

داخل `<main>` قبل `<div class="tabs-wrapper">`:

```html
    <!-- Home Screen (v3) -->
    <section class="home-screen" id="homeScreen">
      <div class="home-header">
        <div class="home-hijri" id="homeHijri"></div>
        <div class="home-week" id="homeWeek"></div>
      </div>
      <div class="suggest-card" id="suggestCard"></div>
      <div class="home-grid" id="homeGrid"></div>
      <div class="home-location" id="homeLocation"></div>
    </section>
```

وأضف `<script src="js/home.js"></script>` بعد `js/cards.js` وقبل `js/app.js`.

- [ ] **Step 2: اكتب js/home.js**

```js
/* ═══════════════════════════════════════
   أذكاري — الشاشة الرئيسية الذكية
   اقتراح واحد كبير حسب الوقت + streak + شبكة الفئات
   ═══════════════════════════════════════ */

let PT_TODAY = null; // {timings, hijri} — تقرأه بقية الوحدات

const Home = (() => {
  const REASON_TEXT = {
    after_fajr: 'صلّيت الفجر؟ أتمم أذكارك',   after_dhuhr: 'صلّيت الظهر؟ أتمم أذكارك',
    after_asr: 'صلّيت العصر؟ أتمم أذكارك',    after_maghrib: 'صلّيت المغرب؟ أتمم أذكارك',
    after_isha: 'صلّيت العشاء؟ أتمم أذكارك',  dawn: 'صباح جديد ببركة الذكر',
    evening: 'حصّن مساءك',                     night: 'اختم يومك بذكر',
    clock: 'وردك القادم',                      catchup: 'وردك الناقص اليوم',
  };

  function el(id) { return document.getElementById(id); }

  function show() {
    el('homeScreen').style.display = 'block';
    document.querySelector('.tabs-wrapper').style.display = 'none';
    el('azkarList').style.display = 'none';
    el('progressSection').style.display = 'none';
    render();
  }

  function hide() {
    el('homeScreen').style.display = 'none';
    document.querySelector('.tabs-wrapper').style.display = '';
    el('azkarList').style.display = '';
  }

  function render() {
    renderHijri();
    renderWeek();
    renderSuggestion();
    renderGrid();
    renderLocation();
  }

  function renderHijri() {
    el('homeHijri').textContent = PT_TODAY ? PT_TODAY.hijri : '';
  }

  function renderWeek() {
    const days = ['أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'];
    el('homeWeek').innerHTML = StreakStore.week().map(d => {
      const [y, m, dd] = d.date.split('-').map(Number);
      const dayName = days[new Date(y, m - 1, dd).getDay()];
      return `<div class="week-dot ${d.status}" title="${d.date}"><span>${dayName}</span></div>`;
    }).join('');
  }

  function renderSuggestion() {
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const timings = PT_TODAY ? PT_TODAY.timings : null;
    const done = Cards.completedCategoriesToday();
    const sug = Smart.suggest(nowMin, timings, done);
    const next = Smart.nextPrayer(nowMin, timings);
    const nextTxt = next ? `🕌 ${next.name} بعد ${next.minutes >= 60 ? Math.floor(next.minutes / 60) + ' س ' + (next.minutes % 60) + ' د' : next.minutes + ' دقيقة'}` : '';

    if (!sug.catId) {
      el('suggestCard').innerHTML = `
        <div class="suggest-done">✨ أتممت ورد يومك — تقبّل الله</div>
        ${nextTxt ? `<div class="suggest-context">${nextTxt}</div>` : ''}`;
      return;
    }
    const cat = AZKAR_DATA.categories.find(c => c.id === sug.catId);
    el('suggestCard').innerHTML = `
      <div class="suggest-label">${REASON_TEXT[sug.reason] || 'وردك القادم'}</div>
      <div class="suggest-title">${cat.icon} ${escapeHTML(cat.name)}</div>
      ${nextTxt ? `<div class="suggest-context">${nextTxt}</div>` : ''}
      <button class="primary-btn suggest-btn" data-cat="${cat.id}">ابدأ الآن</button>`;
    el('suggestCard').querySelector('.suggest-btn')
      .addEventListener('click', e => Cards.open(e.target.dataset.cat));
  }

  function renderGrid() {
    const azkarCats = AZKAR_DATA.categories.filter(c => c.azkar && c.azkar.length);
    const done = Cards.completedCategoriesToday();
    let html = azkarCats.map(c => `
      <button class="grid-item ${done.has(c.id) ? 'done' : ''}" data-cat="${c.id}" data-type="cards">
        <span class="grid-icon">${c.icon}</span><span>${escapeHTML(c.name)}</span>
        ${done.has(c.id) ? '<span class="grid-check">✓</span>' : ''}
      </button>`).join('');
    html += `
      <button class="grid-item" data-cat="quran" data-type="browse">
        <span class="grid-icon">📖</span><span>المصحف</span></button>
      <button class="grid-item" data-cat="prayer" data-type="browse">
        <span class="grid-icon">🧎</span><span>دليل الصلاة</span></button>`;
    el('homeGrid').innerHTML = html;
    el('homeGrid').querySelectorAll('.grid-item').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.type === 'cards') Cards.open(btn.dataset.cat);
        else { hide(); setActiveCategory(btn.dataset.cat); }
      });
    });
  }

  function renderLocation() {
    const loc = PrayerTimes.getLocation();
    if (loc) {
      el('homeLocation').innerHTML = `📍 ${escapeHTML(loc.label || '')} · <button class="link-btn" id="changeLocBtn">تغيير</button>`;
      el('homeLocation').querySelector('#changeLocBtn').addEventListener('click', askCity);
    } else {
      el('homeLocation').innerHTML = `
        <div class="loc-prompt">
          <p>لعرض أوقات الصلاة والاقتراح الذكي نحتاج موقعك التقريبي</p>
          <button class="primary-btn" id="useGeoBtn">📍 استخدم موقعي</button>
          <button class="ghost-btn" id="pickCityBtn">أو اختر مدينة</button>
        </div>`;
      el('homeLocation').querySelector('#useGeoBtn').addEventListener('click', async () => {
        const loc = await PrayerTimes.requestGeolocation();
        if (!loc) return askCity();
        await refreshTimes();
      });
      el('homeLocation').querySelector('#pickCityBtn').addEventListener('click', askCity);
    }
  }

  function askCity() {
    el('homeLocation').innerHTML = `<div class="city-list">` +
      PrayerTimes.CITIES.map(c => `<button class="ghost-btn city-btn" data-id="${c.id}">${c.name}</button>`).join('') +
      `</div>`;
    el('homeLocation').querySelectorAll('.city-btn').forEach(b => {
      b.addEventListener('click', async () => {
        const city = PrayerTimes.CITIES.find(c => c.id === b.dataset.id);
        PrayerTimes.setLocation({ lat: city.lat, lon: city.lon, label: city.name });
        await refreshTimes();
      });
    });
  }

  async function refreshTimes() {
    PT_TODAY = await PrayerTimes.getToday();
    render();
    if (typeof Notify !== 'undefined') Notify.schedule();
  }

  return { show, hide, render, refreshTimes };
})();

// الرجوع من البطاقات → الرئيسية محدثة
window.onCardsClosed = () => { Home.show(); updateStreakDisplay(); };
```

- [ ] **Step 3: عدّل init في app.js**

استبدل نهاية `init()` — بدل `setActiveCategory(defaultCat)`:

```js
  Cards.init();
  Home.show();
  Home.refreshTimes(); // أوقات الصلاة بالخلفية ثم يعاد الرسم
```

(احذف سطري `const defaultCat...` و `setActiveCategory(defaultCat)`.)

وأضف زر رجوع للرئيسية من واجهة التصفح (مصحف/دليل صلاة): في `renderTabs()` أضف قبل `container.innerHTML = ...` عنصر رجوع، الأسهل: أضف في أول `container.innerHTML`:

```js
  container.innerHTML = `<button class="cat-tab" id="backHomeTab">🏠 الرئيسية</button>` +
    AZKAR_DATA.categories.map((cat, i) => `...`).join('');
```

وبعد الرسم:

```js
  const backTab = document.getElementById('backHomeTab');
  if (backTab) backTab.addEventListener('click', () => Home.show());
```

- [ ] **Step 4: ألحق أنماط الرئيسية في css/style.css**

```css
/* ═══ الشاشة الرئيسية ═══ */
.home-screen { padding: 16px; max-width: 640px; margin: 0 auto; }
.home-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.home-hijri { font-size: 14px; opacity: .7; }
.home-week { display: flex; gap: 6px; }
.week-dot {
  width: 30px; height: 38px; border-radius: 10px;
  display: grid; place-items: center; font-size: 10px;
  background: rgba(13,148,136,.08); opacity: .75;
}
.week-dot.complete { background: var(--accent, #0D9488); color: #fff; opacity: 1; }
.week-dot.partial { background: rgba(13,148,136,.35); }

.suggest-card {
  background: linear-gradient(135deg, var(--accent, #0D9488), #0f766e);
  color: #fff; border-radius: 20px; padding: 22px;
  text-align: center; margin-bottom: 18px;
  box-shadow: 0 6px 24px rgba(13,148,136,.25);
}
.suggest-label { font-size: 13px; opacity: .85; }
.suggest-title { font-size: 24px; font-weight: 700; margin: 8px 0; }
.suggest-context { font-size: 13px; opacity: .85; margin-bottom: 10px; }
.suggest-btn { background: #fff; color: var(--accent, #0D9488); margin-top: 6px; }
.suggest-done { font-size: 18px; font-weight: 600; }

.home-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.grid-item {
  position: relative; background: var(--card-bg, #fff);
  border: none; border-radius: 16px; padding: 14px 8px;
  display: flex; flex-direction: column; align-items: center; gap: 6px;
  font-family: inherit; font-size: 12px; cursor: pointer;
  box-shadow: 0 2px 8px rgba(0,0,0,.05);
}
.grid-item.done { outline: 2px solid var(--accent, #0D9488); }
.grid-icon { font-size: 24px; }
.grid-check {
  position: absolute; top: 6px; inset-inline-start: 8px;
  color: var(--accent, #0D9488); font-weight: 700;
}
.home-location { margin-top: 18px; text-align: center; font-size: 13px; opacity: .8; }
.link-btn { background: none; border: none; color: var(--accent, #0D9488); cursor: pointer; font-family: inherit; }
.loc-prompt p { margin-bottom: 10px; }
.city-list { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
.city-btn { border: 1px solid rgba(13,148,136,.3); border-radius: 12px; opacity: 1; }
```

(نفس ملاحظة متغيرات الألوان من Task 5.)

- [ ] **Step 5: تحقق يدوي**

Run: `python3 -m http.server 8000` وافتح الموقع (نظّف localStorage أولاً للتجربة النظيفة).
Expected:
- الفتح → الرئيسية: بطاقة اقتراح، شبكة فئات، سؤال الموقع.
- «استخدم موقعي» أو مدينة → التاريخ الهجري يظهر + «الصلاة القادمة بعد X».
- الاقتراح منطقي للوقت الحالي. «ابدأ الآن» يفتح البطاقات، إغلاقها يرجع للرئيسية محدثة (فئة مكتملة عليها ✓).
- المصحف من الشبكة → الواجهة القديمة + تبويب «🏠 الرئيسية» يرجعك.
- Offline (قطع الشبكة بعد أول تحميل): الرئيسية تشتغل والأوقات من الكاش.

- [ ] **Step 6: Commit**

```bash
git add js/home.js index.html js/app.js css/style.css
git commit -m "إضافة الشاشة الرئيسية الذكية: اقتراح حسب الوقت + أسبوع streak + شبكة الفئات + الموقع"
```

---

### Task 8: Service Worker + التثبيت

**Files:**
- Create: `sw.js` (جذر المشروع — جنب index.html حتى يغطي النطاق كاملاً)
- Modify: `js/app.js` (تسجيل SW)
- Modify: `js/home.js` (زر تثبيت عند `beforeinstallprompt`)

**Interfaces:**
- Produces: عمل offline كامل، تثبيت Android، `window.deferredInstallPrompt`.
- Consumes: لا شيء.

- [ ] **Step 1: اكتب sw.js**

```js
/* أذكاري — Service Worker
   static: cache-first · APIs خارجية: network-first مع رجوع للكاش */

const CACHE = 'athkari-v3.0.0'; // ⚠️ حدّث الرقم مع كل نشر يغيّر الأصول

const ASSETS = [
  './',
  'index.html',
  'manifest.json',
  'css/style.css',
  'js/data.js',
  'js/streak.js',
  'js/smart.js',
  'js/prayer-times.js',
  'js/cards.js',
  'js/home.js',
  'js/notify.js',
  'js/app.js',
  'assets/icon-192.png',
  'assets/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== CACHE + '-api').map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin) {
    // أصولنا: كاش أولاً
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
  } else {
    // خطوط Google و APIs: شبكة أولاً مع رجوع للكاش
    e.respondWith(
      fetch(e.request)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE + '-api').then(c => c.put(e.request, copy));
          return res;
        })
        .catch(() => caches.match(e.request))
    );
  }
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then(list => list.length ? list[0].focus() : clients.openWindow('./'))
  );
});
```

ملاحظة: `js/notify.js` في ASSETS يتطلب وجود الملف — Task 9 ينشئه. إن نُفذت هذه المهمة قبله أنشئ ملفاً فارغاً: `touch js/notify.js`.

- [ ] **Step 2: سجّل الـ SW في app.js**

في نهاية `init()`:

```js
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js'); // مسار نسبي → scope تحت /Athkari/
  }
```

- [ ] **Step 3: زر التثبيت في home.js**

أضف في نهاية `js/home.js` (خارج الـ IIFE):

```js
// ─── التثبيت (Android: beforeinstallprompt) ───
window.deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  window.deferredInstallPrompt = e;
  const locEl = document.getElementById('homeLocation');
  if (!locEl || document.getElementById('installBtn')) return;
  const btn = document.createElement('button');
  btn.id = 'installBtn';
  btn.className = 'primary-btn';
  btn.style.marginTop = '10px';
  btn.textContent = '⬇️ ثبّت التطبيق';
  btn.addEventListener('click', async () => {
    window.deferredInstallPrompt.prompt();
    await window.deferredInstallPrompt.userChoice;
    window.deferredInstallPrompt = null;
    btn.remove();
  });
  locEl.after(btn);
});

// ─── تلميح iOS: أضف للشاشة الرئيسية (مرة واحدة) ───
(() => {
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  let shown = false;
  try { shown = localStorage.getItem('athkari_ios_hint') === '1'; } catch (e) {}
  if (isIOS && !standalone && !shown) {
    try { localStorage.setItem('athkari_ios_hint', '1'); } catch (e) {}
    setTimeout(() => showToast('💡 ثبّت أذكاري: زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»'), 3000);
  }
})();
```

- [ ] **Step 4: تحقق يدوي**

Run: `python3 -m http.server 8000` (localhost يُعامل كـ secure context).
Expected:
- DevTools → Application → Service Workers: مسجّل وactive. Cache Storage فيه `athkari-v3.0.0` بكل الأصول.
- Network → Offline → إعادة تحميل: التطبيق يفتح ويشتغل كاملاً.
- (زر التثبيت يظهر على Chrome Android الحقيقي بعد النشر — لا يُختبر محلياً على desktop بشكل موثوق.)

- [ ] **Step 5: Commit**

```bash
git add sw.js js/app.js js/home.js
git commit -m "إضافة Service Worker: عمل offline كامل + زر تثبيت Android"
```

---

### Task 9: الإشعارات المحلية (notify.js)

**Files:**
- Create: `js/notify.js` (أو استبدال الفارغ من Task 8)
- Modify: `index.html` (سكربت notify.js قبل app.js)
- Modify: `js/cards.js` (طلب الإذن بعد أول احتفال)

**Interfaces:**
- Produces: `Notify.maybeAsk()` (يُطلب مرة واحدة فقط، بعد أول إتمام ورد), `Notify.schedule()` (تُستدعى من `Home.refreshTimes`).
- Consumes: `PT_TODAY`, service worker (Task 8).
- **قيد v1 المعروف والمقبول في الـ spec:** الجدولة `setTimeout` — تعمل والتطبيق مفتوح/بالخلفية القريبة فقط. Web Push بسيرفر = v2.

- [ ] **Step 1: اكتب js/notify.js**

```js
/* ═══════════════════════════════════════
   أذكاري — الإشعارات المحلية (v1: best-effort)
   الجدولة تعمل والتطبيق مفتوح. v2: Web Push بسيرفر.
   notify.js يعزل الجدولة — الترقية إضافة لا إعادة كتابة.
   ═══════════════════════════════════════ */

const Notify = (() => {
  const KEY = 'athkari_notify_v1';
  let timers = [];

  function prefs() {
    try { return JSON.parse(localStorage.getItem(KEY)) || { asked: false, enabled: false }; }
    catch (e) { return { asked: false, enabled: false }; }
  }
  function save(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} }

  // يُستدعى بعد أول إتمام ورد — لا نزعج عند أول فتح
  async function maybeAsk() {
    const p = prefs();
    if (p.asked || !('Notification' in window) || !('serviceWorker' in navigator)) return;
    p.asked = true; save(p);
    const perm = await Notification.requestPermission();
    p.enabled = perm === 'granted'; save(p);
    if (p.enabled) schedule();
  }

  function schedule() {
    timers.forEach(clearTimeout);
    timers = [];
    const p = prefs();
    if (!p.enabled || typeof PT_TODAY === 'undefined' || !PT_TODAY) return;
    const t = PT_TODAY.timings;
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const plan = [
      { min: t.fajr + 10, title: 'أذكار الصباح ☀️', body: 'ابدأ يومك محصّناً — دقائق معدودة' },
      { min: t.asr + 15,  title: 'أذكار المساء 🌇', body: 'حصّن مساءك وحافظ على سلسلتك 🔥' },
    ];
    for (const item of plan) {
      if (item.min > nowMin) {
        timers.push(setTimeout(() => fire(item.title, item.body), (item.min - nowMin) * 60000));
      }
    }
  }

  async function fire(title, body) {
    if (Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.ready;
    reg.showNotification(title, {
      body,
      icon: 'assets/icon-192.png',
      badge: 'assets/icon-192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: 'athkari-reminder', // إشعار واحد يستبدل السابق
    });
  }

  return { maybeAsk, schedule };
})();
```

- [ ] **Step 2: حمّل السكربت واربط الطلب**

1. `index.html`: أضف `<script src="js/notify.js"></script>` بعد `js/home.js`.
2. `js/cards.js`: في نهاية دالة `celebrate()` أضف:

```js
    if (typeof Notify !== 'undefined') Notify.maybeAsk();
```

- [ ] **Step 3: تحقق يدوي**

Run: `python3 -m http.server 8000`.
Expected:
- أول فتح: لا طلب إذن (مهم).
- أتمم أول فئة → طلب إذن الإشعارات يظهر بعد شاشة الاحتفال.
- بعد الموافقة، في console: `PT_TODAY = { timings: { fajr: 260, sunrise: 345, dhuhr: 740, asr: (new Date().getHours()*60 + new Date().getMinutes() + 1), maghrib: 1145, isha: 1235 }, hijri: '' }; Notify.schedule();` → إشعار «أذكار المساء» خلال دقيقة تقريباً (asr+15 تجاوز — عدّل القيمة بحيث `asr+15` بعد دقيقة من الآن: `asr = nowMin - 14`).
- `localStorage.athkari_notify_v1` فيه `{asked: true, enabled: true}`.

- [ ] **Step 4: Commit**

```bash
git add js/notify.js index.html js/cards.js
git commit -m "إضافة إشعارات محلية v1: تذكير الصباح والمساء، طلب الإذن بعد أول إتمام"
```

---

### Task 10: مراجعة مصادر data.js

**Files:**
- Modify: `js/data.js` (إضافة `source` الناقص فقط — نصوص الأذكار لا تُمس)

**Interfaces:**
- Produces: كل ذكر في كل فئة له `source` غير فارغ.

- [ ] **Step 1: احصر الأذكار بلا مصدر**

أضف مؤقتاً في نهاية `js/data.js`:

```js
if (typeof module !== 'undefined' && module.exports) module.exports = AZKAR_DATA;
```

Run:

```bash
node -e "
const D = require('./js/data.js');
D.categories.forEach(c => (c.azkar || []).forEach(z => {
  if (!z.source || !z.source.trim()) console.log(c.id, z.id, z.text.slice(0, 40));
}));
console.log('--- فحص المصادر انتهى ---');
"
```

Expected: قائمة الأذكار الناقصة (أو لا شيء قبل السطر الأخير).

- [ ] **Step 2: استكمل المصادر الناقصة**

لكل ذكر ناقص: ابحث عن نصه في حصن المسلم (سعيد بن وهف القحطاني) وأضف `source` بصيغة المشروع الحالية (مثل `"رواه مسلم"`, `"رواه البخاري"`, `"رواه أبو داود والترمذي"`). **قاعدة صارمة:** إن لم يوجد مصدر موثوق للذكر → احذف الذكر كاملاً واذكر ذلك في رسالة الـ commit. لا تخترع مصدراً أبداً.

أبقِ سطر `module.exports` — يفيد الفحوصات القادمة ولا يضر المتصفح.

- [ ] **Step 3: أعد الفحص + الاختبارات**

Run: فحص Step 1 مرة أخرى + `node --test tests/`
Expected: لا أذكار ناقصة، الاختبارات PASS.

- [ ] **Step 4: Commit**

```bash
git add js/data.js
git commit -m "مراجعة المصادر: استكمال مصدر كل ذكر من حصن المسلم — لا محتوى بلا مرجع"
```

---

### Task 11: النشر والتحقق على GitHub Pages

**Files:** لا ملفات جديدة.

- [ ] **Step 1: اختبارات أخيرة + push**

```bash
node --test tests/
git push origin main
```

Expected: PASS ثم push ناجح. Pages ينشر تلقائياً (١-٢ دقيقة).

- [ ] **Step 2: تحقق من الموقع الحي**

افتح `https://yzzztech.github.io/Athkari/` وتحقق:
- الرئيسية تعمل، الاقتراح يظهر، اختيار مدينة يجيب الأوقات والتاريخ الهجري.
- البطاقات: ضغط وسحب يعملان باللمس على جوال حقيقي.
- DevTools → Application: SW مسجّل بنطاق `/Athkari/`، manifest بلا أخطاء (start_url `./`).
- على Chrome Android: زر «ثبّت التطبيق» أو قائمة «إضافة إلى الشاشة الرئيسية» → يثبّت ويفتح standalone.
- Offline بعد أول زيارة: يعمل.

- [ ] **Step 3: تحقق أن أوقات أم القرى منطقية**

قارن وقت المغرب المعروض مع موقع أم القرى الرسمي (ummulqura.org.sa) لنفس المدينة — فرق دقيقة مقبول (تقريب).

---

## ملاحظات للمنفذ

- **لا تعدّل نصوص الأذكار** في data.js إطلاقاً إلا حذف ذكر بلا مصدر (Task 10).
- **متغيرات CSS:** افحص `:root` في style.css أول شيء واستخدم أسماء المشروع الفعلية في الأنماط الجديدة.
- **كل commit يترك التطبيق شغالاً** — لو مهمة كسرت شيئاً موجوداً (المصحف، البحث، دليل الصلاة) أصلحه قبل الـ commit.
- **البحث الحالي (searchOverlay):** نتائجه تستدعي `setActiveCategory` — بعد Task 6 ستفتح البطاقات، وهذا السلوك المطلوب. تأكد فقط أنها لا ترمي خطأ.
