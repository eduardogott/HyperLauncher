(() => {
  const B = window.Bridge;
  if (B.native) document.body.classList.add('native');

  const $ = (s) => document.querySelector(s);
  const els = {
    launcher: $('#launcher'), tabs: $('#tabs'), indicator: $('#tabIndicator'),
    search: $('#search'), modeToggle: $('#modeToggle'), stage: $('#stage'),
    tilesView: $('#tilesView'), grid: $('#grid'), gridHead: $('#gridHead'), empty: $('#empty'), welcome: $('#welcome'),
    carouselView: $('#carouselView'), track: $('#track'), bgLayers: [...document.querySelectorAll('.bg-layer')],
    ciTitle: $('#ciTitle'), ciMeta: $('#ciMeta'), ciActions: $('#ciActions'),
    hints: $('#hints'), ctx: $('#ctx'), toast: $('#toast'), drop: $('#dropOverlay'), dropTab: $('#dropTab'),
    modalBackdrop: $('#modalBackdrop'), modal: $('#modal'), hintTitle: $('#hintTitle'),
  };

  const DEFAULT_TABS = [
    { id: 'games', name: 'Games', mode: 'carousel' },
    { id: 'office', name: 'Office', mode: 'tiles' },
    { id: 'tools', name: 'Tools', mode: 'tiles' },
  ];
  const SIZE_NAMES = { s: 'Small (1×1)', w: 'Wide (2×1)', t: 'Tall (1×2)', l: 'Large (2×2)' };
  const IMAGE_FILTERS = [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }];
  const TARGET_FILTERS = [
    { name: 'Programs and shortcuts', extensions: ['exe', 'lnk', 'url', 'bat', 'cmd'] },
    { name: 'All files', extensions: ['*'] },
  ];

  let config;
  const state = {
    tab: null, query: '', open: true, selected: {}, bgIndex: 0, bgKey: null,
    shownAt: 0, busy: 0, hotkey: { hotkey: 'Ctrl+Alt+Space', ok: true }, ctxApp: null,
  };

  // ---------- helpers ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 10);
  const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const tabOf = (id) => config.tabs.find((t) => t.id === id);
  const currentTab = () => tabOf(state.tab) || config.tabs[0];
  const currentMode = () => (state.query ? 'tiles' : currentTab().mode);
  const sel = () => state.selected[state.tab] ?? 0;
  const url = (p) => B.imageUrl(p);
  const initials = (name) => name.split(/[\s\-_.]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  const prettyKey = (k) => k.replace(/\+/g, ' + ');

  function ago(ts) {
    if (!ts) return 'Never played';
    const m = Math.round((Date.now() - ts) / 60000);
    if (m < 2) return 'Played just now';
    if (m < 60) return `Played ${m} minutes ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `Played ${h} hour${h > 1 ? 's' : ''} ago`;
    const d = Math.round(h / 24);
    if (d === 1) return 'Played yesterday';
    if (d < 30) return `Played ${d} days ago`;
    return 'Played ' + new Date(ts).toLocaleDateString();
  }

  function normalize(c) {
    c = c && typeof c === 'object' ? c : {};
    if (!Array.isArray(c.tabs) || !c.tabs.length) c.tabs = JSON.parse(JSON.stringify(DEFAULT_TABS));
    if (!Array.isArray(c.apps)) c.apps = [];
    for (const a of c.apps) {
      a.id = a.id || uid();
      a.tabs = (a.tabs || []).filter((t) => c.tabs.some((x) => x.id === t));
      if (!a.tabs.length) a.tabs = [c.tabs[0].id];
      a.size = a.size || 's';
      a.kind = a.kind || 'app';
    }
    c.version = 1;
    c.hotkey = c.hotkey || 'Ctrl+Alt+Space';
    return c;
  }

  let saveTimer;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => B.saveConfig(config).catch((e) => toast('Could not save settings: ' + e)), 250);
  }

  // ---------- art ----------
  function gradient(a) {
    const h = a.hue ?? hash(a.name) % 360, s = a.sat ?? 65;
    if (a.kind === 'game') {
      return `radial-gradient(circle at 25% 18%, hsl(${h + 30} ${Math.min(s + 20, 95)}% 66% / .6), transparent 46%),
        radial-gradient(circle at 85% 88%, hsl(${h - 40} ${s}% 45% / .65), transparent 52%),
        linear-gradient(160deg, hsl(${h} ${Math.max(s - 10, 0)}% 34%), hsl(${h + 40} ${Math.max(s - 10, 0)}% 10%))`;
    }
    return `linear-gradient(135deg, hsl(${h} ${s}% 50%), hsl(${h + 22} ${s}% 32%))`;
  }

  const tileArt = (a) => a.image || (a.size === 'w' ? a.header || a.hero || a.cover : a.cover || a.header || a.hero);
  const imgTag = (cls, path) => `<img class="${cls}" src="${esc(url(path))}" draggable="false" alt="" onerror="this.remove()">`;

  function visibleApps() {
    if (state.query) {
      const q = state.query.toLowerCase();
      return config.apps
        .filter((a) => a.name.toLowerCase().includes(q))
        .sort((a, b) => b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q));
    }
    return config.apps.filter((a) => a.tabs.includes(state.tab));
  }

  // ---------- top bar ----------
  function renderTabs() {
    els.tabs.querySelectorAll('.tab').forEach((b) => b.remove());
    for (const t of config.tabs) {
      const b = document.createElement('button');
      b.className = 'tab';
      b.dataset.id = t.id;
      b.innerHTML = `${esc(t.name)}<span class="count">${config.apps.filter((a) => a.tabs.includes(t.id)).length}</span>`;
      b.addEventListener('click', () => setTab(t.id));
      els.tabs.append(b);
    }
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
    const i = config.tabs.findIndex((t) => t.id === state.tab);
    setTab(config.tabs[(i + dir + config.tabs.length) % config.tabs.length].id);
  }

  function setMode(mode) {
    if (state.query) { state.query = ''; els.search.value = ''; }
    currentTab().mode = mode; // each tab remembers its own view
    save();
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
    els.welcome.classList.toggle('show', config.apps.length === 0);
    if (mode === 'tiles') renderTiles(); else renderCarousel();
    renderHints(mode);
  }

  function renderTiles() {
    const list = visibleApps();
    els.grid.innerHTML = '';
    els.gridHead.textContent = state.query ? `${list.length} result${list.length === 1 ? '' : 's'} for “${state.query}” across all tabs` : '';
    list.forEach((a, i) => {
      const art = tileArt(a);
      const titleStyle = a.kind === 'game' && !a.icon ? 'game' : 'app';
      const b = document.createElement('button');
      b.className = `tile ${a.size} ${titleStyle}${art ? ' has-art' : ''}`;
      b.dataset.id = a.id;
      b.title = a.name;
      b.style.setProperty('--art', gradient(a));
      b.style.animationDelay = Math.min(i * 15, 300) + 'ms';
      b.innerHTML = `<span class="pattern"></span>
        ${art ? imgTag('art-img', art) : a.icon ? imgTag('icon-img', a.icon) : titleStyle === 'app' ? `<span class="glyph">${esc(a.glyph || initials(a.name))}</span>` : ''}
        <span class="label">${esc(a.name)}</span>
        ${a.source ? `<span class="badge">${esc(a.source)}</span>` : ''}`;
      b.addEventListener('click', () => { if (!suppressClick) launch(a); });
      b.addEventListener('contextmenu', (e) => openCtx(e, a));
      els.grid.append(b);
    });
    if (!state.query) {
      const add = document.createElement('button');
      add.className = 'tile s add';
      add.style.animationDelay = Math.min(list.length * 15, 300) + 'ms';
      add.innerHTML = '<span>+</span><small>Add app</small>';
      add.addEventListener('click', () => openEdit(newApp(), true));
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
      const cover = a.image || a.cover;
      const wide = a.header || a.hero;
      c.className = 'card' + (cover ? ' has-art' : '');
      c.style.setProperty('--art', gradient(a));
      let inner = '<span class="pattern"></span>';
      if (cover) inner += imgTag('art-img', cover);
      else if (wide) inner += imgTag('header-img', wide) + `<span class="cover-title">${esc(a.name)}</span>`;
      else if (a.icon) inner += imgTag('cover-icon', a.icon) + `<span class="cover-title">${esc(a.name)}</span>`;
      else if (a.kind !== 'game') inner += `<span class="cover-glyph">${esc(a.glyph || initials(a.name))}</span><span class="cover-title">${esc(a.name)}</span>`;
      else inner += `<span class="cover-title">${esc(a.name)}</span>`;
      if (a.source && !cover) inner += `<span class="badge">${esc(a.source)}</span>`;
      c.innerHTML = inner;
      c.addEventListener('click', () => (i === sel() ? launch(a) : select(i)));
      c.addEventListener('contextmenu', (e) => openCtx(e, a));
      els.track.append(c);
    });
    layoutCarousel();
  }

  function layoutCarousel() {
    const list = visibleApps();
    const cards = [...els.track.children];
    els.carouselView.classList.toggle('few', list.length < 2);
    if (!list.length) {
      els.ciTitle.textContent = 'Nothing here yet';
      els.ciMeta.textContent = 'Drag apps or shortcuts onto this window, or import your games.';
      els.ciActions.innerHTML = `<button class="ghost-btn" data-import="steam">Import Steam games</button>
        <button class="ghost-btn" data-import="epic">Import Epic games</button>
        <button class="ghost-btn" data-act="add">Add app</button>`;
      setBackground(null);
      return;
    }
    const s = (state.selected[state.tab] = Math.max(0, Math.min(sel(), list.length - 1)));

    const h = Math.max(200, Math.min(470, els.track.clientHeight * 0.9));
    const w = h * (2 / 3);
    els.track.style.setProperty('--card-h', h + 'px');
    els.track.style.setProperty('--card-w', w + 'px');
    const k = w / 300;
    const OFFSETS = [0, 290, 505, 690, 850, 990];
    const SCALES = [1, 0.74, 0.6, 0.5, 0.44, 0.4];
    const OPAC = [1, 0.8, 0.5, 0.25, 0, 0];
    cards.forEach((c, i) => {
      const d = i - s, ad = Math.min(Math.abs(d), 5);
      c.style.transform = `translate(-50%, -50%) translateX(${Math.sign(d) * OFFSETS[ad] * k}px) scale(${SCALES[ad]})`;
      c.style.opacity = OPAC[ad];
      c.style.zIndex = 100 - ad;
      c.style.pointerEvents = ad > 3 ? 'none' : '';
      c.tabIndex = d === 0 ? 0 : -1;
      c.classList.toggle('active', d === 0);
    });

    const a = list[s];
    els.ciTitle.textContent = a.name;
    els.ciMeta.textContent = [a.source, ago(a.lastLaunched), `${s + 1} / ${list.length}`].filter(Boolean).join('  ·  ');
    els.ciActions.innerHTML = `<button class="play-btn" data-act="play">${a.kind === 'game' ? '▶&nbsp; Play' : 'Open'}</button>
      <button class="ghost-btn" data-act="more" title="More options">•••</button>`;
    setBackground(a);
  }

  function setBackground(a) {
    const key = a ? a.id + (a.image || a.hero || a.cover || '') : 'none';
    if (state.bgKey === key) return;
    state.bgKey = key;
    state.bgIndex ^= 1;
    const on = els.bgLayers[state.bgIndex], off = els.bgLayers[state.bgIndex ^ 1];
    off.classList.remove('on');
    if (!a) return;
    const pic = a.image || a.hero || a.cover || a.header;
    on.classList.toggle('img', !!pic);
    on.style.background = pic ? `center / cover no-repeat url("${url(pic)}")` : gradient(a);
    on.classList.add('on');
  }

  els.ciActions.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const a = visibleApps()[sel()];
    if (b.dataset.import) return openImport(b.dataset.import);
    if (b.dataset.act === 'add') return openEdit(newApp(), true);
    if (!a) return;
    if (b.dataset.act === 'play') launch(a);
    if (b.dataset.act === 'more') {
      const r = b.getBoundingClientRect();
      openCtx({ preventDefault() {}, clientX: r.left, clientY: r.bottom + 6 }, a);
    }
  });

  function select(i) {
    state.selected[state.tab] = i;
    layoutCarousel();
  }

  function step(dir) {
    const n = visibleApps().length;
    if (n) select(Math.max(0, Math.min(n - 1, sel() + dir)));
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
      const vGap = Math.max(0, q.top - r.bottom, r.top - q.bottom);
      const hGap = Math.max(0, q.left - r.right, r.left - q.right);
      if (key === 'ArrowRight') { if (q.left < r.right - 2) continue; primary = q.left - r.right; cross = vGap; }
      if (key === 'ArrowLeft') { if (q.right > r.left + 2) continue; primary = r.left - q.right; cross = vGap; }
      if (key === 'ArrowDown') { if (q.top < r.bottom - 2) continue; primary = q.top - r.bottom; cross = hGap; }
      if (key === 'ArrowUp') { if (q.bottom > r.top + 2) continue; primary = r.top - q.bottom; cross = hGap; }
      const align = key === 'ArrowLeft' || key === 'ArrowRight' ? Math.abs(q.top - r.top) : Math.abs(q.left - r.left);
      const score = primary + cross * 4 + align * 0.05;
      if (score < bestScore) { bestScore = score; best = t; }
    }
    if (best) best.focus();
  }

  // ---------- drag tiles to reorder ----------
  let drag = null, suppressClick = false;
  els.grid.addEventListener('pointerdown', (e) => {
    const t = e.target.closest('.tile[data-id]');
    if (!t || e.button !== 0 || state.query) return;
    drag = { id: t.dataset.id, el: t, x: e.clientX, y: e.clientY, started: false, target: null, after: false };
  });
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
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.tile[data-id]');
    if (drag.target && drag.target !== over) drag.target.classList.remove('drop-target');
    drag.target = over && over !== drag.el ? over : null;
    if (drag.target) {
      drag.target.classList.add('drop-target');
      const q = drag.target.getBoundingClientRect();
      drag.after = e.clientX > q.left + q.width / 2;
    }
  });
  window.addEventListener('pointerup', () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.started) return;
    d.ghost.remove();
    d.el.classList.remove('drag-src');
    suppressClick = true;
    setTimeout(() => (suppressClick = false), 0);
    if (!d.target) return;
    const moving = config.apps.find((a) => a.id === d.id);
    config.apps.splice(config.apps.indexOf(moving), 1);
    const idx = config.apps.findIndex((a) => a.id === d.target.dataset.id);
    config.apps.splice(idx + (d.after ? 1 : 0), 0, moving);
    save();
    renderTiles();
  });

  // ---------- launch / show / hide ----------
  async function launch(a, admin = false) {
    closeCtx();
    try {
      await B.launch(a, admin);
    } catch (e) {
      toast(String(e));
      return;
    }
    a.lastLaunched = Date.now();
    save();
    toast(`Launching ${a.name}…`);
    hide(`${a.name} launched`);
  }

  function hide(title = 'HyperLauncher is hidden') {
    if (!state.open) return;
    state.open = false;
    closeCtx();
    closeModal();
    els.search.blur();
    if (B.native) {
      B.hide();
    } else {
      els.hintTitle.textContent = title;
      els.launcher.classList.add('hidden');
    }
  }

  function onShown() {
    state.open = true;
    state.shownAt = performance.now();
    closeCtx();
    if (state.query) setQuery('');
    els.launcher.classList.remove('hidden', 'enter');
    void els.launcher.offsetWidth;
    els.launcher.classList.add('enter');
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    requestAnimationFrame(() => {
      updateTabState();
      if (currentMode() === 'carousel') layoutCarousel();
    });
  }

  $('#pinnedBtn').addEventListener('click', () => (state.open ? hide() : B._show && B._show()));

  // Clicking empty space closes the overlay
  els.stage.addEventListener('click', (e) => {
    if ([els.stage, els.tilesView, els.carouselView, els.track].includes(e.target)) hide();
  });

  // ---------- hints ----------
  function renderHints(mode) {
    const k = (s) => s.split('+').map((x) => `<kbd>${x}</kbd>`).join('');
    const items = mode === 'carousel'
      ? [[k('←') + k('→'), 'or wheel  browse'], [k('Enter'), 'play'], ['right-click', 'options']]
      : [[k('↑') + k('↓') + k('←') + k('→'), 'move'], [k('Enter'), 'open'], ['drag', 'reorder'], ['right-click', 'resize / edit']];
    items.push([k('Ctrl') + k('Tab'), 'next tab'], [k('Ctrl') + k('M'), 'switch view'], ['type', 'to search'], [k('Esc'), 'close']);
    els.hints.innerHTML = items.map(([a, b]) => `<span>${a} ${b}</span>`).join('');
  }

  // ---------- keyboard ----------
  document.addEventListener('keydown', (e) => {
    if (!B.native && e.ctrlKey && e.altKey && e.code === 'Space') {
      e.preventDefault();
      state.open ? hide() : B._show();
      return;
    }
    if (!state.open) return;
    if (hotkeyCapture && hotkeyCapture(e)) return;
    if (els.modalBackdrop.classList.contains('show')) {
      if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
      return;
    }
    if (els.ctx.classList.contains('show')) { if (e.key === 'Escape') closeCtx(); return; }

    const inSearch = document.activeElement === els.search;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (state.query) { setQuery(''); els.search.blur(); } else hide();
      return;
    }
    if (e.ctrlKey && e.key === 'Tab') { e.preventDefault(); cycleTab(e.shiftKey ? -1 : 1); return; }
    if (e.ctrlKey && (e.key === 'm' || e.key === 'M')) { e.preventDefault(); setMode(currentMode() === 'tiles' ? 'carousel' : 'tiles'); return; }
    if (e.ctrlKey && e.key === ',') { e.preventDefault(); openSettings(); return; }

    const mode = currentMode();
    if (inSearch) {
      if (e.key === 'ArrowDown') { e.preventDefault(); els.search.blur(); moveFocus('ArrowDown'); }
      if (e.key === 'Enter') { e.preventDefault(); const first = visibleApps()[0]; if (first) launch(first); }
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      if (mode === 'carousel') { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); }
      else moveFocus(e.key);
      return;
    }
    if (e.key === 'Enter') {
      if (mode === 'carousel') { e.preventDefault(); const a = visibleApps()[sel()]; if (a) launch(a); }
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
  els.modeToggle.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('#settingsBtn').addEventListener('click', () => openSettings());
  document.querySelectorAll('.welcome [data-import]').forEach((b) => b.addEventListener('click', () => openImport(b.dataset.import)));

  // ---------- context menu ----------
  function openCtx(e, a) {
    e.preventDefault();
    state.ctxApp = a;
    drawCtx();
    const m = els.ctx;
    m.classList.add('show');
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(e.clientX, innerWidth - r.width - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(e.clientY, innerHeight - r.height - 8)) + 'px';
  }

  function drawCtx() {
    const a = state.ctxApp;
    els.ctx.innerHTML = `
      <div class="ctx-title">${esc(a.name)}</div>
      <button data-act="launch">${a.kind === 'game' ? 'Play' : 'Open'}</button>
      <button data-act="admin">Run as administrator</button>
      <button data-act="location">Open file location</button>
      <div class="sep"></div>
      <div class="ctx-label">Tile size</div>
      <div class="sizes">${['s', 'w', 't', 'l'].map((s) => `<button data-size="${s}" class="${a.size === s ? 'on' : ''}" title="${SIZE_NAMES[s]}"><i class="sz sz-${s}"></i></button>`).join('')}</div>
      <div class="ctx-label">Show in tabs</div>
      ${config.tabs.map((t) => `<label class="chk"><input type="checkbox" data-tab="${t.id}" ${a.tabs.includes(t.id) ? 'checked' : ''}>${esc(t.name)}</label>`).join('')}
      <div class="sep"></div>
      <button data-act="edit">Edit…</button>
      <button data-act="remove" class="danger">Remove from launcher</button>`;
  }

  els.ctx.addEventListener('click', async (e) => {
    const a = state.ctxApp;
    if (!a) return;
    const sizeBtn = e.target.closest('[data-size]');
    const actBtn = e.target.closest('[data-act]');
    if (sizeBtn) {
      a.size = sizeBtn.dataset.size;
      save();
      drawCtx();
      if (currentMode() === 'tiles') renderTiles();
      else toast(`Size set to ${SIZE_NAMES[a.size]}; you'll see it in tile view`);
      return;
    }
    if (!actBtn) return;
    const act = actBtn.dataset.act;
    closeCtx();
    if (act === 'launch') return launch(a);
    if (act === 'admin') return launch(a, true);
    if (act === 'location') return B.openLocation(a).then(() => hide()).catch((err) => toast(String(err)));
    if (act === 'edit') return openEdit(a);
    if (act === 'remove') removeApp(a);
  });

  els.ctx.addEventListener('change', (e) => {
    const cb = e.target.closest('input[data-tab]');
    const a = state.ctxApp;
    if (!cb || !a) return;
    const id = cb.dataset.tab;
    if (cb.checked) a.tabs.push(id);
    else if (a.tabs.length === 1) { cb.checked = true; toast('An app needs at least one tab'); return; }
    else a.tabs = a.tabs.filter((t) => t !== id);
    save();
    renderTabs();
    render();
  });

  function closeCtx() { els.ctx.classList.remove('show'); state.ctxApp = null; }
  document.addEventListener('mousedown', (e) => { if (!els.ctx.contains(e.target)) closeCtx(); });

  function removeApp(a) {
    config.apps.splice(config.apps.indexOf(a), 1);
    save();
    renderTabs();
    render();
    toast(`Removed ${a.name}`);
  }

  // ---------- adding apps ----------
  function newApp() {
    return { id: uid(), name: '', target: '', kind: currentTab().mode === 'carousel' ? 'game' : 'app', size: 's', tabs: [currentTab().id] };
  }

  /** Adds found apps to a tab, skipping ones already in the launcher. Returns how many were new. */
  function addInfos(infos, tabId) {
    let added = 0;
    for (const info of infos) {
      const existing = info.key && config.apps.find((a) => a.key === info.key);
      if (existing) {
        if (!existing.tabs.includes(tabId)) existing.tabs.push(tabId);
        // refresh art that may have appeared since (e.g. Steam downloaded it)
        for (const f of ['icon', 'cover', 'hero', 'header']) if (info[f] && !existing[f]) existing[f] = info[f];
        continue;
      }
      const app = { id: uid(), size: 's', tabs: [tabId] };
      for (const [k, v] of Object.entries(info)) if (v != null) app[k] = v;
      config.apps.push(app);
      added++;
    }
    save();
    renderTabs();
    render();
    return added;
  }

  async function addPaths(paths) {
    if (!paths || !paths.length) return;
    try {
      const infos = await B.inspectPaths(paths);
      const tabId = currentTab().id;
      const n = addInfos(infos, tabId);
      toast(n ? `Added ${n === 1 ? infos[0].name : n + ' apps'} to ${currentTab().name}` : 'Already in the launcher');
    } catch (e) {
      toast('Could not add: ' + e);
    }
  }

  function showDrop(on) {
    els.dropTab.textContent = currentTab().name;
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

  async function pick(filters) {
    state.busy++;
    try {
      const r = await B.pickFile(filters);
      return typeof r === 'string' ? r : r && r.path ? r.path : null;
    } catch (e) {
      toast(String(e));
      return null;
    } finally {
      setTimeout(() => state.busy--, 300);
    }
  }

  // ---------- modals ----------
  let onModalClose = null;
  function openModal(html, { wide = false, onClose = null } = {}) {
    closeCtx();
    els.modal.className = 'modal' + (wide ? ' wide' : '');
    els.modal.innerHTML = html;
    els.modalBackdrop.classList.add('show');
    onModalClose = onClose;
    return els.modal;
  }
  function closeModal() {
    if (!els.modalBackdrop.classList.contains('show')) return;
    els.modalBackdrop.classList.remove('show');
    hotkeyCapture = null;
    const cb = onModalClose;
    onModalClose = null;
    if (cb) cb();
  }
  els.modalBackdrop.addEventListener('mousedown', (e) => { if (e.target === els.modalBackdrop) closeModal(); });

  // ---------- edit dialog ----------
  function openEdit(app, isNew = false) {
    const d = JSON.parse(JSON.stringify(app));
    const m = openModal(`
      <h2>${isNew ? 'Add app' : 'Edit ' + esc(app.name)}</h2>
      <label class="field"><span>What to open: a program, shortcut, file, folder or link</span>
        <div class="row"><input type="text" class="grow" data-f="target" placeholder="C:\\Games\\game.exe  or  steam://rungameid/…"><button class="pill" data-a="browse">Browse…</button></div>
      </label>
      <label class="field"><span>Name</span><input type="text" data-f="name"></label>
      <div class="row">
        <label class="field grow"><span>Arguments (optional)</span><input type="text" data-f="args"></label>
        <label class="field grow"><span>Start in folder (optional)</span><input type="text" data-f="workDir"></label>
      </div>
      <div class="row">
        <label class="field grow"><span>Type</span>
          <select data-f="kind"><option value="game">Game</option><option value="app">App</option></select>
        </label>
        <div class="field grow"><span>Tile size</span>
          <div class="sizes">${['s', 'w', 't', 'l'].map((s) => `<button data-size="${s}" title="${SIZE_NAMES[s]}"><i class="sz sz-${s}"></i></button>`).join('')}</div>
        </div>
      </div>
      <div class="field"><span>Image</span>
        <div class="img-pick"><div class="img-preview" data-el="preview"></div>
          <div><button class="pill" data-a="image">Choose image…</button> <button class="pill" data-a="noimage">Use default</button>
          <p class="note">Portrait images (2:3) look best in the carousel.</p></div>
        </div>
      </div>
      <div class="field"><span>Show in tabs</span>
        <div class="chips">${config.tabs.map((t) => `<label class="chk"><input type="checkbox" data-tab="${t.id}">${esc(t.name)}</label>`).join('')}</div>
      </div>
      <p class="note bad" data-el="error"></p>
      <div class="footer">
        ${isNew ? '' : '<button class="pill danger left" data-a="delete">Remove</button>'}
        <button class="pill" data-a="cancel">Cancel</button>
        <button class="pill primary" data-a="save">${isNew ? 'Add' : 'Save'}</button>
      </div>`);

    const q = (s) => m.querySelector(s);
    m.querySelectorAll('[data-f]').forEach((inp) => {
      inp.value = d[inp.dataset.f] || (inp.dataset.f === 'kind' ? 'app' : '');
      inp.addEventListener('input', () => (d[inp.dataset.f] = inp.value));
      inp.addEventListener('change', () => (d[inp.dataset.f] = inp.value));
    });
    m.querySelectorAll('input[data-tab]').forEach((cb) => {
      cb.checked = d.tabs.includes(cb.dataset.tab);
      cb.addEventListener('change', () => {
        d.tabs = cb.checked ? [...d.tabs, cb.dataset.tab] : d.tabs.filter((t) => t !== cb.dataset.tab);
      });
    });
    const drawSizes = () => m.querySelectorAll('[data-size]').forEach((b) => b.classList.toggle('on', b.dataset.size === d.size));
    const drawPreview = () => {
      const p = d.image || d.cover || d.header || d.icon;
      const el = q('[data-el="preview"]');
      el.style.backgroundImage = p ? `url("${url(p)}")` : gradient({ ...d, name: d.name || '?' });
      el.style.backgroundSize = !d.image && !d.cover && !d.header && d.icon ? '60%' : 'cover';
      el.textContent = p ? '' : 'Default';
    };
    drawSizes();
    drawPreview();

    m.addEventListener('click', async (e) => {
      const sz = e.target.closest('[data-size]');
      if (sz) { d.size = sz.dataset.size; drawSizes(); return; }
      const act = e.target.closest('[data-a]')?.dataset.a;
      if (act === 'cancel') closeModal();
      if (act === 'browse') {
        const path = await pick(TARGET_FILTERS);
        if (!path) return;
        const [info] = await B.inspectPaths([path]);
        Object.assign(d, { target: info.target, key: info.key, icon: info.icon, cover: info.cover, hero: info.hero, header: info.header, source: info.source });
        if (!d.name) d.name = info.name;
        if (info.kind === 'game') d.kind = 'game';
        m.querySelectorAll('[data-f]').forEach((inp) => (inp.value = d[inp.dataset.f] || ''));
        drawPreview();
      }
      if (act === 'image') {
        const path = await pick(IMAGE_FILTERS);
        if (!path) return;
        try { d.image = await B.importImage(path); drawPreview(); } catch (err) { toast(String(err)); }
      }
      if (act === 'noimage') { delete d.image; drawPreview(); }
      if (act === 'delete') { closeModal(); removeApp(app); }
      if (act === 'save') {
        const err = !d.target.trim() ? 'Choose what to open.' : !d.name.trim() ? 'Give it a name.' : !d.tabs.length ? 'Pick at least one tab.' : '';
        q('[data-el="error"]').textContent = err;
        if (err) return;
        d.name = d.name.trim();
        d.target = d.target.trim();
        if (!d.key) d.key = 'path:' + d.target.toLowerCase();
        Object.assign(app, d);
        if (isNew) config.apps.push(app);
        save();
        closeModal();
        renderTabs();
        render();
      }
    });
    setTimeout(() => q(isNew ? '[data-f="target"]' : '[data-f="name"]').focus(), 30);
  }

  // ---------- import dialog ----------
  async function openImport(which) {
    const label = which === 'steam' ? 'Steam' : 'Epic';
    let cancelled = false;
    const m = openModal(`<h2>Import ${label} games</h2><p class="note">Looking for installed games…</p>`, { onClose: () => (cancelled = true) });
    let list;
    try {
      list = which === 'steam' ? await B.importSteam() : await B.importEpic();
    } catch (e) {
      if (!cancelled) m.innerHTML = `<h2>Import ${label} games</h2><p class="note bad">${esc(e)}</p><div class="footer"><button class="pill" data-a="close">Close</button></div>`;
      m.querySelector('[data-a="close"]')?.addEventListener('click', closeModal);
      return;
    }
    if (cancelled) return;
    if (!list.length) {
      m.innerHTML = `<h2>Import ${label} games</h2><p>No installed ${label} games were found on this PC.</p>
        <div class="footer"><button class="pill" data-a="close">Close</button></div>`;
      m.querySelector('[data-a="close"]').addEventListener('click', closeModal);
      return;
    }
    const keys = new Set(config.apps.map((a) => a.key));
    const gamesTab = config.tabs.find((t) => /game/i.test(t.name) || t.id === 'games') || currentTab();
    m.className = 'modal wide';
    m.innerHTML = `
      <h2>Import ${label} games</h2>
      <div class="row"><span class="note grow">${list.length} installed game${list.length > 1 ? 's' : ''} found.</span>
        <button class="pill" data-a="all">Select all</button><button class="pill" data-a="none">Select none</button></div>
      <div class="import-list">${list.map((g, i) => {
        const done = keys.has(g.key);
        const thumb = g.cover || g.header || g.icon;
        return `<label class="import-item${done ? ' added' : ''}">
          <input type="checkbox" data-i="${i}" ${done ? 'disabled' : 'checked'}>
          <span class="import-thumb" style="${thumb ? `background-image:url('${esc(url(thumb))}')` : ''}"></span>
          <span>${esc(g.name)}</span><span class="src">${done ? 'Already added' : ''}</span></label>`;
      }).join('')}</div>
      <div class="footer">
        <label class="row left" style="margin:0">Add to <select data-el="tab" style="width:160px">${config.tabs.map((t) => `<option value="${t.id}" ${t.id === gamesTab.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
        <button class="pill" data-a="close">Cancel</button>
        <button class="pill primary" data-a="add">Add</button>
      </div>`;
    const boxes = [...m.querySelectorAll('input[data-i]')].filter((b) => !b.disabled);
    const addBtn = m.querySelector('[data-a="add"]');
    const count = () => {
      const n = boxes.filter((b) => b.checked).length;
      addBtn.textContent = n ? `Add ${n} game${n > 1 ? 's' : ''}` : 'Add';
      addBtn.disabled = !n;
    };
    count();
    m.addEventListener('change', count);
    m.addEventListener('click', (e) => {
      const act = e.target.closest('[data-a]')?.dataset.a;
      if (act === 'all' || act === 'none') { boxes.forEach((b) => (b.checked = act === 'all')); count(); }
      if (act === 'close') closeModal();
      if (act === 'add') {
        const chosen = boxes.filter((b) => b.checked).map((b) => list[+b.dataset.i]);
        const tabId = m.querySelector('[data-el="tab"]').value;
        closeModal();
        const n = addInfos(chosen, tabId);
        setTab(tabId);
        toast(`Added ${n} game${n === 1 ? '' : 's'} to ${tabOf(tabId).name}`);
      }
    });
  }

  // ---------- settings ----------
  let hotkeyCapture = null;
  const MODIFIER_KEYS = ['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'];

  function keyName(code) {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit\d$/.test(code)) return code.slice(5);
    return code; // Space, F1…F24, ArrowUp, Backquote, …
  }

  async function openSettings() {
    const autostart = await B.getAutostart().catch(() => false);
    state.hotkey = await B.getHotkey().catch(() => state.hotkey);
    const m = openModal(`
      <h2>Settings</h2>
      <h3>Shortcut to open the launcher</h3>
      <div class="row"><div class="hotkey-box" tabindex="0" data-el="hotkey"></div><button class="pill" data-a="hotkey">Change</button></div>
      <p class="note" data-el="hkNote"></p>
      <h3>Startup</h3>
      <label class="switch"><input type="checkbox" data-el="autostart" ${autostart ? 'checked' : ''}> Start with Windows (stays in the tray until you call it)</label>
      <h3>Tabs</h3>
      <div data-el="tabs"></div>
      <button class="pill" data-a="addtab">+ Add tab</button>
      <h3>Import</h3>
      <div class="row"><button class="pill" data-import="steam">Import Steam games</button><button class="pill" data-import="epic">Import Epic games</button></div>
      <div class="footer">
        ${B.native ? '<button class="pill danger left" data-a="quit">Quit launcher</button>' : ''}
        <button class="pill primary" data-a="close">Done</button>
      </div>`, { onClose: () => { renderTabs(); render(); } });

    const q = (s) => m.querySelector(s);
    const hkBox = q('[data-el="hotkey"]');
    const hkNote = q('[data-el="hkNote"]');
    const drawHotkey = () => {
      hkBox.classList.remove('listening');
      hkBox.textContent = prettyKey(state.hotkey.hotkey);
      hkNote.className = 'note' + (state.hotkey.ok ? '' : ' bad');
      hkNote.textContent = state.hotkey.ok ? 'Works from anywhere in Windows.' : 'This shortcut is taken by another program. Pick a different one.';
    };
    drawHotkey();

    const listen = () => {
      hkBox.classList.add('listening');
      hkBox.textContent = 'Press the new shortcut…  (Esc to cancel)';
      hkNote.textContent = 'Use at least one of Ctrl, Alt, Shift or Win, plus a key.';
      hkNote.className = 'note';
      hotkeyCapture = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') { hotkeyCapture = null; drawHotkey(); return true; }
        if (MODIFIER_KEYS.includes(e.key)) return true;
        const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
        if (!mods.length && !/^F\d+$/.test(e.code)) { hkNote.textContent = 'Add Ctrl, Alt, Shift or Win to the key.'; return true; }
        const combo = [...mods, keyName(e.code)].join('+');
        hotkeyCapture = null;
        B.setHotkey(combo)
          .then((status) => { state.hotkey = status; config.hotkey = status.hotkey; save(); drawHotkey(); })
          .catch((err) => { drawHotkey(); hkNote.className = 'note bad'; hkNote.textContent = String(err); });
        return true;
      };
    };
    hkBox.addEventListener('click', listen);

    q('[data-el="autostart"]').addEventListener('change', (e) => {
      B.setAutostart(e.target.checked).catch((err) => { e.target.checked = !e.target.checked; toast(String(err)); });
    });

    const drawTabs = () => {
      q('[data-el="tabs"]').innerHTML = config.tabs.map((t, i) => `
        <div class="tab-row" data-id="${t.id}">
          <input type="text" class="grow" value="${esc(t.name)}" data-t="name">
          <select data-t="mode"><option value="tiles" ${t.mode === 'tiles' ? 'selected' : ''}>Tiles</option><option value="carousel" ${t.mode === 'carousel' ? 'selected' : ''}>Carousel</option></select>
          <button class="small-btn" data-t="up" title="Move left" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button class="small-btn" data-t="down" title="Move right" ${i === config.tabs.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="small-btn" data-t="del" title="Delete tab" ${config.tabs.length === 1 ? 'disabled' : ''}>✕</button>
        </div>`).join('');
    };
    drawTabs();

    q('[data-el="tabs"]').addEventListener('input', (e) => {
      const row = e.target.closest('.tab-row');
      if (!row || e.target.dataset.t !== 'name') return;
      tabOf(row.dataset.id).name = e.target.value || 'Untitled';
      save();
      renderTabs();
    });
    q('[data-el="tabs"]').addEventListener('change', (e) => {
      const row = e.target.closest('.tab-row');
      if (!row || e.target.dataset.t !== 'mode') return;
      tabOf(row.dataset.id).mode = e.target.value;
      save();
    });
    q('[data-el="tabs"]').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-t]');
      if (!btn) return;
      const id = btn.closest('.tab-row').dataset.id;
      const i = config.tabs.findIndex((t) => t.id === id);
      if (btn.dataset.t === 'up' || btn.dataset.t === 'down') {
        const j = i + (btn.dataset.t === 'up' ? -1 : 1);
        [config.tabs[i], config.tabs[j]] = [config.tabs[j], config.tabs[i]];
      }
      if (btn.dataset.t === 'del') {
        const [gone] = config.tabs.splice(i, 1);
        const fallback = config.tabs[0];
        let moved = 0;
        for (const a of config.apps) {
          if (!a.tabs.includes(gone.id)) continue;
          a.tabs = a.tabs.filter((t) => t !== gone.id);
          if (!a.tabs.length) { a.tabs = [fallback.id]; moved++; }
        }
        if (state.tab === gone.id) state.tab = fallback.id;
        if (moved) toast(`${moved} app${moved > 1 ? 's' : ''} moved to ${fallback.name}`);
      }
      save();
      drawTabs();
      renderTabs();
    });

    m.addEventListener('click', (e) => {
      const imp = e.target.closest('[data-import]');
      if (imp) return openImport(imp.dataset.import);
      const act = e.target.closest('[data-a]')?.dataset.a;
      if (act === 'hotkey') listen();
      if (act === 'addtab') {
        config.tabs.push({ id: uid(), name: 'New tab', mode: 'tiles' });
        save();
        drawTabs();
        renderTabs();
        const inputs = m.querySelectorAll('[data-t="name"]');
        inputs[inputs.length - 1].select();
      }
      if (act === 'close') closeModal();
      if (act === 'quit') B.quit();
    });
  }

  // ---------- toast ----------
  let toastTimer;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2600);
  }

  window.addEventListener('resize', () => { updateTabState(); if (currentMode() === 'carousel') layoutCarousel(); });

  // ---------- start ----------
  (async () => {
    const loaded = await B.loadConfig().catch(() => null);
    config = normalize(loaded);
    state.tab = config.tabs[0].id;
    state.hotkey = await B.getHotkey().catch(() => state.hotkey);
    renderTabs();
    render();
    B.onShown(onShown);
    B.onFocusChanged((focused) => {
      // Behave like a menu: clicking another window or Alt+Tab closes it.
      if (!focused && state.open && !state.busy && performance.now() - state.shownAt > 400) hide();
    });
    if (!loaded) save();
    B.getVersion().then((v) => ($('.brand').title = `HyperLauncher ${v}`)).catch(() => {});
    if (!state.hotkey.ok) toast(`${prettyKey(state.hotkey.hotkey)} is used by another program. Pick another shortcut in Settings.`);
    document.fonts && document.fonts.ready.then(updateTabState);
  })();
})();
