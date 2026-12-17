// Quick commands typed into the search box: lock, sleep, shut down, restart, sign out and
// the launcher's settings, in English and Portuguese, plus web search addresses.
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
  };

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

  const api = { commands, webUrl, needsConfirm, ENGINES: Object.keys(ENGINES) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Quick = api;
})(typeof window !== 'undefined' ? window : globalThis);
