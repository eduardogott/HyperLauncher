// Dialogs: the generic modal, confirmations, editing an app, cover art and adding apps.
(() => {
  const H = window.HL;
  const { els, state, t, esc, B } = H;

  // ---------- modal ----------
  let onModalClose = null;
  H.openModal = (html, { wide = false, onClose = null } = {}) => {
    H.closeCtx();
    els.modal.className = 'modal' + (wide ? ' wide' : '');
    els.modal.innerHTML = html;
    els.modalBackdrop.classList.add('show');
    onModalClose = onClose;
    if (state.input === 'pad') setTimeout(() => H.focusStep(els.modal, 1), 30);
    return els.modal;
  };
  H.closeModal = () => {
    if (!els.modalBackdrop.classList.contains('show')) return;
    els.modalBackdrop.classList.remove('show');
    H.hotkeyCapture = null;
    H.osk.close();
    const cb = onModalClose;
    onModalClose = null;
    if (cb) cb();
  };
  els.modalBackdrop.addEventListener('mousedown', (e) => { if (e.target === els.modalBackdrop) H.closeModal(); });

  /** "Are you sure?" with the safe choice focused first. */
  H.confirm = (question, yesLabel, onYes) => {
    const m = H.openModal(`<h2>${esc(question)}</h2>
      <div class="footer"><button class="pill" data-a="no">${esc(t('cancel'))}</button>
      <button class="pill primary" data-a="yes">${esc(yesLabel)}</button></div>`);
    m.addEventListener('click', (e) => {
      const act = e.target.closest('[data-a]')?.dataset.a;
      if (act === 'no') H.closeModal();
      if (act === 'yes') { H.closeModal(); onYes(); }
    });
    setTimeout(() => m.querySelector('[data-a="no"]').focus(), 40);
  };

  H.pick = async (filters) => {
    state.busy++;
    try {
      const r = await B.pickFile(filters);
      return typeof r === 'string' ? r : r && r.path ? r.path : null;
    } catch (e) {
      H.toast(I18n.error(e));
      return null;
    } finally {
      setTimeout(() => state.busy--, 300);
    }
  };

  // ---------- cover art from SteamGridDB ----------
  /** Copies found art onto an app. Bulk runs only fill gaps; an explicit request replaces. */
  H.applyArt = (a, art, replace) => {
    let changed = 0;
    for (const f of H.ART_FIELDS) if (art[f] && (replace || !a[f])) { a[f] = art[f]; changed++; }
    return changed > 0;
  };

  H.getArt = async (a) => {
    if (!H.config.sgdbKey) return H.toast(t('needKey'));
    H.toast(t('lookingArt', { name: a.name }));
    try {
      const art = await B.sgdbFetch(H.config.sgdbKey, a);
      H.applyArt(a, art, true);
      H.save();
      state.bgKey = null;
      H.refresh();
      H.toast(t('artFound', { game: art.game || a.name }));
    } catch (e) {
      H.toast(I18n.error(e));
    }
  };

  // ---------- adding apps ----------
  H.newApp = () => {
    const home = H.homeTab();
    return { id: H.uid(), name: '', target: '', kind: home.mode === 'carousel' ? 'game' : 'app', size: 's', tabs: [home.id] };
  };

  /** Adds found apps to a tab, skipping ones already in the launcher. Returns how many were new. */
  H.lastAdded = [];
  H.addInfos = (infos, tabId) => {
    let added = 0;
    H.lastAdded = [];
    for (const info of infos) {
      const existing = info.key && H.config.apps.find((a) => a.key === info.key);
      if (existing) {
        if (!existing.tabs.includes(tabId) && !existing.folder) existing.tabs.push(tabId);
        // refresh art that may have appeared since (e.g. Steam downloaded it), and the install folder
        for (const f of ['icon', 'cover', 'hero', 'header', 'dir']) if (info[f] && !existing[f]) existing[f] = info[f];
        continue;
      }
      const app = { id: H.uid(), size: 's', tabs: [tabId] };
      for (const [k, v] of Object.entries(info)) if (v != null) app[k] = v;
      H.config.apps.push(app);
      H.lastAdded.push(app);
      added++;
    }
    H.save();
    H.refresh();
    return added;
  };

  async function addPaths(paths) {
    if (!paths || !paths.length) return;
    try {
      const infos = await B.inspectPaths(paths);
      const home = H.homeTab();
      const n = H.addInfos(infos, home.id);
      H.toast(n ? t('added', { n, name: infos[0].name, tab: H.tabName(home) }) : t('alreadyIn'));
    } catch (e) {
      H.toast(t('couldNotAdd', { e: I18n.error(e) }));
    }
  }
  H.addPaths = addPaths;

  /** Explorer → right-click → Send to → HyperLauncher: asks which tab they go to. */
  H.addSentPaths = async (paths) => {
    if (!paths || !paths.length) return;
    let infos;
    try {
      infos = await B.inspectPaths(paths);
    } catch (e) {
      return H.toast(t('couldNotAdd', { e: I18n.error(e) }));
    }
    if (!infos.length) return;
    const tabs = H.config.tabs;
    const last = tabs.find((x) => x.id === H.config.sendToTab);
    // Games found as games go to the games tab first; otherwise the tab used last time.
    const pick = infos.every((i) => i.kind === 'game') ? H.gamesTab() : last || H.homeTab();
    const names = infos.slice(0, 4).map((i) => i.name);
    const more = infos.length - names.length;
    const m = H.openModal(`
      <h2>${esc(t('sendToTitle', { n: infos.length }))}</h2>
      <p class="note">${esc(names.join(', '))}${more > 0 ? esc(t('andMore', { n: more })) : ''}</p>
      <div class="tab-pick" role="group" aria-label="${esc(t('addTo'))}">
        ${tabs.map((tb) => `<button class="tab-pick-btn${tb.id === pick.id ? ' on' : ''}" data-tab="${esc(tb.id)}"><b>${esc(H.tabName(tb))}</b><span>${esc(t('itemsN', { n: H.config.apps.filter((a) => a.tabs.includes(tb.id)).length }))}</span></button>`).join('')}
      </div>
      <div class="footer"><button class="pill" data-a="cancel">${esc(t('cancel'))}</button></div>`);
    setTimeout(() => m.querySelector('.tab-pick-btn.on')?.focus(), 40);
    m.addEventListener('click', (e) => {
      if (e.target.closest('[data-a="cancel"]')) return H.closeModal();
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      const tab = tabs.find((x) => x.id === b.dataset.tab);
      // Something added to a carousel tab (games) counts as a game: play time, the open-game chip.
      const asGame = tab.mode === 'carousel' || tab === H.gamesTab();
      const list = infos.map((i) => (asGame && i.kind !== 'game' ? { ...i, kind: 'game' } : i));
      H.config.sendToTab = tab.id;
      H.closeModal();
      const n = H.addInfos(list, tab.id);
      H.setTab(tab.id);
      H.toast(n ? t('added', { n, name: list[0].name, tab: H.tabName(tab) }) : t('alreadyIn'));
    });
  };
  B.onFilesSent((paths) => H.addSentPaths(paths));

  function showDrop(on) {
    els.dropTab.textContent = H.tabName(H.homeTab());
    els.drop.classList.toggle('show', on);
  }

  B.onFileDrop((p) => {
    if (!state.open) return;
    if (p.type === 'enter' || p.type === 'over') showDrop(true);
    else if (p.type === 'leave') showDrop(false);
    else if (p.type === 'drop') { showDrop(false); addPaths(p.paths); }
  });

  if (!B.native) { // browser preview: HTML drag and drop, file names only
    let depth = 0;
    const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    window.addEventListener('dragenter', (e) => { if (hasFiles(e) && state.open) { e.preventDefault(); depth++; showDrop(true); } });
    window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; showDrop(false); } });
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      depth = 0;
      showDrop(false);
      if (state.open && e.dataTransfer) addPaths([...e.dataTransfer.files].map((f) => f.name));
    });
  }

  // ---------- edit dialog ----------
  H.openEdit = (app, isNew = false) => {
    const d = JSON.parse(JSON.stringify(app));
    const played = Sort.playtime(app.playtime, I18n.lang);
    const m = H.openModal(`
      <h2>${isNew ? esc(t('addApp')) : esc(t('editTitle', { name: app.name }))}</h2>
      <label class="field"><span>${esc(t('fTarget'))}</span>
        <div class="row"><input type="text" class="grow" data-f="target" placeholder="${esc(t('targetPh'))}"><button class="pill" data-a="browse">${esc(t('browse'))}</button></div>
      </label>
      <label class="field"><span>${esc(t('fName'))}</span><input type="text" data-f="name"></label>
      <label class="field"><span>${esc(t('fAliases'))}</span><input type="text" data-f="aliases" placeholder="${esc(t('aliasesPh'))}"></label>
      <div class="row">
        <label class="field grow"><span>${esc(t('fArgs'))}</span><input type="text" data-f="args"></label>
        <label class="field grow"><span>${esc(t('fWorkDir'))}</span><input type="text" data-f="workDir"></label>
      </div>
      <div class="row">
        <label class="field grow"><span>${esc(t('fType'))}</span>
          <select data-f="kind"><option value="game">${esc(t('game'))}</option><option value="app">${esc(t('app'))}</option></select>
        </label>
        <div class="field grow"><span>${esc(t('ctxSize'))}</span>
          <div class="sizes">${H.SIZES.map((s) => `<button data-size="${s}" title="${esc(H.sizeName(s))}"><i class="sz sz-${s}"></i></button>`).join('')}</div>
        </div>
      </div>
      <div class="field"><span>${esc(t('fImage'))}</span>
        <div class="img-pick"><div class="img-preview" data-el="preview"></div>
          <div><button class="pill" data-a="image">${esc(t('chooseImage'))}</button> <button class="pill" data-a="sgdb">${esc(t('findOnline'))}</button> <button class="pill" data-a="noimage">${esc(t('useDefault'))}</button>
          <p class="note" data-el="imgNote">${esc(t('portraitNote'))}</p></div>
        </div>
      </div>
      <div class="field"><span>${esc(t('ctxTabs'))}</span>
        <div class="chips">${H.config.tabs.map((tb) => `<label class="chk"><input type="checkbox" data-tab="${tb.id}">${esc(H.tabName(tb))}</label>`).join('')}</div>
      </div>
      ${played ? `<p class="note">${esc(t('playedFor', { time: played }))} <button class="link-btn" data-a="resetplay">${esc(t('resetPlaytime'))}</button></p>` : ''}
      <p class="note bad" data-el="error"></p>
      <div class="footer">
        ${isNew ? '' : `<button class="pill danger left" data-a="delete">${esc(t('remove'))}</button>`}
        <button class="pill" data-a="cancel">${esc(t('cancel'))}</button>
        <button class="pill primary" data-a="save">${esc(isNew ? t('add') : t('save'))}</button>
      </div>`);

    const q = (s) => m.querySelector(s);
    const fillFields = () => m.querySelectorAll('[data-f]').forEach((inp) => (inp.value = d[inp.dataset.f] || (inp.dataset.f === 'kind' ? 'app' : '')));
    fillFields();
    m.querySelectorAll('[data-f]').forEach((inp) => {
      inp.addEventListener('input', () => (d[inp.dataset.f] = inp.value));
      inp.addEventListener('change', () => (d[inp.dataset.f] = inp.value));
    });
    m.querySelectorAll('input[data-tab]').forEach((cb) => {
      cb.checked = d.tabs.includes(cb.dataset.tab);
      cb.addEventListener('change', () => {
        d.tabs = cb.checked ? [...d.tabs, cb.dataset.tab] : d.tabs.filter((x) => x !== cb.dataset.tab);
      });
    });
    const drawSizes = () => m.querySelectorAll('[data-size]').forEach((b) => b.classList.toggle('on', b.dataset.size === d.size));
    const drawPreview = () => {
      const p = d.image || d.cover || d.header || d.icon;
      const el = q('[data-el="preview"]');
      el.style.backgroundImage = p ? `url("${H.url(p)}")` : H.gradient({ ...d, name: d.name || '?' });
      el.style.backgroundSize = !d.image && !d.cover && !d.header && d.icon ? '60%' : 'cover';
      el.textContent = p ? '' : t('defaultLbl');
    };
    drawSizes();
    drawPreview();

    m.addEventListener('click', async (e) => {
      const sz = e.target.closest('[data-size]');
      if (sz) { d.size = sz.dataset.size; drawSizes(); return; }
      const act = e.target.closest('[data-a]')?.dataset.a;
      if (act === 'cancel') H.closeModal();
      if (act === 'browse') {
        const path = await H.pick(H.targetFilters());
        if (!path) return;
        const [info] = await B.inspectPaths([path]);
        Object.assign(d, { target: info.target, key: info.key, icon: info.icon, cover: info.cover, hero: info.hero, header: info.header, source: info.source });
        if (!d.name) d.name = info.name;
        if (info.kind === 'game') d.kind = 'game';
        fillFields();
        drawPreview();
      }
      if (act === 'image') {
        const path = await H.pick(H.imageFilters());
        if (!path) return;
        try { d.image = await B.importImage(path); drawPreview(); } catch (err) { H.toast(I18n.error(err)); }
      }
      if (act === 'sgdb') {
        const note = q('[data-el="imgNote"]');
        if (!H.config.sgdbKey) { note.textContent = t('needKey'); return; }
        if (!d.name.trim()) { q('[data-el="error"]').textContent = t('errName'); return; }
        note.textContent = t('lookingArt', { name: d.name });
        try {
          const art = await B.sgdbFetch(H.config.sgdbKey, d);
          H.applyArt(d, art, true);
          delete d.image;
          note.textContent = t('artFound', { game: art.game || d.name });
          drawPreview();
        } catch (err) {
          note.textContent = I18n.error(err);
        }
      }
      if (act === 'resetplay') { delete d.playtime; e.target.closest('p').remove(); }
      if (act === 'noimage') { delete d.image; drawPreview(); }
      if (act === 'delete') { H.closeModal(); H.removeApp(app); }
      if (act === 'save') {
        const err = !d.target.trim() ? t('errTarget') : !d.name.trim() ? t('errName') : !d.tabs.length ? t('errTabs') : '';
        q('[data-el="error"]').textContent = err;
        if (err) return;
        d.name = d.name.trim();
        d.target = d.target.trim();
        d.aliases = (d.aliases || '').trim();
        if (!d.key) d.key = 'path:' + d.target.toLowerCase();
        for (const k of Object.keys(app)) if (!(k in d)) delete app[k];
        Object.assign(app, d);
        if (!app.image) delete app.image;
        if (isNew) H.config.apps.push(app);
        H.save();
        H.closeModal();
        state.bgKey = null;
        state.missing.delete(app.id);
        H.refresh();
        H.checkMissingSoon(true);
      }
    });
    if (state.input !== 'pad') setTimeout(() => q(isNew ? '[data-f="target"]' : '[data-f="name"]').focus(), 30);
  };
})();
