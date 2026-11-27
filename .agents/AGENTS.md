# AGENTS.md

## Recent Codenames

- **Pulse-Drop** (2026-11-27): Fixes notch hover expansion where the island refused to drop down. Resolves duplicate `isDraggingVol` variable declaration in the Control Center HUD that broke frontend script compilation on load.
- **Silent-Flow** (2026-11-27): Suppresses Now Playing notification banners while the Dynamic Island is actively expanded or hovered. Prevents new track changes from blanking out the active view (such as lyrics, HUD sliders, or clipboard), while preserving pill toast notifications when resting in the notch.
- **Echo-Pill** (2026-11-27): Adds persistent Mini Lyrics Island mode. When lyrics are toggled and the mouse moves away, Dynamic Island transforms into a compact 380x34 floating pill displaying the track thumbnail, live synced lyric line with smooth transitions, and animated equalizer bars. Hovering or clicking springs back into the full card, and closing lyrics restores standard notch resting.
- **Lyric-Anchor** (2026-11-27): Fixes notch shift and top bezel cut-off when opening or syncing lyrics. Replaces bubbling `Element.scrollIntoView()` with scoped container scrolling on `#lyricsList`, enforces strict `overflow: hidden !important` across `html, body, .card-content`, and installs a scroll guardian resetting window scroll offsets.
- **Solar-Control** (2026-11-27): Redesigns the System / HUD tab into an Apple Control Center layout featuring dual interactive Brightness and Volume sliders, 5 quick-action toggles (Wi-Fi, Bluetooth, Night light, Focus, Master Mute), battery indicator, and a 3-segment Windows power profile selector (Battery, Balanced, Performance).
