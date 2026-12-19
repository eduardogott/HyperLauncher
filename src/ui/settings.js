// Settings, updates and backups.
(() => {
  const H = window.HL;
  const { els, state, t, esc, B } = H;
  const MODIFIER_KEYS = ['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'];
  H.hotkeyCapture = null;

  function keyName(code) {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit\d$/.test(code)) return code.slice(5);
    return code; // Space, F1…F24, ArrowUp, Backquote, …
  }

  H.applyLanguage = () => {
    I18n.set(H.config.language);
    B.setTrayLanguage(I18n.lang).catch(() => {});
    H.renderTabs();
    H.render();
    H.drawNotices();
  };

  // ---------- updates ----------
  H.checkUpdate = async () => {
    const u = await B.checkUpdate();
    state.update = u || null;
    H.drawNotices();
    return state.update;
  };
  els.updateBtn.addEventListener('click', () => H.openUpdate());

  H.openUpdate = () => {
    const u = state.update;
    if (!u) return;
    const m = H.openModal(`
      <h2>${esc(t('updateTitle', { v: u.version }))}</h2>
      <p>${esc(t('updateIntro', { current: state.version }))}</p>
      ${u.notes ? `<div class="update-notes">${esc(u.notes)}</div>` : ''}
      <p class="note" data-el="status"></p>
      <div class="footer">
        <button class="pill" data-a="later">${esc(t('updateLater'))}</button>
        <button class="pill primary" data-a="go">${esc(t('updateNow'))}</button>
      </div>`);
    m.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-a]')?.dataset.a;
      if (act === 'later') H.closeModal();
      if (act !== 'go') return;
      const status = m.querySelector('[data-el="status"]');
      m.querySelectorAll('button').forEach((b) => (b.disabled = true));
      status.className = 'note';
      status.textContent = t('installing');
      state.busy++;
      try {
        await B.installUpdate(); // the app restarts when this succeeds
      } catch (err) {
        status.className = 'note bad';
        status.textContent = I18n.error(err);
        m.querySelectorAll('button').forEach((b) => (b.disabled = false));
      } finally {
        state.busy--;
      }
    });
  };

  // ---------- backups ----------
  const today = () => new Date().toISOString().slice(0, 10);
  async function exportBackup(note) {
    state.busy++;
    try {
      await H.saveNow();
      const path = await B.saveFile([{ name: t('backupFile'), extensions: ['zip'] }], `HyperLauncher-${today()}.zip`);
      if (!path) return;
      note.className = 'note grow';
      note.textContent = t('backupSaving');
      await B.exportBackup(path);
      note.textContent = t('backupSaved');
    } catch (e) {
      note.className = 'note grow bad';
      note.textContent = I18n.error(e);
    } finally {
      setTimeout(() => state.busy--, 300);
    }
  }

  async function importBackup() {
    const path = await H.pick([{ name: t('backupFile'), extensions: ['zip'] }]);
    if (!path) return;
    H.confirm(t('backupReplace'), t('backupRestore'), async () => {
      try {
        await B.importBackup(path);
        location.reload(); // starts over with the restored settings
      } catch (e) {
        H.toast(I18n.error(e));
      }
    });
  }

  // ---------- settings dialog ----------
  H.openSettings = async () => {
    const c = H.config;
    const autostart = await B.getAutostart().catch(() => false);
    state.hotkey = await B.getHotkey().catch(() => state.hotkey);
    const monitors = await B.listMonitors().catch(() => []);
    const opt = (value, label, current) => `<option value="${esc(value)}" ${String(current) === String(value) ? 'selected' : ''}>${esc(label)}</option>`;
    const switchRow = (el, label, on) => `<label class="switch"><input type="checkbox" data-el="${el}" ${on ? 'checked' : ''}> ${esc(label)}</label>`;
    const monitorLabel = (mo, i) => t('monitorN', { n: i + 1, w: mo.width, h: mo.height }) + (mo.primary ? ' · ' + t('monitorMain') : '');
    const m = H.openModal(`
      <h2>${esc(t('settings'))}</h2>
      <h3>${esc(t('sLook'))}</h3>
      <div class="row">
        <label class="field grow"><span>${esc(t('language'))}</span><select data-el="language">
          ${opt('auto', t('langAuto'), c.language)}${H.LANGS.map(([v, n]) => opt(v, n, c.language)).join('')}</select></label>
        <label class="field grow"><span>${esc(t('scaleLbl'))}</span><select data-el="scale">
          ${opt('auto', t('scaleAuto', { p: Math.round(H.autoScale() * 100) }), c.scale)}${H.SCALES.map((s) => opt(s, Math.round(s * 100) + '%', c.scale)).join('')}</select></label>
        <label class="field grow"><span>${esc(t('columnsLbl'))}</span><select data-el="columns">
          ${opt('auto', t('columnsAuto', { n: H.autoColumns() }), c.columns)}${H.COLUMNS.map((n) => opt(n, n, c.columns)).join('')}</select></label>
      </div>
      <div class="row">
        <label class="field grow"><span>${esc(t('themeLbl'))}</span><select data-el="theme">${opt('dark', t('themeDark'), c.theme)}${opt('light', t('themeLight'), c.theme)}</select></label>
        <label class="field grow"><span>${esc(t('textSize'))}</span><select data-el="textScale">${H.TEXT_SCALES.map((s) => opt(s, Math.round(s * 100) + '%' + (s === 1 ? ' · ' + t('textNormal') : ''), c.textScale)).join('')}</select></label>
      </div>
      <p class="note">${esc(t('scaleNote'))}</p>
      <div class="field"><span>${esc(t('accentLbl'))}</span>
        <div class="swatches" data-el="accents">${H.ACCENTS.map((col, i) => `<button class="swatch" data-accent="${i === 0 ? '' : col}" style="--c:${col}" title="${esc(col)}"></button>`).join('')}
          <label class="swatch custom" title="${esc(t('accentCustom'))}"><input type="color" data-el="accentPick" value="${esc(c.accent || H.ACCENTS[0])}"></label></div>
      </div>
      <div class="field"><span>${esc(t('wallLbl'))}</span>
        <div class="row"><button class="pill" data-a="wall">${esc(t('chooseImage'))}</button><button class="pill" data-a="nowall" ${c.wallpaper ? '' : 'disabled'}>${esc(t('remove'))}</button>
          <label class="slider grow">${esc(t('wallDim'))} <input type="range" min="0" max="0.9" step="0.05" data-el="wallDim" value="${c.wallpaperDim}"></label></div>
      </div>
      ${switchRow('animations', t('animations'), c.animations)}
      ${switchRow('recent', t('showRecent'), c.recent.show)}
      <div class="row">${switchRow('sounds', t('soundsLbl'), c.sounds)}
        <label class="slider grow">${esc(t('soundVolume'))} <input type="range" min="0" max="1" step="0.1" data-el="soundVolume" value="${c.soundVolume}"></label></div>
      <h3>${esc(t('sTopbar'))}</h3>
      <div class="row wrap">${switchRow('tbClock', t('tbClock'), c.topbar.clock)}${switchRow('tbStatus', t('tbStatus'), c.topbar.status)}${switchRow('tbMedia', t('tbMedia'), c.topbar.media)}${switchRow('tbPlaying', t('tbPlaying'), c.topbar.playing)}</div>
      <p class="note">${esc(t('tbNote'))}</p>
      <div class="row" style="margin-top:8px"><button class="pill" data-a="probe">${esc(t('probeBtn'))}</button><span class="note grow" data-el="probeNote"></span></div>
      <div data-el="probeList"></div>
      <div class="field"><span>${esc(t('discordKeys'))}</span>
        <div class="row"><span class="note">${esc(t('discordMute'))}</span><div class="hotkey-box small" tabindex="0" data-dk="mute"></div>
          <span class="note">${esc(t('discordDeafen'))}</span><div class="hotkey-box small" tabindex="0" data-dk="deafen"></div></div></div>
      <p class="note" data-el="dkNote">${esc(t('discordKeysNote'))}</p>
      <h3>${esc(t('sShortcut'))}</h3>
      <div class="row"><div class="hotkey-box" tabindex="0" data-el="hotkey"></div><button class="pill" data-a="hotkey">${esc(t('change'))}</button></div>
      <p class="note" data-el="hkNote"></p>
      <label class="field"><span>${esc(t('monitorLbl'))}</span><select data-el="monitor">
        ${opt('mouse', t('monitorMouse'), c.monitor)}${opt('primary', t('monitorPrimary'), c.monitor)}
        ${monitors.map((mo, i) => opt(mo.name, monitorLabel(mo, i), c.monitor)).join('')}</select></label>
      <h3>${esc(t('sSearch'))}</h3>
      <label class="field"><span>${esc(t('webEngine'))}</span><select data-el="webEngine">
        ${Quick.ENGINES.map((en) => opt(en, t('engine.' + en), c.webEngine)).join('')}</select></label>
      <p class="note">${esc(t('searchNote'))}</p>
      <h3>${esc(t('sController'))}</h3>
      ${switchRow('gamepad', t('padOpen'), c.gamepadOpen)}
      <p class="note">${esc(t('padNote'))}</p>
      <h3>${esc(t('sStartup'))}</h3>
      ${switchRow('autostart', t('autostart'), autostart)}
      <h3>${esc(t('sTabs'))}</h3>
      <div data-el="tabs"></div>
      <button class="pill" data-a="addtab">${esc(t('addTab'))}</button>
      <h3>${esc(t('sArt'))}</h3>
      <label class="field"><span>${esc(t('sgdbKey'))}</span><input type="password" data-el="sgdbKey" placeholder="${esc(t('sgdbKeyPh'))}" autocomplete="off" spellcheck="false"></label>
      <p class="note">${esc(t('sgdbNote'))}</p>
      ${switchRow('autoArt', t('autoArt'), c.autoArt)}
      ${switchRow('trailers', t('trailersLbl'), c.trailers)}
      <div class="row" style="margin-top:10px"><button class="pill" data-a="fetchart">${esc(t('fetchMissing'))}</button><span class="note grow" data-el="artNote"></span></div>
      <h3>${esc(t('sImport'))}</h3>
      <div class="row wrap"><button class="pill primary" data-import="games">${esc(t('importGames'))}</button><button class="pill" data-import="start">${esc(t('importStart'))}</button></div>
      <div class="row wrap">${H.GAME_STORES.map((s) => `<button class="pill small" data-import="${s}">${esc(H.STORE_NAMES[s])}</button>`).join('')}</div>
      ${switchRow('autoScan', t('autoScan'), c.autoScan)}
      ${switchRow('sendTo', t('sendToLbl'), c.sendTo)}
      <p class="note" data-el="sendToNote">${esc(t('sendToNote'))}</p>
      ${c.ignoredKeys.length ? `<p class="note">${esc(t('ignoredN', { n: c.ignoredKeys.length }))} <button class="link-btn" data-a="unignore">${esc(t('unignore'))}</button></p>` : ''}
      <h3>${esc(t('sEmulators'))}</h3>
      <p class="note">${esc(t('emuIntro'))}</p>
      ${H.emulatorSection()}
      <h3>${esc(t('sBackup'))}</h3>
      <div class="row"><button class="pill" data-a="export">${esc(t('backupExport'))}</button><button class="pill" data-a="import">${esc(t('backupImport'))}</button><span class="note grow" data-el="backupNote"></span></div>
      <p class="note">${esc(t('backupNote'))}</p>
      <h3>${esc(t('sUpdates'))}</h3>
      ${switchRow('autoUpdate', t('autoUpdate'), c.autoUpdate)}
      <div class="row" style="margin-top:10px"><button class="pill" data-a="checkupdate">${esc(t('checkNow'))}</button><span class="note grow" data-el="updNote">HyperLauncher ${esc(state.version)}</span></div>
      <h3>${esc(t('sDiag'))}</h3>
      <div class="row"><button class="pill" data-a="diag">${esc(t('diagCopy'))}</button><button class="pill" data-a="logs">${esc(t('diagLogs'))}</button><span class="note grow" data-el="diagNote"></span></div>
      <p class="note">${esc(t('diagNote'))}</p>
      <div class="footer">
        ${B.native ? `<button class="pill danger left" data-a="quit">${esc(t('quit'))}</button>` : ''}
        <button class="pill primary" data-a="close">${esc(t('done'))}</button>
      </div>`, { onClose: () => H.refresh() });

    const q = (s) => m.querySelector(s);
    const on = (el, ev, fn) => q(`[data-el="${el}"]`).addEventListener(ev, fn);
    q('[data-el="sgdbKey"]').value = c.sgdbKey;

    // Appearance
    on('language', 'change', (e) => {
      c.language = e.target.value;
      H.save();
      H.applyLanguage();
      H.closeModal();
      H.openSettings();
    });
    on('scale', 'change', (e) => { c.scale = e.target.value === 'auto' ? 'auto' : +e.target.value; H.save(); H.applyScale(); });
    on('columns', 'change', (e) => { c.columns = e.target.value === 'auto' ? 'auto' : +e.target.value; H.save(); H.applyColumns(); });
    on('recent', 'change', (e) => {
      c.recent.show = e.target.checked;
      if (!c.recent.show && state.tab === H.RECENT) state.tab = c.tabs[0].id;
      H.save();
      H.renderTabs();
    });
    const drawAccent = () => m.querySelectorAll('[data-accent]').forEach((b) => b.classList.toggle('on', b.dataset.accent === c.accent));
    drawAccent();
    q('[data-el="accents"]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-accent]');
      if (!b) return;
      c.accent = b.dataset.accent;
      H.save(); H.applyLook(); drawAccent();
    });
    on('accentPick', 'input', (e) => { c.accent = e.target.value; H.save(); H.applyLook(); drawAccent(); });
    on('wallDim', 'input', (e) => { c.wallpaperDim = +e.target.value; H.save(); H.applyLook(); });
    on('animations', 'change', (e) => { c.animations = e.target.checked; H.save(); H.applyLook(); });
    on('theme', 'change', (e) => { c.theme = e.target.value; H.save(); H.applyLook(); });
    on('textScale', 'change', (e) => { c.textScale = +e.target.value; H.save(); H.applyLook(); H.updateTabState(); });
    on('sounds', 'change', (e) => { c.sounds = e.target.checked; H.save(); H.sound('open'); });
    on('soundVolume', 'input', (e) => { c.soundVolume = +e.target.value; H.save(); H.sound('move'); });
    for (const [el, k] of [['tbClock', 'clock'], ['tbStatus', 'status'], ['tbMedia', 'media'], ['tbPlaying', 'playing']]) {
      on(el, 'change', (e) => { c.topbar[k] = e.target.checked; H.save(); H.statusShown(); H.renderStatus(); });
    }
    on('autoArt', 'change', (e) => { c.autoArt = e.target.checked; H.save(); });
    on('sendTo', 'change', async (e) => {
      const note = q('[data-el="sendToNote"]');
      try {
        await B.setSendTo(e.target.checked);
        c.sendTo = e.target.checked;
        H.save();
        note.className = 'note';
        note.textContent = t('sendToNote');
      } catch (err) {
        e.target.checked = !e.target.checked;
        note.className = 'note bad';
        note.textContent = I18n.error(err);
      }
    });
    on('trailers', 'change', (e) => { c.trailers = e.target.checked; H.save(); if (!c.trailers) H.stopTrailer(); });

    // Discord keybinds: pressed by the launcher, so any combination with a modifier works.
    const dkNote = q('[data-el="dkNote"]');
    const drawDk = () => m.querySelectorAll('[data-dk]').forEach((b) => { b.classList.remove('listening'); b.textContent = H.prettyKey(c.discordKeys[b.dataset.dk]); });
    drawDk();
    m.querySelectorAll('[data-dk]').forEach((box) => box.addEventListener('click', () => {
      drawDk();
      box.classList.add('listening');
      box.textContent = t('hkPress');
      H.hotkeyCapture = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') { H.hotkeyCapture = null; drawDk(); return true; }
        if (MODIFIER_KEYS.includes(e.key)) return true;
        const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
        if (!mods.length && !/^F\d+$/.test(e.code)) { dkNote.textContent = t('hkAddMod'); return true; }
        c.discordKeys[box.dataset.dk] = [...mods, keyName(e.code)].join('+');
        H.hotkeyCapture = null;
        H.save();
        drawDk();
        dkNote.textContent = t('discordKeysNote');
        return true;
      };
    }));

    // Opening: shortcut and monitor
    const hkBox = q('[data-el="hotkey"]');
    const hkNote = q('[data-el="hkNote"]');
    const drawHotkey = () => {
      hkBox.classList.remove('listening');
      hkBox.textContent = H.prettyKey(state.hotkey.hotkey);
      hkNote.className = 'note' + (state.hotkey.ok ? '' : ' bad');
      hkNote.textContent = state.hotkey.ok ? t('hkOk') : t('hkTaken');
    };
    drawHotkey();

    const listen = () => {
      hkBox.classList.add('listening');
      hkBox.textContent = t('hkPress');
      hkNote.textContent = t('hkNeedMod');
      hkNote.className = 'note';
      H.hotkeyCapture = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') { H.hotkeyCapture = null; drawHotkey(); return true; }
        if (MODIFIER_KEYS.includes(e.key)) return true;
        const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
        if (!mods.length && !/^F\d+$/.test(e.code)) { hkNote.textContent = t('hkAddMod'); return true; }
        const combo = [...mods, keyName(e.code)].join('+');
        H.hotkeyCapture = null;
        B.setHotkey(combo)
          .then((status) => { state.hotkey = status; c.hotkey = status.hotkey; H.save(); drawHotkey(); })
          .catch((err) => { drawHotkey(); hkNote.className = 'note bad'; hkNote.textContent = I18n.error(err); });
        return true;
      };
    };
    hkBox.addEventListener('click', listen);
    on('monitor', 'change', (e) => { c.monitor = e.target.value; H.save(); B.setMonitorChoice(c.monitor).catch(() => {}); });
    on('webEngine', 'change', (e) => { c.webEngine = e.target.value; H.save(); });

    // Controller, startup, import, updates
    on('gamepad', 'change', (e) => { c.gamepadOpen = e.target.checked; H.save(); B.setGamepadOpen(c.gamepadOpen).catch(() => {}); });
    on('autostart', 'change', (e) => {
      B.setAutostart(e.target.checked).catch((err) => { e.target.checked = !e.target.checked; H.toast(I18n.error(err)); });
    });
    on('autoScan', 'change', (e) => { c.autoScan = e.target.checked; if (!c.autoScan) { state.newFound = []; H.drawNotices(); } H.save(); });
    on('autoUpdate', 'change', (e) => { c.autoUpdate = e.target.checked; H.save(); });

    // Cover art
    const keyInput = q('[data-el="sgdbKey"]');
    keyInput.addEventListener('input', () => { c.sgdbKey = keyInput.value.trim(); H.save(); });
    const artNote = q('[data-el="artNote"]');
    async function fetchMissing(btn) {
      artNote.className = 'note grow';
      if (!c.sgdbKey) { artNote.textContent = t('needKey'); return; }
      const todo = c.apps.filter((a) => a.kind === 'game' && !a.cover && !a.image);
      if (!todo.length) { artNote.textContent = t('nothingMissing'); return; }
      btn.disabled = true;
      const { found, error } = await H.fetchArt(todo, (i, n) => (artNote.textContent = t('fetching', { i, n })));
      if (error) { artNote.className = 'note grow bad'; artNote.textContent = I18n.error(error); }
      else artNote.textContent = t('fetchDone', { n: found });
      btn.disabled = false;
    }

    // Tabs
    const drawTabs = () => {
      q('[data-el="tabs"]').innerHTML = c.tabs.map((tb, i) => `
        <div class="tab-row" data-id="${tb.id}">
          <input type="text" class="grow" value="${esc(H.tabName(tb))}" data-t="name">
          <select data-t="mode"><option value="tiles" ${tb.mode === 'tiles' ? 'selected' : ''}>${esc(t('tilesLbl'))}</option><option value="carousel" ${tb.mode === 'carousel' ? 'selected' : ''}>${esc(t('carouselLbl'))}</option></select>
          <select data-t="sort" title="${esc(t('sortBy'))}">${Sort.MODES.map((s) => opt(s, t('sort.' + s), tb.sort)).join('')}</select>
          <button class="small-btn" data-t="up" title="${esc(t('moveLeft'))}" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button class="small-btn" data-t="down" title="${esc(t('moveRight'))}" ${i === c.tabs.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="small-btn" data-t="del" title="${esc(t('deleteTab'))}" ${c.tabs.length === 1 ? 'disabled' : ''}>✕</button>
        </div>`).join('');
    };
    drawTabs();
    const realTab = (id) => c.tabs.find((x) => x.id === id);
    const tabsEl = q('[data-el="tabs"]');

    tabsEl.addEventListener('input', (e) => {
      const row = e.target.closest('.tab-row');
      if (!row || e.target.dataset.t !== 'name') return;
      realTab(row.dataset.id).name = e.target.value.trim();
      H.save();
      H.renderTabs();
    });
    tabsEl.addEventListener('change', (e) => {
      const row = e.target.closest('.tab-row');
      const field = e.target.dataset.t;
      if (!row || (field !== 'mode' && field !== 'sort')) return;
      realTab(row.dataset.id)[field] = e.target.value;
      H.save();
    });
    tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-t]');
      if (!btn) return;
      const id = btn.closest('.tab-row').dataset.id;
      const i = c.tabs.findIndex((x) => x.id === id);
      if (btn.dataset.t === 'up' || btn.dataset.t === 'down') {
        const j = i + (btn.dataset.t === 'up' ? -1 : 1);
        [c.tabs[i], c.tabs[j]] = [c.tabs[j], c.tabs[i]];
      }
      if (btn.dataset.t === 'del') {
        const [gone] = c.tabs.splice(i, 1);
        const fallback = c.tabs[0];
        let moved = 0;
        for (const a of c.apps) {
          if (!a.tabs.includes(gone.id)) continue;
          a.tabs = a.tabs.filter((x) => x !== gone.id);
          if (!a.tabs.length) { a.tabs = [fallback.id]; if (!a.folder) moved++; }
        }
        if (state.tab === gone.id) state.tab = fallback.id;
        if (moved) H.toast(t('appsMoved', { n: moved, tab: H.tabName(fallback) }));
      }
      H.save();
      drawTabs();
      H.renderTabs();
    });

    m.addEventListener('click', async (e) => {
      if (H.emulatorClick(e)) return;
      const imp = e.target.closest('[data-import]');
      if (imp) return H.openImport(imp.dataset.import);
      const btn = e.target.closest('[data-a]');
      const act = btn?.dataset.a;
      if (act === 'hotkey') listen();
      if (act === 'addtab') {
        c.tabs.push({ id: H.uid(), name: t('newTab'), mode: 'tiles', sort: 'manual' });
        H.save();
        drawTabs();
        H.renderTabs();
        const inputs = m.querySelectorAll('[data-t="name"]');
        inputs[inputs.length - 1].select();
      }
      if (act === 'wall') {
        const path = await H.pick(H.imageFilters());
        if (!path) return;
        try {
          c.wallpaper = await B.importImage(path);
          H.save(); H.applyLook();
          q('[data-a="nowall"]').disabled = false;
        } catch (err) { H.toast(I18n.error(err)); }
      }
      if (act === 'nowall') { c.wallpaper = ''; H.save(); H.applyLook(); btn.disabled = true; }
      if (act === 'fetchart') fetchMissing(btn);
      if (act === 'unignore') { c.ignoredKeys = []; H.save(); btn.closest('p').remove(); H.scanNewGames(); }
      if (act === 'export') exportBackup(q('[data-el="backupNote"]'));
      if (act === 'import') importBackup();
      if (act === 'checkupdate') {
        const note = q('[data-el="updNote"]');
        note.className = 'note grow';
        note.textContent = t('checking');
        try {
          const u = await H.checkUpdate();
          if (u) { H.closeModal(); H.openUpdate(); } else note.textContent = t('upToDate', { v: state.version });
        } catch (err) {
          note.className = 'note grow bad';
          note.textContent = I18n.error(err);
        }
      }
      if (act === 'diag') {
        const note = q('[data-el="diagNote"]');
        try {
          const extra = `Apps: ${c.apps.length}, tabs: ${c.tabs.length}, emulators: ${c.emulators.length}, controller: ${state.padKind}, language: ${I18n.lang}, size: ${Math.round(H.effectiveScale() * 100)}%`;
          await navigator.clipboard.writeText(await B.diagnostics(extra));
          note.className = 'note grow';
          note.textContent = t('diagCopied');
        } catch (err) {
          note.className = 'note grow bad';
          note.textContent = I18n.error(err);
        }
      }
      if (act === 'probe') H.probeDevices(q('[data-el="probeNote"]'), q('[data-el="probeList"]'), e.target.closest('button'));
      if (act === 'logs') B.openLogs().catch((err) => H.toast(I18n.error(err)));
      if (act === 'close') H.closeModal();
      if (act === 'quit') B.quit();
    });
  };
})();
