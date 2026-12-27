/* ═══════════════════════════════════════
   أذكاري — App Logic v3 (Native Mobile)
   ═══════════════════════════════════════ */

const STORAGE_KEY = 'athkari_state';
const STREAK_KEY = 'athkari_streak';
const QURAN_POS_KEY = 'athkari_quran_pos';
const QURAN_BOOKMARKS_KEY = 'athkari_quran_bookmarks';
const QURAN_API = 'https://api.alquran.cloud/v1';
const SURAH_API = 'https://dev.surahapp.com/api/v1';
const EERAB_ENABLED = false; // خدمة الإعراب ترجع 500 لكل الكلمات — يُعاد التبويب حين تعود

// ─── State ──────────────────────────────
const state = {
  activeTab: 'home',        // 'home' | 'azkar' | 'quran' | 'prayer' | 'more'
  theme: 'light',
  completed: {},
  counters: {},
  quranPos: null,
  quranBookmarks: [],
  quranSearch: '',
  quranView: 'list',        // 'list' | 'reading' | 'bookmarks'
  quranActiveTab: 'reading' // reading|tafsir|eerab
};

let quranSurahs = null;
let currentSurah = null;

// ─── Init ────────────────────────────────
function init() {
  loadState();
  loadFontScale();
  StreakStore.load();
  resetDailyProgress();
  loadQuranBookmarks();
  applyTheme();
  setupEventListeners();
  setupSearch();
  Cards.init();
  navigateTo('home');
  updateStreakDisplay();
  Home.refreshTimes(); // أوقات الصلاة بالخلفية ثم يعاد الرسم

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js');
    navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.open) openFromNotification(e.data.open); });
  }
  const target = new URLSearchParams(location.search).get('open');
  if (target) {
    history.replaceState(null, '', location.pathname);
    openFromNotification(target);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      resetDailyProgress();
      Home.refreshTimes(); // قد يكون يوماً جديداً — يعيد الرسم والجدولة
      updateStreakDisplay();
    }
  });
}

// ─── Persistence ─────────────────────────
function systemTheme() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function loadState() {
  state.theme = systemTheme(); // أول زيارة: نتبع مظهر الجهاز
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      state.theme = saved.theme || systemTheme();
      state.completed = saved.completed || {};
      state.counters = saved.counters || {};
      state.quranPos = saved.quranPos || null;
    }
  } catch(e) {}
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      theme: state.theme,
      completed: state.completed,
      counters: state.counters,
      quranPos: state.quranPos,
    }));
  } catch(e) {}
}

function loadQuranBookmarks() {
  try {
    const raw = localStorage.getItem(QURAN_BOOKMARKS_KEY);
    if (raw) state.quranBookmarks = JSON.parse(raw);
  } catch(e) { state.quranBookmarks = []; }
}

function saveQuranBookmarks() {
  localStorage.setItem(QURAN_BOOKMARKS_KEY, JSON.stringify(state.quranBookmarks));
}

// ─── Streak Display ──────────────────────
// يقرأ من StreakStore (فجر→فجر، صباح+مساء = يوم كامل)
function updateStreakDisplay() {
  const el = document.getElementById('streakDisplay');
  if (!el) return;
  const n = StreakStore.current();
  if (n > 0) {
    el.innerHTML = `🔥 ${n}`;
    el.classList.add('visible');
  } else {
    el.classList.remove('visible');
  }
}

// اكتمال فئة من محرك البطاقات → حدّث الشعلة
window.onCategoryCompleted = () => updateStreakDisplay();

// ─── تصفير التقدم اليومي عند بداية يوم جديد (فجر) ─────
// التقدم يُصفّر مع بداية نافذة اليوم الجديدة (الفجر) — بدونه كل الأذكار تظهر مكتملة غداً
function resetDailyProgress() {
  const today = StreakStore.todayStr();
  let last = null;
  try { last = localStorage.getItem('athkari_progress_day'); } catch (e) {}
  if (last && last >= today) return;
  AZKAR_DATA.categories.forEach(c => (c.azkar || []).forEach(z => {
    const key = `${c.id}-${z.id}`;
    delete state.completed[key];
    delete state.counters[key];
  }));
  saveState();
  try { localStorage.setItem('athkari_progress_day', today); } catch (e) {}
}

// أذكار ما بعد الصلاة تُقال خمس مرات في اليوم: تُصفّر مع دخول وقت كل صلاة
function resetPrayerProgress() {
  if (!PT_TODAY || document.getElementById('cardsScreen').classList.contains('open')) return false;
  const now = new Date();
  const slot = StreakStore.todayStr() + ':' +
    Smart.currentPrayer(now.getHours() * 60 + now.getMinutes(), PT_TODAY.timings);
  let last = null;
  try { last = localStorage.getItem('athkari_prayer_slot'); } catch (e) {}
  if (last === slot) return false;
  try { localStorage.setItem('athkari_prayer_slot', slot); } catch (e) { return false; }
  if (!last) return false; // أول تشغيل — لا نمسح تقدماً قائماً
  AZKAR_DATA.categories.find(c => c.id === 'after_prayer').azkar.forEach(z => {
    delete state.completed[`after_prayer-${z.id}`];
    delete state.counters[`after_prayer-${z.id}`];
  });
  saveState();
  return true;
}

// ─── Theme ───────────────────────────────
function applyTheme() {
  document.documentElement.setAttribute('data-theme', state.theme);
  document.querySelector('meta[name="theme-color"]').content = state.theme === 'dark' ? '#1c1c1e' : '#0D9488';
}

function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  applyTheme();
  saveState();
}

// ─── فئات الأذكار ─────────────────────────
const CATEGORY_GROUPS = [
  { title: 'الورد اليومي', ids: ['morning', 'evening', 'after_prayer', 'sleep', 'wakeup', 'tasbeeh'] },
  { title: 'ذكر في كل وقت', ids: ['estighfar', 'salah_nabi'] },
  { title: 'الصلاة والطهارة', ids: ['wudu', 'mosque'] },
  { title: 'البيت والحياة اليومية', ids: ['home', 'eating', 'dressing', 'bathroom', 'sneeze', 'anger'] },
  { title: 'أحوال ومناسبات', ids: ['travel', 'weather', 'sickness', 'graveyard'] },
];

function categoryTile(id) {
  const c = AZKAR_DATA.categories.find(x => x.id === id);
  const n = Cards.progress(c), total = c.azkar.length;
  return `
    <button class="grid-item ${n === total ? 'done' : ''}" data-cat="${c.id}">
      <span class="grid-icon" aria-hidden="true">${c.icon}</span><span>${escapeHTML(c.name)}</span>
      <span class="grid-sub">${n === total ? '✓ تم' : n ? `${n} من ${total}` : ''}</span>
    </button>`;
}

function bindTiles(root) {
  root.querySelectorAll('.grid-item').forEach(btn => {
    btn.addEventListener('click', () => { haptic(); Cards.open(btn.dataset.cat); });
    hapticButton(btn);
  });
}

// ─── حجم الخط (للأذكار والمصحف) ───────────
let fontScale = 1;
function applyFontScale(v) {
  fontScale = Math.min(1.6, Math.max(0.8, Math.round(v * 10) / 10));
  document.documentElement.style.setProperty('--reading-scale', fontScale);
  try { localStorage.setItem('athkari_font_scale', fontScale); } catch (e) {}
}
function loadFontScale() {
  let v = NaN;
  try { v = parseFloat(localStorage.getItem('athkari_font_scale')); } catch (e) {}
  applyFontScale(v || 1);
}
function changeFont(step) { applyFontScale(fontScale + step * 0.1); }

function countNoun(n, one, few, many) { // ٣–١٠ جمع، وما فوقها مفرد منصوب
  const r = n % 100;
  return `${n} ${r >= 3 && r <= 10 ? few : r > 10 ? many : one}`;
}

// ─── Navigation ──────────────────────────
function navigateTo(tab) {
  state.activeTab = tab;
  state.quranView = 'list'; // reset quran view

  // Update tab bar
  document.querySelectorAll('.tab-bar-item').forEach(item => {
    item.classList.toggle('active', item.dataset.tab === tab);
    item.toggleAttribute('aria-current', item.dataset.tab === tab);
  });

  // Update header & sub-header
  const subHeader = document.getElementById('subHeader');
  const headerTitle = document.getElementById('headerTitle');
  const backBtn = document.getElementById('backBtn');

  subHeader.style.display = 'none';
  backBtn.onclick = null;

  switch (tab) {
    case 'home':
      headerTitle.textContent = 'أذكاري';
      renderHomeTab();
      break;
    case 'azkar':
      headerTitle.textContent = 'الأذكار';
      renderAzkarTab();
      break;
    case 'quran':
      headerTitle.textContent = 'المصحف';
      renderQuranTab();
      break;
    case 'prayer':
      headerTitle.textContent = 'الصلاة';
      renderPrayerTab();
      break;
    case 'more':
      headerTitle.textContent = 'المزيد';
      renderMoreTab();
      break;
  }

  // Scroll main content to top
  document.getElementById('mainContent').scrollTop = 0;
}

// ─── Sub-header back navigation ──────────
let currentBackFn = null; // آخر دالة رجوع للعرض المفتوح — يستدعيها زر النظام (popstate)

function showSubHeader(title, backFn) {
  const subHeader = document.getElementById('subHeader');
  subHeader.style.display = 'flex';
  document.getElementById('subHeaderTitle').textContent = title;
  const doBack = () => {
    if (state.activeTab === 'quran') {
      state.quranView = 'list';
      renderQuranTab();
    }
    backFn();
  };
  currentBackFn = doBack;
  // زر رجوع النظام (Android) يرجع خطوة بدل إغلاق التطبيق
  if (!(history.state && history.state.athkari === 'sub')) {
    history.pushState({ athkari: 'sub' }, '');
  }
  const backBtn = document.getElementById('backBtn');
  backBtn.onclick = () => {
    if (history.state && history.state.athkari === 'sub') { history.back(); return; }
    doBack();
  };
}

function hideSubHeader() {
  document.getElementById('subHeader').style.display = 'none';
  currentBackFn = null;
}

// معالج واحد لزر رجوع النظام: البطاقات أولاً ثم العروض الفرعية
window.addEventListener('popstate', () => {
  const cardsOpen = document.getElementById('cardsScreen').classList.contains('open');
  if (cardsOpen) { Cards.forceClose(); return; }
  const sh = document.getElementById('subHeader');
  if (sh && sh.style.display !== 'none' && currentBackFn) {
    const fn = currentBackFn;
    currentBackFn = null;
    fn();
  }
});

// ═══════════════════════════════════════════
//  HOME TAB (v3 — الشاشة الرئيسية الذكية)
// ═══════════════════════════════════════════

function renderHomeTab() {
  const main = document.getElementById('mainContent');
  hideSubHeader();
  main.innerHTML = `
    <div class="home-screen">
      <div class="home-hijri" id="homeHijri"></div>
      <div class="suggest-card" id="suggestCard"></div>
      <div class="ptimes" id="ptimesBar"></div>
      <div class="home-location" id="homeLocation"></div>
      <h2 class="section-title">الورد اليومي</h2>
      <div class="home-grid" id="homeGrid"></div>
      <button class="ghost-btn home-all" onclick="navigateTo('azkar')">كل الأذكار ←</button>
      <h2 class="section-title">أسبوعك</h2>
      <div class="home-week" id="homeWeek"></div>
      <div id="notifyCard"></div>
      <div id="installCard"></div>
    </div>
  `;
  Home.render();
}

// ═══════════════════════════════════════════
//  AZKAR TAB — شبكة الفئات → محرك البطاقات
//  (عرض القائمة القديم أُلغي: فتح أي فئة = بطاقات ملء الشاشة)
// ═══════════════════════════════════════════

function renderAzkarTab() {
  const main = document.getElementById('mainContent');
  hideSubHeader();
  main.innerHTML = '<div class="home-screen">' + CATEGORY_GROUPS.map(g => `
    <h2 class="section-title">${g.title}</h2>
    <div class="home-grid">${g.ids.map(categoryTile).join('')}</div>`).join('') + '</div>';
  bindTiles(main);
}

// ═══════════════════════════════════════════
//  QURAN TAB
// ═══════════════════════════════════════════

async function renderQuranTab() {
  const main = document.getElementById('mainContent');
  hideSubHeader();

  if (state.quranView === 'bookmarks') { showBookmarks(); return; }
  if (state.quranView === 'reading' && currentSurah) {
    // Already in reading view — re-render
    await openSurah(currentSurah);
    return;
  }

  // Default: surah list
  state.quranView = 'list';
  main.innerHTML = `
    <div class="quran-container">
      ${quranSurahs ? `
      <div class="quran-search">
        <div class="quran-search-wrap">
                    <input type="text" class="quran-search-input" id="quranSearchInput"
                 placeholder="ابحث باسم السورة أو رقمها" aria-label="ابحث عن سورة"
                 autocomplete="off" value="${state.quranSearch || ''}">
          <button class="quran-search-clear ${state.quranSearch ? 'visible' : ''}" id="quranSearchClear">✕</button>
        </div>
      </div>
      ` : ''}
      <div class="quran-nav-bar">
        <div class="quran-nav-left">
          ${state.quranPos ? `
            <button class="quran-resume-btn" onclick="resumeQuran()">
              تابع القراءة: ${getSurahName(state.quranPos.surah)}، آية ${state.quranPos.ayah}
            </button>
          ` : ''}
        </div>
        <button class="quran-bookmarks-btn" onclick="showBookmarks()" title="الإشارات المرجعية">
          الإشارات${state.quranBookmarks.length ? ` (${state.quranBookmarks.length})` : ''}
        </button>
      </div>
      <div id="surahListContainer">
        ${!quranSurahs ? '<div class="quran-loading">⏳ جارِ تحميل المصحف...</div>' : renderSurahList(state.quranSearch)}
      </div>
    </div>
  `;

  // Focus search if there was a query
  if (state.quranSearch) {
    setTimeout(() => {
      const input = document.getElementById('quranSearchInput');
      if (input) input.focus();
    }, 100);
  }

  if (!quranSurahs) {
    try {
      quranSurahs = await fetchQuran('surah');
      if (state.activeTab === 'quran' && state.quranView === 'list') renderQuranTab();
    } catch(e) {
      if (state.activeTab !== 'quran' || state.quranView !== 'list') return;
      main.innerHTML = '<div class="quran-error">❌ تعذّر تحميل المصحف. تأكد من اتصالك بالإنترنت.</div>';
    }
  }
}

function renderSurahList(filter) {
  let surahs = quranSurahs;
  if (filter) {
    const q = normalizeArabic(filter);
    surahs = quranSurahs.filter(s => {
      return normalizeArabic(s.name).includes(q) ||
             s.number.toString().includes(q) ||
             (s.englishName && s.englishName.toLowerCase().includes(filter.toLowerCase()));
    });
  }
  const countText = filter ? `<div class="quran-result-count">${surahs.length} سورة</div>` : '';
  return `
    ${countText}
    <div class="surah-grid">
      ${surahs.length ? surahs.map(s => `
        <button class="surah-card" onclick="openSurah(${s.number})">
          <span class="surah-number">${s.number}</span>
          <div class="surah-info">
            <span class="surah-name">${getSurahName(s.number)}</span>
            <span class="surah-meta">${getSurahType(s.number)} · ${countNoun(s.numberOfAyahs, 'آية', 'آيات', 'آية')}</span>
          </div>
          <span class="surah-arrow" style="color:var(--text-tertiary);font-size:0.75rem" aria-hidden="true">←</span>
        </button>
      `).join('') : '<div class="quran-empty">لا توجد نتائج</div>'}
    </div>
  `;
}

// Remove diacritics for search matching
function normalizeArabic(str) {
  if (!str) return '';
  return str
    .replace(/^سُورَةُ\s*/i, '')             // strip "سورة" prefix from API names
    .replace(/[ًٌٍَُِّْٰـۣۡۢۤۥۦ]/g, '')      // tashkeel + special Quran marks
    .replace(/[أإآٱ]/g, 'ا')                  // alef variants (including alef wasla)
    .replace(/[ىئی]/g, 'ي')                   // yeh variants
    .replace(/ة/g, 'ه')                       // teh marbuta
    .replace(/ؤ/g, 'و')                       // waw with hamza
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u2060]/g, '') // full diacritic + Quranic marks
    .replace(/\s+/g, ' ')                     // collapse spaces
    .trim()
    .toLowerCase();
}

function getSurahName(num) {
  const names = {1:'الفاتحة',2:'البقرة',3:'آل عمران',4:'النساء',5:'المائدة',6:'الأنعام',7:'الأعراف',8:'الأنفال',9:'التوبة',10:'يونس',11:'هود',12:'يوسف',13:'الرعد',14:'إبراهيم',15:'الحجر',16:'النحل',17:'الإسراء',18:'الكهف',19:'مريم',20:'طه',21:'الأنبياء',22:'الحج',23:'المؤمنون',24:'النور',25:'الفرقان',26:'الشعراء',27:'النمل',28:'القصص',29:'العنكبوت',30:'الروم',31:'لقمان',32:'السجدة',33:'الأحزاب',34:'سبأ',35:'فاطر',36:'يس',37:'الصافات',38:'ص',39:'الزمر',40:'غافر',41:'فصلت',42:'الشورى',43:'الزخرف',44:'الدخان',45:'الجاثية',46:'الأحقاف',47:'محمد',48:'الفتح',49:'الحجرات',50:'ق',51:'الذاريات',52:'الطور',53:'النجم',54:'القمر',55:'الرحمن',56:'الواقعة',57:'الحديد',58:'المجادلة',59:'الحشر',60:'الممتحنة',61:'الصف',62:'الجمعة',63:'المنافقون',64:'التغابن',65:'الطلاق',66:'التحريم',67:'الملك',68:'القلم',69:'الحاقة',70:'المعارج',71:'نوح',72:'الجن',73:'المزمل',74:'المدثر',75:'القيامة',76:'الإنسان',77:'المرسلات',78:'النبأ',79:'النازعات',80:'عبس',81:'التكوير',82:'الانفطار',83:'المطففين',84:'الانشقاق',85:'البروج',86:'الطارق',87:'الأعلى',88:'الغاشية',89:'الفجر',90:'البلد',91:'الشمس',92:'الليل',93:'الضحى',94:'الشرح',95:'التين',96:'العلق',97:'القدر',98:'البينة',99:'الزلزلة',100:'العاديات',101:'القارعة',102:'التكاثر',103:'العصر',104:'الهمزة',105:'الفيل',106:'قريش',107:'الماعون',108:'الكوثر',109:'الكافرون',110:'النصر',111:'المسد',112:'الإخلاص',113:'الفلق',114:'الناس'};
  return names[num] || `سورة ${num}`;
}

function getSurahType(num) {
  const madani = [2,3,4,5,8,9,13,19,22,24,33,47,48,49,57,58,59,60,61,62,63,64,65,66,76,98,110];
  return madani.includes(num) ? 'مدنية' : 'مكية';
}

let quranJump = null; // {surah, ayah} — آية مطلوبة بعينها (من الإشارات)

function openAyah(surah, ayah) {
  quranJump = { surah, ayah };
  state.quranActiveTab = 'reading';
  openSurah(surah);
}

// يصل الرد وقد غادر المستخدم السورة أو التبويب → لا نكتب فوق المعروض
function quranViewIs(surahNum, tab) {
  return state.activeTab === 'quran' && state.quranView === 'reading' &&
    currentSurah === surahNum && state.quranActiveTab === tab;
}

async function fetchQuran(path) {
  const res = await fetch(`${QURAN_API}/${path}`);
  if (!res.ok) throw new Error('quran api ' + res.status);
  return (await res.json()).data;
}

// المصدر يدمج البسملة في أول آية من كل سورة — نعرضها منفصلة، فنزيلها من نص الآية
function ayahText(surahNum, ayah) {
  if (ayah.numberInSurah !== 1 || surahNum === 1 || surahNum === 9) return ayah.text;
  const words = ayah.text.replace(/^\uFEFF/, '').trim().split(' ');
  return normalizeArabic(words.slice(0, 4).join(' ')) === 'بسم الله الرحمن الرحيم' && words.length > 4
    ? words.slice(4).join(' ') : ayah.text;
}

async function openSurah(surahNum) {
  state.quranView = 'reading';
  currentSurah = surahNum;
  state.quranActiveTab = state.quranActiveTab || 'reading';

  const main = document.getElementById('mainContent');
  const surah = quranSurahs?.find(s => s.number === surahNum);

  showSubHeader(`سورة ${getSurahName(surahNum)}`, () => {
    state.quranView = 'list';
    renderQuranTab();
  });

  document.getElementById('subHeaderTitle').textContent = `سورة ${getSurahName(surahNum)}`;

  main.innerHTML = `
    <div class="quran-container">
      <div class="quran-reading-header">
        <div class="quran-surah-title">
          <span class="surah-type-badge">${getSurahType(surahNum)}${surah ? ' · ' + countNoun(surah.numberOfAyahs, 'آية', 'آيات', 'آية') : ''}</span>
        </div>
        <div class="quran-font-controls">
          <button class="quran-font-btn" aria-label="تصغير الخط" onclick="changeFont(-1)">أ−</button>
          <button class="quran-font-btn" aria-label="تكبير الخط" onclick="changeFont(1)">أ+</button>
        </div>
      </div>
      <div class="quran-tabs">
        <button class="quran-tab ${state.quranActiveTab === 'reading' ? 'active' : ''}" onclick="switchQuranTab(${surahNum},'reading')">📖 قراءة</button>
        <button class="quran-tab ${state.quranActiveTab === 'tafsir' ? 'active' : ''}" onclick="switchQuranTab(${surahNum},'tafsir')">📚 تفسير</button>
        ${EERAB_ENABLED ? `<button class="quran-tab ${state.quranActiveTab === 'eerab' ? 'active' : ''}" onclick="switchQuranTab(${surahNum},'eerab')">🔤 إعراب</button>` : ''}
      </div>
      <div id="quranTabContent"></div>
    </div>
  `;

  if (state.quranActiveTab === 'reading') await loadReadingTab(surahNum);
  else if (state.quranActiveTab === 'tafsir') await loadTafsirTab(surahNum);
  else if (state.quranActiveTab === 'eerab') await loadEerabTab(surahNum);
}

async function switchQuranTab(surahNum, tab) {
  state.quranActiveTab = tab;
  document.querySelectorAll('.quran-tab').forEach(t => t.classList.remove('active'));
  event?.target?.classList.add('active');
  const content = document.getElementById('quranTabContent');
  if (content) content.innerHTML = '<div class="quran-loading">⏳ جارِ تحميل المحتوى...</div>';

  if (tab === 'reading') await loadReadingTab(surahNum);
  else if (tab === 'tafsir') await loadTafsirTab(surahNum);
  else if (tab === 'eerab') await loadEerabTab(surahNum);
}

async function loadReadingTab(surahNum) {
  const content = document.getElementById('quranTabContent');
  if (!content) return;

  try {
    const surah = await fetchQuran(`surah/${surahNum}`);
    if (!quranViewIs(surahNum, 'reading')) return;

    let html = '<div class="quran-ayahs" id="quranAyahs">';

    // Bismillah for all surahs except Al-Fatihah (where it IS ayah 1)
    if (surahNum !== 1 && surahNum !== 9) {
      html += '<div class="bismillah">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</div>';
    }

    surah.ayahs.forEach(ayah => {
      const isBookmarked = state.quranBookmarks.some(b => b.surah === surahNum && b.ayah === ayah.numberInSurah);
      const isHighlighted = state.quranPos && state.quranPos.surah === surahNum && state.quranPos.ayah === ayah.numberInSurah;
      html += `
        <div class="quran-ayah ${isHighlighted ? 'highlight' : ''}"
             id="ayah-${surahNum}-${ayah.numberInSurah}"
             data-surah="${surahNum}" data-ayah="${ayah.numberInSurah}"
             onclick="tapAyah(event, ${surahNum}, ${ayah.numberInSurah})">
          <div class="ayah-controls">
            <button class="ayah-bookmark ${isBookmarked ? 'bookmarked' : ''}"
                    data-surah="${surahNum}" data-ayah="${ayah.numberInSurah}"
                    title="${isBookmarked ? 'إلغاء الإشارة' : 'إضافة إشارة'}">
              ${isBookmarked ? '🔖' : '🏷️'}
            </button>
            <span class="ayah-number">${ayah.numberInSurah}</span>
          </div>
          <div class="ayah-text">${ayahText(surahNum, ayah)}</div>
        </div>`;
    });
    html += '</div>';
    content.innerHTML = html;

    // Scroll to position
    const goTo = [quranJump, state.quranPos].find(p => p && p.surah === surahNum);
    quranJump = null;
    if (goTo) {
      const target = document.getElementById(`ayah-${surahNum}-${goTo.ayah}`);
      if (target) target.scrollIntoView({ block: 'center' });
    }
  } catch(e) {
    if (!quranViewIs(surahNum, 'reading')) return;
    content.innerHTML = '<div class="quran-error">❌ تعذّر تحميل الآيات.</div>';
  }
}

function cleanApiText(text) {
  return text
    .replace(/¥/g, '')
    .replace(/¬/g, '')
    .replace(/\\r\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// التفسير الميسر: السورة كلها بطلبين. ابن كثير طويل → يُجلب لكل آية عند الطلب
async function loadTafsirTab(surahNum) {
  const content = document.getElementById('quranTabContent');
  if (!content) return;
  content.innerHTML = '<div class="quran-loading">⏳ جارِ تحميل التفسير الميسر...</div>';

  try {
    const [surah, tafsir] = await Promise.all([
      fetchQuran(`surah/${surahNum}`),
      fetchQuran(`surah/${surahNum}/ar.muyassar`),
    ]);
    if (!quranViewIs(surahNum, 'tafsir')) return;
    content.innerHTML = '<div class="quran-ayahs tafsir-view">' + surah.ayahs.map((ayah, i) => {
      const n = ayah.numberInSurah;
      return `
        <div class="quran-ayah tafsir-ayah" id="ayah-${surahNum}-${n}">
          <div class="ayah-controls"><span class="ayah-number">${n}</span></div>
          <div class="ayah-text">${ayahText(surahNum, ayah)}</div>
          <div class="tafsir-content">
            <p>${escapeHTML(tafsir.ayahs[i]?.text)}</p>
            <button class="link-btn" onclick="loadKatheer(this,${surahNum},${n})">تفسير ابن كثير</button>
          </div>
        </div>`;
    }).join('') + '</div>';
  } catch(e) {
    if (!quranViewIs(surahNum, 'tafsir')) return;
    content.innerHTML = '<div class="quran-error">❌ تعذّر تحميل التفسير.</div>';
  }
}

async function loadKatheer(btn, surah, ayah) {
  btn.disabled = true;
  btn.textContent = '⏳';
  try {
    const res = await fetch(`${SURAH_API}/aya/tafsir-katheer/${surah}/${ayah}`);
    if (!res.ok) throw new Error('tafsir api ' + res.status);
    const text = cleanApiText((await res.json()).content || '');
    if (!text) throw new Error('empty');
    const div = document.createElement('div');
    div.innerHTML = '<strong>تفسير ابن كثير</strong>' + renderMD(text);
    btn.replaceWith(div);
  } catch(e) {
    btn.disabled = false;
    btn.textContent = 'تعذّر تحميل ابن كثير — أعد المحاولة';
  }
}

async function loadEerabTab(surahNum) {
  const content = document.getElementById('quranTabContent');
  if (!content) return;
  content.innerHTML = '<div class="quran-loading">⏳ جارِ تحميل الإعراب...</div>';

  try {
    const surah = await fetchQuran(`surah/${surahNum}`);
    if (!quranViewIs(surahNum, 'eerab')) return;

    let html = '<div class="quran-ayahs">';
    for (const ayah of surah.ayahs) {
      const words = ayahText(surahNum, ayah).trim().split(' ');
      html += `<div class="quran-ayah" id="ayah-${surahNum}-${ayah.numberInSurah}">
        <div class="ayah-controls"><span class="ayah-number">${ayah.numberInSurah}</span></div>
        <div class="ayah-text">`;
      words.forEach((word, wi) => {
        html += `<span class="eerab-word" onclick="toggleEerab(this,${surahNum},${ayah.numberInSurah},${wi+1})">${word}<span class="eerab-detail"></span></span>`;
      });
      html += `</div></div>`;
    }
    html += '</div>';
    content.innerHTML = html;
  } catch(e) {
    content.innerHTML = '<div class="quran-error">❌ تعذّر تحميل الإعراب.</div>';
  }
}

async function toggleEerab(el, surah, ayah, wordNum) {
  const detail = el.querySelector('.eerab-detail');
  if (el.classList.contains('active')) {
    el.classList.remove('active');
    detail.textContent = '';
    return;
  }

  document.querySelectorAll('.eerab-word.active').forEach(w => w.classList.remove('active'));

  if (detail.textContent) {
    el.classList.add('active');
    return;
  }

  detail.textContent = '⏳';
  el.classList.add('active');

  try {
    const res = await fetch(`${SURAH_API}/word/irab/${surah}/${ayah}/${wordNum}`);
    if (!res.ok) throw new Error('irab api ' + res.status); // الخادم يرجع 500 بـ JSON خطأ — لا نعرضه خاماً
    const data = await res.json();
    const irabText = typeof data === 'string' ? data : (data.content || data.irab || '');
    detail.textContent = irabText.replace(/[¥¬]/g, '').trim() || 'لا يوجد إعراب لهذه الكلمة';
  } catch(e) {
    detail.textContent = 'خدمة الإعراب متوقفة مؤقتاً عند المزوّد — جرّب لاحقاً 🙏';
  }
}

// ─── Quran Bookmarks ─────────────────────
function toggleBookmark(surah, ayah) {
  const idx = state.quranBookmarks.findIndex(b => b.surah === surah && b.ayah === ayah);
  if (idx >= 0) {
    state.quranBookmarks.splice(idx, 1);
    showToast('تم إلغاء الإشارة المرجعية');
  } else {
    // Find the ayah text
    let text = '';
    const ayahEl = document.getElementById(`ayah-${surah}-${ayah}`);
    if (ayahEl) {
      const textEl = ayahEl.querySelector('.ayah-text');
      if (textEl) text = textEl.textContent.trim();
    }
    state.quranBookmarks.push({ surah, ayah, text, addedAt: Date.now() });
    state.quranBookmarks.sort((a, b) => a.surah - b.surah || a.ayah - b.ayah);
    showToast('🔖 تمت الإشارة المرجعية');
    haptic();
  }
  saveQuranBookmarks();
  updateBookmarkUI(surah, ayah);
}

function updateBookmarkUI(surah, ayah) {
  const btn = document.querySelector(`#ayah-${surah}-${ayah} .ayah-bookmark`);
  if (!btn) return;
  const isBookmarked = state.quranBookmarks.some(b => b.surah === surah && b.ayah === ayah);
  btn.classList.toggle('bookmarked', isBookmarked);
  btn.textContent = isBookmarked ? '🔖' : '🏷️';
  btn.title = isBookmarked ? 'إلغاء الإشارة' : 'إضافة إشارة';
}

function resumeQuran() {
  if (state.quranPos) {
    openSurah(state.quranPos.surah);
  }
}

function showBookmarks() {
  state.quranView = 'bookmarks';
  showSubHeader('الإشارات المرجعية', () => {
    state.quranView = 'list';
    renderQuranTab();
  });

  const main = document.getElementById('mainContent');
  if (state.quranBookmarks.length === 0) {
    main.innerHTML = '<div class="quran-empty">لا توجد إشارات مرجعية. اضغط 🏷️ بجانب أي آية لإضافتها.</div>';
    return;
  }

  main.innerHTML = `
    <div class="bookmarks-list">
      ${state.quranBookmarks.map(b => `
        <div class="bookmark-item" onclick="openAyah(${b.surah}, ${b.ayah})">
          <span class="bookmark-ref">📖 ${getSurahName(b.surah)} — آية ${b.ayah}</span>
          <span class="bookmark-text">${escapeHTML(truncateText(b.text, 60))}</span>
          <button class="bookmark-delete" onclick="event.stopPropagation();toggleBookmark(${b.surah},${b.ayah});showBookmarks()">✕</button>
        </div>
      `).join('')}
    </div>
  `;
}

function saveReadingPos(surah, ayah) {
  state.quranPos = { surah, ayah };
  saveState();
}

function tapAyah(e, surah, ayah) {
  if (e.target.closest('.ayah-bookmark')) return; // زر الإشارة له معالجه
  // Remove highlight from previous ayah
  document.querySelectorAll('.quran-ayah.highlight').forEach(el => el.classList.remove('highlight'));
  // Highlight this ayah
  const el = document.getElementById(`ayah-${surah}-${ayah}`);
  if (el) el.classList.add('highlight');
  // Save reading position
  saveReadingPos(surah, ayah);
  haptic();
  showToast('📍 تم تحديد الموضع');
}

// ═══════════════════════════════════════════
//  PRAYER TAB
// ═══════════════════════════════════════════

function rakaatText(n) {
  if (typeof n !== 'number') return n || '';
  return n === 1 ? 'ركعة' : n === 2 ? 'ركعتان' : `${n} ركعات`;
}

function renderPrayerTab() {
  const main = document.getElementById('mainContent');
  hideSubHeader();
  const cat = AZKAR_DATA.categories.find(c => c.id === 'prayer');

  let html = `<div class="category-header"><h2>${cat?.icon || '🕌'} ${cat?.name || 'كيفية الصلاة'}</h2><p class="time-hint">${cat?.time || ''}</p></div>
    <div class="chips">${[['prSteps', 'الخطوات'], ['prFard', 'المفروضة'], ['prSunan', 'الرواتب'], ['prExtra', 'صلوات أخرى']]
      .map(([id, t]) => `<button class="chip" onclick="document.getElementById('${id}').scrollIntoView()">${t}</button>`).join('')}</div>`;

  // Prayer steps
  html += '<div class="prayer-steps" id="prSteps">';
  (AZKAR_DATA.prayerSteps || []).forEach(s => {
    html += `
      <div class="prayer-step">
        <div class="prayer-step-number">${s.step}</div>
        <div class="prayer-step-content">
          <h3 class="prayer-step-title">${s.title}</h3>
          <p class="prayer-step-desc">${renderMD(s.desc)}</p>
          ${s.zikr ? `<div class="prayer-step-zikr">${renderMD(s.zikr)}</div>` : ''}
        </div>
      </div>`;
  });
  html += '</div>';

  // Prayer info sections
  const PI = AZKAR_DATA.prayerInfo;
  if (PI) {
    // Obligatory prayers
    if (PI.fard && PI.fard.prayers) {
      html += `<div class="prayer-table-section" id="prFard"><h3>${PI.fard.title || 'الصلوات المفروضة'}</h3>`;
      PI.fard.prayers.forEach(p => {
        html += `
          <div class="prayer-card">
            <div class="prayer-card-header">
              <span class="prayer-card-name">${p.name}</span>
              <span class="prayer-card-count">${rakaatText(p.rakaat)}</span>
            </div>
            <div class="prayer-card-desc">${p.sunnah || ''} · ${p.time || ''}</div>
          </div>`;
      });
      html += '</div>';
    }

    // Sunnah prayers
    if (PI.sunan && PI.sunan.prayers) {
      html += `<div class="prayer-table-section" id="prSunan"><h3>${PI.sunan.title || 'السنن الرواتب'}</h3>`;
      if (PI.sunan.desc) html += `<p style="padding:0 16px 8px;font-size:0.75rem;color:var(--text-tertiary)">${PI.sunan.desc}</p>`;
      PI.sunan.prayers.forEach(p => {
        html += `
          <div class="prayer-card">
            <div class="prayer-card-header">
              <span class="prayer-card-name">${p.name}</span>
              <span class="prayer-card-count">${rakaatText(p.rakaat)}</span>
            </div>
            <div class="prayer-card-desc">${p.note || ''}</div>
          </div>`;
      });
      html += '</div>';
    }

    // Additional prayers (witr, duha, tahajjud, etc.)
    const extraKeys = ['witr','duha','tahajjud','tarawih','istikhara','tawbah','hajah','tasabeeh','eid','kusoof','istisqa','janaza','tahiyat_masjid','wudu','jumuah','khawf','musafir','jam','mareed','awwabeen','qadha'];
    const extraPrayers = extraKeys.map(k => PI[k]).filter(Boolean);
    if (extraPrayers.length) {
      html += '<div class="prayer-table-section" id="prExtra"><h3>صلوات أخرى — اضغط للتفاصيل</h3>';
      extraPrayers.forEach(p => {
        const detailParts = [];
        if (p.note) detailParts.push('<p>' + p.note + '</p>');
        if (p.zikr) detailParts.push('<p><strong>الذكر/الدعاء:</strong><br>' + renderMD(p.zikr) + '</p>');
        if (p.fadl) detailParts.push('<p><strong>الفضل:</strong> ' + p.fadl + '</p>');
        html += `
          <button class="prayer-card expandable" aria-expanded="false" onclick="this.setAttribute('aria-expanded', this.classList.toggle('expanded'))">
            <div class="prayer-card-header">
              <span class="prayer-card-name">${p.title || p.name || ''}</span>
              <span class="prayer-card-count">${rakaatText(p.rakaat)}</span>
            </div>
            <div class="prayer-card-desc">${p.desc || ''}</div>
            <div class="prayer-card-detail">${detailParts.join('')}</div>
          </button>`;
      });
      html += '</div>';
    }
  }

  main.innerHTML = html;
}

// ═══════════════════════════════════════════
//  MORE TAB
// ═══════════════════════════════════════════

async function enableNotifications(done) {
  const result = await Notify.enable();
  showToast({
    on: 'فُعّلت التنبيهات',
    denied: 'الإشعارات غير مسموحة — فعّلها من إعدادات الجهاز',
    location: 'حدّد موقعك أولاً لحساب أوقات الصلاة',
    error: 'تعذّر التفعيل، تأكد من الاتصال وحاول مجدداً',
  }[result]);
  done();
}

function renderMoreIfOpen() { if (state.activeTab === 'more') renderMoreTab(); }

async function toggleNotifications() {
  if (!Notify.isOn()) return enableNotifications(renderMoreIfOpen);
  await Notify.disable();
  showToast('أُوقفت التنبيهات');
  renderMoreIfOpen();
}

async function toggleNotifyKind(kind) {
  if (await Notify.toggleKind(kind) === false) showToast('تعذّر الحفظ، تأكد من الاتصال');
  renderMoreIfOpen();
}

async function testNotification() {
  try { await Notify.test(); showToast('أُرسل — يصلك خلال ثوانٍ'); }
  catch (e) { showToast('تعذّر الإرسال، حاول بعد دقيقة'); }
}

// الضغط على إشعار يفتح قسمه
function openFromNotification(target) {
  if (target === 'quran') { Cards.forceClose(); navigateTo('quran'); }
  else if (AZKAR_DATA.categories.some(c => c.id === target && c.azkar)) { Cards.forceClose(); Cards.open(target); }
}

function renderMoreTab() {
  const main = document.getElementById('mainContent');
  hideSubHeader();

  const loc = PrayerTimes.getLocation();
  const row = (title, value, action) => `
        <button class="grouped-item" onclick="${action}">
          <span class="grouped-item-title">${title}</span>
          <span class="settings-value">${value}</span>
        </button>`;

  main.innerHTML = `
    <div class="grouped-section">
      <div class="grouped-header">القراءة والمظهر</div>
      <div class="grouped-list">
        ${row('المظهر', state.theme === 'dark' ? 'داكن' : 'فاتح', 'toggleTheme();renderMoreTab();haptic()')}
        <div class="grouped-item">
          <span class="grouped-item-title">حجم خط الأذكار والمصحف</span>
          <span class="font-stepper">
            <button class="quran-font-btn" aria-label="تصغير الخط" onclick="changeFont(-1);renderMoreTab()">أ−</button>
            <span class="settings-value">${Math.round(fontScale * 100)}%</span>
            <button class="quran-font-btn" aria-label="تكبير الخط" onclick="changeFont(1);renderMoreTab()">أ+</button>
          </span>
        </div>
        <div class="font-preview">سُبْحَانَ اللَّهِ وَبِحَمْدِهِ</div>
      </div>
    </div>

    <div class="grouped-section">
      <div class="grouped-header">الصلاة</div>
      <div class="grouped-list">
        ${row('الموقع', loc ? escapeHTML(loc.label || 'محدد') : 'غير محدد', "navigateTo('home');Home.askCity()")}
      </div>
    </div>

    <div class="grouped-section">
      <div class="grouped-header">التنبيهات</div>
      ${Notify.supported() ? `
      <div class="grouped-list">
        ${row('التنبيهات', Notify.isOn() ? 'مفعّلة' : 'متوقفة', 'toggleNotifications()')}
        ${Notify.isOn() ? Object.entries(Notify.KINDS).map(([k, name]) => row(name, Notify.has(k) ? '✓' : 'متوقف', `toggleNotifyKind('${k}')`)).join('') +
          row('أرسل تنبيهاً تجريبياً', '', 'testNotification()') : ''}
      </div>
      <p class="grouped-note">تصلك والتطبيق مغلق وتحتاج اتصالاً بالإنترنت. لإرسالها يُحفظ على خادم التطبيق موقعك التقريبي (نحو 1 كم) ومعرّف جهازك للإشعارات، ويُحذفان عند الإيقاف.</p>` : `
      <p class="grouped-note">التنبيهات غير متاحة هنا. على الآيفون: أضف أذكاري إلى الشاشة الرئيسية (iOS 16.4 أو أحدث) وافتحه منها.</p>`}
    </div>

    <div class="grouped-section">
      <div class="grouped-header">المصحف</div>
      <div class="grouped-list">
        ${row('الإشارات المرجعية', state.quranBookmarks.length || 'لا يوجد', "navigateTo('quran');showBookmarks()")}
        ${state.quranPos ? row('آخر موضع قراءة', `${getSurahName(state.quranPos.surah)}، آية ${state.quranPos.ayah}`, "navigateTo('quran');resumeQuran()") : ''}
      </div>
    </div>

    <div class="grouped-section">
      <div class="grouped-header">عن التطبيق</div>
      <div class="grouped-list">
        ${row('شارك أذكاري', '', 'shareApp()')}
        <div class="grouped-item">
          <span class="grouped-item-title">أذكاري 3.6</span>
          <span class="settings-value">مجاني وبلا إعلانات</span>
        </div>
      </div>
      <p class="grouped-note">الأذكار من حصن المسلم. تقدّمك وإشاراتك محفوظة على هذا الجهاز فقط.</p>
    </div>
  `;
}

async function shareApp() {
  const url = location.origin + location.pathname;
  if (navigator.share) { try { await navigator.share({ title: 'أذكاري', url }); } catch (e) {} return; }
  try { await navigator.clipboard.writeText(url); showToast('نُسخ الرابط'); } catch (e) { showToast(url); }
}

// ═══════════════════════════════════════════
//  UTILS
// ═══════════════════════════════════════════

function escapeHTML(str) {
  if (!str) return '';
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function truncateText(text, max) {
  if (!text) return '';
  return text.length > max ? text.substring(0, max) + '...' : text;
}

function renderMD(text) {
  if (!text) return '';
  let html = escapeHTML(text);
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
  html = html.replace(/\n\n/g, '</p><p>');
  html = html.replace(/\n/g, '<br>');
  if (!html.startsWith('<')) html = '<p>' + html + '</p>';
  return html;
}

// Android: نبضة أقصر من نحو 20ms لا تحرّك الهزاز في كثير من الأجهزة
const HAPTIC = { tick: 30, done: [40, 60, 40], celebrate: [50, 70, 50, 70, 120] };
function haptic(kind = 'tick') {
  if (navigator.vibrate) navigator.vibrate(HAPTIC[kind]);
}

// iOS بلا navigator.vibrate، ولا يهز إلا حين تلمس الإصبع مباشرة label مرتبطاً بمفتاح نظام (switch).
// استدعاء click() من الكود لم يعد يهز، لذلك يجب أن يقع اللمس على الـ label نفسه.
const IOS_HAPTIC = !navigator.vibrate && 'switch' in HTMLInputElement.prototype && navigator.maxTouchPoints > 0;
function hapticSwitch(id) {
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.setAttribute('aria-hidden', 'true');
  input.className = 'haptic-switch';
  input.tabIndex = -1;
  if (id) input.id = id;
  input.addEventListener('click', e => e.stopPropagation()); // النقرة المحوّلة ليست نقرة ثانية على الزر
  return input;
}
function hapticButton(btn) {
  if (!IOS_HAPTIC || btn.querySelector('.haptic-label')) return;
  const label = document.createElement('label');
  label.className = 'haptic-label';
  label.setAttribute('aria-hidden', 'true');
  label.append(hapticSwitch());
  btn.append(label);
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toast._timeout);
  toast._timeout = setTimeout(() => toast.classList.remove('show'), 2500);
}

// ═══════════════════════════════════════════
//  GLOBAL AZKAR SEARCH (⌘K / زر البحث)
//  نتيجة الأذكار → Cards.open(catId, zikrId)
// ═══════════════════════════════════════════

function setupSearch() {
  const overlay = document.getElementById('searchOverlay');
  const input = document.getElementById('searchInput');
  const results = document.getElementById('searchResults');

  const searchIndex = [];
  AZKAR_DATA.categories.forEach(cat => {
    (cat.azkar || []).forEach(z => {
      searchIndex.push({
        catId: cat.id,
        catName: cat.name,
        catIcon: cat.icon,
        id: z.id,
        text: z.text,
        textNormalized: normalizeArabic(z.text),
        source: z.source || '',
        when: z.when || '',
        whenNormalized: normalizeArabic(z.when || ''),
        fadl: z.fadl || '',
        fadlNormalized: normalizeArabic(z.fadl || ''),
      });
    });
  });

  function openSearch() {
    overlay.classList.add('active');
    input.value = '';
    input.focus();
    results.innerHTML = '<div class="search-hint">اكتب للبحث في الأذكار...</div>';
  }

  function closeSearch() {
    overlay.classList.remove('active');
  }

  function highlightText(text, query) {
    if (!query) return escapeHTML(text);
    const q = normalizeArabic(query);
    const t = normalizeArabic(text);
    const idx = t.indexOf(q);
    if (idx === -1) return escapeHTML(text);
    // Find the matching segment in original text
    let result = '';
    let ti = 0;
    for (let i = 0; i < text.length && ti < t.length; i++) {
      const norm = normalizeArabic(text[i]);
      if (norm) {
        if (ti >= idx && ti < idx + q.length) {
          result += '<mark>' + escapeHTML(text[i]) + '</mark>';
        } else {
          result += escapeHTML(text[i]);
        }
        ti++;
      } else {
        result += escapeHTML(text[i]);
      }
    }
    return result.replace(/<\/mark>([^<]*?)<mark>/g, '$1'); // تمييز متصل — الفصل بين الحروف يكسر اتصال الخط العربي
  }

  function doSearch(query) {
    if (!query.trim()) {
      results.innerHTML = '<div class="search-hint">اكتب للبحث في الأذكار...</div>';
      return;
    }
    const q = normalizeArabic(query);

    const matches = searchIndex.filter(item =>
      item.textNormalized.includes(q) ||
      item.source.includes(query.toLowerCase()) ||
      item.whenNormalized.includes(q) ||
      item.fadlNormalized.includes(q) ||
      item.catName.includes(query)
    ).slice(0, 20);

    if (matches.length === 0) {
      results.innerHTML = '<div class="search-no-results">لا توجد نتائج</div>';
      return;
    }

    results.innerHTML = matches.map(m => `
      <button class="search-result-item" onclick="navigateToSearchResult('${m.catId}', ${m.id})">
        <div class="sr-text">${highlightText(truncateText(m.text, 80), query)}</div>
        <div class="sr-cat">${m.catIcon} ${escapeHTML(m.catName)} — ${escapeHTML(m.source)}</div>
      </button>
    `).join('');
  }

  document.getElementById('searchBtn').addEventListener('click', openSearch);
  document.getElementById('searchCloseBtn').addEventListener('click', closeSearch);
  input.addEventListener('input', e => doSearch(e.target.value));
  overlay.addEventListener('click', e => {
    if (e.target === overlay) closeSearch();
  });

  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      openSearch();
    }
    if (e.key === 'Escape') closeSearch();
  });
}

function navigateToSearchResult(catId, zikrId) {
  document.getElementById('searchOverlay').classList.remove('active');
  if (catId === 'quran') {
    navigateTo('quran');
    return;
  }
  Cards.open(catId, zikrId);
}

// ═══════════════════════════════════════════
//  EVENT LISTENERS
// ═══════════════════════════════════════════

function setupEventListeners() {
  // Theme toggle
  document.getElementById('themeToggle').addEventListener('click', () => {
    toggleTheme();
    haptic();
  });

  // Tab bar navigation
  document.querySelectorAll('.tab-bar-item').forEach(hapticButton);
  document.getElementById('tabBar').addEventListener('click', e => {
    const item = e.target.closest('.tab-bar-item');
    if (!item) return;
    haptic();
    navigateTo(item.dataset.tab);
  });

  document.getElementById('mainContent').addEventListener('click', e => {
    // Bookmark button (event delegation)
    const bookmarkBtn = e.target.closest('.ayah-bookmark');
    if (bookmarkBtn) {
      const surah = parseInt(bookmarkBtn.dataset.surah);
      const ayah = parseInt(bookmarkBtn.dataset.ayah);
      if (surah && ayah) {
        e.stopPropagation();
        toggleBookmark(surah, ayah);
      }
    }

    // Quran search clear button
    const clearBtn = e.target.closest('#quranSearchClear');
    if (clearBtn) {
      state.quranSearch = '';
      document.getElementById('quranSearchInput').value = '';
      document.getElementById('surahListContainer').innerHTML = renderSurahList('');
      clearBtn.classList.remove('visible');
      document.getElementById('quranSearchInput').focus();
    }
  });

  // Quran search input (live filter)
  document.getElementById('mainContent').addEventListener('input', e => {
    if (e.target.id === 'quranSearchInput') {
      const query = e.target.value.trim();
      state.quranSearch = query;
      const container = document.getElementById('surahListContainer');
      const clearBtn = document.getElementById('quranSearchClear');
      if (container) {
        container.innerHTML = renderSurahList(query);
      }
      if (clearBtn) {
        clearBtn.classList.toggle('visible', query.length > 0);
      }
    }
  });

  // Swipe between tabs
  let touchStartX = 0;
  let touchStartY = 0;
  document.addEventListener('touchstart', e => {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });

  document.addEventListener('touchend', e => {
    // شاشة البطاقات أو البحث مفتوحة → السحب لهما، لا للتبويبات
    if (document.getElementById('cardsScreen')?.classList.contains('open')) return;
    if (document.getElementById('searchOverlay')?.classList.contains('active')) return;
    if (document.getElementById('subHeader').style.display !== 'none') return; // داخل سورة: لا نُخرج القارئ بسحبة
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    // Only swipe if horizontal movement > vertical
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      const tabs = ['home', 'azkar', 'quran', 'prayer', 'more'];
      const currentIdx = tabs.indexOf(state.activeTab);
      // الواجهة RTL: التبويب التالي على اليسار، فيُكشف بالسحب يميناً
      if (dx > 0 && currentIdx < tabs.length - 1) {
        navigateTo(tabs[currentIdx + 1]);
      } else if (dx < 0 && currentIdx > 0) {
        navigateTo(tabs[currentIdx - 1]);
      }
    }
  });

  // Save reading position on scroll
  document.getElementById('mainContent').addEventListener('scroll', () => {
    if (state.activeTab !== 'quran' || state.quranView !== 'reading') return;
    const ayahs = document.querySelectorAll('.quran-ayah');
    let closest = null;
    let closestDist = Infinity;
    const viewTop = document.getElementById('mainContent').scrollTop + 100;
    ayahs.forEach(el => {
      const dist = Math.abs(el.offsetTop - viewTop);
      if (dist < closestDist) {
        closestDist = dist;
        closest = el;
      }
    });
    if (closest) {
      const surah = parseInt(closest.dataset.surah);
      const ayah = parseInt(closest.dataset.ayah);
      if (surah && ayah) saveReadingPos(surah, ayah);
    }
  }, { passive: true });

  // Keyboard shortcut for theme
  document.addEventListener('keydown', e => {
    if (e.key === 't' && e.metaKey) {
      e.preventDefault();
      toggleTheme();
    }
  });
}

// ─── Boot ─────────────────────────────────
document.addEventListener('DOMContentLoaded', init);
