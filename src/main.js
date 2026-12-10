/* ===== main.js : はじまり ===== */
'use strict';
(async function main() {
  const S = OS.S;
  UI.loadSettings();
  const cv = $('#stage'); OS.screen.cv = cv; OS.screen.ctx = cv.getContext('2d');
  OS.newDoc(1920, 1080, { name: 'さくひん' });
  UI.buildTopbar(); UI.buildTools(); UI.buildRight(); UI.setCursor();
  OS.initInput(cv);
  OS.resizeScreen(); UI.layout();
  new ResizeObserver(() => { OS.resizeScreen(); }).observe($('#stagewrap'));
  let rt = null; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(UI.layout, 60); UI.layout(); });
  requestAnimationFrame(OS.loop);

  // 自動保存
  OS.ev.on('doc:changed', () => OS.autosave.schedule());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') OS.autosave.now(); });
  window.addEventListener('pagehide', () => OS.autosave.now());
  $('#fileProj').addEventListener('change', e => { const f = e.target.files[0]; if (f) OS.openProjectFile(f); e.target.value = ''; });
  OS.ev.on('doc:new', () => { UI.syncTop(); });

  const had = await OS.loadAutosave();
  UI.afterDocChange(); OS.fitView();
  if (!had) {
    OS.autosave.schedule();
    if (!OS.store.get('welcomed', false)) {
      OS.store.set('welcomed', true);
      UI.firstMode(() => UI.modal('ようこそ！', 'star', `<p>Oekaki-Studio（おえかきすたじお）へようこそ。<br>はじめてなら「つかいかた」のチュートリアルで、そうさをためしてみよう。</p>`, [{ label: 'あとで', act: UI.closeModal }, { label: 'あたらしくつくる', act: () => UI.openNew(false) }, { label: 'チュートリアル', pri: true, act: () => UI.openHelp() }]));
    }
  }
  OS.ready = true; OS.ev.emit('ready');
})();
window.OS = OS;
