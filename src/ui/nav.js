// Moving around with the keyboard, a controller and the mouse wheel.
(() => {
  const H = window.HL;
  const { els, state, B } = H;
  const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

  // ---------- spatial focus (works with mixed tile sizes) ----------
  const focusedIn = (container, selector) => {
    const el = document.activeElement && document.activeElement.closest && document.activeElement.closest(selector);
    return el && container.contains(el) ? el : null;
  };
  H.focusedTile = (container) => focusedIn(container, '.tile');

  /** Moves focus to the nearest item in the arrow's direction. */
  H.moveFocus = (key, container = els.grid, selector = '.tile') => {
    const items = [...container.querySelectorAll(selector)].filter((el) => el.getClientRects().length);
    if (!items.length) return;
    const cur = focusedIn(container, selector);
    if (!cur) { items[0].focus(); return; }
    const r = cur.getBoundingClientRect();
    let best = null, bestScore = Infinity;
    for (const tl of items) {
      if (tl === cur) continue;
      const q = tl.getBoundingClientRect();
      let primary, cross;
      const vGap = Math.max(0, q.top - r.bottom, r.top - q.bottom);
      const hGap = Math.max(0, q.left - r.right, r.left - q.right);
      if (key === 'ArrowRight') { if (q.left < r.right - 2) continue; primary = q.left - r.right; cross = vGap; }
      if (key === 'ArrowLeft') { if (q.right > r.left + 2) continue; primary = r.left - q.right; cross = vGap; }
      if (key === 'ArrowDown') { if (q.top < r.bottom - 2) continue; primary = q.top - r.bottom; cross = hGap; }
      if (key === 'ArrowUp') { if (q.bottom > r.top + 2) continue; primary = r.top - q.bottom; cross = hGap; }
      const align = key === 'ArrowLeft' || key === 'ArrowRight' ? Math.abs(q.top - r.top) : Math.abs(q.left - r.left);
      const score = primary + cross * 4 + align * 0.05;
      if (score < bestScore) { bestScore = score; best = tl; }
    }
    if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); }
    return !!best;
  };

  // ---------- keyboard ----------
  H.setInput = (kind) => {
    if (state.input === kind) return;
    state.input = kind;
    document.body.classList.toggle('using-pad', kind === 'pad');
    H.renderHints();
  };
  let lastMouse = null;
  window.addEventListener('mousemove', (e) => {
    if (lastMouse && Math.hypot(e.screenX - lastMouse[0], e.screenY - lastMouse[1]) > 4) H.setInput('keys');
    lastMouse = [e.screenX, e.screenY];
  });

  document.addEventListener('keydown', (e) => {
    // Keys the launcher pressed itself (Discord's mute shortcut) are not for the launcher.
    if (performance.now() < state.ignoreKeysUntil) return;
    H.setInput('keys');
    if (!B.native && e.ctrlKey && e.altKey && e.code === 'Space') {
      e.preventDefault();
      state.open ? H.hide() : B._show();
      return;
    }
    if (!state.open) return;
    if (H.hotkeyCapture && H.hotkeyCapture(e)) return;
    if (H.osk.isOpen()) {
      if (e.key === 'Escape') { e.preventDefault(); H.osk.close(); }
      return;
    }
    if (els.modalBackdrop.classList.contains('show')) {
      if (e.key === 'Escape') { e.preventDefault(); H.closeModal(); }
      return;
    }
    if (els.ctx.classList.contains('show')) { if (e.key === 'Escape') H.closeCtx(); return; }
    if (H.panelOpen && H.panelOpen()) {
      if (e.key === 'Escape') { e.preventDefault(); H.closePanel(); }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); H.focusStep(els.qpanel, e.key === 'ArrowUp' ? -1 : 1); }
      return;
    }
    if (e.ctrlKey && (e.key === 'q' || e.key === 'Q')) { e.preventDefault(); H.openPanel(); return; }

    if (e.ctrlKey && ['Equal', 'NumpadAdd'].includes(e.code)) { e.preventDefault(); H.zoomStep(1); return; }
    if (e.ctrlKey && ['Minus', 'NumpadSubtract'].includes(e.code)) { e.preventDefault(); H.zoomStep(-1); return; }
    if (e.ctrlKey && ['Digit0', 'Numpad0'].includes(e.code)) { e.preventDefault(); H.zoomStep(0); return; }

    if (state.folder) {
      const inName = document.activeElement === els.folderName;
      if (e.key === 'Escape') { e.preventDefault(); H.closeFolder(); return; }
      if (inName) {
        if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); els.folderName.blur(); H.moveFocus('ArrowRight', els.folderGrid); }
        return;
      }
      if (ARROWS.includes(e.key)) { e.preventDefault(); H.moveFocus(e.key, els.folderGrid); }
      return;
    }

    const inSearch = document.activeElement === els.search;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (state.query) { H.setQuery(''); els.search.blur(); } else H.hide();
      return;
    }
    if (e.ctrlKey && e.key === 'Tab') { e.preventDefault(); H.cycleTab(e.shiftKey ? -1 : 1); return; }
    if (e.ctrlKey && (e.key === 'm' || e.key === 'M')) { e.preventDefault(); H.setMode(H.currentMode() === 'tiles' ? 'carousel' : 'tiles'); return; }
    if (e.ctrlKey && e.key === ',') { e.preventDefault(); H.openSettings(); return; }

    const mode = H.currentMode();
    if (inSearch) {
      if (e.key === 'ArrowDown') { e.preventDefault(); els.search.blur(); H.moveFocus('ArrowDown'); }
      if (e.key === 'Enter') { e.preventDefault(); const first = H.visibleApps()[0]; if (first) H.activate(first); }
      return;
    }
    if (ARROWS.includes(e.key)) {
      e.preventDefault();
      if (mode === 'carousel') {
        if (e.key === 'ArrowLeft') H.step(-1);
        if (e.key === 'ArrowRight') H.step(1);
        if (e.key === 'ArrowUp') H.openPanel();
      } else if (!H.moveFocus(e.key) && e.key === 'ArrowUp' && H.focusedTile(els.grid)) H.openPanel();
      return;
    }
    if (e.key === 'Enter') {
      if (mode === 'carousel') { e.preventDefault(); const a = H.visibleApps()[H.sel()]; if (a) H.activate(a); }
      else if (!document.activeElement.closest('.tile')) { e.preventDefault(); const a = H.visibleApps()[0]; if (a) H.activate(a); }
      return;
    }
    // Type anywhere to search
    if ((e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && e.key !== ' ') || (e.key === 'Backspace' && state.query)) {
      els.search.focus();
    }
  });
  els.search.addEventListener('input', () => H.setQuery(els.search.value));

  // ---------- controller ----------
  const focusables = (root) => [...root.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]')]
    .filter((el) => el.getClientRects().length && !el.closest('[hidden]'));

  H.focusStep = (root, dir) => {
    const list = focusables(root);
    if (!list.length) return;
    const i = list.indexOf(document.activeElement);
    const next = i < 0 ? list[0] : list[H.clamp(i + dir, 0, list.length - 1)];
    next.focus();
    next.scrollIntoView({ block: 'nearest' });
  };

  const isTextInput = (el) => el && el.tagName === 'INPUT' && ['text', 'password', 'search', ''].includes(el.type);

  function padPress(root) {
    const el = document.activeElement;
    if (!el || !root.contains(el) || el === root) return H.focusStep(root, 1);
    if (el.tagName === 'SELECT') {
      el.selectedIndex = (el.selectedIndex + 1) % el.options.length;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (isTextInput(el)) {
      H.osk.open(el);
    } else if (el.type === 'range') {
      el.stepUp();
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (el.tagName === 'BUTTON' || el.type === 'checkbox') {
      el.click();
    }
  }

  H.handlePad = (btn) => {
    if (H.osk.isOpen()) return H.osk.handlePad(btn);
    const arrow = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[btn];
    const dir = { up: -1, left: -1, down: 1, right: 1 }[btn];

    for (const [open, root, close] of [
      [els.modalBackdrop.classList.contains('show'), els.modal, H.closeModal],
      [els.ctx.classList.contains('show'), els.ctx, H.closeCtx],
      [H.panelOpen && H.panelOpen(), els.qpanel, H.closePanel],
    ]) {
      if (!open) continue;
      const el = document.activeElement;
      // Left and right move a slider (volume) instead of leaving it.
      if ((btn === 'left' || btn === 'right') && el && el.type === 'range' && root.contains(el)) {
        btn === 'left' ? el.stepDown() : el.stepUp();
        el.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (dir) H.focusStep(root, dir);
      else if (btn === 'a') padPress(root);
      else if (btn === 'b') close();
      return;
    }

    if (state.folder) {
      const tile = H.focusedTile(els.folderGrid);
      if (arrow) H.moveFocus(arrow, els.folderGrid);
      else if (btn === 'a') tile ? tile.click() : H.moveFocus('ArrowRight', els.folderGrid);
      else if (btn === 'b') H.closeFolder();
      else if (btn === 'y') H.osk.open(els.folderName);
      else if (btn === 'x' && tile) H.openCtxAt(tile, H.appById(tile.dataset.id));
      return;
    }

    if (document.activeElement === els.search) els.search.blur();
    const mode = H.currentMode();
    if (btn === 'lb') return H.cycleTab(-1);
    if (btn === 'rb') return H.cycleTab(1);
    if (btn === 'y') return H.osk.open(els.search, { onDone: () => H.moveFocus('ArrowRight') });
    if (btn === 'back') return H.setMode(mode === 'tiles' ? 'carousel' : 'tiles');
    if (btn === 'start') return H.openSettings();
    if (btn === 'b') return state.query ? H.setQuery('') : H.hide();
    if (mode === 'carousel') {
      const a = H.visibleApps()[H.sel()];
      if (btn === 'up') return H.openPanel();
      if (btn === 'left') H.step(-1);
      if (btn === 'right') H.step(1);
      if (btn === 'a' && a) H.activate(a);
      if (btn === 'x' && a) H.openCtxAt(els.track.querySelector('.card.active') || els.ciActions, a);
      return;
    }
    const tile = H.focusedTile(els.grid);
    if (arrow && !H.moveFocus(arrow) && btn === 'up' && tile) return H.openPanel();
    if (btn === 'a') tile ? tile.click() : H.moveFocus('ArrowRight');
    if (btn === 'x' && tile && tile.dataset.id) {
      const a = H.appById(tile.dataset.id);
      if (a) H.openCtxAt(tile, a);
    }
  };

  // ---------- mouse ----------
  let wheelLock = 0;
  els.carouselView.addEventListener('wheel', (e) => {
    e.preventDefault();
    const now = performance.now();
    if (now - wheelLock < 140) return;
    wheelLock = now;
    H.step((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1);
  }, { passive: false });
  H.$('#carPrev').addEventListener('click', () => H.step(-1));
  H.$('#carNext').addEventListener('click', () => H.step(1));
  els.modeToggle.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => H.setMode(b.dataset.mode)));
  els.sortBtn.addEventListener('click', () => H.openSortMenu(els.sortBtn));
  H.$('#settingsBtn').addEventListener('click', () => H.openSettings());
  document.querySelectorAll('.welcome [data-import]').forEach((b) => b.addEventListener('click', () => H.openImport(b.dataset.import)));
})();
