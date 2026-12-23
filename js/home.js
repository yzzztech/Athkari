/* ═══════════════════════════════════════
   أذكاري — الشاشة الرئيسية الذكية
   اقتراح واحد كبير حسب الوقت + streak + شبكة الفئات
   ═══════════════════════════════════════ */

let PT_TODAY = null; // {timings, hijri} — تقرأه بقية الوحدات

const Home = (() => {
  let loadedDay = null; // اليوم الذي حُمّلت أوقاته — لتحديثها إن بقي التطبيق مفتوحاً

  const REASON_TEXT = {
    after_fajr: 'صلّيت الفجر؟ أتمم أذكارك',   after_dhuhr: 'صلّيت الظهر؟ أتمم أذكارك',
    after_asr: 'صلّيت العصر؟ أتمم أذكارك',    after_maghrib: 'صلّيت المغرب؟ أتمم أذكارك',
    after_isha: 'صلّيت العشاء؟ أتمم أذكارك',  dawn: 'صباح جديد ببركة الذكر',
    evening: 'حصّن مساءك',                     night: 'اختم يومك بذكر',
    clock: 'وردك القادم',                      catchup: 'وردك الناقص اليوم',
  };

  function el(id) { return document.getElementById(id); }

  // شريط التبويبات هو المتحكم: التبويب home يرسم الهيكل (renderHomeTab) ثم يستدعي render()
  function show() { navigateTo('home'); }

  function render() {
    if (!el('suggestCard')) return; // لسنا في تبويب الرئيسية الآن
    renderHijri();
    renderWeek();
    renderSuggestion();
    renderPTimes();
    renderGrid();
    renderLocation();
  }

  // "4:12 ص" من دقائق منتصف الليل
  function fmt12(min) {
    const h = Math.floor(min / 60), m = min % 60;
    const suffix = h < 12 ? 'ص' : 'م';
    let h12 = h % 12; if (h12 === 0) h12 = 12;
    return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
  }

  // شريط أوقات الأذان + العدّاد التنازلي للأذان القادم
  function renderPTimes() {
    const bar = el('ptimesBar');
    if (!bar) return;
    const t = PT_TODAY ? PT_TODAY.timings : null;
    if (!t) { bar.innerHTML = ''; return; }
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const next = Smart.nextPrayer(nowMin, t);
    const NAMES = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
    const remain = next.minutes >= 60
      ? `${Math.floor(next.minutes / 60)} س ${next.minutes % 60} د`
      : `${next.minutes} دقيقة`;
    bar.innerHTML = `
      <div class="ptimes-countdown">🕌 أذان ${next.name} بعد <strong>${remain}</strong></div>
      <div class="ptimes-row">
        ${['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].map(k => `
          <div class="ptime ${k === next.key ? 'next' : ''}">
            <span class="ptime-name">${NAMES[k]}</span>
            <span class="ptime-time">${fmt12(t[k])}</span>
          </div>`).join('')}
      </div>`;
  }

  // العدّاد يتحدث وحده ما دام تبويب الرئيسية ظاهراً
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (loadedDay !== new Date().toDateString()) { refreshTimes(); return; } // دخل يوم جديد
    if (resetPrayerProgress()) render(); // دخل وقت صلاة → أذكار ما بعدها من جديد
    else if (el('ptimesBar')) renderPTimes();
  }, 30000);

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
    // معلومة الأذان القادم صارت في شريط الأوقات (renderPTimes) — لا تكرار هنا

    if (!sug.catId) {
      el('suggestCard').innerHTML = `
        <div class="suggest-done">✨ أتممت ورد يومك — تقبّل الله</div>`;
      return;
    }
    const cat = AZKAR_DATA.categories.find(c => c.id === sug.catId);
    el('suggestCard').innerHTML = `
      <div class="suggest-label">${REASON_TEXT[sug.reason] || 'وردك القادم'}</div>
      <div class="suggest-title">${cat.icon} ${escapeHTML(cat.name)}</div>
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
        else navigateTo(btn.dataset.cat); // quran | prayer → تبويباتها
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
    loadedDay = new Date().toDateString();
    PT_TODAY = await PrayerTimes.getToday();
    resetDailyProgress(); // الفجر الحقيقي متاح الآن — أعد التحقق من حدود اليوم
    resetPrayerProgress();
    render();
    if (typeof Notify !== 'undefined') Notify.schedule();
  }

  return { show, render, refreshTimes };
})();

// الرجوع من البطاقات → تبويب الرئيسية محدثاً
window.onCardsClosed = () => { Home.show(); updateStreakDisplay(); };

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
