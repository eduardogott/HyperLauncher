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
      importStore: (store) => invoke('import_store', { store }),
      checkMissing: (items) => invoke('check_missing', { items }),
      setWatch: (items) => invoke('set_watch', { items }),
      focusApp: (id) => invoke('focus_app', { id }),
      systemAction: (action) => invoke('system_action', { action }),
      listMonitors: () => invoke('list_monitors'),
      setMonitorChoice: (choice) => invoke('set_monitor_choice', { choice }),
      exportBackup: (path) => invoke('export_backup', { path }),
      importBackup: (path) => invoke('import_backup', { path }),
      saveFile: (filters, defaultPath) => invoke('plugin:dialog|save', { options: { filters, defaultPath } }),
      importImage: (path) => invoke('import_image', { path }),
      pickFile: (filters) => invoke('plugin:dialog|open', { options: { multiple: false, directory: false, filters } }),
      getHotkey: () => invoke('get_hotkey'),
      setHotkey: (hotkey) => invoke('set_hotkey', { hotkey }),
      getAutostart: () => invoke('get_autostart'),
      setAutostart: (enabled) => invoke('set_autostart', { enabled }),
      sgdbFetch: (key, app) => invoke('sgdb_fetch', { key, name: app.name, target: app.target || null }),
      setTrayLanguage: (lang) => invoke('set_tray_language', { lang }),
      setGamepadOpen: (enabled) => invoke('set_gamepad_open', { enabled }),
      setZoom: (scale) => invoke('set_zoom', { scale }),
      monitorHeight: () => invoke('monitor_height'),
      systemLocale: () => invoke('system_locale'),
      checkUpdate: () => invoke('check_update'),
      installUpdate: () => invoke('install_update'),
      hide: () => invoke('hide_launcher'),
      quit: () => invoke('quit_app'),
      getVersion: () => T.app.getVersion(),
      imageUrl: (path) => (path ? T.core.convertFileSrc(path) : null),
      onShown: (cb) => T.event.listen('launcher-shown', cb),
      onFocusChanged: (cb) => T.window.getCurrentWindow().onFocusChanged(({ payload }) => cb(payload)),
      onFileDrop: (cb) => T.webview.getCurrentWebview().onDragDropEvent(({ payload }) => cb(payload)),
      onGamepad: (cb) => T.event.listen('gamepad', ({ payload }) => cb(payload)),
      onGamepadKind: (cb) => T.event.listen('gamepad-kind', ({ payload }) => cb(payload)),
      onRunning: (cb) => T.event.listen('running', ({ payload }) => cb(payload)),
      onPlaytime: (cb) => T.event.listen('playtime', ({ payload }) => cb(payload)),
      onHidden: (cb) => T.event.listen('launcher-hidden', cb),
      getStatus: () => invoke('get_status'),
      takeSentFiles: () => invoke('take_sent_files'),
      onFilesSent: (cb) => T.event.listen('files-sent', ({ payload }) => cb(payload)),
      getSendTo: () => invoke('get_send_to'),
      setSendTo: (enabled) => invoke('set_send_to', { enabled }),
      probeDevices: () => invoke('probe_devices'),
      setVolume: (level) => invoke('set_volume', { level }),
      setMute: (mic, muted) => invoke('set_mute', { mic, muted }),
      sendKeys: (keys) => invoke('send_keys', { keys }),
      nowPlaying: () => invoke('now_playing'),
      mediaAction: (action) => invoke('media_action', { action }),
      scanRoms: (dir, exts) => invoke('scan_roms', { dir, exts }),
      gameDetails: (appid, lang) => invoke('game_details', { appid, lang }),
      setTheme: (light) => invoke('set_theme', { light }),
      logPage: (level, message) => invoke('log_page', { level, message }),
      openLogs: () => invoke('open_logs'),
      diagnostics: (extra) => invoke('diagnostics', { extra }),
      pickFolder: () => invoke('plugin:dialog|open', { options: { multiple: false, directory: true } }),
    };
  }

  // Browser preview only: read controllers with the web Gamepad API and report the same
  // button names the Rust side sends ("up", "a", "lb", ...). View and Menu count when let go.
  let kindCb = () => {};
  function pollGamepads(cb) {
    const NAMES = { 0: 'a', 1: 'b', 2: 'x', 3: 'y', 4: 'lb', 5: 'rb', 8: 'back', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
    const prev = {};
    const held = {};
    const loop = () => {
      for (const pad of navigator.getGamepads ? navigator.getGamepads() : []) {
        if (!pad) continue;
        const now = new Set();
        pad.buttons.forEach((b, i) => b.pressed && NAMES[i] && now.add(NAMES[i]));
        const [x = 0, y = 0] = pad.axes;
        if (x > 0.5) now.add('right');
        if (x < -0.5) now.add('left');
        if (y > 0.5) now.add('down');
        if (y < -0.5) now.add('up');
        const before = prev[pad.index] || new Set();
        const kind = /054c|playstation|dualsense|dualshock/i.test(pad.id) ? 'playstation' : 'xbox';
        if (now.size && kind !== prev.kind) { prev.kind = kind; kindCb(kind); }
        for (const n of now) if (!before.has(n) && n !== 'start' && n !== 'back') { cb(n); held[n] = performance.now() + 420; }
        for (const n of ['start', 'back']) if (before.has(n) && !now.has(n)) cb(n);
        for (const n of ['up', 'down', 'left', 'right']) {
          if (now.has(n) && before.has(n) && performance.now() > held[n]) { cb(n); held[n] = performance.now() + 110; }
        }
        prev[pad.index] = now;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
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
  sample.apps.find((x) => x.name === 'VS Code').aliases = 'vscode, code';
  [['Elden Ring', 2], ['Word', 30], ['Hades II', 26 * 60], ['Discord', 3 * 24 * 60]].forEach(([n, min]) => {
    sample.apps.find((x) => x.name === n).lastLaunched = Date.now() - min * 60000;
  });
  sample.apps.push({ id: 'f1', kind: 'folder', name: 'Internet', size: 's', tabs: ['tools'] });
  Object.assign(sample.apps.find((x) => x.name === 'Elden Ring'), { playtime: 86 * 3600, fav: true });
  sample.apps.find((x) => x.name === 'Hades II').playtime = 12.5 * 3600;
  sample.apps.find((x) => x.name === 'Stardew Valley').target = 'C:\\Games\\Gone\\Stardew Valley.exe';
  for (const n of ['Discord', 'Firefox']) sample.apps.find((x) => x.name === n).folder = 'f1';

  let shownCb = () => {};
  const preview = {
    status: {
      volume: 0.6, muted: false, mic_muted: false, discord: true, battery: null,
      net: { kind: 'wifi', name: 'Home', signal: 80 },
      devices: [{ name: 'DualSense', kind: 'controller', percent: 70, charging: false }, { name: 'WH-1000XM4', kind: 'headset', percent: 15, charging: false }],
    },
    media: { app: 'Spotify.exe', title: 'Sample song', artist: 'Some band', playing: true, can_prev: true, can_next: true, thumb: null },
  };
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
    importStore: async (store) => (store === 'steam' ? fakeGames : store === 'gog' ? [{ key: 'gog:1', name: 'The Witcher 3', target: 'C:\\GOG\\witcher3.exe', kind: 'game', source: 'GOG' }] : []),
    checkMissing: async (items) => items.filter((i) => /Gone/.test(i.target)).map((i) => i.id),
    setWatch: async () => {},
    focusApp: async () => false,
    systemAction: async () => {},
    listMonitors: async () => [{ name: 'DISPLAY1', width: screen.width, height: screen.height, primary: true }],
    setMonitorChoice: async () => {},
    exportBackup: async () => {},
    importBackup: async () => { throw 'backup_invalid'; },
    saveFile: async () => null,
    importImage: async (p) => p,
    pickFile: async () => null,
    getHotkey: async () => ({ hotkey: 'Ctrl+Alt+Space', ok: true }),
    setHotkey: async (hotkey) => ({ hotkey, ok: true }),
    getAutostart: async () => false,
    setAutostart: async () => {},
    sgdbFetch: async (key) => { if (!key) throw 'sgdb_key'; throw 'sgdb_net|preview'; },
    setTrayLanguage: async () => {},
    setGamepadOpen: async () => {},
    setZoom: async (scale) => { document.documentElement.style.zoom = scale; },
    monitorHeight: async () => innerHeight,
    systemLocale: async () => navigator.language,
    checkUpdate: async () => null,
    installUpdate: async () => {},
    hide: async () => {},
    quit: async () => {},
    getVersion: async () => 'preview',
    imageUrl: (p) => p || null,
    onShown: (cb) => { shownCb = cb; },
    onFocusChanged: () => {},
    onFileDrop: () => {},
    onGamepad: (cb) => pollGamepads(cb),
    onGamepadKind: (cb) => { kindCb = cb; },
    onRunning: (cb) => setTimeout(() => cb(['a8']), 1500), // Hades II "is running"
    onPlaytime: () => {},
    onHidden: () => {},
    getStatus: async () => ({ ...preview.status, volume: preview.status.volume }),
    takeSentFiles: async () => [],
    onFilesSent: () => {},
    getSendTo: async () => !!preview.sendTo,
    setSendTo: async (on) => { preview.sendTo = on; },
    probeDevices: async () => ({
      pc_battery: null,
      found: [
        { name: 'Xbox 1', kind: 'controller', via: 'xinput', percent: null, charging: false, state: 'wired' },
        { name: 'WH-1000XM4', kind: 'headset', via: 'bluetooth', percent: 15, charging: false, state: 'ok' },
        { name: 'MX Master 3', kind: 'mouse', via: 'bluetooth', percent: null, charging: false, state: 'off' },
        { name: '2.4G Wireless Receiver', kind: 'other', via: 'receiver', percent: null, charging: false, state: 'receiver' },
      ],
    }),
    setVolume: async (v) => { preview.status.volume = v; preview.status.muted = false; },
    setMute: async (mic, muted) => { preview.status[mic ? 'mic_muted' : 'muted'] = muted; },
    sendKeys: async () => {},
    nowPlaying: async () => ({ ...preview.media }),
    mediaAction: async (a) => { if (a === 'toggle') preview.media.playing = !preview.media.playing; },
    scanRoms: async () => [
      { path: 'C:\\ROMs\\SNES\\Super Metroid (USA).sfc', name: 'Super Metroid' },
      { path: 'C:\\ROMs\\SNES\\Chrono Trigger (USA).sfc', name: 'Chrono Trigger' },
    ],
    gameDetails: async () => ({
      name: 'Elden Ring', description: 'A new fantasy action RPG. Rise, Tarnished, and be guided by grace.',
      genres: ['Action', 'RPG'], developers: ['FromSoftware'], released: '24 Feb, 2022', metacritic: 94,
      screenshots: [], movies: [],
    }),
    setTheme: async () => {},
    logPage: async () => {},
    openLogs: async () => {},
    diagnostics: async (extra) => `HyperLauncher preview\n${extra}`,
    pickFolder: async () => null,
    _show: () => shownCb(),
  };
})();
