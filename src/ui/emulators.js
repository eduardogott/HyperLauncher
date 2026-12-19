// Emulators and ROMs: each emulator has a program, the arguments to start a game with, and a
// folder of game files. Scanning the folder offers the games like any store import.
(() => {
  const H = window.HL;
  const { t, esc, B } = H;

  // {rom} is replaced by the game file. These are each emulator's usual command-line options.
  const PRESETS = [
    { id: 'retroarch', name: 'RetroArch', system: 'RetroArch', args: '-f -L "cores\\snes9x_libretro.dll" "{rom}"', exts: 'sfc smc nes gb gbc gba md gen n64 z64 cue chd iso zip 7z' },
    { id: 'dolphin', name: 'Dolphin', system: 'GameCube / Wii', args: '-b -e "{rom}"', exts: 'iso gcm rvz wbfs ciso gcz wad' },
    { id: 'pcsx2', name: 'PCSX2', system: 'PlayStation 2', args: '-batch -fullscreen -- "{rom}"', exts: 'iso chd cso gz' },
    { id: 'duckstation', name: 'DuckStation', system: 'PlayStation', args: '-batch -fullscreen -- "{rom}"', exts: 'cue chd pbp m3u iso' },
    { id: 'ppsspp', name: 'PPSSPP', system: 'PSP', args: '--fullscreen "{rom}"', exts: 'iso cso pbp chd' },
    { id: 'cemu', name: 'Cemu', system: 'Wii U', args: '-f -g "{rom}"', exts: 'wua wux wud rpx' },
    { id: 'ryujinx', name: 'Ryujinx', system: 'Nintendo Switch', args: '--fullscreen "{rom}"', exts: 'nsp xci' },
    { id: 'melonds', name: 'melonDS', system: 'Nintendo DS', args: '"{rom}"', exts: 'nds' },
    { id: 'mgba', name: 'mGBA', system: 'Game Boy Advance', args: '-f "{rom}"', exts: 'gba gb gbc' },
    { id: 'project64', name: 'Project64', system: 'Nintendo 64', args: '"{rom}"', exts: 'z64 n64 v64' },
    { id: 'snes9x', name: 'Snes9x', system: 'Super Nintendo', args: '-fullscreen "{rom}"', exts: 'sfc smc' },
    { id: 'custom', name: '', system: '', args: '"{rom}"', exts: '' },
  ];
  H.EMU_PRESETS = PRESETS;

  const dirOf = (p) => String(p).replace(/[\\/][^\\/]*$/, '');
  const fileOf = (p) => String(p).split(/[\\/]/).pop();
  const extList = (s) => String(s).split(/[\s,;]+/).map((x) => x.replace(/^\./, '').toLowerCase()).filter(Boolean);

  /** The command line for one game: {rom} becomes the file, quoted if the template did not. */
  H.romArgs = (template, rom) => (String(template).includes('{rom}') ? String(template).split('{rom}').join(rom) : `${template} "${rom}"`.trim());

  /** Settings section: the emulators set up so far. */
  H.emulatorSection = () => {
    const list = H.config.emulators;
    return `<div data-el="emus">${list.length ? list.map((e) => `<div class="emu-row" data-id="${esc(e.id)}">
        <div class="grow"><b>${esc(e.system || fileOf(e.exe))}</b><span class="note">${esc(fileOf(e.exe))} · ${esc(e.romDir || t('emuNoFolder'))}</span></div>
        <button class="pill small" data-emu="scan" ${e.romDir ? '' : 'disabled'}>${esc(t('emuScan'))}</button>
        <button class="small-btn" data-emu="edit" title="${esc(t('ctxEdit'))}" aria-label="${esc(t('ctxEdit'))}">✎</button>
        <button class="small-btn" data-emu="del" title="${esc(t('remove'))}" aria-label="${esc(t('remove'))}">✕</button></div>`).join('')
      : `<p class="note">${esc(t('emuNone'))}</p>`}</div>
      <button class="pill" data-emu="add">${esc(t('emuAdd'))}</button>`;
  };

  /** Clicks inside the Settings section. Returns true when it handled one. */
  H.emulatorClick = (e) => {
    const b = e.target.closest('[data-emu]');
    if (!b) return false;
    const id = b.closest('[data-id]')?.dataset.id;
    const emu = H.config.emulators.find((x) => x.id === id);
    const act = b.dataset.emu;
    if (act === 'add') H.openEmulator(null);
    if (act === 'edit' && emu) H.openEmulator(emu);
    if (act === 'scan' && emu) H.scanEmulator(emu);
    if (act === 'del' && emu) {
      H.config.emulators.splice(H.config.emulators.indexOf(emu), 1);
      H.save();
      b.closest('.emu-row').remove();
    }
    return true;
  };

  H.openEmulator = (emu) => {
    const isNew = !emu;
    const e = emu ? { ...emu } : { ...PRESETS[0], id: H.uid(), preset: PRESETS[0].id, exe: '', romDir: '' };
    delete e.name;
    const opt = (p) => `<option value="${p.id}" ${e.preset === p.id ? 'selected' : ''}>${esc(p.name || t('emuCustom'))}</option>`;
    const m = H.openModal(`
      <h2>${esc(isNew ? t('emuAdd').replace(/^\+\s*/, '') : t('emuEdit'))}</h2>
      <label class="field"><span>${esc(t('emuPreset'))}</span><select data-el="preset">${PRESETS.map(opt).join('')}</select></label>
      <label class="field"><span>${esc(t('emuSystem'))}</span><input type="text" data-el="system" autocomplete="off" spellcheck="false"></label>
      <label class="field"><span>${esc(t('emuExe'))}</span><div class="row"><input type="text" class="grow" data-el="exe" autocomplete="off" spellcheck="false" placeholder="C:\\Emulators\\…\\emulator.exe"><button class="pill" data-a="exe">${esc(t('browse'))}</button></div></label>
      <label class="field"><span>${esc(t('emuArgs'))}</span><input type="text" data-el="args" autocomplete="off" spellcheck="false"></label>
      <p class="note" style="margin:-6px 0 12px">${esc(t('emuArgsNote', { rom: '{rom}' }))}</p>
      <label class="field"><span>${esc(t('emuFolder'))}</span><div class="row"><input type="text" class="grow" data-el="romDir" autocomplete="off" spellcheck="false"><button class="pill" data-a="dir">${esc(t('browse'))}</button></div></label>
      <label class="field"><span>${esc(t('emuExts'))}</span><input type="text" data-el="exts" autocomplete="off" spellcheck="false"></label>
      <p class="note bad" data-el="err"></p>
      <div class="footer"><button class="pill" data-a="cancel">${esc(t('cancel'))}</button>
        <button class="pill primary" data-a="save">${esc(t('emuSaveScan'))}</button></div>`);
    const f = (k) => m.querySelector(`[data-el="${k}"]`);
    for (const k of ['system', 'exe', 'args', 'romDir', 'exts']) f(k).value = e[k] || '';
    f('preset').addEventListener('change', () => {
      const p = PRESETS.find((x) => x.id === f('preset').value);
      e.preset = p.id;
      f('system').value = p.system;
      f('args').value = p.args;
      f('exts').value = p.exts;
    });
    m.addEventListener('click', async (ev) => {
      const act = ev.target.closest('[data-a]')?.dataset.a;
      if (act === 'cancel') { H.closeModal(); H.openSettings(); }
      if (act === 'exe') { const p = await H.pick([{ name: t('fPrograms'), extensions: ['exe', 'bat', 'cmd'] }]); if (p) f('exe').value = p; }
      if (act === 'dir') { const p = await H.pickFolder(); if (p) f('romDir').value = p; }
      if (act === 'save') {
        for (const k of ['system', 'exe', 'args', 'romDir', 'exts']) e[k] = f(k).value.trim();
        if (!e.exe) { f('err').textContent = t('emuNeedExe'); return; }
        if (!e.romDir || !extList(e.exts).length) { f('err').textContent = t('emuNeedFolder'); return; }
        e.system = e.system || fileOf(e.exe).replace(/\.exe$/i, '');
        const list = H.config.emulators;
        const i = list.findIndex((x) => x.id === e.id);
        if (i >= 0) list[i] = e; else list.push(e);
        // Games already added follow the new program and options.
        for (const a of H.config.apps.filter((x) => x.emu === e.id && x.rom)) {
          Object.assign(a, { target: e.exe, args: H.romArgs(e.args, a.rom), workDir: dirOf(e.exe), source: e.system });
        }
        H.save();
        H.closeModal();
        H.scanEmulator(e);
      }
    });
  };

  /** Finds the emulator's games and offers them in the import dialog. */
  H.scanEmulator = async (emu) => {
    let roms;
    try {
      roms = await B.scanRoms(emu.romDir, extList(emu.exts));
    } catch (e) {
      return H.toast(I18n.error(e));
    }
    const infos = roms.map((r) => ({
      key: 'rom:' + r.path.toLowerCase(),
      name: r.name,
      target: emu.exe,
      args: H.romArgs(emu.args, r.path),
      workDir: dirOf(emu.exe),
      rom: r.path,
      kind: 'game',
      source: emu.system,
      emu: emu.id,
    }));
    H.openImport('emu', infos, emu.system);
  };

  H.pickFolder = async () => {
    H.state.busy++;
    try {
      const r = await B.pickFolder();
      return typeof r === 'string' ? r : r && r.path ? r.path : null;
    } catch (e) {
      H.toast(I18n.error(e));
      return null;
    } finally {
      setTimeout(() => H.state.busy--, 300);
    }
  };
})();
