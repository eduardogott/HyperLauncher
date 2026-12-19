// Drawing the launcher: tab bar, tiles, carousel, search results, hints, size and look.
(() => {
  const H = window.HL;
  const { els, state, t, esc, B } = H;

  // ---------- art ----------
  H.gradient = (a) => {
    const h = a.hue ?? H.hash(a.name) % 360, s = a.sat ?? 65;
    if (a.kind === 'game') {
      return `radial-gradient(circle at 25% 18%, hsl(${h + 30} ${Math.min(s + 20, 95)}% 66% / .6), transparent 46%),
        radial-gradient(circle at 85% 88%, hsl(${h - 40} ${s}% 45% / .65), transparent 52%),
        linear-gradient(160deg, hsl(${h} ${Math.max(s - 10, 0)}% 34%), hsl(${h + 40} ${Math.max(s - 10, 0)}% 10%))`;
    }
    return `linear-gradient(135deg, hsl(${h} ${s}% 50%), hsl(${h + 22} ${s}% 32%))`;
  };

  const tileArt = (a) => a.image || (a.size === 'w' ? a.header || a.hero || a.cover : a.cover || a.header || a.hero);
  H.imgTag = (cls, path) => `<img class="${cls}" src="${esc(H.url(path))}" draggable="false" alt="" onerror="this.remove()">`;

  /** Small picture of an app, used inside folder tiles. */
  function mini(k) {
    const pic = k.image || k.cover || k.header;
    const inner = pic ? H.imgTag('art-img', pic) : k.icon ? H.imgTag('icon-img', k.icon) : `<span class="mini-glyph">${esc(k.glyph || H.initials(k.name))}</span>`;
    return `<span class="mini" style="--art:${esc(H.gradient(k))}">${inner}</span>`;
  }

  // Icons for quick commands in search results.
  const QUICK_ICONS = {
    calc: '<path d="M5 3h14v18H5z M8 7h8 M8 12h2 M14 12h2 M8 16h2 M14 16h2"/>',
    lock: '<path d="M6 11h12v10H6z M9 11V8a3 3 0 016 0v3"/>',
    sleep: '<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/>',
    shutdown: '<path d="M12 3v8 M7 6.5a7 7 0 1010 0"/>',
    restart: '<path d="M20 12a8 8 0 11-2.3-5.6 M20 4v5h-5"/>',
    signout: '<path d="M10 4H5v16h5 M15 8l4 4-4 4 M19 12H9"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3 M12 19v3 M2 12h3 M19 12h3 M4.9 4.9l2.1 2.1 M17 17l2.1 2.1 M4.9 19.1L7 17 M17 7l2.1-2.1"/>',
    web: '<circle cx="11" cy="11" r="6"/><path d="M16 16l5 5"/>',
    winset: '<path d="M4 6h16 M4 12h16 M4 18h16"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
    stats: '<path d="M4 20V10 M10 20V4 M16 20v-7 M22 20H2"/>',
  };
  const quickIcon = (kind) => `<svg class="quick-icon" viewBox="0 0 24 24">${QUICK_ICONS[kind] || QUICK_ICONS.web}</svg>`;

  // ---------- search results, including the calculator and commands ----------
  H.searchResults = (q) => {
    const apps = H.config.apps.filter((a) => !H.isFolder(a) || H.kidsOf(a).length);
    const found = Search.search(apps, q);
    const out = [];
    if (Calc.looksLikeMath(q)) {
      const v = Calc.evaluate(q);
      if (v !== null) out.push({ id: 'q:calc', kind: 'quick', quick: 'calc', value: Calc.format(v, I18n.lang), name: '= ' + Calc.format(v, I18n.lang) });
    }
    const cmds = Quick.commands(q).map((c) => ({ id: 'q:' + c, kind: 'quick', quick: c, name: t('cmd.' + c) }));
    const pages = Quick.settingsPages(q).map((p) => ({ id: 'q:ws:' + p.id, kind: 'quick', quick: 'winset', uri: p.uri, name: t('winset', { page: t('winset.' + p.id) }) }));
    const strongApp = found.length && Search.score(found[0], q) >= 90;
    if (strongApp) out.push(...found, ...cmds, ...pages); else out.push(...cmds, ...found, ...pages);
    out.push({ id: 'q:web', kind: 'quick', quick: 'web', name: t('cmd.web', { q }) });
    return out;
  };

  // ---------- top bar ----------
  H.renderTabs = () => {
    els.tabs.querySelectorAll('.tab').forEach((b) => b.remove());
    for (const tb of H.allTabs()) {
      const b = document.createElement('button');
      b.className = 'tab' + (tb.virtual ? ' virtual' : '');
      b.dataset.id = tb.id;
      b.innerHTML = `${esc(H.tabName(tb))}<span class="count">${H.countIn(tb.id)}</span>`;
      b.setAttribute('aria-label', `${H.tabName(tb)}, ${t('itemsN', { n: H.countIn(tb.id) })}`);
      b.addEventListener('click', () => H.setTab(tb.id));
      els.tabs.append(b);
    }
    H.updateTabState();
  };

  H.updateTabState = () => {
    let active;
    els.tabs.querySelectorAll('.tab').forEach((b) => {
      const on = b.dataset.id === H.currentTab().id;
      b.classList.toggle('active', on);
      if (on) active = b;
    });
    els.tabs.classList.toggle('searching', !!state.query);
    if (active) {
      els.indicator.style.left = active.offsetLeft + 'px';
      els.indicator.style.width = active.offsetWidth + 'px';
    }
    const mode = H.currentMode();
    els.launcher.dataset.mode = mode;
    els.modeToggle.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    els.modeToggle.classList.toggle('locked', !!state.query);
    els.sortBtn.classList.toggle('locked', !!state.query);
    els.sortBtn.classList.toggle('on', !state.query && H.currentTab().sort !== (H.currentTab().virtual ? 'recent' : 'manual'));
    els.search.parentElement.classList.toggle('has-query', !!state.query);
  };

  H.setTab = (id) => {
    state.tab = id;
    if (state.query) { state.query = ''; els.search.value = ''; }
    H.render();
  };

  H.cycleTab = (dir) => {
    const tabs = H.allTabs();
    const i = tabs.findIndex((x) => x.id === H.currentTab().id);
    H.setTab(tabs[(i + dir + tabs.length) % tabs.length].id);
  };

  H.setMode = (mode) => {
    if (state.query) { state.query = ''; els.search.value = ''; }
    H.currentTab().mode = mode; // each tab remembers its own view
    H.save();
    H.render();
  };

  H.setSort = (sort) => {
    H.currentTab().sort = sort;
    H.save();
    H.render();
  };

  H.setQuery = (q) => {
    state.query = q.trim();
    if (els.search.value !== q) els.search.value = q;
    H.render();
  };

  // ---------- main render ----------
  H.render = () => {
    if (!H.tabOf(state.tab)) state.tab = H.config.tabs[0].id;
    const mode = H.currentMode();
    H.updateTabState();
    els.tilesView.classList.toggle('active', mode === 'tiles');
    els.carouselView.classList.toggle('active', mode === 'carousel');
    els.welcome.classList.toggle('show', H.config.apps.length === 0);
    if (mode === 'tiles') H.renderTiles(); else H.renderCarousel();
    H.renderHints(mode);
  };

  /** Everything that shows apps, after a change to them. */
  H.refresh = () => {
    H.renderTabs();
    H.render();
    if (state.folder) H.renderFolder();
  };

  /** What a screen reader says for an item: name, store, and whether it is running, missing or a favorite. */
  H.speakName = (a) => [H.displayName(a), H.isFolder(a) ? t('folderCount', { n: H.kidsOf(a).length }) : a.source,
    state.running.has(a.id) && t('runningNow'), state.missing.has(a.id) && t('missingTip'), a.fav && t('favorite')].filter(Boolean).join(', ');

  const badges = (a) => `${a.fav ? '<span class="fav-star" aria-hidden="true">★</span>' : ''}${state.running.has(a.id) ? '<span class="run-dot"></span>' : ''}${state.missing.has(a.id) ? `<span class="missing-mark" title="${esc(t('missingTip'))}">!</span>` : ''}`;

  H.makeTile = (a, i) => {
    const b = document.createElement('button');
    b.dataset.id = a.id;
    b.title = H.displayName(a);
    b.style.animationDelay = Math.min(i * 15, 300) + 'ms';
    if (H.isQuick(a)) {
      b.className = 'tile s app quick';
      b.innerHTML = `${quickIcon(a.quick)}<span class="label">${esc(a.name)}</span>`;
      b.addEventListener('click', () => H.runQuick(a));
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      return b;
    }
    b.style.setProperty('--art', H.gradient(a));
    if (H.isFolder(a)) {
      const kids = Sort.sortItems(H.kidsOf(a), 'manual');
      const cap = { s: 4, w: 8, t: 8, l: 9 }[a.size] || 4;
      b.className = `tile folder ${a.size}`;
      b.innerHTML = `<span class="minis">${kids.slice(0, cap).map(mini).join('')}</span>
        <span class="label">${esc(H.folderName(a))}</span><span class="badge">${kids.length}</span>${badges(a)}`;
    } else {
      const art = tileArt(a);
      const titleStyle = a.kind === 'game' && !a.icon ? 'game' : 'app';
      b.className = `tile ${a.size} ${titleStyle}${art ? ' has-art' : ''}${state.missing.has(a.id) ? ' missing' : ''}`;
      b.innerHTML = `<span class="pattern"></span>
        ${art ? H.imgTag('art-img', art) : a.icon ? H.imgTag('icon-img', a.icon) : titleStyle === 'app' ? `<span class="glyph">${esc(a.glyph || H.initials(a.name))}</span>` : ''}
        <span class="label">${esc(a.name)}</span>
        ${a.source ? `<span class="badge">${esc(a.source)}</span>` : ''}${badges(a)}`;
    }
    b.setAttribute('aria-label', H.speakName(a));
    b.addEventListener('click', () => { if (!H.suppressClick()) H.activate(a); });
    b.addEventListener('contextmenu', (e) => H.openCtx(e, a));
    return b;
  };

  H.renderTiles = () => {
    const list = H.visibleApps();
    els.grid.innerHTML = '';
    const found = list.filter((a) => !H.isQuick(a)).length;
    els.gridHead.textContent = state.query ? t('results', { n: found, q: state.query }) : '';
    list.forEach((a, i) => els.grid.append(H.makeTile(a, i)));
    if (!state.query && !H.currentTab().virtual) {
      const add = document.createElement('button');
      add.className = 'tile s add';
      add.style.animationDelay = Math.min(list.length * 15, 300) + 'ms';
      add.innerHTML = `<span>+</span><small>${esc(t('addApp'))}</small>`;
      add.addEventListener('click', () => H.openEdit(H.newApp(), true));
      els.grid.append(add);
    }
    els.empty.textContent = state.query ? t('nothingMatches', { q: state.query }) : t('emptyRecent');
    els.empty.classList.toggle('show', !state.query && !!H.currentTab().virtual && list.length === 0);
  };

  // ---------- carousel ----------
  H.renderCarousel = () => {
    const list = H.visibleApps();
    els.track.innerHTML = '';
    list.forEach((a, i) => {
      const c = document.createElement('button');
      let inner = '<span class="pattern"></span>';
      c.style.setProperty('--art', H.gradient(a));
      if (H.isFolder(a)) {
        c.className = 'card folder-card';
        inner += `<span class="minis">${H.kidsOf(a).slice(0, 9).map(mini).join('')}</span><span class="cover-title">${esc(H.folderName(a))}</span>`;
      } else {
        const cover = a.image || a.cover;
        const wide = a.header || a.hero;
        c.className = 'card' + (cover ? ' has-art' : '') + (state.missing.has(a.id) ? ' missing' : '');
        if (cover) inner += H.imgTag('art-img', cover);
        else if (wide) inner += H.imgTag('header-img', wide) + `<span class="cover-title">${esc(a.name)}</span>`;
        else if (a.icon) inner += H.imgTag('cover-icon', a.icon) + `<span class="cover-title">${esc(a.name)}</span>`;
        else if (a.kind !== 'game') inner += `<span class="cover-glyph">${esc(a.glyph || H.initials(a.name))}</span><span class="cover-title">${esc(a.name)}</span>`;
        else inner += `<span class="cover-title">${esc(a.name)}</span>`;
        if (a.source && !cover) inner += `<span class="badge">${esc(a.source)}</span>`;
      }
      c.innerHTML = inner + badges(a);
      c.setAttribute('aria-label', H.speakName(a));
      c.addEventListener('click', () => (i === H.sel() ? H.activate(a) : H.select(i)));
      c.addEventListener('contextmenu', (e) => H.openCtx(e, a));
      els.track.append(c);
    });
    H.layoutCarousel();
  };

  const emptyActions = () => `<button class="ghost-btn" data-import="games">${esc(t('importGames'))}</button>
    <button class="ghost-btn" data-import="start">${esc(t('importStart'))}</button>
    <button class="ghost-btn" data-act="add">${esc(t('addApp'))}</button>`;

  H.layoutCarousel = () => {
    const list = H.visibleApps();
    const cards = [...els.track.children];
    els.carouselView.classList.toggle('few', list.length < 2);
    if (!list.length) {
      const recent = H.currentTab().virtual;
      els.ciTitle.textContent = t(recent ? 'emptyRecentTitle' : 'emptyTitle');
      els.ciMeta.textContent = t(recent ? 'emptyRecent' : 'emptyMeta');
      els.ciActions.innerHTML = recent ? '' : emptyActions();
      setBackground(null);
      return;
    }
    const s = (state.selected[state.tab] = H.clamp(H.sel(), 0, list.length - 1));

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
    if (a.logo && !H.isFolder(a)) {
      els.ciTitle.innerHTML = `<img class="ci-logo" src="${esc(H.url(a.logo))}" alt="${esc(a.name)}" draggable="false">`;
      els.ciTitle.querySelector('img').onerror = () => (els.ciTitle.textContent = a.name);
    } else {
      els.ciTitle.textContent = H.displayName(a);
    }
    const running = state.running.has(a.id);
    const played = Sort.playtime(a.playtime, I18n.lang);
    const info = H.isFolder(a)
      ? [t('folderCount', { n: H.kidsOf(a).length })]
      : [a.source, running ? t('runningNow') : H.ago(a), played && t('playedFor', { time: played }), state.missing.has(a.id) && t('missingTip')];
    els.ciMeta.textContent = [...info, `${s + 1} / ${list.length}`].filter(Boolean).join('  ·  ');
    const label = running ? esc(t('switchTo')) : a.kind === 'game' ? '▶&nbsp; ' + esc(t('play')) : esc(t('open'));
    els.ciActions.innerHTML = `<button class="play-btn" data-act="play">${label}</button>
      ${H.isFolder(a) ? '' : `<button class="ghost-btn" data-act="details" title="${esc(t('ctxDetails'))}" aria-label="${esc(t('ctxDetails'))}">ⓘ</button>`}
      <button class="ghost-btn" data-act="more" title="${esc(t('moreOptions'))}" aria-label="${esc(t('moreOptions'))}">•••</button>`;
    setBackground(a);
    if (state.lastSpoken !== a.id) { state.lastSpoken = a.id; H.announce(H.speakName(a)); }
  };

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
    on.style.background = pic ? `center / cover no-repeat url("${H.url(pic)}")` : H.gradient(a);
    on.classList.add('on');
  }

  els.ciActions.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const a = H.visibleApps()[H.sel()];
    if (b.dataset.import) return H.openImport(b.dataset.import);
    if (b.dataset.act === 'add') return H.openEdit(H.newApp(), true);
    if (!a) return;
    if (b.dataset.act === 'play') H.activate(a);
    if (b.dataset.act === 'more') H.openCtxAt(b, a, 'below');
    if (b.dataset.act === 'details') H.openDetails(a);
  });

  H.select = (i) => {
    state.selected[state.tab] = i;
    H.layoutCarousel();
  };

  H.step = (dir) => {
    const n = H.visibleApps().length;
    if (n) H.select(H.clamp(H.sel() + dir, 0, n - 1));
  };

  // ---------- notices at the top: update, new games, missing items ----------
  H.drawNotices = () => {
    els.updateBtn.hidden = !state.update;
    if (state.update) els.updateBtn.textContent = t('updateBtn', { v: state.update.version });
    const newCount = state.newFound.length;
    els.newBtn.hidden = !newCount;
    els.newBtn.textContent = t('newGamesBtn', { n: newCount });
    const missing = state.missingDismissed ? 0 : state.missing.size;
    els.missingBtn.hidden = !missing;
    els.missingBtn.textContent = t('missingBtn', { n: missing });
  };

  // ---------- hints ----------
  const PAD_LABELS = {
    xbox: { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', start: '☰', back: '⧉' },
    playstation: { a: '✕', b: '○', x: '□', y: '△', lb: 'L1', rb: 'R1', start: '☰', back: '⧉' },
    nintendo: { a: 'B', b: 'A', x: 'Y', y: 'X', lb: 'L', rb: 'R', start: '+', back: '−' },
  };
  H.padGlyph = (btn) => {
    const kind = PAD_LABELS[state.padKind] ? state.padKind : 'xbox';
    return `<span class="pad pad-${btn} kind-${kind}">${esc(PAD_LABELS[kind][btn])}</span>`;
  };

  H.renderHints = (mode = H.currentMode()) => {
    const k = (s) => s.split('+').map((x) => `<kbd>${x}</kbd>`).join('');
    let items;
    if (state.input === 'pad') {
      const g = (...xs) => xs.map(H.padGlyph).join('');
      items = H.osk && H.osk.isOpen()
        ? [[g('a'), t('hint.type')], [g('x'), t('hint.erase')], [g('y'), t('hint.space')], [g('start'), t('hint.done')], [g('b'), t('hint.close')]]
        : [
          ['<span class="pad pad-dpad">✛</span>', t('hint.move')],
          [g('a'), t(mode === 'carousel' ? 'hint.play' : 'hint.open')],
          [g('b'), t('hint.back')],
          [g('x'), t('hint.options')],
          [g('y'), t('hint.search')],
          [g('back'), t('hint.switchView')],
          [g('lb', 'rb'), t('hint.tabs')],
          [g('start'), t('settings')],
        ];
    } else {
      items = mode === 'carousel'
        ? [[k('←') + k('→'), t('hint.browse')], [k('Enter'), t('hint.play')], [t('rightClick'), t('hint.options')]]
        : [[k('↑') + k('↓') + k('←') + k('→'), t('hint.move')], [k('Enter'), t('hint.open')], [t('drag'), t('hint.reorder')], [t('rightClick'), t('hint.resize')]]
          .filter(([, text]) => !(text === t('hint.reorder') && (state.query || H.currentTab().virtual)));
      items.push([k('Ctrl') + k('Tab'), t('hint.nextTab')], [k('Ctrl') + k('M'), t('hint.switchView')], [t('type'), t('hint.toSearch')], [k('Esc'), t('hint.close')]);
    }
    els.hints.innerHTML = items.map(([a, b]) => `<span>${a} ${esc(b)}</span>`).join('');
  };

  // ---------- size (zoom) and columns ----------
  H.autoScale = () => H.clamp(Math.round((state.monitorH / 1080) * 20) / 20, 1, 2);
  H.effectiveScale = () => (H.config.scale === 'auto' ? H.autoScale() : +H.config.scale);
  H.autoColumns = () => {
    const w = B.native ? innerWidth : innerWidth / state.zoom;
    return H.clamp(Math.floor((w * 0.72 + 10) / 128), 6, 14);
  };

  H.applyColumns = () => {
    const cols = H.config.columns === 'auto' ? H.autoColumns() : +H.config.columns;
    document.documentElement.style.setProperty('--cols', cols);
  };

  H.applyScale = () => {
    const s = H.effectiveScale();
    if (Math.abs(s - state.zoom) > 0.001) {
      state.zoom = s;
      B.setZoom(s).catch(() => {});
    }
    H.applyColumns();
  };

  H.refreshMonitor = async () => {
    const h = await B.monitorHeight().catch(() => null);
    if (h) state.monitorH = h;
    H.applyScale();
  };

  H.zoomStep = (dir) => {
    if (dir === 0) H.config.scale = 'auto';
    else {
      const cur = H.effectiveScale();
      const next = dir > 0 ? H.SCALES.find((s) => s > cur + 0.001) : [...H.SCALES].reverse().find((s) => s < cur - 0.001);
      if (next) H.config.scale = next;
    }
    H.save();
    H.applyScale();
    H.toast(t('scaleNow', { p: Math.round(H.effectiveScale() * 100) }));
  };

  // ---------- look: accent colour, background picture, animations ----------
  H.applyLook = () => {
    const c = H.config;
    const root = document.documentElement.style;
    if (c.accent) root.setProperty('--accent', c.accent); else root.removeProperty('--accent');
    els.wall.classList.toggle('on', !!c.wallpaper);
    els.wall.style.backgroundImage = c.wallpaper ? `url("${H.url(c.wallpaper)}")` : '';
    root.setProperty('--wall-dim', H.clamp(+c.wallpaperDim || 0, 0, 0.9));
    document.body.classList.toggle('no-anim', !c.animations);
    document.body.classList.toggle('light', c.theme === 'light');
    root.setProperty('--ts', c.textScale || 1);
    if (B.native && state.themeSet !== c.theme) { state.themeSet = c.theme; B.setTheme(c.theme === 'light').catch(() => {}); }
  };

  window.addEventListener('resize', () => {
    H.updateTabState();
    H.applyColumns();
    if (H.currentMode() === 'carousel') H.layoutCarousel();
  });
})();
