/* ===== tutorial.js : 章立ての「やってみる型」チュートリアル ===== */
'use strict';
(function () {
  const T = OS.tut = { active: null };
  // れんしゅう用の下絵
  const sketch = {
    lines(L) { const c = L.ctx; c.strokeStyle = '#3d8bfd'; c.lineWidth = 18; c.lineCap = 'round'; c.beginPath(); c.moveTo(200, 300); c.bezierCurveTo(400, 150, 650, 450, 880, 280); c.stroke(); c.strokeStyle = '#ff6fb5'; c.beginPath(); c.moveTo(220, 700); c.bezierCurveTo(420, 560, 650, 860, 860, 690); c.stroke(); },
    outlines(L) { const c = L.ctx; c.strokeStyle = '#222'; c.lineWidth = 10; c.beginPath(); c.arc(330, 540, 200, 0, Math.PI * 2); c.stroke(); c.strokeRect(600, 360, 320, 360); },
    colors(L) { const c = L.ctx;[['#e5484d', 250], ['#ffd23f', 540], ['#3ccf6e', 830]].forEach(([col, x]) => { c.fillStyle = col; c.beginPath(); c.arc(x, 540, 120, 0, Math.PI * 2); c.fill(); }); },
    ball(L) { const c = L.ctx; c.fillStyle = '#ffb347'; c.beginPath(); c.arc(540, 540, 300, 0, Math.PI * 2); c.fill(); },
    star(L) { const c = L.ctx; c.fillStyle = '#6c5ce7'; c.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 90 : 220, a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(360 + Math.cos(a) * r, 520 + Math.sin(a) * r); } c.closePath(); c.fill(); }
  };
  const tool = t => `#tools [data-tool="${t}"]`;
  const tab = id => `#tabs button[data-id="${id}"]`;
  const ensureTab = id => { if (innerWidth <= 900) $('#rightbar').classList.add('open'); if (UI.tab !== id) UI.showTab(id); };
  const ev = (name, chk) => ({ name, chk });
  // 履歴に残る形で下絵をかく
  const histDraw = (fn) => { const L = OS.cur(); OS.beginPx(L); fn(L); OS.endPx(L, { x: 0, y: 0, w: OS.S.doc.w, h: OS.S.doc.h }); };

  T.CHAPTERS = [
    { id: 'c1', title: '線をかく', steps: [
      { tx: '左の「ペン」をえらんでみよう。', target: tool('pen'), setup: () => OS.setTool('eraser'), wait: ev('tool', t => t === 'pen') },
      { tx: 'まん中のキャンバスに、すきな線をかいてみよう。', target: '#stagewrap', wait: ev('stroke:end') },
      { tx: '左下の「ふとさ」を動かして、ペンを太くしてみよう。', target: '#qSize', wait: ev('toolset:quick') },
      { tx: 'もう一度かいてみよう。太さがかわったね。', target: '#stagewrap', wait: ev('stroke:end') }
    ] },
    { id: 'c2', title: 'けす・もどす', setup: () => sketch.lines(OS.cur()), steps: [
      { tx: '「けしゴム」をえらぼう。', target: tool('eraser'), setup: () => OS.setTool('pen'), wait: ev('tool', t => t === 'eraser') },
      { tx: '線の上をこすって、けしてみよう。', target: '#stagewrap', wait: ev('stroke:end', d => d.tool === 'eraser') },
      { tx: 'まちがえたら、上の「もどす」。けしたところが元にもどるよ。', target: '#bUndo', wait: ev('undo') },
      { tx: '「すすむ」をおすと、もどしたことをやりなおせるよ。', target: '#bRedo', wait: ev('redo') }
    ] },
    { id: 'c3', title: '色をえらぶ', setup: () => sketch.colors(OS.cur()), steps: [
      { tx: '右の「いろ」タブをひらこう。', target: tab('color'), setup: () => { if (innerWidth <= 900) $('#rightbar').classList.add('open'); UI.showTab('layer'); }, wait: ev('tab', t => t === 'color') },
      { tx: 'カラーチャートで色をえらぼう。外のわで「色あい」、中の四角で「あかるさ・あざやかさ」がかわるよ。', target: '#chartCv', setup: () => { ensureTab('color'); UI.colSub = 'chart'; UI.buildColorPage(); }, wait: ev('color:commit') },
      { tx: '「スポイト」をえらぼう。', target: tool('picker'), wait: ev('tool', t => t === 'picker') },
      { tx: 'キャンバスの まるをタップしてみよう。その色がとれるよ。', target: '#stagewrap', wait: ev('pick') }
    ] },
    { id: 'c4', title: 'ぬる', setup: () => sketch.outlines(OS.cur()), steps: [
      { tx: '「バケツ」をえらぼう。', target: tool('fill'), setup: () => OS.setTool('pen'), wait: ev('tool', t => t === 'fill') },
      { tx: 'まるの中をタップして、ぬってみよう。', target: '#stagewrap', wait: ev('fill') },
      { tx: '四角の中もぬってみよう。色をかえてからでもいいよ。', target: '#stagewrap', wait: ev('fill') },
      { tx: '右の「ブラシ」タブで、バケツのせってい（どこまでぬるか）をかえられるよ。ひらいてみよう。', target: tab('brush'), setup: () => { if (innerWidth <= 900) $('#rightbar').classList.add('open'); }, wait: ev('tab', t => t === 'brush') }
    ] },
    { id: 'c5', title: 'レイヤー', setup: () => sketch.ball(OS.cur()), steps: [
      { tx: 'レイヤーは「すきとおった紙」。かさねて絵をつくるよ。右の「レイヤー」タブをひらこう。', target: tab('layer'), setup: () => { if (innerWidth <= 900) $('#rightbar').classList.add('open'); UI.showTab('color'); }, wait: ev('tab', t => t === 'layer') },
      { tx: '「ついか」で、あたらしいレイヤーをつくろう。', target: '#lAdd', setup: () => ensureTab('layer'), wait: ev('layer:add') },
      { tx: 'あたらしいレイヤーに、ペンでかいてみよう。下のオレンジの まるは よごれないよ。', target: '#stagewrap', setup: () => { if (!OS.BRUSHLIKE.includes(OS.S.tool) || OS.S.tool === 'eraser' || OS.S.tool === 'blur') OS.setTool('pen'); }, wait: ev('stroke:end') },
      { tx: '目のマークをおすと、レイヤーをかくせるよ。', target: '#llist .lrow.on .eye', setup: () => ensureTab('layer'), wait: ev('layer:eye') },
      { tx: 'もう一度おして、見えるようにもどそう。', target: '#llist .lrow.on .eye', wait: ev('layer:eye', () => OS.cur().visible) },
      { tx: '「せってい」をひらこう。', target: '#lSet', setup: () => { ensureTab('layer'); if (UI.lsettings) { UI.lsettings = false; UI.buildLayerPage(); } }, wait: ev('layer:settings') },
      { tx: '「ふとうめいど」を動かすと、レイヤーがうすくなるよ。', target: '#lsOp', wait: ev('layer:prop', d => d.k === 'opacity') }
    ] },
    { id: 'c6', title: 'クリッピングと乗算', pro: true, setup: () => { sketch.ball(OS.cur()); OS.addLayer(); OS.hist.clear(); UI.renderLayers(); }, steps: [
      { tx: 'いま、オレンジの まるの上に あたらしいレイヤーがあるよ。「せってい」をひらこう。', target: '#lSet', setup: () => { ensureTab('layer'); if (UI.lsettings) { UI.lsettings = false; UI.buildLayerPage(); } }, wait: ev('layer:settings') },
      { tx: '「クリッピング」をオンにしよう。下のレイヤーの形からはみださなくなるよ。', target: '#lsClip', wait: ev('layer:prop', d => d.k === 'clip' && d.v) },
      { tx: 'ペンで、まるから はみ出すように かいてみよう。はみ出さないね！', target: '#stagewrap', setup: () => { OS.setTool('pen'); OS.TOOLS.pen.size = Math.max(OS.TOOLS.pen.size, 40); OS.setColor('#3d8bfd'); OS.ev.emit('toolset'); }, wait: ev('stroke:end') },
      { tx: 'ごうせいモードを「じょうざん」にしよう。下の色とまざって、かげのようになるよ。', target: '#lsBlend [data-b="multiply"]', setup: () => { ensureTab('layer'); if (!UI.lsettings) { UI.lsettings = true; UI.buildLayerPage(); } }, wait: ev('layer:prop', d => d.k === 'blend' && d.v === 'multiply') },
      { tx: 'かげは「じょうざん」、光は「スクリーン」や「かさん」がべんり。おぼえておこう。', target: null, next: true }
    ] },
    { id: 'c7', title: '選択範囲と変形', pro: true, setup: () => sketch.star(OS.cur()), steps: [
      { tx: '「なげなわ」をえらぼう。', target: tool('lasso'), setup: () => OS.setTool('pen'), wait: ev('tool', t => t === 'lasso') },
      { tx: 'むらさきの ほしを、ぐるっと かこもう。', target: '#stagewrap', wait: ev('select:make') },
      { tx: '下の「へんけい」をおそう。', target: '#cxMove', wait: ev('xf:start') },
      { tx: 'ドラッグで動かす、かどで大きさ、オレンジの まるで回転。できたら「かくてい」。', target: '#xfOk', wait: ev('xf:commit') }
    ] },
    { id: 'c8', title: 'ジェスチャーとショートカット', setup: () => histDraw(L => sketch.lines(L)), steps: [
      { tx: 'キーボードの Ctrl＋Z で「もどす」ができるよ。やってみよう。（タッチなら2本ゆびでタップ）', target: null, wait: ev('undo') },
      { tx: 'Ctrl＋Y で「すすむ」。（タッチなら3本ゆびでタップ）', target: null, wait: ev('redo') },
      { tx: 'キーで道具をかえられるよ。B＝ペン、E＝けしゴム、G＝バケツ、I＝スポイト。どれかおしてみよう。', target: null, wait: ev('key:tool') },
      { tx: 'トラックパッドの2本ゆびスライドで画面を動かす、ピンチでズーム。（タッチなら2本ゆびで）動かしてみよう。', target: '#stagewrap', wait: ev('view:change') },
      { tx: '上の「はんてん」をおすと、絵を左右はんてんして見られるよ。形のくるいがわかるよ。', target: '#bFlip', wait: ev('view:flip', v => v) },
      { tx: 'もう一度おして もとにもどそう。（H キーでもできるよ）', target: '#bFlip', wait: ev('view:flip', v => !v) }
    ] },
    { id: 'c9', title: '保存と書き出し', steps: [
      { tx: '左上の「メニュー」をひらこう。', target: '#bMenu', wait: ev('menu:open') },
      { tx: '「PNGでかきだす」をおそう。', target: '#mExport', wait: ev('export:open') },
      { tx: '「とうめいPNG」は、はいけいなしの絵。スライドの そざいに ぴったり。おしてみよう。（れんしゅうなので ほぞんはしません）', target: '#ex_clear', wait: ev('export') },
      { tx: 'レイヤーのまま のこしたいときは「作品ファイルにほぞん」。あとで「作品ファイルをひらく」で つづきがかけるよ。', target: null, next: true }
    ] }
  ];

  const cleared = () => OS.store.get('tut', {});
  const setCleared = id => { const c = cleared(); c[id] = true; OS.store.set('tut', c); };

  /* ---- 開始と終了 ---- */
  T.start = function (idx) {
    const ch = T.CHAPTERS[idx]; if (!ch) return;
    if (T.active) T.end(false, true); // れんしゅう中に別の章をはじめても、もとの絵にもどれるように
    UI.closeModal(); UI.closePop();
    if (OS.S.xf) OS.commitXf(); if (OS.polyDraft) OS.polyCancel();
    const S = OS.S;
    T.saved = { doc: S.doc, curId: S.curId, comp: OS.comp, buf: OS.buf, backup: OS.backup, hist: OS.hist.getState(), view: { ...OS.view }, tool: S.tool, color: S.color, sel: S.sel, ruler: { ...S.ruler, line: S.ruler.line ? { ...S.ruler.line } : null }, tools: JSON.parse(JSON.stringify(OS.TOOLS)), tab: UI.tab, lsettings: UI.lsettings, ref: !$('#refwin').hidden, palm: S.palmReject, rightOpen: $('#rightbar').classList.contains('open') };
    S.tutorial = true; S.forcePro = !!ch.pro;
    OS.newDoc(1080, 1080, { name: 'れんしゅう' }); S.ruler.type = 'none'; S.palmReject = T.saved.palm; OS.view.flip = false;
    $('#refwin').hidden = true;
    UI.lsettings = false; UI.refreshMode(); OS.fitView(); UI.afterDocChange();
    OS.hist.clear(); if (ch.setup) ch.setup(); OS.dirtyAll(); UI.renderLayers();
    T.active = { idx, ch, step: -1 }; $('#tut').hidden = false;
    T.off = OS.ev.on('*', T.onEvent);
    T.go(0);
    window.addEventListener('resize', T.place);
  };
  T.end = function (completed, quiet) {
    const a = T.active; if (!a) return;
    if (T.off) T.off(); T.off = null; clearTimeout(T.timer);
    if (OS.S.xf) OS.cancelXf(); if (OS.polyDraft) OS.polyCancel(); OS.S.stroke = null; OS.pickPanel = false;
    UI.closeModal(); UI.closePop();
    const s = T.saved, S = OS.S;
    S.doc = s.doc; S.curId = s.curId; OS.comp = s.comp; OS.compCtx = s.comp.getContext('2d'); OS.buf = s.buf; OS.bufCtx = s.buf.getContext('2d'); OS.backup = s.backup; OS.backupCtx = s.backup.getContext('2d');
    OS.hist.setState(s.hist); Object.assign(OS.view, s.view); S.tool = s.tool; S.sel = s.sel; Object.assign(S.ruler, s.ruler);
    Object.keys(s.tools).forEach(k => Object.assign(OS.TOOLS[k], s.tools[k])); S.palmReject = s.palm;
    S.tutorial = false; S.forcePro = false; OS.setColor(s.color, { noRecent: true });
    $('#refwin').hidden = !s.ref; $('#rightbar').classList.toggle('open', s.rightOpen);
    UI.tab = s.tab; UI.lsettings = false;
    T.active = null; $('#tut').hidden = true; $('#tut').innerHTML = ''; window.removeEventListener('resize', T.place);
    UI.refreshMode(); UI.afterDocChange(); OS.dirtyAll(); OS.needScreen = true; UI.saveSettings();
    if (completed) { setCleared(a.ch.id); UI.openHelp(); OS.toast('「' + a.ch.title + '」クリア！'); }
    else if (!quiet) OS.toast('チュートリアルをやめました。もとの絵にもどります');
    OS.ev.emit('tut:end', { id: a.ch.id, completed });
  };
  T.go = function (i) {
    const a = T.active; if (!a) return; clearTimeout(T.timer);
    if (i >= a.ch.steps.length) { T.end(true); return; }
    a.step = Math.max(0, i); const st = a.ch.steps[a.step]; a.waiting = true;
    if (st.setup) { try { st.setup(); } catch (e) { console.error(e); } }
    T.render(); OS.ev.emit('tut:step', { ch: a.ch.id, step: a.step });
  };
  T.onEvent = function (name, data) {
    const a = T.active; if (!a || !a.waiting) return; if (name.startsWith('tut:')) return;
    const st = a.ch.steps[a.step]; if (!st.wait || st.wait.name !== name) return;
    let ok = true; try { ok = st.wait.chk ? st.wait.chk(data) : true; } catch (_) { ok = false; }
    if (!ok) return;
    a.waiting = false; T.celebrate(); T.timer = setTimeout(() => T.go(a.step + 1), 750);
  };
  T.celebrate = function () { const d = el(`<div class="done">できた！</div>`); $('#tut').appendChild(d); setTimeout(() => d.remove(), 720); };
  T.render = function () {
    const a = T.active, st = a.ch.steps[a.step]; const box = $('#tut'); box.innerHTML = '';
    box.appendChild(el(`<div class="ring" id="tutRing"></div>`));
    const b = el(`<div class="bub glass" id="tutBub"><div class="ch"><span>${esc(a.ch.title)}</span><span>${a.step + 1} / ${a.ch.steps.length}</span></div><div class="tx">${esc(st.tx)}</div><div class="row"><button class="btn" id="tutBack">${OS.icon('left')}もどる</button><button class="btn" id="tutSkip">${st.next ? 'つぎへ' : 'とばす'}${OS.icon('right')}</button><button class="btn" id="tutQuit">${OS.icon('close')}やめる</button></div></div>`);
    if (st.next) $('#tutSkip', b).classList.add('pri');
    box.appendChild(b);
    $('#tutBack', b).disabled = a.step === 0;
    $('#tutBack', b).addEventListener('click', () => T.go(a.step - 1));
    $('#tutSkip', b).addEventListener('click', () => T.go(a.step + 1));
    $('#tutQuit', b).addEventListener('click', () => T.end(false));
    T.place();
  };
  T.target = function () {
    const a = T.active; if (!a) return null; const st = a.ch.steps[a.step]; if (!st || !st.target) return null;
    const e = $(st.target); if (!e) return null; const r = e.getBoundingClientRect(); if (r.width === 0 && r.height === 0) return null; return r;
  };
  T.place = function () {
    const a = T.active; if (!a) return; const ring = $('#tutRing'), bub = $('#tutBub'); if (!ring || !bub) return;
    const r = T.target(); const W = innerWidth, H = innerHeight, bw = Math.min(300, W - 16), bh = bub.offsetHeight; bub.style.width = bw + 'px';
    if (!r) { ring.style.display = 'none'; bub.style.left = (W - bw) / 2 + 'px'; bub.style.top = Math.max(8, H * 0.18) + 'px'; return; }
    ring.style.display = ''; const pad = 4;
    const big = r.width > W * 0.5 && r.height > H * 0.5; // キャンバスなど大きなもの
    ring.style.left = (r.left - pad) + 'px'; ring.style.top = (r.top - pad) + 'px'; ring.style.width = (r.width + pad * 2) + 'px'; ring.style.height = (r.height + pad * 2) + 'px';
    ring.style.boxShadow = big ? '0 0 0 4px #ff7f50' : '';
    let x, y;
    const ov = (ax, ay) => { const ix = Math.max(0, Math.min(ax + bw, r.right + pad) - Math.max(ax, r.left - pad)), iy = Math.max(0, Math.min(ay + bh, r.bottom + pad) - Math.max(ay, r.top - pad)); return ix * iy; };
    if (big) {
      // キャンバスのときは、かくじゃまにならないように右下（パネルの上）か、左下におく
      const rb = $('#rightbar').getBoundingClientRect();
      if (W > 900 && rb.width > 0) { x = rb.left + (rb.width - bw) / 2; y = rb.bottom - bh - 8; }
      else { x = r.left + 8; y = r.bottom - bh - 8; }
    } else {
      const cx = r.left + r.width / 2 - bw / 2, cy = r.top + r.height / 2 - bh / 2;
      const cands = [[r.right + 12, cy], [r.left - bw - 12, cy], [cx, r.bottom + 12], [cx, r.top - bh - 12], [r.right + 12, r.bottom - bh], [r.left - bw - 12, r.top], [8, H - bh - 8], [W - bw - 8, H - bh - 8], [W - bw - 8, 8], [8, 8]]
        .map(([a, b]) => [OS.util.clamp(a, 8, W - bw - 8), OS.util.clamp(b, 8, H - bh - 8)]);
      cands.sort((p1, p2) => ov(p1[0], p1[1]) - ov(p2[0], p2[1]));
      [x, y] = cands[0];
    }
    bub.style.left = OS.util.clamp(x, 8, W - bw - 8) + 'px'; bub.style.top = OS.util.clamp(y, 8, H - bh - 8) + 'px';
  };
  setInterval(() => { if (T.active) T.place(); }, 400);

  /* ---- つかいかた画面 ---- */
  UI.helpPage = 'ch';
  UI.openHelp = function () {
    const body = el(`<div style="display:flex;flex-direction:column;gap:10px"></div>`);
    body.appendChild(UI.seg([{ id: 'ch', label: 'チュートリアル', icon: 'play' }, { id: 'keys', label: 'そうさのまとめ', icon: 'info' }], UI.helpPage, v => { UI.helpPage = v; UI.openHelp(); }));
    if (UI.helpPage === 'ch') {
      const g = el(`<div class="chlist"></div>`); const c = cleared();
      T.CHAPTERS.forEach((ch, i) => {
        const b = el(`<button class="chap" id="tch_${ch.id}"><span class="n">${i + 1}しょう</span><span class="t">${esc(ch.title)}</span>${ch.pro ? '<span class="pro">プロモードの機能</span>' : ''}${c[ch.id] ? `<span class="clr">${OS.icon('check')}</span>` : ''}</button>`);
        b.addEventListener('click', () => T.start(i)); g.appendChild(b);
      });
      body.appendChild(g);
      body.appendChild(el(`<p>れんしゅう用のキャンバスでためします。いまの絵は そのまま のこります。</p>`));
    } else {
      const pages = [
        [['2本ゆびでタップ', 'もどす'], ['3本ゆびでタップ', 'すすむ'], ['2本ゆびでひろげる・ちぢめる', 'ズーム'], ['2本ゆびでまわす', '回転'], ['長おし', 'スポイト（色をとる）'], ['ゆびOFF', 'ペンとトラックパッドだけでかく']],
        [['Ctrl＋Z', 'もどす'], ['Ctrl＋Y', 'すすむ'], ['B / E / G / I', 'ペン・けしゴム・バケツ・スポイト'], ['U / L / M / V', 'ずけい・なげなわ・しかく・いどう'], ['[ と ]', 'ふとさをかえる'], ['H', '左右はんてん表示']],
        [['スペース＋ドラッグ', '画面をうごかす'], ['R＋ドラッグ', '画面を回転'], ['Ctrl＋A / Ctrl＋D', 'ぜんぶえらぶ・かいじょ'], ['Ctrl＋C / Ctrl＋V', 'コピー・はりつけ'], ['Ctrl＋S', '作品ファイルにほぞん'], ['Ctrl＋0', 'ぜんたいを見る']]
      ];
      UI.kpage = OS.util.clamp(UI.kpage || 0, 0, pages.length - 1);
      const box = el(`<div class="box" style="display:flex;flex-direction:column;gap:6px"></div>`);
      pages[UI.kpage].forEach(([k, v]) => box.appendChild(el(`<div class="row" style="height:36px;justify-content:space-between;font-size:13px"><b>${esc(k)}</b><span style="color:var(--sub)">${esc(v)}</span></div>`)));
      body.appendChild(box);
      const pg = el(`<div class="pager"><button class="btn ib" id="kpPrev">${OS.icon('left')}</button><span class="pg">${UI.kpage + 1} / ${pages.length}</span><button class="btn ib" id="kpNext">${OS.icon('right')}</button></div>`);
      $('#kpPrev', pg).disabled = UI.kpage === 0; $('#kpNext', pg).disabled = UI.kpage === pages.length - 1;
      $('#kpPrev', pg).addEventListener('click', () => { UI.kpage--; UI.openHelp(); }); $('#kpNext', pg).addEventListener('click', () => { UI.kpage++; UI.openHelp(); });
      body.appendChild(pg);
    }
    UI.modal('つかいかた', 'help', body, null, { width: 620 });
  };
})();
