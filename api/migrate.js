// نقل لمرة واحدة من Supabase: الأقسام والكتب والملاحظات (الملفات نفسها بيرفعها المتصفح بعد كده)
// محتاج مؤقتًا في Vercel: SUPABASE_URL و SUPABASE_SERVICE_KEY — امسحهم بعد ما النقل يخلص
import { send, readBody, isAdmin, mutateLibrary, readLibrary, writeNotes, sortLibrary } from './_lib.js';

const BUCKET = 'fasila';
const sbUrl = () => (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const sbKey = () => process.env.SUPABASE_SERVICE_KEY || '';

async function sbSelect(table) {
  // المفاتيح الجديدة (sb_secret_…) بتتبعت في apikey بس، والقديمة (JWT) في الاتنين
  const headers = { apikey: sbKey() };
  if (!sbKey().startsWith('sb_')) headers.Authorization = `Bearer ${sbKey()}`;
  const r = await fetch(`${sbUrl()}/rest/v1/${table}?select=*`, { headers });
  if (!r.ok) throw new Error(`تعذّرت قراءة ${table} من Supabase (${r.status})`);
  return r.json();
}
const publicUrl = p => (p ? `${sbUrl()}/storage/v1/object/public/${BUCKET}/${p.split('/').map(encodeURIComponent).join('/')}` : null);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!isAdmin(req)) return send(res, 401, { error: 'not_admin' });
  const available = Boolean(sbUrl() && sbKey());

  if (req.method === 'GET') {
    const lib = await readLibrary(true);
    const pending = lib.books.filter(b => [b.file_path, b.source_path, b.cover_path].some(p => p && p.includes('.supabase.co/'))).length;
    return send(res, 200, { available, books: lib.books.length, pending });
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  if (!available) return send(res, 400, { error: 'ضيف SUPABASE_URL و SUPABASE_SERVICE_KEY في Vercel الأول' });

  const { force } = readBody(req);
  try {
    const [cats, books, notes] = await Promise.all([
      sbSelect('categories'),
      sbSelect('books'),
      sbSelect('annotations').catch(() => []),
    ]);
    const { lib } = await mutateLibrary(lib => {
      if (lib.books.length && !force) throw new Error('already_has_data');
      lib.categories = cats.map(c => ({ id: c.id, name: c.name, description: c.description, sort_order: c.sort_order || 0, created_at: c.created_at }));
      lib.books = books.map(b => ({
        id: b.id, title: b.title, author: b.author, description: b.description, category_id: b.category_id,
        file_path: publicUrl(b.file_path), file_name: b.file_name, file_size: b.file_size,
        source_path: publicUrl(b.source_path), source_name: b.source_name, source_size: b.source_size,
        cover_path: publicUrl(b.cover_path), published: b.published, sort_order: b.sort_order || 0,
        created_at: b.created_at, updated_at: b.updated_at,
      }));
      lib.nextCategoryId = Math.max(0, ...lib.categories.map(c => c.id)) + 1;
      lib.nextBookId = Math.max(0, ...lib.books.map(b => b.id)) + 1;
    });
    // الملاحظات: لو فيه أكتر من نسخة لنفس الكتاب ناخد الأحدث
    const latest = new Map();
    for (const n of notes) {
      const cur = latest.get(n.book_id);
      if (!cur || String(n.updated_at) > String(cur.updated_at)) latest.set(n.book_id, n);
    }
    for (const n of latest.values()) await writeNotes(n.book_id, { data: n.data || [], updated_at: n.updated_at });
    sortLibrary(lib);
    send(res, 200, { categories: lib.categories.length, books: lib.books.length, notes: latest.size });
  } catch (e) {
    console.error(e);
    send(res, 400, { error: e.message || 'failed' });
  }
}
