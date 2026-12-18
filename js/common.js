import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY, BUCKET } from './config.js';

export const configured =
  !SUPABASE_URL.includes('YOUR-PROJECT') && !SUPABASE_ANON_KEY.includes('YOUR-ANON-KEY');

export const sb = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
export { BUCKET };

export function publicUrl(path) {
  if (!path) return '';
  return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

const arDigits = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);

export function fmtSize(bytes) {
  if (!bytes) return '';
  const mb = bytes / 1048576;
  if (mb >= 1) return arDigits(mb.toFixed(1).replace('.', '٫')) + ' م.ب';
  return arDigits(Math.max(1, Math.round(bytes / 1024))) + ' ك.ب';
}

export function fmtNum(n) { return arDigits(n); }

// إزالة التشكيل وتوحيد الألف والياء والتاء المربوطة لتحسين البحث
export function normalize(s) {
  return String(s ?? '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .trim();
}

// تحميل الملف باسمه الأصلي (العربي) عبر blob، لأن خاصية download لا تعمل مع روابط نطاق آخر
export async function downloadFile(path, name) {
  const url = publicUrl(path);
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status);
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name || path.split('/').pop();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch {
    window.open(url + '?download=', '_blank');
  }
}

// مشاركة رابط ملف أو قسم: قائمة المشاركة في الجوال، أو نسخ الرابط في الحاسوب
export const ICON_SHARE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';

export async function shareLink({ title, text, url }) {
  if (navigator.share) {
    try { await navigator.share({ title, text, url }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('تم نسخ الرابط، الصقه لمن تريد');
  } catch {
    prompt('انسخ هذا الرابط:', url);
  }
}

export function toast(msg) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2600);
}

export const LOGO_SVG = `
<svg viewBox="0 0 64 64" aria-hidden="true">
  <path d="M32 58V30" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" fill="none"/>
  <path d="M32 34c-2-10-10-16-20-16 1 10 9 17 20 16z" fill="currentColor" opacity=".85"/>
  <path d="M32 28c2-11 10-18 21-18-1 11-9 19-21 18z" fill="currentColor"/>
  <path d="M20 58h24" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>
</svg>`;
