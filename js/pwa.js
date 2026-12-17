// تسجيل عامل الخدمة + زر «تثبيت التطبيق»
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

const btn = document.getElementById('installBtn');
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
let deferred = null;

// أندرويد وكروم وإيدج على الحاسوب
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferred = e;
  if (btn) btn.hidden = false;
});

// آيفون وآيباد: لا يوجد تثبيت تلقائي، فنعرض طريقة الإضافة يدويًا
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (btn && isIOS && !standalone) btn.hidden = false;

btn?.addEventListener('click', async () => {
  if (deferred) {
    deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    btn.hidden = true;
  } else if (isIOS) {
    document.getElementById('iosHint')?.showModal();
  }
});

window.addEventListener('appinstalled', () => { if (btn) btn.hidden = true; });
