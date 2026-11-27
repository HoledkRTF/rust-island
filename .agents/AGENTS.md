# AGENTS.md

## Recent Codenames

- **Sapphire-Orbit** (2026-11-27): Fixes time tracking and scrubber progress for Gecko/Firefox/Zen Browser and stream sources. Restores elapsed time progression when WinRT reports 0:00:00 position, resolves video duration asynchronously in background via `yt-dlp`, and links opaque browser AUMIDs to their registry executables to prevent third-party audio apps from hijacking the badge icon.
- **Velvet-Anchor** (2026-11-27): Fixes the Dynamic Island `(Not Responding)` freeze on hover during YouTube/browser playback. Replaces blocking PowerShell and repeated WinRT `open_read_async` thumbnail queries with non-blocking native Win32 GDI icon extraction, detached background resolution threads, and an in-flight concurrency lock in `updateMedia()`.
