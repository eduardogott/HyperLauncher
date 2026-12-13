# HyperLauncher

A fullscreen app and game launcher for Windows, with tabs, a tile grid and a carousel view.
Built with [Tauri 2](https://tauri.app): the UI is plain HTML/CSS/JS in `src/`; a small Rust core in `src-tauri/` handles the tray icon, global shortcut, launching and importing.

## Using it

| To | Do |
| --- | --- |
| Open / close | `Ctrl+Alt+Space` (change it in Settings), the tray icon, or the pinned taskbar icon. `Esc` or clicking another window closes it. |
| Launch | Click, or `Enter`. Type anything to search across all tabs. |
| Move around | Arrow keys; mouse wheel in the carousel. `Ctrl+Tab` switches tab, `Ctrl+M` switches view. |
| Add apps | Drag `.exe`, `.lnk` or `.url` files onto the window, click **+ Add app**, or import from Steam / Epic (Settings, ⚙). |
| Arrange | Drag tiles to reorder. Right-click a tile to resize it, choose its tabs, run as admin, open its folder, edit or remove it. |
| Tabs | Settings: rename, reorder, add, delete; each tab remembers tiles or carousel. |
| Start with Windows | Tray icon menu, or Settings. It then starts hidden in the tray. |
| Quit | Tray icon menu → Quit. |

Settings live in `%APPDATA%\app.hyperlauncher.desktop\config.json`; cover art and icons are cached in `%LOCALAPPDATA%\app.hyperlauncher.desktop\images`.

## Developing

Needs Node.js, Rust (rustup) and the Visual Studio C++ build tools with a Windows SDK.

```powershell
npm install
npm run dev      # runs the app; reloads on UI changes
npm run build    # installer in src-tauri\target\release\bundle\nsis
npm run ui       # UI only, in a browser at http://localhost:5174, with sample data
```

### Versions

`0.MINOR.PATCH` until 1.0: a new feature bumps MINOR, a fix bumps PATCH. Every visible change gets an entry in [CHANGELOG.md](CHANGELOG.md), with the date as DD/MM/YYYY.

```powershell
npm run set-version 0.1.1   # updates package.json, package-lock.json and Cargo.toml
```

The app (and installer) read the version from `package.json`; it shows in the tooltip on the "HyperLauncher" name.

If `cargo` isn't found in an older terminal, `.\tools\dev.ps1` (or `.\tools\dev.ps1 build`) adds it to PATH first.

| Path | What |
| --- | --- |
| `src/app.js` | All UI behaviour: views, keyboard, drag-to-reorder, dialogs |
| `src/bridge.js` | Calls into Rust; sample data when opened in a plain browser |
| `src-tauri/src/main.rs` | Window, tray, hotkey, single instance, commands |
| `src-tauri/src/import.rs` | Steam/Epic import, dropped files, image cache |
| `src-tauri/src/win.rs` | `ShellExecute` launching and icon extraction |
| `mockup/` | The original clickable mockup |

## License

Code under the [MIT license](LICENSE).
