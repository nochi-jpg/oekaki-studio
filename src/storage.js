/* ===== storage.js : 自動保存・作品ファイル・PNG書き出し・設定 ===== */
'use strict';
OS.store = {
  get(k, def) { try { const v = localStorage.getItem('oekaki-studio:' + k); return v == null ? def : JSON.parse(v); } catch (_) { return def; } },
  set(k, v) { try { localStorage.setItem('oekaki-studio:' + k, JSON.stringify(v)); } catch (_) { } }
};

/* ---- IndexedDB ---- */
OS.idb = (() => {
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open('oekaki-studio', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      } catch (e) { rej(e); }
    });
    return dbp;
  }
  const tx = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction('kv', mode); const st = t.objectStore('kv'); const r = fn(st); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }));
  return { get: k => tx('readonly', s => s.get(k)), set: (k, v) => tx('readwrite', s => s.put(v, k)), del: k => tx('readwrite', s => s.delete(k)) };
})();

const toBlob = (cv, type) => new Promise(r => cv.toBlob(b => r(b), type || 'image/png'));
const blobToDataURL = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

OS.serialize = async function (asDataURL) {
  const d = OS.S.doc;
  const layers = [];
  for (const L of d.layers) {
    const b = await toBlob(L.canvas); const p = {}; OS.LPROPS.forEach(k => p[k] = L[k]);
    layers.push({ props: p, png: asDataURL ? await blobToDataURL(b) : b });
  }
  return { app: 'oekaki-studio', v: 1, name: d.name, w: d.w, h: d.h, bg: d.bg, panels: d.panels, palette: d.palette, tmpl: d.tmpl, cur: OS.curIndex(), layers, saved: Date.now() };
};
OS.deserialize = async function (data) {
  if (!data || data.app !== 'oekaki-studio' || !data.w || !data.layers) throw new Error('bad');
  const w = data.w, h = data.h;
  OS.newDoc(w, h, { name: data.name });
  const d = OS.S.doc; d.layers = []; d.bg = Object.assign({ color: '#ffffff', visible: true }, data.bg); d.panels = data.panels || null; d.palette = data.palette || []; d.tmpl = data.tmpl || null;
  for (const it of data.layers) {
    const L = OS.makeLayer(it.props.name || 'レイヤー', w, h); Object.assign(L, it.props);
    const src = typeof it.png === 'string' ? it.png : URL.createObjectURL(it.png);
    try { const img = await loadImg(src); L.ctx.drawImage(img, 0, 0); } catch (_) { }
    if (typeof it.png !== 'string') URL.revokeObjectURL(src);
    d.layers.push(L);
  }
  if (!d.layers.length) d.layers.push(OS.makeLayer('レイヤー1', w, h));
  const ci = OS.util.clamp(data.cur | 0, 0, d.layers.length - 1); OS.S.curId = d.layers[ci].id;
  OS.hist.clear(); OS.dirtyAll(); OS.fitView(); OS.ev.emit('doc:new', d); OS.ev.emit('layers:change');
};

/* ---- 自動保存 ---- */
OS.autosave = (() => {
  let timer = null, busy = false, again = false;
  async function run() {
    if (OS.S.tutorial || !OS.S.doc) return;
    if (busy) { again = true; return; }
    busy = true;
    try { const data = await OS.serialize(false); await OS.idb.set('current', data); OS.ev.emit('autosaved'); }
    catch (e) { console.warn('autosave', e); }
    busy = false; if (again) { again = false; schedule(); }
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(run, 1200); }
  return { schedule, now: run };
})();
OS.loadAutosave = async function () {
  try { const data = await OS.idb.get('current'); if (data && data.app === 'oekaki-studio') { await OS.deserialize(data); return true; } } catch (e) { console.warn(e); }
  return false;
};

/* ---- ダウンロード ---- */
OS.download = function (blob, name) {
  if (OS.S.tutorial) { OS.toast('れんしゅう中なので、ほぞんはしません'); return; }
  const a = document.createElement('a'); const url = URL.createObjectURL(blob);
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};
const safeName = n => (n || 'さくひん').replace(/[\\/:*?"<>|]/g, '').slice(0, 40) || 'さくひん';
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };
OS.saveProjectFile = async function () {
  if (OS.S.xf) OS.commitXf();
  const data = await OS.serialize(true);
  OS.download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `${safeName(OS.S.doc.name)}-${stamp()}.oekaki`);
  OS.ev.emit('project:save');
};
OS.openProjectFile = function (file) {
  const r = new FileReader();
  r.onload = async () => {
    try { const data = JSON.parse(r.result); await OS.deserialize(data); OS.autosave.schedule(); OS.toast('作品をひらきました'); OS.ev.emit('project:open'); }
    catch (e) { OS.toast('このファイルはひらけませんでした'); }
  };
  r.readAsText(file);
};
OS.exportPNG = async function (kind) {
  if (OS.S.xf) OS.commitXf();
  let cv;
  if (kind === 'clear') cv = OS.renderFlat({ bg: false });
  else if (kind === 'bg') cv = OS.renderFlat({ bg: true });
  else cv = OS.renderFlat({ bg: false, only: OS.S.curId });
  const b = await toBlob(cv);
  const suffix = kind === 'clear' ? 'とうめい' : kind === 'bg' ? 'はいけい' : 'レイヤー';
  OS.download(b, `${safeName(OS.S.doc.name)}-${suffix}-${stamp()}.png`);
  OS.ev.emit('export', kind);
};
