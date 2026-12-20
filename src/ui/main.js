// Starts the launcher once every ui/ module has loaded.
(async () => {
  const H = window.HL;
  const { state, t, B } = H;
  if (B.native) document.body.classList.add('native');

  // Errors in the page go to the log file too (Settings → Diagnostics).
  const report = (msg) => B.logPage('error', String(msg).slice(0, 2000)).catch(() => {});
  window.addEventListener('error', (e) => report(`${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`));
  window.addEventListener('unhandledrejection', (e) => report(e.reason && (e.reason.stack || e.reason)));

  const loaded = await B.loadConfig().catch(() => null);
  I18n.setSystem(await B.systemLocale().catch(() => null));
  I18n.set(loaded && loaded.language);
  H.config = H.normalize(loaded);
  H.tidyFolders();
  state.tab = H.config.tabs[0].id;
  state.hotkey = await B.getHotkey().catch(() => state.hotkey);
  B.setTrayLanguage(I18n.lang).catch(() => {});
  B.setGamepadOpen(H.config.gamepadOpen).catch(() => {});
  B.setMonitorChoice(H.config.monitor).catch(() => {});
  H.applyLook();
  await H.refreshMonitor();
  H.renderTabs();
  H.render();
  H.drawNotices();
  B.onShown(() => { H.onShown(); H.statusShown(); });
  B.onHidden(() => {
    // Hidden some other way (Alt+F4, the controller): stop what plays in the page.
    if (state.open) H.hide();
    H.closePanel();
  });
  H.startStatus();
  // Send to: keep the menu entry pointing at this program, and add what was sent before it started.
  B.setSendTo(H.config.sendTo !== false).catch(() => {});
  B.takeSentFiles().then((paths) => paths.length && H.addSentPaths(paths)).catch(() => {});
  B.onFocusChanged((focused) => {
    // Behave like a menu: clicking another window or Alt+Tab closes it.
    if (!focused && state.open && !state.busy && performance.now() - state.shownAt > 400) H.hide();
  });
  B.onGamepad((btn) => {
    if (!state.open) return;
    H.setInput('pad');
    H.handlePad(btn);
  });
  B.onGamepadKind((kind) => {
    state.padKind = kind;
    H.renderHints();
  });
  if (!loaded) H.save();
  B.getVersion().then((v) => { state.version = v; H.$('.brand').title = `HyperLauncher ${v}`; }).catch(() => {});
  if (!state.hotkey.ok) H.toast(t('hkStartupTaken', { key: H.prettyKey(state.hotkey.hotkey) }));

  H.syncWatch();
  setTimeout(() => H.checkMissingSoon(true), 4000);
  if (B.native) {
    const update = () => H.config.autoUpdate && H.checkUpdate().catch(() => {});
    setTimeout(update, 8000);
    setInterval(update, 6 * 3600 * 1000);
    setTimeout(H.scanNewGames, 20000);
    setInterval(H.scanNewGames, 6 * 3600 * 1000);
  }
  document.fonts && document.fonts.ready.then(H.updateTabState);
})();
