// أوقات الصلاة بتقويم أم القرى — نفس نتائج Aladhan (method=4) التي يعرضها التطبيق.
// تُحسب هنا محلياً حتى لا يُرسل موقع المشتركين إلى طرف ثالث.
const R = Math.PI / 180;
const sin = d => Math.sin(d * R), cos = d => Math.cos(d * R), tan = d => Math.tan(d * R);
const fix = (a, m) => ((a % m) + m) % m;

function sun(jd) {
  const D = jd - 2451545;
  const g = fix(357.529 + 0.98560028 * D, 360), q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * sin(g) + 0.020 * sin(2 * g), 360), e = 23.439 - 0.00000036 * D;
  const ra = fix(Math.atan2(cos(e) * sin(L), cos(L)) / R / 15, 24);
  let eqt = q / 15 - ra;
  if (eqt > 12) eqt -= 24; else if (eqt < -12) eqt += 24;
  return { decl: Math.asin(sin(e) * sin(L)) / R, eqt };
}

const hijriMonth = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { month: 'numeric', timeZone: 'UTC' });
const isRamadan = ms => parseInt(hijriMonth.format(new Date(ms)), 10) === 9;

/** أوقات يوم (منتصف ليل UTC بالمللي ثانية) → دقائق منذ epoch، أو null عند تعذّر الحساب قرب القطبين */
export function prayerTimes(dayMs, lat, lon) {
  const jd = dayMs / 86400000 + 2440587.5 - lon / 360;
  const noon = h => 12 - sun(jd + h / 24).eqt;
  const at = (angle, h, dir) => {
    const { decl } = sun(jd + h / 24);
    const c = (-sin(angle) - sin(decl) * sin(lat)) / (cos(decl) * cos(lat));
    return noon(h) + dir * (Math.acos(c) / R / 15); // NaN إن لم تبلغ الشمس الزاوية
  };
  const sunrise = at(0.833, 6, -1), maghrib = at(0.833, 18, 1);
  if (Number.isNaN(sunrise) || Number.isNaN(maghrib)) return null;
  const { decl } = sun(jd + 13 / 24);
  const asr = at(-Math.atan(1 / (1 + tan(Math.abs(lat - decl)))) / R, 13, 1);
  // العروض العليا: الفجر لا يسبق جزءاً من الليل بنسبة الزاوية (angle-based)
  const cap = (24 - (maghrib - sunrise)) * 18.5 / 60;
  let fajr = at(18.5, 5, -1);
  if (Number.isNaN(fajr) || sunrise - fajr > cap) fajr = sunrise - cap;
  const isha = maghrib + (isRamadan(dayMs) ? 2 : 1.5);
  const out = {};
  for (const [k, h] of Object.entries({ fajr, dhuhr: noon(12), asr, maghrib, isha })) {
    out[k] = Math.round(dayMs / 60000 + (h - lon / 15) * 60);
  }
  return out;
}

const NAMES = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
const REMINDERS = [
  // [النوع، الصلاة المرجعية، بعدها بدقائق، الفئة في التنبيهات]
  ['morning', 'fajr', 20, 'azkar'],
  ['evening', 'asr', 20, 'azkar'],
  ['quran', 'maghrib', 30, 'quran'],
  ['sleep', 'isha', 120, 'sleep'],
];
export const PREFS = ['prayer', 'azkar', 'quran', 'sleep'];

/** أول تنبيه بعد الدقيقة `after` حسب التفضيلات: { at, kind } أو null */
export function nextEvent(after, lat, lon, prefs) {
  const today = Math.floor(after / 1440) * 86400000;
  let best = null;
  const add = (at, kind) => { if (at > after && (!best || at < best.at)) best = { at, kind }; };
  for (let d = -1; d <= 2; d++) {
    const day = today + d * 86400000;
    const t = prayerTimes(day, lat, lon);
    if (!t) continue;
    if (prefs.includes('prayer')) {
      for (const k in NAMES) add(t[k], k === 'dhuhr' && new Date(day).getUTCDay() === 5 ? 'jumuah' : k);
    }
    for (const [kind, base, plus, pref] of REMINDERS) if (prefs.includes(pref)) add(t[base] + plus, kind);
  }
  return best;
}

/** نص الإشعار؛ open: القسم الذي يفتحه الضغط عليه */
export function message(kind) {
  if (NAMES[kind]) return { title: `حان وقت صلاة ${NAMES[kind]}`, body: 'حيّ على الصلاة، حيّ على الفلاح', tag: 'prayer', open: '' };
  return {
    jumuah: { title: 'حان وقت صلاة الجمعة', body: 'أكثر من الصلاة على النبي ﷺ في هذا اليوم', tag: 'prayer', open: '' },
    morning: { title: 'أذكار الصباح', body: 'ابدأ يومك بذكر الله', tag: 'azkar', open: 'morning' },
    evening: { title: 'أذكار المساء', body: 'حصّن مساءك بذكر الله', tag: 'azkar', open: 'evening' },
    quran: { title: 'ورد القرآن', body: 'تابع القراءة من حيث توقفت', tag: 'quran', open: 'quran' },
    sleep: { title: 'أذكار النوم', body: 'اختم يومك بذكر الله', tag: 'azkar', open: 'sleep' },
    test: { title: 'التنبيهات تعمل', body: 'ستصلك في أوقاتها والتطبيق مغلق', tag: 'test', open: '' },
  }[kind];
}
