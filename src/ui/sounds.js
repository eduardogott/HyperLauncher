// Short interface sounds, made on the fly (no sound files): moving, switching tabs, opening
// and closing menus, launching. Loaded after the other ui/ files, whose functions it wraps.
(() => {
  const H = window.HL;
  const { state, els } = H;

  // [frequency Hz, length s, wave, loudness 0-1, start after s]
  const TONES = {
    move: [[880, 0.04, 'sine', 0.35]],
    tab: [[587, 0.05, 'triangle', 0.5], [880, 0.07, 'triangle', 0.4, 0.045]],
    open: [[523, 0.06, 'sine', 0.5], [784, 0.09, 'sine', 0.45, 0.05]],
    menu: [[740, 0.06, 'triangle', 0.45]],
    back: [[660, 0.05, 'sine', 0.45], [440, 0.08, 'sine', 0.4, 0.045]],
    launch: [[523, 0.1, 'sine', 0.45], [659, 0.1, 'sine', 0.4, 0.07], [988, 0.2, 'sine', 0.4, 0.14]],
    key: [[1200, 0.025, 'triangle', 0.25]],
  };

  let ctx = null;
  const last = {};
  H.sound = (name) => {
    const c = H.config;
    if (!c || !c.sounds || !state.open || !TONES[name]) return;
    const now = performance.now();
    if (now - (last[name] || 0) < 40) return; // a held arrow should not buzz
    last[name] = now;
    try {
      ctx = ctx || new AudioContext();
      if (ctx.state === 'suspended') ctx.resume();
    } catch { return; }
    const vol = H.clamp(+c.soundVolume || 0, 0, 1) * 0.3;
    if (vol <= 0) return;
    for (const [f, len, wave, loud, delay = 0] of TONES[name]) {
      const t0 = ctx.currentTime + delay;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = wave;
      o.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(loud * vol, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
      o.connect(g).connect(ctx.destination);
      o.start(t0);
      o.stop(t0 + len + 0.03);
    }
  };

  /** Plays `name` after H[fn] runs, when `when(before, result)` says something happened. */
  const wrap = (fn, name, when = () => true, before = () => null) => {
    const f = H[fn];
    if (!f) return;
    H[fn] = function (...args) {
      const b = before();
      const r = f.apply(this, args);
      if (when(b, r, args)) H.sound(name);
      return r;
    };
  };
  const shown = (el) => () => el.classList.contains('show');
  wrap('moveFocus', 'move', (b, moved) => moved);
  wrap('step', 'move', (b) => b !== H.sel(), () => H.sel());
  wrap('setTab', 'tab', (b, r, [id]) => b !== id, () => state.tab);
  wrap('setMode', 'tab');
  wrap('openCtx', 'menu');
  wrap('openSortMenu', 'menu');
  wrap('openPanel', 'menu', (b) => !b, () => H.panelOpen());
  wrap('openModal', 'open', (b) => !b, shown(els.modalBackdrop));
  wrap('closeModal', 'back', (b) => b, shown(els.modalBackdrop));
  wrap('closePanel', 'back', (b) => b, () => H.panelOpen());
  wrap('openFolder', 'open');
  wrap('closeFolder', 'back', (b) => b, () => !!state.folder);
  wrap('launch', 'launch', (b, r, [a]) => !H.isFolder(a));

  // On-screen keyboard: keys with the mouse, and with the controller.
  document.addEventListener('click', (e) => { if (e.target.closest('.osk-key') && state.input !== 'pad') H.sound('key'); });
  const oskPad = H.osk.handlePad;
  H.osk.handlePad = (btn) => {
    H.sound(['a', 'x', 'y'].includes(btn) ? 'key' : ['up', 'down', 'left', 'right'].includes(btn) ? 'move' : 'back');
    return oskPad(btn);
  };
})();
