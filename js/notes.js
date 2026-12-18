// تظليل ومربعات نص على صفحات الـPDF.
// تُحفظ على الجهاز دائمًا، وتُزامَن عبر Supabase إذا كان المشرف مسجّل الدخول.
import { sb } from './common.js';

const uid = () => Math.random().toString(36).slice(2, 10);

export function setupNotes({ bookId, pageEls, box }) {
  const KEY = `fasila-notes-${bookId}`;
  let items = [];           // {id, p, t:'h'|'n', x, y, w, h, text}
  let updated = 0;
  let mode = null;          // null | 'h' | 'n' | 'e'
  let admin = false, syncTimer = null;

  // ---------- واجهة ----------
  const bar = document.querySelector('.reader-bar');
  const toggle = document.createElement('button');
  toggle.className = 'btn'; toggle.id = 'notesBtn'; toggle.textContent = '✎ ملاحظات';
  bar.insertBefore(toggle, document.getElementById('dl'));

  const tools = document.createElement('div');
  tools.className = 'note-tools';
  tools.innerHTML = `
    <button data-m="h" class="on">🖍 تظليل</button>
    <button data-m="n">✚ نص</button>
    <button data-m="e">⌫ مسح</button>
    <button data-done>تم</button>
    <span class="note-status"></span>`;
  document.body.appendChild(tools);
  const status = tools.querySelector('.note-status');

  function setMode(m) {
    mode = m;
    document.body.classList.toggle('annotating', !!m);
    document.body.classList.toggle('mode-e', m === 'e');
    tools.classList.toggle('open', !!m);
    tools.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === m));
    if (m) bar.classList.remove('hide'), bar.style.marginTop = '0';
  }
  toggle.onclick = () => setMode(mode ? null : 'h');
  tools.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-done')) setMode(null); else setMode(b.dataset.m);
  });

  // ---------- رسم ----------
  const layerOf = el => {
    let l = el.querySelector('.notes');
    if (!l) { l = document.createElement('div'); l.className = 'notes'; el.appendChild(l); bindLayer(l, +el.dataset.n); }
    return l;
  };
  const pct = v => `${(v * 100).toFixed(3)}%`;

  function drawPage(n) {
    const el = pageEls[n - 1]; if (!el) return;
    const l = layerOf(el);
    l.querySelectorAll('.hl, .note').forEach(x => x.remove());
    for (const it of items.filter(i => i.p === n)) l.appendChild(makeEl(it));
  }
  const drawAll = () => pageEls.forEach((_, i) => drawPage(i + 1));

  function makeEl(it) {
    const d = document.createElement('div');
    d.dataset.id = it.id;
    d.style.left = pct(it.x); d.style.top = pct(it.y);
    if (it.t === 'h') {
      d.className = 'hl';
      d.style.width = pct(it.w); d.style.height = pct(it.h);
    } else {
      d.className = 'note';
      const ta = document.createElement('textarea');
      ta.value = it.text || ''; ta.dir = 'auto'; ta.rows = 1;
      ta.placeholder = 'اكتب ملاحظتك…';
      const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
      ta.addEventListener('input', () => { it.text = ta.value; fit(); save(); });
      ta.addEventListener('blur', () => { if (!ta.value.trim()) remove(it.id); });
      d.appendChild(ta);
      requestAnimationFrame(fit);
    }
    return d;
  }

  function remove(id) { items = items.filter(i => i.id !== id); save(); drawAll(); }

  // ---------- التفاعل ----------
  function bindLayer(l, n) {
    let start = null, ghost = null;
    const pos = e => {
      const r = l.getBoundingClientRect();
      return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
               y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
    };
    l.addEventListener('pointerdown', e => {
      if (!mode) return;
      const hit = e.target.closest('.hl, .note');
      if (mode === 'e') { if (hit) { e.preventDefault(); remove(hit.dataset.id); } return; }
      if (hit && hit.classList.contains('note')) return;      // تعديل النص
      e.preventDefault();
      if (mode === 'n') return;                                 // يُنشأ عند click
      start = pos(e);
      ghost = document.createElement('div'); ghost.className = 'hl';
      l.appendChild(ghost);
      l.setPointerCapture(e.pointerId);
    });
    // مربع النص يُنشأ عند النقر ليُفتح لوح المفاتيح على الموبايل
    l.addEventListener('click', e => {
      if (mode !== 'n' || e.target.closest('.note')) return;
      const p = pos(e);
      const it = { id: uid(), p: n, t: 'n', x: Math.min(p.x, 0.75), y: p.y, text: '' };
      items.push(it); drawPage(n);
      l.querySelector(`[data-id="${it.id}"] textarea`)?.focus();
    });
    l.addEventListener('pointermove', e => {
      if (!start) return;
      const p = pos(e);
      Object.assign(ghost.style, {
        left: pct(Math.min(start.x, p.x)), top: pct(Math.min(start.y, p.y)),
        width: pct(Math.abs(p.x - start.x)), height: pct(Math.abs(p.y - start.y)),
      });
    });
    const end = e => {
      if (!start) return;
      const p = pos(e);
      ghost.remove();
      const w = Math.abs(p.x - start.x), h = Math.abs(p.y - start.y);
      if (w > 0.01) {
        // سحب أفقي بلا ارتفاع يكفي لتظليل سطر
        const hh = Math.max(h, 0.018);
        const y = h < 0.018 ? Math.min(start.y, p.y) - hh / 2 : Math.min(start.y, p.y);
        items.push({ id: uid(), p: n, t: 'h', x: Math.min(start.x, p.x), y, w, h: hh });
        save(); drawPage(n);
      }
      start = null;
    };
    l.addEventListener('pointerup', end);
    l.addEventListener('pointercancel', () => { ghost?.remove(); start = null; });
  }

  // ---------- الحفظ ----------
  function save() {
    updated = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify({ updated, items })); } catch {}
    if (admin) {
      status.textContent = '…';
      clearTimeout(syncTimer);
      syncTimer = setTimeout(push, 1200);
    } else status.textContent = 'محفوظ على هذا الجهاز';
  }

  async function push() {
    const { error } = await sb.from('annotations').upsert(
      { book_id: +bookId, data: items, updated_at: new Date(updated).toISOString() },
      { onConflict: 'book_id,owner' });
    status.textContent = error ? 'محفوظ على الجهاز فقط' : 'محفوظ ومزامَن ☁';
    if (error) console.warn(error);
  }

  async function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s) { items = s.items || []; updated = s.updated || 0; }
    } catch {}
    status.textContent = 'محفوظ على هذا الجهاز';
    drawAll();
    // مزامنة المشرف
    try {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return;
      const { data: isAdmin } = await sb.rpc('is_admin');
      if (!isAdmin) return;
      admin = true;
      const { data, error } = await sb.from('annotations')
        .select('data, updated_at').eq('book_id', bookId).maybeSingle();
      if (error) { status.textContent = 'محفوظ على الجهاز فقط'; console.warn(error); return; }
      const remoteT = data ? Date.parse(data.updated_at) : 0;
      if (data && remoteT > updated) {
        items = data.data || []; updated = remoteT;
        try { localStorage.setItem(KEY, JSON.stringify({ updated, items })); } catch {}
        drawAll();
      } else if (items.length && remoteT < updated) {
        await push();
      }
      status.textContent = 'محفوظ ومزامَن ☁';
    } catch (e) { console.warn(e); }
  }

  load();
  return { drawPage };
}
