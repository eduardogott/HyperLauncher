# Changelog

The version number lives in `package.json` (the app reads it from there) and in `src-tauri/Cargo.toml`, and shows in the tooltip on the "HyperLauncher" name at the top of the screen.
Scheme: `0.MINOR.PATCH` until version 1.0. See how to bump the version in the [README](README.md#versions).

## 0.4.5 — 20/12/2026
- **Shortcuts become the real program**: a `.lnk` shortcut added with Send to or by dragging is replaced by the program it opens, with the shortcut's options and start folder; the shortcut's name and icon are kept. The item keeps working if the shortcut is deleted. Shortcuts with nothing on disk behind them (Store apps, some Office shortcuts) are still added as the shortcut. Items added earlier are not changed.

## 0.4.4 — 20/12/2026
- **Send to asks for the tab**: files sent with Explorer's **Send to → HyperLauncher** now open a choice of tab (Games, Office, Tools or your own) instead of going to the first one. It starts on the tab picked last time, or on Games when everything sent is a game, and opens that tab afterwards. Items put in Games (or any carousel tab) count as games, so their play time shows at the top right.

## 0.4.3 — 19/12/2026
- **Send to → HyperLauncher**: select programs, shortcuts or games in File Explorer, right-click → **Send to** → **HyperLauncher**, and they are added to the first tab, whether HyperLauncher is open or not. On Windows 11, Send to is under "Show more options" (or Shift + right-click). It can be turned off in Settings → Import, and uninstalling removes it.

## 0.4.2 — 19/12/2026
- **Open game at the top right**: while a game is running, a green chip next to search shows its name, how long this session has lasted ("1 h 23 min") and the total play time. Click it to switch to the game. It can be hidden in Settings → Top bar and media.
- **Search for devices**: Settings → Top bar and media → **Search for devices** lists every controller, Bluetooth device and wireless USB receiver it finds, with its battery level or the reason it has none (wired, paired but not connected, gives no level, or a 2.4 GHz receiver whose battery only its maker's app reads). When nothing is found it says so. Before, devices without a level were left out of the top bar without any explanation.

## 0.4.1 — 19/12/2026
- **Clicking empty space no longer closes the launcher**: it used to, so a click meant only to close the quick panel or a menu closed everything. A **✕** button in the top-right corner closes it, as do `Esc`, the controller's B button and clicking another window.

## 0.4.0 — 19/12/2026
- **Top bar**: the clock, network (Wi-Fi strength or wired), volume, a muted microphone, the PC's battery and the battery of controllers, headsets, mice and keyboards sit at the top left, with what is playing next to them. Batteries come from Xbox controllers and headsets (XInput), other controllers, and Bluetooth devices that report their level to Windows; 2.4 GHz receivers only tell their maker's app. Below 20% the level turns amber. Each part can be hidden in Settings.
- **Quick panel**: click the top bar, press ↑ at the top of the screen (also on the controller) or `Ctrl+Q` for media controls (previous, play/pause, next, with the cover), a volume slider, mute, the microphone switch and every battery level.
- **Spotify and other players**: whatever plays through Windows' media controls (Spotify first, then browsers and other players) shows in the top bar and the panel, and can be paused or skipped.
- **Discord mute and deafen**: two buttons in the panel, shown while Discord is open. They press `Ctrl+Shift+M` and `Ctrl+Shift+D` (changeable in Settings), which must be set the same way in Discord → Settings → Keybinds.
- **Game details**: right-click → **Details**, or the ⓘ button in the carousel, shows a Steam game's description, genres, release date, developer, Metacritic score, screenshots and trailers, from the Steam store (no key needed, kept for a week).
- **Trailers in the carousel**: resting on a Steam game for a moment plays its trailer, muted, behind the cards. Turn it off in Settings → Cover art.
- **Emulators and ROMs**: Settings → Emulators. Pick an emulator (RetroArch, Dolphin, PCSX2, DuckStation, PPSSPP, Cemu, Ryujinx, melonDS, mGBA, Project64, Snes9x or any other), its program and the folder with the games; the games found are offered like a store import, with tidy names ("Super Metroid (USA).sfc" becomes "Super Metroid"). Changing the emulator's options updates the games already added.
- **Covers on import**: with a SteamGridDB key, imported games get their covers right away (can be turned off in Settings → Cover art).
- **Windows settings in search**: typing "bluetooth", "sound", "display", "updates", "wifi", "mouse", "night light" and about 20 others (in English or Portuguese) opens that page of Windows Settings.
- **Play statistics**: in the panel, or type "stats" in search: time played this week, this month and in all, a chart of hours per week and the most played games of the month and of all time. Time per day is counted from this version on.
- **Interface sounds**: soft sounds when moving between items, switching tabs, opening menus and dialogs, going back, launching and typing on the on-screen keyboard. Volume and an off switch in Settings → Look.
- **Light theme and text size**: Settings → Look has a light theme and a text size (90% to 150%) separate from the tile size.
- **Screen readers and contrast**: tiles, cards, tabs and buttons have names screen readers read out (with "running", "favorite" and "not found"), the carousel announces the selected item, and Windows contrast themes are followed with solid colours and clear outlines.
- **Less memory while hidden**: the page asks WebView2 to free memory when the launcher is hidden, and trailers and polling stop.
- **Log file and diagnostics**: errors are written to a log file in `%LOCALAPPDATA%\app.hyperlauncher.desktop\logs`. Settings → Diagnostics copies versions, screens, devices and the end of the log for reporting a problem, or opens the log folder.
- **Build**: GitHub Actions moved to `actions/checkout` and `actions/setup-node` v7. Trailers use [hls.js](https://github.com/video-dev/hls.js) (Apache-2.0), copied into `src/vendor` by `npm run vendor`.

## 0.3.0 — 17/12/2026
- **On-screen keyboard for the controller**: press Y (or pick any text box) to type with the controller. A types, X erases, Y adds a space, LB is Shift, RB switches to symbols and accents, Menu is Done and B closes. It works with the mouse too.
- **PlayStation and other controllers**: DualShock, DualSense, Switch Pro and generic gamepads now work, and the hints at the bottom show the right buttons (✕ ○ □ △ for PlayStation). Only Xbox/XInput controllers can open the launcher with **View + Menu** while it is hidden; the others work once it is open.
- **Controller buttons changed**: Y now opens search with the on-screen keyboard, and **View** switches view (it used to be Y).
- **Already running? Switch to it**: a green dot marks apps and games that are open, and opening one brings its window to the front instead of starting a second copy. The carousel shows "Running" and the button reads **Switch to**.
- **Play time**: HyperLauncher counts how long each game or app stays open and shows it in the carousel ("86 h played") and in the edit dialog, where it can be reset.
- **Sorting and favorites**: each tab can be sorted by your own order, name, last played or play time (button next to search, or Settings → Tabs); Recent can be sorted by play time. Right-click → **Add to favorites** pins an item to the top of its tabs with a star. Dragging a tile in a sorted tab switches it back to your own order.
- **Items that no longer exist**: games that were uninstalled and programs that were moved or deleted are shown greyed out with a "!" mark, and a **… not found** button at the top lists them so you can remove them in one go (or keep them).
- **New games found**: every few hours (and in Settings → Import) HyperLauncher looks for games installed since the last time and shows a **New games** button. Games you decline with **Not these** are not offered again (Settings can bring them back).
- **More stores**: besides Steam and Epic, import from **GOG Galaxy, EA app, Ubisoft Connect, Battle.net, itch.io and Xbox / Microsoft Store**, all at once with **Import games**, or from each store on its own. **Import from Start menu** lists every app in the Windows Start menu, Store apps included.
- **Quick commands in search**: type a sum (`12*3`, `80*15%`, `2^10`) to see the result and copy it with Enter; type lock, sleep, shut down, restart or sign out (in English or Portuguese) to do it, with a confirmation for the last three; and the last result is always **Search the web for "…"** (Google, Bing or DuckDuckGo, chosen in Settings).
- **Appearance**: choose an **accent colour** (8 presets or any colour), put your own **background picture** behind the glass with a darkness slider, and turn **animations** off. Animations are also reduced when Windows asks for less motion.
- **Choose the monitor**: open on the monitor where the mouse is (as before), on the main monitor, or always on a specific one (Settings → Opening the launcher).
- **Backup**: Settings → **Save a backup…** writes one file with your apps, tabs, settings and images; **Restore a backup…** brings it back on this or another PC (your current settings are kept as `config.before-import.json`).
- **Fixed**: with a controller, the whole screen could turn grey with dark text.

## 0.2.0 — 13/12/2026
- **Size that fits big screens**: everything scales up automatically with the monitor's height (135% on a 1440p screen), and the tile grid has more columns on wide and ultrawide screens. Both can be set by hand in Settings; Ctrl + and Ctrl − change the size, Ctrl 0 goes back to automatic.
- **Xbox controller support** (and other XInput controllers): D-pad or left stick to move, A to open, B to go back or close, X for the options menu, Y to switch view, LB/RB to change tabs, Menu for Settings. Menus and dialogs work with it too, and the hints at the bottom switch to controller buttons. **View + Menu** opens the launcher from anywhere, even while it is hidden (can be turned off in Settings).
- **Cover art from SteamGridDB**: add your free API key in Settings, then **Find missing covers** fills in cover, banner, background and logo for every game without art; right-click any tile → **Get art from SteamGridDB**, or use **Find on SteamGridDB** in the edit dialog. Steam games are matched by their store id, everything else by name. Games with a logo show it in the carousel instead of the name.
- **Recent tab**, first in the bar, with the 16 apps and games opened most recently. It can be hidden in Settings and has its own view; right-click → **Remove from Recent** takes something off the list.
- **Folders**: drop a tile onto the middle of another to group them, or right-click → **New folder** / **Move into …**. A folder tile shows small pictures of what is inside; opening it shows its apps, where you can rename it, reorder them, or drag one out of the window to take it out. **Ungroup** puts everything back.
- **Smarter search**: ignores accents, matches word starts and initials (`cs2` finds Counter-Strike 2, `gta` finds Grand Theft Auto), tolerates small typos (`cyberpnuk`) and also finds folders. Each app can have **other names for search** in its edit dialog.
- **Portuguese (Brazil)** interface besides English, including the tray menu. It follows the Windows regional format by default and can be changed in Settings.
- **Automatic updates**: HyperLauncher checks GitHub for a new version every few hours and shows an **Update to …** button at the top; the update installs in a few seconds and the app reopens. **Check now** and the automatic check are in Settings.
- **Fixed**: icons of some programs could lose their rightmost column of pixels.

## 0.1.0 — 13/12/2026
First version.
- **Fullscreen overlay** with a dark acrylic glass background that covers the monitor the mouse is on. It opens from a **global shortcut** (Ctrl+Alt+Space by default), the **tray icon** or a **pinned taskbar icon** (a second copy just brings up the running one). Esc, Alt+F4 or clicking another window hides it; it keeps running in the tray, which also has **Start with Windows** and **Quit**.
- **Tabs** across the top (Games, Office and Tools to start), and **two views** per tab, switched by the button in the top-right corner or Ctrl+M; each tab remembers its own.
- **Tiles**: a mixed-size grid packed with no gaps, with small (1×1), wide (2×1), tall (1×2) and large (2×2) tiles. Drag a tile to reorder it.
- **Carousel**: the selected item large in the center, its neighbors smaller and faded at the sides, and the screen tinted by a blurred version of its art. Browse with the arrow keys, the mouse wheel or the side buttons; shows when each game was last played.
- **Type to search** across every tab; Enter opens the first result. Full keyboard use: arrows move between tiles of any size, Ctrl+Tab switches tabs.
- **Adding apps**: drag .exe, .lnk or .url files onto the window, use **+ Add app** (a program, shortcut, file, folder or link such as `steam://…`, with optional arguments and start folder), or **import installed Steam and Epic games**. Steam games come with their cover, banner and background art; programs get their real icons.
- **Right-click menu** on any tile or card: play/open, run as administrator, open file location, tile size, which tabs it appears in (one app can be in several), edit and remove. **Edit** also sets a custom image.
- **Settings** (⚙ or Ctrl+,): change the shortcut, start with Windows, rename, reorder, add and delete tabs, and import games.
- Settings saved in `%APPDATA%\app.hyperlauncher.desktop\config.json`; images cached in `%LOCALAPPDATA%\app.hyperlauncher.desktop\images`.
- **Installer** for Windows (current user, no admin needed).
