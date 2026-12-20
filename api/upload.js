// بيدّي المتصفح رابط رفع مؤقت وموقّع، يرفع بيه الملف مباشرة على Vercel Blob (للمشرف بس)
// بيشتغل بطريقة Vercel الجديدة (BLOB_STORE_ID + OIDC) وكمان بالقديمة (BLOB_READ_WRITE_TOKEN)
import { handleUploadPresigned } from '@vercel/blob/client';
import { issueSignedToken } from '@vercel/blob';
import { send, readBody, isAdmin } from './_lib.js';

const ALLOWED = /^(pdf|source|covers)\/[A-Za-z0-9._-]+$/;
const MAX = 200 * 1024 * 1024;

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  try {
    const json = await handleUploadPresigned({
      request: req,
      body: readBody(req),
      getSignedToken: async pathname => {
        if (!isAdmin(req)) throw new Error('not_admin');
        if (!ALLOWED.test(pathname)) throw new Error('bad_path');
        const token = await issueSignedToken({
          pathname,
          operations: ['put'],
          maximumSizeInBytes: MAX,
          validUntil: Date.now() + 60 * 60 * 1000,
        });
        return { token, urlOptions: { addRandomSuffix: false, allowOverwrite: false, maximumSizeInBytes: MAX } };
      },
    });
    send(res, 200, json);
  } catch (e) {
    console.error(e);
    send(res, 400, { error: e.message || 'upload_failed' });
  }
}
