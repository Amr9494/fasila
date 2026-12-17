// الوضع الليلي: يُطبَّق قبل رسم الصفحة لتجنّب الوميض
(function () {
  var saved = null;
  try { saved = localStorage.getItem('fasila-theme'); } catch (e) {}
  var dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  window.toggleTheme = function () {
    var now = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', now);
    try { localStorage.setItem('fasila-theme', now); } catch (e) {}
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', now === 'dark' ? '#121815' : '#2f6b4f');
  };
})();
