// Folders of tiles, and dragging tiles to reorder them or to make folders.
(() => {
  const H = window.HL;
  const { els, state, t } = H;

  // ---------- folders ----------
  H.makeFolder = (target, ...apps) => {
    const f = { id: H.uid(), kind: 'folder', name: '', size: 's', tabs: [...target.tabs] };
    H.config.apps.splice(H.config.apps.indexOf(target), 0, f);
    for (const a of [target, ...apps]) { a.folder = f.id; a.tabs = [...f.tabs]; }
    H.save();
    H.refresh();
    H.openFolder(f, { rename: true });
  };

  H.moveIntoFolder = (a, f) => {
    a.folder = f.id;
    a.tabs = [...f.tabs];
    H.config.apps.splice(H.config.apps.indexOf(a), 1);
    H.config.apps.push(a); // last inside the folder
    H.save();
    H.refresh();
  };

  H.takeOutOfFolder = (a) => {
    const f = H.appById(a.folder);
    delete a.folder;
    if (f) {
      a.tabs = [...f.tabs];
      H.config.apps.splice(H.config.apps.indexOf(a), 1);
      H.config.apps.splice(H.config.apps.indexOf(f) + 1, 0, a);
    }
    H.tidyFolders();
    H.save();
    H.refresh();
  };

  H.ungroup = (f) => {
    const kids = H.kidsOf(f);
    for (const a of kids) {
      delete a.folder;
      a.tabs = [...f.tabs];
      H.config.apps.splice(H.config.apps.indexOf(a), 1);
    }
    H.config.apps.splice(H.config.apps.indexOf(f), 1, ...kids); // the apps take the folder's place
    if (state.folder === f.id) H.closeFolder();
    H.save();
    H.refresh();
  };

  /** Empty folders disappear. */
  H.tidyFolders = () => {
    for (const f of H.config.apps.filter(H.isFolder)) {
      if (H.kidsOf(f).length) continue;
      H.config.apps.splice(H.config.apps.indexOf(f), 1);
      if (state.folder === f.id) H.closeFolder();
    }
  };

  H.openFolder = (f, { rename = false } = {}) => {
    H.closeCtx();
    state.folder = f.id;
    els.folderName.value = f.name || '';
    els.folderName.placeholder = t('folderDefault');
    H.renderFolder();
    els.folderLayer.classList.add('show');
    if (rename) {
      H.toast(t('folderMade'));
      if (state.input === 'pad') setTimeout(() => H.osk.open(els.folderName), 40);
      else setTimeout(() => { els.folderName.focus(); els.folderName.select(); }, 40);
    } else if (state.input === 'pad') {
      setTimeout(() => H.moveFocus('ArrowRight', els.folderGrid), 40);
    }
  };

  H.renderFolder = () => {
    const f = H.appById(state.folder);
    if (!f) return H.closeFolder();
    els.folderGrid.innerHTML = '';
    Sort.sortItems(H.kidsOf(f), 'manual').forEach((a, i) => els.folderGrid.append(H.makeTile(a, i)));
  };

  H.closeFolder = () => {
    if (!state.folder) return;
    state.folder = null;
    els.folderLayer.classList.remove('show');
    els.folderName.blur();
    if (H.config) H.render();
  };

  els.folderName.addEventListener('input', () => {
    const f = H.appById(state.folder);
    if (!f) return;
    f.name = els.folderName.value.trim();
    H.save();
  });
  els.folderLayer.addEventListener('click', (e) => { if (e.target === els.folderLayer && !suppressClick) H.closeFolder(); });

  // ---------- drag tiles: reorder, drop onto another tile to make a folder ----------
  let drag = null, suppressClick = false;
  H.suppressClick = () => suppressClick;

  function dragStart(e, inFolder) {
    const el = e.target.closest('.tile[data-id]');
    if (!el || el.classList.contains('quick') || e.button !== 0 || state.query || (!inFolder && H.currentTab().virtual)) return;
    drag = { id: el.dataset.id, el, x: e.clientX, y: e.clientY, started: false, target: null, mode: null, after: false, inFolder, outside: false };
  }
  els.grid.addEventListener('pointerdown', (e) => dragStart(e, false));
  els.folderGrid.addEventListener('pointerdown', (e) => dragStart(e, true));

  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      const r = drag.el.getBoundingClientRect();
      drag.started = true;
      drag.dx = drag.x - r.left;
      drag.dy = drag.y - r.top;
      drag.ghost = drag.el.cloneNode(true);
      drag.ghost.classList.add('drag-ghost');
      Object.assign(drag.ghost.style, { width: r.width + 'px', height: r.height + 'px', left: '0px', top: '0px' });
      document.body.append(drag.ghost);
      drag.el.classList.add('drag-src');
    }
    drag.ghost.style.transform = `translate(${e.clientX - drag.dx}px, ${e.clientY - drag.dy}px) scale(1.04)`;
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const container = drag.inFolder ? els.folderGrid : els.grid;
    let over = under && under.closest('.tile[data-id]');
    if (over && !container.contains(over)) over = null;
    if (drag.target && drag.target !== over) drag.target.classList.remove('drop-target', 'merge-target');
    drag.target = over && over !== drag.el ? over : null;
    drag.outside = drag.inFolder && !(under && els.folderPanel.contains(under));
    els.folderPanel.classList.toggle('drag-out', drag.outside);
    if (drag.target) {
      const q = drag.target.getBoundingClientRect();
      const rx = (e.clientX - q.left) / q.width, ry = (e.clientY - q.top) / q.height;
      const canMerge = !drag.inFolder && !H.isFolder(H.appById(drag.id));
      drag.mode = canMerge && rx > 0.25 && rx < 0.75 && ry > 0.2 && ry < 0.8 ? 'merge' : 'move';
      drag.after = rx > 0.5;
      drag.target.classList.toggle('merge-target', drag.mode === 'merge');
      drag.target.classList.toggle('drop-target', drag.mode === 'move');
    }
  });

  /** Moves an app before or after another, in what is shown, then stores that as the order by hand. */
  function reorder(moving, target, after, inFolder) {
    const tab = H.currentTab();
    if (!inFolder && tab.sort !== 'manual') {
      const shown = H.visibleApps().filter((a) => a !== moving);
      shown.splice(shown.indexOf(target) + (after ? 1 : 0), 0, moving);
      Sort.keepOrder(H.config.apps, shown);
      tab.sort = 'manual';
      H.toast(t('sortedByHand'));
      return;
    }
    H.config.apps.splice(H.config.apps.indexOf(moving), 1);
    H.config.apps.splice(H.config.apps.indexOf(target) + (after ? 1 : 0), 0, moving);
  }

  window.addEventListener('pointerup', () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.started) return;
    d.ghost.remove();
    d.el.classList.remove('drag-src');
    els.folderPanel.classList.remove('drag-out');
    suppressClick = true;
    setTimeout(() => (suppressClick = false), 0);
    const moving = H.appById(d.id);
    if (d.inFolder && d.outside) return H.takeOutOfFolder(moving);
    if (!d.target) return;
    d.target.classList.remove('drop-target', 'merge-target');
    const target = H.appById(d.target.dataset.id);
    if (!target) return;
    if (d.mode === 'merge') return H.isFolder(target) ? H.moveIntoFolder(moving, target) : H.makeFolder(target, moving);
    reorder(moving, target, d.after, d.inFolder);
    H.save();
    if (d.inFolder) H.renderFolder(); else H.render();
  });
})();
