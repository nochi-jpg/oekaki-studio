/* ===== core.js : 状態・ドキュメント・レイヤー・履歴・合成 ===== */
'use strict';
const OS = {};
OS.ev = (() => { // かんたんなイベントバス（チュートリアル判定にも使う）
  const m = {};
  return {
    on(n, f) { (m[n] = m[n] || []).push(f); return () => { m[n] = m[n].filter(x => x !== f); }; },
    emit(n, d) { (m[n] || []).slice().forEach(f => { try { f(d); } catch (e) { console.error(e); } }); (m['*'] || []).slice().forEach(f => { try { f(n, d); } catch (e) { console.error(e); } }); }
  };
})();

OS.MAX_LAYERS = 15;
OS.BEGINNER_MAX_LAYERS = 5;
OS.MAX_PIXELS = 4200000;
OS.MAX_SIDE = 2560;
OS.HISTORY_MAX = 50;
OS.HISTORY_BYTES = 260 * 1024 * 1024;

OS.util = {
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  mk(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; },
  rectUnion(a, b) { if (!a) return b ? { ...b } : null; if (!b) return { ...a }; const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; },
  rectClip(r, w, h) { if (!r) return null; const x = Math.max(0, Math.floor(r.x)), y = Math.max(0, Math.floor(r.y)); const x2 = Math.min(w, Math.ceil(r.x + r.w)), y2 = Math.min(h, Math.ceil(r.y + r.h)); if (x2 <= x || y2 <= y) return null; return { x, y, w: x2 - x, h: y2 - y }; },
  rectPad(r, p) { return r ? { x: r.x - p, y: r.y - p, w: r.w + p * 2, h: r.h + p * 2 } : null; },
  uid: (() => { let n = 1; return () => 'L' + (Date.now().toString(36)) + (n++); })(),
  // キャンバス上の不透明な部分の範囲
  opaqueBounds(cv) {
    const w = cv.width, h = cv.height; const d = cv.getContext('2d').getImageData(0, 0, w, h).data;
    let x1 = w, y1 = h, x2 = -1, y2 = -1;
    for (let y = 0; y < h; y++) { const row = y * w * 4; for (let x = 0; x < w; x++) { if (d[row + x * 4 + 3] > 0) { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; y2 = y; } } }
    return x2 < 0 ? null : { x: x1, y: y1, w: x2 - x1 + 1, h: y2 - y1 + 1 };
  }
};

// 使い回す作業用キャンバス
OS.pool = (() => {
  const p = {};
  return function (name, w, h) {
    let c = p[name];
    if (!c) { c = p[name] = OS.util.mk(w, h); }
    if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
    const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h);
    return c;
  };
})();

OS.BLENDS = [
  { id: 'normal', name: 'つうじょう', gco: 'source-over' },
  { id: 'multiply', name: 'じょうざん', gco: 'multiply' },
  { id: 'add', name: 'かさん', gco: 'lighter' },
  { id: 'screen', name: 'スクリーン', gco: 'screen' },
  { id: 'overlay', name: 'オーバーレイ', gco: 'overlay' }
];
OS.blendGco = id => (OS.BLENDS.find(b => b.id === id) || OS.BLENDS[0]).gco;
OS.blendName = id => (OS.BLENDS.find(b => b.id === id) || OS.BLENDS[0]).name;

OS.S = {
  doc: null,
  curId: null,
  tool: 'pen',
  color: '#222222',
  mode: 'beginner',
  palmReject: false,
  longPressPick: true,
  sel: null,          // {mask, paths:[{pts,mode}], inverted, bounds}
  xf: null,           // 変形中の情報
  stroke: null,       // 描いている途中の情報
  ruler: { type: 'none', line: null, symX: null },
  tutorial: false
};

/* ---------- ドキュメント ---------- */
OS.makeLayer = function (name, w, h) {
  const c = OS.util.mk(w, h);
  return { id: OS.util.uid(), name, canvas: c, ctx: c.getContext('2d'), opacity: 1, blend: 'normal', visible: true, clip: false, lockAlpha: false, locked: false, thumbDirty: true };
};
OS.newDoc = function (w, h, opt = {}) {
  const S = OS.S;
  const doc = { w, h, name: opt.name || 'さくひん', layers: [], bg: { color: '#ffffff', visible: opt.bgVisible !== false }, panels: null, palette: [], tmpl: opt.tmpl || null };
  const l1 = OS.makeLayer('レイヤー1', w, h);
  doc.layers.push(l1);
  S.doc = doc; S.curId = l1.id; S.sel = null; S.xf = null; S.stroke = null;
  S.ruler.line = null; S.ruler.symX = w / 2;
  OS.comp = OS.util.mk(w, h); OS.compCtx = OS.comp.getContext('2d');
  OS.buf = OS.util.mk(w, h); OS.bufCtx = OS.buf.getContext('2d');
  OS.backup = OS.util.mk(w, h); OS.backupCtx = OS.backup.getContext('2d');
  OS.hist.clear();
  if (opt.tmpl === 'yonkoma') OS.applyYonkoma(doc);
  OS.dirtyAll();
  OS.ev.emit('doc:new', doc);
  return doc;
};
// 四コマ漫画テンプレート
OS.applyYonkoma = function (doc) {
  const w = doc.w, h = doc.h, m = 60, lw = 8;
  const frame = OS.makeLayer('コマわく', w, h);
  const c = frame.ctx; c.strokeStyle = '#1a1a1a'; c.lineWidth = lw; c.lineJoin = 'miter';
  const title = { x: m, y: m, w: w - m * 2, h: 220 };
  c.strokeRect(title.x, title.y, title.w, title.h);
  const top = title.y + title.h + 50, gap = 40, ph = Math.floor((h - top - m - gap * 3) / 4);
  doc.panels = [{ x: title.x, y: title.y, w: title.w, h: title.h, title: true }];
  for (let i = 0; i < 4; i++) {
    const r = { x: m, y: top + i * (ph + gap), w: w - m * 2, h: ph };
    c.strokeRect(r.x, r.y, r.w, r.h); doc.panels.push(r);
  }
  frame.locked = true;
  doc.layers.push(frame); // いちばん上
};
OS.cur = () => OS.S.doc.layers.find(l => l.id === OS.S.curId) || OS.S.doc.layers[0];
OS.curIndex = () => OS.S.doc.layers.indexOf(OS.cur());
OS.layerById = id => OS.S.doc.layers.find(l => l.id === id);
OS.maxLayers = () => OS.S.mode === 'beginner' ? OS.BEGINNER_MAX_LAYERS : OS.MAX_LAYERS;

/* ---------- 再描画の管理 ---------- */
OS.dirty = null; OS.needScreen = true;
OS.dirtyAll = function () { const d = OS.S.doc; if (!d) return; OS.dirty = { x: 0, y: 0, w: d.w, h: d.h }; OS.needScreen = true; OS.thumbsDirty = true; };
OS.dirtyRect = function (r) { if (!r) return; OS.dirty = OS.util.rectUnion(OS.dirty, r); OS.needScreen = true; };

/* ---------- 合成 ---------- */
// layerSourceHook(layer, r) が canvas を返せば（r の大きさ、0,0 基準）そちらを使う（描画中プレビュー・変形中）
OS.layerSource = function (L, r) {
  const S = OS.S;
  if (S.stroke && S.stroke.layerId === L.id && S.stroke.preview) return OS.strokePreview(L, r);
  if (S.xf && S.xf.layerId === L.id) return OS.xfPreview(L, r);
  return null;
};
OS.compositeRegion = function (ctx, r, opt = {}) {
  const S = OS.S, doc = S.doc; const withBg = opt.bg !== undefined ? opt.bg : doc.bg.visible;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(r.x, r.y, r.w, r.h);
  if (withBg) { ctx.fillStyle = doc.bg.color; ctx.fillRect(r.x, r.y, r.w, r.h); }
  const Ls = doc.layers;
  const draw = (src, L, isPool) => {
    if (isPool) ctx.drawImage(src, 0, 0, r.w, r.h, r.x, r.y, r.w, r.h);
    else ctx.drawImage(src, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
  };
  for (let i = 0; i < Ls.length; i++) {
    const L = Ls[i];
    if (opt.only && opt.only !== L.id) { continue; }
    let j = i + 1; const clips = [];
    if (!opt.only) { while (j < Ls.length && Ls[j].clip) { clips.push(Ls[j]); j++; } }
    const skipTo = j - 1;
    if (!L.visible && !opt.only) { i = skipTo; continue; }
    const hook = OS.layerSource(L, r);
    const vclips = clips.filter(c => c.visible && c.opacity > 0);
    if (!vclips.length) {
      ctx.globalAlpha = L.opacity; ctx.globalCompositeOperation = OS.blendGco(L.blend);
      draw(hook || L.canvas, L, !!hook);
    } else {
      const T1 = OS.pool('g1', r.w, r.h), t1 = T1.getContext('2d');
      const M = OS.pool('g3', r.w, r.h), m = M.getContext('2d');
      if (hook) { t1.drawImage(hook, 0, 0, r.w, r.h, 0, 0, r.w, r.h); m.drawImage(hook, 0, 0, r.w, r.h, 0, 0, r.w, r.h); }
      else { t1.drawImage(L.canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); m.drawImage(L.canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); }
      for (const C of vclips) {
        const ch = OS.layerSource(C, r);
        if (C.blend === 'normal') {
          t1.globalAlpha = C.opacity; t1.globalCompositeOperation = 'source-atop';
          if (ch) t1.drawImage(ch, 0, 0, r.w, r.h, 0, 0, r.w, r.h); else t1.drawImage(C.canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
        } else {
          const T2 = OS.pool('g2', r.w, r.h), t2 = T2.getContext('2d');
          if (ch) t2.drawImage(ch, 0, 0, r.w, r.h, 0, 0, r.w, r.h); else t2.drawImage(C.canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
          t2.globalCompositeOperation = 'destination-in'; t2.drawImage(M, 0, 0, r.w, r.h, 0, 0, r.w, r.h);
          t1.globalAlpha = C.opacity; t1.globalCompositeOperation = OS.blendGco(C.blend);
          t1.drawImage(T2, 0, 0, r.w, r.h, 0, 0, r.w, r.h);
        }
        t1.globalAlpha = 1; t1.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = L.opacity; ctx.globalCompositeOperation = OS.blendGco(L.blend);
      ctx.drawImage(T1, 0, 0, r.w, r.h, r.x, r.y, r.w, r.h);
    }
    i = skipTo;
  }
  ctx.restore();
};
OS.flushComposite = function () {
  if (!OS.dirty) return;
  const d = OS.S.doc; const r = OS.util.rectClip(OS.dirty, d.w, d.h); OS.dirty = null;
  if (r) OS.compositeRegion(OS.compCtx, r);
};
// 書き出し用の合成画像
OS.renderFlat = function (opt = {}) {
  const d = OS.S.doc; const c = OS.util.mk(d.w, d.h);
  OS.compositeRegion(c.getContext('2d'), { x: 0, y: 0, w: d.w, h: d.h }, opt);
  return c;
};

/* ---------- 履歴（もどす・すすむ） ---------- */
OS.hist = (() => {
  let undo = [], redo = [], bytes = 0;
  const size = e => { if (!e) return 0; if (e.type === 'px') return (e.before.data.length + e.after.data.length); if (e.type === 'multi') return e.items.reduce((a, b) => a + size(b), 0); if (e.type === 'struct') return 2000; return 100; };
  const trim = () => { while (undo.length > OS.HISTORY_MAX || (bytes > OS.HISTORY_BYTES && undo.length > 1)) { bytes -= size(undo.shift()); } };
  function apply(e, dir) {
    if (e.type === 'px') {
      const L = OS.layerById(e.layerId); if (!L) return;
      L.ctx.putImageData(dir < 0 ? e.before : e.after, e.x, e.y); L.thumbDirty = true;
      OS.dirtyRect({ x: e.x, y: e.y, w: e.before.width, h: e.before.height });
    } else if (e.type === 'struct') {
      OS.restoreMeta(dir < 0 ? e.before : e.after); OS.dirtyAll();
    } else if (e.type === 'multi') {
      const it = dir < 0 ? e.items.slice().reverse() : e.items; it.forEach(x => apply(x, dir));
    } else if (e.type === 'sel') {
      OS.S.sel = OS.cloneSel(dir < 0 ? e.before : e.after); OS.needScreen = true;
    }
  }
  return {
    pushMerge(e) { const prev = undo.pop(); if (prev) bytes -= size(prev); this.push(prev ? { type: 'multi', items: [prev, e] } : e); },
    push(e) { if (!e) return; undo.push(e); bytes += size(e); redo.forEach(r => bytes -= size(r)); redo = []; trim(); OS.ev.emit('hist:change'); OS.ev.emit('doc:changed'); },
    undo() { if (OS.S.xf || OS.S.stroke) return false; const e = undo.pop(); if (!e) return false; apply(e, -1); redo.push(e); OS.ev.emit('hist:change'); OS.ev.emit('doc:changed'); OS.ev.emit('undo'); return true; },
    redo() { if (OS.S.xf || OS.S.stroke) return false; const e = redo.pop(); if (!e) return false; apply(e, 1); undo.push(e); OS.ev.emit('hist:change'); OS.ev.emit('doc:changed'); OS.ev.emit('redo'); return true; },
    clear() { undo = []; redo = []; bytes = 0; OS.ev.emit('hist:change'); },
    canUndo: () => undo.length > 0, canRedo: () => redo.length > 0,
    getState: () => ({ undo, redo, bytes }),
    setState(st) { undo = st.undo; redo = st.redo; bytes = st.bytes; OS.ev.emit('hist:change'); }
  };
})();
// レイヤー一覧とプロパティの写し（構造の履歴用）
OS.LPROPS = ['name', 'opacity', 'blend', 'visible', 'clip', 'lockAlpha', 'locked'];
OS.snapMeta = function () {
  const d = OS.S.doc;
  return { layers: d.layers.map(l => { const p = {}; OS.LPROPS.forEach(k => p[k] = l[k]); return { layer: l, p }; }), cur: OS.S.curId, bg: { ...d.bg } };
};
OS.restoreMeta = function (m) {
  const d = OS.S.doc;
  d.layers = m.layers.map(x => { Object.assign(x.layer, x.p); x.layer.thumbDirty = true; return x.layer; });
  d.bg = { ...m.bg };
  OS.S.curId = d.layers.some(l => l.id === m.cur) ? m.cur : d.layers[d.layers.length - 1].id;
  OS.ev.emit('layers:change');
};
OS.structChange = function (fn) { // fn の前後で構造の履歴を残す
  const before = OS.snapMeta(); const r = fn(); const after = OS.snapMeta();
  OS.hist.push({ type: 'struct', before, after }); OS.dirtyAll(); OS.ev.emit('layers:change'); return r;
};
// ピクセル操作の履歴：開始時に backup へ写し、終わりに差分の範囲を記録
OS.beginPx = function (L) { OS.backupCtx.globalCompositeOperation = 'copy'; OS.backupCtx.drawImage(L.canvas, 0, 0); OS.backupCtx.globalCompositeOperation = 'source-over'; };
OS.endPx = function (L, rect, noPush) {
  const d = OS.S.doc; const r = OS.util.rectClip(rect, d.w, d.h); if (!r) return null;
  const e = { type: 'px', layerId: L.id, x: r.x, y: r.y, before: OS.backupCtx.getImageData(r.x, r.y, r.w, r.h), after: L.ctx.getImageData(r.x, r.y, r.w, r.h) };
  L.thumbDirty = true; OS.dirtyRect(r);
  if (!noPush) OS.hist.push(e);
  return e;
};

/* ---------- 選択範囲 ---------- */
OS.cloneSel = function (s) {
  if (!s) return null;
  const m = OS.util.mk(s.mask.width, s.mask.height); m.getContext('2d').drawImage(s.mask, 0, 0);
  return { mask: m, paths: s.paths.map(p => ({ pts: p.pts.slice(), mode: p.mode })), inverted: s.inverted, bounds: s.bounds ? { ...s.bounds } : null };
};
