// The top-left corner: clock, network, volume, batteries and what is playing, and the quick
// panel they open (media controls, volume, microphone, Discord, devices).
(() => {
  const H = window.HL;
  const { els, state, t, esc, B } = H;

  const ICON = {
    wifi: (bars) => `<svg viewBox="0 0 24 24" class="st-ic"><path d="M2 9a15 15 0 0120 0" opacity="${bars >= 3 ? 1 : 0.3}"/><path d="M5 12.5a10 10 0 0114 0" opacity="${bars >= 2 ? 1 : 0.3}"/><path d="M8.5 16a5 5 0 017 0"/><circle cx="12" cy="19" r="1.2" fill="currentColor"/></svg>`,
    ethernet: '<svg viewBox="0 0 24 24" class="st-ic"><path d="M5 4h14v11H5z M9 15v3 M15 15v3 M7 18h10 M9 8v3 M12 8v3 M15 8v3"/></svg>',
    offline: '<svg viewBox="0 0 24 24" class="st-ic"><path d="M2 9a15 15 0 0120 0 M5 12.5a10 10 0 0114 0" opacity=".3"/><path d="M4 4l16 16"/></svg>',
    vol: (v, muted) => `<svg viewBox="0 0 24 24" class="st-ic"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke="none"/>${muted ? '<path d="M17 9l5 6 M22 9l-5 6"/>' : `${v > 0 ? '<path d="M16 9.5a4 4 0 010 5"/>' : ''}${v > 0.5 ? '<path d="M18.5 7a7.5 7.5 0 010 10"/>' : ''}`}</svg>`,
    mic: (muted) => `<svg viewBox="0 0 24 24" class="st-ic"><path d="M9 4h6v10H9z M6 11a6 6 0 0012 0 M12 17v4"/>${muted ? '<path d="M4 4l16 16"/>' : ''}</svg>`,
    battery: (p, charging) => `<svg viewBox="0 0 24 24" class="st-ic"><path d="M3 8h16v8H3z M21 11v2"/><path d="M5 10h${Math.round(12 * H.clamp(p, 0, 100) / 100)}v4H5z" fill="currentColor" stroke="none"/>${charging ? '<path d="M12 6l-2 6h3l-2 6" stroke-width="1.6"/>' : ''}</svg>`,
    controller: '<svg viewBox="0 0 24 24" class="st-ic"><path d="M7 8h10a4 4 0 014 4l1 4a2 2 0 01-3.5 1.5L16 15H8l-2.5 2.5A2 2 0 012 16l1-4a4 4 0 014-4z M7 10.5v3 M5.5 12h3"/><circle cx="16" cy="11" r=".8" fill="currentColor"/><circle cx="17.8" cy="13" r=".8" fill="currentColor"/></svg>',
    headset: '<svg viewBox="0 0 24 24" class="st-ic"><path d="M4 14v-2a8 8 0 0116 0v2 M4 14h3v6H5a1 1 0 01-1-1z M20 14h-3v6h2a1 1 0 001-1z"/></svg>',
    mouse: '<svg viewBox="0 0 24 24" class="st-ic"><path d="M7 9a5 5 0 0110 0v6a5 5 0 01-10 0z M12 4v5"/></svg>',
    keyboard: '<svg viewBox="0 0 24 24" class="st-ic"><path d="M3 7h18v10H3z M6 10h1 M9 10h1 M12 10h1 M15 10h1 M18 10h1 M7 14h10"/></svg>',
    other: '<svg viewBox="0 0 24 24" class="st-ic"><path d="M7 3h10v18H7z M11 18h2"/></svg>',
    prev: '<svg viewBox="0 0 24 24" class="st-ic"><path d="M18 6l-8 6 8 6z M6 6v12" fill="currentColor"/></svg>',
    next: '<svg viewBox="0 0 24 24" class="st-ic"><path d="M6 6l8 6-8 6z M18 6v12" fill="currentColor"/></svg>',
    play: '<svg viewBox="0 0 24 24" class="st-ic"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24" class="st-ic"><path d="M7 5h3.5v14H7z M13.5 5H17v14h-3.5z" fill="currentColor" stroke="none"/></svg>',
    discordMute: '<svg viewBox="0 0 24 24" class="st-ic"><path d="M9 4h6v10H9z M6 11a6 6 0 0012 0 M12 17v4 M4 4l16 16"/></svg>',
    deafen: '<svg viewBox="0 0 24 24" class="st-ic"><path d="M4 14v-2a8 8 0 0116 0v2 M4 14h3v6H5a1 1 0 01-1-1z M20 14h-3v6h2a1 1 0 001-1z M3 3l18 18"/></svg>',
    stats: '<svg viewBox="0 0 24 24" class="st-ic"><path d="M4 20V10 M10 20V4 M16 20v-7 M22 20H2"/></svg>',
  };

  /** "SpotifyAB.SpotifyMusic_…!Spotify" → "Spotify", "msedge.exe" → "Edge". */
  H.mediaAppName = (id) => {
    const s = String(id || '').toLowerCase();
    const known = [['spotify', 'Spotify'], ['msedge', 'Edge'], ['chrome', 'Chrome'], ['firefox', 'Firefox'], ['opera', 'Opera'], ['brave', 'Brave'],
      ['zunemusic', t('mediaPlayer')], ['vlc', 'VLC'], ['deezer', 'Deezer'], ['tidal', 'TIDAL'], ['applemusic', 'Apple Music'], ['youtube', 'YouTube Music']];
    const hit = known.find(([k]) => s.includes(k));
    if (hit) return hit[1];
    const last = String(id || '').split('!').pop().replace(/\.exe$/i, '').split('.').pop();
    return last ? last[0].toUpperCase() + last.slice(1) : '';
  };

  const pct = (p) => (p == null ? '' : `${p}%`);
  const low = (p) => p != null && p <= 20;
  const clock = () => new Date().toLocaleTimeString(I18n.lang === 'pt' ? 'pt-BR' : 'en', { hour: '2-digit', minute: '2-digit' });

  // ---------- the strip in the top bar ----------
  H.renderStatus = () => {
    const c = H.config.topbar;
    const s = state.status;
    const m = state.media;
    const parts = [];
    if (c.clock) parts.push(`<span class="st-clock">${esc(clock())}</span>`);
    if (c.status && s) {
      const net = s.net || {};
      parts.push(net.kind === 'wifi' ? ICON.wifi(net.signal == null ? 3 : net.signal > 66 ? 3 : net.signal > 33 ? 2 : 1) : net.kind === 'ethernet' ? ICON.ethernet : ICON.offline);
      if (s.volume != null) parts.push(ICON.vol(s.volume, s.muted));
      if (s.mic_muted) parts.push(`<span class="st-warn">${ICON.mic(true)}</span>`);
      if (s.battery) parts.push(`<span class="${low(s.battery.percent) ? 'st-warn' : ''}">${ICON.battery(s.battery.percent, s.battery.charging)}<small>${s.battery.percent}%</small></span>`);
      for (const d of (s.devices || []).slice(0, 4)) {
        parts.push(`<span class="${low(d.percent) ? 'st-warn' : ''}" title="${esc(d.name)}">${ICON[d.kind] || ICON.other}<small>${pct(d.percent)}</small></span>`);
      }
    }
    const media = c.media && m
      ? `<span class="st-media">${m.thumb ? `<img src="${esc(H.url(m.thumb))}" alt="" onerror="this.remove()">` : ''}<span class="st-song">${esc(m.title)}${m.artist ? ` <i>· ${esc(m.artist)}</i>` : ''}</span></span>`
      : '';
    els.statusBar.hidden = !parts.length && !media;
    els.statusBar.innerHTML = parts.length || media
      ? `<button class="st-btn" data-a="panel" aria-label="${esc(statusLabel())}" title="${esc(t('panelTitle'))} (Ctrl+Q)">${parts.join('')}${media}</button>
         ${media ? `<button class="st-play" data-m="toggle" aria-label="${esc(m.playing ? t('mediaPause') : t('mediaPlay'))}">${m.playing ? ICON.pause : ICON.play}</button>` : ''}`
      : '';
    if (H.panelOpen()) drawPanel(false);
  };

  /** One sentence describing the status strip, for screen readers. */
  function statusLabel() {
    const s = state.status, m = state.media, bits = [clock()];
    if (s) {
      bits.push(t('net.' + (s.net?.kind || 'none')));
      if (s.volume != null) bits.push(s.muted ? t('volMuted') : t('volumeN', { n: Math.round(s.volume * 100) }));
      if (s.battery) bits.push(t('batteryN', { n: s.battery.percent }));
      for (const d of s.devices || []) bits.push(`${d.name} ${pct(d.percent)}`);
    }
    if (m) bits.push(`${m.title} ${m.artist}`);
    return bits.join(', ');
  }

  els.statusBar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.a === 'panel') H.openPanel();
    if (b.dataset.m) mediaAction(b.dataset.m);
  });

  // ---------- reading the system ----------
  async function pollStatus() {
    if (!state.open || !H.config.topbar.status) return;
    state.status = await B.getStatus().catch(() => state.status);
    H.renderStatus();
  }
  async function pollMedia() {
    if (!state.open || !H.config.topbar.media) return;
    const before = JSON.stringify(state.media);
    state.media = await B.nowPlaying().catch(() => null);
    if (JSON.stringify(state.media) !== before) H.renderStatus();
  }
  async function mediaAction(what) {
    await B.mediaAction(what).catch((e) => H.toast(I18n.error(e)));
    setTimeout(pollMedia, 250);
  }

  H.startStatus = () => {
    H.renderStatus();
    pollStatus();
    pollMedia();
    setInterval(() => { if (state.open) { H.renderStatus(); H.renderPlaying(); } }, 15000); // clock
    H.renderPlaying();
    setInterval(pollStatus, 8000);
    setInterval(pollMedia, 2500);
  };
  H.statusShown = () => { pollStatus(); pollMedia(); H.renderPlaying(); };

  // ---------- the game that is open, at the top right ----------
  const chip = H.$('#playingChip');
  /** "23 min", "1 h 05 min". */
  const sessionTime = (ms) => {
    const m = Math.floor(ms / 60000);
    if (m < 1) return t('justStarted');
    if (m < 60) return `${m} min`;
    return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
  };
  H.renderPlaying = () => {
    const since = state.runSince || new Map();
    const open = [...since.entries()]
      .map(([id, t0]) => ({ a: H.appById(id), t0 }))
      .filter((x) => x.a && x.a.kind === 'game')
      .sort((x, y) => y.t0 - x.t0);
    const cur = open[0];
    chip.hidden = !cur || !H.config.topbar.playing;
    if (chip.hidden) return;
    const { a, t0 } = cur;
    const session = sessionTime(Date.now() - t0);
    const total = Sort.playtime((a.playtime || 0) + (Date.now() - t0) / 1000, I18n.lang);
    chip.dataset.id = a.id;
    chip.innerHTML = `${ICON.controller}<span class="pc-name">${esc(a.name)}</span><span class="pc-time">${esc(session)}</span>${total ? `<small>${esc(t('totalTime', { time: total }))}</small>` : ''}`;
    chip.title = t('playingTip', { name: a.name });
    chip.setAttribute('aria-label', t('playingLabel', { name: a.name, session, total: total || session }));
  };
  chip.addEventListener('click', () => { const a = H.appById(chip.dataset.id); if (a) H.launch(a); });

  // ---------- Settings → search for devices ----------
  const VIA = { xinput: 'probeVia.xinput', controller: 'probeVia.controller', bluetooth: 'probeVia.bluetooth', receiver: 'probeVia.receiver' };
  H.probeDevices = async (note, list, btn) => {
    btn.disabled = true;
    note.className = 'note grow';
    note.textContent = t('probeLooking');
    list.innerHTML = '';
    let r;
    try {
      r = await B.probeDevices();
    } catch (e) {
      note.className = 'note grow bad';
      note.textContent = I18n.error(e);
      return;
    } finally {
      btn.disabled = false;
    }
    const rows = r.found.map((d) => ({
      icon: ICON[d.kind] || ICON.other,
      name: d.name,
      via: t(VIA[d.via] || 'probeVia.controller'),
      value: d.state === 'ok' ? `${d.percent}%${d.charging ? ' ⚡' : ''}` : t('probeState.' + d.state),
      ok: d.state === 'ok',
    }));
    if (r.pc_battery) rows.unshift({ icon: ICON.battery(r.pc_battery.percent, r.pc_battery.charging), name: t('thisPc'), via: t('probeVia.pc'), value: `${r.pc_battery.percent}%`, ok: true });
    const shown = rows.filter((x) => x.ok).length;
    if (!rows.length) {
      note.className = 'note grow bad';
      note.textContent = t('probeNone');
    } else {
      note.textContent = shown ? t('probeShown', { n: shown }) : t('probeNoLevels');
    }
    list.innerHTML = rows.length ? `<ul class="probe-list">${rows.map((x) => `<li>${x.icon}<span class="grow"><b>${esc(x.name)}</b><small>${esc(x.via)}</small></span><em class="${x.ok ? 'ok' : ''}">${esc(x.value)}</em></li>`).join('')}</ul>` : '';
    H.announce(note.textContent);
    pollStatus();
  };

  // ---------- quick panel ----------
  H.panelOpen = () => els.qpanel.classList.contains('show');
  H.openPanel = () => {
    if (H.panelOpen()) return;
    H.closeCtx();
    els.qpanel.classList.add('show');
    drawPanel(true);
    pollStatus();
    pollMedia();
  };
  H.closePanel = () => {
    if (!H.panelOpen()) return;
    els.qpanel.classList.remove('show');
  };
  document.addEventListener('mousedown', (e) => {
    if (H.panelOpen() && !els.qpanel.contains(e.target) && !els.statusBar.contains(e.target)) H.closePanel();
  });

  function drawPanel(focus) {
    const s = state.status || {};
    const m = state.media;
    const had = document.activeElement && els.qpanel.contains(document.activeElement) ? document.activeElement.dataset.k : null;
    const vol = Math.round((s.volume ?? 0) * 100);
    const media = m ? `<div class="qp-media">
        ${m.thumb ? `<img src="${esc(H.url(m.thumb))}" alt="" onerror="this.remove()">` : '<span class="qp-noart">♪</span>'}
        <div class="qp-song"><b>${esc(m.title)}</b><span>${esc(m.artist)}</span><small>${esc(H.mediaAppName(m.app))}</small></div>
        <div class="qp-ctrl">
          <button data-k="prev" data-m="prev" ${m.can_prev ? '' : 'disabled'} aria-label="${esc(t('mediaPrev'))}">${ICON.prev}</button>
          <button data-k="toggle" data-m="toggle" class="big" aria-label="${esc(m.playing ? t('mediaPause') : t('mediaPlay'))}">${m.playing ? ICON.pause : ICON.play}</button>
          <button data-k="next" data-m="next" ${m.can_next ? '' : 'disabled'} aria-label="${esc(t('mediaNext'))}">${ICON.next}</button>
        </div></div>`
      : `<p class="note">${esc(t('mediaNone'))}</p>`;
    const sound = s.volume == null ? '' : `<div class="qp-row">
        <button class="qp-ic${s.muted ? ' on' : ''}" data-k="mute" data-a="mute" aria-label="${esc(s.muted ? t('volUnmute') : t('volMute'))}" title="${esc(s.muted ? t('volUnmute') : t('volMute'))}">${ICON.vol(s.volume, s.muted)}</button>
        <input type="range" data-k="vol" min="0" max="100" step="5" value="${vol}" aria-label="${esc(t('volume'))}">
        <span class="qp-val">${vol}%</span></div>`;
    const mic = s.mic_muted == null ? '' : `<button class="qp-tog${s.mic_muted ? ' on warn' : ''}" data-k="mic" data-a="mic">${ICON.mic(s.mic_muted)}<span>${esc(s.mic_muted ? t('micMuted') : t('micOn'))}</span></button>`;
    const discord = s.discord ? `<div class="qp-label">Discord</div><div class="qp-grid">
        <button class="qp-tog" data-k="dmute" data-a="dmute">${ICON.discordMute}<span>${esc(t('discordMute'))}</span></button>
        <button class="qp-tog" data-k="ddeafen" data-a="ddeafen">${ICON.deafen}<span>${esc(t('discordDeafen'))}</span></button></div>
        <p class="note small">${esc(t('discordNote', { mute: H.prettyKey(H.config.discordKeys.mute), deafen: H.prettyKey(H.config.discordKeys.deafen) }))}</p>` : '';
    const devices = (s.devices || []).length || s.battery
      ? `<div class="qp-label">${esc(t('devices'))}</div><ul class="qp-devs">
        ${s.battery ? `<li>${ICON.battery(s.battery.percent, s.battery.charging)}<span>${esc(t('thisPc'))}</span><b class="${low(s.battery.percent) ? 'warn' : ''}">${s.battery.percent}%</b></li>` : ''}
        ${(s.devices || []).map((d) => `<li>${ICON[d.kind] || ICON.other}<span>${esc(d.name)}</span><b class="${low(d.percent) ? 'warn' : ''}">${esc(pct(d.percent))}${d.charging ? ' ⚡' : ''}</b></li>`).join('')}</ul>`
      : '';
    const net = s.net ? `<p class="note">${esc(t('net.' + s.net.kind))}${s.net.name ? ' · ' + esc(s.net.name) : ''}${s.net.signal != null ? ' · ' + s.net.signal + '%' : ''}</p>` : '';
    els.qpanel.innerHTML = `${media}${sound}<div class="qp-grid">${mic}</div>${discord}${devices}${net}
      <div class="qp-foot"><button class="pill small" data-k="stats" data-a="stats">${esc(t('statsTitle'))}</button>
      <button class="pill small" data-k="settings" data-a="settings">${esc(t('settings'))}</button></div>`;
    const again = had && els.qpanel.querySelector(`[data-k="${had}"]`);
    if (again) again.focus();
    else if (focus && state.input === 'pad') H.focusStep(els.qpanel, 1);
  }

  let volTimer;
  els.qpanel.addEventListener('input', (e) => {
    if (e.target.dataset.k !== 'vol') return;
    const v = +e.target.value / 100;
    e.target.nextElementSibling.textContent = Math.round(v * 100) + '%';
    if (state.status) { state.status.volume = v; state.status.muted = false; }
    clearTimeout(volTimer);
    volTimer = setTimeout(() => B.setVolume(v).catch((err) => H.toast(I18n.error(err))), 60);
  });

  const pressDiscord = (keys) => {
    state.ignoreKeysUntil = performance.now() + 600;
    B.sendKeys(keys).then(() => H.toast(t('discordSent'))).catch((e) => H.toast(I18n.error(e)));
  };

  els.qpanel.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.m) return mediaAction(b.dataset.m);
    const s = state.status || {};
    const act = b.dataset.a;
    if (act === 'mute') { await B.setMute(false, !s.muted).catch((err) => H.toast(I18n.error(err))); pollStatus(); }
    if (act === 'mic') { await B.setMute(true, !s.mic_muted).catch((err) => H.toast(I18n.error(err))); pollStatus(); }
    if (act === 'dmute') pressDiscord(H.config.discordKeys.mute);
    if (act === 'ddeafen') pressDiscord(H.config.discordKeys.deafen);
    if (act === 'stats') { H.closePanel(); H.openStats(); }
    if (act === 'settings') { H.closePanel(); H.openSettings(); }
  });
})();
