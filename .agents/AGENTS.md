# AGENTS.md

## Recent Codenames

- **Velvet-Anchor** (2026-11-27): Fixes the Dynamic Island `(Not Responding)` freeze on hover during YouTube/browser playback. Replaces blocking PowerShell and repeated WinRT `open_read_async` thumbnail queries with non-blocking native Win32 GDI icon extraction, detached background resolution threads, and an in-flight concurrency lock in `updateMedia()`.
