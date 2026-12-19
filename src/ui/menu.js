// Right-click menus: for an app, a folder, and the tab's sort order.
(() => {
  const H = window.HL;
  const { els, state, t, esc, B } = H;

  function place(e) {
    const m = els.ctx;
    m.classList.add('show');
    const r = m.getBoundingClientRect();
    m.style.left = H.clamp(e.clientX, 8, innerWidth - r.width - 8) + 'px';
    m.style.top = H.clamp(e.clientY, 8, innerHeight - r.height - 8) + 'px';
    if (state.input === 'pad') H.focusStep(m, 1);
  }

  H.openCtx = (e, a) => {
    e.preventDefault();
    state.ctxApp = a;
    state.ctxKind = 'app';
    drawCtx();
    place(e);
  };

  const pointAt = (el, where) => {
    const r = el.getBoundingClientRect();
    return where === 'below' ? { clientX: r.left, clientY: r.bottom + 6 } : { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  };

  H.openCtxAt = (el, a, where = 'center') => H.openCtx({ preventDefault() {}, ...pointAt(el, where) }, a);

  H.openSortMenu = (anchor) => {
    if (state.query) return;
    state.ctxApp = null;
    state.ctxKind = 'sort';
    const tab = H.currentTab();
    const modes = tab.virtual ? ['recent', 'playtime'] : Sort.MODES;
    els.ctx.innerHTML = `<div class="ctx-title">${esc(t('sortBy'))}</div>`
      + modes.map((m) => `<button data-sort="${m}" class="${tab.sort === m ? 'on' : ''}">${esc(t('sort.' + m))}</button>`).join('');
    const p = pointAt(anchor, 'below');
    place({ clientX: Math.min(p.clientX, innerWidth - 220), clientY: p.clientY });
  };

  function drawCtx() {
    const a = state.ctxApp;
    const sizes = `<div class="ctx-label">${esc(t('ctxSize'))}</div>
      <div class="sizes">${H.SIZES.map((s) => `<button data-size="${s}" class="${a.size === s ? 'on' : ''}" title="${esc(H.sizeName(s))}"><i class="sz sz-${s}"></i></button>`).join('')}</div>`;
    const tabs = `<div class="ctx-label">${esc(t('ctxTabs'))}</div>
      ${H.config.tabs.map((tb) => `<label class="chk"><input type="checkbox" data-tab="${tb.id}" ${a.tabs.includes(tb.id) ? 'checked' : ''}>${esc(H.tabName(tb))}</label>`).join('')}`;
    const btn = (act, label, cls = '') => `<button data-act="${act}" class="${cls}">${esc(label)}</button>`;
    const fav = btn('fav', a.fav ? t('ctxUnfav') : t('ctxFav'));
    let html = `<div class="ctx-title">${esc(H.displayName(a))}</div>`;
    if (H.isFolder(a)) {
      html += btn('open', t('ctxOpenFolder')) + btn('rename', t('ctxRename')) + fav + '<div class="sep"></div>' + sizes + tabs
        + '<div class="sep"></div>' + btn('ungroup', t('ctxUngroup'), 'danger');
    } else {
      if (state.missing.has(a.id)) html += `<div class="ctx-note bad">${esc(t('missingTip'))}</div>`;
      const running = state.running.has(a.id);
      html += btn('launch', running ? t('switchTo') : a.kind === 'game' ? t('play') : t('open')) + btn('details', t('ctxDetails')) + btn('admin', t('ctxRunAdmin')) + btn('location', t('ctxLocation')) + fav;
      html += '<div class="sep"></div>' + sizes;
      if (a.folder) {
        html += '<div class="sep"></div>' + btn('unfolder', t('ctxOutOfFolder'));
      } else {
        html += tabs;
        const folders = H.config.apps.filter((f) => H.isFolder(f) && f.tabs.some((x) => a.tabs.includes(x))).slice(0, 6);
        html += `<div class="sep"></div><div class="ctx-label">${esc(t('ctxFolders'))}</div>` + btn('newfolder', t('ctxNewFolder'))
          + folders.map((f) => `<button data-into="${f.id}">${esc(t('ctxIntoFolder', { name: H.folderName(f) }))}</button>`).join('');
      }
      html += '<div class="sep"></div>' + btn('art', t('ctxArt')) + btn('edit', t('ctxEdit'));
      if (state.tab === H.RECENT && !state.query && a.lastLaunched) html += btn('forget', t('ctxForget'));
      html += btn('remove', t('ctxRemove'), 'danger');
    }
    els.ctx.innerHTML = html;
  }

  els.ctx.addEventListener('click', async (e) => {
    const sortBtn = e.target.closest('[data-sort]');
    if (sortBtn) { H.closeCtx(); return H.setSort(sortBtn.dataset.sort); }
    const a = state.ctxApp;
    if (!a) return;
    const sizeBtn = e.target.closest('[data-size]');
    const intoBtn = e.target.closest('[data-into]');
    const actBtn = e.target.closest('[data-act]');
    if (sizeBtn) {
      a.size = sizeBtn.dataset.size;
      H.save();
      drawCtx();
      if (state.input === 'pad') els.ctx.querySelector(`[data-size="${a.size}"]`).focus();
      if (H.currentMode() === 'tiles' || state.folder) H.refresh();
      else H.toast(t('sizeSet', { size: H.sizeName(a.size) }));
      return;
    }
    if (intoBtn) { H.closeCtx(); return H.moveIntoFolder(a, H.appById(intoBtn.dataset.into)); }
    if (!actBtn) return;
    const act = actBtn.dataset.act;
    H.closeCtx();
    if (act === 'launch') return H.launch(a);
    if (act === 'admin') return H.launch(a, true);
    if (act === 'details') return H.openDetails(a);
    if (act === 'location') return B.openLocation(a).then(() => H.hide()).catch((err) => H.toast(I18n.error(err)));
    if (act === 'edit') return H.openEdit(a);
    if (act === 'remove') return H.removeApp(a);
    if (act === 'art') return H.getArt(a);
    if (act === 'newfolder') return H.makeFolder(a);
    if (act === 'unfolder') return H.takeOutOfFolder(a);
    if (act === 'fav') { a.fav = !a.fav; if (!a.fav) delete a.fav; H.save(); return H.refresh(); }
    if (act === 'forget') { delete a.lastLaunched; H.save(); return H.refresh(); }
    if (act === 'open') return H.openFolder(a);
    if (act === 'rename') return H.openFolder(a, { rename: true });
    if (act === 'ungroup') H.ungroup(a);
  });

  els.ctx.addEventListener('change', (e) => {
    const cb = e.target.closest('input[data-tab]');
    const a = state.ctxApp;
    if (!cb || !a) return;
    const id = cb.dataset.tab;
    if (cb.checked) a.tabs.push(id);
    else if (a.tabs.length === 1) { cb.checked = true; H.toast(t('needTab')); return; }
    else a.tabs = a.tabs.filter((x) => x !== id);
    H.save();
    H.refresh();
  });

  H.closeCtx = () => { els.ctx.classList.remove('show'); state.ctxApp = null; state.ctxKind = null; };
  document.addEventListener('mousedown', (e) => { if (!els.ctx.contains(e.target)) H.closeCtx(); });

  H.removeApp = (a) => {
    if (H.isFolder(a)) return H.ungroup(a);
    H.config.apps.splice(H.config.apps.indexOf(a), 1);
    state.missing.delete(a.id);
    if (a.folder) H.tidyFolders();
    H.save();
    H.refresh();
    H.drawNotices();
    H.toast(t('removed', { name: a.name }));
  };
})();
