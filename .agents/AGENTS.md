# AGENTS.md

## Recent Codenames

- **Lyric-Anchor** (2026-11-27): Fixes notch shift and top bezel cut-off when opening or syncing lyrics. Replaces bubbling `Element.scrollIntoView()` with scoped container scrolling on `#lyricsList`, enforces strict `overflow: hidden !important` across `html, body, .card-content`, and installs a scroll guardian resetting window scroll offsets.
- **Solar-Control** (2026-11-27): Redesigns the System / HUD tab into an Apple Control Center layout featuring dual interactive Brightness and Volume sliders, 5 quick-action toggles (Wi-Fi, Bluetooth, Night light, Focus, Master Mute), battery indicator, and a 3-segment Windows power profile selector (Battery, Balanced, Performance).
- **Sapphire-Orbit** (2026-11-27): Fixes time tracking and scrubber progress for Gecko/Firefox/Zen Browser and stream sources. Restores elapsed time progression when WinRT reports 0:00:00 position, resolves video duration asynchronously in background via `yt-dlp`, and links opaque browser AUMIDs to their registry executables to prevent third-party audio apps from hijacking the badge icon.
- **Velvet-Anchor** (2026-11-27): Fixes the Dynamic Island `(Not Responding)` freeze on hover during YouTube/browser playback. Replaces blocking PowerShell and repeated WinRT `open_read_async` thumbnail queries with non-blocking native Win32 GDI icon extraction, detached background resolution threads, and an in-flight concurrency lock in `updateMedia()`.
