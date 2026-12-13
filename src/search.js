// Smart search: ignores accents and case, matches word starts and acronyms ("cs2" finds
// "Counter-Strike 2", "gta" finds "Grand Theft Auto V"), tolerates small typos
// ("cyberpnuk") and also looks at each app's aliases. Works in the page and in Node (tests).
(function (root) {
  const normalize = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const words = (s) => normalize(s).split(/[^a-z0-9]+/).filter(Boolean);
  const compact = (s) => normalize(s).replace(/[^a-z0-9]/g, '');

  /** Edit distance where swapping two neighbouring letters counts as one edit. */
  function distance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }

  /** First letters of the words, keeping numbers whole: "Counter-Strike 2" -> "cs2". */
  const acronym = (s) => words(s).map((w) => (/^\d+$/.test(w) ? w : w[0])).join('');

  function isSubsequence(q, text) {
    let i = 0;
    for (const ch of text) if (ch === q[i]) i++;
    return i === q.length;
  }

  /** How well `query` matches `text`: 0 (no match) to 100 (exact). */
  function scoreText(query, text) {
    const q = normalize(query).trim();
    const t = normalize(text);
    if (!q || !t) return 0;
    if (t === q) return 100;
    if (t.startsWith(q)) return 90;
    const ws = words(text);
    const qc = compact(q);
    if (ws.some((w) => w.startsWith(q))) return 80;
    if (qc.length >= 2 && acronym(text).startsWith(qc)) return 75;
    const qw = words(q);
    if (qw.length > 1 && qw.every((x) => ws.some((w) => w.startsWith(x)))) return 70;
    if (t.includes(q)) return 60;
    if (qc.length >= 2 && compact(text).includes(qc)) return 55;
    if (qc.length >= 4) {
      const max = qc.length >= 8 ? 2 : 1;
      const candidates = [...ws, compact(text)].flatMap((w) => [w, w.slice(0, qc.length)]);
      const best = Math.min(...candidates.map((w) => distance(qc, w)));
      if (best <= max) return 45 - best * 5;
    }
    if (qc.length >= 3 && isSubsequence(qc, compact(text))) return 25;
    return 0;
  }

  /** Best score for an app across its name, aliases and store. */
  function score(app, query) {
    const aliases = String(app.aliases || '').split(',').map((s) => s.trim()).filter(Boolean);
    let best = scoreText(query, app.name);
    for (const a of aliases) best = Math.max(best, scoreText(query, a) - 2);
    if (app.source) best = Math.max(best, scoreText(query, app.source) >= 90 ? 20 : 0);
    return best;
  }

  /** Items matching `query`, best first; ties keep the original order. */
  function search(items, query) {
    return items
      .map((item, i) => ({ item, i, s: score(item, query) }))
      .filter((r) => r.s > 0)
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .map((r) => r.item);
  }

  const api = { normalize, distance, acronym, scoreText, score, search };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Search = api;
})(typeof window !== 'undefined' ? window : globalThis);
