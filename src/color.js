/* ===== color.js : 色の計算とカラーチャート（色相リング＋四角） ===== */
'use strict';
OS.color = {
  hexToRgb(h) { h = (h || '#000').replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; },
  rgbToHex(r, g, b) { return '#' + [r, g, b].map(v => OS.util.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''); },
  withAlpha(h, a) { const [r, g, b] = OS.color.hexToRgb(h); return `rgba(${r},${g},${b},${a})`; },
  rgbToHsv(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? d / mx : 0, mx]; },
  hsvToRgb(h, s, v) { h = ((h % 360) + 360) % 360; const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c; let r, g, b; if (h < 60) [r, g, b] = [c, x, 0]; else if (h < 120) [r, g, b] = [x, c, 0]; else if (h < 180) [r, g, b] = [0, c, x]; else if (h < 240) [r, g, b] = [0, x, c]; else if (h < 300) [r, g, b] = [x, 0, c]; else [r, g, b] = [c, 0, x]; return [(r + m) * 255, (g + m) * 255, (b + m) * 255]; },
  valid: h => /^#?[0-9a-fA-F]{6}$/.test(h) || /^#?[0-9a-fA-F]{3}$/.test(h),
  norm(h) { h = h.trim(); if (h[0] !== '#') h = '#' + h; if (h.length === 4) h = '#' + h.slice(1).split('').map(c => c + c).join(''); return h.toLowerCase(); }
};
OS.hsv = [0, 0, 0.13]; // 今の色（色相を保つために HSV でも持つ）
OS.setColor = function (hex, opt = {}) {
  hex = OS.color.norm(hex); const S = OS.S; const changed = hex !== S.color;
  S.color = hex;
  if (!opt.keepHsv) { const [r, g, b] = OS.color.hexToRgb(hex); const hsv = OS.color.rgbToHsv(r, g, b); if (hsv[1] === 0 || hsv[2] === 0) hsv[0] = OS.hsv[0]; if (hsv[2] === 0) hsv[1] = OS.hsv[1]; OS.hsv = hsv; }
  if (!opt.noRecent) OS.pushRecent(hex);
  OS.ev.emit('color', hex);
  if (changed) OS.ev.emit('color:change', hex);
  OS.needScreen = true;
};
OS.recent = [];
OS.pushRecent = function (hex) {
  OS.recent = [hex].concat(OS.recent.filter(c => c !== hex)).slice(0, 12); OS.ev.emit('recent');
};

// カラーチャート部品
OS.ColorChart = function (cv) {
  const ctx = cv.getContext('2d'); let size = 0, dpr = 1; let drag = null;
  let ringImg = null;
  function geom() { const R = size / 2, rw = Math.max(14, size * 0.1); const ri = R - rw - 4; const sq = ri * Math.SQRT2 * 0.96; return { R, rw, ri, sq, c: size / 2 }; }
  function buildRing() {
    const g = geom(); const S = Math.round(size * dpr); const img = ctx.createImageData(S, S); const d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x / dpr - g.c, dy = y / dpr - g.c; const r = Math.hypot(dx, dy);
      if (r > g.R - g.rw && r < g.R) {
        const h = (Math.atan2(dy, dx) * 180 / Math.PI + 90 + 360) % 360; const [cr, cg, cb] = OS.color.hsvToRgb(h, 1, 1);
        const aa = Math.min(1, (r - (g.R - g.rw)) * dpr, (g.R - r) * dpr); const p = (y * S + x) * 4; d[p] = cr; d[p + 1] = cg; d[p + 2] = cb; d[p + 3] = aa * 255;
      }
    }
    ringImg = img;
  }
  function draw() {
    if (!size) return;
    const g = geom(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    if (ringImg) ctx.putImageData(ringImg, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const [h, s, v] = OS.hsv; const x0 = g.c - g.sq / 2, y0 = g.c - g.sq / 2;
    const base = OS.color.hsvToRgb(h, 1, 1); ctx.fillStyle = `rgb(${base.map(Math.round).join(',')})`; ctx.fillRect(x0, y0, g.sq, g.sq);
    let gr = ctx.createLinearGradient(x0, 0, x0 + g.sq, 0); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillRect(x0, y0, g.sq, g.sq);
    gr = ctx.createLinearGradient(0, y0, 0, y0 + g.sq); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, '#000'); ctx.fillStyle = gr; ctx.fillRect(x0, y0, g.sq, g.sq);
    // つまみ
    const a = (h - 90) * Math.PI / 180, rm = g.R - g.rw / 2;
    knob(g.c + Math.cos(a) * rm, g.c + Math.sin(a) * rm, g.rw / 2 + 2, OS.color.rgbToHex(...base));
    knob(x0 + s * g.sq, y0 + (1 - v) * g.sq, 9, OS.S.color);
  }
  function knob(x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.arc(x, y, r + 1.5, 0, 7); ctx.stroke(); }
  function pick(e, start) {
    const b = cv.getBoundingClientRect(); const x = e.clientX - b.left, y = e.clientY - b.top; const g = geom();
    const dx = x - g.c, dy = y - g.c, r = Math.hypot(dx, dy);
    if (start) { if (r > g.R - g.rw - 6 && r <= g.R + 6) drag = 'ring'; else if (Math.abs(dx) <= g.sq / 2 + 8 && Math.abs(dy) <= g.sq / 2 + 8) drag = 'sq'; else drag = null; }
    if (drag === 'ring') { OS.hsv[0] = (Math.atan2(dy, dx) * 180 / Math.PI + 90 + 360) % 360; }
    else if (drag === 'sq') { OS.hsv[1] = OS.util.clamp((dx + g.sq / 2) / g.sq, 0, 1); OS.hsv[2] = OS.util.clamp(1 - (dy + g.sq / 2) / g.sq, 0, 1); }
    else return;
    OS.setColor(OS.color.rgbToHex(...OS.color.hsvToRgb(...OS.hsv)), { keepHsv: true, noRecent: true });
  }
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pick(e, true); e.preventDefault(); });
  cv.addEventListener('pointermove', e => { if (drag && e.buttons) pick(e, false); });
  const up = () => { if (drag) { drag = null; OS.pushRecent(OS.S.color); OS.ev.emit('color:commit'); } };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  return {
    resize(px) { size = px; dpr = Math.min(window.devicePixelRatio || 1, 2); cv.width = Math.round(px * dpr); cv.height = Math.round(px * dpr); cv.style.width = px + 'px'; cv.style.height = px + 'px'; buildRing(); draw(); },
    draw
  };
};
