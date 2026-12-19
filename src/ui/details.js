// Game details (description, screenshots, trailers from the Steam store) and trailers
// playing behind the carousel. Steam's trailers are HLS streams, played with hls.js.
(() => {
  const H = window.HL;
  const { els, state, t, esc, B } = H;
  const cache = new Map(); // appid → details, or null when Steam has none

  /** The Steam app id of an item, if it is a Steam game. */
  H.steamId = (a) => {
    const k = String(a.key || '');
    if (k.startsWith('steam:')) return k.slice(6);
    const m = String(a.target || '').match(/^steam:\/\/(?:rungameid|run)\/(\d+)/);
    return m ? m[1] : null;
  };

  async function details(appid) {
    if (cache.has(appid)) return cache.get(appid);
    const d = await B.gameDetails(appid, I18n.lang).catch(() => null);
    cache.set(appid, d);
    return d;
  }

  // ---------- video ----------
  let hlsLoading = null;
  function loadHls() {
    if (window.Hls) return Promise.resolve(window.Hls);
    hlsLoading = hlsLoading || new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = 'vendor/hls.light.min.js';
      s.onload = () => ok(window.Hls);
      s.onerror = fail;
      document.head.append(s);
    });
    return hlsLoading;
  }

  /** Plays a Steam trailer in `video`. Returns a function that stops it. */
  async function playMovie(video, movie, { quality = 'auto' } = {}) {
    if (!movie) return () => {};
    const plain = movie.mp4 || movie.webm;
    if (plain) {
      video.src = plain;
      return () => { video.removeAttribute('src'); video.load(); };
    }
    if (!movie.hls) return () => {};
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = movie.hls;
      return () => { video.removeAttribute('src'); video.load(); };
    }
    const Hls = await loadHls().catch(() => null);
    if (!Hls || !Hls.isSupported()) return () => {};
    const hls = new Hls({ capLevelToPlayerSize: true, maxBufferLength: 20, startLevel: quality === 'low' ? 1 : -1 });
    hls.loadSource(movie.hls);
    hls.attachMedia(video);
    return () => hls.destroy();
  }

  const pickMovie = (d) => d && d.movies && (d.movies.find((m) => m.highlight) || d.movies[0]);

  // ---------- details dialog ----------
  H.openDetails = async (a) => {
    if (!a || H.isFolder(a)) return;
    stopTrailer();
    const appid = H.steamId(a);
    const running = state.running.has(a.id);
    const played = Sort.playtime(a.playtime, I18n.lang);
    const facts = [a.source, running ? t('runningNow') : H.ago(a), played && t('playedFor', { time: played })].filter(Boolean);
    const playLabel = running ? t('switchTo') : a.kind === 'game' ? t('play') : t('open');
    const hero = a.hero || a.image || a.cover || a.header;
    const body = (d) => {
      const chips = d ? [d.genres?.join(', '), d.released, d.developers?.join(', '), d.metacritic && `Metacritic ${d.metacritic}`].filter(Boolean) : [];
      const movie = pickMovie(d);
      const shots = d?.screenshots || [];
      return `
        <div class="det-hero" style="${hero || d?.background ? `background-image:url('${esc(hero ? H.url(hero) : d.background)}')` : `background:${esc(H.gradient(a))}`}">
          <div class="det-head">${a.logo ? `<img class="det-logo" src="${esc(H.url(a.logo))}" alt="${esc(a.name)}" onerror="this.outerHTML='<h2>${esc(a.name)}</h2>'">` : `<h2>${esc(a.name)}</h2>`}
            <p class="det-facts">${esc(facts.join('  ·  '))}</p></div>
        </div>
        ${chips.length ? `<div class="det-chips">${chips.map((c) => `<span>${esc(c)}</span>`).join('')}</div>` : ''}
        ${d?.description ? `<p class="det-desc">${esc(d.description)}</p>` : ''}
        ${movie || shots.length ? `<div class="det-viewer">${movie ? '<video controls playsinline preload="none"></video>' : `<img src="${esc(shots[0].full)}" alt="">`}</div>
          <div class="det-shots">${movie ? `<button data-shot="movie" class="on" aria-label="${esc(t('trailer'))}"><img src="${esc(movie.thumb)}" alt=""><span>▶</span></button>` : ''}
          ${shots.map((s, i) => `<button data-shot="${i}" aria-label="${esc(t('screenshotN', { n: i + 1 }))}" class="${!movie && i === 0 ? 'on' : ''}"><img src="${esc(s.thumb)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
        ${appid && d === null ? `<p class="note">${esc(t('detailsNone'))}</p>` : ''}
        ${!appid ? `<p class="note">${esc(t('detailsOnlySteam'))}</p>` : ''}
        <div class="footer"><button class="pill" data-a="close">${esc(t('close'))}</button>
          <button class="pill primary" data-a="play">${esc(playLabel)}</button></div>`;
    };
    const m = H.openModal(appid ? `${body(undefined)}<p class="note" data-el="loading">${esc(t('detailsLoading'))}</p>` : body(undefined), { wide: true, onClose: () => stop() });
    m.classList.add('details');
    let stop = () => {};
    const wire = (d) => {
      const video = m.querySelector('.det-viewer video');
      const movie = pickMovie(d);
      if (video && movie) { video.poster = movie.thumb || ''; playMovie(video, movie).then((s) => (stop = s)); }
    };
    m.addEventListener('click', (e) => {
      const act = e.target.closest('[data-a]')?.dataset.a;
      if (act === 'close') H.closeModal();
      if (act === 'play') { H.closeModal(); H.launch(a); }
      const shot = e.target.closest('[data-shot]');
      if (!shot) return;
      const d = cache.get(appid);
      const viewer = m.querySelector('.det-viewer');
      m.querySelectorAll('[data-shot]').forEach((b) => b.classList.toggle('on', b === shot));
      stop();
      stop = () => {};
      if (shot.dataset.shot === 'movie') {
        viewer.innerHTML = '<video controls playsinline autoplay></video>';
        playMovie(viewer.querySelector('video'), pickMovie(d)).then((s) => (stop = s));
      } else {
        viewer.innerHTML = `<img src="${esc(d.screenshots[+shot.dataset.shot].full)}" alt="">`;
      }
    });
    if (!appid) return;
    const d = await details(appid);
    if (!els.modal.contains(m) || !m.classList.contains('details')) return; // closed meanwhile
    m.innerHTML = body(d);
    wire(d);
    if (state.input === 'pad') H.focusStep(m, 1);
  };

  // ---------- trailers behind the carousel ----------
  let trailer = null; // { id, video, stop }
  let timer = null;

  function stopTrailer() {
    clearTimeout(timer);
    if (!trailer) return;
    const { video, stop } = trailer;
    trailer = null;
    video.classList.remove('on');
    setTimeout(() => { stop(); video.remove(); }, 450);
  }
  H.stopTrailer = stopTrailer;

  function trailerSoon() {
    const a = H.currentMode() === 'carousel' ? H.visibleApps()[H.sel()] : null;
    if (trailer && a && trailer.id === a.id) return;
    stopTrailer();
    if (!a || !H.config.trailers || !state.open || !H.steamId(a)) return;
    // Wait until browsing stops on one game.
    timer = setTimeout(async () => {
      const d = await details(H.steamId(a));
      const still = H.currentMode() === 'carousel' && H.visibleApps()[H.sel()] === a;
      const busy = els.modalBackdrop.classList.contains('show');
      const movie = pickMovie(d);
      if (!movie || !still || busy || !state.open) return;
      const video = document.createElement('video');
      video.className = 'bg-video';
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute('aria-hidden', 'true');
      els.carouselBg.append(video);
      const stop = await playMovie(video, movie, { quality: 'low' });
      trailer = { id: a.id, video, stop };
      video.addEventListener('playing', () => trailer && trailer.video === video && video.classList.add('on'), { once: true });
      video.play().catch(() => {});
    }, 2200);
  }

  els.carouselBg = document.querySelector('.carousel-bg');
  const layout = H.layoutCarousel;
  H.layoutCarousel = (...args) => { const r = layout(...args); trailerSoon(); return r; };
  const renderTiles = H.renderTiles;
  H.renderTiles = (...args) => { stopTrailer(); return renderTiles(...args); };
  const hide = H.hide;
  H.hide = (...args) => { stopTrailer(); return hide(...args); };
})();
