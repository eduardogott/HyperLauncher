// Sample data for the mockup. In the real app this comes from a JSON config file.
// size: s = 1x1, w = 2x1 (wide), t = 1x2 (tall), l = 2x2 (large)
// hue/sat only drive the placeholder art; the real app uses icons or cover images.
window.LAUNCHER_DATA = {
  tabs: [
    { id: 'games', name: 'Games', mode: 'carousel' },
    { id: 'office', name: 'Office', mode: 'tiles' },
    { id: 'creative', name: 'Creative', mode: 'tiles' },
    { id: 'tools', name: 'Tools', mode: 'tiles' },
  ],
  apps: [
    // Games
    { id: 'g1', name: 'Elden Ring', kind: 'game', source: 'Steam', tabs: ['games'], size: 'l', hue: 38 },
    { id: 'g2', name: 'Cyberpunk 2077', kind: 'game', source: 'Steam', tabs: ['games'], size: 'w', hue: 55 },
    { id: 'g3', name: "Baldur's Gate 3", kind: 'game', source: 'Steam', tabs: ['games'], size: 't', hue: 350 },
    { id: 'g4', name: 'Fortnite', kind: 'game', source: 'Epic', tabs: ['games'], size: 'w', hue: 265 },
    { id: 'g5', name: 'Rocket League', kind: 'game', source: 'Epic', tabs: ['games'], size: 's', hue: 205 },
    { id: 'g6', name: 'Counter-Strike 2', kind: 'game', source: 'Steam', tabs: ['games'], size: 's', hue: 28 },
    { id: 'g7', name: 'Hollow Knight', kind: 'game', source: 'Steam', tabs: ['games'], size: 't', hue: 220 },
    { id: 'g8', name: 'Stardew Valley', kind: 'game', source: 'Steam', tabs: ['games'], size: 's', hue: 110 },
    { id: 'g9', name: 'Forza Horizon 5', kind: 'game', source: 'Steam', tabs: ['games'], size: 'w', hue: 300 },
    { id: 'g10', name: 'Alan Wake 2', kind: 'game', source: 'Epic', tabs: ['games'], size: 's', hue: 190 },
    { id: 'g11', name: 'Hades II', kind: 'game', source: 'Steam', tabs: ['games'], size: 's', hue: 320 },
    { id: 'g12', name: 'Minecraft', kind: 'game', source: 'Desktop', tabs: ['games'], size: 's', hue: 125 },

    // Office
    { id: 'o1', name: 'Word', kind: 'app', glyph: 'W', tabs: ['office'], size: 'w', hue: 215 },
    { id: 'o2', name: 'Excel', kind: 'app', glyph: 'X', tabs: ['office'], size: 's', hue: 145 },
    { id: 'o3', name: 'PowerPoint', kind: 'app', glyph: 'P', tabs: ['office'], size: 's', hue: 14 },
    { id: 'o4', name: 'Outlook', kind: 'app', glyph: 'O', tabs: ['office'], size: 'l', hue: 205 },
    { id: 'o5', name: 'OneNote', kind: 'app', glyph: 'N', tabs: ['office'], size: 's', hue: 275 },
    { id: 'o6', name: 'Teams', kind: 'app', glyph: 'T', tabs: ['office'], size: 't', hue: 245 },
    { id: 'o7', name: 'PDF Reader', kind: 'app', glyph: 'PDF', tabs: ['office'], size: 's', hue: 355 },
    { id: 'o8', name: 'Notepad', kind: 'app', glyph: 'Aa', tabs: ['office', 'tools'], size: 's', hue: 200, sat: 25 },
    { id: 'o9', name: 'Calculator', kind: 'app', glyph: '±', tabs: ['office'], size: 's', hue: 230, sat: 15 },

    // Creative
    { id: 'c1', name: 'Photoshop', kind: 'app', glyph: 'Ps', tabs: ['creative'], size: 'l', hue: 205 },
    { id: 'c2', name: 'Premiere Pro', kind: 'app', glyph: 'Pr', tabs: ['creative'], size: 'w', hue: 262 },
    { id: 'c3', name: 'Blender', kind: 'app', glyph: 'B', tabs: ['creative'], size: 't', hue: 26 },
    { id: 'c4', name: 'Figma', kind: 'app', glyph: 'F', tabs: ['creative'], size: 's', hue: 330 },
    { id: 'c5', name: 'OBS Studio', kind: 'app', glyph: 'OBS', tabs: ['creative', 'games'], size: 's', hue: 230, sat: 12 },
    { id: 'c6', name: 'DaVinci Resolve', kind: 'app', glyph: 'DR', tabs: ['creative'], size: 'w', hue: 188 },
    { id: 'c7', name: 'Spotify', kind: 'app', glyph: '♫', tabs: ['creative'], size: 's', hue: 140 },

    // Tools
    { id: 't1', name: 'VS Code', kind: 'app', glyph: '</>', tabs: ['tools'], size: 'w', hue: 205 },
    { id: 't2', name: 'Terminal', kind: 'app', glyph: '>_', tabs: ['tools'], size: 's', hue: 225, sat: 20 },
    { id: 't3', name: 'Discord', kind: 'app', glyph: 'D', tabs: ['tools', 'games'], size: 's', hue: 235 },
    { id: 't4', name: 'File Explorer', kind: 'app', glyph: '▤', tabs: ['tools'], size: 's', hue: 44 },
    { id: 't5', name: 'Task Manager', kind: 'app', glyph: '⌁', tabs: ['tools'], size: 's', hue: 160 },
    { id: 't6', name: 'Settings', kind: 'app', glyph: '⚙', tabs: ['tools'], size: 's', hue: 210, sat: 18 },
    { id: 't7', name: 'Firefox', kind: 'app', glyph: 'Fx', tabs: ['tools'], size: 'l', hue: 22 },
    { id: 't8', name: 'Steam', kind: 'app', glyph: 'S', tabs: ['tools'], size: 'w', hue: 212, sat: 40 },
    { id: 't9', name: 'Epic Games', kind: 'app', glyph: 'E', tabs: ['tools'], size: 's', hue: 0, sat: 0 },
  ],
};
