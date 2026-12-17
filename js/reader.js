import { sb, configured, publicUrl, downloadFile } from './common.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38';
const pdfjsLib = await import(`${PDFJS}/build/pdf.min.mjs`);
pdfjsLib.GlobalWorkerOptions.workerSrc = `${PDFJS}/build/pdf.worker.min.mjs`;

const box = document.getElementById('pages');
const titleEl = document.getElementById('title');
const pageInfo = document.getElementById('pageInfo');
const id = new URLSearchParams(location.search).get('id');

const fail = msg => { box.innerHTML = `<div class="status">${msg}</div>`; };

let pdf, book;
let zoom = 1;                 // 1 = عرض الصفحة بعرض الشاشة (بحد أقصى 900px)
const pageEls = [];
const rendered = new Map();   // pageNumber -> scale used

async function init() {
  if (!configured) return fail('لم يُربط الموقع بقاعدة البيانات بعد.');
  if (!id) return fail('لم يُحدَّد الملف.');
  const { data, error } = await sb.from('books').select('*').eq('id', id).maybeSingle();
  if (error || !data || !data.file_path) return fail('الملف غير موجود.');
  book = data;
  document.title = `${book.title} — فسيلة`;
  titleEl.textContent = book.title;

  try {
    pdf = await pdfjsLib.getDocument({
      url: publicUrl(book.file_path),
      cMapUrl: `${PDFJS}/cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${PDFJS}/standard_fonts/`,
      disableRange: true,   // تحميل الملف كاملًا ليُحفظ للقراءة دون إنترنت
      disableStream: true,
    }).promise;
  } catch (e) {
    console.error(e);
    return fail('تعذّر فتح ملف PDF. يمكنك تحميله بدلًا من ذلك.');
  }
  box.innerHTML = '';
  const first = await pdf.getPage(1);
  const vp = first.getViewport({ scale: 1 });
  for (let n = 1; n <= pdf.numPages; n++) {
    const el = document.createElement('div');
    el.className = 'page';
    el.dataset.n = n;
    el.style.aspectRatio = `${vp.width} / ${vp.height}`;
    box.appendChild(el);
    pageEls.push(el);
    observer.observe(el);
  }
  layout();
  updateInfo();
}

function baseWidth() { return Math.min(box.clientWidth - 16, 900); }

function layout() {
  const w = Math.round(baseWidth() * zoom);
  for (const el of pageEls) el.style.width = `${w}px`;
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
  el.replaceChildren(canvas);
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

document.getElementById('dl').onclick = async e => {
  if (!book) return;
  e.target.disabled = true;
  await downloadFile(book.file_path, book.file_name || `${book.title}.pdf`);
  e.target.disabled = false;
};

init();
