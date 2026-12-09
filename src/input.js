/* ===== input.js : ペン・タッチ・トラックパッド・キーボード ===== */
'use strict';
OS.inp = { ptrs: new Map(), mode: null, id: null, g: null, keys: {}, maxTouch: 0, lp: null, penActive: false };

OS.initInput = function (stage) {
  const I = OS.inp, S = OS.S;
  const local = e => { const b = stage.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const docPt = (e, sp) => { sp = sp || local(e); const d = OS.toDoc(sp.x, sp.y); return { x: d.x, y: d.y, pressure: e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5, type: e.pointerType, sx: sp.x, sy: sp.y }; };
  const touches = () => [...I.ptrs.values()].filter(p => p.type === 'touch');
  const isPalm = e => e.pointerType === 'touch' && (e.width > 45 || e.height > 45);

  function clearLongPress() { if (I.lp) { clearTimeout(I.lp.t); I.lp = null; } }
  function endMode(e, cancel) {
    const m = I.mode; clearLongPress();
    if (m === 'draw') { if (cancel) OS.strokeCancel(); else OS.strokeEnd(e ? docPt(e) : null); }
    else if (m === 'shape') { if (cancel) { OS.S.stroke = null; OS.dirtyAll(); } else OS.shapeEnd(); }
    else if (m === 'sel') finishSel(cancel);
    else if (m === 'pick') { if (!cancel && OS.pickPreview) { OS.setColor(OS.pickPreview.color); OS.ev.emit('pick'); } OS.pickPreview = null; OS.needScreen = true; }
    else if (m === 'xf') OS.xfDragEnd();
    else if (m === 'ruler') { OS.ev.emit('ruler:move'); }
    else if (m === 'tapfill') { if (!cancel && I.fillP) OS.fillAt(I.fillP.x, I.fillP.y); I.fillP = null; }
    I.mode = null; I.id = null;
  }
  function finishSel(cancel) {
    const dr = OS.selDraft; OS.selDraft = null; OS.needScreen = true; if (cancel || !dr) return;
    const a = OS.toScreen(dr.pts[0][0], dr.pts[0][1]); let far = 0;
    dr.pts.forEach(p => { const q = OS.toScreen(p[0], p[1]); far = Math.max(far, Math.hypot(q.x - a.x, q.y - a.y)); });
    if (far < 6 || dr.pts.length < 3) { if (dr.mode === 'new') OS.selectNone(); return; }
    OS.applySelPath(dr.pts, dr.mode);
  }
  function selMode(e) { if (e.shiftKey) return 'add'; if (e.altKey) return 'sub'; return OS.TOOLS[S.tool].selMode || 'new'; }

  function startTool(e) {
    const sp = local(e), p = docPt(e, sp);
    // 変形中
    if (S.xf) { const hit = OS.xfHit(sp.x, sp.y); OS.xfDragStart(hit, p); I.mode = 'xf'; I.id = e.pointerId; return; }
    // ものさしのハンドル
    const R = S.ruler;
    if (R.type === 'line' && R.line) {
      const a = OS.toScreen(R.line.x1, R.line.y1), b = OS.toScreen(R.line.x2, R.line.y2);
      const ha = Math.hypot(a.x - sp.x, a.y - sp.y) < 22, hb = Math.hypot(b.x - sp.x, b.y - sp.y) < 22;
      if (ha || hb) { I.mode = 'ruler'; I.id = e.pointerId; I.rulerH = ha ? 1 : 2; return; }
    } else if (R.type === 'sym') {
      const m = OS.toScreen(R.symX, S.doc.h / 2); if (Math.hypot(m.x - sp.x, m.y - sp.y) < 24) { I.mode = 'ruler'; I.id = e.pointerId; I.rulerH = 'sym'; return; }
    }
    if (OS.pickPanel) { OS.pickPanel = false; OS.ev.emit('panelpick', false); OS.selectPanelAt(p.x, p.y); return; }
    const t = S.tool;
    if (OS.BRUSHLIKE.includes(t)) {
      if (!OS.strokeStart(p)) return;
      I.mode = 'draw'; I.id = e.pointerId; I.t0 = performance.now();
      if (S.longPressPick && t !== 'blur') {
        I.lp = { sx: sp.x, sy: sp.y, t: setTimeout(() => { if (I.mode === 'draw' && I.lp) { OS.strokeCancel(); I.mode = 'pick'; const c = OS.sampleAt(p.x, p.y); OS.pickPreview = c ? { x: I.lp.sx, y: I.lp.sy, color: c } : null; OS.needScreen = true; OS.ev.emit('longpress'); } }, 550) };
      }
    } else if (t === 'shape') {
      if (OS.shapeStart(p)) { I.mode = 'shape'; I.id = e.pointerId; }
    } else if (t === 'fill') { if (e.pointerType === 'touch') { I.mode = 'tapfill'; I.id = e.pointerId; I.fillP = p; } else OS.fillAt(p.x, p.y); }
    else if (t === 'picker') { I.mode = 'pick'; I.id = e.pointerId; const c = OS.sampleAt(p.x, p.y); OS.pickPreview = c ? { x: sp.x, y: sp.y, color: c } : null; OS.needScreen = true; }
    else if (t === 'lasso' || t === 'rectsel') { OS.selDraft = { pts: [[p.x, p.y]], mode: selMode(e), a: [p.x, p.y], rect: t === 'rectsel' }; I.mode = 'sel'; I.id = e.pointerId; }
    else if (t === 'move') { if (OS.startXf()) { OS.xfDragStart({ k: 'move' }, p); I.mode = 'xf'; I.id = e.pointerId; } }
  }
  function moveTool(e) {
    const sp = local(e), p = docPt(e, sp);
    if (I.lp && Math.hypot(sp.x - I.lp.sx, sp.y - I.lp.sy) > 7) clearLongPress();
    if (I.mode === 'draw') {
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      (evs.length ? evs : [e]).forEach(ev => OS.strokeMove(docPt(ev)));
    } else if (I.mode === 'shape') OS.shapeMove(p, e.shiftKey);
    else if (I.mode === 'sel') {
      const dr = OS.selDraft; if (!dr) return;
      if (dr.rect) { const [ax, ay] = dr.a; let bx = p.x, by = p.y; if (e.shiftKey) { const s = Math.max(Math.abs(bx - ax), Math.abs(by - ay)); bx = ax + Math.sign(bx - ax || 1) * s; by = ay + Math.sign(by - ay || 1) * s; } dr.pts = [[ax, ay], [bx, ay], [bx, by], [ax, by]]; }
      else { const l = dr.pts[dr.pts.length - 1]; if (Math.hypot(l[0] - p.x, l[1] - p.y) * OS.view.zoom > 2) dr.pts.push([p.x, p.y]); }
      OS.needScreen = true;
    } else if (I.mode === 'pick') { const c = OS.sampleAt(p.x, p.y); OS.pickPreview = c ? { x: sp.x, y: sp.y, color: c } : null; OS.needScreen = true; }
    else if (I.mode === 'xf') OS.xfDragMove(p, e.shiftKey);
    else if (I.mode === 'ruler') {
      if (I.rulerH === 'sym') S.ruler.symX = OS.util.clamp(p.x, 0, S.doc.w);
      else if (I.rulerH === 1) { S.ruler.line.x1 = p.x; S.ruler.line.y1 = p.y; } else { S.ruler.line.x2 = p.x; S.ruler.line.y2 = p.y; }
      OS.needScreen = true;
    }
  }

  /* ---- ジェスチャー ---- */
  function gestureStart() {
    const ts = touches(); if (ts.length < 1) return;
    if (I.mode && I.mode !== 'gesture' && I.mode !== 'pan1') {
      // 描きはじめてすぐに2本目がきたら、その線は取り消す
      endMode(null, true);
    }
    const v = OS.view;
    I.mode = 'gesture';
    I.g = { t0: I.g && I.g.t0 ? I.g.t0 : performance.now(), moved: I.g ? I.g.moved : false, base: null };
    setBase();
  }
  function setBase() {
    const ts = touches(); const v = OS.view; if (!ts.length) return;
    const a = ts[0], b = ts[1] || ts[0];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    I.g.base = { mid, dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, ang: Math.atan2(b.y - a.y, b.x - a.x), zoom: v.zoom, rot: v.rot, doc: OS.toDoc(mid.x, mid.y), two: ts.length >= 2, start: ts.map(t => ({ x: t.x, y: t.y })) };
  }
  function gestureMove() {
    const ts = touches(); const g = I.g; if (!g || !g.base || !ts.length) return;
    const v = OS.view, B = g.base;
    const a = ts[0], b = ts[1] || ts[0];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (!g.moved) { const mv = ts.some((t, i) => B.start[i] && Math.hypot(t.x - B.start[i].x, t.y - B.start[i].y) > 10); if (mv) g.moved = true; }
    if (!g.moved) return;
    if (B.two && ts.length >= 2) {
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1; const ang = Math.atan2(b.y - a.y, b.x - a.x);
      v.zoom = OS.util.clamp(B.zoom * dist / B.dist, 0.02, 32);
      let r = B.rot + (ang - B.ang) * (v.flip ? -1 : 1);
      const deg = ((r * 180 / Math.PI) % 360 + 360) % 360; if (deg < 5 || deg > 355) r = 0;
      v.rot = r;
    }
    const now = OS.toScreen(B.doc.x, B.doc.y); v.x += mid.x - now.x; v.y += mid.y - now.y;
    OS.needScreen = true; OS.ev.emit('view:change'); OS.ev.emit('view:gesture');
  }
  function gestureEnd() {
    const g = I.g; if (!g) return;
    if (touches().length === 0) {
      const dt = performance.now() - g.t0;
      if (!g.moved && dt < 380) { if (I.maxTouch === 2) { if (OS.hist.undo()) OS.ev.emit('gesture:undo'); } else if (I.maxTouch >= 3) { if (OS.hist.redo()) OS.ev.emit('gesture:redo'); } }
      I.mode = null; I.g = null; I.maxTouch = 0;
    } else setBase();
  }

  stage.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (OS.blockInput) return;
    try { stage.setPointerCapture(e.pointerId); } catch (_) { }
    const sp = local(e);
    if (e.pointerType === 'touch') {
      if (I.penActive || isPalm(e)) return;
      I.ptrs.set(e.pointerId, { x: sp.x, y: sp.y, type: 'touch' });
      const n = touches().length; I.maxTouch = Math.max(I.maxTouch, n);
      OS.hover = null;
      if (S.palmReject) { gestureStart(); return; }
      if (n === 1 && !I.mode) {
        I.touchT0 = performance.now(); I.maxTouch = 1; startTool(e); if (!I.mode) { /* タップだけの道具 */ }
        return;
      }
      if (n >= 2) {
        if (I.mode === 'draw' || I.mode === 'shape' || I.mode === 'sel' || I.mode === 'pick' || I.mode === 'tapfill') {
          if (I.mode === 'tapfill' || performance.now() - (I.touchT0 || 0) < 300) { endMode(null, true); }
          else { endMode(null, false); }
        }
        if (!I.mode || I.mode === 'gesture') { if (!I.g) I.g = { t0: I.touchT0 || performance.now(), moved: false }; gestureStart(); }
      }
      return;
    }
    // ペン・マウス・トラックパッド
    I.ptrs.set(e.pointerId, { x: sp.x, y: sp.y, type: e.pointerType });
    if (e.pointerType === 'pen') { I.penActive = true; if (I.mode === 'gesture' || I.mode === 'pan1') { I.mode = null; I.g = null; } }
    if (I.mode) return;
    if (e.button === 1 || I.keys.Space) { I.mode = 'pan'; I.id = e.pointerId; I.last = sp; return; }
    if (I.keys.KeyR) { I.mode = 'rotate'; I.id = e.pointerId; I.last = sp; return; }
    if (e.button !== 0) return;
    startTool(e);
  }, { passive: false });

  stage.addEventListener('pointermove', e => {
    const sp = local(e);
    if (e.pointerType !== 'touch') {
      OS.hover = { x: sp.x, y: sp.y, show: true }; OS.needScreen = true;
      if (OS.polyDraft) { const p = OS.toDoc(sp.x, sp.y); OS.polyHover = [p.x, p.y]; }
    }
    const rec = I.ptrs.get(e.pointerId); if (rec) { rec.x = sp.x; rec.y = sp.y; }
    if (e.pointerType === 'touch' && (I.mode === 'gesture')) { gestureMove(); return; }
    if (I.id !== e.pointerId) return;
    if (I.mode === 'pan') { OS.view.x += sp.x - I.last.x; OS.view.y += sp.y - I.last.y; I.last = sp; OS.needScreen = true; OS.ev.emit('view:change'); return; }
    if (I.mode === 'rotate') {
      const v = OS.view; const a0 = Math.atan2(I.last.y - v.y, I.last.x - v.x), a1 = Math.atan2(sp.y - v.y, sp.x - v.x);
      v.rot += a1 - a0; I.last = sp; OS.needScreen = true; OS.ev.emit('view:change'); return;
    }
    moveTool(e);
  });
  const up = e => {
    const rec = I.ptrs.get(e.pointerId); I.ptrs.delete(e.pointerId);
    if (e.pointerType === 'pen') I.penActive = false;
    if (rec && rec.type === 'touch' && I.mode === 'gesture') { gestureEnd(); return; }
    if (I.id === e.pointerId) {
      if (e.type === 'pointercancel') endMode(e, I.mode === 'draw' && performance.now() - (I.t0 || 0) < 120);
      else endMode(e, false);
    }
    if (e.pointerType === 'touch' && touches().length === 0) I.maxTouch = 0;
  };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') { OS.hover = null; OS.needScreen = true; } });
  stage.addEventListener('contextmenu', e => e.preventDefault());
  stage.addEventListener('dblclick', e => { if (OS.polyDraft) OS.polyFinish(); });
  stage.addEventListener('wheel', e => {
    e.preventDefault(); const sp = local(e);
    if (e.ctrlKey || e.metaKey) OS.zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)), sp.x, sp.y);
    else { const k = e.deltaMode ? 30 : 1; OS.view.x -= (e.shiftKey ? e.deltaY : e.deltaX) * k; OS.view.y -= (e.shiftKey ? 0 : e.deltaY) * k; OS.needScreen = true; OS.ev.emit('view:change'); }
  }, { passive: false });
  document.addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  ['gesturestart', 'gesturechange'].forEach(n => document.addEventListener(n, e => e.preventDefault()));

  /* ---- キーボード ---- */
  const typing = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable); };
  window.addEventListener('keydown', e => {
    if (typing() || OS.blockInput) return;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    if (e.code === 'Space') { I.keys.Space = true; e.preventDefault(); return; }
    if (e.code === 'KeyR' && !ctrl) { I.keys.KeyR = true; return; }
    if (ctrl) {
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); OS.hist.undo(); OS.ev.emit('key:undo'); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); OS.hist.redo(); OS.ev.emit('key:redo'); }
      else if (k === 's') { e.preventDefault(); OS.ui && OS.ui.saveProject(); }
      else if (k === 'n' && e.shiftKey) { e.preventDefault(); OS.addLayer(); }
      else if (k === 'a') { e.preventDefault(); if (OS.feat('select')) OS.selectAll(); }
      else if (k === 'd') { e.preventDefault(); OS.selectNone(); }
      else if (k === 'c') { e.preventDefault(); OS.copyToSystem(); }
      else if (k === 'x') { e.preventDefault(); if (OS.copyToSystem()) OS.selDelete(); }
      else if (k === '0') { e.preventDefault(); OS.fitView(); }
      return;
    }
    if (e.altKey) return;
    const map = { b: 'pen', e: 'eraser', g: 'fill', i: 'picker', v: 'move', u: 'shape', l: 'lasso', m: 'rectsel' };
    if (map[k] && OS.feat(map[k])) { OS.setTool(map[k]); OS.ev.emit('key:tool', map[k]); return; }
    if (k === 'h') { OS.toggleFlipView(); return; }
    if (k === '[' || k === ']') { const t = OS.TOOLS[S.tool]; if (t && t.size) { t.size = OS.util.clamp(Math.round(t.size * (k === ']' ? 1.15 : 1 / 1.15) + (k === ']' ? 1 : -1)), 1, 300); OS.ev.emit('toolset'); OS.needScreen = true; } return; }
    if (k === 'enter') { if (S.xf) OS.commitXf(); else if (OS.polyDraft) OS.polyFinish(); return; }
    if (k === 'escape') { if (S.xf) OS.cancelXf(); else if (OS.polyDraft) OS.polyCancel(); else if (OS.pickPanel) { OS.pickPanel = false; OS.ev.emit('panelpick', false); } return; }
    if (k === 'delete' || k === 'backspace') { if (S.sel) { e.preventDefault(); OS.selDelete(); } return; }
    if (k === '+' || k === '=' || k === ';') { OS.zoomAt(1.25, OS.screen.w / 2, OS.screen.h / 2); return; }
    if (k === '-') { OS.zoomAt(0.8, OS.screen.w / 2, OS.screen.h / 2); return; }
  });
  window.addEventListener('keyup', e => { if (e.code === 'Space') I.keys.Space = false; if (e.code === 'KeyR') I.keys.KeyR = false; });
  window.addEventListener('blur', () => { I.keys = {}; });

  /* ---- 貼り付け（クリップボードの画像） ---- */
  document.addEventListener('paste', e => {
    if (typing() || OS.blockInput) return;
    const items = e.clipboardData ? [...e.clipboardData.items] : [];
    const it = items.find(i => i.type && i.type.startsWith('image/'));
    if (it) { e.preventDefault(); const f = it.getAsFile(); OS.loadImageFile(f, img => { if (OS.clip && OS.clip.sys && OS.clip.w === img.naturalWidth && OS.clip.h === img.naturalHeight) OS.pasteInternal(); else OS.importImage(img, 'はりつけ'); OS.ev.emit('paste'); }); return; }
    if (OS.clip) { e.preventDefault(); OS.pasteInternal(); OS.ev.emit('paste'); }
  });
};

// コピー（システムのクリップボードにも入れる）
OS.copyToSystem = function () {
  if (!OS.selCopy()) return false;
  const c = OS.clip; c.sys = false; c.w = c.cv.width; c.h = c.cv.height;
  try {
    if (navigator.clipboard && window.ClipboardItem) {
      c.cv.toBlob(b => { if (!b) return; navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]).then(() => { c.sys = true; }).catch(() => { }); }, 'image/png');
    }
  } catch (_) { }
  return true;
};
// 「はりつけ」ボタン用
OS.pasteFromButton = async function () {
  try {
    if (navigator.clipboard && navigator.clipboard.read) {
      const items = await navigator.clipboard.read();
      for (const it of items) { const t = it.types.find(x => x.startsWith('image/')); if (t) { const b = await it.getType(t); OS.loadImageFile(b, img => { if (OS.clip && OS.clip.sys && OS.clip.w === img.naturalWidth && OS.clip.h === img.naturalHeight) OS.pasteInternal(); else OS.importImage(img, 'はりつけ'); OS.ev.emit('paste'); }); return; } }
    }
  } catch (_) { }
  if (OS.clip) { OS.pasteInternal(); OS.ev.emit('paste'); return; }
  OS.toast('クリップボードに画像がありません（Ctrl+V でもはりつけできます）');
};
OS.loadImageFile = function (file, cb) {
  const url = URL.createObjectURL(file); const img = new Image();
  img.onload = () => { cb(img); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  img.onerror = () => { OS.toast('画像を読みこめませんでした'); URL.revokeObjectURL(url); };
  img.src = url;
};
