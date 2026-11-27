# AGENTS.md

## Recent Codenames

- **Zenith-Hover** (2026-11-27): Restores hover interaction over fullscreen browsers (YouTube/F11) by exempting web browsers from fullscreen game lockouts, while preserving game mode prompts for actual games. Eliminates WebView message-loop stalls by replacing synchronous `eval()` calls in background hover threads with non-blocking Tauri events.
- **Arc-Cadence** (2026-11-27): Fixes lyrics 0.5s lag with 60fps sub-second interpolation and 0.5s vocal anticipation lead-in. Resolves missing YouTube thumbnails via direct async stream reading (eliminating background thread COM deadlocks), and fixes Arc Browser badge icon resolution via UWP/MSIX AppX package asset discovery.
- **Pulse-Drop** (2026-11-27): Fixes notch hover expansion where the island refused to drop down. Resolves duplicate `isDraggingVol` variable declaration in the Control Center HUD that broke frontend script compilation on load.
- **Silent-Flow** (2026-11-27): Suppresses Now Playing notification banners while the Dynamic Island is actively expanded or hovered. Prevents new track changes from blanking out the active view (such as lyrics, HUD sliders, or clipboard), while preserving pill toast notifications when resting in the notch.
- **Echo-Pill** (2026-11-27): Adds persistent Mini Lyrics Island mode. When lyrics are toggled and the mouse moves away, Dynamic Island transforms into a compact 380x34 floating pill displaying the track thumbnail, live synced lyric line with smooth transitions, and animated equalizer bars. Hovering or clicking springs back into the full card, and closing lyrics restores standard notch resting.
