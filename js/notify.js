/* ═══════════════════════════════════════
   أذكاري — التنبيهات (Web Push)
   الخادم (worker/) يحسب الأوقات ويرسل في وقتها، فتصل والتطبيق مغلق.
   ═══════════════════════════════════════ */

const Notify = (() => {
  const KEY = 'athkari_push_v1';
  const API = '/api/push/';
  const VAPID = 'BOzOu4U-fxU5EEPQnnBiSb2EX3YKR77K6neiXT2LR9kd0ITI7C8Xw52NxcW4xIzRzlPh7UPBwTkXPsqyFw2S2Oo';
  const KINDS = {
    prayer: 'أوقات الصلاة',
    azkar: 'أذكار الصباح والمساء',
    quran: 'ورد القرآن (بعد المغرب)',
    sleep: 'أذكار النوم (بعد العشاء)',
  };

  function load() {
    const d = { enabled: false, kinds: Object.keys(KINDS), hidden: false, sent: '', sentAt: 0 };
    try { return { ...d, ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) { return d; }
  }
  function save(change) {
    const p = { ...load(), ...change };
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {}
    return p;
  }

  // على الآيفون لا يوجد PushManager إلا داخل التطبيق المضاف للشاشة الرئيسية
  const supported = () => 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
  const isOn = () => supported() && load().enabled && Notification.permission === 'granted';
  const has = kind => load().kinds.includes(kind);
  const shouldOffer = () => supported() && !isOn() && !load().hidden && Notification.permission !== 'denied' && !!PrayerTimes.getLocation();

  async function post(path, body) {
    const res = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error('push ' + res.status);
  }

  async function subscription() {
    const reg = await navigator.serviceWorker.ready;
    return (await reg.pushManager.getSubscription()) ||
      reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: Uint8Array.from(atob(VAPID.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)),
      });
  }

  // يبلّغ الخادم بالموقع والتفضيلات عند تغيّرها، ومرة كل يوم احتياطاً
  async function sync() {
    if (!isOn()) return;
    const p = load(), loc = PrayerTimes.getLocation();
    if (!loc) return;
    const sub = await subscription();
    const body = { subscription: sub.toJSON(), lat: loc.lat, lon: loc.lon, prefs: p.kinds };
    const sig = JSON.stringify([sub.endpoint, loc.lat, loc.lon, p.kinds]);
    if (p.sent === sig && Date.now() - p.sentAt < 86400000) return;
    await post('subscribe', body);
    save({ sent: sig, sentAt: Date.now() });
  }

  /** يُستدعى من ضغطة زر مباشرة (شرط iOS). يعيد: 'on' | 'denied' | 'location' | 'error' */
  async function enable() {
    if (!PrayerTimes.getLocation()) return 'location';
    if ((await Notification.requestPermission()) !== 'granted') return 'denied';
    save({ enabled: true, sent: '' });
    try { await sync(); return 'on'; }
    catch (e) { save({ enabled: false }); return 'error'; }
  }

  async function disable() {
    save({ enabled: false, hidden: true, sent: '' });
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (!sub) return;
      await post('unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); // إن فشل، يحذفه الخادم عند أول إرسال مرفوض
      await sub.unsubscribe();
    } catch (e) {}
  }

  async function toggleKind(kind) {
    const before = load().kinds;
    const kinds = Object.keys(KINDS).filter(k => (k === kind) !== before.includes(k));
    if (!kinds.length) return disable();
    save({ kinds });
    try { await sync(); return true; } catch (e) { save({ kinds: before }); return false; }
  }

  async function test() {
    await sync();
    await post('test', { endpoint: (await subscription()).endpoint });
  }

  return { KINDS, supported, isOn, has, shouldOffer, enable, disable, toggleKind, test,
    sync: () => sync().catch(() => {}), hideOffer: () => save({ hidden: true }) };
})();
