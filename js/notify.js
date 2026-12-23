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

  const supported = () => 'Notification' in window && 'serviceWorker' in navigator;
  const isOn = () => supported() && prefs().enabled && Notification.permission === 'granted';

  // زر الإعدادات: تشغيل/إيقاف
  async function toggle() {
    if (!supported()) return false;
    const p = prefs();
    p.asked = true;
    p.enabled = isOn() ? false : (await Notification.requestPermission()) === 'granted';
    save(p);
    schedule();
    return p.enabled;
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

  return { maybeAsk, schedule, supported, isOn, toggle };
})();
