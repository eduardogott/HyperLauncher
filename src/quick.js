// Quick commands typed into the search box: lock, sleep, shut down, restart, sign out and
// the launcher's settings and statistics, pages of Windows Settings, in English and
// Portuguese, plus web search addresses.
// Works in the page and in Node (tests); needs search.js.
(function (root) {
  const Search = root.Search || (typeof require !== 'undefined' ? require('./search.js') : null);

  const COMMANDS = {
    lock: ['lock', 'lock pc', 'lock screen', 'bloquear', 'bloquear pc', 'bloquear tela', 'travar'],
    sleep: ['sleep', 'suspend', 'suspender', 'dormir', 'modo de suspensão'],
    shutdown: ['shut down', 'shutdown', 'power off', 'turn off', 'desligar', 'desligar pc', 'desligar computador'],
    restart: ['restart', 'reboot', 'reiniciar', 'reiniciar pc'],
    signout: ['sign out', 'log off', 'log out', 'logout', 'sair da conta', 'encerrar sessão', 'fazer logoff'],
    settings: ['settings', 'preferences', 'options', 'configurações', 'configuracoes', 'opções', 'preferências'],
    stats: ['statistics', 'stats', 'play time', 'playtime', 'estatísticas', 'estatisticas', 'tempo de jogo'],
  };

  // Pages of Windows Settings, opened with their ms-settings: address.
  const PAGES = {
    bluetooth: ['ms-settings:bluetooth', ['bluetooth', 'devices', 'dispositivos']],
    sound: ['ms-settings:sound', ['sound', 'audio', 'speakers', 'som', 'áudio', 'alto-falantes']],
    display: ['ms-settings:display', ['display', 'screen', 'resolution', 'monitor', 'tela', 'resolução', 'vídeo']],
    updates: ['ms-settings:windowsupdate', ['windows update', 'updates', 'atualizações', 'atualizar windows']],
    wifi: ['ms-settings:network-wifi', ['wifi', 'wi-fi', 'wireless', 'rede sem fio']],
    network: ['ms-settings:network', ['network', 'internet', 'ethernet', 'rede']],
    apps: ['ms-settings:appsfeatures', ['apps', 'installed apps', 'uninstall', 'programs', 'aplicativos', 'desinstalar', 'programas']],
    startup: ['ms-settings:startupapps', ['startup apps', 'startup', 'inicialização', 'iniciar com o windows']],
    power: ['ms-settings:powersleep', ['power', 'battery', 'energia', 'bateria', 'suspensão']],
    personalization: ['ms-settings:personalization', ['personalization', 'wallpaper', 'theme', 'personalização', 'papel de parede', 'tema']],
    mouse: ['ms-settings:mousetouchpad', ['mouse', 'touchpad', 'cursor']],
    keyboard: ['ms-settings:typing', ['keyboard', 'typing', 'teclado', 'digitação']],
    gaming: ['ms-settings:gaming-gamebar', ['game bar', 'gaming', 'game mode', 'jogos', 'modo de jogo']],
    storage: ['ms-settings:storagesense', ['storage', 'disk space', 'armazenamento', 'espaço em disco']],
    notifications: ['ms-settings:notifications', ['notifications', 'notificações', 'não perturbe', 'do not disturb']],
    privacy: ['ms-settings:privacy', ['privacy', 'permissions', 'privacidade', 'permissões']],
    accounts: ['ms-settings:yourinfo', ['account', 'accounts', 'conta', 'contas']],
    time: ['ms-settings:dateandtime', ['date and time', 'time', 'clock', 'data e hora', 'relógio', 'fuso horário']],
    language: ['ms-settings:regionlanguage', ['language', 'region', 'idioma', 'região']],
    accessibility: ['ms-settings:easeofaccess', ['accessibility', 'contrast', 'acessibilidade', 'contraste']],
    nightlight: ['ms-settings:nightlight', ['night light', 'luz noturna']],
    printers: ['ms-settings:printers', ['printers', 'printer', 'impressoras', 'impressora']],
    about: ['ms-settings:about', ['about', 'pc name', 'system info', 'sobre', 'nome do pc', 'informações do sistema']],
  };

  /** Windows Settings pages matching what was typed: [{ id, uri }], best first, at most 3. */
  function settingsPages(q) {
    const s = String(q || '').trim();
    if (s.length < 3) return [];
    return Object.entries(PAGES)
      .map(([id, [uri, words]]) => ({ id, uri, score: Math.max(...words.map((w) => Search.scoreText(s, w))) }))
      .filter((c) => c.score >= 75)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(({ id, uri }) => ({ id, uri }));
  }

  /** Commands whose words start with what was typed, best first. */
  function commands(q) {
    const s = String(q || '').trim();
    if (s.length < 3) return [];
    return Object.entries(COMMANDS)
      .map(([id, words]) => ({ id, score: Math.max(...words.map((w) => Search.scoreText(s, w))) }))
      .filter((c) => c.score >= 70)
      .sort((a, b) => b.score - a.score)
      .map((c) => c.id);
  }

  const ENGINES = {
    google: 'https://www.google.com/search?q=',
    bing: 'https://www.bing.com/search?q=',
    duckduckgo: 'https://duckduckgo.com/?q=',
  };

  const webUrl = (engine, q) => (ENGINES[engine] || ENGINES.google) + encodeURIComponent(String(q).trim());

  /** Commands that end the Windows session and deserve a "are you sure?". */
  const needsConfirm = (id) => id === 'shutdown' || id === 'restart' || id === 'signout';

  const api = { commands, settingsPages, webUrl, needsConfirm, ENGINES: Object.keys(ENGINES), PAGES: Object.keys(PAGES) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Quick = api;
})(typeof window !== 'undefined' ? window : globalThis);
