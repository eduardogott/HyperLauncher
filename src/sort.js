// Ordering of a tab: by hand, by name, by last played or by play time, with favorites
// always first. Folders count as the sum (play time) or the latest (last played) of what
// is inside. Works in the page and in Node (tests).
(function (root) {
  const MODES = ['manual', 'name', 'recent', 'playtime'];

  /**
   * `items` in display order. `kids(folder)` lists a folder's apps; `name(item)` gives the
   * shown name. The original order breaks ties, so "manual" keeps it as it is.
   */
  function sortItems(items, mode, { kids = () => [], name = (a) => a.name || '' } = {}) {
    const isFolder = (a) => a.kind === 'folder';
    const last = (a) => (isFolder(a) ? Math.max(0, ...kids(a).map((k) => k.lastLaunched || 0)) : a.lastLaunched || 0);
    const played = (a) => (isFolder(a) ? kids(a).reduce((n, k) => n + (k.playtime || 0), 0) : a.playtime || 0);
    const fav = (a) => (a.fav ? 1 : 0);
    const by = {
      manual: () => 0,
      name: (a, b) => name(a).localeCompare(name(b), undefined, { sensitivity: 'base', numeric: true }),
      recent: (a, b) => last(b) - last(a),
      playtime: (a, b) => played(b) - played(a),
    }[MODES.includes(mode) ? mode : 'manual'];
    return items
      .map((item, i) => ({ item, i }))
      .sort((a, b) => fav(b.item) - fav(a.item) || by(a.item, b.item) || a.i - b.i)
      .map((x) => x.item);
  }

  /**
   * Stores `shown` (a reordered subset of `all`) as the order by hand: each of those items
   * takes the next of the places they already had in `all`. Changes `all` in place.
   */
  function keepOrder(all, shown) {
    const places = shown.map((a) => all.indexOf(a)).filter((i) => i >= 0).sort((a, b) => a - b);
    places.forEach((p, k) => (all[p] = shown[k]));
    return all;
  }

  /** "45 min", "12 h", "1.234 h" — rounded the way people say play time. */
  function playtime(seconds, lang = 'en') {
    const m = Math.round((seconds || 0) / 60);
    if (m < 1) return null;
    if (m < 60) return `${m} min`;
    const h = m < 600 ? Math.round(m / 6) / 10 : Math.round(m / 60);
    return `${h.toLocaleString(lang.startsWith('pt') ? 'pt-BR' : 'en')} h`;
  }

  const api = { MODES, sortItems, keepOrder, playtime };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sort = api;
})(typeof window !== 'undefined' ? window : globalThis);
