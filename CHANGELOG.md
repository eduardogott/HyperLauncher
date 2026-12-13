# Changelog

The version number lives in `package.json` (the app reads it from there) and in `src-tauri/Cargo.toml`, and shows in the tooltip on the "HyperLauncher" name at the top of the screen.
Scheme: `0.MINOR.PATCH` until version 1.0. See how to bump the version in the [README](README.md#versions).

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
