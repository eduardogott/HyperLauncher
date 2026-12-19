// Importing games and apps, finding new games on their own, and items that are gone.
(() => {
  const H = window.HL;
  const { state, t, esc, B } = H;

  const storeName = (which, label) => label || (which === 'games' ? t('allStores') : which === 'start' ? t('startMenu') : H.STORE_NAMES[which]);

  /** Every installed game from every store, without repeats. Stores that fail are skipped. */
  async function allGames() {
    const results = await Promise.allSettled(H.GAME_STORES.map((s) => B.importStore(s)));
    const seen = new Set();
    return results
      .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
      .filter((g) => !seen.has(g.key) && seen.add(g.key))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }

  /**
   * which: 'games' (all stores), a store id, 'start' (Start menu), or 'new' with `found`
   * already known (the "new games" button).
   */
  H.openImport = async (which, found = null, label = null) => {
    const isStart = which === 'start';
    const title = `<h2>${esc(which === 'new' ? t('newGamesTitle') : t('importTitle', { store: storeName(which, label) }))}</h2>`;
    let cancelled = false;
    const m = H.openModal(`${title}<p class="note">${esc(t(isStart ? 'lookingStart' : 'looking'))}</p>`, { onClose: () => (cancelled = true) });
    const closeBtn = `<div class="footer"><button class="pill" data-a="close">${esc(t('close'))}</button></div>`;
    const fail = (html) => {
      m.innerHTML = `${title}${html}${closeBtn}`;
      m.querySelector('[data-a="close"]').addEventListener('click', H.closeModal);
    };
    let list;
    try {
      list = found || (which === 'games' ? await allGames() : await B.importStore(which));
    } catch (e) {
      if (!cancelled) fail(`<p class="note bad">${esc(I18n.error(e))}</p>`);
      return;
    }
    if (cancelled) return;
    if (!list.length) return fail(`<p>${esc(t(which === 'emu' ? 'noneRoms' : 'noneFound', { store: storeName(which, label) }))}</p>`);

    const keys = new Set(H.config.apps.map((a) => a.key));
    const defaultTab = isStart ? H.config.tabs.find((x) => x.id !== H.gamesTab().id) || H.homeTab() : H.gamesTab();
    const showSource = which === 'games' || which === 'new' || which === 'emu';
    m.className = 'modal wide';
    m.innerHTML = `${title}
      <div class="row"><span class="note grow" data-el="count">${esc(t(which === 'emu' ? 'foundRoms' : 'found', { n: list.length }))}</span>
        ${list.length > 12 ? `<input type="text" class="import-filter" data-el="filter" placeholder="${esc(t('filterPh'))}" autocomplete="off" spellcheck="false">` : ''}
        <button class="pill" data-a="all">${esc(t('selectAll'))}</button><button class="pill" data-a="none">${esc(t('selectNone'))}</button></div>
      <div class="import-list">${list.map((g, i) => {
        const done = keys.has(g.key);
        const thumb = g.cover || g.header || g.icon;
        return `<label class="import-item${done ? ' added' : ''}" data-name="${esc(Search.normalize(g.name))}">
          <input type="checkbox" data-i="${i}" ${done ? 'disabled' : isStart ? '' : 'checked'}>
          <span class="import-thumb" style="${thumb ? `background-image:url('${esc(H.url(thumb))}')` : ''}"></span>
          <span>${esc(g.name)}</span><span class="src">${done ? esc(t('alreadyAdded')) : showSource ? esc(g.source || '') : ''}</span></label>`;
      }).join('')}</div>
      <div class="footer">
        <label class="row left" style="margin:0">${esc(t('addTo'))} <select data-el="tab" style="width:160px">${H.config.tabs.map((tb) => `<option value="${tb.id}" ${tb.id === defaultTab.id ? 'selected' : ''}>${esc(H.tabName(tb))}</option>`).join('')}</select></label>
        ${which === 'new' ? `<button class="pill" data-a="ignore">${esc(t('ignoreThese'))}</button>` : `<button class="pill" data-a="close">${esc(t('cancel'))}</button>`}
        <button class="pill primary" data-a="add">${esc(t('add'))}</button>
      </div>`;
    const boxes = [...m.querySelectorAll('input[data-i]')].filter((b) => !b.disabled);
    const addBtn = m.querySelector('[data-a="add"]');
    const count = () => {
      const n = boxes.filter((b) => b.checked).length;
      addBtn.textContent = t(isStart ? 'addApps' : 'addGames', { n });
      addBtn.disabled = !n;
    };
    count();
    m.addEventListener('change', count);
    const filter = m.querySelector('[data-el="filter"]');
    if (filter) {
      filter.addEventListener('input', () => {
        const q = Search.normalize(filter.value.trim());
        m.querySelectorAll('.import-item').forEach((row) => (row.hidden = !!q && !row.dataset.name.includes(q)));
      });
    }
    const visibleBoxes = () => boxes.filter((b) => !b.closest('.import-item').hidden);
    m.addEventListener('click', (e) => {
      const act = e.target.closest('[data-a]')?.dataset.a;
      if (act === 'all' || act === 'none') { visibleBoxes().forEach((b) => (b.checked = act === 'all')); count(); }
      if (act === 'close') H.closeModal();
      if (act === 'ignore') {
        for (const g of list) if (!H.config.ignoredKeys.includes(g.key)) H.config.ignoredKeys.push(g.key);
        state.newFound = [];
        H.save();
        H.drawNotices();
        H.closeModal();
      }
      if (act === 'add') {
        const chosen = boxes.filter((b) => b.checked).map((b) => list[+b.dataset.i]);
        const tabId = m.querySelector('[data-el="tab"]').value;
        if (which === 'new') {
          // What was left unticked is not offered again.
          const added = new Set(chosen.map((g) => g.key));
          for (const g of list) if (!added.has(g.key) && !H.config.ignoredKeys.includes(g.key)) H.config.ignoredKeys.push(g.key);
          state.newFound = [];
          H.drawNotices();
        }
        H.closeModal();
        const n = H.addInfos(chosen, tabId);
        H.setTab(tabId);
        H.toast(t(isStart ? 'addedApps' : 'addedGames', { n, tab: H.tabName(H.tabOf(tabId)) }));
        H.syncWatch();
        // New games get their covers right away when there is a SteamGridDB key.
        if (!isStart && H.config.autoArt && H.config.sgdbKey) {
          const fresh = H.lastAdded.filter((a) => a.kind === 'game' && !a.cover && !a.image);
          if (fresh.length) setTimeout(() => H.fetchArt(fresh, (i, n) => H.toast(t('fetching', { i, n }))).then((r) => r.found && H.toast(t('fetchDone', { n: r.found }))), 2800);
        }
      }
    });
  };
  H.$('#newBtn').addEventListener('click', () => H.openImport('new', state.newFound));

  /** Looks for games installed since they were last imported. */
  H.scanNewGames = async () => {
    if (!B.native || !H.config.autoScan || !H.config.apps.length) return;
    const keys = new Set(H.config.apps.map((a) => a.key));
    const ignored = new Set(H.config.ignoredKeys);
    const games = await allGames().catch(() => []);
    state.newFound = games.filter((g) => !keys.has(g.key) && !ignored.has(g.key));
    H.drawNotices();
  };

  // ---------- cover art for many games at once ----------
  /** Fills in missing art from SteamGridDB. Stops early when the key or the connection fails. */
  H.fetchArt = async (list, progress = () => {}) => {
    let found = 0, error = null;
    for (let i = 0; i < list.length; i++) {
      progress(i + 1, list.length);
      try {
        if (H.applyArt(list[i], await B.sgdbFetch(H.config.sgdbKey, list[i]), false)) found++;
      } catch (e) {
        if (/^sgdb_(key|net)/.test(String(e))) { error = e; break; } // no point trying the others
      }
    }
    H.save();
    state.bgKey = null;
    if (state.open) H.refresh();
    return { found, error };
  };

  // ---------- items that are no longer on this PC ----------
  const itemOf = (a) => ({ id: a.id, target: a.target, key: a.key || null, dir: a.dir || null, rom: a.rom || null });
  const missingItems = () => H.config.apps.filter((a) => !H.isFolder(a) && a.target).map(itemOf);

  /**
   * What to watch for running programs. Games of one emulator all run the same program, so
   * only the one opened last is watched: that is the one being played.
   */
  const watchItems = () => {
    const apps = H.config.apps.filter((a) => !H.isFolder(a) && a.target);
    const latest = new Map();
    for (const a of apps.filter((x) => x.rom)) {
      const k = a.target.toLowerCase();
      const cur = latest.get(k);
      if (!cur || (a.lastLaunched || 0) > (cur.lastLaunched || 0)) latest.set(k, a);
    }
    return apps.filter((a) => !a.rom || latest.get(a.target.toLowerCase()) === a).map(itemOf);
  };

  let lastCheck = 0;
  H.checkMissingSoon = async (force = false) => {
    if (!force && performance.now() - lastCheck < 10 * 60 * 1000) return;
    lastCheck = performance.now();
    const ids = await B.checkMissing(missingItems()).catch(() => null);
    if (!ids) return;
    const before = [...state.missing].sort().join();
    state.missing = new Set(ids);
    if (before !== ids.slice().sort().join()) {
      H.drawNotices();
      if (state.open) H.refresh();
    }
  };

  H.openMissing = () => {
    const list = H.config.apps.filter((a) => state.missing.has(a.id));
    if (!list.length) return;
    const m = H.openModal(`<h2>${esc(t('missingTitle'))}</h2>
      <p class="note">${esc(t('missingIntro'))}</p>
      <div class="import-list">${list.map((a, i) => `<label class="import-item">
        <input type="checkbox" data-i="${i}" checked><span class="import-thumb" style="${a.icon || a.cover ? `background-image:url('${esc(H.url(a.cover || a.icon))}')` : ''}"></span>
        <span>${esc(a.name)}</span><span class="src">${esc(a.source || '')}</span></label>`).join('')}</div>
      <div class="footer"><button class="pill" data-a="keep">${esc(t('keepThem'))}</button>
        <button class="pill danger" data-a="remove">${esc(t('removeChecked'))}</button></div>`, { wide: true });
    m.addEventListener('click', (e) => {
      const act = e.target.closest('[data-a]')?.dataset.a;
      if (act === 'keep') { state.missingDismissed = true; H.drawNotices(); H.closeModal(); }
      if (act === 'remove') {
        const gone = [...m.querySelectorAll('input[data-i]:checked')].map((b) => list[+b.dataset.i]);
        for (const a of gone) { H.config.apps.splice(H.config.apps.indexOf(a), 1); state.missing.delete(a.id); }
        H.tidyFolders();
        H.save();
        H.closeModal();
        H.refresh();
        H.drawNotices();
        H.toast(t('removedN', { n: gone.length }));
      }
    });
  };
  H.$('#missingBtn').addEventListener('click', () => H.openMissing());

  // ---------- running programs and play time ----------
  let watchTimer, lastWatch = '';
  H.syncWatch = () => {
    clearTimeout(watchTimer);
    watchTimer = setTimeout(() => {
      const items = watchItems();
      const json = JSON.stringify(items);
      if (json === lastWatch) return; // only when apps were added, removed or changed
      lastWatch = json;
      B.setWatch(items).catch(() => {});
    }, 1500);
  };

  B.onRunning((ids) => {
    const now = Date.now();
    for (const id of ids) {
      if (state.running.has(id)) continue;
      const a = H.appById(id);
      // Opened some other way (Steam, a desktop shortcut): it still counts as recent.
      if (a && (!a.lastLaunched || now - a.lastLaunched > 2 * 60 * 1000)) a.lastLaunched = now;
    }
    state.running = new Set(ids);
    // When each one started, for "playing for 23 min" at the top right.
    state.runSince = state.runSince || new Map();
    for (const id of state.runSince.keys()) if (!state.running.has(id)) state.runSince.delete(id);
    for (const id of ids) {
      if (state.runSince.has(id)) continue;
      const a = H.appById(id);
      const launched = a && a.lastLaunched && now - a.lastLaunched < 10 * 60 * 1000 ? a.lastLaunched : now;
      state.runSince.set(id, launched);
    }
    H.save();
    if (state.open) H.refresh();
    if (H.renderPlaying) H.renderPlaying();
  });

  B.onPlaytime((list) => {
    for (const { id, seconds } of list) {
      const a = H.appById(id);
      if (!a) continue;
      a.playtime = (a.playtime || 0) + seconds;
      H.logPlay(id, seconds);
    }
    H.save();
  });
})();
