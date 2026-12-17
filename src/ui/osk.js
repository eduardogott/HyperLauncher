// On-screen keyboard, so a controller can type: searching (Y) and any text field in a
// dialog (A on it). The mouse works on it too.
(() => {
  const H = window.HL;
  const { t, esc } = H;

  const PAGES = {
    abc: ['1234567890', 'qwertyuiop', 'asdfghjkl\'', 'zxcvbnm-.,'],
    sym: ['1234567890', 'áàâãéêíóôõ', 'úüçñ&+/:;!', '?()@#_"=*%'],
  };

  const el = document.createElement('div');
  el.className = 'osk';
  el.id = 'osk';
  document.body.append(el);

  let target = null, onDone = null, page = 'abc', shift = false;

  function draw() {
    const key = (k, cls = '', label = k) => `<button class="osk-key ${cls}" data-k="${esc(k)}">${esc(label)}</button>`;
    const rows = PAGES[page].map((row) => `<div class="osk-row">${[...row].map((ch) => key(shift ? ch.toUpperCase() : ch)).join('')}</div>`).join('');
    el.innerHTML = `<div class="osk-text"><span data-el="text"></span><i class="osk-caret"></i></div>${rows}
      <div class="osk-row">
        ${key('shift', 'wide' + (shift ? ' on' : ''), '⇧')}
        ${key('page', 'wide', page === 'abc' ? 'àç?' : 'abc')}
        ${key('space', 'space', t('osk.space'))}
        ${key('back', 'wide', '⌫')}
        ${key('done', 'wide primary', t('osk.done'))}
      </div>`;
    showText();
  }

  /** Marks the focused key; :focus alone is not drawn while the window is in the background. */
  function mark() {
    el.querySelectorAll('.osk-key.cur').forEach((k) => k.classList.remove('cur'));
    if (el.contains(document.activeElement)) document.activeElement.classList.add('cur');
  }

  function showText() {
    const span = el.querySelector('[data-el="text"]');
    if (!span || !target) return;
    span.textContent = target.value || '';
    span.dataset.ph = target.placeholder || '';
  }

  function type(s) {
    target.value += s;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    if (shift) { shift = false; redraw(); }
    showText();
  }

  function erase() {
    target.value = target.value.slice(0, -1);
    target.dispatchEvent(new Event('input', { bubbles: true }));
    showText();
  }

  /** Redraws the keys, keeping the focused one in the same place. */
  function redraw() {
    const keys = [...el.querySelectorAll('.osk-key')];
    const i = keys.indexOf(document.activeElement);
    draw();
    const again = el.querySelectorAll('.osk-key');
    (again[i] || again[0]).focus();
    mark();
  }

  function press(k) {
    if (k === 'shift') { shift = !shift; return redraw(); }
    if (k === 'page') { page = page === 'abc' ? 'sym' : 'abc'; return redraw(); }
    if (k === 'space') return type(' ');
    if (k === 'back') return erase();
    if (k === 'done') return H.osk.close(true);
    type(k);
  }

  el.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus where it is
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]');
    if (b) press(b.dataset.k);
  });

  H.osk = {
    isOpen: () => el.classList.contains('show'),
    open(input, opts = {}) {
      target = input;
      onDone = opts.onDone || null;
      page = 'abc';
      shift = false;
      draw();
      el.classList.add('show');
      el.querySelector('.osk-key').focus();
      mark();
      H.renderHints();
    },
    /** `done`: the person confirmed (Menu or the Done key) rather than backed out. */
    close(done = false) {
      if (!H.osk.isOpen()) return;
      el.classList.remove('show');
      const cb = onDone;
      target = null;
      onDone = null;
      H.renderHints();
      if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur();
      if (done && cb) setTimeout(cb, 0);
    },
    handlePad(btn) {
      const arrow = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[btn];
      if (arrow) { H.moveFocus(arrow, el, '.osk-key'); return mark(); }
      if (btn === 'a') {
        const k = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.k;
        return k ? press(k) : el.querySelector('.osk-key').focus();
      }
      if (btn === 'x') return erase();
      if (btn === 'y') return type(' ');
      if (btn === 'lb') return press('shift');
      if (btn === 'rb') return press('page');
      if (btn === 'start') return H.osk.close(true);
      if (btn === 'b') return H.osk.close(false);
    },
  };
})();
