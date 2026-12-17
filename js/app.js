import { sb, configured, publicUrl, esc, fmtSize, fmtNum, normalize, downloadFile, LOGO_SVG } from './common.js';

document.getElementById('logo').innerHTML = LOGO_SVG;

const grid = document.getElementById('grid');
const chips = document.getElementById('chips');
const catDesc = document.getElementById('catDesc');
const q = document.getElementById('q');

let categories = [];
let books = [];
const params = new URLSearchParams(location.search);
let activeCat = params.get('cat') || 'all';

const ICON_READ = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2zM22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z"/></svg>';
const ICON_DL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14"/></svg>';

export function sourceLabel(name) {
  const ext = (name || '').split('.').pop().toLowerCase();
  if (ext === 'docx' || ext === 'doc') return 'Word';
  if (ext === 'tex') return 'LaTeX';
  if (ext === 'zip') return 'ZIP';
  return ext.toUpperCase() || 'المصدر';
}

async function load() {
  if (!configured) {
    grid.innerHTML = `<div class="notice">لم يُربط الموقع بقاعدة البيانات بعد.<br>
      ضع رابط مشروع Supabase ومفتاحه في الملف <code>js/config.js</code>.</div>`;
    return;
  }
  const [c, b] = await Promise.all([
    sb.from('categories').select('*').order('sort_order').order('id'),
    sb.from('books').select('*').eq('published', true)
      .order('sort_order').order('created_at', { ascending: false }),
  ]);
  if (c.error || b.error) {
    grid.innerHTML = `<div class="notice">تعذّر تحميل المكتبة. حاول مرة أخرى لاحقًا.</div>`;
    console.error(c.error || b.error);
    return;
  }
  categories = c.data;
  books = b.data;
  if (activeCat !== 'all' && !categories.some(x => String(x.id) === activeCat)) activeCat = 'all';
  renderChips();
  render();
}

function renderChips() {
  const count = id => books.filter(b => String(b.category_id) === String(id)).length;
  const items = [{ id: 'all', name: 'الكل', n: books.length },
    ...categories.map(c => ({ id: String(c.id), name: c.name, n: count(c.id) }))];
  chips.innerHTML = items.map(i =>
    `<button class="chip ${i.id === activeCat ? 'active' : ''}" data-id="${i.id}">
       ${esc(i.name)}<span class="count">${fmtNum(i.n)}</span></button>`).join('');
  const cat = categories.find(x => String(x.id) === activeCat);
  catDesc.textContent = cat?.description || '';
}

chips.addEventListener('click', e => {
  const btn = e.target.closest('.chip');
  if (!btn) return;
  activeCat = btn.dataset.id;
  const url = new URL(location);
  if (activeCat === 'all') url.searchParams.delete('cat'); else url.searchParams.set('cat', activeCat);
  history.replaceState(null, '', url);
  renderChips();
  render();
});

q.addEventListener('input', render);

function render() {
  const term = normalize(q.value);
  const catName = id => categories.find(c => c.id === id)?.name || '';
  let list = books;
  if (activeCat !== 'all') list = list.filter(b => String(b.category_id) === activeCat);
  if (term) list = list.filter(b =>
    normalize(`${b.title} ${b.author || ''} ${b.description || ''} ${catName(b.category_id)}`).includes(term));

  if (!list.length) {
    grid.innerHTML = `<div class="empty">${term ? 'لا توجد نتائج مطابقة للبحث.' : 'لا توجد ملفات في هذا القسم بعد.'}</div>`;
    return;
  }

  grid.innerHTML = list.map(b => {
    const tone = b.id % 4;
    const cover = b.cover_path
      ? `<div class="cover has-img"><img src="${esc(publicUrl(b.cover_path))}" alt="" loading="lazy"></div>`
      : `<div class="cover tone-${tone}"><div class="cover-title">${esc(b.title)}</div></div>`;
    const actions = [];
    if (b.file_path) {
      actions.push(`<a class="btn btn-primary" href="/read.html?id=${b.id}">${ICON_READ} قراءة</a>`);
      actions.push(`<button class="btn" data-dl="pdf" data-id="${b.id}">${ICON_DL} PDF <small>${fmtSize(b.file_size)}</small></button>`);
    }
    if (b.source_path) {
      actions.push(`<button class="btn" data-dl="src" data-id="${b.id}">${ICON_DL} ${sourceLabel(b.source_name)} <small>${fmtSize(b.source_size)}</small></button>`);
    }
    return `<article class="card">
      ${cover}
      <div class="card-body">
        ${activeCat === 'all' && b.category_id ? `<div class="card-cat">${esc(catName(b.category_id))}</div>` : ''}
        <h3 class="card-title">${esc(b.title)}</h3>
        ${b.author ? `<div class="card-author">${esc(b.author)}</div>` : ''}
        ${b.description ? `<p class="card-desc">${esc(b.description)}</p>` : ''}
      </div>
      <div class="card-actions">${actions.join('')}</div>
    </article>`;
  }).join('');
}

grid.addEventListener('click', async e => {
  const btn = e.target.closest('[data-dl]');
  if (!btn) return;
  const b = books.find(x => String(x.id) === btn.dataset.id);
  if (!b) return;
  btn.disabled = true;
  if (btn.dataset.dl === 'pdf') await downloadFile(b.file_path, b.file_name || `${b.title}.pdf`);
  else await downloadFile(b.source_path, b.source_name);
  btn.disabled = false;
});

load();
