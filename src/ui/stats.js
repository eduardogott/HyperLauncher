// Play time by day, and the statistics screen: hours per week and the most played games.
(() => {
  const H = window.HL;
  const { t, esc } = H;
  const KEEP_DAYS = 400;

  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  /** Adds seconds of play to today's entry; days older than about a year are dropped. */
  H.logPlay = (id, seconds) => {
    const log = H.config.playlog;
    const today = dayKey(new Date());
    log[today] = log[today] || {};
    log[today][id] = (log[today][id] || 0) + seconds;
    const oldest = dayKey(new Date(Date.now() - KEEP_DAYS * 86400000));
    for (const k of Object.keys(log)) if (k < oldest) delete log[k];
  };

  const monday = (d) => {
    const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
    return m;
  };

  /** Seconds per week for the last `n` weeks, oldest first: [{ start: Date, seconds }]. */
  H.weeklyPlay = (n = 12, now = new Date()) => {
    const first = monday(now);
    first.setDate(first.getDate() - 7 * (n - 1));
    const weeks = Array.from({ length: n }, (_, i) => ({ start: new Date(first.getFullYear(), first.getMonth(), first.getDate() + 7 * i), seconds: 0 }));
    for (const [day, ids] of Object.entries(H.config.playlog)) {
      const [y, m, d] = day.split('-').map(Number);
      const i = Math.floor((new Date(y, m - 1, d) - first) / (7 * 86400000));
      if (i >= 0 && i < n) weeks[i].seconds += Object.values(ids).reduce((a, b) => a + b, 0);
    }
    return weeks;
  };

  /** Seconds per item since `fromKey` (a YYYY-MM-DD day). */
  const playedSince = (fromKey) => {
    const out = {};
    for (const [day, ids] of Object.entries(H.config.playlog)) {
      if (day < fromKey) continue;
      for (const [id, s] of Object.entries(ids)) out[id] = (out[id] || 0) + s;
    }
    return out;
  };

  const hours = (s) => Sort.playtime(s, I18n.lang) || '0 min';
  const short = (d) => d.toLocaleDateString(I18n.lang === 'pt' ? 'pt-BR' : 'en', { day: 'numeric', month: 'short' });

  /** Single-series column chart of hours per week (SVG), with a table for screen readers. */
  function weekChart(weeks) {
    const W = 640, Hh = 190, padL = 34, padB = 26, padT = 14;
    const max = Math.max(3600, ...weeks.map((w) => w.seconds));
    const top = Math.ceil(max / 3600 / 2) * 2 * 3600; // round the axis up to even hours
    const slot = (W - padL) / weeks.length;
    const bw = Math.max(8, Math.min(28, slot - 10));
    const y = (s) => padT + (Hh - padT - padB) * (1 - s / top);
    const grid = [0, 0.5, 1].map((f) => {
      const v = top * f;
      return `<line x1="${padL}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="st-grid"/><text x="${padL - 6}" y="${y(v) + 4}" class="st-axis" text-anchor="end">${Math.round(v / 3600)}h</text>`;
    }).join('');
    const bars = weeks.map((w, i) => {
      const x = padL + slot * i + (slot - bw) / 2;
      const yy = y(w.seconds), h = Hh - padB - yy;
      const label = `${t('statsWeekOf', { d: short(w.start) })}: ${hours(w.seconds)}`;
      const r = Math.min(4, h / 2);
      // Rounded top, square base on the axis.
      const path = h > 0.5 ? `M${x},${Hh - padB}V${yy + r}Q${x},${yy} ${x + r},${yy}H${x + bw - r}Q${x + bw},${yy} ${x + bw},${yy + r}V${Hh - padB}Z` : '';
      const xLabel = i % 2 === weeks.length % 2 ? `<text x="${x + bw / 2}" y="${Hh - 8}" class="st-axis" text-anchor="middle">${esc(short(w.start))}</text>` : '';
      return `<g class="st-bar" data-tip="${esc(label)}"><rect x="${padL + slot * i}" y="${padT}" width="${slot}" height="${Hh - padT - padB}" fill="transparent"/>${path ? `<path d="${path}"/>` : ''}${xLabel}</g>`;
    }).join('');
    const table = `<table class="sr-only"><caption>${esc(t('statsWeeks'))}</caption>${weeks.map((w) => `<tr><th>${esc(short(w.start))}</th><td>${esc(hours(w.seconds))}</td></tr>`).join('')}</table>`;
    return `<div class="st-chart"><svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc(t('statsWeeks'))}">${grid}${bars}</svg><div class="st-tip" hidden></div></div>${table}`;
  }

  /** Ranked horizontal bars, also a plain list (readable as is). */
  function topList(entries, max) {
    if (!entries.length) return `<p class="note">${esc(t('statsNone'))}</p>`;
    return `<ol class="st-top">${entries.map(([a, s]) => `<li>
      <span class="st-name">${esc(a.name)}</span>
      <span class="st-track"><span class="st-fill" style="width:${Math.max(2, (s / max) * 100)}%"></span></span>
      <span class="st-val">${esc(hours(s))}</span></li>`).join('')}</ol>`;
  }

  H.openStats = () => {
    const now = new Date();
    const weeks = H.weeklyPlay(12, now);
    const monthStart = dayKey(new Date(now.getFullYear(), now.getMonth(), 1));
    const month = playedSince(monthStart);
    const week = weeks[weeks.length - 1].seconds;
    const monthTotal = Object.values(month).reduce((a, b) => a + b, 0);
    const apps = H.config.apps.filter((a) => !H.isFolder(a));
    const allTime = apps.reduce((n, a) => n + (a.playtime || 0), 0);
    const rank = (pairs) => pairs.filter(([a, s]) => a && s > 0).sort((x, y) => y[1] - x[1]).slice(0, 8);
    const monthTop = rank(Object.entries(month).map(([id, s]) => [H.appById(id), s]));
    const allTop = rank(apps.map((a) => [a, a.playtime || 0]));
    const days = Object.keys(H.config.playlog).sort();
    const stat = (label, value) => `<div class="st-tile"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
    const m = H.openModal(`
      <h2>${esc(t('statsTitle'))}</h2>
      <div class="st-tiles">${stat(t('statsThisWeek'), hours(week))}${stat(t('statsThisMonth'), hours(monthTotal))}${stat(t('statsAllTime'), hours(allTime))}</div>
      <h3>${esc(t('statsWeeks'))}</h3>
      ${weekChart(weeks)}
      <div class="st-cols">
        <div><h3>${esc(t('statsTopMonth'))}</h3>${topList(monthTop, monthTop[0]?.[1] || 1)}</div>
        <div><h3>${esc(t('statsTopAll'))}</h3>${topList(allTop, allTop[0]?.[1] || 1)}</div>
      </div>
      <p class="note">${esc(days.length ? t('statsSince', { d: short(new Date(days[0] + 'T12:00')) }) : t('statsNoLog'))}</p>
      <div class="footer"><button class="pill primary" data-a="close">${esc(t('done'))}</button></div>`, { wide: true });
    m.querySelector('[data-a="close"]').addEventListener('click', H.closeModal);
    const tip = m.querySelector('.st-tip');
    const chart = m.querySelector('.st-chart');
    chart.addEventListener('mousemove', (e) => {
      const g = e.target.closest('.st-bar');
      tip.hidden = !g;
      if (!g) return;
      const r = chart.getBoundingClientRect();
      tip.textContent = g.dataset.tip;
      tip.style.left = H.clamp(e.clientX - r.left + 12, 0, r.width - 170) + 'px';
      tip.style.top = (e.clientY - r.top - 34) + 'px';
    });
    chart.addEventListener('mouseleave', () => (tip.hidden = true));
  };
})();
