// بيدّي المتصفح إذن مؤقت يرفع ملف مباشرة على Vercel Blob (للمشرف بس)
import { handleUpload } from '@vercel/blob/client';
import { send, readBody, isAdmin } from './_lib.js';

const ALLOWED = /^(pdf|source|covers)\/[A-Za-z0-9._-]+$/;

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  try {
    const json = await handleUpload({
      request: req,
      body: readBody(req),
      onBeforeGenerateToken: async pathname => {
        if (!isAdmin(req)) throw new Error('not_admin');
        if (!ALLOWED.test(pathname)) throw new Error('bad_path');
        return { addRandomSuffix: false, allowOverwrite: false, maximumSizeInBytes: 200 * 1024 * 1024 };
      },
    });
    send(res, 200, json);
  } catch (e) {
    send(res, 400, { error: e.message || 'upload_failed' });
  }
}
