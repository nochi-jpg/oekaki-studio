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
// Canva のサイトなど、ほかのページの中（iframe）で動いているときはダウンロードが止められることがある
OS.inFrame = (() => { try { return window.self !== window.top; } catch (_) { return true; } })();
OS.download = function (blob, name, opt = {}) {
  if (OS.S.tutorial) { OS.toast('れんしゅう中なので、ほぞんはしません'); return; }
  if (OS.inFrame) { UI.saveByImage(blob, name, opt); return; }
  const a = document.createElement('a'); const url = URL.createObjectURL(blob);
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  if (opt.toast) OS.toast(opt.toast);
};
const safeName = n => (n || 'さくひん').replace(/[\\/:*?"<>|]/g, '').slice(0, 40) || 'さくひん';
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };

/* ---- PNG の中に作品データを入れる（Canva 版の作品ファイル） ---- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = t[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
const CHUNK = 'osDa';
async function deflate(bytes) {
  if (!window.CompressionStream) return { z: false, b: bytes };
  const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return { z: true, b: new Uint8Array(await new Response(s).arrayBuffer()) };
}
async function inflate(bytes) { const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')); return new Uint8Array(await new Response(s).arrayBuffer()); }
OS.pngWithData = async function (pngBlob, text) {
  const png = new Uint8Array(await pngBlob.arrayBuffer());
  const { z, b } = await deflate(new TextEncoder().encode(text));
  const data = new Uint8Array(b.length + 1); data[0] = z ? 1 : 0; data.set(b, 1);
  const type = new TextEncoder().encode(CHUNK);
  const chunk = new Uint8Array(12 + data.length); const dv = new DataView(chunk.buffer);
  dv.setUint32(0, data.length); chunk.set(type, 4); chunk.set(data, 8);
  const crcIn = new Uint8Array(4 + data.length); crcIn.set(type, 0); crcIn.set(data, 4); dv.setUint32(8 + data.length, CRC(crcIn));
  const iend = png.length - 12; // IEND の前に入れる
  const out = new Uint8Array(png.length + chunk.length); out.set(png.subarray(0, iend), 0); out.set(chunk, iend); out.set(png.subarray(iend), iend + chunk.length);
  return new Blob([out], { type: 'image/png' });
};
OS.dataFromPng = async function (buf) {
  const u = new Uint8Array(buf); const dv = new DataView(buf);
  if (u.length < 8 || u[0] !== 0x89 || u[1] !== 0x50) return null;
  let p = 8;
  while (p + 12 <= u.length) {
    const len = dv.getUint32(p); const type = String.fromCharCode(u[p + 4], u[p + 5], u[p + 6], u[p + 7]);
    if (type === CHUNK) { const d = u.subarray(p + 8, p + 8 + len); const body = d[0] === 1 ? await inflate(d.subarray(1)) : d.subarray(1); return new TextDecoder().decode(body); }
    if (type === 'IEND') break; p += 12 + len;
  }
  return null;
};

OS.saveProjectFile = async function () {
  if (OS.S.xf) OS.commitXf();
  const data = await OS.serialize(true); const json = JSON.stringify(data);
  const name = `${safeName(OS.S.doc.name)}-${stamp()}`;
  if (OS.inFrame) {
    // 見本の絵（さいだい1024px）に作品データを入れたPNGにする
    const d = OS.S.doc; const s = Math.min(1, 1024 / Math.max(d.w, d.h)); const flat = OS.renderFlat({ bg: true });
    const pv = OS.util.mk(d.w * s, d.h * s); const x = pv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(flat, 0, 0, pv.width, pv.height);
    const b = await OS.pngWithData(await toBlob(pv), json);
    OS.download(b, name + '-さくひん.png', { project: true });
  } else OS.download(new Blob([json], { type: 'application/json' }), name + '.oekaki', { toast: '作品ファイルをほぞんしました（ダウンロード）' });
  OS.ev.emit('project:save');
};
OS.openProjectFile = function (file) {
  const r = new FileReader();
  r.onload = async () => {
    try {
      const buf = r.result; let text = await OS.dataFromPng(buf);
      if (text == null) {
        const u = new Uint8Array(buf); if (u[0] === 0x89 && u[1] === 0x50) { OS.toast('この画像は作品ファイルではありません（絵は「画像をとりこむ」で入れられます）'); return; }
        text = new TextDecoder().decode(u);
      }
      await OS.deserialize(JSON.parse(text)); OS.autosave.schedule(); UI.afterDocChange(); OS.toast('作品をひらきました'); OS.ev.emit('project:open');
    } catch (e) { console.warn(e); OS.toast('このファイルはひらけませんでした'); }
  };
  r.readAsArrayBuffer(file);
};
OS.exportPNG = async function (kind) {
  if (OS.S.xf) OS.commitXf();
  let cv;
  if (kind === 'clear') cv = OS.renderFlat({ bg: false });
  else if (kind === 'bg') cv = OS.renderFlat({ bg: true });
  else cv = OS.renderFlat({ bg: false, only: OS.S.curId });
  const b = await toBlob(cv);
  const suffix = kind === 'clear' ? 'とうめい' : kind === 'bg' ? 'はいけい' : 'レイヤー';
  OS.download(b, `${safeName(OS.S.doc.name)}-${suffix}-${stamp()}.png`, { toast: 'PNGをほぞんしました（ダウンロード）' });
  OS.ev.emit('export', kind);
};
