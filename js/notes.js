// تظليل النص وإضافة الملاحظات على صفحات الـPDF، مثل برامج قراءة الـPDF:
// - حدّد كلامًا ← تظهر قائمة: «تظليل» أو «تظليل + ملاحظة».
// - اضغط على تظليل موجود ← «ملاحظة» أو «حذف».
// - اضغط مطوّلًا (أو زر الفأرة الأيمن) في أي مكان ← «إضافة ملاحظة هنا».
// تُحفظ على الجهاز دائمًا، وتُزامَن عبر Supabase إذا كان المشرف مسجّل الدخول.
import { sb } from './common.js';

const uid = () => Math.random().toString(36).slice(2, 10);
const pct = v => `${(v * 100).toFixed(3)}%`;
const arNum = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
export const COLORS = {
  y: { bg: 'rgba(255,214,0,.45)',  solid: '#e0b400', name: 'أصفر' },
  g: { bg: 'rgba(60,200,90,.38)',  solid: '#2e9e4f', name: 'أخضر' },
  r: { bg: 'rgba(240,70,70,.33)',  solid: '#d63c3c', name: 'أحمر' },
  b: { bg: 'rgba(60,140,255,.33)', solid: '#2f7be0', name: 'أزرق' },
};

export const INK = { k: '#222222', b: '#1e5bd8', r: '#d63c3c', g: '#2e9e4f' };
const SIZES = { s: 0.0016, m: 0.003, l: 0.006 };       // سُمك الخط كنسبة من عرض الصفحة
const NS = 'http://www.w3.org/2000/svg';

export function setupNotes({ bookId, pageEls, box, ratio = 1.414 }) {
  const KEY = `fasila-notes-${bookId}`;
  let items = [];   // {id,p,t:'h',r:[[x,y,w,h]…],note?} | {id,p,t:'n',x,y,text}
  let updated = 0, admin = false, syncTimer = null;
  // ---------- إعدادات القلم ----------
  const prefs = (() => { try { return JSON.parse(localStorage.getItem('fasila-pen') || '{}'); } catch { return {}; } })();
  let pen = false, tool = 'pen', inkColor = prefs.c || 'b', inkSize = prefs.s || 'm', finger = !!prefs.f;
  const savePrefs = () => { try { localStorage.setItem('fasila-pen', JSON.stringify({ c: inkColor, s: inkSize, f: finger })); } catch {} };
  let lastColor = 'y';
  try { lastColor = localStorage.getItem('fasila-hl-color') || 'y'; } catch {}

  // ---------- مؤشر الحفظ في الشريط ----------
  const status = document.createElement('span');
  status.className = 'note-status';
  document.querySelector('.reader-bar').insertBefore(status, document.getElementById('dl'));
  const setStatus = (icon, tip) => { status.textContent = icon; status.title = tip; };

  // ---------- القائمة المنبثقة ----------
  const pop = document.createElement('div');
  pop.className = 'pop';
  document.body.appendChild(pop);
  // منع ضياع التحديد عند الضغط على أزرار القائمة
  pop.addEventListener('pointerdown', e => e.preventDefault());
  pop.addEventListener('mousedown', e => e.preventDefault());

  function showPop(buttons, x, y, below = true) {
    pop.innerHTML = '';
    for (const [label, fn, cls, color] of buttons) {
      const b = document.createElement('button');
      b.textContent = label;
      if (cls) b.className = cls;
      if (color) { b.style.background = COLORS[color].solid; b.title = COLORS[color].name; b.setAttribute('aria-label', COLORS[color].name); }
      b.onclick = () => { hidePop(); fn(); };
      pop.appendChild(b);
    }
    pop.classList.add('open');
    const w = pop.offsetWidth, h = pop.offsetHeight;
    let top = below ? y + 10 : y - h - 10;
    if (top + h > innerHeight - 8) top = y - h - 10;
    if (top < 8) top = 8;
    pop.style.top = `${top}px`;
    pop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, x - w / 2))}px`;
  }
  function hidePop() { pop.classList.remove('open'); }
  box.addEventListener('scroll', hidePop, { passive: true });

  // ---------- طبقات الصفحة ----------
  function layers(el) {
    let hl = el.querySelector('.hls'), nt = el.querySelector('.notes');
    if (!hl) {
      hl = document.createElement('div'); hl.className = 'hls';
      el.insertBefore(hl, el.querySelector('canvas')?.nextSibling || el.firstChild);
      const ink = document.createElementNS(NS, 'svg');
      ink.setAttribute('class', 'ink');
      ink.setAttribute('viewBox', `0 0 1 ${ratio}`);
      ink.setAttribute('preserveAspectRatio', 'none');
      el.appendChild(ink);
      nt = document.createElement('div'); nt.className = 'notes';
      el.appendChild(nt);
      const cap = document.createElement('div'); cap.className = 'inkcap';
      el.appendChild(cap);
      bindPage(el);
      bindInk(el, cap, ink);
    }
    return { hl, nt };
  }

  function drawPage(n) {
    const el = pageEls[n - 1]; if (!el) return;
    const { hl, nt } = layers(el);
    hl.innerHTML = ''; nt.innerHTML = '';
    const ink = el.querySelector('svg.ink'); ink.innerHTML = '';
    for (const it of items) {
      if (it.p !== n) continue;
      if (it.t === 'd') {
        const path = document.createElementNS(NS, 'path');
        path.dataset.id = it.id;
        path.setAttribute('d', pathD(it.pts));
        path.setAttribute('stroke', INK[it.c] || INK.k);
        path.setAttribute('stroke-width', it.w || SIZES.m);
        ink.appendChild(path);
        continue;
      }
      if (it.t === 'h') {
        for (const [x, y, w, h] of it.r) {
          const d = document.createElement('div');
          d.className = 'hl'; d.dataset.id = it.id;
          d.style.background = (COLORS[it.c] || COLORS.y).bg;
          Object.assign(d.style, { left: pct(x), top: pct(y), width: pct(w), height: pct(h) });
          hl.appendChild(d);
        }
        if (it.note != null) nt.appendChild(makeMarker(it));
      } else {
        nt.appendChild(makeNote(it, it.x, it.y, false));
      }
    }
  }
  const drawAll = () => pageEls.forEach((_, i) => drawPage(i + 1));
  // تُستدعى عند تغيّر ترتيب عناصر الصفحة بعد الرسم
  function keepOnTop(el) { const nt = el.querySelector('.notes'); if (nt) el.appendChild(nt); }

  // مربع نص (ملاحظة حرّة، أو ملاحظة تظليل)
  function makeNote(it, x, y, forHighlight, open) {
    const d = document.createElement('div');
    d.className = 'note' + (forHighlight ? ' hnote' : '');
    d.dataset.id = it.id;
    d.style.left = pct(Math.min(x, 0.72)); d.style.top = pct(y);
    const ta = document.createElement('textarea');
    const key = forHighlight ? 'note' : 'text';
    ta.value = it[key] || ''; ta.dir = 'auto'; ta.rows = 1;
    ta.placeholder = 'اكتب ملاحظتك…';
    const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
    ta.addEventListener('input', () => { it[key] = ta.value; fit(); save(); });
    ta.addEventListener('blur', () => {
      if (ta.value.trim()) { if (forHighlight) drawPage(it.p); return; }
      if (forHighlight) { delete it.note; save(); drawPage(it.p); }
      else remove(it.id);
    });
    d.appendChild(ta);
    requestAnimationFrame(fit);
    if (open) setTimeout(() => ta.focus(), 0);
    return d;
  }

  // علامة الملاحظة بجانب التظليل
  function makeMarker(it) {
    const [x, y, w] = it.r[0];
    const m = document.createElement('button');
    m.className = 'mark'; m.textContent = '✎'; m.title = it.note;
    m.style.background = (COLORS[it.c] || COLORS.y).solid;
    m.style.left = pct(Math.min(x + w, 0.97)); m.style.top = pct(y);
    m.onclick = e => { e.stopPropagation(); openHighlightNote(it); };
    return m;
  }
  function openHighlightNote(it) {
    if (it.note == null) it.note = '';
    const el = pageEls[it.p - 1];
    const { nt } = layers(el);
    nt.querySelector(`.hnote[data-id="${it.id}"]`)?.remove();
    const [x, y, , h] = it.r[it.r.length - 1];
    const d = makeNote(it, x, y + h + 0.004, true, true);
    nt.appendChild(d);
    d.querySelector('textarea').focus();
  }

  function remove(id) {
    const it = items.find(i => i.id === id);
    items = items.filter(i => i.id !== id);
    save(); if (it) drawPage(it.p);
  }

  // ---------- الرسم بالقلم ----------
  function pathD(pts) {
    const P = pts.map(([x, y]) => [x, y * ratio]);
    const f = v => v.toFixed(5);
    if (P.length < 2) return `M${f(P[0][0])} ${f(P[0][1])}l0.0001 0`;
    let d = `M${f(P[0][0])} ${f(P[0][1])}`;
    for (let i = 1; i < P.length - 1; i++) {
      const mx = (P[i][0] + P[i + 1][0]) / 2, my = (P[i][1] + P[i + 1][1]) / 2;
      d += `Q${f(P[i][0])} ${f(P[i][1])} ${f(mx)} ${f(my)}`;
    }
    const L = P[P.length - 1];
    return d + `L${f(L[0])} ${f(L[1])}`;
  }

  function bindInk(el, cap, svg) {
    const n = +el.dataset.n;
    let cur = null;
    const pos = (e, b) => [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
    const erase = e => {
      const b = el.getBoundingClientRect();
      const hit = items.filter(it => it.t === 'd' && it.p === n &&
        it.pts.some(([x, y]) => Math.hypot(b.left + x * b.width - e.clientX, b.top + y * b.height - e.clientY) < 14));
      if (hit.length) { items = items.filter(i => !hit.includes(i)); save(); drawPage(n); }
    };
    cap.addEventListener('pointerdown', e => {
      if (!pen) return;
      if (e.pointerType === 'touch' && !finger) return;        // الإصبع للتمرير فقط
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      try { cap.setPointerCapture(e.pointerId); } catch {}
      if (tool === 'erase') { cur = { erase: true }; erase(e); return; }
      const b = el.getBoundingClientRect();
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('stroke', INK[inkColor]);
      path.setAttribute('stroke-width', SIZES[inkSize]);
      svg.appendChild(path);
      cur = { pts: [pos(e, b)], path };
      path.setAttribute('d', pathD(cur.pts));
    });
    cap.addEventListener('pointermove', e => {
      if (!cur) return;
      e.preventDefault();
      if (cur.erase) { erase(e); return; }
      const b = el.getBoundingClientRect();
      const evs = e.getCoalescedEvents?.() || [];
      for (const ev of (evs.length ? evs : [e])) {
        const p = pos(ev, b), last = cur.pts[cur.pts.length - 1];
        if (Math.hypot((p[0] - last[0]) * b.width, (p[1] - last[1]) * b.height) >= 1.2) cur.pts.push(p);
      }
      cur.path.setAttribute('d', pathD(cur.pts));
    });
    const end = e => {
      if (!cur) return;
      const c = cur; cur = null;
      if (c.erase) return;
      c.path.remove();
      const pts = c.pts.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]);
      if (pts.length === 1) pts.push([...pts[0]]);
      items.push({ id: uid(), p: n, t: 'd', c: inkColor, w: SIZES[inkSize], pts });
      save(); drawPage(n);
    };
    cap.addEventListener('pointerup', end);
    cap.addEventListener('pointercancel', () => { if (cur?.path) cur.path.remove(); cur = null; });
    cap.addEventListener('contextmenu', e => e.preventDefault());
  }

  // القلم (الستايلس) لا يمرّر الصفحة أبدًا، والإصبع يمرّرها
  const blockStylus = e => {
    const t = e.touches[0];
    if (pen && !finger && t && t.touchType === 'stylus' && e.cancelable) e.preventDefault();
  };
  box.addEventListener('touchstart', blockStylus, { passive: false });
  box.addEventListener('touchmove', blockStylus, { passive: false });

  // ---------- تحويل التحديد إلى مستطيلات ----------
  function selectionRects() {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    if (!range.toString().trim()) return null;
    const byPage = new Map();
    for (const r of range.getClientRects()) {
      if (r.width < 1 || r.height < 1) continue;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const el = pageEls.find(p => {
        const b = p.getBoundingClientRect();
        return cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom;
      });
      if (!el) continue;
      if (!byPage.has(el)) byPage.set(el, []);
      byPage.get(el).push(r);
    }
    if (!byPage.size) return null;
    const out = [];
    for (const [el, rs] of byPage) {
      const b = el.getBoundingClientRect();
      // دمج المستطيلات في نفس السطر
      const lines = [];
      for (const r of rs.sort((a, c) => a.top - c.top)) {
        const line = lines.find(l => Math.abs((l.top + l.bottom) / 2 - (r.top + r.bottom) / 2) < Math.min(l.bottom - l.top, r.height) * 0.6);
        if (line) {
          line.left = Math.min(line.left, r.left); line.right = Math.max(line.right, r.right);
          line.top = Math.min(line.top, r.top); line.bottom = Math.max(line.bottom, r.bottom);
        } else lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
      }
      out.push({
        p: +el.dataset.n,
        r: lines.map(l => [(l.left - b.left) / b.width, (l.top - b.top) / b.height,
                           (l.right - l.left) / b.width, (l.bottom - l.top) / b.height]),
        box: lines,
      });
    }
    return out;
  }

  function addHighlights(groups, withNote, color = lastColor) {
    lastColor = color;
    try { localStorage.setItem('fasila-hl-color', color); } catch {}
    let last;
    for (const g of groups) {
      last = { id: uid(), p: g.p, t: 'h', c: color, r: g.r };
      items.push(last);
    }
    getSelection().removeAllRanges();
    save(); groups.forEach(g => drawPage(g.p));
    if (withNote && last) openHighlightNote(last);
  }

  // إظهار القائمة بعد تحديد الكلام
  let selTimer;
  function checkSelection() {
    clearTimeout(selTimer);
    selTimer = setTimeout(() => {
      const groups = selectionRects();
      if (!groups) return;
      const lines = groups.flatMap(g => g.box);
      const lastL = lines[lines.length - 1];
      const firstL = lines[0];
      const touch = matchMedia('(pointer: coarse)').matches;
      // على الموبايل تظهر قائمة النظام فوق التحديد، فنضع قائمتنا تحته
      showPop([
        ...Object.keys(COLORS).map(c => ['', () => addHighlights(groups, false, c), 'dot' + (c === lastColor ? ' cur' : ''), c]),
        ['✎ + ملاحظة', () => addHighlights(groups, true)],
      ], touch ? (lastL.left + lastL.right) / 2 : (firstL.left + firstL.right) / 2,
         touch ? lastL.bottom + 24 : firstL.top, touch);
    }, 250);
  }
  document.addEventListener('selectionchange', () => {
    const sel = getSelection();
    if (!sel || sel.isCollapsed) { clearTimeout(selTimer); return; }
    checkSelection();
  });

  // ---------- النقر والضغط المطوّل على الصفحة ----------
  function bindPage(el) {
    const n = +el.dataset.n;
    const frac = (cx, cy) => {
      const b = el.getBoundingClientRect();
      return { x: (cx - b.left) / b.width, y: (cy - b.top) / b.height };
    };
    const hitHighlight = (cx, cy) => {
      const { x, y } = frac(cx, cy);
      return items.find(it => it.p === n && it.t === 'h' &&
        it.r.some(([rx, ry, rw, rh]) => x >= rx && x <= rx + rw && y >= ry && y <= ry + rh));
    };
    const addNoteAt = (cx, cy) => {
      const { x, y } = frac(cx, cy);
      const it = { id: uid(), p: n, t: 'n', x, y, text: '' };
      items.push(it);
      const d = makeNote(it, x, y, false);
      layers(el).nt.appendChild(d);
      d.querySelector('textarea').focus();
    };
    const offerNote = (cx, cy) => {
      getSelection()?.removeAllRanges();
      showPop([['✚ إضافة ملاحظة هنا', () => addNoteAt(cx, cy)]], cx, cy);
    };

    // نقرة على تظليل موجود
    el.addEventListener('click', e => {
      if (e.target.closest('.note, .mark, .links a')) return;
      const sel = getSelection();
      if (sel && !sel.isCollapsed) return;
      const it = hitHighlight(e.clientX, e.clientY);
      if (!it) return;
      showPop([
        ...Object.keys(COLORS).map(c => ['', () => { it.c = c; save(); drawPage(it.p); }, 'dot' + (c === (it.c || 'y') ? ' cur' : ''), c]),
        [it.note ? '✎ الملاحظة' : '✎ ملاحظة', () => openHighlightNote(it)],
        ['🗑', () => remove(it.id), 'del'],
      ], e.clientX, e.clientY);
    });

    // زر الفأرة الأيمن، أو الضغط المطوّل في أندرويد
    el.addEventListener('contextmenu', e => {
      if (e.target.closest('.note, .mark')) return;
      const sel = getSelection();
      if (sel && !sel.isCollapsed) return;       // اترك قائمة النظام للنص المحدد
      e.preventDefault();
      offerNote(e.clientX, e.clientY);
    });

    // الضغط المطوّل باللمس (آيفون لا يرسل contextmenu)
    let lp = null;
    el.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch' || e.target.closest('.note, .mark')) return;
      const sx = e.clientX, sy = e.clientY;
      lp = { sx, sy, t: setTimeout(() => {
        lp = null;
        const sel = getSelection();
        if (sel && !sel.isCollapsed) return;    // بدأ تحديد نص
        offerNote(sx, sy);
      }, 600) };
    });
    const cancel = () => { if (lp) { clearTimeout(lp.t); lp = null; } };
    el.addEventListener('pointermove', e => {
      if (lp && Math.hypot(e.clientX - lp.sx, e.clientY - lp.sy) > 10) cancel();
    });
    el.addEventListener('pointerup', cancel);
    el.addEventListener('pointercancel', cancel);
  }

  document.addEventListener('pointerdown', e => {
    if (!pop.contains(e.target)) hidePop();
  });

  // ---------- قائمة ملاحظاتي ----------
  const listBtn = document.createElement('button');
  listBtn.className = 'btn'; listBtn.id = 'listBtn'; listBtn.textContent = '☰ ملاحظاتي';
  document.querySelector('.reader-bar').insertBefore(listBtn, status);
  const panel = document.createElement('aside');
  panel.className = 'notes-panel';
  panel.innerHTML = `<header><b>ملاحظاتي <span class="cnt"></span></b><button class="x" aria-label="إغلاق">✕</button></header><div class="list"></div>`;
  document.body.appendChild(panel);
  const listEl = panel.querySelector('.list');
  listBtn.onclick = () => { panel.classList.toggle('open'); renderList(); };

  // زر القلم وشريط أدواته
  const penBtn = document.createElement('button');
  penBtn.className = 'btn'; penBtn.id = 'penBtn'; penBtn.textContent = '✍ قلم';
  document.querySelector('.reader-bar').insertBefore(penBtn, listBtn);
  const tools = document.createElement('div');
  tools.className = 'pen-tools';
  tools.innerHTML = `
    <button data-tool="pen" title="قلم">✍</button>
    <button data-tool="erase" title="ممحاة">⌫</button>
    <span class="sep"></span>
    ${Object.keys(INK).map(c => `<button class="idot" data-c="${c}" style="background:${INK[c]}" aria-label="لون"></button>`).join('')}
    <span class="sep"></span>
    ${['s', 'm', 'l'].map((k, i) => `<button class="isize" data-s="${k}" aria-label="سُمك"><i style="width:${4 + i * 3}px;height:${4 + i * 3}px"></i></button>`).join('')}
    <span class="sep"></span>
    <button data-undo title="تراجع">↶</button>
    <button data-finger title="السماح للإصبع بالرسم">☝</button>
    <button data-done class="done">تم</button>`;
  document.body.appendChild(tools);
  function refreshTools() {
    tools.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool));
    tools.querySelectorAll('[data-c]').forEach(b => b.classList.toggle('on', b.dataset.c === inkColor));
    tools.querySelectorAll('[data-s]').forEach(b => b.classList.toggle('on', b.dataset.s === inkSize));
    tools.querySelector('[data-finger]').classList.toggle('on', finger);
    document.body.classList.toggle('finger', finger);
    document.body.classList.toggle('erase', tool === 'erase');
  }
  function setPen(on) {
    pen = on;
    document.body.classList.toggle('pen', on);
    tools.classList.toggle('open', on);
    penBtn.classList.toggle('on', on);
    if (on) { hidePop(); getSelection()?.removeAllRanges(); }
    refreshTools();
  }
  penBtn.onclick = () => setPen(!pen);
  tools.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tool) tool = b.dataset.tool;
    else if (b.dataset.c) { inkColor = b.dataset.c; tool = 'pen'; }
    else if (b.dataset.s) { inkSize = b.dataset.s; tool = 'pen'; }
    else if ('finger' in b.dataset) finger = !finger;
    else if ('undo' in b.dataset) {
      const last = [...items].reverse().find(i => i.t === 'd');
      if (last) { items = items.filter(i => i !== last); save(); drawPage(last.p); }
    } else if ('done' in b.dataset) { setPen(false); return; }
    savePrefs(); refreshTools();
  });
  panel.querySelector('.x').onclick = () => panel.classList.remove('open');

  const yOf = it => it.t === 'h' ? it.r[0][1] : it.t === 'd' ? it.pts[0][1] : it.y;
  function renderList() {
    if (!panel.classList.contains('open')) return;
    const ys = yOf;
    const sorted = [...items].sort((a, b) => a.p - b.p || ys(a) - ys(b));
    panel.querySelector('.cnt').textContent = sorted.length ? `(${arNum(sorted.length)})` : '';
    if (!sorted.length) {
      listEl.innerHTML = '<p class="empty">لا توجد ملاحظات بعد.<br>حدّد كلامًا لتظليله، أو اضغط مطوّلًا في أي مكان لإضافة ملاحظة.</p>';
      return;
    }
    listEl.innerHTML = '';
    for (const it of sorted) {
      const row = document.createElement('button');
      row.className = 'row';
      const sw = document.createElement('span');
      sw.className = 'sw';
      if (it.t === 'h') sw.style.background = (COLORS[it.c] || COLORS.y).solid;
      else if (it.t === 'd') { sw.style.background = INK[it.c] || INK.k; sw.style.borderRadius = '50%'; }
      else { sw.classList.add('sw-note'); sw.textContent = '✎'; }
      const body = document.createElement('span');
      body.className = 'body';
      const meta = document.createElement('small');
      meta.textContent = `صفحة ${arNum(it.p)} · ${it.t === 'h' ? 'تظليل' : it.t === 'd' ? 'رسم بالقلم' : 'ملاحظة'}`;
      const txt = document.createElement('span');
      const t = it.t === 'h' ? it.note : it.text;
      txt.textContent = it.t === 'd' ? '✍' : (t?.trim() || 'بدون ملاحظة');
      if (!t?.trim()) txt.className = 'muted';
      body.append(meta, txt);
      row.append(sw, body);
      row.onclick = () => goTo(it);
      listEl.appendChild(row);
    }
  }

  function goTo(it) {
    const el = pageEls[it.p - 1]; if (!el) return;
    const y = yOf(it);
    const elTop = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({ top: Math.max(0, elTop + y * el.clientHeight - 90) });
    if (innerWidth < 760) panel.classList.remove('open');
    setTimeout(() => {
      el.querySelectorAll(`[data-id="${it.id}"]`).forEach(d => {
        d.classList.remove('flash'); void d.offsetWidth; d.classList.add('flash');
      });
    }, 350);
  }

  // ---------- الحفظ ----------
  function save() {
    updated = Date.now();
    renderList();
    try { localStorage.setItem(KEY, JSON.stringify({ updated, items })); } catch {}
    if (admin) {
      setStatus('⏳', 'جارٍ المزامنة…');
      clearTimeout(syncTimer);
      syncTimer = setTimeout(push, 1200);
    }
  }

  async function push() {
    const { error } = await sb.from('annotations').upsert(
      { book_id: +bookId, data: items, updated_at: new Date(updated).toISOString() },
      { onConflict: 'book_id,owner' });
    if (error) { console.warn(error); setStatus('💾', 'محفوظ على هذا الجهاز فقط (تعذّرت المزامنة)'); }
    else setStatus('☁', 'ملاحظاتك محفوظة ومزامَنة');
  }

  // تحويل الصيغة القديمة (مستطيل واحد) إلى الجديدة
  const upgrade = arr => (arr || []).map(i =>
    i.t === 'h' && !i.r ? { id: i.id, p: i.p, t: 'h', r: [[i.x, i.y, i.w, i.h]] } : i);

  async function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s) { items = upgrade(s.items); updated = s.updated || 0; }
    } catch {}
    setStatus('', '');
    drawAll();
    try {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return;
      const { data: isAdmin } = await sb.rpc('is_admin');
      if (!isAdmin) return;
      admin = true;
      const { data, error } = await sb.from('annotations')
        .select('data, updated_at').eq('book_id', bookId).maybeSingle();
      if (error) { console.warn(error); setStatus('💾', 'محفوظ على هذا الجهاز فقط (تعذّرت المزامنة)'); return; }
      const remoteT = data ? Date.parse(data.updated_at) : 0;
      if (data && remoteT > updated) {
        items = upgrade(data.data); updated = remoteT;
        try { localStorage.setItem(KEY, JSON.stringify({ updated, items })); } catch {}
        drawAll();
      } else if (items.length && remoteT < updated) {
        await push(); return;
      }
      setStatus('☁', 'ملاحظاتك محفوظة ومزامَنة');
    } catch (e) { console.warn(e); }
  }

  load();
  return { drawPage, keepOnTop, getItems: () => items };
}
