# HyperLauncher

A fullscreen app and game launcher for Windows, with tabs, a tile grid and a carousel view.
Built with [Tauri 2](https://tauri.app): the UI is plain HTML/CSS/JS in `src/`; a small Rust core in `src-tauri/` handles the tray icon, global shortcut, launching and importing.

## Using it

| To | Do |
| --- | --- |
| Open / close | `Ctrl+Alt+Space` (change it in Settings), the tray icon, or the pinned taskbar icon. `Esc` or clicking another window closes it. |
| Launch | Click, or `Enter`. Type anything to search across all tabs; typos, initials (`cs2`) and each app's other names work. |
| Move around | Arrow keys; mouse wheel in the carousel. `Ctrl+Tab` switches tab, `Ctrl+M` switches view. |
| Controller | Xbox/XInput: D-pad or stick to move, A open, B back, X options, Y switch view, LB/RB tabs, Menu settings. **View + Menu** opens it from anywhere. |
| Size | Automatic for the screen, or set it in Settings. `Ctrl +` / `Ctrl −` / `Ctrl 0` (automatic). |
| Add apps | Drag `.exe`, `.lnk` or `.url` files onto the window, click **+ Add app**, or import from Steam / Epic (Settings, ⚙). |
| Arrange | Drag tiles to reorder; drop one onto the middle of another to make a **folder**. Right-click a tile to resize it, choose its tabs, put it in a folder, run as admin, open its folder, edit or remove it. |
| Cover art | Put your free [SteamGridDB](https://www.steamgriddb.com/profile/preferences/api) API key in Settings, then **Find missing covers**, or right-click a tile → **Get art from SteamGridDB**. |
| Recent | The **Recent** tab lists the 16 things opened last; hide it in Settings. |
| Language | English or Portuguese (Brazil); follows the Windows regional format unless set in Settings. |
| Updates | Checked automatically; an **Update to …** button appears at the top. |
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
npm test         # JavaScript tests (search, translations)
cd src-tauri; cargo test; cargo clippy --all-targets -- -D warnings
```

GitHub Actions runs the same tests and clippy on every push and pull request (`.github/workflows/ci.yml`).

### Versions

`0.MINOR.PATCH` until 1.0: a new feature bumps MINOR, a fix bumps PATCH. Every visible change gets an entry in [CHANGELOG.md](CHANGELOG.md), with the date as DD/MM/YYYY.

```powershell
npm run set-version 0.1.1   # updates package.json, package-lock.json and Cargo.toml
```

The app (and installer) read the version from `package.json`; it shows in the tooltip on the "HyperLauncher" name.

### Releasing

Pushing a tag builds the installer on GitHub and publishes a release with the CHANGELOG entry as its text, plus the signed `latest.json` the in-app updater reads (`.github/workflows/release.yml`):

```powershell
git tag v0.2.0
git push origin v0.2.0
```

The tag must match `package.json` and have a CHANGELOG section, or the release stops. Update files are signed with a private key that is never in the repository; the public half is in `src-tauri/tauri.conf.json`. The repository needs two secrets (Settings → Secrets and variables → Actions): `TAURI_SIGNING_PRIVATE_KEY` with the contents of the key file made by `npx tauri signer generate`, and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` with its password. Local `npm run build` does not sign anything and needs neither.

If `cargo` isn't found in an older terminal, `.\tools\dev.ps1` (or `.\tools\dev.ps1 build`) adds it to PATH first.

| Path | What |
| --- | --- |
| `src/app.js` | All UI behaviour: views, keyboard and controller, folders, drag and drop, dialogs |
| `src/i18n.js` | English and Portuguese texts |
| `src/search.js` | Search with typos, initials and other names |
| `src/bridge.js` | Calls into Rust; sample data when opened in a plain browser |
| `src-tauri/src/main.rs` | Window, tray, hotkey, single instance, zoom, updater, commands |
| `src-tauri/src/import.rs` | Steam/Epic import, dropped files, image cache |
| `src-tauri/src/gamepad.rs` | Xbox controller reading and the View + Menu shortcut |
| `src-tauri/src/sgdb.rs` | SteamGridDB cover art |
| `src-tauri/src/win.rs` | `ShellExecute` launching, icon extraction, Windows language |
| `tests/` | JavaScript tests (Rust tests sit next to the code) |
| `mockup/` | The original clickable mockup |

## License

Code under the [MIT license](LICENSE).
