// المكتبة: للزوار الكتب المنشورة بس (ومتخزنة في الكاش دقيقتين)، وللمشرف كل حاجة وأحدث نسخة
import { send, isAdmin, readLibrary, sortLibrary, configError } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed' });
  const cfg = configError();
  if (cfg) return send(res, 500, { error: cfg }, { 'Cache-Control': 'no-store' });
  const wantAll = 'all' in (req.query || {});
  try {
    if (wantAll) {
      if (!isAdmin(req)) return send(res, 401, { error: 'not_admin' }, { 'Cache-Control': 'no-store' });
      const lib = sortLibrary(await readLibrary(true));
      return send(res, 200, { categories: lib.categories, books: lib.books }, { 'Cache-Control': 'private, no-store' });
    }
    const lib = sortLibrary(await readLibrary(false));
    send(res, 200, { categories: lib.categories, books: lib.books.filter(b => b.published) }, {
      'Cache-Control': 'public, max-age=0, s-maxage=120, stale-while-revalidate=86400',
    });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'read_failed' }, { 'Cache-Control': 'no-store' });
  }
}
