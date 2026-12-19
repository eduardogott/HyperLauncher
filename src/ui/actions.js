// Opening things: apps, games, folders and quick commands; showing and hiding the launcher.
(() => {
  const H = window.HL;
  const { els, state, t, B } = H;

  H.activate = (a) => (H.isQuick(a) ? H.runQuick(a) : H.isFolder(a) ? H.openFolder(a) : H.launch(a));

  H.launch = async (a, admin = false) => {
    if (H.isFolder(a)) return H.openFolder(a);
    H.closeCtx();
    // Already open: bring its window forward instead of starting a second copy.
    if (!admin && state.running.has(a.id) && (await B.focusApp(a.id).catch(() => false))) {
      H.hide();
      return;
    }
    try {
      await B.launch(a, admin);
    } catch (e) {
      H.toast(I18n.error(e));
      return;
    }
    a.lastLaunched = Date.now();
    H.save();
    H.toast(t('launching', { name: a.name }));
    H.hide(t('launched', { name: a.name }));
  };

  H.runQuick = async (q) => {
    if (q.quick === 'calc') {
      await navigator.clipboard.writeText(q.value).catch(() => {});
      H.toast(t('copied', { v: q.value }));
      return;
    }
    if (q.quick === 'web') {
      B.launch({ target: Quick.webUrl(H.config.webEngine, state.query) }).catch((e) => H.toast(I18n.error(e)));
      H.hide();
      return;
    }
    if (q.quick === 'settings') return H.openSettings();
    if (q.quick === 'stats') return H.openStats();
    if (q.quick === 'winset') {
      B.launch({ target: q.uri }).catch((e) => H.toast(I18n.error(e)));
      H.hide();
      return;
    }
    const go = () => {
      H.hide();
      B.systemAction(q.quick).catch((e) => H.toast(I18n.error(e)));
    };
    if (!Quick.needsConfirm(q.quick)) return go();
    H.confirm(t('confirm.' + q.quick), t('cmd.' + q.quick), go);
  };

  H.hide = (title = t('hiddenTitle')) => {
    if (!state.open) return;
    state.open = false;
    H.closeCtx();
    H.closeModal();
    H.closeFolder();
    H.osk.close();
    H.closePanel && H.closePanel();
    els.search.blur();
    if (B.native) {
      B.hide();
    } else {
      els.hintTitle.textContent = title;
      els.launcher.classList.add('hidden');
    }
  };

  H.onShown = () => {
    state.open = true;
    state.shownAt = performance.now();
    H.closeCtx();
    state.query = '';
    els.search.value = '';
    els.launcher.classList.remove('hidden', 'enter');
    void els.launcher.offsetWidth;
    els.launcher.classList.add('enter');
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    H.renderTabs();
    H.render();
    H.refreshMonitor();
    H.checkMissingSoon();
    requestAnimationFrame(() => {
      H.updateTabState();
      if (H.currentMode() === 'carousel') H.layoutCarousel();
    });
  };

  H.$('#pinnedBtn').addEventListener('click', () => (state.open ? H.hide() : B._show && B._show()));

  // Clicking empty space does nothing (it used to close, which also happened when a click was
  // only meant to close a menu); the ✕ in the corner, Esc or B closes.
  H.$('#closeBtn').addEventListener('click', () => H.hide());
})();
