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
    try { localStorage.setItem(LOC_KEY, JSON.stringify(loc)); } catch (e) {}
    try { localStorage.removeItem(CACHE_KEY); } catch (e) {} // موقع جديد = كاش قديم باطل
  }

  function requestGeolocation() {
    return new Promise(resolve => {
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        pos => {
          // منزلتان عشريتان (~1 كم): تكفي لأوقات الصلاة ولا تكشف الموقع الدقيق
          const loc = { lat: +pos.coords.latitude.toFixed(2), lon: +pos.coords.longitude.toFixed(2), label: 'موقعي الحالي' };
          setLocation(loc);
          resolve(loc);
        },
        () => resolve(null),
        { timeout: 8000, maximumAge: 3600000 }
      );
    });
  }

  function toMinutes(hhmm) {
    // Aladhan قد يرجع "04:12 (+03)" — نلتقط الرقمين الأولين فقط
    const m = hhmm.match(/^(\d{1,2}):(\d{2})/);
    return m ? (+m[1]) * 60 + +m[2] : 0;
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
      const day = await fetchDay(tm, loc);
      // الموقع تغيّر أثناء الجلب → الكاش القديم باطل، لا نكتب
      const cur = getLocation();
      if (!cur || cur.lat !== loc.lat || cur.lon !== loc.lon) return;
      cache[k] = day;
      writeCache(cache);
    } catch (e) {}
  }

  return { CITIES, getLocation, setLocation, requestGeolocation, getToday, toMinutes };
})();
