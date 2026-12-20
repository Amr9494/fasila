// كل تعديلات المشرف على الأقسام والكتب
import { send, readBody, isAdmin, mutateLibrary, deleteBlobs, sortLibrary } from './_lib.js';

const BOOK_FIELDS = ['title', 'author', 'description', 'category_id', 'file_path', 'file_name', 'file_size',
  'source_path', 'source_name', 'source_size', 'cover_path', 'published', 'sort_order'];
const CAT_FIELDS = ['name', 'description', 'sort_order'];
const pick = (obj, keys) => Object.fromEntries(keys.filter(k => obj && k in obj).map(k => [k, obj[k]]));

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  if (!isAdmin(req)) return send(res, 401, { error: 'not_admin' });
  const { action, id, row, urls } = readBody(req);
  const now = new Date().toISOString();
  let toDelete = [];

  try {
    if (action === 'deleteFiles') {
      await deleteBlobs(urls);
      return send(res, 200, { ok: true });
    }

    const { lib, result } = await mutateLibrary(lib => {
      switch (action) {
        case 'addBook': {
          if (!row?.title?.trim()) throw new Error('العنوان مطلوب');
          const book = {
            id: lib.nextBookId++, title: '', author: null, description: null, category_id: null,
            file_path: null, file_name: null, file_size: null, source_path: null, source_name: null,
            source_size: null, cover_path: null, published: true, sort_order: 0,
            ...pick(row, BOOK_FIELDS), created_at: now, updated_at: now,
          };
          lib.books.push(book);
          return book;
        }
        case 'updateBook': {
          const b = lib.books.find(x => x.id === +id);
          if (!b) throw new Error('الكتاب غير موجود');
          Object.assign(b, pick(row, BOOK_FIELDS), { updated_at: now });
          return b;
        }
        case 'deleteBook': {
          const i = lib.books.findIndex(x => x.id === +id);
          if (i < 0) return null;
          const [b] = lib.books.splice(i, 1);
          toDelete = [b.file_path, b.source_path, b.cover_path];
          return b;
        }
        case 'addCategory': {
          if (!row?.name?.trim()) throw new Error('اسم القسم مطلوب');
          const c = { id: lib.nextCategoryId++, name: '', description: null, sort_order: 0, ...pick(row, CAT_FIELDS), created_at: now };
          lib.categories.push(c);
          return c;
        }
        case 'updateCategory': {
          const c = lib.categories.find(x => x.id === +id);
          if (!c) throw new Error('القسم غير موجود');
          Object.assign(c, pick(row, CAT_FIELDS));
          return c;
        }
        case 'deleteCategory': {
          lib.categories = lib.categories.filter(x => x.id !== +id);
          for (const b of lib.books) if (b.category_id === +id) b.category_id = null;
          return null;
        }
        default:
          throw new Error('bad_action');
      }
    });
    if (toDelete.length) await deleteBlobs(toDelete);
    sortLibrary(lib);
    send(res, 200, { item: result, categories: lib.categories, books: lib.books });
  } catch (e) {
    console.error(e);
    send(res, 400, { error: e.message || 'failed' });
  }
}
