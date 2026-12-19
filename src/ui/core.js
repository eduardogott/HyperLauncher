// Shared state, settings and helpers for the interface. Every file in ui/ adds its
// functions to window.HL and calls the others through it, so the order of the <script>
// tags only matters for this file, which must come first, and main.js, which must be last.
window.HL = (() => {
  const B = window.Bridge;
  const { t } = I18n;
  const $ = (s) => document.querySelector(s);
  const els = {
    launcher: $('#launcher'), tabs: $('#tabs'), indicator: $('#tabIndicator'),
    search: $('#search'), modeToggle: $('#modeToggle'), stage: $('#stage'), sortBtn: $('#sortBtn'),
    updateBtn: $('#updateBtn'), newBtn: $('#newBtn'), missingBtn: $('#missingBtn'),
    tilesView: $('#tilesView'), grid: $('#grid'), gridHead: $('#gridHead'), empty: $('#empty'), welcome: $('#welcome'),
    carouselView: $('#carouselView'), track: $('#track'), bgLayers: [...document.querySelectorAll('.bg-layer')], wall: $('#wall'),
    ciTitle: $('#ciTitle'), ciMeta: $('#ciMeta'), ciActions: $('#ciActions'),
    hints: $('#hints'), ctx: $('#ctx'), toast: $('#toast'), drop: $('#dropOverlay'), dropTab: $('#dropTab'),
    modalBackdrop: $('#modalBackdrop'), modal: $('#modal'), hintTitle: $('#hintTitle'),
    statusBar: $('#statusBar'), qpanel: $('#qpanel'), announce: $('#announce'),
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
  const TEXT_SCALES = [0.9, 1, 1.15, 1.3, 1.5];
  const SCALES = [0.8, 0.9, 1, 1.1, 1.25, 1.35, 1.5, 1.75, 2];
  const COLUMNS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 16];
  const LANGS = [['en', 'English'], ['pt-BR', 'Português (Brasil)']];
  const ART_FIELDS = ['cover', 'hero', 'header', 'logo'];
  const ACCENTS = ['#7c9cff', '#c77dff', '#5eead4', '#4ade80', '#facc15', '#fb923c', '#f87171', '#f472b6'];
  const GAME_STORES = ['steam', 'epic', 'gog', 'ea', 'ubisoft', 'battlenet', 'itch', 'xbox'];
  const STORE_NAMES = {
    steam: 'Steam', epic: 'Epic', gog: 'GOG', ea: 'EA', ubisoft: 'Ubisoft Connect',
    battlenet: 'Battle.net', itch: 'itch.io', xbox: 'Xbox',
  };

  const state = {
    tab: null, query: '', open: true, selected: {}, bgIndex: 0, bgKey: null,
    shownAt: 0, busy: 0, hotkey: { hotkey: 'Ctrl+Alt+Space', ok: true }, ctxApp: null,
    folder: null, input: 'keys', padKind: 'xbox', monitorH: 1080, zoom: 1, update: null, version: '',
    running: new Set(), missing: new Set(), missingDismissed: false, newFound: [],
    status: null, media: null, ignoreKeysUntil: 0,
  };

  const H = {
    B, t, $, els, state, config: null,
    RECENT, RECENT_LIMIT, OLD_DEFAULT_NAMES, SIZES, SCALES, TEXT_SCALES, COLUMNS, LANGS, ART_FIELDS, ACCENTS, GAME_STORES, STORE_NAMES,
  };

  // ---------- small helpers ----------
  H.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  H.uid = () => Math.random().toString(36).slice(2, 10);
  H.hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  H.clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  H.url = (p) => B.imageUrl(p);
  H.initials = (name) => String(name).split(/[\s\-_.]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  H.prettyKey = (k) => k.replace(/\+/g, ' + ');
  H.sizeName = (s) => t('size' + s.toUpperCase());
  H.imageFilters = () => [{ name: t('fImages'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }];
  H.targetFilters = () => [
    { name: t('fPrograms'), extensions: ['exe', 'lnk', 'url', 'bat', 'cmd'] },
    { name: t('fAll'), extensions: ['*'] },
  ];

  // ---------- apps, folders and tabs ----------
  H.isFolder = (a) => !!a && a.kind === 'folder';
  H.isQuick = (a) => !!a && a.kind === 'quick';
  H.appById = (id) => H.config.apps.find((a) => a.id === id);
  H.kidsOf = (f) => H.config.apps.filter((a) => a.folder === f.id);
  H.folderName = (f) => f.name || t('folderDefault');
  H.displayName = (a) => (H.isFolder(a) ? H.folderName(a) : a.name);
  H.ago = (a) => t('ago', { ts: a.lastLaunched, game: a.kind === 'game' });

  const recentTab = {
    id: RECENT, virtual: true,
    get mode() { return H.config.recent.mode; },
    set mode(v) { H.config.recent.mode = v; },
    get sort() { return H.config.recent.sort; },
    set sort(v) { H.config.recent.sort = v; },
  };
  H.allTabs = () => (H.config.recent.show ? [recentTab, ...H.config.tabs] : H.config.tabs);
  H.tabOf = (id) => H.allTabs().find((x) => x.id === id);
  H.tabName = (tb) => (tb.id === RECENT ? t('tabRecent') : tb.name || (OLD_DEFAULT_NAMES[tb.id] ? t('tab_' + tb.id) : t('untitled')));
  H.currentTab = () => H.tabOf(state.tab) || H.config.tabs[0];
  H.homeTab = () => (H.currentTab().virtual ? H.config.tabs[0] : H.currentTab()); // where new apps go
  H.gamesTab = () => H.config.tabs.find((x) => x.id === 'games' || /game|jogo/i.test(H.tabName(x))) || H.homeTab();
  H.currentMode = () => (state.query ? 'tiles' : H.currentTab().mode);
  H.sel = () => state.selected[state.tab] ?? 0;

  H.recentApps = () => {
    const apps = H.config.apps.filter((a) => !H.isFolder(a));
    if (H.config.recent.sort === 'playtime') {
      const played = apps.filter((a) => a.playtime > 0).sort((a, b) => b.playtime - a.playtime);
      if (played.length) return played.slice(0, RECENT_LIMIT);
    }
    return apps.filter((a) => a.lastLaunched).sort((a, b) => b.lastLaunched - a.lastLaunched).slice(0, RECENT_LIMIT);
  };

  /** What the current tab (or search) shows, in order. */
  H.visibleApps = () => {
    if (state.query) return H.searchResults(state.query);
    if (state.tab === RECENT) return H.recentApps();
    const tab = H.currentTab();
    const list = H.config.apps.filter((a) => !a.folder && a.tabs.includes(tab.id));
    return Sort.sortItems(list, tab.sort, { kids: H.kidsOf, name: H.displayName });
  };

  H.countIn = (tabId) => {
    if (tabId === RECENT) return H.recentApps().length;
    return H.config.apps
      .filter((a) => !a.folder && a.tabs.includes(tabId))
      .reduce((n, a) => n + (H.isFolder(a) ? H.kidsOf(a).length : 1), 0);
  };

  // ---------- settings file ----------
  H.normalize = (c) => {
    c = c && typeof c === 'object' ? c : {};
    if (!Array.isArray(c.tabs) || !c.tabs.length) c.tabs = DEFAULT_TABS.map((x) => ({ ...x, name: '' }));
    for (const tb of c.tabs) {
      tb.id = tb.id || H.uid();
      if (OLD_DEFAULT_NAMES[tb.id] && tb.name === OLD_DEFAULT_NAMES[tb.id]) tb.name = '';
      tb.mode = tb.mode === 'carousel' ? 'carousel' : 'tiles';
      tb.sort = Sort.MODES.includes(tb.sort) ? tb.sort : 'manual';
    }
    if (!Array.isArray(c.apps)) c.apps = [];
    for (const a of c.apps) {
      a.id = a.id || H.uid();
      a.tabs = (a.tabs || []).filter((x) => c.tabs.some((tb) => tb.id === x));
      if (!a.tabs.length) a.tabs = [c.tabs[0].id];
      a.size = a.size || 's';
      a.kind = a.kind || 'app';
    }
    const folders = new Set(c.apps.filter(H.isFolder).map((f) => f.id));
    for (const a of c.apps) if (a.folder && (H.isFolder(a) || !folders.has(a.folder))) delete a.folder;
    c.recent = { show: true, mode: 'tiles', sort: 'recent', ...(c.recent || {}) };
    c.version = 4;
    c.hotkey = c.hotkey || 'Ctrl+Alt+Space';
    c.language = c.language || 'auto';
    c.scale = c.scale ?? 'auto';
    c.columns = c.columns ?? 'auto';
    c.gamepadOpen = c.gamepadOpen ?? true;
    c.autoUpdate = c.autoUpdate ?? true;
    c.autoScan = c.autoScan ?? true;
    c.sgdbKey = c.sgdbKey || '';
    c.accent = c.accent || '';
    c.wallpaper = c.wallpaper || '';
    c.wallpaperDim = c.wallpaperDim ?? 0.5;
    c.animations = c.animations ?? true;
    c.monitor = c.monitor || 'mouse';
    c.webEngine = Quick.ENGINES.includes(c.webEngine) ? c.webEngine : 'google';
    c.ignoredKeys = Array.isArray(c.ignoredKeys) ? c.ignoredKeys : [];
    // 0.4.0
    c.theme = c.theme === 'light' ? 'light' : 'dark';
    c.textScale = TEXT_SCALES.includes(+c.textScale) ? +c.textScale : 1;
    c.sounds = c.sounds ?? true;
    c.soundVolume = c.soundVolume ?? 0.4;
    if (c.sendTo === undefined) c.sendTo = true;
    c.topbar = { clock: true, status: true, media: true, playing: true, ...(c.topbar || {}) };
    c.trailers = c.trailers ?? true;
    c.autoArt = c.autoArt ?? true;
    c.discordKeys = { mute: 'Ctrl+Shift+M', deafen: 'Ctrl+Shift+D', ...(c.discordKeys || {}) };
    c.emulators = Array.isArray(c.emulators) ? c.emulators : [];
    c.playlog = c.playlog && typeof c.playlog === 'object' && !Array.isArray(c.playlog) ? c.playlog : {};
    return c;
  };

  let saveTimer;
  H.save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      B.saveConfig(H.config).catch((e) => H.toast(t('couldNotSave', { e: I18n.error(e) })));
      H.syncWatch && H.syncWatch();
    }, 250);
  };
  /** Writes the settings now (before a backup, for example). */
  H.saveNow = () => { clearTimeout(saveTimer); return B.saveConfig(H.config); };

  // ---------- screen readers ----------
  /** Says something out loud with a screen reader (Narrator, NVDA), without showing it. */
  H.announce = (msg) => {
    els.announce.textContent = '';
    setTimeout(() => (els.announce.textContent = msg), 30);
  };

  // ---------- toast ----------
  let toastTimer;
  H.toast = (msg) => {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2600);
  };

  return H;
})();
