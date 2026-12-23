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
      // بعد العشاء، ويمتد بعد منتصف الليل حتى الفجر
      if ((nowMin >= t.isha || nowMin < t.fajr) && !has('sleep')) {
        return { catId: 'sleep', reason: 'night' };
      }
    } else {
      // بدون أوقات صلاة: ساعة الجهاز فقط — التطبيق لا يتعطل أبداً
      if ((nowMin >= 21 * 60 || nowMin < 4 * 60) && !has('sleep')) return { catId: 'sleep', reason: 'clock' };
      if (nowMin >= 4 * 60 && nowMin < 11 * 60 && !has('morning')) return { catId: 'morning', reason: 'clock' };
      if (nowMin >= 15 * 60 && nowMin < 19 * 60 && !has('evening')) return { catId: 'evening', reason: 'clock' };
    }
    // الافتراضي: أقرب ورد أساسي ناقص
    if (!has('morning')) return { catId: 'morning', reason: 'catchup' };
    if (!has('evening')) return { catId: 'evening', reason: 'catchup' };
    return { catId: null, reason: 'done' };
  },

  // آخر صلاة دخل وقتها (قبل الفجر = عشاء الليلة الماضية)
  currentPrayer(nowMin, timings) {
    if (!timings) return null;
    let cur = 'isha';
    for (const k of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) if (nowMin >= timings[k]) cur = k;
    return cur;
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
