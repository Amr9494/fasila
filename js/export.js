// إضافة التظليل والملاحظات إلى ملف PDF عند التحميل، كتعليقات PDF عادية
// تظهر في أي برنامج (Acrobat، متصفح كروم، معاينة الماك…).
const PDFLIB = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm';

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const INK_HEX = { k: '#222222', b: '#1e5bd8', r: '#d63c3c', g: '#2e9e4f' };
const HL_RGB = { y: '#ffd600', g: '#3cc85a', r: '#f04646', b: '#3c8cff' };

export async function pdfWithNotes(bytes, items) {
  const { PDFDocument, PDFName, PDFHexString } = await import(PDFLIB);
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const ctx = doc.context;
  const pages = doc.getPages();
  const now = PDFString_date();

  for (const it of items) {
    const page = pages[it.p - 1]; if (!page) continue;
    const mb = page.getMediaBox();          // {x,y,width,height}
    const X = f => mb.x + f * mb.width;
    const Y = f => mb.y + mb.height - f * mb.height;
    let annots = page.node.lookup(PDFName.of('Annots'));
    if (!annots) { annots = ctx.obj([]); page.node.set(PDFName.of('Annots'), annots); }

    if (it.t === 'h') {
      const color = rgb(HL_RGB[it.c] || HL_RGB.y);
      const quads = [], rects = [];
      let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
      for (const [x, y, w, h] of it.r) {
        const L = X(x), R = X(x + w), T = Y(y), B = Y(y + h);
        quads.push(L, T, R, T, L, B, R, B);
        rects.push([L, B, R - L, T - B]);
        x1 = Math.min(x1, L); x2 = Math.max(x2, R); y1 = Math.min(y1, B); y2 = Math.max(y2, T);
      }
      // مظهر التظليل (مستطيلات ملوّنة بمزج «multiply») ليظهر في كل البرامج
      const ops = [`/GS0 gs ${color.map(v => v.toFixed(3)).join(' ')} rg`,
        ...rects.map(([a, b, c, d]) => `${(a - x1).toFixed(2)} ${(b - y1).toFixed(2)} ${c.toFixed(2)} ${d.toFixed(2)} re f`)].join('\n');
      const ap = ctx.stream(ops, {
        Type: 'XObject', Subtype: 'Form', BBox: [0, 0, x2 - x1, y2 - y1],
        Resources: { ExtGState: { GS0: { Type: 'ExtGState', BM: 'Multiply', ca: 0.5, CA: 0.5 } } },
      });
      const dict = {
        Type: 'Annot', Subtype: 'Highlight', Rect: [x1, y1, x2, y2],
        QuadPoints: quads, C: color, CA: 0.5, F: 4,
        AP: { N: ctx.register(ap) }, M: now,
      };
      if (it.note?.trim()) { dict.Contents = PDFHexString.fromText(it.note); dict.T = PDFHexString.fromText('ملاحظتي'); }
      annots.push(ctx.register(ctx.obj(dict)));
    } else if (it.t === 'd') {
      // رسم بالقلم: تعليق Ink
      const color = rgb(INK_HEX[it.c] || INK_HEX.k);
      const w = (it.w || 0.003) * mb.width;
      const pts = it.pts.map(([x, y]) => [X(x), Y(y)]);
      const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
      const pad = w + 1;
      const box = [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
      const ops = [`${color.map(v => v.toFixed(3)).join(' ')} RG ${w.toFixed(3)} w 1 J 1 j`,
        `${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)} m`,
        ...pts.slice(1).map(q => `${q[0].toFixed(2)} ${q[1].toFixed(2)} l`), 'S'].join('\n');
      const ap = ctx.stream(ops, { Type: 'XObject', Subtype: 'Form', BBox: box });
      annots.push(ctx.register(ctx.obj({
        Type: 'Annot', Subtype: 'Ink', Rect: box, InkList: [pts.flat()], C: color,
        BS: { W: w }, F: 4, AP: { N: ctx.register(ap) }, M: now,
      })));
    } else if (it.text?.trim()) {
      // ملاحظة حرّة: أيقونة ملاحظة لاصقة يظهر نصّها عند الضغط عليها
      const x = X(it.x), y = Y(it.y);
      annots.push(ctx.register(ctx.obj({
        Type: 'Annot', Subtype: 'Text', Rect: [x, y - 20, x + 20, y],
        Contents: PDFHexString.fromText(it.text), T: PDFHexString.fromText('ملاحظتي'),
        Name: 'Comment', C: [1, 0.85, 0], F: 4, Open: false, M: now,
      })));
    }
  }
  return doc.save();
}

function PDFString_date() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}
