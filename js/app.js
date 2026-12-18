import { sb, configured, publicUrl, esc, fmtSize, fmtNum, normalize, downloadFile, shareLink, ICON_SHARE, LOGO_SVG } from './common.js';

document.getElementById('logo').innerHTML = LOGO_SVG;

const grid = document.getElementById('grid');
const chips = document.getElementById('chips');
const catDesc = document.getElementById('catDesc');
const shareCat = document.getElementById('shareCat');
const q = document.getElementById('q');

let categories = [];
let books = [];
const params = new URLSearchParams(location.search);
let activeCat = params.get('cat') || 'all';

const ICON_READ = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2zM22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z"/></svg>';
const ICON_DL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14"/></svg>';

// لون مميّز لكل قسم حسب ترتيبه
const PALETTE = [
  ['#2f6b4f', '#1f4d38'], ['#b8893b', '#6e4f1f'], ['#3f7d8c', '#22404f'], ['#8d5470', '#4a2c3b'],
  ['#b5573a', '#6b2f1e'], ['#4f5fa8', '#2b3466'], ['#7a8a2e', '#454f16'], ['#5d6b78', '#323c45'],
];
function catIndex(id) { return categories.findIndex(c => c.id === id); }
function catStyle(id) {
  const i = catIndex(id);
  if (i < 0) return { style: '--c:#6b746e;--c2:#3e4540' };
  const [c, c2] = PALETTE[i % PALETTE.length];
  return { style: `--c:${c};--c2:${c2}` };
}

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
  chips.innerHTML = items.map(i => {
    const st = i.id === 'all' ? '' : ` style="${catStyle(+i.id).style}"`;
    const dot = i.id === 'all' ? '' : '<span class="dot"></span>';
    return `<button class="chip ${i.id === activeCat ? 'active' : ''}" data-id="${i.id}"${st}>
       ${dot}${esc(i.name)}<span class="count">${fmtNum(i.n)}</span></button>`;
  }).join('');
  const cat = categories.find(x => String(x.id) === activeCat);
  catDesc.textContent = cat?.description || '';
  shareCat.hidden = !cat;
  if (cat) shareCat.innerHTML = `${ICON_SHARE} مشاركة قسم «${esc(cat.name)}»`;
}

// مشاركة القسم الحالي: الرابط يفتح الموقع على هذا القسم مباشرة
shareCat.addEventListener('click', () => {
  const cat = categories.find(x => String(x.id) === activeCat);
  if (!cat) return;
  shareLink({
    title: `${cat.name} — فسيلة`,
    text: `قسم «${cat.name}» على فسيلة`,
    url: `${location.origin}/?cat=${cat.id}`,
  });
});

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

  // الترتيب: حسب ترتيب الأقسام، ثم ترتيب الملف داخل القسم، ثم الأحدث
  const rank = b => { const i = catIndex(b.category_id); return i < 0 ? 1e6 : i; };
  list = [...list].sort((a, b) =>
    rank(a) - rank(b) || (a.sort_order || 0) - (b.sort_order || 0) ||
    String(b.created_at).localeCompare(String(a.created_at)));

  if (!list.length) {
    grid.innerHTML = `<div class="empty">${term ? 'لا توجد نتائج مطابقة للبحث.' : 'لا توجد ملفات في هذا القسم بعد.'}</div>`;
    return;
  }

  grid.innerHTML = list.map(b => {
    const cs = catStyle(b.category_id);
    const badge = activeCat === 'all' && b.category_id ? `<span class="cat-badge">${esc(catName(b.category_id))}</span>` : '';
    const cover = b.cover_path
      ? `<div class="cover has-img"><img src="${esc(publicUrl(b.cover_path))}" alt="" loading="lazy"></div>`
      : `<div class="cover">${badge}<div class="cover-title">${esc(b.title)}</div></div>`;
    const actions = [];
    if (b.file_path) {
      actions.push(`<a class="btn btn-primary" href="/read.html?id=${b.id}">${ICON_READ} قراءة</a>`);
      actions.push(`<button class="btn" data-dl="pdf" data-id="${b.id}">${ICON_DL} PDF <small>${fmtSize(b.file_size)}</small></button>`);
    }
    if (b.source_path) {
      actions.push(`<button class="btn" data-dl="src" data-id="${b.id}">${ICON_DL} ${sourceLabel(b.source_name)} <small>${fmtSize(b.source_size)}</small></button>`);
    }
    if (b.file_path) {
      actions.push(`<button class="btn btn-share" data-share="${b.id}" title="مشاركة هذا الملف" aria-label="مشاركة هذا الملف">${ICON_SHARE} <span class="share-label">مشاركة</span></button>`);
    }
    return `<article class="card" style="${cs.style}">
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
  const sh = e.target.closest('[data-share]');
  if (sh) {
    const b = books.find(x => String(x.id) === sh.dataset.share);
    if (b) shareLink({
      title: `${b.title} — فسيلة`,
      text: b.author ? `«${b.title}» — ${b.author}` : `«${b.title}»`,
      url: `${location.origin}/read.html?id=${b.id}`,
    });
    return;
  }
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

// إظهار حالة دخول المشرف (الجلسة محفوظة على هذا الجهاز وتبقى حتى «خروج»)
(async () => {
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return;
    const { data: isAdmin } = await sb.rpc('is_admin');
    if (!isAdmin) return;
    document.getElementById('adminPill').hidden = false;
    const l = document.getElementById('adminLink');
    if (l) l.textContent = 'لوحة الإدارة';
  } catch {}
})();
