// ملاحظات المشرف (تظليل ومربعات نص) لكل كتاب، عشان تتزامن بين أجهزته
import { send, readBody, isAdmin, readNotes, writeNotes } from './_lib.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!isAdmin(req)) return send(res, 401, { error: 'not_admin' });
  const book = +(req.query?.book ?? readBody(req).book);
  if (!book) return send(res, 400, { error: 'bad_request' });
  try {
    if (req.method === 'GET') return send(res, 200, (await readNotes(book)) || { data: null, updated_at: null });
    if (req.method === 'PUT' || req.method === 'POST') {
      const { data, updated_at } = readBody(req);
      if (!Array.isArray(data)) return send(res, 400, { error: 'bad_request' });
      await writeNotes(book, { data, updated_at: updated_at || new Date().toISOString() });
      return send(res, 200, { ok: true });
    }
    send(res, 405, { error: 'method_not_allowed' });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'failed' });
  }
}
