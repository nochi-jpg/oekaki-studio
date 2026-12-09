/* ===== render.js : 表示（ズーム・回転・反転）と画面への描画 ===== */
'use strict';
OS.view = { zoom: 1, rot: 0, x: 0, y: 0, flip: false };
OS.screen = { cv: null, ctx: null, w: 0, h: 0, dpr: 1 };

OS.viewMatrix = function () {
  const v = OS.view, d = OS.S.doc;
  const m = new DOMMatrix();
  m.translateSelf(v.x, v.y); m.rotateSelf(v.rot * 180 / Math.PI); m.scaleSelf(v.flip ? -v.zoom : v.zoom, v.zoom); m.translateSelf(-d.w / 2, -d.h / 2);
  return m;
};
OS.toDoc = function (sx, sy) { const p = OS.viewMatrix().inverse().transformPoint(new DOMPoint(sx, sy)); return { x: p.x, y: p.y }; };
OS.toScreen = function (x, y) { const p = OS.viewMatrix().transformPoint(new DOMPoint(x, y)); return { x: p.x, y: p.y }; };

OS.fitView = function () {
  const s = OS.screen, d = OS.S.doc; if (!d || !s.w) return;
  const pad = 36;
  const z = Math.min((s.w - pad * 2) / d.w, (s.h - pad * 2) / d.h);
  OS.view.zoom = OS.util.clamp(z, 0.02, 32); OS.view.rot = 0; OS.view.x = s.w / 2; OS.view.y = s.h / 2;
  OS.needScreen = true; OS.ev.emit('view:change');
};
OS.zoomAt = function (factor, sx, sy) {
  const v = OS.view; const nz = OS.util.clamp(v.zoom * factor, 0.02, 32); const f = nz / v.zoom;
  v.x = sx + (v.x - sx) * f; v.y = sy + (v.y - sy) * f; v.zoom = nz; OS.needScreen = true; OS.ev.emit('view:change');
};
OS.toggleFlipView = function () {
  OS.view.flip = !OS.view.flip; OS.needScreen = true; OS.ev.emit('view:flip', OS.view.flip); OS.ev.emit('view:change');
};

OS.resizeScreen = function () {
  const s = OS.screen; const box = s.cv.parentElement.getBoundingClientRect();
  s.dpr = Math.min(window.devicePixelRatio || 1, 2);
  const nw = Math.round(box.width), nh = Math.round(box.height);
  const first = !s.w;
  const dx = (nw - s.w) / 2, dy = (nh - s.h) / 2;
  s.w = nw; s.h = nh;
  s.cv.width = Math.round(nw * s.dpr); s.cv.height = Math.round(nh * s.dpr);
  s.cv.style.width = nw + 'px'; s.cv.style.height = nh + 'px';
  if (first) OS.fitView(); else { OS.view.x += dx; OS.view.y += dy; }
  OS.needScreen = true;
};

let checker = null;
function checkerPattern(ctx) {
  if (checker) return checker;
  const c = OS.util.mk(16, 16), x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#dfe2ea'; x.fillRect(0, 0, 8, 8); x.fillRect(8, 8, 8, 8);
  checker = ctx.createPattern(c, 'repeat'); return checker;
}

OS.drawScreen = function () {
  const s = OS.screen, ctx = s.ctx, d = OS.S.doc; if (!d) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, s.cv.width, s.cv.height);
  ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
  const m = OS.viewMatrix();
  ctx.save();
  ctx.setTransform(new DOMMatrix([s.dpr, 0, 0, s.dpr, 0, 0]).multiply(m));
  // かげ
  ctx.save(); ctx.shadowColor = 'rgba(60,50,110,0.22)'; ctx.shadowBlur = 24 / OS.view.zoom * 1; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, d.w, d.h); ctx.restore();
  if (!d.bg.visible) {
    ctx.save(); ctx.fillStyle = checkerPattern(ctx);
    const z = OS.view.zoom; ctx.scale(1 / z, 1 / z); ctx.fillRect(0, 0, d.w * z, d.h * z); ctx.restore();
  }
  ctx.imageSmoothingEnabled = OS.view.zoom < 2.5; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(OS.comp, 0, 0);
  ctx.restore();
  OS.drawOverlays(ctx, m);
};

let antsOffset = 0;
OS.drawOverlays = function (ctx, m) {
  const S = OS.S, d = S.doc, z = OS.view.zoom;
  const tp = (x, y) => m.transformPoint(new DOMPoint(x, y));
  // 選択範囲（点線）
  if (S.sel) {
    ctx.save(); ctx.lineWidth = 1.5;
    const path = new Path2D();
    const add = pts => { if (pts.length < 2) return; const p0 = tp(pts[0][0], pts[0][1]); path.moveTo(p0.x, p0.y); for (let i = 1; i < pts.length; i++) { const p = tp(pts[i][0], pts[i][1]); path.lineTo(p.x, p.y); } path.closePath(); };
    S.sel.paths.forEach(p => add(p.pts));
    if (S.sel.inverted) add([[0, 0], [d.w, 0], [d.w, d.h], [0, d.h]]);
    ctx.strokeStyle = '#fff'; ctx.setLineDash([]); ctx.stroke(path);
    ctx.strokeStyle = '#2a2140'; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -antsOffset; ctx.stroke(path);
    ctx.restore();
  }
  // なげなわ・四角選択の途中
  if (OS.selDraft && OS.selDraft.pts.length > 1) {
    ctx.save(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#ff7a1a'; ctx.setLineDash([5, 4]);
    ctx.beginPath(); OS.selDraft.pts.forEach((p, i) => { const q = tp(p[0], p[1]); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.closePath(); ctx.stroke(); ctx.restore();
  }
  // 多角形の途中
  if (OS.polyDraft && OS.polyDraft.length) {
    ctx.save(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#ff7a1a';
    ctx.beginPath(); OS.polyDraft.forEach((p, i) => { const q = tp(p[0], p[1]); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
    if (OS.polyHover) { const q = tp(OS.polyHover[0], OS.polyHover[1]); ctx.lineTo(q.x, q.y); }
    ctx.stroke();
    OS.polyDraft.forEach((p, i) => { const q = tp(p[0], p[1]); ctx.beginPath(); ctx.arc(q.x, q.y, i === 0 ? 7 : 4, 0, 7); ctx.fillStyle = i === 0 ? '#ff7a1a' : '#fff'; ctx.fill(); ctx.stroke(); });
    ctx.restore();
  }
  // ものさし
  const R = S.ruler;
  if (R.type === 'line' && R.line) {
    const a = tp(R.line.x1, R.line.y1), b = tp(R.line.x2, R.line.y2);
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, L = 4000;
    ctx.save(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(80,90,255,0.75)'; ctx.setLineDash([10, 6]);
    ctx.beginPath(); ctx.moveTo(a.x - ux * L, a.y - uy * L); ctx.lineTo(b.x + ux * L, b.y + uy * L); ctx.stroke(); ctx.setLineDash([]);
    [a, b].forEach(p => { ctx.beginPath(); ctx.arc(p.x, p.y, 11, 0, 7); ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#5a5cff'; ctx.stroke(); });
    ctx.restore();
  } else if (R.type === 'sym') {
    const a = tp(R.symX, 0), b = tp(R.symX, d.h); const mid = tp(R.symX, d.h / 2);
    ctx.save(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,90,160,0.8)'; ctx.setLineDash([10, 6]);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(mid.x, mid.y, 12, 0, 7); ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#ff4f9a'; ctx.stroke();
    ctx.restore();
  }
  // 変形のハンドル
  if (S.xf) OS.drawXfHandles(ctx, m);
  // ブラシのカーソル
  const hv = OS.hover;
  if (hv && hv.show && OS.toolHasSize(S.tool) && !S.xf) {
    const r = Math.max(1, OS.toolSize() * z / 2);
    ctx.save(); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(hv.x, hv.y, r + 1, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(30,20,60,0.75)'; ctx.beginPath(); ctx.arc(hv.x, hv.y, r, 0, 7); ctx.stroke();
    if (r < 6) { ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.moveTo(hv.x - 9, hv.y); ctx.lineTo(hv.x - 4, hv.y); ctx.moveTo(hv.x + 4, hv.y); ctx.lineTo(hv.x + 9, hv.y); ctx.moveTo(hv.x, hv.y - 9); ctx.lineTo(hv.x, hv.y - 4); ctx.moveTo(hv.x, hv.y + 4); ctx.lineTo(hv.x, hv.y + 9); ctx.stroke(); ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(30,20,60,0.85)'; ctx.stroke(); }
    ctx.restore();
  }
  // スポイト中の色見本
  if (OS.pickPreview) {
    const p = OS.pickPreview; ctx.save();
    ctx.beginPath(); ctx.arc(p.x, p.y - 56, 26, 0, 7); ctx.fillStyle = p.color; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.stroke();
    ctx.restore();
  }
};

OS.loop = function () {
  if (OS.S.sel) { antsOffset = (antsOffset + 0.4) % 22; OS.needScreen = true; }
  if (OS.dirty) OS.flushComposite();
  if (OS.needScreen) { OS.needScreen = false; OS.drawScreen(); }
  if (OS.thumbsDirty) { OS.thumbsDirty = false; OS.ev.emit('thumbs'); }
  requestAnimationFrame(OS.loop);
};
