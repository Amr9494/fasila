import { api, publicUrl, esc, fmtSize, LOGO_SVG } from './common.js';

document.getElementById('logo').innerHTML = LOGO_SVG;

const $ = id => document.getElementById(id);
const loginView = $('loginView'), adminView = $('adminView'), logoutBtn = $('logout');

let categories = [];
let books = [];

function msg(el, text, ok = false) {
  el.textContent = text;
  el.className = 'msg ' + (text ? (ok ? 'ok' : 'err') : '');
}

// ---------------- الدخول ----------------
async function route() {
  const me = await api.me();
  if (me.configError) {
    loginView.hidden = false; adminView.hidden = true; logoutBtn.hidden = true;
    msg($('loginMsg'), 'الموقع لسه مش متظبط على Vercel: ' + me.configError + ' (انظر README).');
    return;
  }
  if (!me.admin) {
    loginView.hidden = false; adminView.hidden = true; logoutBtn.hidden = true;
    return;
  }
  loginView.hidden = true; adminView.hidden = false; logoutBtn.hidden = false;
  await refresh();
  await checkMigration();
  await checkImport();
}
route();

$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  msg($('loginMsg'), '');
  try {
    await api.login(f.get('password'));
    e.target.reset();
    await route();
  } catch (err) {
    msg($('loginMsg'), err.message);
  }
});

logoutBtn.onclick = async () => {
  if (!confirm('تسجيل الخروج من هذا الجهاز؟ ستتوقف مزامنة ملاحظاتك عليه حتى تدخل مرة أخرى.')) return;
  await api.logout();
  await route();
};

// ---------------- تحميل البيانات ----------------
async function refresh() {
  let lib;
  try { lib = await api.library(true); }
  catch (err) { alert('خطأ في تحميل البيانات: ' + err.message); return; }
  apply(lib);
}

// تحديث الواجهة من رد السيرفر (كل عملية تعديل بترجّع المكتبة كاملة بعدها)
function apply(lib) {
  categories = lib.categories; books = lib.books;
  renderCats(); renderBooks(); fillCatSelects();
}

function fillCatSelects() {
  const opts = '<option value="">— بدون قسم —</option>' +
    categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  for (const sel of [$('catSelect'), $('editCat'), $('bulkCatAll'), ...document.querySelectorAll('.bulk-cat')]) {
    const v = sel.value;
    sel.innerHTML = opts;
    if (v) sel.value = v;
  }
}

// ---------------- رفع الملفات ----------------
const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  tex: 'text/x-tex; charset=utf-8',
  zip: 'application/zip',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
};

async function upload(file, folder) {
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
  try {
    return await api.upload(file, folder, MIME[ext] || file.type || 'application/octet-stream');
  } catch (err) {
    throw new Error(`فشل رفع ${file.name}: ${err.message}`);
  }
}

async function removeFiles(...urls) {
  const list = urls.filter(Boolean);
  if (list.length) await api.admin('deleteFiles', { urls: list }).catch(console.warn);
}

function fileOf(form, name) {
  const f = form.elements[name].files[0];
  return f && f.size ? f : null;
}

const MAX = 200 * 1024 * 1024;
function checkSizes(...files) {
  for (const f of files) if (f && f.size > MAX)
    throw new Error(`الملف ${f.name} أكبر من ٢٠٠ م.ب.`);
}

// ---------------- إضافة كتاب ----------------
$('bookForm').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, out = $('bookMsg'), btn = $('saveBook');
  const pdf = fileOf(form, 'pdf'), src = fileOf(form, 'source'), cover = fileOf(form, 'cover');
  if (!pdf && !src) return msg(out, 'ارفع ملف PDF أو ملفًا مصدرًا على الأقل.');
  btn.disabled = true;
  const uploaded = [];
  try {
    checkSizes(pdf, src, cover);
    msg(out, 'جارٍ الرفع…', true);
    const row = {
      title: form.elements.title.value.trim(),
      author: form.elements.author.value.trim() || null,
      description: form.elements.description.value.trim() || null,
      category_id: form.elements.category_id.value ? +form.elements.category_id.value : null,
      sort_order: +form.elements.sort_order.value || 0,
      published: form.elements.published.checked,
    };
    if (pdf) { row.file_path = await upload(pdf, 'pdf'); uploaded.push(row.file_path); row.file_name = pdf.name; row.file_size = pdf.size; }
    if (src) { row.source_path = await upload(src, 'source'); uploaded.push(row.source_path); row.source_name = src.name; row.source_size = src.size; }
    if (cover) { row.cover_path = await upload(cover, 'covers'); uploaded.push(row.cover_path); }
    apply(await api.admin('addBook', { row }));
    const keepCat = form.elements.category_id.value;
    form.reset();
    form.elements.category_id.value = keepCat;
    form.elements.published.checked = true;
    msg(out, 'تم الحفظ ✓', true);
  } catch (err) {
    await removeFiles(...uploaded);
    msg(out, err.message || String(err));
  } finally {
    btn.disabled = false;
  }
});

// ---------------- قائمة الكتب ----------------
function renderBooks() {
  const catName = id => categories.find(c => c.id === id)?.name || 'بدون قسم';
  $('bookList').innerHTML = books.length ? books.map(b => `
    <li>
      <div class="grow">
        <strong>${esc(b.title)}</strong>
        ${b.published ? '' : '<span class="tag off">مخفي</span>'}
        <div class="meta">
          ${esc(catName(b.category_id))}${b.author ? ' · ' + esc(b.author) : ''}
          ${b.file_path ? ` · <a href="${esc(publicUrl(b.file_path))}" target="_blank">PDF</a> ${fmtSize(b.file_size)}` : ''}
          ${b.source_path ? ` · <a href="${esc(publicUrl(b.source_path))}" target="_blank">${esc(b.source_name)}</a> ${fmtSize(b.source_size)}` : ''}
        </div>
      </div>
      <button class="btn btn-sm" data-edit="${b.id}">تعديل</button>
      <button class="btn btn-sm btn-danger" data-del="${b.id}">حذف</button>
    </li>`).join('') : '<li class="meta">لا توجد ملفات بعد.</li>';
}

$('bookList').addEventListener('click', async e => {
  const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
  if (ed) openEdit(books.find(b => String(b.id) === ed.dataset.edit));
  if (del) {
    const b = books.find(x => String(x.id) === del.dataset.del);
    if (!confirm(`حذف «${b.title}» وملفاته نهائيًا؟ لا يمكن التراجع.`)) return;
    try { apply(await api.admin('deleteBook', { id: b.id })); }
    catch (err) { alert(err.message); }
  }
});

// ---------------- التعديل ----------------
let editing = null;
const editForm = $('editForm');

function openEdit(b) {
  editing = b;
  editForm.reset();
  editForm.elements.id.value = b.id;
  editForm.elements.title.value = b.title;
  editForm.elements.author.value = b.author || '';
  editForm.elements.description.value = b.description || '';
  editForm.elements.category_id.value = b.category_id || '';
  editForm.elements.sort_order.value = b.sort_order || 0;
  editForm.elements.published.checked = b.published;
  $('curPdf').textContent = b.file_path ? `الحالي: ${b.file_name || 'PDF'}` : 'لا يوجد';
  $('curSrc').textContent = b.source_path ? `الحالي: ${b.source_name}` : 'لا يوجد';
  $('curCover').textContent = b.cover_path ? 'يوجد غلاف' : 'لا يوجد';
  $('rmPdf').hidden = !b.file_path;
  $('rmSrc').hidden = !b.source_path;
  $('rmCover').hidden = !b.cover_path;
  msg($('editMsg'), '');
  $('editDlg').showModal();
}

editForm.addEventListener('submit', async e => {
  e.preventDefault();
  const b = editing, out = $('editMsg'), btn = $('saveEdit');
  const pdf = fileOf(editForm, 'pdf'), src = fileOf(editForm, 'source'), cover = fileOf(editForm, 'cover');
  btn.disabled = true;
  const uploaded = [], toRemove = [];
  try {
    checkSizes(pdf, src, cover);
    msg(out, 'جارٍ الحفظ…', true);
    const row = {
      title: editForm.elements.title.value.trim(),
      author: editForm.elements.author.value.trim() || null,
      description: editForm.elements.description.value.trim() || null,
      category_id: editForm.elements.category_id.value ? +editForm.elements.category_id.value : null,
      sort_order: +editForm.elements.sort_order.value || 0,
      published: editForm.elements.published.checked,
      updated_at: new Date().toISOString(),
    };
    if (pdf) { row.file_path = await upload(pdf, 'pdf'); uploaded.push(row.file_path); row.file_name = pdf.name; row.file_size = pdf.size; toRemove.push(b.file_path); }
    if (src) { row.source_path = await upload(src, 'source'); uploaded.push(row.source_path); row.source_name = src.name; row.source_size = src.size; toRemove.push(b.source_path); }
    if (cover) { row.cover_path = await upload(cover, 'covers'); uploaded.push(row.cover_path); toRemove.push(b.cover_path); }
    apply(await api.admin('updateBook', { id: b.id, row }));
    await removeFiles(...toRemove);
    $('editDlg').close();
  } catch (err) {
    await removeFiles(...uploaded);
    msg(out, err.message || String(err));
  } finally {
    btn.disabled = false;
  }
});

async function removePart(kind) {
  const b = editing;
  const fields = {
    pdf:   { path: 'file_path', clear: { file_path: null, file_name: null, file_size: null }, label: 'ملف PDF' },
    src:   { path: 'source_path', clear: { source_path: null, source_name: null, source_size: null }, label: 'الملف المصدر' },
    cover: { path: 'cover_path', clear: { cover_path: null }, label: 'الغلاف' },
  }[kind];
  const other = kind === 'pdf' ? b.source_path : kind === 'src' ? b.file_path : true;
  if (!other) return msg($('editMsg'), 'يجب أن يبقى ملف واحد على الأقل (PDF أو المصدر). احذف الكتاب كاملًا بدلًا من ذلك.');
  if (!confirm(`حذف ${fields.label} نهائيًا؟`)) return;
  try { apply(await api.admin('updateBook', { id: b.id, row: fields.clear })); }
  catch (err) { return msg($('editMsg'), err.message); }
  await removeFiles(b[fields.path]);
  openEdit(books.find(x => x.id === b.id));
}
$('rmPdf').onclick = () => removePart('pdf');
$('rmSrc').onclick = () => removePart('src');
$('rmCover').onclick = () => removePart('cover');

// ---------------- الأقسام ----------------
function renderCats() {
  const count = id => books.filter(b => b.category_id === id).length;
  $('catList').innerHTML = categories.length ? categories.map(c => `
    <li data-id="${c.id}">
      <input class="inline order" type="number" value="${c.sort_order}" title="الترتيب" aria-label="الترتيب">
      <input class="inline grow" data-f="name" value="${esc(c.name)}" aria-label="الاسم">
      <input class="inline grow" data-f="description" value="${esc(c.description || '')}" placeholder="وصف" aria-label="الوصف">
      <span class="meta">${count(c.id)} ملف</span>
      <button class="btn btn-sm" data-save>حفظ</button>
      <button class="btn btn-sm btn-danger" data-delcat>حذف</button>
    </li>`).join('') : '<li class="meta">لا توجد أقسام بعد.</li>';
}

$('catForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const maxOrder = Math.max(0, ...categories.map(c => c.sort_order));
  try {
    apply(await api.admin('addCategory', { row: {
      name: f.elements.name.value.trim(),
      description: f.elements.description.value.trim() || null,
      sort_order: maxOrder + 1,
    } }));
  } catch (err) { return msg($('catMsg'), err.message); }
  f.reset();
  msg($('catMsg'), 'تمت إضافة القسم ✓', true);
});

$('catList').addEventListener('click', async e => {
  const li = e.target.closest('li[data-id]');
  if (!li) return;
  const id = +li.dataset.id;
  if (e.target.closest('[data-save]')) {
    try {
      apply(await api.admin('updateCategory', { id, row: {
        name: li.querySelector('[data-f=name]').value.trim(),
        description: li.querySelector('[data-f=description]').value.trim() || null,
        sort_order: +li.querySelector('.order').value || 0,
      } }));
    } catch (err) { return msg($('catMsg'), err.message); }
    msg($('catMsg'), 'تم الحفظ ✓', true);
  }
  if (e.target.closest('[data-delcat]')) {
    const c = categories.find(x => x.id === id);
    if (!confirm(`حذف قسم «${c.name}»؟ الملفات التي فيه لن تُحذف، وستصبح «بدون قسم».`)) return;
    try { apply(await api.admin('deleteCategory', { id })); }
    catch (err) { return msg($('catMsg'), err.message); }
  }
});

// ---------------- الرفع الجماعي ----------------
let bulk = [];   // [{key, title, pdf, src, status}]

function baseName(name) { return name.replace(/\.[^.]+$/, ''); }
function niceTitle(base) { return base.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim(); }

$('bulkFiles').addEventListener('change', e => {
  const groups = new Map();
  for (const f of e.target.files) {
    const ext = f.name.split('.').pop().toLowerCase();
    const key = baseName(f.name).toLowerCase();
    const g = groups.get(key) || { key, title: niceTitle(baseName(f.name)), pdf: null, src: null, status: '' };
    if (ext === 'pdf') g.pdf = f; else g.src = f;
    groups.set(key, g);
  }
  bulk = [...groups.values()];
  renderBulk();
});

function renderBulk() {
  const catOpts = '<option value="">— بدون قسم —</option>' +
    categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  $('bulkList').innerHTML = bulk.map((g, i) => `
    <li data-i="${i}">
      <input class="inline grow bulk-title" value="${esc(g.title)}" aria-label="العنوان">
      <select class="inline bulk-cat" aria-label="القسم" data-v="${g.cat || ''}">${catOpts}</select>
      <span class="meta">${g.pdf ? '<span class="tag">PDF</span>' : ''}${g.src ? `<span class="tag">${esc(g.src.name.split('.').pop())}</span>` : ''}</span>
      <span class="meta bulk-status">${esc(g.status)}</span>
      <button class="btn btn-sm btn-danger" data-rm>✕</button>
    </li>`).join('');
  $('bulkActions').hidden = !bulk.length;
  const all = $('bulkCatAll').value;
  document.querySelectorAll('.bulk-cat').forEach(s => (s.value = s.dataset.v || all || ''));
}

$('bulkCatAll').addEventListener('change', e => {
  document.querySelectorAll('.bulk-cat').forEach(s => (s.value = e.target.value));
});

$('bulkList').addEventListener('click', e => {
  if (!e.target.closest('[data-rm]')) return;
  bulk.splice(+e.target.closest('li').dataset.i, 1);
  renderBulk();
});

$('bulkClear').onclick = () => { bulk = []; $('bulkFiles').value = ''; renderBulk(); msg($('bulkMsg'), ''); };

$('bulkGo').onclick = async () => {
  const btn = $('bulkGo'), out = $('bulkMsg');
  const rows = [...document.querySelectorAll('#bulkList li')];
  btn.disabled = true;
  let ok = 0, failed = 0;
  for (const li of rows) {
    const g = bulk[+li.dataset.i];
    if (g.status === 'تم ✓') continue;
    const status = li.querySelector('.bulk-status');
    g.title = li.querySelector('.bulk-title').value.trim() || g.title;
    g.cat = li.querySelector('.bulk-cat').value;
    const uploaded = [];
    try {
      checkSizes(g.pdf, g.src);
      status.textContent = 'جارٍ الرفع…';
      const row = {
        title: li.querySelector('.bulk-title').value.trim() || g.title,
        category_id: li.querySelector('.bulk-cat').value ? +li.querySelector('.bulk-cat').value : null,
        published: true,
      };
      if (g.pdf) { row.file_path = await upload(g.pdf, 'pdf'); uploaded.push(row.file_path); row.file_name = g.pdf.name; row.file_size = g.pdf.size; }
      if (g.src) { row.source_path = await upload(g.src, 'source'); uploaded.push(row.source_path); row.source_name = g.src.name; row.source_size = g.src.size; }
      const lib = await api.admin('addBook', { row });
      categories = lib.categories; books = lib.books;
      g.status = 'تم ✓'; status.textContent = g.status; ok++;
    } catch (err) {
      await removeFiles(...uploaded);
      g.status = 'فشل: ' + (err.message || err); status.textContent = g.status; failed++;
    }
  }
  btn.disabled = false;
  msg(out, `تم رفع ${ok}${failed ? ` — وفشل ${failed} (انظر السبب بجانب كل ملف)` : ''}`, !failed);
  // أبقِ الصفوف الفاشلة فقط لإعادة المحاولة
  bulk = bulk.filter(g => g.status !== 'تم ✓');
  if (ok) await refresh();
  renderBulk();
};

// ---------------- استيراد الملفات الجاهزة (import/manifest.json) ----------------
let manifest = null;

async function checkImport() {
  try {
    const r = await fetch('/import/manifest.json', { cache: 'no-store' });
    if (!r.ok) return;
    manifest = await r.json();
  } catch { return; }
  renderImport();
}

function renderImport() {
  if (!manifest?.items?.length) return;
  const done = t => books.some(b => b.title === t);
  const broken = it => books.some(b => b.title === it.title && it.category && !categories.some(c => c.id === b.category_id));
  $('importPanel').hidden = false;
  $('importList').innerHTML = manifest.items.map((it, i) => `
    <li>
      <div class="grow"><strong>${esc(it.title)}</strong>
        <div class="meta">${esc(it.category || 'بدون قسم')}${it.published === false ? ' · <span class="tag off">سيُرفع مخفيًّا</span>' : ''}</div></div>
      <span class="meta" id="imp${i}">${broken(it) ? 'القسم مفقود — سيُصلَح' : done(it.title) ? 'موجود ✓' : ''}</span>
    </li>`).join('');
  const left = manifest.items.filter(it => !done(it.title) || broken(it)).length;
  $('importGo').disabled = !left;
  if (!left) msg($('importMsg'), 'كل الملفات موجودة في المكتبة ✓', true);
}

async function fileFromImport(path, name) {
  const r = await fetch('/import/' + path, { cache: 'no-store' });
  if (!r.ok) throw new Error('تعذّر تحميل ' + path);
  const blob = await r.blob();
  return new File([blob], name || path, { type: blob.type });
}

async function ensureCategory(name) {
  if (!name) return null;
  let c = categories.find(x => x.name === name);
  if (c) return c.id;
  const extra = manifest.categories?.find(x => x.name === name);
  const maxOrder = Math.max(0, ...categories.map(x => x.sort_order));
  const lib = await api.admin('addCategory', { row: { name, description: extra?.description || null, sort_order: maxOrder + 1 } });
  categories = lib.categories;
  return lib.item.id;
}

$('importGo').onclick = async () => {
  const btn = $('importGo'), out = $('importMsg');
  btn.disabled = true;
  let ok = 0, failed = 0;
  for (const [i, it] of manifest.items.entries()) {
    const st = $('imp' + i);
    const existing = books.find(b => b.title === it.title);
    if (existing) {
      // الكتاب موجود بس قسمه اتمسح: نرجّع القسم ونربط الكتاب بيه
      if (it.category && !categories.some(c => c.id === existing.category_id)) {
        try {
          const cid = await ensureCategory(it.category);
          const lib = await api.admin('updateBook', { id: existing.id, row: { category_id: cid } });
          categories = lib.categories; books = lib.books;
          st.textContent = 'تم إصلاح القسم ✓'; ok++;
        } catch (err) { st.textContent = 'فشل: ' + (err.message || err); failed++; }
      } else st.textContent = 'موجود ✓';
      continue;
    }
    const uploaded = [];
    try {
      st.textContent = 'جارٍ الرفع…';
      const row = {
        title: it.title,
        author: it.author || null,
        description: it.description || null,
        category_id: await ensureCategory(it.category),
        sort_order: it.sort_order || 0,
        published: it.published !== false,
      };
      if (it.pdf) {
        const f = await fileFromImport(it.pdf, it.pdf_name);
        row.file_path = await upload(f, 'pdf'); uploaded.push(row.file_path);
        row.file_name = f.name; row.file_size = f.size;
      }
      if (it.source) {
        const f = await fileFromImport(it.source, it.source_name);
        row.source_path = await upload(f, 'source'); uploaded.push(row.source_path);
        row.source_name = f.name; row.source_size = f.size;
      }
      const lib = await api.admin('addBook', { row });
      categories = lib.categories; books = lib.books;
      st.textContent = 'تم ✓'; ok++;
    } catch (err) {
      await removeFiles(...uploaded);
      st.textContent = 'فشل: ' + (err.message || err); failed++;
    }
  }
  msg(out, `تم استيراد ${ok}${failed ? ` — وفشل ${failed}، اضغط «استيراد» مرة أخرى لإعادة المحاولة` : ''}`, !failed);
  await refresh();
  renderImport();
  btn.disabled = false;
};

// ---------------- النقل من Supabase (مرة واحدة) ----------------
const isOld = p => typeof p === 'string' && p.includes('.supabase.co/');
const pendingBooks = () => books.filter(b => [b.file_path, b.source_path, b.cover_path].some(isOld));

async function checkMigration() {
  let st;
  try { st = await api.migrate.status(); } catch { return; }
  const left = pendingBooks().length;
  if (!st.available && !left) { $('migratePanel').hidden = true; return; }
  $('migratePanel').hidden = false;
  $('migrateMeta').hidden = !st.available;
  $('migrateMeta').textContent = books.length ? '١) إعادة نقل البيانات من Supabase (يستبدل الموجود)' : '١) نقل الأقسام والكتب والملاحظات';
  $('migrateFiles').disabled = !left;
  $('migrateFiles').textContent = `٢) نقل الملفات إلى Vercel (${left} كتاب متبقٍ)`;
  if (!left && books.length) msg($('migrateMsg'), 'كل الملفات انتقلت إلى Vercel ✓ — يمكنك الآن حذف مشروع Supabase، وحذف SUPABASE_URL و SUPABASE_SERVICE_KEY من Vercel.', true);
}

$('migrateMeta').onclick = async () => {
  const out = $('migrateMsg');
  if (books.length && !confirm('المكتبة فيها بيانات بالفعل. استبدالها بنسخة Supabase؟')) return;
  $('migrateMeta').disabled = true;
  msg(out, 'جارٍ نقل البيانات…', true);
  try {
    const r = await api.migrate.run(books.length > 0);
    msg(out, `تم نقل ${r.categories} قسم و${r.books} كتاب و${r.notes} ملف ملاحظات ✓ — الآن اضغط «نقل الملفات».`, true);
    await refresh();
    await checkMigration();
  } catch (err) { msg(out, err.message); }
  $('migrateMeta').disabled = false;
};

$('migrateFiles').onclick = async () => {
  const out = $('migrateMsg'), btn = $('migrateFiles');
  btn.disabled = true;
  let ok = 0, failed = 0;
  const list = pendingBooks();
  for (const [i, b] of list.entries()) {
    msg(out, `جارٍ نقل «${b.title}» (${i + 1} من ${list.length})…`, true);
    const row = {}, uploaded = [];
    try {
      for (const [key, folder, nameKey] of [['file_path', 'pdf', 'file_name'], ['source_path', 'source', 'source_name'], ['cover_path', 'covers', null]]) {
        if (!isOld(b[key])) continue;
        const r = await fetch(b[key]);
        if (!r.ok) throw new Error(`تعذّر تحميل الملف من Supabase (${r.status})`);
        const blob = await r.blob();
        const name = (nameKey && b[nameKey]) || decodeURIComponent(b[key].split('/').pop());
        const file = new File([blob], name, { type: blob.type });
        row[key] = await upload(file, folder);
        uploaded.push(row[key]);
      }
      apply(await api.admin('updateBook', { id: b.id, row }));
      ok++;
    } catch (err) {
      console.error(err);
      await removeFiles(...uploaded);
      failed++;
    }
  }
  msg(out, `تم نقل ملفات ${ok} كتاب${failed ? ` — وفشل ${failed}، اضغط الزر مرة أخرى لإعادة المحاولة` : ''}`, !failed);
  await checkMigration();
};
