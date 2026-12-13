(() => {
  const { tabs, apps } = window.LAUNCHER_DATA;
  const $ = (s) => document.querySelector(s);
  const els = {
    launcher: $('#launcher'), tabs: $('#tabs'), indicator: $('#tabIndicator'),
    search: $('#search'), modeToggle: $('#modeToggle'), stage: $('#stage'),
    tilesView: $('#tilesView'), grid: $('#grid'), gridHead: $('#gridHead'), empty: $('#empty'),
    carouselView: $('#carouselView'), track: $('#track'), bgLayers: [...document.querySelectorAll('.bg-layer')],
    ciTitle: $('#ciTitle'), ciMeta: $('#ciMeta'), playBtn: $('#playBtn'),
    hints: $('#hints'), ctx: $('#ctx'), toast: $('#toast'), drop: $('#dropOverlay'), dropTab: $('#dropTab'),
    hintTitle: $('#hintTitle'),
  };

  const state = { tab: tabs[0].id, query: '', open: true, selected: {}, bgIndex: 0, bgId: null };
  tabs.forEach((t) => (state.selected[t.id] = 0));

  const SIZE_NAMES = { s: 'Small (1×1)', w: 'Wide (2×1)', t: 'Tall (1×2)', l: 'Large (2×2)' };
  const PLAYED = ['Played 2 hours ago', 'Played yesterday', 'Played 3 days ago', 'Played last week', 'Not played yet'];

  // ---------- helpers ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tabOf = (id) => tabs.find((t) => t.id === id);
  const currentTab = () => tabOf(state.tab);
  const currentMode = () => (state.query ? 'tiles' : currentTab().mode);

  function art(a) {
    const h = a.hue, s = a.sat ?? 70;
    if (a.kind === 'game') {
      return `radial-gradient(circle at 25% 18%, hsl(${h + 30} ${Math.min(s + 20, 95)}% 66% / .6), transparent 46%),
        radial-gradient(circle at 85% 88%, hsl(${h - 40} ${s}% 45% / .65), transparent 52%),
        linear-gradient(160deg, hsl(${h} ${s - 10}% 34%), hsl(${h + 40} ${s - 10}% 10%))`;
    }
    return `linear-gradient(135deg, hsl(${h} ${s}% 52%), hsl(${h + 22} ${s}% 33%))`;
  }

  function visibleApps() {
    if (state.query) {
      const q = state.query.toLowerCase();
      return apps
        .filter((a) => a.name.toLowerCase().includes(q))
        .sort((a, b) => b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q));
    }
    return apps.filter((a) => a.tabs.includes(state.tab));
  }

  // ---------- top bar ----------
  function renderTabs() {
    els.tabs.querySelectorAll('.tab').forEach((b) => b.remove());
    tabs.forEach((t) => {
      const b = document.createElement('button');
      b.className = 'tab';
      b.dataset.id = t.id;
      b.innerHTML = `${esc(t.name)}<span class="count">${apps.filter((a) => a.tabs.includes(t.id)).length}</span>`;
      b.addEventListener('click', () => setTab(t.id));
      els.tabs.append(b);
    });
    updateTabState();
  }

  function updateTabState() {
    let active;
    els.tabs.querySelectorAll('.tab').forEach((b) => {
      const on = b.dataset.id === state.tab;
      b.classList.toggle('active', on);
      if (on) active = b;
    });
    els.tabs.classList.toggle('searching', !!state.query);
    if (active) {
      els.indicator.style.left = active.offsetLeft + 'px';
      els.indicator.style.width = active.offsetWidth + 'px';
    }
    const mode = currentMode();
    els.launcher.dataset.mode = mode;
    els.modeToggle.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    els.modeToggle.classList.toggle('locked', !!state.query);
    els.search.parentElement.classList.toggle('has-query', !!state.query);
  }

  function setTab(id) {
    state.tab = id;
    if (state.query) { state.query = ''; els.search.value = ''; }
    render();
  }

  function cycleTab(dir) {
    const i = tabs.findIndex((t) => t.id === state.tab);
    setTab(tabs[(i + dir + tabs.length) % tabs.length].id);
  }

  function setMode(mode) {
    if (state.query) { state.query = ''; els.search.value = ''; }
    currentTab().mode = mode; // each tab remembers its own mode
    render();
  }

  function setQuery(q) {
    state.query = q.trim();
    if (els.search.value !== q) els.search.value = q;
    render();
  }

  // ---------- main render ----------
  function render() {
    const mode = currentMode();
    updateTabState();
    els.tilesView.classList.toggle('active', mode === 'tiles');
    els.carouselView.classList.toggle('active', mode === 'carousel');
    if (mode === 'tiles') renderTiles(); else renderCarousel();
    renderHints(mode);
  }

  function renderTiles() {
    const list = visibleApps();
    els.grid.innerHTML = '';
    els.gridHead.textContent = state.query ? `${list.length} result${list.length === 1 ? '' : 's'} for “${state.query}” across all tabs` : '';
    list.forEach((a, i) => {
      const b = document.createElement('button');
      b.className = `tile ${a.size} ${a.kind}`;
      b.dataset.id = a.id;
      b.style.setProperty('--art', art(a));
      b.style.animationDelay = Math.min(i * 18, 300) + 'ms';
      b.innerHTML = `<span class="pattern"></span>
        ${a.glyph ? `<span class="glyph">${esc(a.glyph)}</span>` : ''}
        <span class="label">${esc(a.name)}</span>
        ${a.source ? `<span class="badge">${esc(a.source)}</span>` : ''}`;
      b.title = a.name;
      b.addEventListener('click', () => launch(a));
      b.addEventListener('contextmenu', (e) => openCtx(e, a));
      els.grid.append(b);
    });
    if (!state.query) {
      const add = document.createElement('button');
      add.className = 'tile s add';
      add.style.animationDelay = Math.min(list.length * 18, 300) + 'ms';
      add.innerHTML = '<span>+</span><small>Add app</small>';
      add.addEventListener('click', () => toast('Drag a .exe or shortcut onto this window to add it'));
      els.grid.append(add);
    }
    els.empty.textContent = `Nothing matches “${state.query}”`;
    els.empty.classList.toggle('show', !!state.query && list.length === 0);
  }

  // ---------- carousel ----------
  function renderCarousel() {
    const list = visibleApps();
    els.track.innerHTML = '';
    list.forEach((a, i) => {
      const c = document.createElement('button');
      c.className = 'card';
      c.style.setProperty('--art', art(a));
      c.innerHTML = `<span class="pattern"></span>
        ${a.kind === 'game' ? `<span class="cover-title">${esc(a.name)}</span>` : `<span class="cover-glyph">${esc(a.glyph || a.name[0])}</span><span class="cover-title">${esc(a.name)}</span>`}
        ${a.source ? `<span class="badge">${esc(a.source)}</span>` : ''}`;
      c.addEventListener('click', () => (i === state.selected[state.tab] ? launch(a) : select(i)));
      c.addEventListener('contextmenu', (e) => openCtx(e, a));
      els.track.append(c);
    });
    layoutCarousel();
  }

  function layoutCarousel() {
    const list = visibleApps();
    const cards = [...els.track.children];
    if (!list.length) { els.ciTitle.textContent = 'This tab is empty'; els.ciMeta.textContent = ''; return; }
    const sel = (state.selected[state.tab] = Math.max(0, Math.min(state.selected[state.tab], list.length - 1)));

    const h = Math.max(200, Math.min(470, els.track.clientHeight * 0.9));
    const w = h * (2 / 3);
    els.track.style.setProperty('--card-h', h + 'px');
    els.track.style.setProperty('--card-w', w + 'px');
    const k = w / 300;
    const OFFSETS = [0, 290, 505, 690, 850, 990];
    const SCALES = [1, 0.74, 0.6, 0.5, 0.44, 0.4];
    const OPAC = [1, 0.8, 0.5, 0.25, 0, 0];

    cards.forEach((c, i) => {
      const d = i - sel, ad = Math.min(Math.abs(d), 5);
      const x = Math.sign(d) * OFFSETS[ad] * k;
      c.style.transform = `translate(-50%, -50%) translateX(${x}px) scale(${SCALES[ad]})`;
      c.style.opacity = OPAC[ad];
      c.style.zIndex = 100 - ad;
      c.style.pointerEvents = ad > 3 ? 'none' : '';
      c.tabIndex = d === 0 ? 0 : -1;
      c.classList.toggle('active', d === 0);
    });

    const a = list[sel];
    els.ciTitle.textContent = a.name;
    els.ciMeta.textContent = [a.source, PLAYED[sel % PLAYED.length], `${sel + 1} / ${list.length}`].filter(Boolean).join('  ·  ');
    els.playBtn.innerHTML = a.kind === 'game' ? '▶&nbsp; Play' : 'Open';

    if (state.bgId !== a.id) { // cross-fade the blurred background
      state.bgId = a.id;
      state.bgIndex ^= 1;
      const on = els.bgLayers[state.bgIndex], off = els.bgLayers[state.bgIndex ^ 1];
      on.style.setProperty('--art', art(a));
      on.classList.add('on');
      off.classList.remove('on');
    }
  }

  function select(i) {
    state.selected[state.tab] = i;
    layoutCarousel();
  }

  function step(dir) {
    const n = visibleApps().length;
    if (!n) return;
    select(Math.max(0, Math.min(n - 1, state.selected[state.tab] + dir)));
  }

  // ---------- tile keyboard navigation (spatial, works with mixed sizes) ----------
  function moveFocus(key) {
    const tiles = [...els.grid.querySelectorAll('.tile')];
    if (!tiles.length) return;
    const cur = document.activeElement && document.activeElement.closest && document.activeElement.closest('.tile');
    if (!cur || !els.grid.contains(cur)) { tiles[0].focus(); return; }
    const r = cur.getBoundingClientRect();
    let best = null, bestScore = Infinity;
    for (const t of tiles) {
      if (t === cur) continue;
      const q = t.getBoundingClientRect();
      let primary, cross;
      if (key === 'ArrowRight') { if (q.left < r.right - 2) continue; primary = q.left - r.right; cross = Math.max(0, q.top - r.bottom, r.top - q.bottom); }
      if (key === 'ArrowLeft') { if (q.right > r.left + 2) continue; primary = r.left - q.right; cross = Math.max(0, q.top - r.bottom, r.top - q.bottom); }
      if (key === 'ArrowDown') { if (q.top < r.bottom - 2) continue; primary = q.top - r.bottom; cross = Math.max(0, q.left - r.right, r.left - q.right); }
      if (key === 'ArrowUp') { if (q.bottom > r.top + 2) continue; primary = r.top - q.bottom; cross = Math.max(0, q.left - r.right, r.left - q.right); }
      const align = key === 'ArrowLeft' || key === 'ArrowRight' ? Math.abs(q.top - r.top) : Math.abs(q.left - r.left);
      const score = primary + cross * 4 + align * 0.05;
      if (score < bestScore) { bestScore = score; best = t; }
    }
    if (best) best.focus();
  }

  // ---------- launch / show / hide ----------
  function launch(a) {
    closeCtx();
    toast(`Launching ${a.name}…`);
    els.launcher.classList.add('launching');
    setTimeout(() => {
      els.launcher.classList.remove('launching');
      hide(`${a.name} launched`);
    }, 550);
  }

  function hide(title = 'Launcher is hidden') {
    if (!state.open) return;
    state.open = false;
    closeCtx();
    els.search.blur();
    els.hintTitle.textContent = title;
    els.launcher.classList.add('hidden');
  }

  function show() {
    if (state.open) return;
    state.open = true;
    if (state.query) setQuery('');
    els.launcher.classList.remove('hidden');
    requestAnimationFrame(() => { updateTabState(); if (currentMode() === 'carousel') layoutCarousel(); });
  }

  const toggle = () => (state.open ? hide() : show());
  $('#pinnedBtn').addEventListener('click', toggle);
  $('#trayBtn').addEventListener('click', toggle);

  // Clicking empty space closes the overlay
  els.stage.addEventListener('click', (e) => {
    if ([els.stage, els.tilesView, els.carouselView, els.track].includes(e.target)) hide();
  });

  // ---------- hints ----------
  function renderHints(mode) {
    const k = (s) => s.split('+').map((x) => `<kbd>${x}</kbd>`).join('');
    const items = mode === 'carousel'
      ? [[k('←') + k('→'), 'or wheel  browse'], [k('Enter'), 'play'], ['right-click', 'edit']]
      : [[k('↑') + k('↓') + k('←') + k('→'), 'move'], [k('Enter'), 'open'], ['right-click', 'resize / edit']];
    items.push([k('Ctrl') + k('Tab'), 'next tab'], [k('Ctrl') + k('M'), 'switch view'], ['type', 'to search'], [k('Esc'), 'close']);
    els.hints.innerHTML = items.map(([a, b]) => `<span>${a} ${b}</span>`).join('');
  }

  // ---------- keyboard ----------
  document.addEventListener('keydown', (e) => {
    const hotkey = e.ctrlKey && e.altKey && e.code === 'Space';
    if (hotkey) { e.preventDefault(); toggle(); return; }
    if (!state.open) return;

    if (els.ctx.classList.contains('show')) { if (e.key === 'Escape') closeCtx(); return; }

    const inSearch = document.activeElement === els.search;

    if (e.key === 'Escape') {
      e.preventDefault();
      if (state.query) { setQuery(''); els.search.blur(); } else hide();
      return;
    }
    if (e.ctrlKey && e.key === 'Tab') { e.preventDefault(); cycleTab(e.shiftKey ? -1 : 1); return; }
    if (e.ctrlKey && (e.key === 'm' || e.key === 'M')) { e.preventDefault(); setMode(currentMode() === 'tiles' ? 'carousel' : 'tiles'); return; }

    const mode = currentMode();
    const arrows = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

    if (inSearch) {
      if (e.key === 'ArrowDown') { e.preventDefault(); els.search.blur(); moveFocus('ArrowDown'); }
      if (e.key === 'Enter') { e.preventDefault(); const first = visibleApps()[0]; if (first) launch(first); }
      return;
    }

    if (arrows.includes(e.key)) {
      e.preventDefault();
      if (mode === 'carousel') { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); }
      else moveFocus(e.key);
      return;
    }
    if (e.key === 'Enter') {
      if (mode === 'carousel') { e.preventDefault(); const a = visibleApps()[state.selected[state.tab]]; if (a) launch(a); }
      else if (!document.activeElement.closest('.tile')) { e.preventDefault(); const a = visibleApps()[0]; if (a) launch(a); }
      return;
    }
    // Type anywhere to search
    if ((e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && e.key !== ' ') || (e.key === 'Backspace' && state.query)) {
      els.search.focus();
    }
  });

  els.search.addEventListener('input', () => setQuery(els.search.value));

  // ---------- carousel mouse ----------
  let wheelLock = 0;
  els.carouselView.addEventListener('wheel', (e) => {
    e.preventDefault();
    const now = performance.now();
    if (now - wheelLock < 140) return;
    wheelLock = now;
    step((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1);
  }, { passive: false });
  $('#carPrev').addEventListener('click', () => step(-1));
  $('#carNext').addEventListener('click', () => step(1));
  els.playBtn.addEventListener('click', () => { const a = visibleApps()[state.selected[state.tab]]; if (a) launch(a); });
  els.modeToggle.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

  // ---------- context menu ----------
  let ctxApp = null;
  function openCtx(e, a) {
    e.preventDefault();
    ctxApp = a;
    drawCtx();
    const m = els.ctx;
    m.classList.add('show');
    const { innerWidth: W, innerHeight: H } = window;
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(e.clientX, W - r.width - 8) + 'px';
    m.style.top = Math.min(e.clientY, H - r.height - 8) + 'px';
  }

  function drawCtx() {
    const a = ctxApp;
    els.ctx.innerHTML = `
      <div class="ctx-title">${esc(a.name)}</div>
      <button data-act="launch">${a.kind === 'game' ? 'Play' : 'Open'}</button>
      <button data-act="admin">Run as administrator</button>
      <button data-act="location">Open file location</button>
      <div class="sep"></div>
      <div class="ctx-label">Tile size</div>
      <div class="sizes">${['s', 'w', 't', 'l'].map((s) => `<button data-size="${s}" class="${a.size === s ? 'on' : ''}" title="${SIZE_NAMES[s]}"><i class="sz sz-${s}"></i></button>`).join('')}</div>
      <div class="ctx-label">Show in tabs</div>
      ${tabs.map((t) => `<label class="chk"><input type="checkbox" data-tab="${t.id}" ${a.tabs.includes(t.id) ? 'checked' : ''}>${esc(t.name)}</label>`).join('')}
      <div class="sep"></div>
      <button data-act="edit">Change name or image…</button>
      <button data-act="remove" class="danger">Remove from launcher</button>`;
  }

  els.ctx.addEventListener('click', (e) => {
    const a = ctxApp;
    const sizeBtn = e.target.closest('[data-size]');
    const actBtn = e.target.closest('[data-act]');
    if (sizeBtn) {
      a.size = sizeBtn.dataset.size;
      drawCtx();
      if (currentMode() === 'tiles') renderTiles();
      else toast(`Size set to ${SIZE_NAMES[a.size]} — visible in tile view`);
      return;
    }
    if (!actBtn) return;
    const act = actBtn.dataset.act;
    if (act === 'launch') return launch(a);
    closeCtx();
    if (act === 'admin') toast(`(mockup) Would start ${a.name} as administrator`);
    if (act === 'location') toast(`(mockup) Would open the folder of ${a.name}`);
    if (act === 'edit') toast('(mockup) An edit dialog for name, image and launch target goes here');
    if (act === 'remove') {
      apps.splice(apps.indexOf(a), 1);
      renderTabs();
      render();
      toast(`Removed ${a.name}`);
    }
  });

  els.ctx.addEventListener('change', (e) => {
    const cb = e.target.closest('input[data-tab]');
    if (!cb) return;
    const a = ctxApp, id = cb.dataset.tab;
    if (cb.checked) a.tabs.push(id);
    else if (a.tabs.length === 1) { cb.checked = true; toast('An app needs at least one tab'); return; }
    else a.tabs = a.tabs.filter((t) => t !== id);
    renderTabs();
    render();
  });

  function closeCtx() { els.ctx.classList.remove('show'); ctxApp = null; }
  document.addEventListener('mousedown', (e) => { if (!els.ctx.contains(e.target)) closeCtx(); });
  window.addEventListener('blur', closeCtx);

  // ---------- drag & drop to add ----------
  let dragDepth = 0;
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e) || !state.open) return;
    e.preventDefault();
    dragDepth++;
    els.dropTab.textContent = currentTab().name;
    els.drop.classList.add('show');
  });
  window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; els.drop.classList.remove('show'); } });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    els.drop.classList.remove('show');
    if (!state.open || !e.dataTransfer) return;
    const files = [...e.dataTransfer.files];
    files.forEach((f, i) => {
      const name = f.name.replace(/\.(exe|lnk|url|bat|cmd)$/i, '');
      const isGame = state.tab === 'games';
      apps.push({
        id: 'u' + Date.now() + i, name, kind: isGame ? 'game' : 'app',
        glyph: name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase(),
        tabs: [state.tab], size: 's', hue: Math.floor(Math.random() * 360),
      });
    });
    if (files.length) {
      if (state.query) setQuery('');
      renderTabs();
      render();
      toast(`Added ${files.length === 1 ? files[0].name : files.length + ' apps'} to ${currentTab().name}`);
    }
  });

  // ---------- toast & clock ----------
  let toastTimer;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2200);
  }

  function tick() {
    const d = new Date();
    $('#clock').textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  tick();
  setInterval(tick, 10000);

  window.addEventListener('resize', () => { updateTabState(); if (currentMode() === 'carousel') layoutCarousel(); });

  renderTabs();
  render();
  document.fonts && document.fonts.ready.then(updateTabState);
})();
