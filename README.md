# HyperLauncher

A fullscreen app and game launcher for Windows, with tabs, a tile grid and a carousel view.
Built with [Tauri 2](https://tauri.app): the UI is plain HTML/CSS/JS in `src/`; a small Rust core in `src-tauri/` handles the tray icon, global shortcut, controllers, launching, importing and watching what is running.

## Using it

| To | Do |
| --- | --- |
| Open / close | `Ctrl+Alt+Space` (change it in Settings), the tray icon, or the pinned taskbar icon. The **✕** in the top-right corner, `Esc` or clicking another window closes it. |
| Launch | Click, or `Enter`. Type anything to search across all tabs; typos, initials (`cs2`) and each app's other names work. If it is already open, its window comes to the front (a green dot marks running items). |
| Quick commands | In search: a sum (`12*3`, `2^10`) shows the result, Enter copies it; `lock`, `sleep`, `shut down`, `restart`, `sign out` (or in Portuguese); the last result searches the web. |
| Move around | Arrow keys; mouse wheel in the carousel. `Ctrl+Tab` switches tab, `Ctrl+M` switches view. |
| Controller | Xbox, PlayStation, Switch Pro or generic: D-pad or stick to move, A open, B back, X options, Y search with the on-screen keyboard, View switch view, LB/RB tabs, Menu settings. **View + Menu** opens it from anywhere (Xbox/XInput controllers only). |
| Size | Automatic for the screen, or set it in Settings. `Ctrl +` / `Ctrl −` / `Ctrl 0` (automatic). |
| Add apps | Drag `.exe`, `.lnk` or `.url` files onto the window, select them in File Explorer → right-click → **Send to** → **HyperLauncher** (it asks which tab), click **+ Add app**, or import from Steam, Epic, GOG, EA, Ubisoft Connect, Battle.net, itch.io, Xbox / Microsoft Store or the Start menu (Settings, ⚙). New games are offered every few hours. |
| Arrange | Drag tiles to reorder; drop one onto the middle of another to make a **folder**. Right-click a tile to resize it, make it a favorite (pinned to the top), choose its tabs, put it in a folder, run as admin, open its folder, edit or remove it. The button next to search sorts a tab by name, last played or play time. |
| Cover art | Put your free [SteamGridDB](https://www.steamgriddb.com/profile/preferences/api) API key in Settings, then **Find missing covers**, or right-click a tile → **Get art from SteamGridDB**. |
| Quick panel | Click the clock at the top left, press `↑` at the top (also on the controller) or `Ctrl+Q`: what is playing (Spotify and other players), volume, microphone, Discord mute/deafen and battery levels of controllers, headsets and Bluetooth devices. For Discord, set the same keys in Discord → Settings → Keybinds (defaults `Ctrl+Shift+M` / `Ctrl+Shift+D`, changeable in Settings). No battery showing? Settings → **Search for devices** lists what was found and why it has no level. |
| Open game | While a game runs, the green chip at the top right shows this session's time and the total; click it to switch to the game. |
| Details | Right-click → **Details** or ⓘ in the carousel: description, screenshots and trailers of Steam games. Resting on a Steam game in the carousel plays its trailer behind the cards. |
| Emulators | Settings → **Emulators**: choose the emulator, its program and the game folder; the games found are added like any other. |
| Statistics | Type `stats` in search, or open it from the quick panel: hours per week and the most played games. |
| Windows settings | Type `bluetooth`, `sound`, `display`, `updates`… in search to open that page of Windows Settings. |
| Recent | The **Recent** tab lists the 16 things opened last, by date or play time; hide it in Settings. |
| Missing items | Uninstalled games and moved programs are greyed out; the **… not found** button at the top lists them for removal. |
| Look | Settings: dark or light theme, accent colour, background picture, animations, size, text size, interface sounds, which monitor it opens on. Windows contrast themes are followed. |
| Backup | Settings → **Save a backup…** / **Restore a backup…**: one file with apps, tabs, settings and images. |
| Language | English or Portuguese (Brazil); follows the Windows regional format unless set in Settings. |
| Updates | Checked automatically; an **Update to …** button appears at the top. |
| Tabs | Settings: rename, reorder, add, delete; each tab remembers tiles or carousel. |
| Start with Windows | Tray icon menu, or Settings. It then starts hidden in the tray. |
| Quit | Tray icon menu → Quit. |
| Problems | Settings → **Diagnostics**: copy diagnostic information, or open the log folder. |

Settings live in `%APPDATA%\app.hyperlauncher.desktop\config.json`; cover art and icons are cached in `%LOCALAPPDATA%\app.hyperlauncher.desktop\images`.

## Developing

Needs Node.js, Rust (rustup) and the Visual Studio C++ build tools with a Windows SDK.

```powershell
npm install
npm run dev      # runs the app; reloads on UI changes
npm run build    # installer in src-tauri\target\release\bundle\nsis
npm run ui       # UI only, in a browser at http://localhost:5174, with sample data
npm test         # JavaScript tests (search, calculator, commands, sorting, translations)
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
| `src/ui/core.js` | Shared state (`window.HL`), config loading and saving; loaded first |
| `src/ui/view.js` | Tabs, tiles, carousel, search results, hints, look |
| `src/ui/actions.js` | Launching, quick commands, hiding |
| `src/ui/folders.js` | Folders, drag and drop |
| `src/ui/nav.js` | Keyboard, mouse wheel and controller navigation |
| `src/ui/menu.js` | Right-click and sort menus |
| `src/ui/dialogs.js` | Dialogs: add, edit, confirm, cover art |
| `src/ui/importer.js` | Importing, new games, missing items, running and play time |
| `src/ui/settings.js` | Settings, updates, backup |
| `src/ui/osk.js` | On-screen keyboard |
| `src/ui/topbar.js` | Clock, status icons, what is playing, quick panel |
| `src/ui/details.js` | Game details and carousel trailers |
| `src/ui/emulators.js` | Emulators and ROM folders |
| `src/ui/stats.js` | Play statistics |
| `src/ui/sounds.js` | Interface sounds; loaded after the files whose functions it wraps |
| `src/vendor/` | Third-party files for the page (hls.js), copied from `node_modules` by `npm run vendor` |
| `src/ui/main.js` | Startup; loaded last |
| `src/search.js`, `calc.js`, `quick.js`, `sort.js` | Search, calculator, quick commands, sorting (no UI; tested in `tests/`) |
| `src/i18n.js` | English and Portuguese texts |
| `src/bridge.js` | Calls into Rust; sample data when opened in a plain browser |
| `src-tauri/src/main.rs` | Window, tray, hotkey, single instance, monitors, zoom, updater, commands |
| `src-tauri/src/import.rs` | Steam/Epic import, dropped files, image cache |
| `src-tauri/src/stores.rs` | GOG, EA, Ubisoft, Battle.net, itch.io, Xbox and Start menu import; missing items |
| `src-tauri/src/procs.rs` | Which items are running, play time, bringing a window to the front |
| `src-tauri/src/backup.rs` | Backup files |
| `src-tauri/src/gamepad.rs` | Controllers (XInput and others) and the View + Menu shortcut |
| `src-tauri/src/sgdb.rs` | SteamGridDB cover art |
| `src-tauri/src/status.rs` | Volume, microphone, network, batteries, key presses (Discord) |
| `src-tauri/src/media.rs` | What is playing (Windows media controls) |
| `src-tauri/src/details.rs` | Game details from the Steam store |
| `src-tauri/src/roms.rs` | Finding ROMs and tidying their names |
| `src-tauri/src/log.rs` | Log file |
| `src-tauri/src/win.rs` | `ShellExecute` launching, icon extraction, shortcuts, Windows language |
| `tests/` | JavaScript tests (Rust tests sit next to the code) |

## License

Code under the [MIT license](LICENSE). `src/vendor/hls.light.min.js` is [hls.js](https://github.com/video-dev/hls.js), under the Apache License 2.0 (`src/vendor/hls.js.LICENSE`).
