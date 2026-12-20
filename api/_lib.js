// أدوات مشتركة لكل الـ API (الملفات اللي بتبدأ بـ _ مش بتبقى endpoints في Vercel)
// التخزين كله في Vercel Blob:
//   • ملفات PDF والمصادر والأغلفة: pdf/… source/… covers/…  (روابط عامة)
//   • بيانات المكتبة (الأقسام والكتب): data/<DATA_KEY>/library.json
//   • ملاحظات المشرف على كل كتاب: data/<DATA_KEY>/notes/<id>.json
import crypto from 'node:crypto';
import { get, put, del, list, head, BlobNotFoundError } from '@vercel/blob';

export const COOKIE = 'fasila_admin';
const YEAR = 365 * 24 * 3600;

export function send(res, status, body, headers = {}) {
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.status(status).json(body);
}

export function readBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return req.body;
}

export function configError() {
  if (!process.env.BLOB_STORE_ID && !process.env.BLOB_READ_WRITE_TOKEN) return 'blob_not_connected';
  if (!process.env.ADMIN_PASSWORD) return 'admin_password_missing';
  if (!process.env.DATA_KEY) return 'data_key_missing';
  return null;
}

// ---------------- دخول المشرف (كوكي موقّعة) ----------------
const secret = () => `${process.env.ADMIN_PASSWORD}|${process.env.DATA_KEY}`;
const sign = exp => crypto.createHmac('sha256', secret()).update(String(exp)).digest('hex');

export function sessionCookie() {
  const exp = Math.floor(Date.now() / 1000) + YEAR;
  return `${COOKIE}=${exp}.${sign(exp)}; Path=/; Max-Age=${YEAR}; HttpOnly; Secure; SameSite=Lax`;
}
export const clearCookie = `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

export function isAdmin(req) {
  if (configError()) return false;
  const raw = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (!raw) return false;
  const [exp, mac] = raw.slice(COOKIE.length + 1).split('.');
  if (!exp || !mac || +exp < Date.now() / 1000) return false;
  const good = sign(exp);
  return mac.length === good.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good));
}

export function checkPassword(pw) {
  const a = Buffer.from(String(pw || ''));
  const b = Buffer.from(String(process.env.ADMIN_PASSWORD || ''));
  return a.length === b.length && b.length > 0 && crypto.timingSafeEqual(a, b);
}

// ---------------- قراءة وكتابة بيانات المكتبة ----------------
// الـ CDN بتاع Vercel بيحتفظ بنسخة من أي ملف عام اتعدّل لمدة دقيقة. عشان كده:
//  • كل حفظ للمكتبة بيتكتب في ملف جديد برقم متسلسل: data/<KEY>/rev/00000001.json, 00000002.json …
//    الملف ده عمره ما بيتعدّل، فعمره ما بيرجع نسخة قديمة.
//  • أحدث رقم بنعرفه بـ head() (بيسأل التخزين نفسه مش الـ CDN): نبدأ من رقم تقريبي ونزوّد لحد ما نلاقي آخر واحد.
//  • الكتابة بـ allowOverwrite:false، فلو اتنين كتبوا نفس الرقم في نفس اللحظة التاني بيفشل ويعيد المحاولة.
//  • لو القراءة فشلت لأي سبب، ما بنكتبش أي حاجة (عشان ما نمسحش المكتبة بالغلط).
//  • بنحتفظ بآخر KEEP نسخة كنسخ احتياطية.
//  • data/<KEY>/library.json نسخة للزوار (ممكن تتأخر دقيقة) وفيها _rev كنقطة بداية للبحث.

const dataPath = name => `data/${process.env.DATA_KEY}/${name}`;
// الرابط الكامل للملف (head بيشتغل بالرابط الكامل بشكل مضمون)
export function fullUrl(pathname) {
  const raw = process.env.BLOB_STORE_ID || (process.env.BLOB_READ_WRITE_TOKEN || '').split('_')[3] || '';
  const id = raw.replace(/^store_/, '').toLowerCase();
  return `https://${id}.public.blob.vercel-storage.com/${pathname}`;
}
const revPath = n => dataPath(`rev/${String(n).padStart(8, '0')}.json`);
const KEEP = 20;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// قراءة عادية: null لو الملف مش موجود، وبتعيد المحاولة لو حصل عطل مؤقت في الشبكة
async function readUrl(urlOrPath) {
  let last;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await get(urlOrPath, { access: 'public' });
      if (!r || r.statusCode !== 200) return null;
      return await new Response(r.stream).json();
    } catch (e) { last = e; await sleep(250 * (i + 1)); }
  }
  throw last;
}

/** قراءة لازم تنجح: بيحاول كذا مرة، ولو فشلت بيرمي خطأ */
async function mustRead(urlOrPath) {
  let last;
  for (let i = 0; i < 6; i++) {
    try {
      const data = await readUrl(urlOrPath);
      if (data && Array.isArray(data.books) && Array.isArray(data.categories)) return data;
      last = new Error('empty_or_invalid');
    } catch (e) { last = e; }
    await sleep(300 * (i + 1));
  }
  console.error('mustRead failed', urlOrPath, last);
  throw new Error('read_failed');
}

export async function exists(pathname) {
  try { await head(fullUrl(pathname)); return true; }
  catch (e) {
    if (e instanceof BlobNotFoundError) return false;
    throw e;
  }
}

async function writeJson(pathname, data, { maxAge = 60, overwrite = true } = {}) {
  return put(pathname, JSON.stringify(data), {
    access: 'public',
    contentType: 'application/json; charset=utf-8',
    addRandomSuffix: false,
    allowOverwrite: overwrite,
    cacheControlMaxAge: maxAge,
  });
}

export { loadLatest };
export const dataPathFor = dataPath;
export const emptyLibrary = () => ({ categories: [], books: [], nextCategoryId: 1, nextBookId: 1 });

/** يرجّع { rev, lib } لأحدث نسخة. rev = 0 يعني لسه مافيش نسخ مرقّمة */
async function loadLatest() {
  const pub = await readUrl(dataPath('library.json')).catch(() => null);
  let n = Math.max(0, Number(pub?._rev) || 0);
  if (n > 0 && !(await exists(revPath(n)))) {
    // نقطة البداية اتمسحت (نادر جدًا): نرجع لورا لحد ما نلاقي نسخة موجودة
    while (n > 0 && !(await exists(revPath(n)))) n--;
  }
  while (await exists(revPath(n + 1))) n++;
  if (n > 0) return { rev: n, lib: await mustRead(revPath(n)) };

  // مافيش نسخ مرقّمة: أول تشغيل، أو جاي من نسخة أقدم من الكود
  const legacy = await legacyLatest();
  if (legacy) return { rev: 0, lib: legacy };
  if (pub) return { rev: 0, lib: pub };
  if (await exists(dataPath('library.json'))) return { rev: 0, lib: await mustRead(dataPath('library.json')) };
  return { rev: 0, lib: emptyLibrary() };
}

// النسخة اللي كانت قبل كده بتحفظ في data/<KEY>/lib/<وقت>.json
async function legacyLatest() {
  const { blobs } = await list({ prefix: dataPath('lib/'), limit: 1000 });
  if (!blobs.length) return null;
  blobs.sort((a, b) => a.pathname.localeCompare(b.pathname));
  return mustRead(blobs[blobs.length - 1].url);
}

/** fresh=true: أحدث نسخة فعلًا (للمشرف)، fresh=false: نسخة الزوار السريعة */
export async function readLibrary(fresh = false) {
  if (!fresh) {
    const pub = await readUrl(dataPath('library.json')).catch(() => null);
    if (pub) return pub;
  }
  return (await loadLatest()).lib;
}

let chain = Promise.resolve();
/** تعديل المكتبة بأمان */
export function mutateLibrary(fn) {
  const run = chain.then(async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { rev, lib } = await loadLatest();
      const result = await fn(lib);
      lib._rev = rev + 1;
      try {
        await writeJson(revPath(rev + 1), lib, { maxAge: 2592000, overwrite: false });
      } catch (e) {
        // لو الرقم ده اتكتب فعلًا (حد تاني سبقنا) نعيد بأحدث نسخة، غير كده نظهر الخطأ الحقيقي
        console.warn('rev write failed', rev + 1, e?.name, e?.message);
        if (await exists(revPath(rev + 1)).catch(() => false)) {
          await sleep(200 * (attempt + 1));
          continue;
        }
        throw new Error('save_failed: ' + (e?.message || e));
      }
      await writeJson(dataPath('library.json'), lib, { maxAge: 60 }).catch(e => console.warn('public copy', e));
      const old = rev + 1 - KEEP;
      if (old > 0) await del(revPath(old)).catch(() => {});
      return { lib, result };
    }
    throw new Error('busy_try_again');
  });
  chain = run.catch(() => {});
  return run;
}

// الملاحظات: ملف واحد لكل كتاب (ممكن يتأخر دقيقة بين جهازين، وده مش بيضيّع حاجة لأن الأحدث هو اللي بيكسب)
export async function readNotes(bookId) {
  return readUrl(dataPath(`notes/${+bookId}.json`));
}
export async function writeNotes(bookId, value) {
  await writeJson(dataPath(`notes/${+bookId}.json`), value, { maxAge: 60 });
}

// حذف ملفات من Blob (روابط Supabase القديمة بتتساب زي ما هي)
export async function deleteBlobs(urls) {
  const list = (urls || []).filter(u => typeof u === 'string' && u.includes('.blob.vercel-storage.com'));
  if (list.length) await del(list);
}

// ترتيب ثابت زي اللي كان في Supabase
export function sortLibrary(lib) {
  lib.categories.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || a.id - b.id);
  lib.books.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || String(b.created_at).localeCompare(String(a.created_at)));
  return lib;
}
