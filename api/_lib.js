// أدوات مشتركة لكل الـ API (الملفات اللي بتبدأ بـ _ مش بتبقى endpoints في Vercel)
// التخزين كله في Vercel Blob:
//   • ملفات PDF والمصادر والأغلفة: pdf/… source/… covers/…  (روابط عامة)
//   • بيانات المكتبة (الأقسام والكتب): data/<DATA_KEY>/library.json
//   • ملاحظات المشرف على كل كتاب: data/<DATA_KEY>/notes/<id>.json
import crypto from 'node:crypto';
import { get, put, del, BlobPreconditionFailedError } from '@vercel/blob';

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

// ---------------- قراءة وكتابة ملفات JSON ----------------
const dataPath = name => `data/${process.env.DATA_KEY}/${name}`;

async function readJson(name, fresh) {
  const r = await get(dataPath(name), { access: 'public', useCache: !fresh });
  if (!r || r.statusCode !== 200) return { data: null, etag: null };
  return { data: await new Response(r.stream).json(), etag: r.blob.etag };
}

async function writeJson(name, data, etag) {
  return put(dataPath(name), JSON.stringify(data), {
    access: 'public',
    contentType: 'application/json; charset=utf-8',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
    ...(etag ? { ifMatch: etag } : {}),
  });
}

export const emptyLibrary = () => ({ categories: [], books: [], nextCategoryId: 1, nextBookId: 1 });

export async function readLibrary(fresh = false) {
  const { data } = await readJson('library.json', fresh);
  return data || emptyLibrary();
}

/** تعديل المكتبة بأمان: يقرأ آخر نسخة، يعدّل، ويكتب — ولو حد تاني كتب في نفس اللحظة يعيد المحاولة */
export async function mutateLibrary(fn) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, etag } = await readJson('library.json', true);
    const lib = data || emptyLibrary();
    const result = await fn(lib);
    try {
      await writeJson('library.json', lib, etag);
      return { lib, result };
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError) continue;
      throw e;
    }
  }
  throw new Error('busy_try_again');
}

export async function readNotes(bookId) {
  const { data } = await readJson(`notes/${+bookId}.json`, true);
  return data;
}
export async function writeNotes(bookId, value) {
  await writeJson(`notes/${+bookId}.json`, value);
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
