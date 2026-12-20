// الاتصال بالسيرفر (Vercel Functions) بدل Supabase
// مكتبة الرفع بتتحمّل في صفحة الإدارة بس (وقت الرفع)

async function call(url, { method = 'GET', body } = {}) {
  const r = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await r.json(); } catch {}
  if (!r.ok) {
    const err = new Error(ERRORS[data.error] || data.error || `خطأ ${r.status}`);
    err.code = data.error;
    throw err;
  }
  return data;
}

const ERRORS = {
  bad_password: 'كلمة المرور غير صحيحة.',
  not_admin: 'انتهت جلسة المشرف، ادخل مرة أخرى.',
  blob_not_connected: 'لم يُربط مخزن Vercel Blob بالمشروع بعد (انظر README).',
  admin_password_missing: 'لم تُضبط كلمة مرور المشرف ADMIN_PASSWORD في Vercel (انظر README).',
  data_key_missing: 'لم يُضبط المتغير DATA_KEY في Vercel (انظر README).',
  already_has_data: 'المكتبة فيها بيانات بالفعل.',
  busy_try_again: 'السيرفر مشغول، حاول مرة أخرى.',
  read_failed: 'تعذّرت قراءة المكتبة، فلم يُحفظ شيء. حاول مرة أخرى بعد قليل.',
};

let meCache = null;
export const api = {
  /** المكتبة: all=true للمشرف (كل الكتب وأحدث نسخة) */
  library: (all = false) => call('/api/library' + (all ? `?all=1&t=${Date.now()}` : '')),
  me: () => (meCache ||= call('/api/auth').catch(() => ({ admin: false }))),
  login: async password => { meCache = null; return call('/api/auth', { method: 'POST', body: { action: 'login', password } }); },
  logout: async () => { meCache = null; return call('/api/auth', { method: 'POST', body: { action: 'logout' } }); },
  admin: (action, payload = {}) => call('/api/admin', { method: 'POST', body: { action, ...payload } }),
  notes: {
    get: bookId => call(`/api/annotations?book=${encodeURIComponent(bookId)}&t=${Date.now()}`),
    put: (bookId, data, updated_at) => call(`/api/annotations?book=${encodeURIComponent(bookId)}`, { method: 'PUT', body: { data, updated_at } }),
  },
  migrate: {
    status: () => call('/api/migrate'),
    run: (force = false) => call('/api/migrate', { method: 'POST', body: { force } }),
  },
  /** رفع ملف مباشرة من المتصفح إلى Vercel Blob، ويرجّع رابطه */
  async upload(file, folder, contentType) {
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
    const pathname = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { uploadPresigned } = await import('./vendor/blob-client.js');
    const r = await uploadPresigned(pathname, file, {
      access: 'public',
      handleUploadUrl: '/api/upload',
      contentType: contentType || file.type || 'application/octet-stream',
      multipart: file.size > 8 * 1024 * 1024,
    });
    return r.url;
  },
};
