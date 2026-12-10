/* ===== ui.js : 画面の部品（バー・パネル・ダイアログ） ===== */
'use strict';
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
function flash(e) { if (!e) return; e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); }

/* ---------- 機能のオンオフ ---------- */
OS.FEATS = [
  { id: 'fude', name: 'ふでペン' }, { id: 'marker', name: 'マーカー' }, { id: 'air', name: 'エアブラシ' }, { id: 'blur', name: 'ぼかしペン' },
  { id: 'shape', name: 'ずけい' }, { id: 'select', name: 'せんたく（なげなわ・しかく）' }, { id: 'move', name: 'いどう・へんけい' },
  { id: 'ruler', name: 'ものさし（直線・左右対称）' }, { id: 'ref', name: 'しりょうウィンドウ' }, { id: 'lineart', name: 'せんがちゅうしゅつ' },
  { id: 'layerAdv', name: 'レイヤーのくわしいせってい' }, { id: 'fav', name: 'ブラシのおきにいり' }, { id: 'import', name: '画像のとりこみ・はりつけ' }
];
OS.BASIC = ['pen', 'eraser', 'fill', 'picker'];
OS.proFeat = {};
OS.feat = function (id) {
  if (OS.BASIC.includes(id)) return true;
  if (OS.S.forcePro) return true;
  if (OS.S.mode === 'beginner') return false;
  if (id === 'lasso' || id === 'rectsel') id = 'select';
  return OS.proFeat[id] !== false;
};
OS.TOOL_ORDER = ['pen', 'fude', 'marker', 'air', 'blur', 'eraser', 'fill', 'picker', 'shape', 'lasso', 'rectsel', 'move'];

/* ---------- レイヤー操作 ---------- */
OS.addLayer = function () {
  const S = OS.S, d = S.doc; if (S.xf) OS.commitXf();
  if (d.layers.length >= OS.maxLayers()) { OS.toast('レイヤーは' + OS.maxLayers() + 'まいまでです'); return; }
  let n = 1; while (d.layers.some(l => l.name === 'レイヤー' + n)) n++;
  OS.structChange(() => { const L = OS.makeLayer('レイヤー' + n, d.w, d.h); d.layers.splice(OS.curIndex() + 1, 0, L); S.curId = L.id; });
  OS.ev.emit('layer:add');
};
OS.dupLayer = function () {
  const S = OS.S, d = S.doc; if (S.xf) OS.commitXf();
  if (d.layers.length >= OS.maxLayers()) { OS.toast('レイヤーは' + OS.maxLayers() + 'まいまでです'); return; }
  const src = OS.cur();
  OS.structChange(() => { const L = OS.makeLayer(src.name + 'のコピー', d.w, d.h); OS.LPROPS.forEach(k => L[k] = src[k]); L.name = (src.name + 'のコピー').slice(0, 20); L.locked = false; L.ctx.drawImage(src.canvas, 0, 0); d.layers.splice(OS.curIndex() + 1, 0, L); S.curId = L.id; });
  OS.ev.emit('layer:dup');
};
OS.delLayer = function () {
  const S = OS.S, d = S.doc; if (S.xf) OS.commitXf();
  if (d.layers.length <= 1) { OS.toast('さいごの1まいはけせません'); return; }
  OS.structChange(() => { const i = OS.curIndex(); d.layers.splice(i, 1); S.curId = d.layers[Math.max(0, i - 1)].id; });
  OS.ev.emit('layer:del');
};
OS.moveLayer = function (dir) {
  const S = OS.S, d = S.doc; const i = OS.curIndex(), j = i + dir; if (j < 0 || j >= d.layers.length) return;
  if (S.xf) OS.commitXf();
  OS.structChange(() => { const L = d.layers.splice(i, 1)[0]; d.layers.splice(j, 0, L); });
  OS.ev.emit('layer:move');
};
OS.mergeDown = function () {
  const S = OS.S, d = S.doc; const i = OS.curIndex(); if (i <= 0) { OS.toast('下にレイヤーがありません'); return; }
  if (S.xf) OS.commitXf();
  const top = d.layers[i], bot = d.layers[i - 1];
  if (bot.locked) { OS.toast('下のレイヤーがロックされています'); return; }
  // 下のレイヤーの見た目のまま、上を重ねる（クリッピングもふくむ）
  OS.beginPx(bot);
  const w = d.w, h = d.h; const tmp = OS.util.mk(w, h), t = tmp.getContext('2d');
  t.drawImage(top.canvas, 0, 0);
  if (top.clip) { t.globalCompositeOperation = 'destination-in'; t.drawImage(bot.canvas, 0, 0); t.globalCompositeOperation = 'source-over'; }
  bot.ctx.save(); bot.ctx.globalAlpha = top.visible ? top.opacity : 0; bot.ctx.globalCompositeOperation = top.clip && top.blend === 'normal' ? 'source-atop' : OS.blendGco(top.blend);
  bot.ctx.drawImage(tmp, 0, 0); bot.ctx.restore();
  const px = OS.endPx(bot, { x: 0, y: 0, w, h }, true);
  const before = OS.snapMeta(); d.layers.splice(i, 1); S.curId = bot.id; const after = OS.snapMeta();
  OS.hist.push({ type: 'multi', items: [px, { type: 'struct', before, after }] });
  OS.dirtyAll(); OS.ev.emit('layers:change'); OS.ev.emit('layer:merge');
};
OS.setLayerProp = function (k, v, L) {
  L = L || OS.cur(); if (L[k] === v) return;
  OS.structChange(() => { L[k] = v; });
  OS.ev.emit('layer:prop', { k, v });
};
OS.selectLayer = function (id) { if (OS.S.xf) OS.commitXf(); OS.S.curId = id; OS.ev.emit('layers:change'); OS.ev.emit('layer:select', id); };

/* ---------- 部品 ---------- */
const UI = OS.ui = {};
UI.slider = function (o) {
  const e = el(`<div class="qs"><div class="qh"><span>${esc(o.label)}</span><b></b></div><input type="range" min="0" max="1000" step="1"></div>`);
  const inp = $('input', e), out = $('b', e);
  const toPos = v => o.log ? Math.round(Math.log(v / o.min) / Math.log(o.max / o.min) * 1000) : Math.round((v - o.min) / (o.max - o.min) * 1000);
  const toVal = p => { let v = o.log ? o.min * Math.pow(o.max / o.min, p / 1000) : o.min + (o.max - o.min) * p / 1000; if (o.step) v = Math.round(v / o.step) * o.step; return OS.util.clamp(v, o.min, o.max); };
  const show = v => { out.textContent = o.fmt ? o.fmt(v) : v; inp.style.setProperty('--p', (inp.value / 10) + '%'); };
  e.set = v => { inp.value = toPos(v); show(v); };
  inp.addEventListener('input', () => { const v = toVal(+inp.value); show(v); o.onInput && o.onInput(v); });
  inp.addEventListener('change', () => { const v = toVal(+inp.value); o.onChange && o.onChange(v); });
  e.set(o.value); return e;
};
UI.toggle = function (label, icon, val, cb) {
  const e = el(`<div class="tg" role="switch"><span class="tl">${icon ? OS.icon(icon) : ''}${esc(label)}</span><span class="sw2"></span></div>`);
  e.set = v => { e.classList.toggle('ison', !!v); e.setAttribute('aria-checked', !!v); };
  e.addEventListener('click', () => { const v = !e.classList.contains('ison'); e.set(v); cb(v); });
  e.set(val); return e;
};
UI.seg = function (items, val, cb, cls) {
  const e = el(`<div class="seg ${cls || ''}"></div>`);
  items.forEach(it => { const b = el(`<button type="button" data-id="${it.id}">${it.icon ? OS.icon(it.icon) : ''}${it.label ? `<span>${esc(it.label)}</span>` : ''}</button>`); b.addEventListener('click', () => { e.set(it.id); cb(it.id); flash(b); }); e.appendChild(b); });
  e.set = v => $$('button', e).forEach(b => b.classList.toggle('on', b.dataset.id === String(v)));
  e.set(val); return e;
};
UI.toastBox = null;
OS.ev.on('toast', msg => {
  const box = $('#toast'); if (!box) return;
  [...box.children].forEach(c => { if (c.textContent === msg) c.remove(); });
  const t = el(`<div class="toast">${esc(msg)}</div>`); box.appendChild(t);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 320); }, 2200);
});

/* ---------- モーダル ---------- */
UI.modal = function (title, icon, body, foot, opt = {}) {
  const m = $('#modal'); m.innerHTML = ''; OS.blockInput = true;
  const d = el(`<div class="dlg glass" role="dialog" aria-modal="true"><h2>${icon ? OS.icon(icon) : ''}<span>${esc(title)}</span></h2><div class="body"></div><div class="foot"></div></div>`);
  if (opt.width) d.style.width = `min(${opt.width}px,100%)`;
  const b = $('.body', d); if (typeof body === 'string') b.innerHTML = body; else if (body) b.appendChild(body);
  const f = $('.foot', d); (foot || [{ label: 'とじる', act: () => UI.closeModal() }]).forEach(x => { const bt = el(`<button class="btn ${x.pri ? 'pri' : ''}" style="min-width:120px">${x.icon ? OS.icon(x.icon) : ''}${esc(x.label)}</button>`); bt.addEventListener('click', x.act); if (x.id) bt.id = x.id; f.appendChild(bt); });
  m.appendChild(d); m.hidden = false;
  m.onpointerdown = e => { if (e.target === m && !opt.sticky) UI.closeModal(); };
  OS.ev.emit('modal:open', title);
  return d;
};
UI.closeModal = function () { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; OS.blockInput = false; OS.ev.emit('modal:close'); };
UI.confirm = function (title, text, okLabel, ok) { UI.modal(title, 'info', `<p>${esc(text)}</p>`, [{ label: 'やめる', act: UI.closeModal }, { label: okLabel, pri: true, act: () => { UI.closeModal(); ok(); } }]); };

/* ---------- ポップオーバー ---------- */
UI.pop = function (anchor, items) {
  UI.closePop();
  const p = el(`<div class="pop glass"></div>`);
  items.forEach(it => { const b = el(`<button class="mitem ${it.on ? 'on' : ''}">${OS.icon(it.icon)}<span>${esc(it.label)}</span></button>`); b.addEventListener('click', () => { UI.closePop(); it.act(); }); p.appendChild(b); });
  document.body.appendChild(p);
  const r = anchor.getBoundingClientRect(); const pw = p.offsetWidth, ph = p.offsetHeight;
  p.style.left = OS.util.clamp(r.left + r.width / 2 - pw / 2, 8, innerWidth - pw - 8) + 'px';
  p.style.top = OS.util.clamp(r.bottom + 6, 8, innerHeight - ph - 8) + 'px';
  UI._pop = p; setTimeout(() => document.addEventListener('pointerdown', UI._popOut = e => { if (!p.contains(e.target)) UI.closePop(); }), 0);
};
UI.closePop = function () { if (UI._pop) { UI._pop.remove(); UI._pop = null; document.removeEventListener('pointerdown', UI._popOut); } };

/* ---------- 上のバー ---------- */
UI.buildTopbar = function () {
  const L = $('#tbLeft'), R = $('#tbRight'); L.innerHTML = ''; R.innerHTML = '';
  const tb = (id, icon, label, act) => { const b = el(`<button class="tbtn" id="${id}" title="${esc(label)}">${OS.icon(icon)}<span class="lbl">${esc(label)}</span></button>`); b.addEventListener('click', e => { act(b, e); }); return b; };
  L.append(tb('bMenu', 'menu', 'メニュー', () => UI.openMenu()), tb('bUndo', 'undo', 'もどす', () => OS.hist.undo()), tb('bRedo', 'redo', 'すすむ', () => OS.hist.redo()));
  R.append(
    tb('bFlip', 'flipview', 'はんてん', () => OS.toggleFlipView()),
    tb('bPalm', 'palm', 'ゆびOFF', () => { OS.S.palmReject = !OS.S.palmReject; OS.store.set('palm', OS.S.palmReject); UI.syncTop(); OS.toast(OS.S.palmReject ? 'ゆびではかきません（ペンとトラックパッドだけ）' : 'ゆびでもかけます'); OS.ev.emit('palm', OS.S.palmReject); }),
    tb('bRuler', 'ruler', 'ものさし', b => UI.rulerPop(b)),
    tb('bRef', 'ref', 'しりょう', () => UI.toggleRef()),
    tb('bPanel', 'layers', 'パネル', () => { $('#rightbar').classList.toggle('open'); UI.syncTop(); setTimeout(UI.layout, 300); }),
    tb('bMode', 'mode', OS.S.mode === 'pro' ? 'プロ' : 'しょしんしゃ', () => UI.openMode()),
    tb('bHelp', 'help', 'つかいかた', () => UI.openHelp())
  );
};
UI.syncTop = function () {
  const S = OS.S; if (!$('#bUndo')) return;
  $('#bUndo').disabled = !OS.hist.canUndo(); $('#bRedo').disabled = !OS.hist.canRedo();
  $('#bFlip').classList.toggle('on', OS.view.flip);
  $('#bPalm').classList.toggle('on', S.palmReject);
  $('#bRuler').classList.toggle('on', S.ruler.type !== 'none');
  $('#bRef').classList.toggle('on', !$('#refwin').hidden);
  $('#bPanel').classList.toggle('on', $('#rightbar').classList.contains('open'));
  $('#bPanel').style.display = innerWidth <= 900 ? '' : 'none';
  // 位置がずれないように、使えないボタンは見えなくするだけ
  $('#bRuler').style.visibility = OS.feat('ruler') ? '' : 'hidden';
  $('#bRef').style.visibility = OS.feat('ref') ? '' : 'hidden';
  $('#bMode .lbl').textContent = S.mode === 'pro' ? 'プロ' : 'しょしんしゃ';
  $('#docName').textContent = S.doc ? `${S.doc.name}（${S.doc.w}×${S.doc.h}）` : '';
};
UI.rulerPop = function (b) {
  const R = OS.S.ruler, d = OS.S.doc;
  const set = t => {
    R.type = t; if (t === 'line' && !R.line) R.line = { x1: d.w * 0.2, y1: d.h / 2, x2: d.w * 0.8, y2: d.h / 2 }; if (t === 'sym' && R.symX == null) R.symX = d.w / 2;
    OS.needScreen = true; UI.syncTop(); UI.syncStatus(); OS.ev.emit('ruler', t);
    if (t === 'line') OS.toast('まるいつまみを動かして、線の向きをきめよう'); if (t === 'sym') OS.toast('まん中の線を動かせます');
  };
  UI.pop(b, [{ icon: 'close', label: 'ものさしなし', on: R.type === 'none', act: () => set('none') }, { icon: 'ruler', label: 'ちょくせんものさし', on: R.type === 'line', act: () => set('line') }, { icon: 'sym', label: 'さゆうたいしょう', on: R.type === 'sym', act: () => set('sym') }]);
};

/* ---------- 左のバー（どうぐ） ---------- */
UI.buildTools = function () {
  const g = $('#tools'); g.innerHTML = '';
  OS.TOOL_ORDER.filter(t => OS.feat(t)).forEach(t => {
    const T = OS.TOOLS[t]; const b = el(`<button class="tool" data-tool="${t}" title="${esc(T.name)}">${OS.icon(T.icon)}<span class="lbl">${esc(T.name === 'しかくせんたく' ? 'しかく' : T.name)}</span></button>`);
    b.addEventListener('click', () => {
      if (OS.S.tool === t) { if (UI.brushPopOpen()) UI.closeFloat('brushPop'); else UI.openBrushPop(); }
      else OS.setTool(t);
      flash(b);
    });
    g.appendChild(b);
  });
  UI.syncTools(); UI.buildQuick();
};
UI.syncTools = function () { $$('#tools .tool').forEach(b => { b.classList.toggle('on', b.dataset.tool === OS.S.tool); b.classList.toggle('open', b.dataset.tool === OS.S.tool && UI.brushPopOpen()); }); };
UI.buildQuick = function () {
  const q = $('#quick'); q.innerHTML = ''; const T = OS.TOOLS[OS.S.tool];
  const hasSize = !!T.size, hasOp = T.opacity != null;
  const sz = UI.slider({ label: 'ふとさ', min: 1, max: 300, log: true, step: 1, value: T.size || 1, fmt: v => hasSize ? v : '—', onInput: v => { if (!hasSize) return; T.size = v; OS.needScreen = true; UI.syncStatus(); OS.ev.emit('toolset:quick'); }, onChange: () => { UI.saveSettings(); UI.buildBrushPage(); OS.ev.emit('toolset'); } });
  const op = UI.slider({ label: 'こさ', min: 1, max: 100, step: 1, value: hasOp ? Math.round(T.opacity * 100) : 100, fmt: v => hasOp ? v + '%' : '—', onInput: v => { if (!hasOp) return; T.opacity = v / 100; OS.ev.emit('toolset:quick'); }, onChange: () => { UI.saveSettings(); UI.buildBrushPage(); OS.ev.emit('toolset'); } });
  if (!hasSize) { $('input', sz).disabled = true; sz.style.opacity = .4; }
  if (!hasOp) { $('input', op).disabled = true; op.style.opacity = .4; }
  sz.id = 'qSize'; op.id = 'qOp'; q.append(sz, op);
};
OS.ev.on('tool', () => { UI.syncTools(); UI.buildQuick(); UI.buildBrushPage(); UI.syncStatus(); UI.buildCtx(); UI.setCursor(); UI.saveSettings(); });
OS.ev.on('toolset', () => { const T = OS.TOOLS[OS.S.tool]; const a = $('#qSize'), b = $('#qOp'); if (a && T.size) a.set(T.size); if (b && T.opacity != null) b.set(Math.round(T.opacity * 100)); UI.syncStatus(); });
UI.setCursor = function () { const t = OS.S.tool; $('#stage').style.cursor = OS.toolHasSize(t) ? 'none' : (t === 'move' ? 'move' : 'crosshair'); };

/* ---------- じょうたい表示 ---------- */
UI.syncStatus = function () {
  if (!OS.S.doc) return; const S = OS.S, T = OS.TOOLS[S.tool], L = OS.cur(); if (!L) return;
  let warn = '';
  if (L.locked) warn = `<span class="sep"></span><span class="warn">${OS.icon('lock')}ロック中</span>`;
  else if (!L.visible) warn = `<span class="sep"></span><span class="warn">${OS.icon('eyeoff')}かくれています</span>`;
  const extra = S.ruler.type === 'line' ? `<span class="sep"></span>${OS.icon('ruler')}<span>ちょくせん</span>` : S.ruler.type === 'sym' ? `<span class="sep"></span>${OS.icon('sym')}<span>たいしょう</span>` : '';
  $('#status').innerHTML = `${OS.icon(T.icon)}<span><b>${esc(T.name)}</b></span>${T.size ? `<span>${T.size}px</span>` : ''}<span class="dot" style="background:${S.color}"></span><span class="sep"></span>${OS.icon('layers')}<span>${esc(L.name)}</span>${warn}${extra}`;
};
OS.ev.on('color', () => { UI.syncStatus(); UI.syncColor(); });
OS.ev.on('layers:change', () => { UI.syncStatus(); UI.renderLayers(); UI.syncTop(); });
OS.ev.on('hist:change', () => { UI.syncTop(); UI.renderLayers(); });
OS.ev.on('view:flip', () => UI.syncTop());

/* ---------- 下のバー（そうさ中のボタン） ---------- */
UI.buildCtx = function () {
  const c = $('#ctxbar'); c.innerHTML = ''; const S = OS.S;
  const b = (icon, label, act, cls) => { const x = el(`<button class="btn sq ${cls || ''}">${OS.icon(icon)}<span>${esc(label)}</span></button>`); x.addEventListener('click', act); c.appendChild(x); return x; };
  if (S.xf) {
    c.appendChild(el(`<span class="hint">ドラッグでうごかす・かどで大きさ・まるで回転</span>`));
    b('fliph', 'さゆう', () => OS.xfFlip(true)); b('flipv', 'じょうげ', () => OS.xfFlip(false));
    b('close', 'やめる', () => OS.cancelXf()); b('check', 'かくてい', () => OS.commitXf(), 'pri').id = 'xfOk';
  } else if (OS.polyDraft) {
    c.appendChild(el(`<span class="hint">タップでかどをふやす・さいしょの点でとじる</span>`));
    b('close', 'やめる', () => OS.polyCancel()); b('check', 'かくてい', () => OS.polyFinish(), 'pri');
  } else if (OS.pickPanel) {
    c.appendChild(el(`<span class="hint">えらびたいコマをタップしてね</span>`));
    b('close', 'やめる', () => { OS.pickPanel = false; UI.buildCtx(); });
  } else if (S.sel && OS.feat('select')) {
    b('selnone', 'かいじょ', () => OS.selectNone()); b('selinv', 'はんてん', () => OS.selectInvert());
    b('trash', 'けす', () => OS.selDelete()); b('copy', 'コピー', () => OS.copyToSystem());
    b('tolayer', 'レイヤーに', () => OS.selToNewLayer());
    if (OS.feat('move')) b('move', 'へんけい', () => { if (OS.startXf()) { S.prevTool = S.tool; OS.setTool('move'); } }).id = 'cxMove';
  }
};
['xf:start', 'xf:end', 'sel:change', 'poly:change', 'panelpick', 'hist:change'].forEach(n => OS.ev.on(n, () => UI.buildCtx()));

/* ---------- 右のパネル（上：いろ／下：レイヤー） ---------- */
UI.buildRight = function () {
  const rb = $('#rightbar'); rb.innerHTML = '';
  rb.append(el(`<div id="colorSec" class="box colorsec"></div>`), el(`<div id="pages"><div class="page" id="pgLayer"></div></div>`));
  UI.buildColorSec(); UI.buildLayerPage();
  if (UI.brushPopOpen()) UI.buildBrushPage();
  if (UI.colorPopOpen()) UI.buildColorPop();
};
UI.ensureRight = function () { if (innerWidth <= 900 && !$('#rightbar').classList.contains('open')) { $('#rightbar').classList.add('open'); UI.syncTop(); setTimeout(UI.layout, 300); } };

/* --- ポップアップのパネル（色・ブラシ） --- */
UI.floatPanel = function (id, anchorFn) {
  let p = $('#' + id); if (p) return p;
  p = el(`<div class="fpanel glass" id="${id}"></div>`); document.body.appendChild(p);
  p.place = anchorFn; return p;
};
UI.closeFloat = function (id) { const p = $('#' + id); if (p) { p.remove(); OS.ev.emit(id + ':close'); } if (id === 'brushPop') UI.syncTools(); if (id === 'colorPop') UI.syncColor(); };
document.addEventListener('pointerdown', e => {
  const t = e.target;
  if (UI.colorPopOpen() && !t.closest('#colorPop') && !t.closest('#swBig') && !t.closest('#tut')) UI.closeFloat('colorPop');
  if (UI.brushPopOpen() && !t.closest('#brushPop') && !t.closest('#tools') && !t.closest('#tut') && !t.closest('#modal')) UI.closeFloat('brushPop');
}, true);
UI.colorPopOpen = () => !!$('#colorPop');
UI.brushPopOpen = () => !!$('#brushPop');
UI.placeFloats = function () { ['colorPop', 'brushPop'].forEach(id => { const p = $('#' + id); if (p && p.place) p.place(p); }); };

/* --- いろ --- */
OS.PAL_SIMPLE = ['#222222', '#ffffff', '#e5484d', '#ff8a3d', '#ffd23f', '#3ccf6e', '#2f9e8f', '#3d8bfd', '#6c5ce7', '#ff6fb5', '#8d6e63', '#9e9e9e'];
OS.PAL_PRO = (() => { const a = []; const hs = [0, 20, 40, 55, 90, 140, 175, 200, 220, 260, 290, 330]; const rows = [[0.25, 1], [0.55, 1], [0.85, 0.95], [0.75, 0.7], [0.6, 0.45]]; rows.forEach(([s, v]) => hs.forEach(h => a.push(OS.color.rgbToHex(...OS.color.hsvToRgb(h, s, v))))); const g = ['#000000', '#333333', '#555555', '#777777', '#999999', '#bbbbbb', '#dddddd', '#ffffff', '#f5e6d3', '#d9b38c', '#a0785a', '#6b4a33']; return g.concat(a); })();
UI.colSub = 'chart'; UI.palKind = 'simple'; UI.palReg = false;
UI.buildColorSec = function () {
  const p = $('#colorSec'); p.innerHTML = '';
  const top = el(`<div class="csec"><button class="swbig" id="swBig" title="カラーチャートをひらく"><span class="swlab">${OS.icon('palette')}</span></button><div class="recent" id="recent"></div></div>`);
  $('#swBig', top).addEventListener('click', () => { if (UI.colorPopOpen()) UI.closeFloat('colorPop'); else UI.openColorPop(); });
  p.appendChild(top);
  const q = el(`<div class="qpal" id="qpal"></div>`);
  OS.PAL_SIMPLE.forEach(c => { const b = el(`<button class="sw" style="background:${c}" title="${c}"></button>`); b.addEventListener('click', () => { OS.setColor(c); OS.ev.emit('color:commit'); flash(b); }); q.appendChild(b); });
  p.appendChild(q);
  UI.renderRecent(); UI.syncColor();
};
UI.openColorPop = function () {
  UI.closeFloat('brushPop');
  const pop = UI.floatPanel('colorPop', p => {
    const W = innerWidth, H = innerHeight; const sw = $('#swBig').getBoundingClientRect(); const pw = Math.min(310, W - 16);
    p.style.width = pw + 'px';
    const subH = OS.util.clamp(H - 220, 150, 290); const cs = $('#colSub', p); if (cs) cs.style.height = subH + 'px';
    let x = sw.left - pw - 14; if (x < 8) x = OS.util.clamp(sw.left, 8, W - pw - 8);
    const y = OS.util.clamp(sw.top - 6, 8, H - p.offsetHeight - 8);
    p.style.left = x + 'px'; p.style.top = y + 'px';
  });
  UI.buildColorPop(); OS.ev.emit('colorPop:open');
};
UI.buildColorPop = function () {
  const p = $('#colorPop'); if (!p) return; p.innerHTML = '';
  const head = el(`<div class="row"><div class="swmini" id="swCur"></div><input class="hexin" id="hexIn" maxlength="7" spellcheck="false"><span style="flex:1"></span><button class="btn ib" id="cpClose" title="とじる">${OS.icon('close')}</button></div>`);
  p.appendChild(head);
  const hx = $('#hexIn', head);
  hx.addEventListener('change', () => { if (OS.color.valid(hx.value)) { OS.setColor(hx.value); OS.ev.emit('color:commit'); } else { hx.value = OS.S.color; OS.toast('#ff8800 のように入れてね'); } });
  $('#cpClose', head).addEventListener('click', () => UI.closeFloat('colorPop'));
  const sub = OS.S.mode === 'beginner' && !OS.S.forcePro ? [{ id: 'chart', label: 'チャート' }, { id: 'pal', label: 'パレット' }] : [{ id: 'chart', label: 'チャート' }, { id: 'pal', label: 'パレット' }, { id: 'num', label: 'すうじ' }];
  if (!sub.some(x => x.id === UI.colSub)) UI.colSub = 'chart';
  const sg = UI.seg(sub, UI.colSub, id => { UI.colSub = id; UI.buildColorSub(); }); sg.id = 'colSeg'; p.appendChild(sg);
  p.appendChild(el(`<div id="colSub"></div>`));
  p.place(p); UI.buildColorSub(); UI.syncColor(); requestAnimationFrame(() => p.place(p));
};
UI.renderRecent = function () {
  const rc = $('#recent'); if (!rc) return; rc.innerHTML = '';
  for (let i = 0; i < 12; i++) { const c = OS.recent[i]; const b = el(`<button class="sw ${c ? '' : 'empty'}" ${c ? `style="background:${c}" title="${c}"` : 'disabled'}></button>`); if (c) b.addEventListener('click', () => { OS.setColor(c); OS.ev.emit('color:commit'); }); rc.appendChild(b); }
};
OS.ev.on('recent', () => { UI.renderRecent(); UI.saveSettings(); });
UI.buildColorSub = function () {
  const box = $('#colSub'); if (!box) return; box.innerHTML = ''; UI.chart = null;
  if (UI.colSub === 'chart') {
    const w = el(`<div class="chartwrap" style="height:100%"><canvas id="chartCv"></canvas></div>`); box.appendChild(w);
    UI.chart = OS.ColorChart($('#chartCv', w));
    requestAnimationFrame(() => { const r = box.getBoundingClientRect(); UI.chart.resize(Math.max(120, Math.floor(Math.min(r.width, r.height)))); });
  } else if (UI.colSub === 'pal') {
    const kinds = OS.S.mode === 'beginner' && !OS.S.forcePro ? [{ id: 'simple', label: 'シンプル' }, { id: 'pro', label: 'プロ' }] : [{ id: 'simple', label: 'シンプル' }, { id: 'pro', label: 'プロ' }, { id: 'mine', label: 'じぶん' }];
    if (!kinds.some(k => k.id === UI.palKind)) UI.palKind = 'simple';
    const wrap = el(`<div style="display:flex;flex-direction:column;gap:8px;height:100%"></div>`); box.appendChild(wrap);
    wrap.appendChild(UI.seg(kinds, UI.palKind, id => { UI.palKind = id; UI.palReg = false; UI.buildColorSub(); }));
    const area = el(`<div class="fill" style="display:flex;align-items:flex-start;justify-content:center"></div>`); wrap.appendChild(area);
    let colors, cols;
    if (UI.palKind === 'simple') { colors = OS.PAL_SIMPLE; cols = 4; }
    else if (UI.palKind === 'pro') { colors = OS.PAL_PRO; cols = 9; }
    else { colors = Array.from({ length: 12 }, (_, i) => OS.S.doc.palette[i] || null); cols = 4; }
    const grid = el(`<div class="palgrid"></div>`); area.appendChild(grid);
    colors.forEach((c, i) => {
      const b = el(`<button class="sw ${c ? '' : 'empty'}" ${c ? `style="background:${c}" title="${c}"` : ''}></button>`);
      if (c && c === OS.S.color) b.classList.add('sel');
      b.addEventListener('click', () => {
        if (UI.palKind === 'mine' && (UI.palReg || !c)) { OS.S.doc.palette[i] = OS.S.color; UI.palReg = false; OS.autosave.schedule(); UI.buildColorSub(); OS.toast('じぶんのパレットにとうろくしました'); return; }
        if (c) { OS.setColor(c); OS.ev.emit('color:commit'); }
      });
      grid.appendChild(b);
    });
    if (UI.palKind === 'mine') {
      const row = el(`<div class="row"></div>`); const rb = el(`<button class="btn" style="flex:1">${OS.icon('plus')}いまの色をとうろく</button>`);
      rb.classList.toggle('on', UI.palReg); rb.addEventListener('click', () => { UI.palReg = !UI.palReg; rb.classList.toggle('on', UI.palReg); if (UI.palReg) OS.toast('とうろくする場所をタップしてね'); });
      row.appendChild(rb); wrap.appendChild(row);
    }
    requestAnimationFrame(() => { const r = area.getBoundingClientRect(); const rows = Math.ceil(colors.length / cols); const s = Math.floor(Math.min((r.width - (cols - 1) * 5) / cols, (r.height - (rows - 1) * 5) / rows, 46)); grid.style.gridTemplateColumns = `repeat(${cols},${s}px)`; });
  } else {
    const wrap = el(`<div style="display:flex;flex-direction:column;gap:2px"></div>`); box.appendChild(wrap);
    const mk = (lab, max, get, set) => { const r = el(`<div class="sl3"><b>${lab}</b><input type="range" min="0" max="${max}" step="1"><span></span></div>`); const i = $('input', r), s = $('span', r); r.sync = () => { const v = get(); i.value = v; s.textContent = Math.round(v); i.style.setProperty('--p', (v / max * 100) + '%'); }; i.addEventListener('input', () => set(+i.value)); i.addEventListener('change', () => { OS.pushRecent(OS.S.color); OS.ev.emit('color:commit'); }); wrap.appendChild(r); return r; };
    const H = () => OS.hsv; const setH = (k, v) => { const h = OS.hsv.slice(); h[k] = k === 0 ? v : v / 100; OS.hsv = h; OS.setColor(OS.color.rgbToHex(...OS.color.hsvToRgb(...h)), { keepHsv: true, noRecent: true }); };
    const rgb = () => OS.color.hexToRgb(OS.S.color); const setR = (k, v) => { const c = rgb(); c[k] = v; OS.setColor(OS.color.rgbToHex(...c), { noRecent: true }); };
    UI.numRows = [
      mk('H', 359, () => H()[0], v => setH(0, v)), mk('S', 100, () => H()[1] * 100, v => setH(1, v)), mk('V', 100, () => H()[2] * 100, v => setH(2, v)),
      mk('R', 255, () => rgb()[0], v => setR(0, v)), mk('G', 255, () => rgb()[1], v => setR(1, v)), mk('B', 255, () => rgb()[2], v => setR(2, v))
    ];
    UI.numRows.forEach(r => r.sync());
  }
};
UI.syncColor = function () {
  const c = OS.S.color; const sb = $('#swBig'); if (sb) { sb.style.background = c; sb.classList.toggle('sel', UI.colorPopOpen()); }
  const sc = $('#swCur'); if (sc) sc.style.background = c;
  $$('#qpal .sw').forEach(b => b.classList.toggle('sel', b.title === c));
  const hx = $('#hexIn'); if (hx && document.activeElement !== hx) hx.value = c;
  if (UI.chart) UI.chart.draw();
  if (UI.colSub === 'num' && UI.numRows) UI.numRows.forEach(r => r.sync());
  if (UI.colSub === 'pal' && UI.colorPopOpen()) $$('#colSub .palgrid .sw').forEach(b => b.classList.toggle('sel', b.title === c));
};

/* --- レイヤー --- */
UI.lpage = 0; UI.lsettings = false;
UI.buildLayerPage = function () {
  const p = $('#pgLayer'); p.innerHTML = '';
  if (UI.lsettings) { UI.buildLayerSettings(p); return; }
  p.appendChild(el(`<div class="llist" id="llist"></div>`));
  const bg = el(`<div class="bgrow"><span style="white-space:nowrap">はいけい</span><button class="swm" id="bgSw" title="はいけいを いまの色にする"></button><button class="btn ib sm" id="bgVis" title="はいけいの ひょうじ"></button><span style="flex:1"></span><button class="btn ib sm" id="lpPrev" title="まえのページ">${OS.icon('up')}</button><span class="pg" id="lpLabel"></span><button class="btn ib sm" id="lpNext" title="つぎのページ">${OS.icon('down')}</button></div>`);
  p.appendChild(bg);
  $('#lpPrev', bg).addEventListener('click', () => { UI.lpage--; UI.renderLayers(true); });
  $('#lpNext', bg).addEventListener('click', () => { UI.lpage++; UI.renderLayers(true); });
  $('#bgSw', bg).addEventListener('click', () => { const d = OS.S.doc; const before = OS.snapMeta(); d.bg.color = OS.S.color; d.bg.visible = true; OS.hist.push({ type: 'struct', before, after: OS.snapMeta() }); OS.dirtyAll(); UI.renderLayers(); OS.toast('はいけいを いまの色にしました'); });
  $('#bgVis', bg).addEventListener('click', () => { const d = OS.S.doc; const before = OS.snapMeta(); d.bg.visible = !d.bg.visible; OS.hist.push({ type: 'struct', before, after: OS.snapMeta() }); OS.dirtyAll(); UI.renderLayers(); OS.ev.emit('bg:toggle', d.bg.visible); OS.toast(d.bg.visible ? 'はいけいを表示しました' : 'はいけいを とうめいにしました'); });
  const bar = el(`<div class="lbar"></div>`); p.appendChild(bar);
  const btn = (icon, label, act, id) => { const b = el(`<button class="btn sq" ${id ? `id="${id}"` : ''} title="${esc(label)}">${OS.icon(icon)}<span>${esc(label)}</span></button>`); b.addEventListener('click', () => { act(); flash(b); }); bar.appendChild(b); return b; };
  const beg = OS.S.mode === 'beginner' && !OS.S.forcePro;
  btn('plus', 'ついか', OS.addLayer, 'lAdd');
  if (!beg) btn('dup', 'コピー', OS.dupLayer, 'lDup');
  btn('trash', 'けす', () => { const L = OS.cur(); const empty = !OS.util.opaqueBounds(L.canvas); if (empty) OS.delLayer(); else UI.confirm('レイヤーをけす', `「${L.name}」をけしますか？（もどすで元にもどせます）`, 'けす', OS.delLayer); }, 'lDel');
  if (!beg) { btn('pen', 'なまえ', () => UI.renameLayer(), 'lRen'); btn('up', 'うえへ', () => OS.moveLayer(1), 'lUp'); btn('down', 'したへ', () => OS.moveLayer(-1), 'lDown'); btn('merge', 'けつごう', OS.mergeDown, 'lMerge'); }
  btn('gear', 'せってい', () => { UI.lsettings = true; UI.buildLayerPage(); OS.ev.emit('layer:settings'); }, 'lSet');
  bar.style.gridTemplateColumns = `repeat(${Math.min(4, bar.children.length)},1fr)`;
  UI.renderLayers();
};
UI.renderLayers = function (keepPage) {
  const list = $('#llist'); if (!list || UI.lsettings) { if (UI.lsettings && $('#pgLayer')) UI.syncLayerSettings(); return; }
  const d = OS.S.doc; if (!d) return;
  const order = d.layers.slice().reverse();
  const rh = 54, gap = 6; const avail = list.clientHeight || 300; const per = Math.max(1, Math.floor((avail + gap) / (rh + gap)));
  const pages = Math.max(1, Math.ceil(order.length / per));
  if (!keepPage) { const ci = order.findIndex(l => l.id === OS.S.curId); UI.lpage = Math.floor(Math.max(0, ci) / per); }
  UI.lpage = OS.util.clamp(UI.lpage, 0, pages - 1);
  list.innerHTML = '';
  order.slice(UI.lpage * per, UI.lpage * per + per).forEach(L => {
    const idx = d.layers.indexOf(L);
    const isClip = L.clip && idx > 0;
    const r = el(`<div class="lrow ${L.id === OS.S.curId ? 'on' : ''} ${isClip ? 'clip' : ''}" data-id="${L.id}"><div class="thumb"></div><div class="meta"><div class="nm">${esc(L.name)}</div><div class="sub">${esc(OS.blendName(L.blend))}・${Math.round(L.opacity * 100)}%</div></div><div class="badges">${L.clip ? OS.icon('clipL') : ''}${L.lockAlpha ? OS.icon('alock') : ''}${L.locked ? OS.icon('lock') : ''}</div><button class="eye ${L.visible ? '' : 'off'}" title="ひょうじ">${OS.icon(L.visible ? 'eye' : 'eyeoff')}</button></div>`);
    if (isClip) r.style.width = 'calc(100% - 16px)';
    const tc = OS.util.mk(1, 1); $('.thumb', r).appendChild(tc); UI.drawThumb(L, tc);
    r.addEventListener('click', e => { if (e.target.closest('.eye')) return; if (L.id !== OS.S.curId) { OS.selectLayer(L.id); } else flash(r); });
    r.addEventListener('dblclick', () => { UI.lsettings = true; UI.buildLayerPage(); });
    $('.eye', r).addEventListener('click', () => { OS.setLayerProp('visible', !L.visible, L); OS.ev.emit('layer:eye'); });
    list.appendChild(r);
  });
  $('#lpLabel').textContent = `${UI.lpage + 1}/${pages}`;
  $('#lpPrev').disabled = UI.lpage <= 0; $('#lpNext').disabled = UI.lpage >= pages - 1;
  const bs = $('#bgSw'), bv = $('#bgVis');
  if (bs) { bs.style.background = d.bg.color; bv.innerHTML = OS.icon(d.bg.visible ? 'eye' : 'eyeoff'); bv.classList.toggle('off', !d.bg.visible); }
  const ci = OS.curIndex(); const n = d.layers.length;
  const set = (id, dis) => { const b = $('#' + id); if (b) b.disabled = dis; };
  set('lAdd', n >= OS.maxLayers()); set('lDup', n >= OS.maxLayers()); set('lDel', n <= 1); set('lUp', ci >= n - 1); set('lDown', ci <= 0); set('lMerge', ci <= 0);
};
UI.drawThumb = function (L, tc) {
  const d = OS.S.doc; const s = 42 / Math.max(d.w, d.h); const w = Math.max(1, Math.round(d.w * s * 2)), h = Math.max(1, Math.round(d.h * s * 2));
  tc.width = w; tc.height = h; tc.style.width = (w / 2) + 'px'; tc.style.height = (h / 2) + 'px';
  const x = tc.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(L.canvas, 0, 0, w, h); L.thumbDirty = false;
};
setInterval(() => {
  const d = OS.S.doc; if (!d || UI.lsettings) return;
  $$('#llist .lrow').forEach(r => { const L = OS.layerById(r.dataset.id); if (L && L.thumbDirty && !OS.S.stroke) UI.drawThumb(L, $('.thumb canvas', r)); });
}, 500);
UI.buildLayerSettings = function (p) {
  const L = OS.cur(); const adv = OS.feat('layerAdv');
  const head = el(`<div class="row"><button class="btn" id="lsBack">${OS.icon('left')}もどる</button><span style="flex:1;font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" id="lsName"></span><button class="btn ib" id="lsRen" title="なまえをかえる">${OS.icon('pen')}</button></div>`);
  p.appendChild(head);
  $('#lsBack', head).addEventListener('click', () => { UI.lsettings = false; UI.buildLayerPage(); });
  $('#lsRen', head).addEventListener('click', () => UI.renameLayer());
  const op = UI.slider({ label: 'ふとうめいど', min: 0, max: 100, step: 1, value: Math.round(L.opacity * 100), fmt: v => v + '%', onInput: v => { OS.cur().opacity = v / 100; OS.dirtyAll(); }, onChange: v => { const L2 = OS.cur(); const nv = v / 100; L2.opacity = UI._opStart != null ? UI._opStart : L2.opacity; OS.setLayerProp('opacity', nv, L2); UI._opStart = null; } });
  $('input', op).addEventListener('pointerdown', () => { UI._opStart = OS.cur().opacity; });
  op.id = 'lsOp'; p.appendChild(el(`<div class="box"></div>`)).appendChild(op);
  if (adv) {
    p.appendChild(el(`<div class="lab"><span>ごうせいモード</span></div>`));
    const bl = el(`<div style="display:grid;grid-template-columns:repeat(6,1fr);gap:5px" id="lsBlend"></div>`);
    OS.BLENDS.forEach((b, i) => { const x = el(`<button class="btn" data-b="${b.id}" style="padding:0;font-size:12px;height:38px;grid-column:span ${i < 3 ? 2 : 3}">${esc(b.name)}</button>`); x.addEventListener('click', () => { OS.setLayerProp('blend', b.id); flash(x); }); bl.appendChild(x); });
    p.appendChild(bl);
    const t1 = UI.toggle('クリッピング', 'clipL', L.clip, v => OS.setLayerProp('clip', v)); t1.id = 'lsClip';
    const t2 = UI.toggle('とうめい部分をほご', 'alock', L.lockAlpha, v => OS.setLayerProp('lockAlpha', v)); t2.id = 'lsAlock';
    const t3 = UI.toggle('ロック（かけなくする）', 'lock', L.locked, v => OS.setLayerProp('locked', v)); t3.id = 'lsLock';
    p.append(t1, t2, t3);
    p.appendChild(el(`<div class="lab"><span>レイヤーをはんてん</span></div>`));
    const fl = el(`<div class="row"><button class="btn" style="flex:1" id="lsFH">${OS.icon('fliph')}さゆう</button><button class="btn" style="flex:1" id="lsFV">${OS.icon('flipv')}じょうげ</button></div>`);
    $('#lsFH', fl).addEventListener('click', () => OS.flipLayer(true)); $('#lsFV', fl).addEventListener('click', () => OS.flipLayer(false));
    p.appendChild(fl);
  }
  UI.syncLayerSettings();
};
UI.syncLayerSettings = function () {
  const L = OS.cur(); if (!L || !$('#lsName')) return;
  $('#lsName').textContent = L.name; const op = $('#lsOp'); if (op && UI._opStart == null) op.set(Math.round(L.opacity * 100));
  $$('#lsBlend button').forEach(b => b.classList.toggle('on', b.dataset.b === L.blend));
  const c = $('#lsClip'); if (c) { c.set(L.clip); $('#lsAlock').set(L.lockAlpha); $('#lsLock').set(L.locked); }
};
UI.renameLayer = function () {
  const L = OS.cur();
  const body = el(`<div class="field">あたらしいなまえ<input type="text" id="renIn" maxlength="20"></div>`); $('#renIn', body).value = L.name;
  UI.modal('レイヤーのなまえ', 'pen', body, [{ label: 'やめる', act: UI.closeModal }, { label: 'けってい', pri: true, act: () => { const v = $('#renIn').value.trim(); if (v) OS.setLayerProp('name', v.slice(0, 20), L); UI.closeModal(); } }]);
  setTimeout(() => { const i = $('#renIn'); if (i) { i.focus(); i.select(); } }, 50);
};

/* --- ブラシ --- */
UI.bsub = 'set'; UI.favMode = null;
UI.openBrushPop = function () {
  UI.closeFloat('colorPop');
  UI.floatPanel('brushPop', p => {
    const lb = $('#leftbar').getBoundingClientRect(); const W = innerWidth, H = innerHeight; const pw = Math.min(300, W - 16);
    p.style.width = pw + 'px'; let x = lb.right + 8; if (x + pw > W - 8) x = W - pw - 8;
    p.style.left = x + 'px'; p.style.top = OS.util.clamp(lb.top, 8, Math.max(8, H - p.offsetHeight - 8)) + 'px'; p.style.maxHeight = (H - 16) + 'px';
  });
  UI.buildBrushPage(); OS.ev.emit('brushPop:open'); UI.syncTools();
};
UI.buildBrushPage = function () {
  const p = $('#brushPop'); if (!p) return; p.innerHTML = '';
  const hd = el(`<div class="row"><span style="flex:1;font-size:12px;color:var(--sub)">ブラシのせってい（道具をもう一度おすと とじる）</span><button class="btn ib" id="bpClose" title="とじる">${OS.icon('close')}</button></div>`);
  $('#bpClose', hd).addEventListener('click', () => UI.closeFloat('brushPop')); p.appendChild(hd);
  requestAnimationFrame(() => p.place && p.place(p));
  const hasFav = OS.feat('fav');
  if (!hasFav) UI.bsub = 'set';
  if (hasFav) p.appendChild(UI.seg([{ id: 'set', label: 'せってい', icon: 'gear' }, { id: 'fav', label: 'おきにいり', icon: 'star' }], UI.bsub, id => { UI.bsub = id; UI.buildBrushPage(); }));
  if (UI.bsub === 'fav') { UI.buildFav(p); requestAnimationFrame(() => p.place && p.place(p)); return; }
  const t = OS.S.tool, T = OS.TOOLS[t]; const pro = OS.S.mode === 'pro' || OS.S.forcePro;
  p.appendChild(el(`<div class="row" style="gap:8px;padding:2px 4px">${OS.icon(T.icon)}<b style="font-size:15px">${esc(T.name)}</b></div>`));
  if (t === 'fill') { p.appendChild(el(`<div class="lab"><span>どこを見てぬる？</span></div>`)); p.appendChild(UI.seg([{ id: 'layer', label: 'このレイヤー' }, { id: 'all', label: 'ぜんぶのレイヤー' }], T.ref, v => { T.ref = v; UI.saveSettings(); })); }
  const box = el(`<div class="box" style="display:flex;flex-direction:column;gap:8px"></div>`); p.appendChild(box);
  const save = () => { UI.saveSettings(); OS.ev.emit('toolset'); };
  const sl = (label, key, min, max, opt = {}) => { const s = UI.slider({ label, min, max, step: opt.step || 1, log: opt.log, value: opt.get ? opt.get() : T[key], fmt: opt.fmt, onInput: v => { opt.set ? opt.set(v) : (T[key] = v); OS.needScreen = true; OS.ev.emit('toolset:quick'); }, onChange: save }); s.dataset.key = key; box.appendChild(s); return s; };
  const pct = { fmt: v => v + '%' };
  if (T.size) sl('ふとさ', 'size', 1, 300, { log: true, fmt: v => v + 'px' });
  if (T.opacity != null) sl('こさ（ふとうめいど）', 'opacity', 1, 100, { ...pct, get: () => Math.round(T.opacity * 100), set: v => T.opacity = v / 100 });
  if (t === 'air') sl('ふきつけのつよさ', 'flow', 1, 100, { ...pct, get: () => Math.round(T.flow * 100), set: v => T.flow = v / 100 });
  if (t === 'blur') sl('ぼかしのつよさ', 'strength', 1, 100, { ...pct, get: () => Math.round(T.strength * 100), set: v => T.strength = v / 100 });
  if (pro && T.stab != null) sl('てぶれほせい', 'stab', 0, 10);
  if (pro && T.pressure != null) { const tg = UI.toggle('ひつあつ（ペンのおす強さ）', null, T.pressure, v => { T.pressure = v; save(); }); p.appendChild(tg); }
  if (t === 'fill') {
    sl('はんいのひろさ', 'tol', 0, 100);
    if (pro) { sl('すきまとじ', 'gap', 0, 5); sl('ふちひろげ', 'expand', 0, 3, { fmt: v => v + 'px' }); }
  }
  if (t === 'shape') {
    p.appendChild(UI.seg([{ id: 'line', icon: 'line', label: 'せん' }, { id: 'rect', icon: 'rect', label: 'しかく' }, { id: 'ellipse', icon: 'ellipse', label: 'まる' }, { id: 'poly', icon: 'poly', label: 'たかく' }], T.type, v => { T.type = v; OS.polyCancel(); save(); UI.buildBrushPage(); }));
    if (T.type !== 'line') p.appendChild(UI.seg([{ id: 'stroke', label: 'せんだけ' }, { id: 'fill', label: 'ぬりつぶし' }, { id: 'both', label: 'りょうほう' }], T.style, v => { T.style = v; save(); }));
    p.appendChild(el(`<p style="font-size:11px;color:var(--sub);margin:0">Shiftをおしながらで、せいほうけい・まんまる・45ど</p>`));
  }
  if (t === 'lasso' || t === 'rectsel') {
    p.appendChild(UI.seg([{ id: 'new', label: 'あたらしく' }, { id: 'add', label: 'たす' }, { id: 'sub', label: 'へらす' }], T.selMode, v => { T.selMode = v; save(); }));
    const g = el(`<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:5px"></div>`);
    const b = (icon, label, act, id) => { const x = el(`<button class="btn sq" style="width:100%" ${id ? `id="${id}"` : ''}>${OS.icon(icon)}<span>${esc(label)}</span></button>`); x.addEventListener('click', act); g.appendChild(x); };
    b('selall', 'ぜんぶ', () => OS.selectAll()); b('selnone', 'かいじょ', () => OS.selectNone()); b('selinv', 'はんてん', () => OS.selectInvert());
    p.appendChild(g);
    if (OS.S.doc.panels) { const k = el(`<button class="btn" id="bPanelPick">${OS.icon('panel')}コマの中をえらぶ</button>`); k.addEventListener('click', () => { OS.pickPanel = true; OS.ev.emit('panelpick', true); OS.toast('えらびたいコマをタップしてね'); }); p.appendChild(k); }
  }
  if (t === 'picker') p.appendChild(el(`<p style="font-size:12px;color:var(--sub);margin:0;line-height:1.7">キャンバスをタップした場所の色をとります。ペンなどで長おししても色をとれます。</p>`));
  if (t === 'move') p.appendChild(el(`<p style="font-size:12px;color:var(--sub);margin:0;line-height:1.7">いまのレイヤー（えらんでいるときはその部分）を、うごかす・大きさをかえる・回転できます。おわったら「かくてい」。</p>`));
};
UI.buildFav = function (p) {
  const favs = OS.favs;
  const row = el(`<div class="row"></div>`);
  const rb = el(`<button class="btn" style="flex:1" id="favReg">${OS.icon('plus')}とうろく</button>`), db = el(`<button class="btn" style="flex:1" id="favDel">${OS.icon('trash')}けす</button>`);
  rb.classList.toggle('on', UI.favMode === 'reg'); db.classList.toggle('on', UI.favMode === 'del');
  rb.addEventListener('click', () => { UI.favMode = UI.favMode === 'reg' ? null : 'reg'; UI.buildBrushPage(); if (UI.favMode) OS.toast('とうろくする場所をタップしてね'); });
  db.addEventListener('click', () => { UI.favMode = UI.favMode === 'del' ? null : 'del'; UI.buildBrushPage(); if (UI.favMode) OS.toast('けしたいものをタップしてね'); });
  row.append(rb, db); p.appendChild(row);
  const g = el(`<div class="favgrid"></div>`); p.appendChild(g);
  for (let i = 0; i < 12; i++) {
    const f = favs[i];
    const b = f ? el(`<button class="fav"><span class="fl">${OS.icon(OS.TOOLS[f.tool].icon)}<span>${esc(OS.TOOLS[f.tool].name)}</span></span><span class="fdot" style="width:${Math.max(6, Math.min(22, f.size / 3))}px;height:${Math.max(6, Math.min(22, f.size / 3))}px;background:${f.color};opacity:${f.opacity == null ? 1 : Math.max(.25, f.opacity)}"></span><span>${f.size}px</span></button>`) : el(`<button class="fav empty">${OS.icon('plus')}<span>あき</span></button>`);
    b.addEventListener('click', () => {
      if (UI.favMode === 'reg' || (!f && UI.favMode !== 'del')) {
        const t = OS.S.tool, T = OS.TOOLS[t]; if (!T.size) { OS.toast('ペンなどのブラシをえらんでからとうろくしてね'); return; }
        favs[i] = { tool: t, size: T.size, opacity: T.opacity, color: OS.S.color, stab: T.stab, flow: T.flow, strength: T.strength }; UI.favMode = null; UI.saveSettings(); UI.buildBrushPage(); OS.toast('おきにいりにとうろくしました'); OS.ev.emit('fav:save'); return;
      }
      if (UI.favMode === 'del') { if (f) { favs[i] = null; UI.favMode = null; UI.saveSettings(); UI.buildBrushPage(); } return; }
      if (f) { if (!OS.feat(f.tool)) { OS.toast('いまのモードでは つかえないブラシです'); return; } const T = OS.TOOLS[f.tool]; ['size', 'opacity', 'stab', 'flow', 'strength'].forEach(k => { if (f[k] != null) T[k] = f[k]; }); OS.setTool(f.tool); OS.setColor(f.color); OS.ev.emit('toolset'); OS.ev.emit('fav:use'); OS.toast('「' + T.name + '」をよびだしました'); }
    });
    g.appendChild(b);
  }
};

/* ---------- 設定の保存 ---------- */
OS.favs = Array(12).fill(null);
UI.saveSettings = function () {
  const tools = {}; Object.keys(OS.TOOLS).forEach(k => { const T = OS.TOOLS[k]; tools[k] = {}; ['size', 'opacity', 'stab', 'pressure', 'flow', 'strength', 'ref', 'tol', 'gap', 'expand', 'type', 'style', 'selMode'].forEach(p => { if (T[p] !== undefined) tools[k][p] = T[p]; }); });
  OS.store.set('settings', { tools, tool: OS.S.tool, color: OS.S.color, recent: OS.recent, mode: OS.S.mode, pro: OS.proFeat, palm: OS.S.palmReject, lp: OS.S.longPressPick, favs: OS.favs });
};
UI.loadSettings = function () {
  const s = OS.store.get('settings', null); if (!s) return;
  if (s.tools) Object.keys(s.tools).forEach(k => { if (OS.TOOLS[k]) Object.assign(OS.TOOLS[k], s.tools[k]); });
  if (s.recent) OS.recent = s.recent.filter(c => OS.color.valid(c)).slice(0, 12);
  if (s.mode === 'pro' || s.mode === 'beginner') OS.S.mode = s.mode;
  if (s.pro) OS.proFeat = s.pro;
  OS.S.palmReject = !!s.palm; if (s.lp != null) OS.S.longPressPick = !!s.lp;
  if (Array.isArray(s.favs)) OS.favs = Array.from({ length: 12 }, (_, i) => s.favs[i] && OS.TOOLS[s.favs[i].tool] ? s.favs[i] : null);
  if (s.color && OS.color.valid(s.color)) OS.setColor(s.color, { noRecent: true });
  if (s.tool && OS.TOOLS[s.tool] && OS.feat(s.tool)) OS.S.tool = s.tool;
};

/* ---------- メニュー ---------- */
UI.openMenu = function () {
  const body = el(`<div class="mgrid"></div>`);
  const it = (icon, label, act, ok = true, id) => { const b = el(`<button class="mitem" ${id ? `id="${id}"` : ''}>${OS.icon(icon)}<span>${esc(label)}</span></button>`); b.disabled = !ok; b.addEventListener('click', act); body.appendChild(b); };
  it('newdoc', 'あたらしくつくる', () => UI.openNew(true), true, 'mNew');
  it('open', '作品ファイルをひらく', () => { UI.closeModal(); $('#fileProj').click(); }, true, 'mOpen');
  it('save', '作品ファイルにほぞん', () => { UI.closeModal(); UI.saveProject(); }, true, 'mSave');
  it('export', 'PNGでかきだす', () => UI.openExport(), true, 'mExport');
  it('image', '画像をとりこむ', () => { UI.closeModal(); UI.pickImage(img => OS.importImage(img, 'がぞう')); }, OS.feat('import'), 'mImport');
  it('paste', 'はりつけ', () => { UI.closeModal(); OS.pasteFromButton(); }, OS.feat('import'), 'mPaste');
  it('lineart', 'せんがちゅうしゅつ', () => UI.openLineArt(), OS.feat('lineart'), 'mLineart');
  it('pen', '作品のなまえ', () => UI.renameDoc(), true, 'mName');
  it('fit', 'ぜんたいを見る', () => { UI.closeModal(); OS.fitView(); }, true, 'mFit');
  it('info', 'このアプリについて', () => UI.openAbout(), true, 'mAbout');
  UI.modal('メニュー', 'menu', body); OS.ev.emit('menu:open');
};
UI.saveProject = function () { OS.saveProjectFile(); };
// ダウンロードできないとき：画像を右クリック（長おし）でほぞんしてもらう
UI.saveByImage = function (blob, name, opt = {}) {
  const url = URL.createObjectURL(blob);
  const body = el(`<div style="display:flex;flex-direction:column;gap:10px"><p>${opt.project ? 'この画像が<b>作品ファイル</b>です。レイヤーもいっしょに入っています。' : ''}画像の上で<b>右クリック</b>（タッチなら<b>長おし</b>）して、「<b>名前を付けて画像を保存</b>」をえらんでね。</p><div class="savepv"><img alt="${esc(name)}"></div><p style="font-size:11px">${opt.project ? 'つづきをかくときは、メニューの「作品ファイルをひらく」で この画像をえらびます。' : 'ファイル名のれい：' + esc(name)}</p></div>`);
  const img = $('img', body); img.src = url;
  UI.modal(opt.project ? '作品ファイルをほぞん' : 'PNGをほぞん', 'save', body, [{ label: 'とじる', act: () => { UI.closeModal(); setTimeout(() => URL.revokeObjectURL(url), 1000); } }], { width: 560 });
};
UI.pickImage = function (cb) {
  const f = $('#fileImg'); f.value = ''; f.onchange = () => { const file = f.files[0]; if (file) OS.loadImageFile(file, cb); }; f.click();
};
UI.openExport = function () {
  const body = el(`<div style="display:flex;flex-direction:column;gap:8px"></div>`);
  const it = (icon, label, sub, kind) => { const b = el(`<button class="mitem" style="height:64px" id="ex_${kind}">${OS.icon(icon)}<span style="display:flex;flex-direction:column;gap:3px"><b>${esc(label)}</b><small style="color:var(--sub);font-size:11px">${esc(sub)}</small></span></button>`); b.addEventListener('click', () => { UI.closeModal(); OS.exportPNG(kind); }); body.appendChild(b); };
  it('bg', 'とうめいPNG', 'はいけいなし。スライドなどの そざいに', 'clear');
  it('image', 'はいけいつきPNG', 'はいけいの色もいっしょに', 'bg');
  it('layers', 'このレイヤーだけ（とうめい）', '「' + OS.cur().name + '」だけを書き出す', 'layer');
  UI.modal('PNGでかきだす', 'export', body, [{ label: 'もどる', act: () => UI.openMenu() }]);
  OS.ev.emit('export:open');
};
UI.renameDoc = function () {
  const body = el(`<div class="field">作品のなまえ<input type="text" id="docIn" maxlength="30"></div>`); $('#docIn', body).value = OS.S.doc.name;
  UI.modal('作品のなまえ', 'pen', body, [{ label: 'やめる', act: UI.closeModal }, { label: 'けってい', pri: true, act: () => { const v = $('#docIn').value.trim(); if (v) { OS.S.doc.name = v.slice(0, 30); UI.syncTop(); OS.autosave.schedule(); } UI.closeModal(); } }]);
};
UI.openAbout = function () {
  const body = el(`<div style="display:flex;flex-direction:column;gap:8px"><p>Oekaki-Studio（おえかきすたじお） ver 1.0<br>作：K.nom</p><p>このアプリは、インターネットにつながなくても動きます。かいた絵は、この端末のブラウザの中に自動でほぞんされます。ブラウザのデータが消えることがあるので、だいじな絵は「作品ファイルにほぞん」でのこしてね。</p><div class="lic">使っているプログラム
perfect-freehand 1.2.3（線のなめらかさ）
MIT License / Copyright (c) 2021 Stephen Ruiz Ltd

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

ぬりつぶし・ブラシのしくみは、Klecks（MIT License, bitbof）を参考にしています。</div></div>`);
  UI.modal('このアプリについて', 'info', body, [{ label: 'もどる', act: () => UI.openMenu() }]);
};

/* ---------- あたらしくつくる ---------- */
OS.PRESETS = [
  { id: 's169', name: 'スライド 16:9', w: 1920, h: 1080 }, { id: 's43', name: 'スライド 4:3', w: 1600, h: 1200 },
  { id: 'sq', name: 'せいほうけい', w: 1080, h: 1080 }, { id: 'tall', name: 'たてなが', w: 1080, h: 1920 },
  { id: 'a4p', name: 'A4 たて', w: 1240, h: 1754 }, { id: 'a4l', name: 'A4 よこ', w: 1754, h: 1240 },
  { id: 'icon', name: 'アイコン', w: 512, h: 512 }, { id: 'koma', name: '四コマまんが', w: 1200, h: 3400, tmpl: 'yonkoma' }
];
UI.openNew = function (fromMenu) {
  let tab = 'list', sel = 's169';
  const body = el(`<div style="display:flex;flex-direction:column;gap:10px"></div>`);
  const sg = UI.seg([{ id: 'list', label: 'いちらんからえらぶ' }, { id: 'custom', label: 'じぶんできめる' }], tab, v => { tab = v; draw(); });
  body.appendChild(sg);
  const area = el(`<div></div>`); body.appendChild(area);
  const nm = el(`<div class="field">作品のなまえ<input type="text" id="nwName" maxlength="30" value="さくひん"></div>`); body.appendChild(nm);
  let cw = 1920, ch = 1080;
  function draw() {
    area.innerHTML = '';
    if (tab === 'list') {
      const g = el(`<div class="presets"></div>`);
      OS.PRESETS.forEach(p => {
        const s = 52 / Math.max(p.w, p.h); const pw = Math.round(p.w * s), ph = Math.round(p.h * s);
        const inner = p.tmpl === 'yonkoma' ? `<div style="width:${pw - 6}px;display:flex;flex-direction:column;gap:2px">${'<div style="height:9px;border:1.5px solid currentColor;border-radius:1px"></div>'.repeat(4)}</div>` : '';
        const b = el(`<button class="preset ${p.id === sel ? 'on' : ''}" data-id="${p.id}"><div class="pv" style="width:${pw}px;height:${ph}px">${inner}</div><span>${esc(p.name)}</span><small>${p.w}×${p.h}</small></button>`);
        b.addEventListener('click', () => { sel = p.id; $$('.preset', g).forEach(x => x.classList.toggle('on', x.dataset.id === sel)); flash(b); });
        g.appendChild(b);
      });
      area.appendChild(g);
    } else {
      const f = el(`<div style="display:flex;flex-direction:column;gap:8px"><div class="row"><div class="field" style="flex:1">はば（px）<input type="number" id="nwW" min="64" max="${OS.MAX_SIDE}" value="${cw}"></div><div class="field" style="flex:1">たかさ（px）<input type="number" id="nwH" min="64" max="${OS.MAX_SIDE}" value="${ch}"></div></div><div class="err" id="nwErr"></div><p>はば・たかさは 64〜${OS.MAX_SIDE}。ぜんぶで やく420万画素まで（端末のメモリをまもるため）。</p></div>`);
      area.appendChild(f);
      const chk = () => { cw = +$('#nwW').value | 0; ch = +$('#nwH').value | 0; $('#nwErr').textContent = validate(cw, ch) || ''; };
      $('#nwW', f).addEventListener('input', chk); $('#nwH', f).addEventListener('input', chk); chk();
    }
  }
  const validate = (w, h) => { if (!(w >= 64 && h >= 64)) return 'はば・たかさは64いじょうにしてね'; if (w > OS.MAX_SIDE || h > OS.MAX_SIDE) return OS.MAX_SIDE + 'いかにしてね'; if (w * h > OS.MAX_PIXELS) return 'おおきすぎます（はば×たかさ が420万いかになるように）'; return null; };
  draw();
  const make = () => {
    const name = ($('#nwName').value.trim() || 'さくひん').slice(0, 30);
    let w, h, tmpl = null;
    if (tab === 'list') { const p = OS.PRESETS.find(x => x.id === sel); w = p.w; h = p.h; tmpl = p.tmpl || null; }
    else { const e = validate(cw, ch); if (e) { $('#nwErr').textContent = e; return; } w = cw; h = ch; }
    UI.closeModal();
    OS.newDoc(w, h, { name, tmpl }); OS.fitView(); UI.afterDocChange(); OS.autosave.schedule();
    if (tmpl === 'yonkoma') { OS.selectLayer(OS.S.doc.layers[0].id); OS.toast('コマわくはロックされています。下のレイヤーにかこう'); }
    OS.ev.emit('doc:created');
  };
  UI.modal('あたらしくつくる', 'newdoc', body, [{ label: fromMenu ? 'もどる' : 'やめる', act: () => fromMenu ? UI.openMenu() : UI.closeModal() }, { label: 'つくる', pri: true, act: () => { if (fromMenu && OS.hist.canUndo()) UI.confirmNew(make); else make(); }, id: 'nwMake' }], { width: 620 });
};
UI.confirmNew = function (make) {
  const keep = $('#nwName').value; const tabCustom = $('#nwW');
  // 今の入力を保ったまま確認する
  const backup = $('#modal .dlg');
  const m = $('#modal'); backup.style.display = 'none';
  const c = el(`<div class="dlg glass"><h2>${OS.icon('info')}<span>いまの絵は どうする？</span></h2><p>あたらしくつくると、いまの絵は きえます。のこしたいときは、先に「作品ファイルにほぞん」してね。</p><div class="foot"><button class="btn" id="cnBack" style="min-width:110px">もどる</button><button class="btn" id="cnSave" style="min-width:150px">${OS.icon('save')}ほぞんしてから</button><button class="btn pri" id="cnGo" style="min-width:110px">つくる</button></div></div>`);
  m.appendChild(c);
  $('#cnBack', c).addEventListener('click', () => { c.remove(); backup.style.display = ''; });
  $('#cnSave', c).addEventListener('click', async () => { await OS.saveProjectFile(); c.remove(); backup.style.display = ''; make(); });
  $('#cnGo', c).addEventListener('click', () => { c.remove(); backup.style.display = ''; make(); });
};
UI.afterDocChange = function () { UI.lsettings = false; UI.closeFloat('colorPop'); UI.closeFloat('brushPop'); UI.buildRight(); UI.syncTop(); UI.syncStatus(); UI.buildCtx(); };

/* ---------- モード ---------- */
UI.fpage = 0;
UI.openMode = function () {
  const body = el(`<div style="display:flex;flex-direction:column;gap:10px"></div>`);
  const cards = el(`<div class="row" style="gap:10px"></div>`);
  const card = (id, title, sub, icon) => { const b = el(`<button class="mitem ${OS.S.mode === id ? 'on' : ''}" style="flex:1;height:86px;flex-direction:column;justify-content:center;align-items:flex-start;gap:4px" id="md_${id}"><span style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:15px">${OS.icon(icon)}${esc(title)}</span><small style="font-size:11px;opacity:.85">${esc(sub)}</small></button>`); b.addEventListener('click', () => { UI.setMode(id); UI.openMode(); }); cards.appendChild(b); };
  card('beginner', 'しょしんしゃモード', 'ペン・けしゴム・バケツ・スポイトだけ', 'pen');
  card('pro', 'プロモード', 'ぜんぶの機能。下でオン・オフできる', 'star');
  body.appendChild(cards);
  const per = 5; const list = OS.FEATS; const pages = Math.ceil((list.length + 1) / per);
  const sec = el(`<div class="box" style="display:flex;flex-direction:column;gap:6px"></div>`); body.appendChild(sec);
  const head = el(`<div class="pager"><span style="font-size:13px;font-weight:700">プロモードで つかう機能</span><span style="display:flex;align-items:center;gap:6px"><button class="btn ib" id="fpPrev">${OS.icon('left')}</button><span class="pg" id="fpLab"></span><button class="btn ib" id="fpNext">${OS.icon('right')}</button></span></div>`);
  sec.appendChild(head);
  const holder = el(`<div style="display:flex;flex-direction:column;gap:6px;height:${per * 46 - 6}px"></div>`); sec.appendChild(holder);
  const all = list.map(f => ({ ...f, kind: 'feat' })).concat([{ id: 'lp', name: 'ながおしでスポイト', kind: 'opt' }]);
  const draw = () => {
    holder.innerHTML = ''; UI.fpage = OS.util.clamp(UI.fpage, 0, pages - 1);
    all.slice(UI.fpage * per, UI.fpage * per + per).forEach(f => {
      const val = f.kind === 'opt' ? OS.S.longPressPick : OS.proFeat[f.id] !== false;
      holder.appendChild(UI.toggle(f.name, null, val, v => { if (f.kind === 'opt') OS.S.longPressPick = v; else OS.proFeat[f.id] = v; UI.saveSettings(); UI.refreshMode(); }));
    });
    $('#fpLab', head).textContent = `${UI.fpage + 1} / ${pages}`; $('#fpPrev', head).disabled = UI.fpage === 0; $('#fpNext', head).disabled = UI.fpage >= pages - 1;
  };
  $('#fpPrev', head).addEventListener('click', () => { UI.fpage--; draw(); }); $('#fpNext', head).addEventListener('click', () => { UI.fpage++; draw(); });
  draw();
  UI.modal('モード', 'mode', body, null, { width: 560 });
};
// はじめて起動したとき：どちらのモードをつかうか聞く
UI.firstMode = function (next) {
  const body = el(`<div style="display:flex;flex-direction:column;gap:10px"><p>どちらのモードでつかう？（あとから上の「モード」でかえられます）</p><div class="row" style="gap:10px;align-items:stretch"></div></div>`);
  const row = $('.row', body);
  const card = (id, title, sub, icon) => { const b = el(`<button class="mitem" id="fm_${id}" style="flex:1;height:112px;flex-direction:column;justify-content:center;align-items:flex-start;gap:6px"><span style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:16px">${OS.icon(icon)}${esc(title)}</span><small style="font-size:12px;line-height:1.6;color:var(--sub)">${sub}</small></button>`); b.addEventListener('click', () => { flash(b); UI.setMode(id, true); UI.closeModal(); next && next(); }); row.appendChild(b); };
  card('beginner', 'しょしんしゃモード', 'はじめての人むけ。<br>ペン・けしゴム・バケツ・スポイトだけ', 'pen');
  card('pro', 'プロモード', 'なれている人むけ。<br>レイヤーやせんたくなど ぜんぶの機能', 'star');
  UI.modal('モードをえらんでね', 'mode', body, [], { width: 560, sticky: true });
  $('#modal .foot').style.display = 'none';
};
UI.setMode = function (m, quiet) {
  if (OS.S.mode === m) return; OS.S.mode = m; UI.saveSettings(); UI.refreshMode(); OS.ev.emit('mode', m);
  if (!quiet) OS.toast(m === 'pro' ? 'プロモードにしました' : 'しょしんしゃモードにしました');
};
UI.refreshMode = function () {
  if (!OS.feat(OS.S.tool)) OS.setTool('pen');
  if (!OS.feat('ruler') && OS.S.ruler.type !== 'none') { OS.S.ruler.type = 'none'; OS.needScreen = true; }
  if (!OS.feat('ref')) $('#refwin').hidden = true;
  if (!OS.feat('select') && OS.S.sel) { OS.S.sel = null; OS.needScreen = true; }
  UI.buildTools(); UI.buildRight(); UI.syncTop(); UI.syncStatus(); UI.buildCtx(); UI.layout();
};

/* ---------- 資料ウィンドウ ---------- */
UI.toggleRef = function () {
  const w = $('#refwin');
  if (!w.dataset.built) UI.buildRef();
  w.hidden = !w.hidden; UI.syncTop(); OS.ev.emit('ref', !w.hidden);
  if (!w.hidden) UI.clampRef();
};
UI.buildRef = function () {
  const w = $('#refwin'); w.dataset.built = '1';
  w.innerHTML = `<div class="rh"><span class="t">しりょう</span><button class="btn ib" id="rfLoad" title="画像をえらぶ">${OS.icon('image')}</button><button class="btn ib" id="rfPick" title="スポイト">${OS.icon('picker')}</button><button class="btn ib" id="rfClose" title="とじる">${OS.icon('close')}</button></div><div class="rb"><div class="ph">${OS.icon('image')}<br>お手本の画像をえらんでね</div></div><div class="rz"></div>`;
  $('#rfLoad', w).addEventListener('click', () => UI.pickImage(img => { const rb = $('.rb', w); rb.innerHTML = ''; const c = document.createElement('img'); c.src = img.src; c.draggable = false; rb.appendChild(c); UI.refImg = img; OS.ev.emit('ref:load'); }));
  $('#rfClose', w).addEventListener('click', () => UI.toggleRef());
  $('#rfPick', w).addEventListener('click', e => { UI.refPick = !UI.refPick; e.currentTarget.classList.toggle('on', UI.refPick); if (UI.refPick) OS.toast('しりょうの画像をタップすると色がとれます'); });
  const rb = $('.rb', w);
  rb.addEventListener('pointerdown', e => {
    if (!UI.refImg || !(UI.refPick || OS.S.tool === 'picker')) return; const im = $('img', rb); if (!im) return;
    const r = im.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width * UI.refImg.naturalWidth, y = (e.clientY - r.top) / r.height * UI.refImg.naturalHeight;
    if (x < 0 || y < 0 || x >= UI.refImg.naturalWidth || y >= UI.refImg.naturalHeight) return;
    const c = OS.util.mk(1, 1), cx = c.getContext('2d'); cx.drawImage(UI.refImg, Math.floor(x), Math.floor(y), 1, 1, 0, 0, 1, 1); const p = cx.getImageData(0, 0, 1, 1).data;
    if (p[3] < 8) return; OS.setColor(OS.color.rgbToHex(p[0], p[1], p[2])); OS.ev.emit('pick'); OS.ev.emit('ref:pick');
  });
  const drag = (handle, fn) => { handle.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; e.preventDefault(); handle.setPointerCapture(e.pointerId); const s = { x: e.clientX, y: e.clientY, l: w.offsetLeft, t: w.offsetTop, w: w.offsetWidth, h: w.offsetHeight }; const mv = ev => fn(s, ev.clientX - s.x, ev.clientY - s.y); const up = () => { handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); UI.clampRef(); }; handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up); }); };
  drag($('.rh', w), (s, dx, dy) => { w.style.right = 'auto'; w.style.bottom = 'auto'; w.style.left = (s.l + dx) + 'px'; w.style.top = (s.t + dy) + 'px'; });
  drag($('.rz', w), (s, dx, dy) => { w.style.width = Math.max(160, s.w + dx) + 'px'; w.style.height = Math.max(140, s.h + dy) + 'px'; });
};
UI.clampRef = function () {
  const w = $('#refwin'); if (w.hidden) return; const p = $('#stagewrap');
  const maxW = p.clientWidth - 16, maxH = p.clientHeight - 16;
  if (w.offsetWidth > maxW) w.style.width = maxW + 'px'; if (w.offsetHeight > maxH) w.style.height = maxH + 'px';
  if (w.style.left) { w.style.left = OS.util.clamp(w.offsetLeft, 8, p.clientWidth - w.offsetWidth - 8) + 'px'; w.style.top = OS.util.clamp(w.offsetTop, 8, p.clientHeight - w.offsetHeight - 8) + 'px'; }
};

/* ---------- 線画抽出 ---------- */
UI.openLineArt = function () {
  let src = null, thr = 170, soft = 40, keep = false;
  const body = el(`<div style="display:flex;flex-direction:column;gap:10px"><div class="row"><button class="btn" style="flex:1" id="laImg">${OS.icon('image')}画像をえらぶ</button><button class="btn" style="flex:1" id="laLayer">${OS.icon('layers')}いまのレイヤーから</button></div><div style="height:200px;border-radius:12px;background:repeating-conic-gradient(#eee 0 25%,#fff 0 50%) 0/16px 16px;display:flex;align-items:center;justify-content:center;overflow:hidden" id="laPv"><p>紙にかいた絵の写真などをえらんでね</p></div><div id="laCtl" style="display:flex;flex-direction:column;gap:6px"></div></div>`);
  const ctl = $('#laCtl', body);
  const pv = OS.util.mk(1, 1); pv.style.maxWidth = '100%'; pv.style.maxHeight = '100%';
  const update = () => { if (!src) return; const s = Math.min(1, 480 / Math.max(src.width, src.height)); const small = OS.util.mk(src.width * s, src.height * s); small.getContext('2d').drawImage(src, 0, 0, small.width, small.height); const out = OS.lineArt(small, thr, soft, keep); pv.width = out.width; pv.height = out.height; pv.getContext('2d').drawImage(out, 0, 0); const box = $('#laPv'); if (box && !box.contains(pv)) { box.innerHTML = ''; box.appendChild(pv); } };
  ctl.appendChild(UI.slider({ label: 'どこまでを線にする？', min: 60, max: 250, value: thr, fmt: v => v, onInput: v => { thr = v; update(); } }));
  ctl.appendChild(UI.slider({ label: 'なめらかさ', min: 1, max: 100, value: soft, fmt: v => v, onInput: v => { soft = v; update(); } }));
  ctl.appendChild(UI.seg([{ id: 'k', label: 'くろい線' }, { id: 'c', label: 'もとの色' }], 'k', v => { keep = v === 'c'; update(); }));
  $('#laImg', body).addEventListener('click', () => UI.pickImage(img => { const c = OS.util.mk(img.naturalWidth, img.naturalHeight); c.getContext('2d').drawImage(img, 0, 0); src = c; update(); }));
  $('#laLayer', body).addEventListener('click', () => { const c = OS.renderFlat({ bg: true, only: OS.S.curId }); src = c; update(); });
  UI.modal('せんがちゅうしゅつ', 'lineart', body, [{ label: 'やめる', act: UI.closeModal }, { label: 'あたらしいレイヤーにする', pri: true, act: () => { if (!src) { OS.toast('先に画像をえらんでね'); return; } const out = OS.lineArt(src, thr, soft, keep); UI.closeModal(); OS.importImage(out, 'せんが'); OS.ev.emit('lineart'); } }], { width: 560 });
};

/* ---------- レイアウト調整（はみ出しをふせぐ） ---------- */
UI.layout = function () {
  const lb = $('#leftbar'), tools = $('#tools'), q = $('#quick');
  const n = tools.children.length, rows = Math.ceil(n / 2);
  const avail = lb.clientHeight - 16 - q.offsetHeight - 8;
  const s = OS.util.clamp(Math.floor((avail - (rows - 1) * 6) / rows), 36, 54);
  document.documentElement.style.setProperty('--tool', s + 'px');
  tools.classList.toggle('tiny', s < 46);
  $$('#tools .lbl').forEach(l => l.style.display = s < 46 ? 'none' : '');
  if (OS.screen.cv) OS.resizeScreen();
  UI.renderLayers(true);
  UI.placeFloats();
  if (UI.chart && $('#colSub')) { const r = $('#colSub').getBoundingClientRect(); if (r.width > 0) UI.chart.resize(Math.max(120, Math.floor(Math.min(r.width, r.height)))); }
  UI.clampRef(); UI.syncTop();
};
