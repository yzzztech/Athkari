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
