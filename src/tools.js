/* ===== tools.js : ブラシ・バケツ・スポイト・図形・選択・変形・ものさし・線画抽出 ===== */
'use strict';
OS.TOOLS = {
  pen: { name: 'ペン', icon: 'pen', size: 6, opacity: 1, stab: 3, pressure: true },
  fude: { name: 'ふでペン', icon: 'fude', size: 16, opacity: 1, stab: 3, pressure: true },
  marker: { name: 'マーカー', icon: 'marker', size: 24, opacity: 0.5, stab: 2, pressure: false },
  air: { name: 'エアブラシ', icon: 'air', size: 80, opacity: 1, flow: 0.25, stab: 0, pressure: true },
  blur: { name: 'ぼかし', icon: 'blur', size: 50, strength: 0.5, stab: 0, pressure: false },
  eraser: { name: 'けしゴム', icon: 'eraser', size: 30, opacity: 1, stab: 2, pressure: false },
  fill: { name: 'バケツ', icon: 'bucket', opacity: 1, ref: 'layer', tol: 20, gap: 0, expand: 1 },
  picker: { name: 'スポイト', icon: 'picker' },
  shape: { name: 'ずけい', icon: 'shape', size: 8, opacity: 1, type: 'rect', style: 'stroke' },
  lasso: { name: 'なげなわ', icon: 'lasso', selMode: 'new' },
  rectsel: { name: 'しかくせんたく', icon: 'rectsel', selMode: 'new' },
  move: { name: 'いどう', icon: 'move' }
};
OS.BRUSHLIKE = ['pen', 'fude', 'marker', 'air', 'blur', 'eraser'];
OS.toolHasSize = t => OS.BRUSHLIKE.includes(t) || t === 'shape';
OS.toolSize = () => (OS.TOOLS[OS.S.tool] || {}).size || 10;
OS.setTool = function (t) {
  if (!OS.TOOLS[t]) return;
  if (OS.S.xf && t !== 'move') OS.commitXf();
  if (OS.polyDraft && t !== 'shape') { OS.polyDraft = null; OS.needScreen = true; }
  OS.S.tool = t; OS.needScreen = true; OS.ev.emit('tool', t);
};
OS.toast = (msg) => OS.ev.emit('toast', msg);

/* ---------- 描けるかどうか ---------- */
OS.canPaint = function (L) {
  L = L || OS.cur();
  if (L.locked) { OS.toast('このレイヤーはロックされています'); OS.ev.emit('blocked', 'locked'); return false; }
  if (!L.visible) { OS.toast('このレイヤーはかくれています（目のマークで表示）'); OS.ev.emit('blocked', 'hidden'); return false; }
  return true;
};

/* ---------- perfect-freehand の輪郭を Path2D に ---------- */
function outlinePath(pts) {
  const p = new Path2D(); const n = pts.length; if (!n) return p;
  if (n < 3) { p.arc(pts[0][0], pts[0][1], 1, 0, 7); return p; }
  p.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; p.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
  p.closePath(); return p;
}
function ptsBounds(pts, pad) {
  let x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
  for (const q of pts) { if (q[0] < x1) x1 = q[0]; if (q[0] > x2) x2 = q[0]; if (q[1] < y1) y1 = q[1]; if (q[1] > y2) y2 = q[1]; }
  return { x: x1 - pad, y: y1 - pad, w: x2 - x1 + pad * 2, h: y2 - y1 + pad * 2 };
}
function pfOptions(tool, set, isPen, done) {
  const sz = set.size;
  const usePress = isPen && set.pressure;
  const st = 0.3 + Math.min(set.stab || 0, 10) * 0.05;
  if (tool === 'fude') {
    if (usePress) return { size: sz / 1.8, thinning: 0.8, smoothing: 0.6, streamline: st, simulatePressure: false, start: { taper: sz * 1.2, cap: true }, end: { taper: sz * 2.5, cap: true }, last: done };
    return { size: sz, thinning: 0.5, smoothing: 0.6, streamline: st, simulatePressure: true, start: { taper: sz * 2, cap: true }, end: { taper: sz * 3, cap: true }, last: done };
  }
  if (usePress) return { size: sz / 1.6, thinning: 0.6, smoothing: 0.6, streamline: st, simulatePressure: false, start: { cap: true }, end: { cap: true }, last: done };
  return { size: sz, thinning: 0, smoothing: 0.6, streamline: st, simulatePressure: false, start: { cap: true }, end: { cap: true }, last: done };
}

/* ---------- ものさし・対称 ---------- */
function rulerProject(x, y) {
  const R = OS.S.ruler;
  if (R.type === 'line' && R.line) {
    const { x1, y1, x2, y2 } = R.line; const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1;
    const t = ((x - x1) * dx + (y - y1) * dy) / l2; return [x1 + dx * t, y1 + dy * t];
  }
  return [x, y];
}
const mirrorPts = pts => pts.map(p => [2 * OS.S.ruler.symX - p[0], p[1], p[2]]);

/* ---------- ストローク ---------- */
OS.strokeStart = function (p) {
  const S = OS.S, tool = S.tool, set = OS.TOOLS[tool], L = OS.cur();
  if (!OS.canPaint(L)) return false;
  OS.beginPx(L);
  OS.bufCtx.setTransform(1, 0, 0, 1, 0, 0); OS.bufCtx.globalAlpha = 1; OS.bufCtx.globalCompositeOperation = 'source-over';
  OS.bufCtx.clearRect(0, 0, OS.buf.width, OS.buf.height);
  const [rx, ry] = rulerProject(p.x, p.y);
  S.stroke = { layerId: L.id, tool, set, isPen: p.type === 'pen', pts: [[rx, ry, p.pressure]], sm: { x: rx, y: ry, p: p.pressure }, bbox: null, prev: null, preview: tool !== 'blur', lastDab: null, total: null };
  if (tool === 'air') S.stroke.stamp = makeStamp(set.size, S.color);
  if (tool === 'air' || tool === 'blur') dabTo(S.stroke, rx, ry, p.pressure, true);
  else renderPF(false);
  return true;
};
OS.strokeMove = function (p) {
  const st = OS.S.stroke; if (!st) return;
  const stab = st.set.stab || 0; const k = 1 / (1 + stab * 0.9);
  st.sm.x += (p.x - st.sm.x) * k; st.sm.y += (p.y - st.sm.y) * k; st.sm.p += (p.pressure - st.sm.p) * Math.max(k, 0.35);
  const [x, y] = rulerProject(st.sm.x, st.sm.y);
  const last = st.pts[st.pts.length - 1];
  if (Math.hypot(x - last[0], y - last[1]) < 0.4) return;
  st.pts.push([x, y, st.sm.p]);
  if (st.tool === 'air' || st.tool === 'blur') dabTo(st, x, y, st.sm.p);
  else renderPF(false);
};
OS.strokeEnd = function (p) {
  const S = OS.S, st = S.stroke; if (!st) return;
  if (p && (st.set.stab || 0) > 0) { const [x, y] = rulerProject(p.x, p.y); const last = st.pts[st.pts.length - 1]; if (Math.hypot(x - last[0], y - last[1]) > 0.5) { st.pts.push([x, y, last[2]]); if (st.tool === 'air' || st.tool === 'blur') dabTo(st, x, y, last[2]); } }
  if (st.tool !== 'air' && st.tool !== 'blur') renderPF(true);
  const L = OS.layerById(st.layerId);
  if (st.tool !== 'blur' && st.bbox) applyBuffer(L.ctx, L, st, st.bbox, 0, 0);
  const box = st.tool === 'blur' ? st.total : st.bbox;
  S.stroke = null;
  if (box) OS.endPx(L, OS.util.rectPad(box, 2)); else OS.dirtyAll();
  OS.ev.emit('stroke:end', { tool: st.tool });
};
OS.strokeCancel = function () {
  const S = OS.S, st = S.stroke; if (!st) return;
  const L = OS.layerById(st.layerId);
  if (st.tool === 'blur' && st.total) { L.ctx.globalCompositeOperation = 'copy'; L.ctx.drawImage(OS.backup, 0, 0); L.ctx.globalCompositeOperation = 'source-over'; }
  S.stroke = null; OS.dirtyAll();
};
function renderPF(done) {
  const st = OS.S.stroke, c = OS.bufCtx, S = OS.S;
  const o = pfOptions(st.tool, st.set, st.isPen, done);
  const sets = [st.pts]; if (S.ruler.type === 'sym') sets.push(mirrorPts(st.pts));
  if (st.prev) c.clearRect(st.prev.x - 1, st.prev.y - 1, st.prev.w + 2, st.prev.h + 2);
  c.fillStyle = st.tool === 'eraser' ? '#000' : S.color;
  let bb = null;
  for (const pts of sets) {
    const outline = PF.getStroke(pts, o);
    if (outline.length < 3) { // 点
      const r = Math.max(0.5, o.size / 2); c.beginPath(); c.arc(pts[0][0], pts[0][1], r, 0, 7); c.fill();
      bb = OS.util.rectUnion(bb, { x: pts[0][0] - r - 2, y: pts[0][1] - r - 2, w: r * 2 + 4, h: r * 2 + 4 });
    } else { c.fill(outlinePath(outline)); bb = OS.util.rectUnion(bb, ptsBounds(outline, 3)); }
  }
  OS.dirtyRect(OS.util.rectUnion(st.prev, bb));
  st.prev = bb; st.bbox = bb;
}
function makeStamp(size, color) {
  const s = Math.max(2, Math.ceil(size)); const c = OS.util.mk(s, s), x = c.getContext('2d');
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, color); g.addColorStop(0.45, OS.color.withAlpha(color, 0.5)); g.addColorStop(1, OS.color.withAlpha(color, 0));
  x.fillStyle = g; x.fillRect(0, 0, s, s); return c;
}
function dabTo(st, x, y, pr, first) {
  const set = st.set; const spacing = Math.max(1, set.size * (st.tool === 'blur' ? 0.2 : 0.08));
  const pts = [];
  if (first || !st.lastDab) pts.push([x, y, pr]);
  else {
    const lx = st.lastDab[0], ly = st.lastDab[1]; const d = Math.hypot(x - lx, y - ly);
    if (d < spacing) return;
    const n = Math.floor(d / spacing);
    for (let i = 1; i <= n; i++) { const t = (i * spacing) / d; pts.push([lx + (x - lx) * t, ly + (y - ly) * t, pr]); }
  }
  const all = OS.S.ruler.type === 'sym' ? pts.concat(mirrorPts(pts)) : pts;
  let bb = null;
  for (const q of all) bb = OS.util.rectUnion(bb, st.tool === 'blur' ? blurDab(st, q[0], q[1]) : airDab(st, q[0], q[1], q[2]));
  st.lastDab = pts[pts.length - 1];
  if (bb) { if (st.tool === 'blur') st.total = OS.util.rectUnion(st.total, bb); st.bbox = OS.util.rectUnion(st.bbox, bb); OS.dirtyRect(bb); }
}
function airDab(st, x, y, pr) {
  const set = st.set; const s = st.stamp.width; const c = OS.bufCtx;
  const pf = (st.isPen && set.pressure) ? pr : 1;
  c.globalAlpha = OS.util.clamp(set.flow * pf, 0.01, 1);
  c.drawImage(st.stamp, x - s / 2, y - s / 2); c.globalAlpha = 1;
  return { x: x - s / 2 - 1, y: y - s / 2 - 1, w: s + 2, h: s + 2 };
}
function blurDab(st, x, y) {
  const L = OS.layerById(st.layerId), d = OS.S.doc, set = st.set;
  const R = Math.max(2, set.size / 2); const rad = Math.max(1, Math.round(R * 0.25 * (0.3 + set.strength * 1.4)));
  const r = OS.util.rectClip({ x: x - R - rad, y: y - R - rad, w: (R + rad) * 2, h: (R + rad) * 2 }, d.w, d.h); if (!r) return null;
  const img = L.ctx.getImageData(r.x, r.y, r.w, r.h); const src = img.data; const n = r.w * r.h;
  const a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const al = src[i * 4 + 3] / 255; a[i * 4] = src[i * 4] * al; a[i * 4 + 1] = src[i * 4 + 1] * al; a[i * 4 + 2] = src[i * 4 + 2] * al; a[i * 4 + 3] = src[i * 4 + 3]; }
  const b = OS.boxBlur(a, r.w, r.h, rad); OS.boxBlur(b, r.w, r.h, rad, a); // 2回でなめらかに
  const sel = OS.S.sel ? OS.S.sel.mask.getContext('2d').getImageData(r.x, r.y, r.w, r.h).data : null;
  const lock = L.lockAlpha;
  for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) {
    const k = j * r.w + i; const dx = r.x + i + 0.5 - x, dy = r.y + j + 0.5 - y; const dd = Math.sqrt(dx * dx + dy * dy) / R;
    if (dd >= 1) continue;
    let m = dd < 0.5 ? 1 : (1 - (dd - 0.5) / 0.5); m = m * m * (3 - 2 * m) * 0.85;
    if (sel) m *= sel[k * 4 + 3] / 255; if (m <= 0) continue;
    const p = k * 4; const oa = src[p + 3];
    const ba = a[p + 3]; const na = lock ? oa : oa + (ba - oa) * m;
    if (na <= 0.5) { src[p + 3] = 0; continue; }
    // 前乗算の空間でまぜる
    for (let ch = 0; ch < 3; ch++) { const o = src[p + ch] * oa / 255; const v = o + (a[p + ch] - o) * m; src[p + ch] = OS.util.clamp(Math.round(v * 255 / (lock ? Math.max(oa, 1) : na)), 0, 255); }
    src[p + 3] = Math.round(na);
  }
  L.ctx.putImageData(img, r.x, r.y);
  return r;
}
OS.boxBlur = function (src, w, h, r, out) { // 前乗算 RGBA Float32 の箱ぼかし（横→縦）
  const tmp = new Float32Array(src.length); out = out || new Float32Array(src.length);
  const win = r * 2 + 1;
  for (let y = 0; y < h; y++) {
    for (let c = 0; c < 4; c++) {
      let s = 0; for (let i = -r; i <= r; i++) s += src[(y * w + OS.util.clamp(i, 0, w - 1)) * 4 + c];
      for (let x = 0; x < w; x++) { tmp[(y * w + x) * 4 + c] = s / win; const add = OS.util.clamp(x + r + 1, 0, w - 1), rem = OS.util.clamp(x - r, 0, w - 1); s += src[(y * w + add) * 4 + c] - src[(y * w + rem) * 4 + c]; }
    }
  }
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 4; c++) {
      let s = 0; for (let i = -r; i <= r; i++) s += tmp[(OS.util.clamp(i, 0, h - 1) * w + x) * 4 + c];
      for (let y = 0; y < h; y++) { out[(y * w + x) * 4 + c] = s / win; const add = OS.util.clamp(y + r + 1, 0, h - 1), rem = OS.util.clamp(y - r, 0, h - 1); s += tmp[(add * w + x) * 4 + c] - tmp[(rem * w + x) * 4 + c]; }
    }
  }
  return out;
};
// バッファをレイヤーに重ねる（プレビューと確定で共通）
function applyBuffer(ctx, L, st, r, ox, oy) {
  const S = OS.S; let src = OS.buf, sx = r.x, sy = r.y;
  if (S.sel) {
    const T = OS.pool('pvb', r.w, r.h), t = T.getContext('2d');
    t.drawImage(OS.buf, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    t.globalCompositeOperation = 'destination-in'; t.drawImage(S.sel.mask, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); t.globalCompositeOperation = 'source-over';
    src = T; sx = 0; sy = 0;
  }
  ctx.save();
  ctx.globalAlpha = st.set.opacity == null ? 1 : st.set.opacity;
  ctx.globalCompositeOperation = st.tool === 'eraser' ? 'destination-out' : (L.lockAlpha ? 'source-atop' : 'source-over');
  ctx.drawImage(src, sx, sy, r.w, r.h, r.x - ox, r.y - oy, r.w, r.h);
  ctx.restore();
}
OS.strokePreview = function (L, r) {
  const st = OS.S.stroke; const P = OS.pool('pv', r.w, r.h), p = P.getContext('2d');
  p.drawImage(L.canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  const ir = st.bbox ? OS.util.rectClip(OS.util.rectUnion(null, st.bbox), OS.S.doc.w, OS.S.doc.h) : null;
  if (ir) {
    const x1 = Math.max(ir.x, r.x), y1 = Math.max(ir.y, r.y), x2 = Math.min(ir.x + ir.w, r.x + r.w), y2 = Math.min(ir.y + ir.h, r.y + r.h);
    if (x2 > x1 && y2 > y1) applyBuffer(p, L, st, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }, r.x, r.y);
  }
  return P;
};

/* ---------- 図形 ---------- */
OS.shapeStart = function (p) {
  const S = OS.S, set = OS.TOOLS.shape, L = OS.cur();
  if (set.type === 'poly') {
    if (!OS.polyDraft) { if (!OS.canPaint(L)) return false; OS.polyDraft = []; }
    const pts = OS.polyDraft;
    if (pts.length >= 3) { const a = OS.toScreen(pts[0][0], pts[0][1]), b = OS.toScreen(p.x, p.y); if (Math.hypot(a.x - b.x, a.y - b.y) < 16) { OS.polyFinish(); return false; } }
    pts.push([p.x, p.y]); OS.needScreen = true; OS.ev.emit('poly:change'); return false;
  }
  if (!OS.canPaint(L)) return false;
  OS.beginPx(L); OS.bufCtx.clearRect(0, 0, OS.buf.width, OS.buf.height);
  S.stroke = { layerId: L.id, tool: 'shape', set, a: [p.x, p.y], b: [p.x, p.y], bbox: null, prev: null, preview: true };
  return true;
};
OS.shapeMove = function (p, shift) { const st = OS.S.stroke; if (!st) return; st.b = [p.x, p.y]; st.shift = shift; drawShape(st); };
OS.shapeEnd = function () {
  const S = OS.S, st = S.stroke; if (!st) return;
  if (Math.hypot(st.b[0] - st.a[0], st.b[1] - st.a[1]) < 2) { S.stroke = null; OS.dirtyAll(); return; }
  drawShape(st); const L = OS.layerById(st.layerId); applyBuffer(L.ctx, L, st, st.bbox, 0, 0); S.stroke = null; OS.endPx(L, OS.util.rectPad(st.bbox, 2));
  OS.ev.emit('stroke:end', { tool: 'shape' });
};
OS.polyFinish = function () {
  const pts = OS.polyDraft; OS.polyDraft = null; OS.polyHover = null; OS.needScreen = true; OS.ev.emit('poly:change');
  if (!pts || pts.length < 3) return;
  const L = OS.cur(); if (!OS.canPaint(L)) return;
  OS.beginPx(L); OS.bufCtx.clearRect(0, 0, OS.buf.width, OS.buf.height);
  const st = { layerId: L.id, tool: 'shape', set: OS.TOOLS.shape, poly: pts, bbox: null, prev: null };
  drawShape(st); applyBuffer(L.ctx, L, st, st.bbox, 0, 0); OS.endPx(L, OS.util.rectPad(st.bbox, 2));
  OS.ev.emit('stroke:end', { tool: 'shape' });
};
OS.polyCancel = function () { OS.polyDraft = null; OS.polyHover = null; OS.needScreen = true; OS.ev.emit('poly:change'); };
function drawShape(st) {
  const c = OS.bufCtx, set = st.set, S = OS.S;
  if (st.prev) c.clearRect(st.prev.x - 1, st.prev.y - 1, st.prev.w + 2, st.prev.h + 2);
  let [ax, ay] = st.a || [0, 0], [bx, by] = st.b || [0, 0];
  const path = new Path2D(); let pts;
  const type = st.poly ? 'poly' : set.type;
  if (type === 'line') {
    if (st.shift) { const ang = Math.round(Math.atan2(by - ay, bx - ax) / (Math.PI / 4)) * (Math.PI / 4); const d = Math.hypot(bx - ax, by - ay); bx = ax + Math.cos(ang) * d; by = ay + Math.sin(ang) * d; }
    path.moveTo(ax, ay); path.lineTo(bx, by); pts = [[ax, ay], [bx, by]];
  } else if (type === 'rect' || type === 'ellipse') {
    if (st.shift) { const s = Math.max(Math.abs(bx - ax), Math.abs(by - ay)); bx = ax + Math.sign(bx - ax || 1) * s; by = ay + Math.sign(by - ay || 1) * s; }
    const x = Math.min(ax, bx), y = Math.min(ay, by), w = Math.abs(bx - ax), h = Math.abs(by - ay);
    if (type === 'rect') path.rect(x, y, w, h); else path.ellipse(x + w / 2, y + h / 2, Math.max(0.5, w / 2), Math.max(0.5, h / 2), 0, 0, Math.PI * 2);
    pts = [[x, y], [x + w, y + h]];
  } else { st.poly.forEach((q, i) => i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])); path.closePath(); pts = st.poly; }
  const sym = S.ruler.type === 'sym';
  const doDraw = () => {
    c.fillStyle = S.color; c.strokeStyle = S.color; c.lineWidth = set.size; c.lineJoin = 'round'; c.lineCap = 'round';
    if (type !== 'line' && (set.style === 'fill' || set.style === 'both')) c.fill(path);
    if (type === 'line' || set.style === 'stroke' || set.style === 'both') c.stroke(path);
  };
  doDraw();
  let bb = ptsBounds(pts, set.size / 2 + 3);
  if (sym) { c.save(); c.translate(2 * S.ruler.symX, 0); c.scale(-1, 1); doDraw(); c.restore(); bb = OS.util.rectUnion(bb, ptsBounds(mirrorPts(pts), set.size / 2 + 3)); }
  OS.dirtyRect(OS.util.rectUnion(st.prev, bb)); st.prev = bb; st.bbox = bb;
}

/* ---------- スポイト ---------- */
OS.sampleAt = function (x, y) {
  const d = OS.S.doc; x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= d.w || y >= d.h) return null;
  OS.flushComposite();
  const p = OS.compCtx.getImageData(x, y, 1, 1).data;
  if (p[3] < 8) return d.bg.visible ? d.bg.color : null;
  const a = p[3] / 255; const mix = v => Math.round(v * a + 255 * (1 - a)); // 半とうめいは白の上の色
  return OS.color.rgbToHex(mix(p[0]), mix(p[1]), mix(p[2]));
};

/* ---------- バケツ ---------- */
function dilate(m, w, h, times) {
  let a = m, b = new Uint8Array(m.length);
  for (let t = 0; t < times; t++) {
    const diag = t % 2 === 1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x; if (a[i]) { b[i] = 1; continue; }
        let v = (x > 0 && a[i - 1]) || (x < w - 1 && a[i + 1]) || (y > 0 && a[i - w]) || (y < h - 1 && a[i + w]);
        if (!v && diag) v = (x > 0 && y > 0 && a[i - w - 1]) || (x < w - 1 && y > 0 && a[i - w + 1]) || (x > 0 && y < h - 1 && a[i + w - 1]) || (x < w - 1 && y < h - 1 && a[i + w + 1]);
        b[i] = v ? 1 : 0;
      }
    }
    const t2 = a === m ? new Uint8Array(m.length) : a; a = b; b = t2;
  }
  return a;
}
OS.fillAt = function (x, y) {
  const S = OS.S, d = S.doc, set = OS.TOOLS.fill, L = OS.cur();
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= d.w || y >= d.h) return;
  if (!OS.canPaint(L)) return;
  const w = d.w, h = d.h, n = w * h;
  const refCv = set.ref === 'all' ? OS.renderFlat({ bg: false }) : L.canvas;
  const ref = refCv.getContext('2d').getImageData(0, 0, w, h).data;
  const si = (y * w + x) * 4; const ta = ref[si + 3];
  const tr = ref[si] * ta / 255, tg = ref[si + 1] * ta / 255, tb = ref[si + 2] * ta / 255;
  const thr = set.tol * 2.55 + 0.5;
  const bar = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const a = ref[p + 3]; const r = ref[p] * a / 255, g = ref[p + 1] * a / 255, b = ref[p + 2] * a / 255;
    if (Math.max(Math.abs(r - tr), Math.abs(g - tg), Math.abs(b - tb), Math.abs(a - ta)) > thr) bar[i] = 1;
  }
  let blk = bar;
  const gIt = set.gap * 2;
  if (gIt > 0) { const b2 = dilate(bar, w, h, gIt); if (!b2[y * w + x]) blk = b2; }
  // スキャンライン塗り
  const reg = new Uint8Array(n); const stack = [x, y];
  while (stack.length) {
    const sy = stack.pop(), sx0 = stack.pop(); let sx = sx0; const row = sy * w;
    if (reg[row + sx] || blk[row + sx]) continue;
    while (sx > 0 && !blk[row + sx - 1] && !reg[row + sx - 1]) sx--;
    let upOpen = false, dnOpen = false;
    for (; sx < w && !blk[row + sx] && !reg[row + sx]; sx++) {
      reg[row + sx] = 1;
      if (sy > 0) { const u = row - w + sx; if (!blk[u] && !reg[u]) { if (!upOpen) { stack.push(sx, sy - 1); upOpen = true; } } else upOpen = false; }
      if (sy < h - 1) { const dn = row + w + sx; if (!blk[dn] && !reg[dn]) { if (!dnOpen) { stack.push(sx, sy + 1); dnOpen = true; } } else dnOpen = false; }
    }
  }
  let R = reg;
  if (blk !== bar) { R = dilate(reg, w, h, gIt + 1); for (let i = 0; i < n; i++) if (bar[i]) R[i] = 0; }
  if (set.expand > 0) R = dilate(R, w, h, set.expand);
  let x1 = w, y1 = h, x2 = -1, y2 = -1;
  for (let j = 0; j < h; j++) { const row = j * w; for (let i = 0; i < w; i++) if (R[row + i]) { if (i < x1) x1 = i; if (i > x2) x2 = i; if (j < y1) y1 = j; y2 = j; } }
  if (x2 < 0) return;
  const bb = { x: x1, y: y1, w: x2 - x1 + 1, h: y2 - y1 + 1 };
  const img = new ImageData(bb.w, bb.h); const o = img.data; const [cr, cg, cb] = OS.color.hexToRgb(S.color);
  for (let j = 0; j < bb.h; j++) for (let i = 0; i < bb.w; i++) { if (R[(bb.y + j) * w + bb.x + i]) { const p = (j * bb.w + i) * 4; o[p] = cr; o[p + 1] = cg; o[p + 2] = cb; o[p + 3] = 255; } }
  OS.beginPx(L);
  OS.bufCtx.clearRect(0, 0, OS.buf.width, OS.buf.height); OS.bufCtx.putImageData(img, bb.x, bb.y);
  applyBuffer(L.ctx, L, { tool: 'fill', set }, bb, 0, 0);
  OS.endPx(L, bb);
  OS.ev.emit('fill');
};

/* ---------- 選択範囲 ---------- */
OS.applySelPath = function (pts, mode) {
  const S = OS.S, d = S.doc;
  const before = OS.cloneSel(S.sel);
  let mask, paths, inverted = false;
  if (mode === 'new' || !S.sel) {
    if (mode === 'sub') return;
    mask = OS.util.mk(d.w, d.h); paths = [];
  } else { const c = OS.cloneSel(S.sel); mask = c.mask; paths = c.paths; inverted = c.inverted; }
  const m = mask.getContext('2d'); const p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); p.closePath();
  m.globalCompositeOperation = mode === 'sub' ? 'destination-out' : 'source-over'; m.fillStyle = '#fff'; m.fill(p); m.globalCompositeOperation = 'source-over';
  paths.push({ pts: pts.map(q => [q[0], q[1]]), mode });
  const bounds = OS.util.opaqueBounds(mask);
  S.sel = bounds ? { mask, paths, inverted, bounds } : null;
  OS.hist.push({ type: 'sel', before, after: OS.cloneSel(S.sel) }); OS.needScreen = true;
  OS.ev.emit('select:make'); OS.ev.emit('sel:change');
};
OS.selectAll = function () { const d = OS.S.doc; OS.applySelPath([[0, 0], [d.w, 0], [d.w, d.h], [0, d.h]], 'new'); };
OS.selectNone = function () { if (!OS.S.sel) return; const before = OS.cloneSel(OS.S.sel); OS.S.sel = null; OS.hist.push({ type: 'sel', before, after: null }); OS.needScreen = true; OS.ev.emit('sel:change'); };
OS.selectInvert = function () {
  const S = OS.S, d = S.doc; if (!S.sel) { OS.selectAll(); return; }
  const before = OS.cloneSel(S.sel); const m = OS.util.mk(d.w, d.h), c = m.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, d.w, d.h); c.globalCompositeOperation = 'destination-out'; c.drawImage(S.sel.mask, 0, 0);
  const bounds = OS.util.opaqueBounds(m);
  S.sel = bounds ? { mask: m, paths: S.sel.paths, inverted: !S.sel.inverted, bounds } : null;
  OS.hist.push({ type: 'sel', before, after: OS.cloneSel(S.sel) }); OS.needScreen = true; OS.ev.emit('sel:change');
};
OS.selectPanelAt = function (x, y) {
  const d = OS.S.doc; if (!d.panels) return false;
  const p = d.panels.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h); if (!p) { OS.toast('コマの中をタップしてね'); return false; }
  const i = 5; OS.applySelPath([[p.x + i, p.y + i], [p.x + p.w - i, p.y + i], [p.x + p.w - i, p.y + p.h - i], [p.x + i, p.y + p.h - i]], 'new');
  OS.ev.emit('panel:select'); return true;
};
OS.selDelete = function () {
  const S = OS.S, L = OS.cur(); if (!S.sel) { OS.toast('先に、えらんでね'); return; } if (!OS.canPaint(L)) return;
  OS.beginPx(L); L.ctx.globalCompositeOperation = 'destination-out'; L.ctx.drawImage(S.sel.mask, 0, 0); L.ctx.globalCompositeOperation = 'source-over';
  OS.endPx(L, S.sel.bounds);
};
OS.clip = null;
OS.selCopy = function () {
  const S = OS.S, L = OS.cur();
  const b = S.sel ? S.sel.bounds : OS.util.opaqueBounds(L.canvas); if (!b) { OS.toast('コピーするものがありません'); return false; }
  const c = OS.util.mk(b.w, b.h), x = c.getContext('2d'); x.drawImage(L.canvas, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  if (S.sel) { x.globalCompositeOperation = 'destination-in'; x.drawImage(S.sel.mask, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h); }
  OS.clip = { cv: c, x: b.x, y: b.y }; OS.toast('コピーしました'); OS.ev.emit('copy'); return true;
};
OS.selToNewLayer = function () {
  if (!OS.selCopy()) return; OS.pasteInternal(true);
};
OS.pasteInternal = function (inPlace) {
  if (!OS.clip) { OS.toast('コピーしたものがありません'); return; }
  const c = OS.clip; OS.importImage(c.cv, 'はりつけ', { x: c.x + c.cv.width / 2, y: c.y + c.cv.height / 2, keep: true, commit: !!inPlace });
};

/* ---------- 変形（いどう・拡大縮小・回転） ---------- */
OS.startXf = function () {
  const S = OS.S, L = OS.cur(); if (S.xf) return true;
  if (!OS.canPaint(L)) return false;
  let b, fromSel = false;
  if (S.sel) { b = S.sel.bounds; fromSel = true; } else b = OS.util.opaqueBounds(L.canvas);
  if (!b) { OS.toast('このレイヤーには、まだ何もかかれていません'); return false; }
  OS.beginPx(L);
  const f = OS.util.mk(b.w, b.h), fx = f.getContext('2d'); fx.drawImage(L.canvas, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  if (fromSel) { fx.globalCompositeOperation = 'destination-in'; fx.drawImage(S.sel.mask, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h); L.ctx.globalCompositeOperation = 'destination-out'; L.ctx.drawImage(S.sel.mask, 0, 0); L.ctx.globalCompositeOperation = 'source-over'; }
  else L.ctx.clearRect(b.x, b.y, b.w, b.h);
  S.xf = { layerId: L.id, float: f, cx: b.x + b.w / 2, cy: b.y + b.h / 2, sx: 1, sy: 1, rot: 0, fromSel, selBefore: OS.cloneSel(S.sel), merge: false, box: null };
  xfDirty(); OS.ev.emit('xf:start'); return true;
};
// 画像を新しいレイヤーに取りこむ（変形モードで置き場所をきめる）
OS.importImage = function (img, name, opt = {}) {
  const S = OS.S, d = S.doc;
  if (S.xf) OS.commitXf();
  if (d.layers.length >= OS.maxLayers()) { OS.toast('レイヤーはこれ以上ふやせません（' + OS.maxLayers() + 'まい）'); return false; }
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height; if (!iw || !ih) return false;
  const f = OS.util.mk(iw, ih); f.getContext('2d').drawImage(img, 0, 0);
  OS.structChange(() => { const L = OS.makeLayer(name || 'がぞう', d.w, d.h); d.layers.splice(OS.curIndex() + 1, 0, L); S.curId = L.id; });
  const L = OS.cur(); OS.beginPx(L);
  const s = opt.keep ? 1 : Math.min(1, d.w * 0.9 / iw, d.h * 0.9 / ih);
  S.xf = { layerId: L.id, float: f, cx: opt.x != null ? opt.x : d.w / 2, cy: opt.y != null ? opt.y : d.h / 2, sx: s, sy: s, rot: 0, fromSel: false, selBefore: OS.cloneSel(S.sel), merge: true, box: null, imported: true };
  xfDirty(); OS.ev.emit('xf:start'); OS.ev.emit('import');
  if (opt.commit) OS.commitXf();
  else if (S.tool !== 'move') { S.prevTool = S.tool; OS.setTool('move'); }
  return true;
};
function xfCorners(xf) {
  const hw = xf.float.width / 2, hh = xf.float.height / 2; const c = Math.cos(xf.rot), s = Math.sin(xf.rot);
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => { x *= xf.sx; y *= xf.sy; return [xf.cx + x * c - y * s, xf.cy + x * s + y * c]; });
}
function xfDirty() {
  const xf = OS.S.xf; if (!xf) return; const bb = ptsBounds(xfCorners(xf), 4);
  OS.dirtyRect(OS.util.rectUnion(xf.box, bb)); xf.box = bb; OS.needScreen = true;
}
OS.xfDirty = xfDirty;
OS.xfPreview = function (L, r) {
  const xf = OS.S.xf; const P = OS.pool('xfp', r.w, r.h), p = P.getContext('2d');
  p.drawImage(L.canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  p.save(); p.translate(-r.x, -r.y); drawFloat(p, xf); p.restore();
  return P;
};
function drawFloat(ctx, xf) {
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.translate(xf.cx, xf.cy); ctx.rotate(xf.rot); ctx.scale(xf.sx, xf.sy);
  ctx.drawImage(xf.float, -xf.float.width / 2, -xf.float.height / 2); ctx.restore();
}
OS.xfHandles = function () {
  const xf = OS.S.xf; if (!xf) return null;
  const cs = xfCorners(xf).map(p => OS.toScreen(p[0], p[1]));
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const es = [mid(cs[0], cs[1]), mid(cs[1], cs[2]), mid(cs[2], cs[3]), mid(cs[3], cs[0])];
  const ctr = OS.toScreen(xf.cx, xf.cy);
  const top = es[0]; let vx = top.x - ctr.x, vy = top.y - ctr.y; const l = Math.hypot(vx, vy) || 1; vx /= l; vy /= l;
  const rot = { x: top.x + vx * 36, y: top.y + vy * 36 };
  return { cs, es, ctr, rot };
};
OS.drawXfHandles = function (ctx) {
  const h = OS.xfHandles(); if (!h) return;
  ctx.save(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#ff7a1a';
  ctx.beginPath(); h.cs.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(h.es[0].x, h.es[0].y); ctx.lineTo(h.rot.x, h.rot.y); ctx.stroke();
  const box = (p, s) => { ctx.fillStyle = '#fff'; ctx.fillRect(p.x - s, p.y - s, s * 2, s * 2); ctx.strokeRect(p.x - s, p.y - s, s * 2, s * 2); };
  h.cs.forEach(p => box(p, 8)); h.es.forEach(p => box(p, 6));
  ctx.beginPath(); ctx.arc(h.rot.x, h.rot.y, 10, 0, 7); ctx.fillStyle = '#ff7a1a'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
};
OS.xfHit = function (sx, sy) {
  const h = OS.xfHandles(); if (!h) return null; const near = (p, r) => Math.hypot(p.x - sx, p.y - sy) <= r;
  if (near(h.rot, 20)) return { k: 'rot' };
  for (let i = 0; i < 4; i++) if (near(h.cs[i], 18)) return { k: 'corner', i };
  for (let i = 0; i < 4; i++) if (near(h.es[i], 16)) return { k: 'edge', i };
  return { k: 'move' };
};
OS.xfDragStart = function (hit, p) {
  const xf = OS.S.xf; xf.drag = { hit, p0: p, cx: xf.cx, cy: xf.cy, sx: xf.sx, sy: xf.sy, rot: xf.rot, a0: Math.atan2(p.y - xf.cy, p.x - xf.cx), d0: Math.hypot(p.x - xf.cx, p.y - xf.cy) || 1 };
};
OS.xfDragMove = function (p, shift) {
  const xf = OS.S.xf; const g = xf && xf.drag; if (!g) return;
  if (g.hit.k === 'move') { xf.cx = g.cx + p.x - g.p0.x; xf.cy = g.cy + p.y - g.p0.y; }
  else if (g.hit.k === 'rot') { let a = g.rot + Math.atan2(p.y - xf.cy, p.x - xf.cx) - g.a0; if (shift) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12); xf.rot = a; }
  else if (g.hit.k === 'corner') { const f = Math.max(0.01, Math.hypot(p.x - xf.cx, p.y - xf.cy) / g.d0); xf.sx = g.sx * f; xf.sy = g.sy * f; }
  else if (g.hit.k === 'edge') {
    const c = Math.cos(-xf.rot), s = Math.sin(-xf.rot); const lx = (p.x - xf.cx) * c - (p.y - xf.cy) * s, ly = (p.x - xf.cx) * s + (p.y - xf.cy) * c;
    if (g.hit.i % 2 === 1) { const v = Math.abs(lx) * 2 / xf.float.width; xf.sx = Math.sign(g.sx) * Math.max(0.01, v); }
    else { const v = Math.abs(ly) * 2 / xf.float.height; xf.sy = Math.sign(g.sy) * Math.max(0.01, v); }
  }
  xfDirty();
};
OS.xfDragEnd = function () { const xf = OS.S.xf; if (xf) xf.drag = null; };
OS.xfFlip = function (h) { const xf = OS.S.xf; if (!xf) return; if (h) xf.sx *= -1; else xf.sy *= -1; xfDirty(); };
OS.commitXf = function () {
  const S = OS.S, xf = S.xf; if (!xf) return;
  const L = OS.layerById(xf.layerId); drawFloat(L.ctx, xf); S.xf = null;
  const d = S.doc; const e = OS.endPx(L, { x: 0, y: 0, w: d.w, h: d.h }, true);
  const items = [e];
  if (xf.fromSel && S.sel) { items.push({ type: 'sel', before: xf.selBefore, after: null }); S.sel = null; OS.ev.emit('sel:change'); }
  const entry = items.length > 1 ? { type: 'multi', items } : e;
  if (xf.merge) OS.hist.pushMerge(entry); else OS.hist.push(entry);
  OS.dirtyAll(); OS.ev.emit('xf:end'); OS.ev.emit('xf:commit');
  if (S.prevTool) { const t = S.prevTool; S.prevTool = null; OS.setTool(t); }
};
OS.cancelXf = function () {
  const S = OS.S, xf = S.xf; if (!xf) return;
  const L = OS.layerById(xf.layerId); L.ctx.globalCompositeOperation = 'copy'; L.ctx.drawImage(OS.backup, 0, 0); L.ctx.globalCompositeOperation = 'source-over';
  S.xf = null; OS.dirtyAll();
  if (xf.imported) OS.hist.undo();
  OS.ev.emit('xf:end');
  if (S.prevTool) { const t = S.prevTool; S.prevTool = null; OS.setTool(t); }
};

/* ---------- レイヤーの反転 ---------- */
OS.flipLayer = function (horizontal) {
  const L = OS.cur(), d = OS.S.doc; if (!OS.canPaint(L)) return;
  OS.beginPx(L); L.ctx.save(); L.ctx.globalCompositeOperation = 'copy';
  if (horizontal) { L.ctx.translate(d.w, 0); L.ctx.scale(-1, 1); } else { L.ctx.translate(0, d.h); L.ctx.scale(1, -1); }
  L.ctx.drawImage(OS.backup, 0, 0); L.ctx.restore();
  OS.endPx(L, { x: 0, y: 0, w: d.w, h: d.h }); OS.ev.emit('layer:flip');
};

/* ---------- 線画抽出 ---------- */
OS.lineArt = function (src, thr, soft, keepColor) {
  const w = src.width, h = src.height; const c = OS.util.mk(w, h), x = c.getContext('2d'); x.drawImage(src, 0, 0);
  const img = x.getImageData(0, 0, w, h), p = img.data; soft = Math.max(1, soft);
  for (let i = 0; i < p.length; i += 4) {
    const a0 = p[i + 3] / 255; const r = p[i] * a0 + 255 * (1 - a0), g = p[i + 1] * a0 + 255 * (1 - a0), b = p[i + 2] * a0 + 255 * (1 - a0);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const a = OS.util.clamp((thr - lum) / soft, 0, 1);
    if (!keepColor) { p[i] = 20; p[i + 1] = 20; p[i + 2] = 24; }
    else { const k = lum > 0 ? Math.min(1, (lum - 40) / 255) : 0; p[i] = Math.round(r * (1 - k * 0.3)); p[i + 1] = Math.round(g * (1 - k * 0.3)); p[i + 2] = Math.round(b * (1 - k * 0.3)); }
    p[i + 3] = Math.round(a * 255);
  }
  x.putImageData(img, 0, 0); return c;
};
