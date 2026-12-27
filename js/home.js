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
    renderInstall();
    renderNotifyOffer();
  }

  // عرض التفعيل مرة واحدة حتى يفعّل أو يخفيه — الإذن لا يُطلب إلا بضغطة
  function renderNotifyOffer() {
    const box = el('notifyCard');
    if (!Notify.shouldOffer()) { box.innerHTML = ''; return; }
    box.innerHTML = `
      <div class="info-card">
        <strong>فعّل التنبيهات</strong>
        <p>أوقات الصلاة والأذكار وورد القرآن، تصلك والتطبيق مغلق. يُحفظ لذلك موقعك التقريبي على خادم التطبيق.</p>
        <button class="primary-btn" id="notifyOnBtn">تفعيل</button>
        <button class="ghost-btn" id="notifyHideBtn">ليس الآن</button>
      </div>`;
    el('notifyOnBtn').addEventListener('click', () => enableNotifications(renderNotifyOffer));
    el('notifyHideBtn').addEventListener('click', () => { Notify.hideOffer(); renderNotifyOffer(); });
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
    const days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const mark = { complete: '✓', partial: '½', none: '' };
    const label = { complete: 'اكتمل الصباح والمساء', partial: 'اكتمل أحدهما', none: 'لم يكتمل' };
    const today = StreakStore.todayStr();
    el('homeWeek').innerHTML = StreakStore.week().map(d => {
      const [y, m, dd] = d.date.split('-').map(Number);
      const dayName = days[new Date(y, m - 1, dd).getDay()];
      return `<div class="week-day ${d.date === today ? 'today' : ''}" role="img" aria-label="${dayName}: ${label[d.status]}">
        <span class="week-dot ${d.status}">${mark[d.status]}</span><span>${dayName}</span></div>`;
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
    const prog = Cards.progress(cat);
    el('suggestCard').innerHTML = `
      <div class="suggest-label">${REASON_TEXT[sug.reason] || 'وردك القادم'}</div>
      <div class="suggest-title">${cat.icon} ${escapeHTML(cat.name)}</div>
      ${prog ? `<div class="suggest-label">أنجزت ${prog} من ${cat.azkar.length}</div>` : ''}
      <button class="primary-btn suggest-btn" data-cat="${cat.id}">${prog ? 'تابع' : 'ابدأ الآن'}</button>`;
    el('suggestCard').querySelector('.suggest-btn')
      .addEventListener('click', e => Cards.open(e.target.dataset.cat));
  }

  // الرئيسية للورد اليومي فقط — بقية الفئات في تبويب «الأذكار»
  function renderGrid() {
    el('homeGrid').innerHTML = CATEGORY_GROUPS[0].ids.map(categoryTile).join('');
    bindTiles(el('homeGrid'));
  }

  function renderLocation() {
    const loc = PrayerTimes.getLocation();
    if (loc) {
      el('homeLocation').innerHTML = `📍 ${escapeHTML(loc.label || '')} · <button class="link-btn" id="changeLocBtn">تغيير</button>`;
      el('homeLocation').querySelector('#changeLocBtn').addEventListener('click', askCity);
    } else {
      el('homeLocation').innerHTML = `
        <div class="info-card">
          <strong>أوقات الصلاة في مدينتك</strong>
          <p>نحتاج موقعك التقريبي لعرضها واقتراح الذكر المناسب لوقته</p>
          <button class="primary-btn" id="useGeoBtn">استخدم موقعي</button>
          <button class="ghost-btn" id="pickCityBtn">اختر مدينة</button>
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
    Notify.sync();
  }

  return { show, render, refreshTimes, askCity };
})();

// الرجوع من البطاقات → تبويب الرئيسية محدثاً
window.onCardsClosed = () => { Home.show(); updateStreakDisplay(); };

// ─── التثبيت ───
// بطاقة في الرئيسية تبقى حتى يثبّت المستخدم أو يخفيها (Android: زر مباشر، iOS: إرشاد)
window.deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  window.deferredInstallPrompt = e;
  renderInstall();
});
window.addEventListener('appinstalled', () => { window.deferredInstallPrompt = null; renderInstall(); });

function renderInstall() {
  const box = document.getElementById('installCard');
  if (!box) return;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  let hidden = false;
  try { hidden = localStorage.getItem('athkari_install_hidden') === '1'; } catch (e) {}
  if (standalone || hidden || !(isIOS || window.deferredInstallPrompt)) { box.innerHTML = ''; return; }
  box.innerHTML = `
    <div class="info-card">
      <strong>ثبّت أذكاري على جهازك</strong>
      <p>${window.deferredInstallPrompt ? 'يفتح كتطبيق ويعمل بدون إنترنت.' : 'اضغط زر المشاركة في المتصفح ثم «إضافة إلى الشاشة الرئيسية».'}</p>
      ${window.deferredInstallPrompt ? '<button class="primary-btn" id="installBtn">تثبيت</button>' : ''}
      <button class="ghost-btn" id="installHideBtn">إخفاء</button>
    </div>`;
  const btn = document.getElementById('installBtn');
  if (btn) btn.addEventListener('click', async () => {
    window.deferredInstallPrompt.prompt();
    await window.deferredInstallPrompt.userChoice;
    window.deferredInstallPrompt = null;
    renderInstall();
  });
  document.getElementById('installHideBtn').addEventListener('click', () => {
    try { localStorage.setItem('athkari_install_hidden', '1'); } catch (e) {}
    box.innerHTML = '';
  });
}
