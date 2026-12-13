# Changelog

The version number lives in `package.json` (the app reads it from there) and in `src-tauri/Cargo.toml`, and shows in the tooltip on the "HyperLauncher" name at the top of the screen.
Scheme: `0.MINOR.PATCH` until version 1.0. See how to bump the version in the [README](README.md#versions).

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
