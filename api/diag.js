// صفحة تشخيص (للمشرف بس): بتجرّب كل عمليات التخزين وتقول إيه اللي شغال وإيه اللي لأ
import { get, put, del, list, head } from '@vercel/blob';
import { isAdmin, fullUrl, dataPathFor, loadLatest, exists } from './_lib.js';

async function step(name, fn) {
  const t = Date.now();
  try {
    const result = await fn();
    return { step: name, ok: true, ms: Date.now() - t, result };
  } catch (e) {
    return { step: name, ok: false, ms: Date.now() - t, error: `${e?.name || 'Error'}: ${e?.message || e}` };
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (!isAdmin(req)) return res.status(401).end(JSON.stringify({ error: 'ادخل على /admin.html الأول بكلمة السر، وبعدين افتح الصفحة دي' }));
  const p = dataPathFor(`diag/${Date.now()}.json`);
  const out = [];
  out.push({ step: 'env', BLOB_STORE_ID: !!process.env.BLOB_STORE_ID, BLOB_READ_WRITE_TOKEN: !!process.env.BLOB_READ_WRITE_TOKEN, DATA_KEY: !!process.env.DATA_KEY, OIDC_header: !!req.headers['x-vercel-oidc-token'], url_sample: fullUrl('x').replace(/\/x$/, '') });
  out.push(await step('list data', async () => (await list({ prefix: dataPathFor(''), limit: 1000 })).blobs.map(b => b.pathname.split('/').slice(2).join('/'))));
  out.push(await step('put new', async () => (await put(p, '{"t":1}', { access: 'public', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json', cacheControlMaxAge: 60 })).url));
  out.push(await step('head full url', async () => (await head(fullUrl(p))).pathname));
  out.push(await step('head pathname', async () => (await head(p)).pathname));
  out.push(await step('exists()', () => exists(p)));
  out.push(await step('get', async () => { const r = await get(p, { access: 'public' }); return r ? await new Response(r.stream).text() : null; }));
  out.push(await step('put again (should fail: exists)', async () => (await put(p, '{"t":2}', { access: 'public', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json' })).url));
  out.push(await step('del', async () => { await del(fullUrl(p)); return 'deleted'; }));
  out.push(await step('loadLatest', async () => { const { rev, lib } = await loadLatest(); return { rev, categories: lib.categories.length, books: lib.books.length }; }));
  res.status(200).end(JSON.stringify(out, null, 2));
}
