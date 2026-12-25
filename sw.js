// عامل الخدمة: يجعل الموقع قابلًا للتثبيت كتطبيق، ويفتح الواجهة بسرعة.
// الصفحات والأكواد: الشبكة أولًا ثم النسخة المحفوظة عند انقطاع الإنترنت.
// ملفات PDF التي فُتحت للقراءة تُحفظ ليمكن قراءتها لاحقًا دون إنترنت.
const VERSION = 'fasila-v18';
const SHELL = [
  '/', '/index.html', '/read.html', '/mutoon.html',
  '/css/style.css', '/css/mutoon.css', '/js/app.js', '/js/common.js', '/js/api.js', '/js/vendor/blob-client.js', '/js/reader.js', '/js/notes.js', '/js/export.js', '/js/mutoon.js', '/css/textlayer.css', '/js/pwa.js',
  '/data/mutoon/index.json',
  '/assets/icon.svg', '/assets/icon-192.png', '/manifest.webmanifest',
];
const PDF_CACHE = 'fasila-pdfs';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k !== VERSION && k !== PDF_CACHE).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // ملفات PDF على Vercel Blob (أو Supabase قبل النقل)
  const isStore = url.hostname.endsWith('.blob.vercel-storage.com') || url.pathname.includes('/storage/v1/object/public/');
  if (isStore && url.pathname.endsWith('.pdf') && !url.search) {
    // طلبات Range للتحميل التدريجي تمر مباشرة للشبكة، مع الرجوع للكاش فقط عند انقطاع الاتصال
    if (req.headers.has('range')) {
      e.respondWith(fetch(req).catch(() => caches.open(PDF_CACHE).then(c => c.match(req.url))));
      return;
    }
    e.respondWith(caches.open(PDF_CACHE).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.status === 200) c.put(req, res.clone());
      return res;
    }));
    return;
  }

  // ملفات الموقع نفسه: الشبكة أولًا (باستثناء ملفات الصوت حتى لا يتعارض الكاش مع طلبات Range)
  if (url.origin === location.origin && !url.pathname.startsWith('/admin') && !url.pathname.startsWith('/import/') && !url.pathname.startsWith('/api/') && !url.pathname.startsWith('/audio/')) {
    e.respondWith(
      fetch(req).then(res => {
        if (res.ok) caches.open(VERSION).then(c => c.put(req, res.clone()));
        return res;
      }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('/')))
    );
  }
});
