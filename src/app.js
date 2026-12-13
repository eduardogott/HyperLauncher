(() => {
  const B = window.Bridge;
  const { t } = I18n;
  if (B.native) document.body.classList.add('native');

  const $ = (s) => document.querySelector(s);
  const els = {
    launcher: $('#launcher'), tabs: $('#tabs'), indicator: $('#tabIndicator'),
    search: $('#search'), modeToggle: $('#modeToggle'), stage: $('#stage'), updateBtn: $('#updateBtn'),
    tilesView: $('#tilesView'), grid: $('#grid'), gridHead: $('#gridHead'), empty: $('#empty'), welcome: $('#welcome'),
    carouselView: $('#carouselView'), track: $('#track'), bgLayers: [...document.querySelectorAll('.bg-layer')],
    ciTitle: $('#ciTitle'), ciMeta: $('#ciMeta'), ciActions: $('#ciActions'),
    hints: $('#hints'), ctx: $('#ctx'), toast: $('#toast'), drop: $('#dropOverlay'), dropTab: $('#dropTab'),
    modalBackdrop: $('#modalBackdrop'), modal: $('#modal'), hintTitle: $('#hintTitle'),
    folderLayer: $('#folderLayer'), folderPanel: $('#folderPanel'), folderName: $('#folderName'), folderGrid: $('#folderGrid'),
  };

  const RECENT = '__recent';
  const RECENT_LIMIT = 16;
  const DEFAULT_TABS = [
    { id: 'games', mode: 'carousel' },
    { id: 'office', mode: 'tiles' },
    { id: 'tools', mode: 'tiles' },
  ];
  // Names version 0.1.0 saved for the default tabs; these now follow the interface language.
  const OLD_DEFAULT_NAMES = { games: 'Games', office: 'Office', tools: 'Tools' };
  const SIZES = ['s', 'w', 't', 'l'];
  const SCALES = [0.8, 0.9, 1, 1.1, 1.25, 1.35, 1.5, 1.75, 2];
  const COLUMNS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 16];
  const LANGS = [['en', 'English'], ['pt-BR', 'Português (Brasil)']];
  const ART_FIELDS = ['cover', 'hero', 'header', 'logo'];
  const sizeName = (s) => t('size' + s.toUpperCase());
  const imageFilters = () => [{ name: t('fImages'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }];
  const targetFilters = () => [
    { name: t('fPrograms'), extensions: ['exe', 'lnk', 'url', 'bat', 'cmd'] },
    { name: t('fAll'), extensions: ['*'] },
  ];

  let config;
  const state = {
    tab: null, query: '', open: true, selected: {}, bgIndex: 0, bgKey: null,
    shownAt: 0, busy: 0, hotkey: { hotkey: 'Ctrl+Alt+Space', ok: true }, ctxApp: null,
    folder: null, input: 'keys', monitorH: 1080, zoom: 1, update: null, version: '',
  };

  // ---------- helpers ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 10);
  const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const isFolder = (a) => a && a.kind === 'folder';
  const appById = (id) => config.apps.find((a) => a.id === id);
  const kidsOf = (f) => config.apps.filter((a) => a.folder === f.id);
  const folderName = (f) => f.name || t('folderDefault');
  const displayName = (a) => (isFolder(a) ? folderName(a) : a.name);
  const recentTab = {
    id: RECENT, virtual: true,
    get mode() { return config.recent.mode; },
    set mode(v) { config.recent.mode = v; },
  };
  const allTabs = () => (config.recent.show ? [recentTab, ...config.tabs] : config.tabs);
  const tabOf = (id) => allTabs().find((x) => x.id === id);
  const tabName = (tb) => (tb.id === RECENT ? t('tabRecent') : tb.name || (OLD_DEFAULT_NAMES[tb.id] ? t('tab_' + tb.id) : t('untitled')));
  const currentTab = () => tabOf(state.tab) || config.tabs[0];
  const homeTab = () => (currentTab().virtual ? config.tabs[0] : currentTab()); // where new apps go
  const currentMode = () => (state.query ? 'tiles' : currentTab().mode);
  const sel = () => state.selected[state.tab] ?? 0;
  const url = (p) => B.imageUrl(p);
  const initials = (name) => String(name).split(/[\s\-_.]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  const prettyKey = (k) => k.replace(/\+/g, ' + ');
  const ago = (a) => t('ago', { ts: a.lastLaunched, game: a.kind === 'game' });

  function normalize(c) {
    c = c && typeof c === 'object' ? c : {};
    if (!Array.isArray(c.tabs) || !c.tabs.length) c.tabs = DEFAULT_TABS.map((x) => ({ ...x, name: '' }));
    for (const tb of c.tabs) {
      tb.id = tb.id || uid();
      if (OLD_DEFAULT_NAMES[tb.id] && tb.name === OLD_DEFAULT_NAMES[tb.id]) tb.name = '';
      tb.mode = tb.mode === 'carousel' ? 'carousel' : 'tiles';
    }
    if (!Array.isArray(c.apps)) c.apps = [];
    for (const a of c.apps) {
      a.id = a.id || uid();
      a.tabs = (a.tabs || []).filter((x) => c.tabs.some((tb) => tb.id === x));
      if (!a.tabs.length) a.tabs = [c.tabs[0].id];
      a.size = a.size || 's';
      a.kind = a.kind || 'app';
    }
    const folders = new Set(c.apps.filter(isFolder).map((f) => f.id));
    for (const a of c.apps) if (a.folder && (isFolder(a) || !folders.has(a.folder))) delete a.folder;
    c.recent = { show: true, mode: 'tiles', ...(c.recent || {}) };
    c.version = 2;
    c.hotkey = c.hotkey || 'Ctrl+Alt+Space';
    c.language = c.language || 'auto';
    c.scale = c.scale ?? 'auto';
    c.columns = c.columns ?? 'auto';
    c.gamepadOpen = c.gamepadOpen ?? true;
    c.autoUpdate = c.autoUpdate ?? true;
    c.sgdbKey = c.sgdbKey || '';
    return c;
  }

  let saveTimer;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => B.saveConfig(config).catch((e) => toast(t('couldNotSave', { e: I18n.error(e) }))), 250);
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

  /** Small picture of an app, used inside folder tiles. */
  function mini(k) {
    const pic = k.image || k.cover || k.header;
    const inner = pic ? imgTag('art-img', pic) : k.icon ? imgTag('icon-img', k.icon) : `<span class="mini-glyph">${esc(k.glyph || initials(k.name))}</span>`;
    return `<span class="mini" style="--art:${esc(gradient(k))}">${inner}</span>`;
  }

  // ---------- which apps to show ----------
  const recentApps = () => config.apps
    .filter((a) => a.lastLaunched && !isFolder(a))
    .sort((a, b) => b.lastLaunched - a.lastLaunched)
    .slice(0, RECENT_LIMIT);

  function visibleApps() {
    if (state.query) return Search.search(config.apps.filter((a) => !isFolder(a) || kidsOf(a).length), state.query);
    if (state.tab === RECENT) return recentApps();
    return config.apps.filter((a) => !a.folder && a.tabs.includes(currentTab().id));
  }

  function countIn(tabId) {
    if (tabId === RECENT) return recentApps().length;
    return config.apps
      .filter((a) => !a.folder && a.tabs.includes(tabId))
      .reduce((n, a) => n + (isFolder(a) ? kidsOf(a).length : 1), 0);
  }

  // ---------- top bar ----------
  function renderTabs() {
    els.tabs.querySelectorAll('.tab').forEach((b) => b.remove());
    for (const tb of allTabs()) {
      const b = document.createElement('button');
      b.className = 'tab' + (tb.virtual ? ' virtual' : '');
      b.dataset.id = tb.id;
      b.innerHTML = `${esc(tabName(tb))}<span class="count">${countIn(tb.id)}</span>`;
      b.addEventListener('click', () => setTab(tb.id));
      els.tabs.append(b);
    }
    updateTabState();
  }

  function updateTabState() {
    let active;
    els.tabs.querySelectorAll('.tab').forEach((b) => {
      const on = b.dataset.id === currentTab().id;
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
    const tabs = allTabs();
    const i = tabs.findIndex((x) => x.id === currentTab().id);
    setTab(tabs[(i + dir + tabs.length) % tabs.length].id);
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
    if (!tabOf(state.tab)) state.tab = config.tabs[0].id;
    const mode = currentMode();
    updateTabState();
    els.tilesView.classList.toggle('active', mode === 'tiles');
    els.carouselView.classList.toggle('active', mode === 'carousel');
    els.welcome.classList.toggle('show', config.apps.length === 0);
    if (mode === 'tiles') renderTiles(); else renderCarousel();
    renderHints(mode);
  }

  function makeTile(a, i) {
    const b = document.createElement('button');
    b.dataset.id = a.id;
    b.title = displayName(a);
    b.style.setProperty('--art', gradient(a));
    b.style.animationDelay = Math.min(i * 15, 300) + 'ms';
    if (isFolder(a)) {
      const kids = kidsOf(a);
      const cap = { s: 4, w: 8, t: 8, l: 9 }[a.size] || 4;
      b.className = `tile folder ${a.size}`;
      b.innerHTML = `<span class="minis">${kids.slice(0, cap).map(mini).join('')}</span>
        <span class="label">${esc(folderName(a))}</span><span class="badge">${kids.length}</span>`;
    } else {
      const art = tileArt(a);
      const titleStyle = a.kind === 'game' && !a.icon ? 'game' : 'app';
      b.className = `tile ${a.size} ${titleStyle}${art ? ' has-art' : ''}`;
      b.innerHTML = `<span class="pattern"></span>
        ${art ? imgTag('art-img', art) : a.icon ? imgTag('icon-img', a.icon) : titleStyle === 'app' ? `<span class="glyph">${esc(a.glyph || initials(a.name))}</span>` : ''}
        <span class="label">${esc(a.name)}</span>
        ${a.source ? `<span class="badge">${esc(a.source)}</span>` : ''}`;
    }
    b.addEventListener('click', () => { if (!suppressClick) activate(a); });
    b.addEventListener('contextmenu', (e) => openCtx(e, a));
    return b;
  }

  function renderTiles() {
    const list = visibleApps();
    els.grid.innerHTML = '';
    els.gridHead.textContent = state.query ? t('results', { n: list.length, q: state.query }) : '';
    list.forEach((a, i) => els.grid.append(makeTile(a, i)));
    if (!state.query && !currentTab().virtual) {
      const add = document.createElement('button');
      add.className = 'tile s add';
      add.style.animationDelay = Math.min(list.length * 15, 300) + 'ms';
      add.innerHTML = `<span>+</span><small>${esc(t('addApp'))}</small>`;
      add.addEventListener('click', () => openEdit(newApp(), true));
      els.grid.append(add);
    }
    els.empty.textContent = state.query ? t('nothingMatches', { q: state.query }) : t('emptyRecent');
    els.empty.classList.toggle('show', (!!state.query || !!currentTab().virtual) && list.length === 0);
  }

  // ---------- carousel ----------
  function renderCarousel() {
    const list = visibleApps();
    els.track.innerHTML = '';
    list.forEach((a, i) => {
      const c = document.createElement('button');
      let inner = '<span class="pattern"></span>';
      c.style.setProperty('--art', gradient(a));
      if (isFolder(a)) {
        c.className = 'card folder-card';
        inner += `<span class="minis">${kidsOf(a).slice(0, 9).map(mini).join('')}</span><span class="cover-title">${esc(folderName(a))}</span>`;
      } else {
        const cover = a.image || a.cover;
        const wide = a.header || a.hero;
        c.className = 'card' + (cover ? ' has-art' : '');
        if (cover) inner += imgTag('art-img', cover);
        else if (wide) inner += imgTag('header-img', wide) + `<span class="cover-title">${esc(a.name)}</span>`;
        else if (a.icon) inner += imgTag('cover-icon', a.icon) + `<span class="cover-title">${esc(a.name)}</span>`;
        else if (a.kind !== 'game') inner += `<span class="cover-glyph">${esc(a.glyph || initials(a.name))}</span><span class="cover-title">${esc(a.name)}</span>`;
        else inner += `<span class="cover-title">${esc(a.name)}</span>`;
        if (a.source && !cover) inner += `<span class="badge">${esc(a.source)}</span>`;
      }
      c.innerHTML = inner;
      c.addEventListener('click', () => (i === sel() ? activate(a) : select(i)));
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
      const recent = currentTab().virtual;
      els.ciTitle.textContent = t(recent ? 'emptyRecentTitle' : 'emptyTitle');
      els.ciMeta.textContent = t(recent ? 'emptyRecent' : 'emptyMeta');
      els.ciActions.innerHTML = recent ? '' : `<button class="ghost-btn" data-import="steam">${esc(t('importSteam'))}</button>
        <button class="ghost-btn" data-import="epic">${esc(t('importEpic'))}</button>
        <button class="ghost-btn" data-act="add">${esc(t('addApp'))}</button>`;
      setBackground(null);
      return;
    }
    const s = (state.selected[state.tab] = clamp(sel(), 0, list.length - 1));

    const h = Math.max(200, Math.min(470, els.track.clientHeight * 0.9));
    const w = h * (2 / 3);
    els.track.style.setProperty('--card-h', h + 'px');
    els.track.style.setProperty('--card-w', w + 'px');
    const k = w / 300;
    const OFFSETS = [0, 290, 505, 690, 850, 990];
    const SCALE = [1, 0.74, 0.6, 0.5, 0.44, 0.4];
    const OPAC = [1, 0.8, 0.5, 0.25, 0, 0];
    cards.forEach((c, i) => {
      const d = i - s, ad = Math.min(Math.abs(d), 5);
      c.style.transform = `translate(-50%, -50%) translateX(${Math.sign(d) * OFFSETS[ad] * k}px) scale(${SCALE[ad]})`;
      c.style.opacity = OPAC[ad];
      c.style.zIndex = 100 - ad;
      c.style.pointerEvents = ad > 3 ? 'none' : '';
      c.tabIndex = d === 0 ? 0 : -1;
      c.classList.toggle('active', d === 0);
    });

    const a = list[s];
    if (a.logo && !isFolder(a)) {
      els.ciTitle.innerHTML = `<img class="ci-logo" src="${esc(url(a.logo))}" alt="${esc(a.name)}" draggable="false">`;
      els.ciTitle.querySelector('img').onerror = () => (els.ciTitle.textContent = a.name);
    } else {
      els.ciTitle.textContent = displayName(a);
    }
    const info = isFolder(a) ? [t('folderCount', { n: kidsOf(a).length })] : [a.source, ago(a)];
    els.ciMeta.textContent = [...info, `${s + 1} / ${list.length}`].filter(Boolean).join('  ·  ');
    const label = a.kind === 'game' ? '▶&nbsp; ' + esc(t('play')) : esc(t('open'));
    els.ciActions.innerHTML = `<button class="play-btn" data-act="play">${label}</button>
      <button class="ghost-btn" data-act="more" title="${esc(t('moreOptions'))}">•••</button>`;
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
    if (b.dataset.act === 'play') activate(a);
    if (b.dataset.act === 'more') openCtxAt(b, a, 'below');
  });

  function select(i) {
    state.selected[state.tab] = i;
    layoutCarousel();
  }

  function step(dir) {
    const n = visibleApps().length;
    if (n) select(clamp(sel() + dir, 0, n - 1));
  }

  // ---------- tile keyboard / controller navigation (spatial, works with mixed sizes) ----------
  const focusedTile = (container) => {
    const el = document.activeElement && document.activeElement.closest && document.activeElement.closest('.tile');
    return el && container.contains(el) ? el : null;
  };

  function moveFocus(key, container = els.grid) {
    const tiles = [...container.querySelectorAll('.tile')];
    if (!tiles.length) return;
    const cur = focusedTile(container);
    if (!cur) { tiles[0].focus(); return; }
    const r = cur.getBoundingClientRect();
    let best = null, bestScore = Infinity;
    for (const tl of tiles) {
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
  }

  // ---------- drag tiles: reorder, drop onto another tile to make a folder ----------
  let drag = null, suppressClick = false;
  function dragStart(e, inFolder) {
    const el = e.target.closest('.tile[data-id]');
    if (!el || e.button !== 0 || state.query || (!inFolder && currentTab().virtual)) return;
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
      const canMerge = !drag.inFolder && !isFolder(appById(drag.id));
      drag.mode = canMerge && rx > 0.25 && rx < 0.75 && ry > 0.2 && ry < 0.8 ? 'merge' : 'move';
      drag.after = rx > 0.5;
      drag.target.classList.toggle('merge-target', drag.mode === 'merge');
      drag.target.classList.toggle('drop-target', drag.mode === 'move');
    }
  });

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
    const moving = appById(d.id);
    if (d.inFolder && d.outside) return takeOutOfFolder(moving);
    if (!d.target) return;
    d.target.classList.remove('drop-target', 'merge-target');
    const target = appById(d.target.dataset.id);
    if (d.mode === 'merge') return isFolder(target) ? moveIntoFolder(moving, target) : makeFolder(target, moving);
    config.apps.splice(config.apps.indexOf(moving), 1);
    config.apps.splice(config.apps.indexOf(target) + (d.after ? 1 : 0), 0, moving);
    save();
    if (d.inFolder) renderFolder(); else renderTiles();
  });

  // ---------- folders ----------
  function makeFolder(target, ...apps) {
    const f = { id: uid(), kind: 'folder', name: '', size: 's', tabs: [...target.tabs] };
    config.apps.splice(config.apps.indexOf(target), 0, f);
    for (const a of [target, ...apps]) { a.folder = f.id; a.tabs = [...f.tabs]; }
    save();
    renderTabs();
    render();
    openFolder(f, { rename: true });
  }

  function moveIntoFolder(a, f) {
    a.folder = f.id;
    a.tabs = [...f.tabs];
    config.apps.splice(config.apps.indexOf(a), 1);
    config.apps.push(a); // last inside the folder
    save();
    renderTabs();
    render();
  }

  function takeOutOfFolder(a) {
    const f = appById(a.folder);
    delete a.folder;
    if (f) {
      a.tabs = [...f.tabs];
      config.apps.splice(config.apps.indexOf(a), 1);
      config.apps.splice(config.apps.indexOf(f) + 1, 0, a);
    }
    tidyFolders();
    save();
    renderTabs();
    render();
    if (state.folder) renderFolder();
  }

  function ungroup(f) {
    const kids = kidsOf(f);
    for (const a of kids) {
      delete a.folder;
      a.tabs = [...f.tabs];
      config.apps.splice(config.apps.indexOf(a), 1);
    }
    config.apps.splice(config.apps.indexOf(f), 1, ...kids); // the apps take the folder's place
    if (state.folder === f.id) closeFolder();
    save();
    renderTabs();
    render();
  }

  /** Empty folders disappear. */
  function tidyFolders() {
    for (const f of config.apps.filter(isFolder)) {
      if (kidsOf(f).length) continue;
      config.apps.splice(config.apps.indexOf(f), 1);
      if (state.folder === f.id) closeFolder();
    }
  }

  function openFolder(f, { rename = false } = {}) {
    closeCtx();
    state.folder = f.id;
    els.folderName.value = f.name || '';
    els.folderName.placeholder = t('folderDefault');
    renderFolder();
    els.folderLayer.classList.add('show');
    if (rename) {
      toast(t('folderMade'));
      setTimeout(() => { els.folderName.focus(); els.folderName.select(); }, 40);
    } else if (state.input === 'pad') {
      setTimeout(() => moveFocus('ArrowRight', els.folderGrid), 40);
    }
  }

  function renderFolder() {
    const f = appById(state.folder);
    if (!f) return closeFolder();
    els.folderGrid.innerHTML = '';
    kidsOf(f).forEach((a, i) => els.folderGrid.append(makeTile(a, i)));
  }

  function closeFolder() {
    if (!state.folder) return;
    state.folder = null;
    els.folderLayer.classList.remove('show');
    els.folderName.blur();
    if (config) render();
  }

  els.folderName.addEventListener('input', () => {
    const f = appById(state.folder);
    if (!f) return;
    f.name = els.folderName.value.trim();
    save();
  });
  els.folderLayer.addEventListener('click', (e) => { if (e.target === els.folderLayer && !suppressClick) closeFolder(); });

  // ---------- launch / show / hide ----------
  const activate = (a) => (isFolder(a) ? openFolder(a) : launch(a));

  async function launch(a, admin = false) {
    if (isFolder(a)) return openFolder(a);
    closeCtx();
    try {
      await B.launch(a, admin);
    } catch (e) {
      toast(I18n.error(e));
      return;
    }
    a.lastLaunched = Date.now();
    save();
    toast(t('launching', { name: a.name }));
    hide(t('launched', { name: a.name }));
  }

  function hide(title = t('hiddenTitle')) {
    if (!state.open) return;
    state.open = false;
    closeCtx();
    closeModal();
    closeFolder();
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
    state.query = '';
    els.search.value = '';
    els.launcher.classList.remove('hidden', 'enter');
    void els.launcher.offsetWidth;
    els.launcher.classList.add('enter');
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    renderTabs();
    render();
    refreshMonitor();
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

  // ---------- size (zoom) and columns ----------
  const autoScale = () => clamp(Math.round((state.monitorH / 1080) * 20) / 20, 1, 2);
  const effectiveScale = () => (config.scale === 'auto' ? autoScale() : +config.scale);
  function autoColumns() {
    const w = B.native ? innerWidth : innerWidth / state.zoom;
    return clamp(Math.floor((w * 0.72 + 10) / 128), 6, 14);
  }

  function applyColumns() {
    const cols = config.columns === 'auto' ? autoColumns() : +config.columns;
    document.documentElement.style.setProperty('--cols', cols);
  }

  function applyScale() {
    const s = effectiveScale();
    if (Math.abs(s - state.zoom) > 0.001) {
      state.zoom = s;
      B.setZoom(s).catch(() => {});
    }
    applyColumns();
  }

  async function refreshMonitor() {
    const h = await B.monitorHeight().catch(() => null);
    if (h) state.monitorH = h;
    applyScale();
  }

  function zoomStep(dir) {
    if (dir === 0) config.scale = 'auto';
    else {
      const cur = effectiveScale();
      const next = dir > 0 ? SCALES.find((s) => s > cur + 0.001) : [...SCALES].reverse().find((s) => s < cur - 0.001);
      if (next) config.scale = next;
    }
    save();
    applyScale();
    toast(t('scaleNow', { p: Math.round(effectiveScale() * 100) }));
  }

  // ---------- hints ----------
  function renderHints(mode) {
    const k = (s) => s.split('+').map((x) => `<kbd>${x}</kbd>`).join('');
    let items;
    if (state.input === 'pad') {
      const g = (...xs) => xs.map((x) => `<span class="pad pad-${x}">${x.toUpperCase()}</span>`).join('');
      items = [
        ['<span class="pad pad-dpad">✛</span>', t('hint.move')],
        [g('a'), t(mode === 'carousel' ? 'hint.play' : 'hint.open')],
        [g('b'), t('hint.back')],
        [g('x'), t('hint.options')],
        [g('y'), t('hint.switchView')],
        [g('lb', 'rb'), t('hint.tabs')],
      ];
    } else {
      items = mode === 'carousel'
        ? [[k('←') + k('→'), t('hint.browse')], [k('Enter'), t('hint.play')], [t('rightClick'), t('hint.options')]]
        : [[k('↑') + k('↓') + k('←') + k('→'), t('hint.move')], [k('Enter'), t('hint.open')], [t('drag'), t('hint.reorder')], [t('rightClick'), t('hint.resize')]]
          .filter(([, text]) => !(text === t('hint.reorder') && (state.query || currentTab().virtual)));
      items.push([k('Ctrl') + k('Tab'), t('hint.nextTab')], [k('Ctrl') + k('M'), t('hint.switchView')], [t('type'), t('hint.toSearch')], [k('Esc'), t('hint.close')]);
    }
    els.hints.innerHTML = items.map(([a, b]) => `<span>${a} ${esc(b)}</span>`).join('');
  }

  function setInput(kind) {
    if (state.input === kind) return;
    state.input = kind;
    document.body.classList.toggle('pad', kind === 'pad');
    renderHints(currentMode());
  }
  let lastMouse = null;
  window.addEventListener('mousemove', (e) => {
    if (lastMouse && Math.hypot(e.screenX - lastMouse[0], e.screenY - lastMouse[1]) > 4) setInput('keys');
    lastMouse = [e.screenX, e.screenY];
  });

  // ---------- keyboard ----------
  document.addEventListener('keydown', (e) => {
    setInput('keys');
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

    if (e.ctrlKey && ['Equal', 'NumpadAdd'].includes(e.code)) { e.preventDefault(); zoomStep(1); return; }
    if (e.ctrlKey && ['Minus', 'NumpadSubtract'].includes(e.code)) { e.preventDefault(); zoomStep(-1); return; }
    if (e.ctrlKey && ['Digit0', 'Numpad0'].includes(e.code)) { e.preventDefault(); zoomStep(0); return; }

    if (state.folder) {
      const inName = document.activeElement === els.folderName;
      if (e.key === 'Escape') { e.preventDefault(); closeFolder(); return; }
      if (inName) {
        if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); els.folderName.blur(); moveFocus('ArrowRight', els.folderGrid); }
        return;
      }
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); moveFocus(e.key, els.folderGrid); }
      return;
    }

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
      if (e.key === 'Enter') { e.preventDefault(); const first = visibleApps()[0]; if (first) activate(first); }
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      if (mode === 'carousel') { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); }
      else moveFocus(e.key);
      return;
    }
    if (e.key === 'Enter') {
      if (mode === 'carousel') { e.preventDefault(); const a = visibleApps()[sel()]; if (a) activate(a); }
      else if (!document.activeElement.closest('.tile')) { e.preventDefault(); const a = visibleApps()[0]; if (a) activate(a); }
      return;
    }
    // Type anywhere to search
    if ((e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && e.key !== ' ') || (e.key === 'Backspace' && state.query)) {
      els.search.focus();
    }
  });
  els.search.addEventListener('input', () => setQuery(els.search.value));

  // ---------- controller ----------
  const focusables = (root) => [...root.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]')]
    .filter((el) => el.getClientRects().length && !el.closest('[hidden]'));

  function focusStep(root, dir) {
    const list = focusables(root);
    if (!list.length) return;
    const i = list.indexOf(document.activeElement);
    const next = i < 0 ? list[0] : list[clamp(i + dir, 0, list.length - 1)];
    next.focus();
    next.scrollIntoView({ block: 'nearest' });
  }

  function padPress(root) {
    const el = document.activeElement;
    if (!el || !root.contains(el) || el === root) return focusStep(root, 1);
    if (el.tagName === 'SELECT') {
      el.selectedIndex = (el.selectedIndex + 1) % el.options.length;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (el.tagName === 'BUTTON' || el.type === 'checkbox') {
      el.click();
    }
  }

  function handlePad(btn) {
    const arrow = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[btn];
    const dir = { up: -1, left: -1, down: 1, right: 1 }[btn];

    for (const [open, root, close] of [
      [els.modalBackdrop.classList.contains('show'), els.modal, closeModal],
      [els.ctx.classList.contains('show'), els.ctx, closeCtx],
    ]) {
      if (!open) continue;
      if (dir) focusStep(root, dir);
      else if (btn === 'a') padPress(root);
      else if (btn === 'b') close();
      return;
    }

    if (state.folder) {
      const tile = focusedTile(els.folderGrid);
      if (arrow) moveFocus(arrow, els.folderGrid);
      else if (btn === 'a') tile ? tile.click() : moveFocus('ArrowRight', els.folderGrid);
      else if (btn === 'b') closeFolder();
      else if (btn === 'x' && tile) openCtxAt(tile, appById(tile.dataset.id));
      return;
    }

    if (document.activeElement === els.search) els.search.blur();
    const mode = currentMode();
    if (btn === 'lb') return cycleTab(-1);
    if (btn === 'rb') return cycleTab(1);
    if (btn === 'y') return setMode(mode === 'tiles' ? 'carousel' : 'tiles');
    if (btn === 'start') return openSettings();
    if (btn === 'b') return state.query ? setQuery('') : hide();
    if (mode === 'carousel') {
      const a = visibleApps()[sel()];
      if (btn === 'left') step(-1);
      if (btn === 'right') step(1);
      if (btn === 'a' && a) activate(a);
      if (btn === 'x' && a) openCtxAt(els.track.querySelector('.card.active') || els.ciActions, a);
      return;
    }
    const tile = focusedTile(els.grid);
    if (arrow) moveFocus(arrow);
    if (btn === 'a') tile ? tile.click() : moveFocus('ArrowRight');
    if (btn === 'x' && tile && tile.dataset.id) openCtxAt(tile, appById(tile.dataset.id));
  }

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
    m.style.left = clamp(e.clientX, 8, innerWidth - r.width - 8) + 'px';
    m.style.top = clamp(e.clientY, 8, innerHeight - r.height - 8) + 'px';
    if (state.input === 'pad') focusStep(m, 1);
  }

  function openCtxAt(el, a, where = 'center') {
    const r = el.getBoundingClientRect();
    const point = where === 'below' ? { clientX: r.left, clientY: r.bottom + 6 } : { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    openCtx({ preventDefault() {}, ...point }, a);
  }

  function drawCtx() {
    const a = state.ctxApp;
    const sizes = `<div class="ctx-label">${esc(t('ctxSize'))}</div>
      <div class="sizes">${SIZES.map((s) => `<button data-size="${s}" class="${a.size === s ? 'on' : ''}" title="${esc(sizeName(s))}"><i class="sz sz-${s}"></i></button>`).join('')}</div>`;
    const tabs = `<div class="ctx-label">${esc(t('ctxTabs'))}</div>
      ${config.tabs.map((tb) => `<label class="chk"><input type="checkbox" data-tab="${tb.id}" ${a.tabs.includes(tb.id) ? 'checked' : ''}>${esc(tabName(tb))}</label>`).join('')}`;
    const btn = (act, label, cls = '') => `<button data-act="${act}" class="${cls}">${esc(label)}</button>`;
    let html = `<div class="ctx-title">${esc(displayName(a))}</div>`;
    if (isFolder(a)) {
      html += btn('open', t('ctxOpenFolder')) + btn('rename', t('ctxRename')) + '<div class="sep"></div>' + sizes + tabs
        + '<div class="sep"></div>' + btn('ungroup', t('ctxUngroup'), 'danger');
    } else {
      html += btn('launch', a.kind === 'game' ? t('play') : t('open')) + btn('admin', t('ctxRunAdmin')) + btn('location', t('ctxLocation'));
      html += '<div class="sep"></div>' + sizes;
      if (a.folder) {
        html += '<div class="sep"></div>' + btn('unfolder', t('ctxOutOfFolder'));
      } else {
        html += tabs;
        const folders = config.apps.filter((f) => isFolder(f) && f.tabs.some((x) => a.tabs.includes(x))).slice(0, 6);
        html += `<div class="sep"></div><div class="ctx-label">${esc(t('ctxFolders'))}</div>` + btn('newfolder', t('ctxNewFolder'))
          + folders.map((f) => `<button data-into="${f.id}">${esc(t('ctxIntoFolder', { name: folderName(f) }))}</button>`).join('');
      }
      html += '<div class="sep"></div>' + btn('art', t('ctxArt')) + btn('edit', t('ctxEdit'));
      if (state.tab === RECENT && !state.query && a.lastLaunched) html += btn('forget', t('ctxForget'));
      html += btn('remove', t('ctxRemove'), 'danger');
    }
    els.ctx.innerHTML = html;
  }

  function refresh() {
    renderTabs();
    render();
    if (state.folder) renderFolder();
  }

  els.ctx.addEventListener('click', async (e) => {
    const a = state.ctxApp;
    if (!a) return;
    const sizeBtn = e.target.closest('[data-size]');
    const intoBtn = e.target.closest('[data-into]');
    const actBtn = e.target.closest('[data-act]');
    if (sizeBtn) {
      a.size = sizeBtn.dataset.size;
      save();
      drawCtx();
      if (state.input === 'pad') els.ctx.querySelector(`[data-size="${a.size}"]`).focus();
      if (currentMode() === 'tiles' || state.folder) refresh();
      else toast(t('sizeSet', { size: sizeName(a.size) }));
      return;
    }
    if (intoBtn) { closeCtx(); return moveIntoFolder(a, appById(intoBtn.dataset.into)); }
    if (!actBtn) return;
    const act = actBtn.dataset.act;
    closeCtx();
    if (act === 'launch') return launch(a);
    if (act === 'admin') return launch(a, true);
    if (act === 'location') return B.openLocation(a).then(() => hide()).catch((err) => toast(I18n.error(err)));
    if (act === 'edit') return openEdit(a);
    if (act === 'remove') return removeApp(a);
    if (act === 'art') return getArt(a);
    if (act === 'newfolder') return makeFolder(a);
    if (act === 'unfolder') return takeOutOfFolder(a);
    if (act === 'forget') { delete a.lastLaunched; save(); return refresh(); }
    if (act === 'open') return openFolder(a);
    if (act === 'rename') return openFolder(a, { rename: true });
    if (act === 'ungroup') ungroup(a);
  });

  els.ctx.addEventListener('change', (e) => {
    const cb = e.target.closest('input[data-tab]');
    const a = state.ctxApp;
    if (!cb || !a) return;
    const id = cb.dataset.tab;
    if (cb.checked) a.tabs.push(id);
    else if (a.tabs.length === 1) { cb.checked = true; toast(t('needTab')); return; }
    else a.tabs = a.tabs.filter((x) => x !== id);
    save();
    refresh();
  });

  function closeCtx() { els.ctx.classList.remove('show'); state.ctxApp = null; }
  document.addEventListener('mousedown', (e) => { if (!els.ctx.contains(e.target)) closeCtx(); });

  function removeApp(a) {
    if (isFolder(a)) return ungroup(a);
    config.apps.splice(config.apps.indexOf(a), 1);
    if (a.folder) tidyFolders();
    save();
    refresh();
    toast(t('removed', { name: a.name }));
  }

  // ---------- cover art from SteamGridDB ----------
  /** Copies found art onto an app. Bulk runs only fill gaps; an explicit request replaces. */
  function applyArt(a, art, replace) {
    let changed = 0;
    for (const f of ART_FIELDS) if (art[f] && (replace || !a[f])) { a[f] = art[f]; changed++; }
    return changed > 0;
  }

  async function getArt(a) {
    if (!config.sgdbKey) return toast(t('needKey'));
    toast(t('lookingArt', { name: a.name }));
    try {
      const art = await B.sgdbFetch(config.sgdbKey, a);
      applyArt(a, art, true);
      save();
      state.bgKey = null;
      refresh();
      toast(t('artFound', { game: art.game || a.name }));
    } catch (e) {
      toast(I18n.error(e));
    }
  }

  // ---------- adding apps ----------
  function newApp() {
    const home = homeTab();
    return { id: uid(), name: '', target: '', kind: home.mode === 'carousel' ? 'game' : 'app', size: 's', tabs: [home.id] };
  }

  /** Adds found apps to a tab, skipping ones already in the launcher. Returns how many were new. */
  function addInfos(infos, tabId) {
    let added = 0;
    for (const info of infos) {
      const existing = info.key && config.apps.find((a) => a.key === info.key);
      if (existing) {
        if (!existing.tabs.includes(tabId) && !existing.folder) existing.tabs.push(tabId);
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
      const home = homeTab();
      const n = addInfos(infos, home.id);
      toast(n ? t('added', { n, name: infos[0].name, tab: tabName(home) }) : t('alreadyIn'));
    } catch (e) {
      toast(t('couldNotAdd', { e: I18n.error(e) }));
    }
  }

  function showDrop(on) {
    els.dropTab.textContent = tabName(homeTab());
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
      toast(I18n.error(e));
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
    if (state.input === 'pad') setTimeout(() => focusStep(els.modal, 1), 30);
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
          <div class="sizes">${SIZES.map((s) => `<button data-size="${s}" title="${esc(sizeName(s))}"><i class="sz sz-${s}"></i></button>`).join('')}</div>
        </div>
      </div>
      <div class="field"><span>${esc(t('fImage'))}</span>
        <div class="img-pick"><div class="img-preview" data-el="preview"></div>
          <div><button class="pill" data-a="image">${esc(t('chooseImage'))}</button> <button class="pill" data-a="sgdb">${esc(t('findOnline'))}</button> <button class="pill" data-a="noimage">${esc(t('useDefault'))}</button>
          <p class="note" data-el="imgNote">${esc(t('portraitNote'))}</p></div>
        </div>
      </div>
      <div class="field"><span>${esc(t('ctxTabs'))}</span>
        <div class="chips">${config.tabs.map((tb) => `<label class="chk"><input type="checkbox" data-tab="${tb.id}">${esc(tabName(tb))}</label>`).join('')}</div>
      </div>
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
      el.style.backgroundImage = p ? `url("${url(p)}")` : gradient({ ...d, name: d.name || '?' });
      el.style.backgroundSize = !d.image && !d.cover && !d.header && d.icon ? '60%' : 'cover';
      el.textContent = p ? '' : t('defaultLbl');
    };
    drawSizes();
    drawPreview();

    m.addEventListener('click', async (e) => {
      const sz = e.target.closest('[data-size]');
      if (sz) { d.size = sz.dataset.size; drawSizes(); return; }
      const act = e.target.closest('[data-a]')?.dataset.a;
      if (act === 'cancel') closeModal();
      if (act === 'browse') {
        const path = await pick(targetFilters());
        if (!path) return;
        const [info] = await B.inspectPaths([path]);
        Object.assign(d, { target: info.target, key: info.key, icon: info.icon, cover: info.cover, hero: info.hero, header: info.header, source: info.source });
        if (!d.name) d.name = info.name;
        if (info.kind === 'game') d.kind = 'game';
        fillFields();
        drawPreview();
      }
      if (act === 'image') {
        const path = await pick(imageFilters());
        if (!path) return;
        try { d.image = await B.importImage(path); drawPreview(); } catch (err) { toast(I18n.error(err)); }
      }
      if (act === 'sgdb') {
        const note = q('[data-el="imgNote"]');
        if (!config.sgdbKey) { note.textContent = t('needKey'); return; }
        if (!d.name.trim()) { q('[data-el="error"]').textContent = t('errName'); return; }
        note.textContent = t('lookingArt', { name: d.name });
        try {
          const art = await B.sgdbFetch(config.sgdbKey, d);
          applyArt(d, art, true);
          delete d.image;
          note.textContent = t('artFound', { game: art.game || d.name });
          drawPreview();
        } catch (err) {
          note.textContent = I18n.error(err);
        }
      }
      if (act === 'noimage') { delete d.image; drawPreview(); }
      if (act === 'delete') { closeModal(); removeApp(app); }
      if (act === 'save') {
        const err = !d.target.trim() ? t('errTarget') : !d.name.trim() ? t('errName') : !d.tabs.length ? t('errTabs') : '';
        q('[data-el="error"]').textContent = err;
        if (err) return;
        d.name = d.name.trim();
        d.target = d.target.trim();
        d.aliases = (d.aliases || '').trim();
        if (!d.key) d.key = 'path:' + d.target.toLowerCase();
        Object.assign(app, d);
        if (!app.image) delete app.image;
        if (isNew) config.apps.push(app);
        save();
        closeModal();
        state.bgKey = null;
        refresh();
      }
    });
    if (state.input !== 'pad') setTimeout(() => q(isNew ? '[data-f="target"]' : '[data-f="name"]').focus(), 30);
  }

  // ---------- import dialog ----------
  async function openImport(which) {
    const store = which === 'steam' ? 'Steam' : 'Epic';
    const title = `<h2>${esc(t('importTitle', { store }))}</h2>`;
    let cancelled = false;
    const m = openModal(`${title}<p class="note">${esc(t('looking'))}</p>`, { onClose: () => (cancelled = true) });
    const closeBtn = `<div class="footer"><button class="pill" data-a="close">${esc(t('close'))}</button></div>`;
    let list;
    try {
      list = which === 'steam' ? await B.importSteam() : await B.importEpic();
    } catch (e) {
      if (cancelled) return;
      m.innerHTML = `${title}<p class="note bad">${esc(I18n.error(e))}</p>${closeBtn}`;
      m.querySelector('[data-a="close"]').addEventListener('click', closeModal);
      return;
    }
    if (cancelled) return;
    if (!list.length) {
      m.innerHTML = `${title}<p>${esc(t('noneFound', { store }))}</p>${closeBtn}`;
      m.querySelector('[data-a="close"]').addEventListener('click', closeModal);
      return;
    }
    const keys = new Set(config.apps.map((a) => a.key));
    const gamesTab = config.tabs.find((x) => x.id === 'games' || /game|jogo/i.test(tabName(x))) || homeTab();
    m.className = 'modal wide';
    m.innerHTML = `${title}
      <div class="row"><span class="note grow">${esc(t('found', { n: list.length }))}</span>
        <button class="pill" data-a="all">${esc(t('selectAll'))}</button><button class="pill" data-a="none">${esc(t('selectNone'))}</button></div>
      <div class="import-list">${list.map((g, i) => {
        const done = keys.has(g.key);
        const thumb = g.cover || g.header || g.icon;
        return `<label class="import-item${done ? ' added' : ''}">
          <input type="checkbox" data-i="${i}" ${done ? 'disabled' : 'checked'}>
          <span class="import-thumb" style="${thumb ? `background-image:url('${esc(url(thumb))}')` : ''}"></span>
          <span>${esc(g.name)}</span><span class="src">${done ? esc(t('alreadyAdded')) : ''}</span></label>`;
      }).join('')}</div>
      <div class="footer">
        <label class="row left" style="margin:0">${esc(t('addTo'))} <select data-el="tab" style="width:160px">${config.tabs.map((tb) => `<option value="${tb.id}" ${tb.id === gamesTab.id ? 'selected' : ''}>${esc(tabName(tb))}</option>`).join('')}</select></label>
        <button class="pill" data-a="close">${esc(t('cancel'))}</button>
        <button class="pill primary" data-a="add">${esc(t('add'))}</button>
      </div>`;
    const boxes = [...m.querySelectorAll('input[data-i]')].filter((b) => !b.disabled);
    const addBtn = m.querySelector('[data-a="add"]');
    const count = () => {
      const n = boxes.filter((b) => b.checked).length;
      addBtn.textContent = t('addGames', { n });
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
        toast(t('addedGames', { n, tab: tabName(tabOf(tabId)) }));
      }
    });
  }

  // ---------- updates ----------
  async function checkUpdate() {
    const u = await B.checkUpdate();
    state.update = u || null;
    drawUpdateBtn();
    return state.update;
  }

  function drawUpdateBtn() {
    els.updateBtn.hidden = !state.update;
    if (state.update) els.updateBtn.textContent = t('updateBtn', { v: state.update.version });
  }
  els.updateBtn.addEventListener('click', () => openUpdate());

  function openUpdate() {
    const u = state.update;
    if (!u) return;
    const m = openModal(`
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
      if (act === 'later') closeModal();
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
  }

  // ---------- settings ----------
  let hotkeyCapture = null;
  const MODIFIER_KEYS = ['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'];

  function keyName(code) {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit\d$/.test(code)) return code.slice(5);
    return code; // Space, F1…F24, ArrowUp, Backquote, …
  }

  function applyLanguage() {
    I18n.set(config.language);
    B.setTrayLanguage(I18n.lang).catch(() => {});
    renderTabs();
    render();
    drawUpdateBtn();
  }

  async function openSettings() {
    const autostart = await B.getAutostart().catch(() => false);
    state.hotkey = await B.getHotkey().catch(() => state.hotkey);
    const opt = (value, label, current) => `<option value="${value}" ${String(current) === String(value) ? 'selected' : ''}>${esc(label)}</option>`;
    const switchRow = (el, label, on) => `<label class="switch"><input type="checkbox" data-el="${el}" ${on ? 'checked' : ''}> ${esc(label)}</label>`;
    const m = openModal(`
      <h2>${esc(t('settings'))}</h2>
      <h3>${esc(t('sLook'))}</h3>
      <div class="row">
        <label class="field grow"><span>${esc(t('language'))}</span><select data-el="language">
          ${opt('auto', t('langAuto'), config.language)}${LANGS.map(([v, n]) => opt(v, n, config.language)).join('')}</select></label>
        <label class="field grow"><span>${esc(t('scaleLbl'))}</span><select data-el="scale">
          ${opt('auto', t('scaleAuto', { p: Math.round(autoScale() * 100) }), config.scale)}${SCALES.map((s) => opt(s, Math.round(s * 100) + '%', config.scale)).join('')}</select></label>
        <label class="field grow"><span>${esc(t('columnsLbl'))}</span><select data-el="columns">
          ${opt('auto', t('columnsAuto', { n: autoColumns() }), config.columns)}${COLUMNS.map((c) => opt(c, c, config.columns)).join('')}</select></label>
      </div>
      <p class="note">${esc(t('scaleNote'))}</p>
      ${switchRow('recent', t('showRecent'), config.recent.show)}
      <h3>${esc(t('sShortcut'))}</h3>
      <div class="row"><div class="hotkey-box" tabindex="0" data-el="hotkey"></div><button class="pill" data-a="hotkey">${esc(t('change'))}</button></div>
      <p class="note" data-el="hkNote"></p>
      <h3>${esc(t('sController'))}</h3>
      ${switchRow('gamepad', t('padOpen'), config.gamepadOpen)}
      <p class="note">${esc(t('padNote'))}</p>
      <h3>${esc(t('sStartup'))}</h3>
      ${switchRow('autostart', t('autostart'), autostart)}
      <h3>${esc(t('sTabs'))}</h3>
      <div data-el="tabs"></div>
      <button class="pill" data-a="addtab">${esc(t('addTab'))}</button>
      <h3>${esc(t('sArt'))}</h3>
      <label class="field"><span>${esc(t('sgdbKey'))}</span><input type="password" data-el="sgdbKey" placeholder="${esc(t('sgdbKeyPh'))}" autocomplete="off" spellcheck="false"></label>
      <p class="note">${esc(t('sgdbNote'))}</p>
      <div class="row" style="margin-top:10px"><button class="pill" data-a="fetchart">${esc(t('fetchMissing'))}</button><span class="note grow" data-el="artNote"></span></div>
      <h3>${esc(t('sImport'))}</h3>
      <div class="row"><button class="pill" data-import="steam">${esc(t('importSteam'))}</button><button class="pill" data-import="epic">${esc(t('importEpic'))}</button></div>
      <h3>${esc(t('sUpdates'))}</h3>
      ${switchRow('autoUpdate', t('autoUpdate'), config.autoUpdate)}
      <div class="row" style="margin-top:10px"><button class="pill" data-a="checkupdate">${esc(t('checkNow'))}</button><span class="note grow" data-el="updNote">HyperLauncher ${esc(state.version)}</span></div>
      <div class="footer">
        ${B.native ? `<button class="pill danger left" data-a="quit">${esc(t('quit'))}</button>` : ''}
        <button class="pill primary" data-a="close">${esc(t('done'))}</button>
      </div>`, { onClose: () => refresh() });

    const q = (s) => m.querySelector(s);
    q('[data-el="sgdbKey"]').value = config.sgdbKey;

    // Appearance
    q('[data-el="language"]').addEventListener('change', (e) => {
      config.language = e.target.value;
      save();
      applyLanguage();
      closeModal();
      openSettings();
    });
    q('[data-el="scale"]').addEventListener('change', (e) => {
      config.scale = e.target.value === 'auto' ? 'auto' : +e.target.value;
      save();
      applyScale();
    });
    q('[data-el="columns"]').addEventListener('change', (e) => {
      config.columns = e.target.value === 'auto' ? 'auto' : +e.target.value;
      save();
      applyColumns();
    });
    q('[data-el="recent"]').addEventListener('change', (e) => {
      config.recent.show = e.target.checked;
      if (!config.recent.show && state.tab === RECENT) state.tab = config.tabs[0].id;
      save();
      renderTabs();
    });

    // Shortcut
    const hkBox = q('[data-el="hotkey"]');
    const hkNote = q('[data-el="hkNote"]');
    const drawHotkey = () => {
      hkBox.classList.remove('listening');
      hkBox.textContent = prettyKey(state.hotkey.hotkey);
      hkNote.className = 'note' + (state.hotkey.ok ? '' : ' bad');
      hkNote.textContent = state.hotkey.ok ? t('hkOk') : t('hkTaken');
    };
    drawHotkey();

    const listen = () => {
      hkBox.classList.add('listening');
      hkBox.textContent = t('hkPress');
      hkNote.textContent = t('hkNeedMod');
      hkNote.className = 'note';
      hotkeyCapture = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') { hotkeyCapture = null; drawHotkey(); return true; }
        if (MODIFIER_KEYS.includes(e.key)) return true;
        const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
        if (!mods.length && !/^F\d+$/.test(e.code)) { hkNote.textContent = t('hkAddMod'); return true; }
        const combo = [...mods, keyName(e.code)].join('+');
        hotkeyCapture = null;
        B.setHotkey(combo)
          .then((status) => { state.hotkey = status; config.hotkey = status.hotkey; save(); drawHotkey(); })
          .catch((err) => { drawHotkey(); hkNote.className = 'note bad'; hkNote.textContent = I18n.error(err); });
        return true;
      };
    };
    hkBox.addEventListener('click', listen);

    // Controller, startup, updates
    q('[data-el="gamepad"]').addEventListener('change', (e) => {
      config.gamepadOpen = e.target.checked;
      save();
      B.setGamepadOpen(config.gamepadOpen).catch(() => {});
    });
    q('[data-el="autostart"]').addEventListener('change', (e) => {
      B.setAutostart(e.target.checked).catch((err) => { e.target.checked = !e.target.checked; toast(I18n.error(err)); });
    });
    q('[data-el="autoUpdate"]').addEventListener('change', (e) => {
      config.autoUpdate = e.target.checked;
      save();
    });

    // Cover art
    const keyInput = q('[data-el="sgdbKey"]');
    keyInput.addEventListener('input', () => { config.sgdbKey = keyInput.value.trim(); save(); });
    const artNote = q('[data-el="artNote"]');
    async function fetchMissing(btn) {
      artNote.className = 'note grow';
      if (!config.sgdbKey) { artNote.textContent = t('needKey'); return; }
      const todo = config.apps.filter((a) => a.kind === 'game' && !a.cover && !a.image);
      if (!todo.length) { artNote.textContent = t('nothingMissing'); return; }
      btn.disabled = true;
      let found = 0;
      for (let i = 0; i < todo.length; i++) {
        artNote.textContent = t('fetching', { i: i + 1, n: todo.length });
        try {
          if (applyArt(todo[i], await B.sgdbFetch(config.sgdbKey, todo[i]), false)) found++;
        } catch (e) {
          if (/^sgdb_(key|net)/.test(String(e))) { // no point trying the others
            artNote.className = 'note grow bad';
            artNote.textContent = I18n.error(e);
            break;
          }
        }
      }
      save();
      state.bgKey = null;
      if (!artNote.classList.contains('bad')) artNote.textContent = t('fetchDone', { n: found });
      btn.disabled = false;
    }

    // Tabs
    const drawTabs = () => {
      q('[data-el="tabs"]').innerHTML = config.tabs.map((tb, i) => `
        <div class="tab-row" data-id="${tb.id}">
          <input type="text" class="grow" value="${esc(tabName(tb))}" data-t="name">
          <select data-t="mode"><option value="tiles" ${tb.mode === 'tiles' ? 'selected' : ''}>${esc(t('tilesLbl'))}</option><option value="carousel" ${tb.mode === 'carousel' ? 'selected' : ''}>${esc(t('carouselLbl'))}</option></select>
          <button class="small-btn" data-t="up" title="${esc(t('moveLeft'))}" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button class="small-btn" data-t="down" title="${esc(t('moveRight'))}" ${i === config.tabs.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="small-btn" data-t="del" title="${esc(t('deleteTab'))}" ${config.tabs.length === 1 ? 'disabled' : ''}>✕</button>
        </div>`).join('');
    };
    drawTabs();
    const realTab = (id) => config.tabs.find((x) => x.id === id);

    q('[data-el="tabs"]').addEventListener('input', (e) => {
      const row = e.target.closest('.tab-row');
      if (!row || e.target.dataset.t !== 'name') return;
      realTab(row.dataset.id).name = e.target.value.trim();
      save();
      renderTabs();
    });
    q('[data-el="tabs"]').addEventListener('change', (e) => {
      const row = e.target.closest('.tab-row');
      if (!row || e.target.dataset.t !== 'mode') return;
      realTab(row.dataset.id).mode = e.target.value;
      save();
    });
    q('[data-el="tabs"]').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-t]');
      if (!btn) return;
      const id = btn.closest('.tab-row').dataset.id;
      const i = config.tabs.findIndex((x) => x.id === id);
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
          a.tabs = a.tabs.filter((x) => x !== gone.id);
          if (!a.tabs.length) { a.tabs = [fallback.id]; if (!a.folder) moved++; }
        }
        if (state.tab === gone.id) state.tab = fallback.id;
        if (moved) toast(t('appsMoved', { n: moved, tab: tabName(fallback) }));
      }
      save();
      drawTabs();
      renderTabs();
    });

    m.addEventListener('click', async (e) => {
      const imp = e.target.closest('[data-import]');
      if (imp) return openImport(imp.dataset.import);
      const btn = e.target.closest('[data-a]');
      const act = btn?.dataset.a;
      if (act === 'hotkey') listen();
      if (act === 'addtab') {
        config.tabs.push({ id: uid(), name: t('newTab'), mode: 'tiles' });
        save();
        drawTabs();
        renderTabs();
        const inputs = m.querySelectorAll('[data-t="name"]');
        inputs[inputs.length - 1].select();
      }
      if (act === 'fetchart') fetchMissing(btn);
      if (act === 'checkupdate') {
        const note = q('[data-el="updNote"]');
        note.className = 'note grow';
        note.textContent = t('checking');
        try {
          const u = await checkUpdate();
          if (u) { closeModal(); openUpdate(); } else note.textContent = t('upToDate', { v: state.version });
        } catch (err) {
          note.className = 'note grow bad';
          note.textContent = I18n.error(err);
        }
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

  window.addEventListener('resize', () => {
    updateTabState();
    applyColumns();
    if (currentMode() === 'carousel') layoutCarousel();
  });

  // ---------- start ----------
  (async () => {
    const loaded = await B.loadConfig().catch(() => null);
    I18n.setSystem(await B.systemLocale().catch(() => null));
    I18n.set(loaded && loaded.language);
    config = normalize(loaded);
    tidyFolders();
    state.tab = config.tabs[0].id;
    state.hotkey = await B.getHotkey().catch(() => state.hotkey);
    B.setTrayLanguage(I18n.lang).catch(() => {});
    B.setGamepadOpen(config.gamepadOpen).catch(() => {});
    await refreshMonitor();
    renderTabs();
    render();
    B.onShown(onShown);
    B.onFocusChanged((focused) => {
      // Behave like a menu: clicking another window or Alt+Tab closes it.
      if (!focused && state.open && !state.busy && performance.now() - state.shownAt > 400) hide();
    });
    B.onGamepad((btn) => {
      if (!state.open) return;
      setInput('pad');
      handlePad(btn);
    });
    if (!loaded) save();
    B.getVersion().then((v) => { state.version = v; $('.brand').title = `HyperLauncher ${v}`; }).catch(() => {});
    if (!state.hotkey.ok) toast(t('hkStartupTaken', { key: prettyKey(state.hotkey.hotkey) }));
    if (B.native) {
      const auto = () => config.autoUpdate && checkUpdate().catch(() => {});
      setTimeout(auto, 8000);
      setInterval(auto, 6 * 3600 * 1000);
    }
    document.fonts && document.fonts.ready.then(updateTabState);
  })();
})();
