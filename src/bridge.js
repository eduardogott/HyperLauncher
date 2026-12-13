// Talks to the Rust side when running as the real app.
// In a normal browser (for quick UI work) it falls back to sample data and fake actions.
window.Bridge = (() => {
  const T = window.__TAURI__;

  if (T) {
    const invoke = T.core.invoke;
    return {
      native: true,
      loadConfig: () => invoke('load_config'),
      saveConfig: (config) => invoke('save_config', { config }),
      launch: (app, admin = false) =>
        invoke('launch', { target: app.target, args: app.args || null, workDir: app.workDir || null, admin }),
      openLocation: (app) => invoke('open_location', { target: app.target }),
      inspectPaths: (paths) => invoke('inspect_paths', { paths }),
      importSteam: () => invoke('import_steam'),
      importEpic: () => invoke('import_epic'),
      importImage: (path) => invoke('import_image', { path }),
      pickFile: (filters) => invoke('plugin:dialog|open', { options: { multiple: false, directory: false, filters } }),
      getHotkey: () => invoke('get_hotkey'),
      setHotkey: (hotkey) => invoke('set_hotkey', { hotkey }),
      getAutostart: () => invoke('get_autostart'),
      setAutostart: (enabled) => invoke('set_autostart', { enabled }),
      hide: () => invoke('hide_launcher'),
      quit: () => invoke('quit_app'),
      getVersion: () => T.app.getVersion(),
      imageUrl: (path) => (path ? T.core.convertFileSrc(path) : null),
      onShown: (cb) => T.event.listen('launcher-shown', cb),
      onFocusChanged: (cb) => T.window.getCurrentWindow().onFocusChanged(({ payload }) => cb(payload)),
      onFileDrop: (cb) => T.webview.getCurrentWebview().onDragDropEvent(({ payload }) => cb(payload)),
    };
  }

  // ---------- browser preview ----------
  const g = (name, source, size, hue) => ({ name, kind: 'game', source, size, hue, tabs: ['games'], target: 'steam://rungameid/0' });
  const a = (name, glyph, tab, size, hue, sat) => ({ name, kind: 'app', glyph, size, hue, sat, tabs: [tab], target: `C:\\Apps\\${name}.exe` });
  const sample = {
    version: 1,
    hotkey: 'Ctrl+Alt+Space',
    tabs: [
      { id: 'games', name: 'Games', mode: 'carousel' },
      { id: 'office', name: 'Office', mode: 'tiles' },
      { id: 'tools', name: 'Tools', mode: 'tiles' },
    ],
    apps: [
      g('Elden Ring', 'Steam', 'l', 38), g('Cyberpunk 2077', 'Steam', 'w', 55), g("Baldur's Gate 3", 'Steam', 't', 350),
      g('Fortnite', 'Epic', 'w', 265), g('Rocket League', 'Epic', 's', 205), g('Hollow Knight', 'Steam', 't', 220),
      g('Stardew Valley', 'Steam', 's', 110), g('Forza Horizon 5', 'Steam', 'w', 300), g('Hades II', 'Steam', 's', 320),
      a('Word', 'W', 'office', 'w', 215), a('Excel', 'X', 'office', 's', 145), a('PowerPoint', 'P', 'office', 's', 14),
      a('Outlook', 'O', 'office', 'l', 205), a('OneNote', 'N', 'office', 's', 275), a('Teams', 'T', 'office', 't', 245),
      a('VS Code', '</>', 'tools', 'w', 205), a('Terminal', '>_', 'tools', 's', 225, 20), a('Discord', 'D', 'tools', 's', 235),
      a('File Explorer', '▤', 'tools', 's', 44), a('Firefox', 'Fx', 'tools', 'l', 22),
    ],
  };
  sample.apps.forEach((x, i) => (x.id = 'a' + i));

  let shownCb = () => {};
  const fakeGames = ['Portal 2', 'Celeste', 'Dead Cells'].map((name, i) => ({
    key: 'steam:' + i, name, target: 'steam://rungameid/' + i, kind: 'game', source: 'Steam',
  }));
  return {
    native: false,
    loadConfig: async () => JSON.parse(JSON.stringify(sample)),
    saveConfig: async () => {},
    launch: async () => {},
    openLocation: async () => {},
    inspectPaths: async (paths) => paths.map((p) => ({ key: 'path:' + p, name: p.replace(/\.[^.]+$/, ''), target: p, kind: 'app' })),
    importSteam: async () => fakeGames,
    importEpic: async () => [],
    importImage: async (p) => p,
    pickFile: async () => null,
    getHotkey: async () => ({ hotkey: 'Ctrl+Alt+Space', ok: true }),
    setHotkey: async (hotkey) => ({ hotkey, ok: true }),
    getAutostart: async () => false,
    setAutostart: async () => {},
    hide: async () => {},
    quit: async () => {},
    getVersion: async () => 'preview',
    imageUrl: (p) => p || null,
    onShown: (cb) => { shownCb = cb; },
    onFocusChanged: () => {},
    onFileDrop: () => {},
    _show: () => shownCb(),
  };
})();
