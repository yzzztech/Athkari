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

  // عدد المنجز من فئة — لعرض «٦ من ١٩» والمتابعة من حيث توقف
  function progress(c) {
    return c.azkar.filter(z => state.completed[`${c.id}-${z.id}`]).length;
  }

  async function share(z) {
    const text = `${z.text}\n\n${z.source}`;
    if (navigator.share) {
      try { await navigator.share({ text }); } catch (e) {} // إلغاء المستخدم ليس خطأ
      return;
    }
    try { await navigator.clipboard.writeText(text); showToast('نُسخ الذكر'); }
    catch (e) { showToast('تعذّر النسخ'); }
  }

  function open(catId, zikrId) {
    cat = AZKAR_DATA.categories.find(c => c.id === catId);
    if (!cat || !cat.azkar || !cat.azkar.length) return;
    let target = -1;
    if (zikrId !== undefined) target = cat.azkar.findIndex(z => z.id === zikrId);
    if (target === -1) {
      const first = cat.azkar.findIndex(z => !state.completed[keyFor(z)]);
      target = first === -1 ? cat.azkar.length : first; // كله مكتمل → احتفال مباشرة
    }
    idx = target;
    screen().classList.add('open');
    screen().setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    // زر رجوع النظام (Android) يقفل البطاقات بدل إغلاق التطبيق
    if (!(history.state && history.state.athkari === 'cards')) {
      history.pushState({ athkari: 'cards' }, '');
    }
    render();
  }

  // إغلاق من الواجهة (زر/Esc): عبر history حتى يبقى سجل الرجوع سليماً
  function close() {
    if (history.state && history.state.athkari === 'cards') { history.back(); return; }
    forceClose();
  }

  // الإغلاق الفعلي — يستدعيه popstate (زر النظام) أو close()
  function forceClose() {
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

  function countHTML(current, target) {
    return `<b>${current}</b><small>من ${target}</small>`;
  }

  function buildCard(z, depth) {
    const el = document.createElement('article');
    el.className = 'zcard' + (depth ? ' zcard-back' : '');
    el.style.setProperty('--depth', depth);
    const current = state.counters[keyFor(z)] || 0;
    el.innerHTML = `
      <div class="zcard-body">
        <label class="zcard-tap">
        ${z.when ? `<div class="zcard-when">${escapeHTML(z.when)}</div>` : ''}
        <div class="zcard-text">${renderMD(z.text)}</div>
        ${z.source ? `<div class="zcard-source">${escapeHTML(z.source)}</div>` : ''}
        </label>
        ${z.fadl ? `<details class="zcard-fadl"><summary>الفضل</summary>${renderMD(z.fadl)}</details>` : ''}
        <button class="link-btn zcard-share">مشاركة الذكر</button>
        <label class="zcard-tap zcard-fill"></label>
      </div>
      <label class="zcard-counter" aria-live="polite">
        <svg viewBox="0 0 64 64" class="zcard-ring" aria-hidden="true">
          <circle cx="32" cy="32" r="26" class="ring-bg"/>
          <circle cx="32" cy="32" r="26" class="ring-fill"
                  style="stroke-dasharray: ${CIRC}; stroke-dashoffset: ${ringOffset(current, z.count)}"/>
        </svg>
        <span class="zcard-count">${countHTML(current, z.count)}</span>
      </label>`;
    if (IOS_HAPTIC) {
      const id = 'haptic-' + z.id;
      el.append(hapticSwitch(id));
      el.querySelectorAll('.zcard-tap, .zcard-counter').forEach(l => { l.htmlFor = id; });
    }
    el.querySelector('.zcard-share').addEventListener('click', () => share(z));
    return el;
  }

  function updateProgress() {
    const total = cat.azkar.length;
    const done = Math.min(idx, total);
    document.getElementById('cardsProgressFill').style.width = (done / total * 100) + '%';
    document.getElementById('cardsProgressText').textContent = `${Math.min(done + 1, total)} من ${total}`;
    document.getElementById('cardsTitle').textContent = cat.name;
  }

  // ─── السحب واللمس ─────────────────────
  function capture(el, e) {
    try { el.setPointerCapture(e.pointerId); } catch (err) {} // أحداث اصطناعية/حواف أجهزة
  }

  function onDown(e) {
    const el = e.currentTarget;
    drag = { el, startX: e.clientX, dx: 0, t: Date.now(), moved: false,
      onControl: !!e.target.closest('.zcard-fadl, .zcard-share') };
    // اللمس يتبع البطاقة تلقائياً؛ الالتقاط المبكر يسرق نقرة الأزرار و«الفضل» ونقرة الـ label (اهتزاز iOS)
    if (!drag.onControl && e.pointerType === 'mouse') capture(el, e);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.style.transition = 'none';
  }

  function onMove(e) {
    if (!drag) return;
    drag.dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(drag.dx) > 10) { drag.moved = true; capture(drag.el, e); }
    drag.el.style.transform = `translateX(${drag.dx}px) rotate(${drag.dx / 25}deg)`;
  }

  function onUp(e) {
    if (!drag) return;
    const { el, dx, t, moved, onControl } = drag;
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onUp);
    drag = null;
    if (e.type === 'pointercancel') { // إلغاء (سحب رأسي أصلي مثلاً) لا يُحسب تسبيحة أبداً
      el.style.transition = 'transform .25s ease';
      el.style.transform = '';
      return;
    }
    const w = window.innerWidth;
    const velocity = Math.abs(dx) / Math.max(Date.now() - t, 1);
    if (!moved && !onControl && Date.now() - t < 400) return tap(el);
    if (dx > w * 0.3 || (dx > 40 && velocity > 0.6)) return flyOut(el);   // يمين (فيزيائي) = التالي
    if (dx < -w * 0.3 || (dx < -40 && velocity > 0.6)) return goBack(el); // يسار = السابق
    el.style.transition = 'transform .25s ease';
    el.style.transform = '';
  }

  function tap(el) {
    const z = cat.azkar[idx];
    const key = keyFor(z);
    if (state.completed[key]) return flyOut(el); // مكتملة أصلاً → التالي
    const current = Math.min((state.counters[key] || 0) + 1, z.count);
    state.counters[key] = current;
    haptic();
    el.classList.remove('zcard-pulse');
    void el.offsetWidth; // إعادة تشغيل الأنيميشن
    el.classList.add('zcard-pulse');
    el.querySelector('.ring-fill').style.strokeDashoffset = ringOffset(current, z.count);
    el.querySelector('.zcard-count').innerHTML = countHTML(current, z.count);
    if (current >= z.count) {
      state.completed[key] = true;
      haptic('done');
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
    // مجال عودة: اللمسة الخاطئة (mistouch) تُلغى — البطاقة السابقة ترجع
    // مفتوحة للتصحيح: يُلغى إتمامها ويُنقص عدّادها لمسة واحدة
    const prev = cat.azkar[idx - 1];
    const pkey = keyFor(prev);
    delete state.completed[pkey];
    state.counters[pkey] = Math.max(0, (state.counters[pkey] || 0) - 1);
    saveState();
    setTimeout(() => { idx--; render(); }, 280);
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
        ${streak > 0 ? `<div class="done-streak">🔥 سلسلتك: ${streak} ${dayWord(streak)}</div>` : ''}
        ${nextCat ? `<button class="primary-btn" id="nextSuggestBtn">${nextCat.icon} التالي: ${escapeHTML(nextCat.name)}</button>` : ''}
        <button class="ghost-btn" id="repeatBtn">🔁 إعادة ${escapeHTML(cat.name)}</button>
        <button class="ghost-btn" id="doneCloseBtn">إغلاق</button>
      </div>`;
    const nextBtn = document.getElementById('nextSuggestBtn');
    if (nextBtn) nextBtn.addEventListener('click', () => open(next.catId));
    document.getElementById('repeatBtn').addEventListener('click', () => restart());
    document.getElementById('doneCloseBtn').addEventListener('click', close);
    haptic('celebrate');
  }

  // إعادة القسم من أوله: تصفير عدّاداته ثم فتحه من البطاقة الأولى
  function restart() {
    const catId = cat.id;
    cat.azkar.forEach(z => {
      const key = keyFor(z);
      delete state.completed[key];
      delete state.counters[key];
    });
    saveState();
    open(catId, cat.azkar[0].id);
  }

  // الفئات المكتملة (كل أذكارها منجزة) — لتغذية الاقتراح
  function completedCategoriesToday() {
    const done = new Set();
    AZKAR_DATA.categories.forEach(c => {
      if (c.azkar && c.azkar.length && c.azkar.every(z => state.completed[`${c.id}-${z.id}`])) done.add(c.id);
    });
    return done;
  }

  // تمييز العدد: يوم · يومان · ٣-١٠ أيام · ١١+ يوماً
  function dayWord(n) {
    const r = n % 100;
    return n === 1 ? 'يوم' : n === 2 ? 'يومان' : (r >= 3 && r <= 10) ? 'أيام' : r >= 11 ? 'يوماً' : 'يوم';
  }

  function init() {
    document.getElementById('cardsCloseBtn').addEventListener('click', close);
    document.addEventListener('keydown', e => {
      if (!screen().classList.contains('open')) return;
      if (e.key === 'Escape') return close();
      // لوحة المفاتيح: مسافة/إدخال = تسبيحة · الأسهم = التالي/السابق
      if (e.target.closest && e.target.closest('button, summary, input')) return;
      const top = stack().querySelector('.zcard:not(.zcard-back):not(.zcard-done)');
      if (!top || top.style.opacity === '0' || e.repeat) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tap(top); }
      else if (e.key === 'ArrowRight') flyOut(top);
      else if (e.key === 'ArrowLeft') goBack(top);
    });
  }

  return { open, close, progress, forceClose, init, completedCategoriesToday };
})();
