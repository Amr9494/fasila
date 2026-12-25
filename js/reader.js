import { api, publicUrl, downloadFile, shareLink, fmtSize, fmtNum } from './common.js';
import { setupNotes } from './notes.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38';
let pdfjsLib = null;

const box = document.getElementById('pages');
const titleEl = document.getElementById('title');
const pageInfo = document.getElementById('pageInfo');
const id = new URLSearchParams(location.search).get('id');

const fail = (msg, { retry = false, canDownload = false } = {}) => {
  box.innerHTML = `<div class="status"><div>${msg}</div><div class="status-actions"></div></div>`;
  const actions = box.querySelector('.status-actions');
  if (retry) {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = 'إعادة المحاولة';
    b.onclick = () => location.reload();
    actions.appendChild(b);
  }
  if (canDownload && book?.file_path) {
    const b = document.createElement('button');
    b.className = 'btn btn-primary';
    b.textContent = 'تحميل الملف مباشرة';
    b.onclick = () => downloadFile(book.file_path, book.file_name || `${book.title}.pdf`);
    actions.appendChild(b);
  }
};

function renderProgress() {
  box.innerHTML = `
    <div class="status">
      <div class="prog-title">جارٍ فتح الملف…</div>
      <div class="prog"><i id="progFill"></i></div>
      <div class="prog-meta" id="progMeta"></div>
      <div class="status-hint" id="stallHint" hidden>
        التحميل يستغرق وقتًا أطول من المعتاد — قد يكون الاتصال بطيئًا أو محجوبًا.
        <div class="status-actions">
          <button class="btn" id="retryBtn">إعادة المحاولة</button>
          <button class="btn btn-primary" id="directDlBtn">تحميل الملف مباشرة</button>
        </div>
      </div>
    </div>`;
  const fill = document.getElementById('progFill');
  const meta = document.getElementById('progMeta');
  const title = box.querySelector('.prog-title');
  const hint = document.getElementById('stallHint');
  document.getElementById('retryBtn').onclick = () => location.reload();
  document.getElementById('directDlBtn').onclick = () => {
    if (book?.file_path) downloadFile(book.file_path, book.file_name || `${book.title}.pdf`);
  };
  let stallTimer = null;
  const resetStall = () => {
    clearTimeout(stallTimer);
    if (hint) hint.hidden = true;
    stallTimer = setTimeout(() => { if (hint) hint.hidden = false; }, 18000);
  };
  resetStall();
  return {
    update(loaded, total) {
      resetStall();
      const tot = total || book?.file_size || 0;
      if (tot > 0 && loaded > 0) {
        const pct = Math.min(100, Math.round((loaded / tot) * 100));
        fill.style.width = `${pct}%`;
        title.textContent = `جارٍ فتح الملف… ${fmtNum(pct)}٪`;
        meta.textContent = `${fmtSize(loaded)} / ${fmtSize(tot)}`;
      } else if (loaded > 0) {
        title.textContent = 'جارٍ فتح الملف…';
        meta.textContent = fmtSize(loaded);
      }
    },
    done() { clearTimeout(stallTimer); },
  };
}

let pdf, book, notes, pageW = 1, pageH = 1.414;
let zoom = 1;                 // 1 = عرض الصفحة بعرض الشاشة (بحد أقصى 900px)
const pageEls = [];
const rendered = new Map();   // pageNumber -> scale used

async function init() {
  if (!id) return fail('لم يُحدَّد الملف.');
  // الكتب المخفية بتظهر للمشرف بس
  let data = null;
  try {
    const pub = await api.library();
    data = pub.books.find(b => String(b.id) === String(id));
    if (!data && (await api.me()).admin) data = (await api.library(true)).books.find(b => String(b.id) === String(id));
  } catch (e) { console.error(e); }
  if (!data || !data.file_path) return fail('الملف غير موجود.');
  book = data;
  document.title = `${book.title} — فسيلة`;
  titleEl.textContent = book.title;

  const progress = renderProgress();

  try {
    pdfjsLib = await import(`${PDFJS}/build/pdf.min.mjs`);
    pdfjsLib.GlobalWorkerOptions.workerSrc = `${PDFJS}/build/pdf.worker.min.mjs`;
  } catch (e) {
    progress.done();
    console.error(e);
    return fail('تعذّر تحميل عارض ملفات PDF. تحقق من الاتصال أو حمّل الملف مباشرة.', { retry: true, canDownload: true });
  }

  let first;
  try {
    // تحميل تدريجي (Range/Stream) لعرض الصفحات الأولى فورًا دون انتظار تحميل الملف كاملًا
    const task = pdfjsLib.getDocument({
      url: publicUrl(book.file_path),
      cMapUrl: `${PDFJS}/cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${PDFJS}/standard_fonts/`,
      disableRange: false,
      disableStream: false,
      disableAutoFetch: true,
    });
    task.onProgress = ({ loaded, total }) => progress.update(loaded, total);
    pdf = await task.promise;
    first = await pdf.getPage(1);
    progress.done();
  } catch (e) {
    progress.done();
    console.error(e);
    return fail('تعذّر فتح ملف PDF. يمكنك إعادة المحاولة أو تحميله بدلًا من ذلك.', { retry: true, canDownload: true });
  }
  box.innerHTML = '';
  const vp = first.getViewport({ scale: 1 });
  pageW = vp.width; pageH = vp.height;
  for (let n = 1; n <= pdf.numPages; n++) {
    const el = document.createElement('div');
    el.className = 'page';
    el.dataset.n = n;
    el.style.aspectRatio = `${vp.width} / ${vp.height}`;
    box.appendChild(el);
    pageEls.push(el);
    observer.observe(el);
  }
  notes = setupNotes({ bookId: id, pageEls, box, ratio: pageH / pageW });
  layout();
  updateInfo();
}

function baseWidth() { return Math.min(box.clientWidth - 16, 900); }

function layout() {
  const w = Math.round(baseWidth() * zoom);
  for (const el of pageEls) {
    el.style.width = `${w}px`;
    el.style.setProperty('--scale-factor', w / pageW);   // طبقة النص تتبع التكبير
  }
  // أعد رسم الصفحات الظاهرة بالدقة الجديدة
  for (const el of pageEls) if (el.dataset.visible === '1') renderPage(el);
}

async function renderPage(el) {
  const n = +el.dataset.n;
  const cssWidth = el.clientWidth;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const page = await pdf.getPage(n);
  const vp1 = page.getViewport({ scale: 1 });
  const scale = (cssWidth / vp1.width) * dpr;
  if (rendered.get(n) && Math.abs(rendered.get(n) - scale) < 0.01) return;
  rendered.set(n, scale);
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(vp.width);
  canvas.height = Math.floor(vp.height);
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
  if (rendered.get(n) !== scale) return;   // تغيّر التكبير أثناء الرسم
  el.querySelector('canvas')?.remove();
  el.prepend(canvas);
  if (!el.querySelector('.textLayer')) await addText(el, page);
  if (!el.querySelector('.links')) addLinks(el, page);
  notes.keepOnTop(el);
}

// ---------- طبقة النص (لتحديد الكلام وتظليله) ----------
async function addText(el, page) {
  const layer = document.createElement('div');
  layer.className = 'textLayer';
  el.appendChild(layer);
  try {
    const tl = new pdfjsLib.TextLayer({
      textContentSource: page.streamTextContent(),
      container: layer,
      viewport: page.getViewport({ scale: 1 }),
    });
    await tl.render();
    const end = document.createElement('div');
    end.className = 'endOfContent';
    layer.appendChild(end);
    // يمنع قفز التحديد عند السحب خارج الكلام
    layer.addEventListener('mousedown', () => layer.classList.add('selecting'));
    document.addEventListener('mouseup', () => layer.classList.remove('selecting'));
  } catch (e) { console.warn(e); }
}

// ---------- الروابط داخل الملف (الفهرس والإحالات) والروابط الخارجية ----------
async function addLinks(el, page) {
  const layer = document.createElement('div');
  layer.className = 'links';
  el.appendChild(layer);
  let annots = [];
  try { annots = await page.getAnnotations({ intent: 'display' }); } catch { return; }
  const vp = page.getViewport({ scale: 1 });
  for (const a of annots) {
    if (a.subtype !== 'Link' || !a.rect) continue;
    const [x1, y1, x2, y2] = vp.convertToViewportRectangle(a.rect);
    const link = document.createElement('a');
    link.style.left = `${(Math.min(x1, x2) / vp.width) * 100}%`;
    link.style.top = `${(Math.min(y1, y2) / vp.height) * 100}%`;
    link.style.width = `${(Math.abs(x2 - x1) / vp.width) * 100}%`;
    link.style.height = `${(Math.abs(y2 - y1) / vp.height) * 100}%`;
    if (a.url || a.unsafeUrl) {
      const url = a.url || a.unsafeUrl;
      if (!/^(https?:|mailto:)/i.test(url)) continue;
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.title = url;
    } else if (a.dest) {
      link.href = '#';
      link.addEventListener('click', e => { e.preventDefault(); goToDest(a.dest); });
    } else {
      continue;
    }
    layer.appendChild(link);
  }
}

async function goToDest(dest) {
  try {
    const explicit = typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
    if (!Array.isArray(explicit)) return;
    const ref = explicit[0];
    const index = typeof ref === 'object' && ref !== null ? await pdf.getPageIndex(ref) : +ref;
    const el = pageEls[index];
    if (!el) return;
    // موضع الهدف داخل الصفحة (إن وُجد)
    let frac = 0;
    const mode = explicit[1]?.name;
    let top = null;
    if (mode === 'XYZ') top = explicit[3];
    else if (mode === 'FitH' || mode === 'FitBH') top = explicit[2];
    if (typeof top === 'number') {
      const page = await pdf.getPage(index + 1);
      const vp = page.getViewport({ scale: 1 });
      const [, y] = vp.convertToViewportPoint(0, top);
      frac = Math.max(0, Math.min(1, y / vp.height));
    }
    const elTop = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({ top: elTop + frac * el.clientHeight - 10 });
  } catch (err) {
    console.error(err);
  }
}

const observer = new IntersectionObserver(entries => {
  for (const e of entries) {
    e.target.dataset.visible = e.isIntersecting ? '1' : '0';
    if (e.isIntersecting) renderPage(e.target);
  }
  updateInfo();
}, { root: box, rootMargin: '600px 0px' });

function updateInfo() {
  if (!pdf) return;
  const mid = box.getBoundingClientRect().top + box.clientHeight / 3;
  let current = 1;
  for (const el of pageEls) {
    if (el.getBoundingClientRect().top <= mid) current = +el.dataset.n; else break;
  }
  pageInfo.textContent = `${current.toLocaleString('ar-EG')} / ${pdf.numPages.toLocaleString('ar-EG')}`;
}

box.addEventListener('scroll', () => requestAnimationFrame(updateInfo), { passive: true });

// Hide the top bar while reading forward; show it again when scrolling back.
const bar = document.querySelector('.reader-bar');
let lastY = 0, hidden = false;
function setBar(hide) {
  if (hide === hidden) return;
  hidden = hide;
  bar.style.marginTop = hide ? `-${bar.offsetHeight}px` : '0';
  bar.classList.toggle('hide', hide);
}
box.addEventListener('scroll', () => {
  const y = box.scrollTop, d = y - lastY;
  if (y < 40) setBar(false);
  else if (d > 8) setBar(true);
  else if (d < -8) setBar(false);
  if (Math.abs(d) > 8) lastY = y;
}, { passive: true });

function setZoom(z) {
  const ratio = box.scrollTop / (box.scrollHeight || 1);
  zoom = Math.max(0.5, Math.min(3, z));
  layout();
  box.scrollTop = ratio * box.scrollHeight;
}
document.getElementById('zoomIn').onclick = () => setZoom(zoom + 0.25);
document.getElementById('zoomOut').onclick = () => setZoom(zoom - 0.25);

let rt;
window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(layout, 200); });

document.getElementById('share').onclick = () => {
  if (!book) return;
  shareLink({
    title: `${book.title} — فسيلة`,
    text: book.author ? `«${book.title}» — ${book.author}` : `«${book.title}»`,
    url: `${location.origin}/read.html?id=${book.id}`,
  });
};

document.getElementById('dl').onclick = async e => {
  if (!book) return;
  const btn = e.currentTarget;
  btn.disabled = true;
  const name = book.file_name || `${book.title}.pdf`;
  const items = notes?.getItems() || [];
  try {
    if (pdf && items.length) {
      // التحميل مع التظليل والملاحظات
      const old = btn.textContent; btn.textContent = '…';
      const { pdfWithNotes } = await import('./export.js');
      const out = await pdfWithNotes(await pdf.getData(), items);
      btn.textContent = old;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([out], { type: 'application/pdf' }));
      a.download = name.replace(/\.pdf$/i, '') + ' - مع ملاحظاتي.pdf';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } else {
      await downloadFile(book.file_path, name);
    }
  } catch (err) {
    console.error(err);
    alert('تعذّر إضافة الملاحظات إلى الملف، سيُحمَّل الملف الأصلي.');
    await downloadFile(book.file_path, name);
  }
  btn.disabled = false;
};

init();
