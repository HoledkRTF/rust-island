# Project Handoff & Session State

**Timestamp:** 2026-11-27 07:31 IST  
**Primary Project Root:** `C:\Users\clint\Documents\antigravity\rust-island`  
**Application:** `rust-island` (Windows Dynamic Island desktop app built with Tauri v2 + Rust + Vanilla JS/HTML/CSS)  

---

## 1. Project Locations & Root Folders

- **Active Development Project:** `C:\Users\clint\Documents\antigravity\rust-island`
  - Frontend: `src/index.html` (Single-page app containing all views, styles, and controller logic)
  - Backend (Tauri v2 / Rust): `src-tauri/src/lib.rs` & `src-tauri/src/main.rs`
  - Sidecar / Daemon: `src-tauri/media_daemon.py`
  - Manifests: `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/requirements.txt`
  - Changelog of record: `CHANGELOG.md`

---

## 2. Active Process & Runtime Constraints

- **Running Binary:** `rust-island.exe` (Session 1) - built from Update 13j
- **Startup on PC Boot / Logon:** Configured via `RustIslandTask` (`LogonTrigger`), starts automatically on user login with no battery restrictions and no execution time limit.
- **Zero-Console Subsystem:** Configured with unconditional `#![windows_subsystem = "windows"]` in `src-tauri/src/main.rs`, ensuring Windows never opens a terminal window.
- **Non-Blocking Win32 Hover Detection:** Uses direct `GetWindowRect` and `SetWindowLongW` (`WS_EX_TRANSPARENT`), preventing cross-thread event loop deadlocks.
- **Universal Time Tracking & Duration Caching:** Internal elapsed position clock advances in lockstep with playback when browsers like Zen Browser/Firefox omit WinRT timeline properties, and queries total video duration in background via `yt-dlp`.
- **Zero-Flicker Constraint:**
  - **NEVER** launch via shell `Start-Process`, `cargo run`, or `npm run tauri dev` in normal user interaction as it causes CMD window flashing and cursor spinning in Session 1.
  - **ALWAYS** launch via the pre-configured Windows Scheduled Task:
    ```powershell
    schtasks /run /tn "RustIslandTask"
    ```
  - Before building or updating binaries, stop the running instance cleanly:
    ```powershell
    Stop-Process -Name rust-island -Force
    ```
  - Compile command:
    ```powershell
    cargo build --release --manifest-path src-tauri/Cargo.toml
    ```

---

## 3. What Was Recently Completed (Update 13 Series)

1. **Update 13j: Universal Playback Time Tracking & AUMID Registry Resolution**
   - **Internal Elapsed Clock:** Restored real-time timekeeping for browsers (Zen Browser / Firefox) that report `0:00:00` for WinRT timeline properties.
   - **Background Video Duration (`yt-dlp`):** Background resolution for video duration populated to `_duration_cache[title]`, enabling full scrubber and remaining time display.
   - **Direct AUMID Registry Lookup:** Mapped Zen Browser's hash `F0DC299D809B9700` directly to `zen.exe` in registry, preventing background games (like Conan Sandbox) from hijacking the badge icon.
   - **Frontend Scrubber Display:** Decoupled `hasTrack` from `trackDuration > 0` so current playback elapsed time is never blanked out.
2. **Update 13i: Non-Blocking Media Daemon & Zero-Freeze Win32 Icon Pipeline**
   - Win32 GDI icon extraction, detached background workers for thumbnails and icons, and frontend IPC concurrency lock.
2. **Update 13h: Non-Blocking Win32 Hover Loop & Headless GUI Subsystem**
   - Direct Win32 APIs for hover monitor and click-through (`GetWindowRect`, `SetWindowLongW`), eliminating Tauri geometry cross-thread deadlocks.
   - Headless Windows Subsystem `#![windows_subsystem = "windows"]` preventing terminal popups on boot.
3. **Update 13g: Source App Icon on Now Playing Badge**
   - Now Playing album badge displays the source app's native icon (Zen Browser, Chrome, Spotify, etc.) via `app_icon_base64`.
   - **Hardware Brightness & Night Light:** Physical monitor DDC/CI brightness control (`dxva2.dll`) via `get_screen_brightness` / `set_screen_brightness`, and Windows CloudStore Blue Light Reduction registry reading / toggling (`get_night_light` / `toggle_night_light`).

2. **Update 13b: Layout Polish & YouTube Artist Disambiguation**
   - Compacted `#viewHUD` grid spacing (cards to 5px padding, 28px control row) so CPU/RAM/Down/Up stats, brightness slider, night light toggle, and memory footer fit without overlap.
   - Disambiguated YouTube channel names vs. actual track artist (e.g., `BBCRadio1VEVO` -> `Olivia Dean - Love Me Not`).

3. **Update 13c: Volume Scrubbing Hitbox Fix**
   - Replaced narrow 3px volume bar with a 24px vertical hit zone (`.vol-bar`), expanded track to 135px width, and enabled smooth continuous drag scrubbing (`mousedown` -> `mousemove` -> `mouseup`).

4. **Update 13d: YouTube Subtitle Cleaner & Dedicated Lyrics View State**
   - Upgraded cleaner regex to strip multi-word subtitle and video tags like `(Official video with English sub)` for Japanese/foreign tracks (`Young Girl A` by `siinamota`).
   - Converted lyrics overlay from absolute floating drawer into dedicated `#viewMedia.lyrics-mode` layout that hides conflicting playback controls while lyrics are open.

5. **Update 13e: Lyrics Pre-Flight Availability Check**
   - Lyrics availability is probed in the background on every track change; the lyrics button is bright with an accent dot when lyrics exist, dimmed/greyscaled when they don't, and shows a wait state while checking.
   - Added request sequencing (`lyricsRequestSeq`) and a miss cache (`lyricsNoResultKeys`) so stale responses can't overwrite the current track and confirmed misses aren't re-queried.

6. **Update 13f: Expanded Card Shadow Clipping Fix**
   - The "darkened area" under the open island was the card's `0 22px 48px rgba(0,0,0,0.62)` drop shadow being clipped by the 480×220 window edge (card is 480×180, only a 40px gutter).
   - Replaced with a layered shadow whose outer reach is 32px so it fades inside the gutter. Never enlarge `#island.expanded`'s shadow reach past ~40px without also raising the window height.

7. **Update 13g: Source App Icon on Now Playing Badge**
   - `#thumbBadge` (and its daemon/Rust plumbing) now shows the logo of the app playing the audio instead of a generic music note.
   - AUMID is resolved to an icon; for browsers' opaque hashed AUMIDs the daemon falls back to the loudest active WASAPI session via `pycaw` and extracts that exe's icon. New dependency: `pycaw` in `src-tauri/requirements.txt`.

---

## 4. Last Task Completed (Update 13g: Source App Icon on Now Playing Badge)

### User Request
> "have this show the logo of the app the audio is playing from"

### Implementation
- **Daemon (`src-tauri/media_daemon.py`):** `get_media_payload` adds `app_icon_base64` resolved from `cur.source_app_user_model_id`; a PowerShell/System.Drawing helper rasterizes exe or packaged-app logos to a 64px PNG. Browsers report opaque hashed AUMIDs, so `get_active_audio_exe()` enumerates WASAPI sessions with `pycaw` and takes the loudest active process. Results are cached per AUMID, with periodic retry of misses.
- **Bridge (`src-tauri/src/lib.rs`):** `app_icon_base64` added to `MediaState`/`RawMedia` and passed through `get_media_state` (including the cached `last_media` path).
- **UI (`src/index.html`):** `updateMedia` sets `#thumbBadge` to the icon `<img>` (`.has-icon`) or the music-note SVG fallback; CSS keeps the 3px island border with a round cover crop.
- **Dependency:** `pip install -r src-tauri/requirements.txt` (now includes `pycaw`).

### Verification
- Live session test returned a valid Zen Browser logo PNG (7,162 bytes); `cargo check` clean; release rebuilt and relaunched via `RustIslandTask`.

---

## 5. Next Steps for Next Session

1. Live-verify the badge on real track changes and app switches (e.g. Spotify, VLC, Chrome, Edge, packaged media apps).
2. Optional polish: cache app icons to disk so a cold start shows the logo without the first-poll PowerShell delay.
3. Remember the runtime ritual: `Stop-Process -Name rust-island -Force` → `npm run tauri build` → `schtasks /run /tn "RustIslandTask"`.
