import { esc, fmtNum, normalize, shareLink, toast, ICON_SHARE, LOGO_SVG } from './common.js';

document.getElementById('logo').innerHTML = LOGO_SVG;

const app = document.getElementById('app');
const qInput = document.getElementById('q');

const REPEATS = [1, 3, 5, 10];
let catalog = [];
const matnCache = new Map();

// حالة المشغّل الصوتي
let activeCleanup = null;

function stopPlayer() {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
}

function getRoute() {
  const p = new URLSearchParams(location.search);
  return { m: p.get('m') || null, c: p.get('c') || null };
}

function navigate(m, c = null) {
  const url = new URL('/mutoon.html', location.origin);
  if (m) url.searchParams.set('m', m);
  if (m && c) url.searchParams.set('c', c);
  history.pushState(null, '', url);
  qInput.value = '';
  renderRoute();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

async function loadCatalog() {
  if (catalog.length) return catalog;
  const r = await fetch('/data/mutoon/index.json');
  if (!r.ok) throw new Error('failed_catalog');
  catalog = await r.json();
  return catalog;
}

async function loadMatn(id) {
  if (matnCache.has(id)) return matnCache.get(id);
  const meta = (await loadCatalog()).find(x => x.id === id);
  if (!meta) return null;
  const r = await fetch(meta.file);
  if (!r.ok) throw new Error('failed_matn');
  const data = await r.json();
  matnCache.set(id, data);
  return data;
}

async function renderRoute() {
  stopPlayer();
  const { m, c } = getRoute();
  try {
    await loadCatalog();
    if (!m) {
      renderCatalog();
      return;
    }
    const matn = await loadMatn(m);
    if (!matn) {
      app.innerHTML = `<div class="notice">المتن المطلوب غير موجود. <a href="/mutoon.html">العودة إلى المتون</a></div>`;
      return;
    }
    if (!c) {
      renderChapters(matn);
      return;
    }
    const chIdx = matn.chapters.findIndex(x => x.id === c);
    if (chIdx < 0) {
      renderChapters(matn);
      return;
    }
    renderChapter(matn, chIdx);
  } catch (err) {
    console.error(err);
    app.innerHTML = `<div class="notice">تعذّر تحميل بيانات المتون. حاول مرة أخرى لاحقًا.</div>`;
  }
}

// ---------- ١) قائمة المتون ----------
function renderCatalog() {
  document.title = 'المتون — فسيلة';
  qInput.placeholder = 'ابحث عن متن…';
  const term = normalize(qInput.value);
  const list = term
    ? catalog.filter(m => normalize(`${m.title} ${m.shortTitle} ${m.subtitle} ${m.author}`).includes(term))
    : catalog;

  app.innerHTML = `
    <section class="hero">
      <h1>المتون العلمية</h1>
      <p class="hadith">متون التجويد والقراءات مقسّمة إلى أبواب، للقراءة والاستماع والحفظ بيتًا بيتًا</p>
    </section>
    <section class="mutoon-grid">
      ${list.length ? list.map(m => `
        <article class="card" style="--c:${m.color};--c2:${m.color2}">
          <div class="cover">
            <span class="cat-badge">${m.hasAudio ? 'صوتي ✓' : 'قراءة'}</span>
            <div class="cover-title">${esc(m.shortTitle)}</div>
          </div>
          <div class="card-body">
            <div class="card-cat">${fmtNum(m.chaptersCount)} بابًا · ${fmtNum(m.versesCount)} بيتًا</div>
            <h3 class="card-title">${esc(m.title)}</h3>
            <div class="card-author">${esc(m.author)}</div>
            <p class="card-desc">${esc(m.subtitle)}</p>
          </div>
          <div class="card-actions">
            <a class="btn btn-primary" href="/mutoon.html?m=${encodeURIComponent(m.id)}" data-nav-m="${esc(m.id)}">فتح الأبواب</a>
            <button class="btn btn-share" data-share-m="${esc(m.id)}" title="مشاركة هذا المتن" aria-label="مشاركة هذا المتن">${ICON_SHARE} <span class="share-label">مشاركة</span></button>
          </div>
        </article>
      `).join('') : '<div class="empty">لا توجد متون مطابقة للبحث.</div>'}
    </section>`;

  app.querySelectorAll('[data-nav-m]').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      navigate(a.dataset.navM);
    });
  });
  app.querySelectorAll('[data-share-m]').forEach(btn => {
    btn.addEventListener('click', () => {
      const m = catalog.find(x => x.id === btn.dataset.shareM);
      if (m) shareLink({
        title: `${m.title} — فسيلة`,
        text: `${m.title} — ${m.author}`,
        url: `${location.origin}/mutoon.html?m=${m.id}`,
      });
    });
  });
}

// ---------- ٢) أبواب المتن ----------
function renderChapters(matn) {
  document.title = `${matn.shortTitle} — المتون — فسيلة`;
  qInput.placeholder = `ابحث في أبواب أو أبيات ${matn.shortTitle}…`;
  const totalVerses = matn.chapters.reduce((s, c) => s + c.verses.length, 0);
  const hasAudio = matn.chapters.some(c => !!c.audio);
  const term = normalize(qInput.value);

  let bodyHtml = '';
  if (term) {
    // البحث في أسماء الأبواب وفي نصوص الأبيات نفسها
    const chHits = matn.chapters.filter(c => normalize(c.title).includes(term));
    const verseHits = [];
    for (const c of matn.chapters) {
      for (const v of c.verses) {
        if (normalize(`${v.a} ${v.b}`).includes(term)) {
          verseHits.push({ ch: c, v });
          if (verseHits.length >= 40) break;
        }
      }
      if (verseHits.length >= 40) break;
    }
    if (!chHits.length && !verseHits.length) {
      bodyHtml = '<div class="empty">لا توجد أبواب أو أبيات مطابقة للبحث.</div>';
    } else {
      if (chHits.length) {
        bodyHtml += `<h2 style="font-size:16px;color:var(--muted);margin:10px 0;">الأبواب (${fmtNum(chHits.length)})</h2>`;
        bodyHtml += `<div class="chapters">${chHits.map(c => chapterCardHtml(matn, c)).join('')}</div>`;
      }
      if (verseHits.length) {
        bodyHtml += `<h2 style="font-size:16px;color:var(--muted);margin:20px 0 10px;">الأبيات المطابقة (${fmtNum(verseHits.length)}${verseHits.length >= 40 ? '+' : ''})</h2>`;
        bodyHtml += verseHits.map(({ ch, v }) => `
          <a class="hit-card" href="/mutoon.html?m=${encodeURIComponent(matn.id)}&c=${encodeURIComponent(ch.id)}" data-nav-c="${esc(ch.id)}">
            <div class="hit-meta">${esc(ch.title)} · البيت ${fmtNum(v.n)}</div>
            <div class="hit-verse">${esc(v.a)} &nbsp;❖&nbsp; ${esc(v.b)}</div>
          </a>`).join('');
      }
    }
  } else {
    bodyHtml = `<div class="chapters">${matn.chapters.map(c => chapterCardHtml(matn, c)).join('')}</div>`;
  }

  app.innerHTML = `
    <div class="crumb-bar">
      <nav class="crumb" aria-label="المسار">
        <a href="/mutoon.html" data-nav-home>المتون</a>
        <span class="sep">‹</span>
        <span class="cur">${esc(matn.shortTitle)}</span>
      </nav>
      <button class="btn btn-sm" id="shareMatn">${ICON_SHARE} مشاركة المتن</button>
    </div>
    <section class="matn-head" style="--c:${matn.color}">
      <h1>${esc(matn.title)}</h1>
      <p class="sub">${esc(matn.subtitle)} — ${esc(matn.author)}</p>
      <div class="matn-meta">
        <span class="pill">${fmtNum(matn.chapters.length)} بابًا</span>
        <span class="pill muted">${fmtNum(totalVerses)} بيتًا</span>
        ${hasAudio ? '<span class="pill audio">🔊 متوفر بالصوت والتظليل</span>' : '<span class="pill muted">التسجيل الصوتي قريبًا</span>'}
      </div>
    </section>
    ${bodyHtml}`;

  app.querySelector('[data-nav-home]')?.addEventListener('click', e => { e.preventDefault(); navigate(null); });
  app.querySelectorAll('[data-nav-c]').forEach(el => {
    el.addEventListener('click', e => { e.preventDefault(); navigate(matn.id, el.dataset.navC); });
  });
  document.getElementById('shareMatn')?.addEventListener('click', () => {
    shareLink({
      title: `${matn.title} — فسيلة`,
      text: `${matn.title} — ${matn.author}`,
      url: `${location.origin}/mutoon.html?m=${matn.id}`,
    });
  });
}

function chapterCardHtml(matn, c) {
  const firstN = c.verses[0]?.n ?? 1;
  const lastN = c.verses[c.verses.length - 1]?.n ?? firstN;
  const range = firstN === lastN ? `البيت ${fmtNum(firstN)}` : `الأبيات ${fmtNum(firstN)} – ${fmtNum(lastN)}`;
  return `
    <a class="ch-card" style="--c:${matn.color}" href="/mutoon.html?m=${encodeURIComponent(matn.id)}&c=${encodeURIComponent(c.id)}" data-nav-c="${esc(c.id)}">
      <span class="ch-num">${fmtNum(+c.id)}</span>
      <span class="ch-info">
        <div class="ch-title">${esc(c.title)}</div>
        <div class="ch-sub">
          <span>${range} (${fmtNum(c.verses.length)})</span>
          ${c.audio ? '<span class="ch-audio" title="يتضمن تسجيلًا صوتيًا">🔊</span>' : ''}
        </div>
      </span>
    </a>`;
}

// ---------- ٣) عرض الباب ومشغّل الأبيات ----------
function renderChapter(matn, chIdx) {
  const ch = matn.chapters[chIdx];
  const prev = matn.chapters[chIdx - 1] || null;
  const next = matn.chapters[chIdx + 1] || null;
  document.title = `${ch.title} — ${matn.shortTitle} — فسيلة`;
  qInput.placeholder = 'ابحث داخل أبيات هذا الباب…';

  const timed = Boolean(ch.audio) && ch.verses.length > 0 && ch.verses.every(v => Array.isArray(v.times) && v.times.length >= 2);
  const term = normalize(qInput.value);
  const visibleVerses = term
    ? ch.verses.map((v, idx) => ({ v, idx })).filter(({ v }) => normalize(`${v.a} ${v.b}`).includes(term))
    : ch.verses.map((v, idx) => ({ v, idx }));

  const defaultRangeTo = Math.min(4, ch.verses.length - 1);
  const rangeRowHtml = ch.verses.length > 1 ? `
      <div class="range-row">
        <span>مقطع محدد:</span>
        <label>من <select id="rangeFrom" aria-label="من البيت">${ch.verses.map((v, i) => `<option value="${i}" ${i === 0 ? 'selected' : ''}>البيت ${fmtNum(v.n)}</option>`).join('')}</select></label>
        <label>إلى <select id="rangeTo" aria-label="إلى البيت">${ch.verses.map((v, i) => `<option value="${i}" ${i === defaultRangeTo ? 'selected' : ''}>البيت ${fmtNum(v.n)}</option>`).join('')}</select></label>
        <button type="button" class="btn btn-sm" id="playRangeBtn">▶ تشغيل المقطع</button>
      </div>` : '';

  const playerHtml = timed ? `
    <section class="player-bar" id="playerBar">
      <div class="player-row">
        <button class="btn btn-primary" id="playAllBtn">▶ تشغيل الباب</button>
        <div class="player-controls">
          <div class="seg" role="group" aria-label="عدد التكرار">
            ${REPEATS.map(r => `<button type="button" data-rep="${r}" class="${r === 1 ? 'on' : ''}">${fmtNum(r)}×</button>`).join('')}
          </div>
          <button type="button" class="btn btn-sm" id="slowBtn" title="إبطاء القراءة لتسهيل الحفظ">بطيء</button>
        </div>
      </div>
      ${rangeRowHtml}
      <div class="player-hint">
        <span id="playerStatus" class="player-status">اضغط «تشغيل الباب» أو اختر مقطعًا محددًا أو اضغط على أي بيت منفردًا</span>
        <span id="playerErr" class="player-err" hidden>تعذّر تشغيل الصوت، تحقق من الاتصال.</span>
      </div>
      <audio id="matnAudio" preload="metadata" src="${esc(ch.audio)}"></audio>
    </section>` : (ch.audio ? `
    <section class="player-bar">
      <audio controls preload="metadata" src="${esc(ch.audio)}" style="width:100%"></audio>
    </section>` : `
    <div class="audio-soon">
      <span>🎙</span>
      <span>التسجيل الصوتي لهذا الباب سيُضاف قريبًا — يمكنك القراءة والمراجعة الآن.</span>
    </div>`);

  const versesHtml = visibleVerses.length ? visibleVerses.map(({ v, idx }) => {
    const wordsA = v.a.split(/\s+/).filter(Boolean);
    const wordsB = v.b.split(/\s+/).filter(Boolean);
    const renderWords = (arr, offset) => arr.map((w, j) => `<span class="w" data-wi="${offset + j}">${esc(w)}</span>`).join('');
    return `
      <div class="verse ${timed ? 'clickable' : ''}" data-vi="${idx}" ${timed ? 'role="button" tabindex="0"' : ''}>
        <span class="v-num">${fmtNum(v.n)}</span>
        <div class="v-text">
          <div class="v-half a">${renderWords(wordsA, 0)}</div>
          <div class="v-half b">${renderWords(wordsB, wordsA.length)}</div>
        </div>
        ${timed ? '<span class="v-play" aria-hidden="true">▶</span>' : ''}
      </div>`;
  }).join('') : '<div class="empty">لا توجد أبيات مطابقة للبحث في هذا الباب.</div>';

  const sidebarItemsHtml = matn.chapters.map((c, idx) => `
    <a class="side-ch ${idx === chIdx ? 'active' : ''}" href="/mutoon.html?m=${encodeURIComponent(matn.id)}&c=${encodeURIComponent(c.id)}" data-nav-c="${esc(c.id)}" data-search="${esc(normalize(c.title))}" title="${esc(c.title)}">
      <span class="s-num">${fmtNum(+c.id)}</span>
      <span class="s-title">${esc(c.title)}</span>
      <span class="s-cnt">${fmtNum(c.verses.length)}</span>
    </a>`).join('');

  app.innerHTML = `
    <div class="crumb-bar">
      <nav class="crumb" aria-label="المسار">
        <a href="/mutoon.html" data-nav-home>المتون</a>
        <span class="sep">‹</span>
        <a href="/mutoon.html?m=${encodeURIComponent(matn.id)}" data-nav-matn>${esc(matn.shortTitle)}</a>
        <span class="sep">‹</span>
        <span class="cur">${esc(ch.title)}</span>
      </nav>
      <div class="row">
        <button class="btn btn-sm" id="copyCh">نسخ الأبيات</button>
        <button class="btn btn-sm" id="shareCh">${ICON_SHARE} مشاركة</button>
      </div>
    </div>

    <div class="ch-layout">
      <aside class="ch-sidebar" aria-label="أبواب المتن">
        <div class="side-head">
          <div class="side-head-title">
            <span>أبواب ${esc(matn.shortTitle)}</span>
            <small>${fmtNum(matn.chapters.length)} بابًا</small>
          </div>
          <input class="side-filter" id="sideFilter" type="search" placeholder="تصفية الأبواب…" autocomplete="off">
        </div>
        <nav class="side-list" id="sideList">${sidebarItemsHtml}</nav>
      </aside>

      <div class="ch-content">
        <section class="matn-head" style="--c:${matn.color}">
          <h1>${esc(ch.title)}</h1>
          <p class="sub">${esc(matn.title)} · الباب ${fmtNum(chIdx + 1)} من ${fmtNum(matn.chapters.length)} · ${fmtNum(ch.verses.length)} ${ch.verses.length === 1 ? 'بيت' : 'أبيات'}</p>
        </section>

        ${playerHtml}
        <section class="verses" id="versesBox">${versesHtml}</section>

        <nav class="ch-nav" aria-label="التنقل بين الأبواب">
          ${prev ? `<a class="btn" href="/mutoon.html?m=${encodeURIComponent(matn.id)}&c=${encodeURIComponent(prev.id)}" data-nav-c="${esc(prev.id)}">→ السابق: ${esc(prev.title)}</a>` : '<span></span>'}
          ${next ? `<a class="btn btn-primary" href="/mutoon.html?m=${encodeURIComponent(matn.id)}&c=${encodeURIComponent(next.id)}" data-nav-c="${esc(next.id)}">التالي: ${esc(next.title)} ←</a>` : ''}
        </nav>
      </div>
    </div>`;

  // تمرير القائمة الجانبية على الكمبيوتر إلى الباب النشط
  app.querySelector('.side-ch.active')?.scrollIntoView({ block: 'center', behavior: 'instant' });

  // تصفية سريعة للأبواب في الشريط الجانبي
  const sideFilter = document.getElementById('sideFilter');
  const sideList = document.getElementById('sideList');
  sideFilter?.addEventListener('input', () => {
    const t = normalize(sideFilter.value);
    sideList?.querySelectorAll('.side-ch').forEach(el => {
      el.style.display = !t || (el.dataset.search || '').includes(t) ? '' : 'none';
    });
  });

  app.querySelector('[data-nav-home]')?.addEventListener('click', e => { e.preventDefault(); navigate(null); });
  app.querySelector('[data-nav-matn]')?.addEventListener('click', e => { e.preventDefault(); navigate(matn.id); });
  app.querySelectorAll('[data-nav-c]').forEach(el => {
    el.addEventListener('click', e => { e.preventDefault(); navigate(matn.id, el.dataset.navC); });
  });

  document.getElementById('shareCh')?.addEventListener('click', () => {
    shareLink({
      title: `${ch.title} — ${matn.shortTitle} — فسيلة`,
      text: `${ch.title} من ${matn.title}`,
      url: `${location.origin}/mutoon.html?m=${matn.id}&c=${ch.id}`,
    });
  });

  document.getElementById('copyCh')?.addEventListener('click', async () => {
    const txt = `${ch.title} (${matn.title})\n\n` + ch.verses.map(v => `${v.a}  *  ${v.b}`).join('\n');
    try {
      await navigator.clipboard.writeText(txt);
      toast('تم نسخ أبيات الباب');
    } catch {
      toast('تعذّر النسخ التلقائي');
    }
  });

  if (timed) setupVersePlayer(ch, matn);
}

// ---------- مشغّل الصوت والتظليل كلمة بكلمة (نفس منطق مرتقي) ----------
function setupVersePlayer(ch, matn) {
  const audio = document.getElementById('matnAudio');
  const playAllBtn = document.getElementById('playAllBtn');
  const playRangeBtn = document.getElementById('playRangeBtn');
  const rangeFromEl = document.getElementById('rangeFrom');
  const rangeToEl = document.getElementById('rangeTo');
  const slowBtn = document.getElementById('slowBtn');
  const statusEl = document.getElementById('playerStatus');
  const errEl = document.getElementById('playerErr');
  const verseEls = new Map();
  document.querySelectorAll('.verse[data-vi]').forEach(el => verseEls.set(+el.dataset.vi, el));

  if ('mediaSession' in navigator && typeof MediaMetadata === 'function') {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: ch.title,
        artist: matn?.title || 'فسيلة',
        album: 'فسيلة — المتون',
      });
    } catch {}
  }

  const verses = ch.verses;
  const startOf = i => verses[i].times[0];
  const endOf = i => verses[i].times[verses[i].times.length - 1];

  let playing = false;
  let mode = 'all'; // 'all' | verseIndex | { from: number, to: number }
  let repeat = 1;
  let slow = false;
  let left = 0;
  let rafId = 0;
  let endTimer = 0;
  let loopLock = false;
  let lastActiveVerse = -1;
  let lastActiveWordKey = '';

  const isRange = m => typeof m === 'object' && m !== null;
  const bounds = () => {
    if (mode === 'all') return { from: startOf(0), to: endOf(verses.length - 1) };
    if (isRange(mode)) return { from: startOf(mode.from), to: endOf(mode.to) };
    return { from: startOf(mode), to: endOf(mode) };
  };

  function clearHighlight() {
    document.querySelectorAll('.verse.playing').forEach(el => {
      el.classList.remove('playing');
      const ic = el.querySelector('.v-play');
      if (ic) ic.textContent = '▶';
    });
    document.querySelectorAll('.w.on').forEach(el => el.classList.remove('on'));
    lastActiveVerse = -1;
    lastActiveWordKey = '';
  }

  function updateUI() {
    playAllBtn.textContent = playing && mode === 'all' ? '⏸ إيقاف مؤقت' : '▶ تشغيل الباب';
    if (playRangeBtn) {
      const rangeActive = playing && isRange(mode);
      playRangeBtn.textContent = rangeActive ? '⏸ إيقاف المقطع' : '▶ تشغيل المقطع';
      playRangeBtn.classList.toggle('on', rangeActive);
    }
    slowBtn.classList.toggle('on', slow);
    document.querySelectorAll('[data-rep]').forEach(b => b.classList.toggle('on', +b.dataset.rep === repeat));
    const repInfo = repeat > 1 ? ` · التكرار ${fmtNum(repeat - left)} / ${fmtNum(repeat)}` : '';
    if (!playing) {
      statusEl.textContent = 'اضغط «تشغيل الباب» أو اختر مقطعًا محددًا أو اضغط على أي بيت منفردًا';
    } else if (mode === 'all') {
      statusEl.textContent = `جاري تشغيل الباب كاملًا${repInfo}`;
    } else if (isRange(mode)) {
      const a = verses[mode.from].n, b = verses[mode.to].n;
      statusEl.textContent = (a === b ? `البيت ${fmtNum(a)}` : `الأبيات ${fmtNum(a)} – ${fmtNum(b)}`) + repInfo;
    } else {
      statusEl.textContent = `البيت ${fmtNum(verses[mode].n)}${repInfo}`;
    }
  }

  function highlightAt(t) {
    let vi = -1;
    if (typeof mode === 'number') {
      vi = mode;
    } else {
      const lo = isRange(mode) ? mode.from : 0;
      const hi = isRange(mode) ? mode.to : verses.length - 1;
      for (let i = lo; i <= hi; i++) {
        const s = startOf(i) - 0.05;
        const e = i + 1 <= hi ? startOf(i + 1) - 0.05 : endOf(i) + 1;
        if (t >= s && t < e) { vi = i; break; }
      }
    }
    if (vi !== lastActiveVerse) {
      if (lastActiveVerse >= 0) {
        const prevEl = verseEls.get(lastActiveVerse);
        prevEl?.classList.remove('playing');
        const ic = prevEl?.querySelector('.v-play');
        if (ic) ic.textContent = '▶';
      }
      document.querySelectorAll('.w.on').forEach(w => w.classList.remove('on'));
      lastActiveVerse = vi;
      lastActiveWordKey = '';
      if (vi >= 0) {
        const el = verseEls.get(vi);
        if (el) {
          el.classList.add('playing');
          const ic = el.querySelector('.v-play');
          if (ic) ic.textContent = '⏸';
          el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    }
    if (vi < 0) return;
    const times = verses[vi].times;
    let wi = -1;
    for (let k = 0; k < times.length - 1; k++) {
      if (t >= times[k] - 0.04 && t < times[k + 1] - 0.04) { wi = k; break; }
    }
    const key = `${vi}:${wi}`;
    if (key !== lastActiveWordKey) {
      const el = verseEls.get(vi);
      el?.querySelectorAll('.w.on').forEach(w => w.classList.remove('on'));
      if (wi >= 0) el?.querySelector(`.w[data-wi="${wi}"]`)?.classList.add('on');
      lastActiveWordKey = key;
    }
  }

  function clearEndTimer() {
    if (endTimer) { clearTimeout(endTimer); endTimer = 0; }
  }

  function scheduleEndTimer() {
    clearEndTimer();
    if (!playing || audio.paused) return;
    const { to } = bounds();
    const remSec = (to - audio.currentTime) / (audio.playbackRate || 1);
    const ms = Math.max(40, Math.round(remSec * 1000) + 25);
    endTimer = setTimeout(() => { endTimer = 0; checkBound(); }, ms);
  }

  function jump(sec) {
    audio.currentTime = sec;
    highlightAt(sec);
    scheduleEndTimer();
  }

  function checkBound() {
    if (!playing) return false;
    const { from, to } = bounds();
    if (audio.currentTime < to - 0.15 && !audio.ended) {
      loopLock = false;
      return false;
    }
    if (audio.currentTime >= to || audio.ended) {
      if (loopLock) return true;
      loopLock = true;
      if (left > 0) {
        left--;
        jump(from);
        if (audio.paused) audio.play().catch(() => {});
        updateUI();
        setTimeout(() => { loopLock = false; }, 250);
      } else {
        clearEndTimer();
        audio.pause();
        clearHighlight();
        updateUI();
        loopLock = false;
      }
      return true;
    }
    return false;
  }

  function startMode(m) {
    errEl.hidden = true;
    loopLock = false;
    mode = m;
    left = repeat - 1;
    const firstIdx = m === 'all' ? 0 : isRange(m) ? m.from : m;
    const s = startOf(firstIdx);
    if (audio.readyState < 1) {
      audio.addEventListener('loadedmetadata', () => jump(s), { once: true });
    } else {
      jump(s);
    }
    audio.playbackRate = slow ? 0.75 : 1;
    audio.play().catch(e => {
      if (e.name !== 'AbortError') errEl.hidden = false;
    });
    updateUI();
  }

  function tick() {
    if (!playing) return;
    if (!checkBound()) {
      highlightAt(audio.currentTime);
    }
    if (playing) rafId = requestAnimationFrame(tick);
  }

  // timeupdate + ended + endTimer تضمن عمل التكرار والإيقاف حتى عند قفل شاشة الموبايل (لأن rAF يتوقف في الخلفية)
  audio.addEventListener('timeupdate', () => {
    if (!playing) return;
    checkBound();
    if (!document.hidden) highlightAt(audio.currentTime);
  });
  audio.addEventListener('ended', () => { checkBound(); });
  audio.addEventListener('play', () => {
    playing = true;
    loopLock = false;
    updateUI();
    scheduleEndTimer();
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tick);
  });
  audio.addEventListener('pause', () => {
    playing = false;
    clearEndTimer();
    cancelAnimationFrame(rafId);
    updateUI();
  });
  audio.addEventListener('ratechange', scheduleEndTimer);
  audio.addEventListener('error', () => { errEl.hidden = false; });

  const onVisChange = () => {
    if (!document.hidden && playing) {
      checkBound();
      highlightAt(audio.currentTime);
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(tick);
    }
  };
  document.addEventListener('visibilitychange', onVisChange);

  playAllBtn.addEventListener('click', () => {
    if (playing && mode === 'all') {
      audio.pause();
      return;
    }
    const { from, to } = { from: startOf(0), to: endOf(verses.length - 1) };
    if (mode === 'all' && audio.currentTime >= from && audio.currentTime < to - 0.2 && audio.currentTime > 0) {
      audio.playbackRate = slow ? 0.75 : 1;
      audio.play().catch(() => { errEl.hidden = false; });
    } else {
      startMode('all');
    }
  });

  if (rangeFromEl && rangeToEl && playRangeBtn) {
    rangeFromEl.addEventListener('change', () => {
      if (+rangeFromEl.value > +rangeToEl.value) rangeToEl.value = rangeFromEl.value;
    });
    rangeToEl.addEventListener('change', () => {
      if (+rangeToEl.value < +rangeFromEl.value) rangeFromEl.value = rangeToEl.value;
    });
    playRangeBtn.addEventListener('click', () => {
      const from = +rangeFromEl.value;
      const to = +rangeToEl.value;
      if (playing && isRange(mode) && mode.from === from && mode.to === to) {
        audio.pause();
        return;
      }
      startMode({ from, to });
    });
  }

  document.querySelectorAll('[data-rep]').forEach(btn => {
    btn.addEventListener('click', () => {
      repeat = +btn.dataset.rep;
      if (playing) left = Math.max(0, repeat - 1);
      updateUI();
    });
  });

  slowBtn.addEventListener('click', () => {
    slow = !slow;
    audio.playbackRate = slow ? 0.75 : 1;
    scheduleEndTimer();
    updateUI();
  });

  verseEls.forEach((el, idx) => {
    const activate = () => {
      if (playing && mode === idx) {
        audio.pause();
      } else {
        startMode(idx);
      }
    };
    el.addEventListener('click', activate);
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); }
    });
  });

  activeCleanup = () => {
    clearEndTimer();
    cancelAnimationFrame(rafId);
    document.removeEventListener('visibilitychange', onVisChange);
    audio.pause();
    audio.removeAttribute('src');
  };
}

// ---------- البحث والتنقل ----------
let searchTimer = null;
qInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => renderRoute(), 120);
});

window.addEventListener('popstate', () => renderRoute());

renderRoute();
