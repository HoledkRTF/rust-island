# rust-island Changelog

## 2026-11-27 — Restore Hover Over Fullscreen Browsers

- Browser fullscreen (including F11 and fullscreen YouTube pages) no longer defaults to game mode, so the island remains hoverable instead of staying click-through.
- Explicit saved per-browser **Notch off** choices are still respected; fullscreen games continue using the prompt and click-through behavior.
- Removed synchronous WebView `eval()` calls from the background hover thread; it now updates the UI through the existing Tauri event listener, avoiding a message-loop stall on hover transitions.

## 2026-11-27 (Update 13m) — Keep Click-Through Latched Through Island Focus

### Root Cause
- While a fullscreen app was active, clicking the prompt/notch could make the island window itself the foreground window. The detector treated that brief focus change as the game exiting, disabled click-through, and let the expanded card block the game until the next successful fullscreen check.
- UI open requests called a `toggle_expand` command. If the hover monitor and the delayed IPC request raced, a request to open could toggle the shared state closed and leave the DOM and Rust hover state out of sync.

### Fix (`src-tauri/src/lib.rs`, `src/index.html`)
- Retain the last detected fullscreen app while the island owns foreground focus; continue applying that app's saved choice (or default to click-through if unanswered) until another app actually takes foreground.
- Use the shared expanded flag as the hover monitor's single source of truth, and force a collapse when fullscreen mode starts.
- Replace `toggle_expand` with idempotent `expand_island`; repeated or delayed UI open requests can no longer undo an already-open state.

## 2026-11-27 (Update 13l) — Ask Before Staying Active in Fullscreen Apps

### Change
- Update 13k made the island inert for every fullscreen app without saying so. Now the first time a new fullscreen app takes the foreground, the island asks whether the notch should stay active in it.

### App Identity (`src-tauri/src/lib.rs`)
- `describe_window()` resolves the foreground process: the lowercased exe path is the stable key, while the window title is the label (so it reads "StateOfDecay2", not "StateOfDecay2-Win64-Shipping"). Protected processes fall back to the window title.
- Answers are persisted per app in `<app_config_dir>/fullscreen_apps.json` (`true` = notch stays active, `false` = stays click-through).

### One-Time Prompt
- While a fullscreen game is detected the island shows a 400×56 prompt bar: **"<app> is fullscreen — keep the notch active in this app?"** with **Notch off** / **Notch on**.
- The prompt auto-dismisses after 12 s and defaults to notch-off; unanswered apps are asked about once per session. A pending question is not discarded when the foreground briefly flicks to the island itself (startup/webview focus).
- Only the prompt bar's own rect becomes clickable while gaming, and only once the pointer is over it; the rest of the window stays `WS_EX_TRANSPARENT`, so stray clicks still reach the game.

### Commands & Tray
- New commands: `get_pending_fullscreen_prompt`, `answer_fullscreen_prompt`, `dismiss_fullscreen_prompt`, `forget_fullscreen_apps`.
- New tray item **Forget fullscreen app choices** clears the remembered answers.

## 2026-11-27 (Update 13k) — Game Mode Click-Through

### Root Cause
- The hover monitor made the island window interactive whenever the cursor touched its top-centre hit area. In a game, that is exactly where players aim, so the notch expanded and swallowed clicks meant for the game.

### Automatic Fullscreen Game Detection (`src-tauri/src/lib.rs`)
- Added `fullscreen_app_in_foreground()`: treats the shell's `QUNS_RUNNING_D3D_FULL_SCREEN`, `QUNS_BUSY`, and `QUNS_PRESENTATION_MODE` states as gaming, and also detects borderless/windowed-fullscreen apps by checking for a caption-less foreground window whose rect matches a monitor exactly.
- Desktop/shell classes (`Progman`, `WorkerW`, `Shell_TrayWnd`, etc.) and the island's own window are excluded, so normal desktop use is unaffected.

### Inert Island While Gaming (`spawn_hover_monitor`)
- While gaming, the island collapses immediately, is locked to `WS_EX_TRANSPARENT` (fully click-through), and never expands on hover, so every click reaches the game.
- State is re-polled every 400 ms; alt-tabbing out restores normal hover and click behaviour on the next tick.

### Manual Override (`build_tray`)
- New checkable tray item **Gaming mode (block notch)** forces the same click-through state without needing a fullscreen game (`AppState::gaming_forced`).

### Dependency
- Enabled the `Win32_UI_Shell` feature on the `windows` crate for `SHQueryUserNotificationState`.

## 2026-11-27 (Update 13j) — Universal Playback Time Tracking & AUMID Registry Resolution

### Root Cause
- When media plays in browsers like Zen Browser or Firefox, Gecko does not implement `Windows.Media.Control.GlobalSystemMediaTransportControlsSessionTimelineProperties`. As a result, WinRT continuously returns `0:00:00` for both `tl.position` and `tl.end_time`.
- In `media_daemon.py`, `end_s > 0` was required to extrapolate or compute `cur_s`, causing `position_secs` and `duration_secs` to remain `0`.
- In `src/index.html`, `hasTrack = trackDuration > 0 && ...` evaluated to `false`, causing the frontend to blank out `timeCur` and `timeRem` and collapse the scrubber into an idle flat line.
- Additionally, because Zen Browser's opaque AUMID (`F0DC299D809B9700`) was unresolved before audio fallback, background games or audio sources (like Conan Sandbox) with active audio sessions could hijack the badge icon.

### Universal Playback Position Tracking (`src-tauri/media_daemon.py`)
- Implemented an internal elapsed playback clock (`_internal_pos`). If WinRT provides timeline properties (e.g., Chrome, Edge, Spotify), it continues to synchronize with WinRT. When WinRT reports `0:00:00` (e.g., Zen Browser, Firefox, internet radio), the internal clock advances smoothly by `dt * rate` while media is playing, pauses when paused, and resets on track change.

### Background Duration Resolution via `yt-dlp` (`src-tauri/media_daemon.py`)
- Added asynchronous background duration extraction (`_resolve_duration_worker`). When `end_s == 0` for an active track, a detached background worker queries `yt-dlp` (`ytsearch1`) and populates `_duration_cache[title]`, resolving the video's total duration in ~1.5s without blocking the media loop.

### Direct Registry AUMID Exe Lookup (`src-tauri/media_daemon.py`)
- Added `find_exe_from_aumid(aumid)` querying `Software\Classes` in Windows Registry. Maps hashes like `F0DC299D809B9700` directly to `C:\Program Files\Zen Browser\zen.exe` in 1.5ms, ensuring the browser's native logo is always extracted instead of third-party audio apps.

### Active Scrubber & Time Display (`src/index.html`)
- Updated `hasTrack = !!data.title && data.title !== 'Nothing playing'`, allowing the elapsed timer (`timeCur`) to display immediately even while total duration is resolving.
- Once total duration resolves, `timeRem` and scrubber progress automatically populate and enable smooth seeking.

## 2026-11-27 (Update 13i) — Non-Blocking Media Daemon & Zero-Freeze Win32 Icon Pipeline

### Root Cause
- When hovering over the Dynamic Island while media (such as YouTube in Zen Browser or Chrome) is playing, the window froze into `(Not Responding)` and displayed "Nothing playing".
- **Primary Bottlenecks**:
  1. `media_daemon.py` attempted to resolve application icons inline using `subprocess.run(['powershell', ...])`. Because browser session AUMIDs are opaque hex strings (e.g., `F0DC299D809B9700`), the PowerShell lookup failed and fell back to running a second PowerShell process, stacking 2–4 seconds of synchronous latency onto the IPC pipe on every poll.
  2. `await prop.thumbnail.open_read_async()` was executed synchronously on every 500ms poll. On browser media sessions, WinRT stream references can deadlock or hang indefinitely when queried repeatedly or while buffering.
  3. In `src/index.html`, `updateMedia()` was invoked every 500ms without a concurrency lock, causing overlapping `get_media_state` IPC requests to flood the Tauri command queue, starving the WebView2 UI message pump until Windows DWM created a `(Not Responding)` ghost window.

### Non-Blocking Native Icon Resolution (`src-tauri/media_daemon.py`)
- Replaced synchronous `powershell.exe` execution with native Win32 GDI extraction (`win32gui.ExtractIconEx` + `CreateCompatibleDC` + `DrawIconEx` + `Pillow`) executing in ~15–30ms without spawning external processes.
- Offloaded icon resolution to background daemon threads with `pythoncom.CoInitialize()`. Calls to `get_app_icon()` return immediately (0ms latency), returning cached icons when ready or queuing background resolution without blocking the main event loop.
- Added graceful audio session process fallback via `pycaw` and process inspection via `psutil`.

### Non-Blocking Thumbnail Pipeline (`src-tauri/media_daemon.py`)
- Replaced repeated 500ms `open_read_async()` calls with a track-keyed cache (`get_thumbnail(prop, title)`).
- Thumbnails are only read once when the track title changes and are fetched in a detached background thread so WinRT stream stalls never block the media loop.
- `get_media_payload()` latency dropped from 1,050ms+ (or infinite hangs) to 9–15ms.

### Frontend Concurrency Guard (`src/index.html`)
- Wrapped `updateMedia()` with an `updateMediaInFlight` guard to guarantee only one media state request is in transit at any time, preventing IPC queue floods and message pump stalls.

### Verification
- Tested daemon latency live: subsequent media state polls return in 9.23ms with the app icon (3,416 bytes PNG) cached.
- Rebuilt optimized release binary with `#![windows_subsystem = "windows"]` and deployed to `src-tauri/target/release/`.
- Verified `rust-island.exe` running responding in Session 1 via `RustIslandTask`.

## 2026-11-27 (Update 13h) — Non-Blocking Win32 Hover Loop & Headless GUI Subsystem

### Headless Windows Subsystem (`src-tauri/src/main.rs`)
- Made `#![windows_subsystem = "windows"]` unconditional so Windows creates the process as a pure GUI application without allocating a console/terminal window, preventing terminal windows on boot and avoiding accidental app termination when closing terminal windows.

### Non-Blocking Win32 Hover Detection (`src-tauri/src/lib.rs`)
- Replaced cross-thread Tauri window calls (`window.outer_position()`, `window.outer_size()`, `window.set_ignore_cursor_events()`) with direct Win32 API functions (`GetWindowRect`, `SetWindowLongW` with `WS_EX_TRANSPARENT`).
- Eliminates the deadlock where background thread geometry requests were getting blocked by the main thread event loop, keeping the hover monitor and click-through detection running smoothly in real time.

### Verification
- Verified PE Subsystem header is set to `2` (`IMAGE_SUBSYSTEM_WINDOWS_GUI`).
- Built optimized release binary cleanly and launched via `RustIslandTask`.
- Process active in Session 1 (`PID: 19116`) with zero terminal windows.

## 2026-11-26 (Update 13g) — Source App Icon on Now Playing Badge

### Feature
- The circular badge on the album artwork (previously a generic music note) now shows the logo of the app producing the audio.

### Daemon (`src-tauri/media_daemon.py`)
- `get_media_payload` reads the session's `source_app_user_model_id` and resolves it to a 64×64 PNG, returned as `app_icon_base64`.
- Resolution order: existing exe path → packaged/UWP app (`PackageFamilyName!AppId`, largest `Square44x44Logo*.png` under the install location) → process matching the AUMID.
- Browsers report opaque hashed AUMIDs (e.g. Chromium's 16-hex session id), so a fallback enumerates WASAPI sessions via `pycaw`, picks the active session with the highest peak level, and extracts that process's exe icon.
- Icons are cached per AUMID (`_icon_cache`); failures retry every 20 polls so a late-starting audio session can still resolve.

### Bridge (`src-tauri/src/lib.rs`)
- Added `app_icon_base64: Option<String>` to `MediaState` and `RawMedia`, passed through `get_media_state` (including the cached `last_media` path).

### UI (`src/index.html`)
- `updateMedia` swaps `#thumbBadge` between the music-note SVG and an `<img>` of the app icon, tracked by `lastAppIcon`.
- Added `.thumb-badge.has-icon` / `.thumb-badge img` styles (transparent ring background, round cover crop) while keeping the 3px island-colored border.

### Dependencies
- `src-tauri/requirements.txt`: added `pycaw>=20240210` for audio-session-to-process fallback. Run `pip install -r src-tauri/requirements.txt`.

### Verification
- Direct daemon call with a live Zen Browser YouTube session returned a valid 7,162-byte PNG (visually confirmed as the Zen logo).
- `cargo check` clean; rebuilt release binary and relaunched via `RustIslandTask`.

## 2026-11-26 (Update 13f) — Expanded Card Shadow Clipping Fix

### Root Cause
- The expanded card is `480 × 180` inside a `480 × 220` transparent, undecorated window (`src-tauri/tauri.conf.json`), leaving only a **40px gutter** below the card.
- `#island.expanded` used `box-shadow: 0 22px 48px rgba(0, 0, 0, 0.62)` — 22px offset plus 48px blur needs ~70px to fade. The webview cannot paint outside its window, so the shadow was cut off on a perfectly straight line at y = 220px, reading as a flat, darkened rectangle under the island instead of a soft glow.

### Fix (`src/index.html`)
- Replaced the single oversized shadow with a three-layer stack whose outermost reach is **32px** (`0 24px 30px -22px`), so it fades to nothing inside the 40px gutter: `0 6px 10px -2px rgba(0,0,0,0.5), 0 14px 22px -8px rgba(0,0,0,0.42), 0 24px 30px -22px rgba(0,0,0,0.4)` plus the existing `inset 0 -1px 0` inner rim.
- Added a comment in the stylesheet documenting the 40px gutter constraint so the shadow is not enlarged again without also resizing the window.

### Verification
- Reproduced the artifact via screen capture of `GetWindowRect` → `CopyFromScreen`, confirmed the band's hard edge is exactly the window boundary (content below y = 220px is undimmed).
- Rebuilt `src-tauri/target/release/rust-island.exe` (1m 44s) and relaunched via `RustIslandTask` (`PID: 23792`, `Session 1`); post-fix capture shows the card's rounded bottom corners blending into a soft shadow with no rectangular band.

## 2026-11-26 (Update 13e) — Lyrics Pre-Flight Availability Check

### Button State Machine (`src/index.html`)
- Added `setLyricsBtnState(state, title)` helper driving the `#lyricsBtn` states: `checking` (dim, `cursor: wait`), `has-lyrics` (bright with accent dot, "View Synced Lyrics" / "View Lyrics"), `disabled` (18% opacity, greyscale, `cursor: not-allowed`), and a plain idle state for retryable failures.
- `updateMedia` now background-triggers `fetchLyrics` the moment a new track title appears, so availability is known before the user ever opens the drawer.
- `toggleLyrics` guards opening: clicks are ignored while the button is `disabled` or `checking`, but closing an already-open drawer always works.

### Fetch Lifecycle & Race Safety (`src/index.html`)
- `fetchLyrics` marks the button `checking` on entry and resolves it to `has-lyrics` or `disabled` based on the actual LRCLIB result (synced or plain).
- Added `lyricsRequestSeq` sequencing plus `seq !== lyricsRequestSeq` guards so a slow response from a previous track can never overwrite the current track's button state or lyrics list.
- Added `lyricsNoResultKeys` cache (capped at 300 keys) so confirmed-miss tracks are not re-queried on every drawer toggle; network errors are deliberately *not* cached and leave the button clickable ("Lyrics unavailable — click to retry").
- `setLyricsBtnState('none', ...)` also closes an open `#viewMedia.lyrics-mode` drawer, so switching to a track without lyrics never leaves a stale empty lyrics view.
- Idle/no-track path collapsed into the helper (`"No track playing"`), removing duplicated class juggling.

### Verification
- Validated inline JavaScript syntax via `scratch/test_syntax.cjs` (Node.js `vm.Script`, 1598 lines).
- Rebuilt `src-tauri/target/release/rust-island.exe` (1m 46s) and relaunched live via `RustIslandTask` (`PID: 4496`, `Session 1`).

## 2026-11-26 (Update 13d) — Subtitle Fluff Sanitization & Seamless View Mode Switch

### Lyrics Subtitle & Compound Tag Stripping (`src/index.html`)
- Upgraded title sanitizer regex `/\s*[\(\[][^\)\]]*(?:official|video|music\s*video|audio|mv|visualizer|sub|english|lyrics?|live|acoustic|remix|hd|4k|feat|ft)[^\)\]]*[\)\]]/gi` to catch multi-word composite tags such as `(Official video with English sub)`, stripping `Young Girl A (Official video with English sub)` cleanly to `Young Girl A` and matching `siinamota - Young Girl A` with synced lyrics on LRCLIB.

### Clean View Mode Transition (`src/index.html`)
- Refactored lyrics display from absolute overlay to dedicated `.lyrics-mode` view state on `#viewMedia`: media controls, wave scrubber, and bottom volume row cleanly hide (`display: none !important`), allowing the lyrics drawer to fill the view naturally with zero background elements peeking out at the edges.

### Verification
- Validated JavaScript syntax via Node.js `vm.Script`.
- Rebuilt `src-tauri/target/release/rust-island.exe` (1m 46s) and relaunched live via `RustIslandTask` (`PID: 8904`, `Session 1`).

## 2026-11-26 (Update 13c) — Expanded Volume Hitbox & Continuous Drag Scrubbing

### Volume Hitbox & Scrubbing (`src/index.html`)
- Replaced the narrow 3px `.vol-bar` with a generous 24px tall interactive hit zone (`height: 24px; display: flex; align-items: center; user-select: none; touch-action: none;`).
- Widened the bar from 108px to 135px to fill the lower card space naturally.
- Added visual responsiveness: `.vol-track` rests at 4px height and subtly expands to 6px on hover.
- Added smooth click-and-drag scrubbing across the entire volume track with global mouse tracking (`mousedown` -> `mousemove` -> `mouseup`), allowing effortless volume increases and decreases.

### Verification
- Validated JavaScript syntax via Node.js `vm.Script`.
- Rebuilt `src-tauri/target/release/rust-island.exe` (1m 43s) and relaunched live via `RustIslandTask` (`PID: 20620`, `Session 1`).

## 2026-11-26 (Update 13b) — HUD Layout Geometry & YouTube Title-Artist Disambiguation

### HUD Vertical Layout & Overflow Fix (`src/index.html`)
- Fixed vertical overlapping in `#viewHUD`: reduced card padding from `8px 11px` to `5px 9px`, tightened row gaps to `5px`, and removed unbounded `flex: 1` so the 2x2 stats grid, brightness slider, night light button, and memory footer stack with generous breathing room.
- Styled `.hud-quick-controls` to `28px` height with `box-sizing: border-box` and anchored `.panel-footer` cleanly to `margin-top: auto`.

### YouTube "Artist - Song" Title Parser & Badge States (`src/index.html`)
- Added `extractTrackAndArtist(rawTitle, rawArtist)` to parse common YouTube and YouTube Music patterns where the channel name (e.g. `BBCRadio1VEVO`) is passed as artist while the real artist is embedded in the title (e.g. `Olivia Dean - Love Me Not in the Live Lounge`).
- Strips channel suffixes (`- Topic`, `VEVO`) and performance markers (`in the Live Lounge`, `Live Session`, `Acoustic`, `[MV]`).
- Implemented multi-tier LRCLIB search fallback (`artist + title` -> `title alone`).
- Full-bleed coverage on `#lyricsDrawer` (`top: 0; left: 0; right: 0; bottom: 0; border-radius: 0 0 24px 24px; z-index: 30;`) to prevent background media elements from showing through, and updated the badge to reflect `SEARCHING...`, `SYNCED`, `PLAIN`, or hidden when unavailable.

### Verification
- Validated JavaScript syntax via Node.js `vm.Script`.
- Rebuilt `src-tauri/target/release/rust-island.exe` (1m 50s) and relaunched live via `RustIslandTask` (`PID: 16108`, `Session 1`).

## 2026-11-26 (Update 13) — Synced Lyrics, Hardware Display Brightness & Universal Mic Mute

### Synced Lyrics via LRCLIB (`src/index.html`)
- Added time-synced lyrics drawer overlay `#lyricsDrawer` in `#viewMedia` with smooth cubic-bezier slide transitions.
- Integrated LRCLIB (`https://lrclib.net/api/get` & `/search`) with YouTube title sanitization (stripping `[MV]`, `(Official Video)`, `feat.`, etc.).
- Millisecond-accurate active lyric highlighting with dynamic accent glow (`var(--accent)`), smooth centering scroll (`scrollIntoView`), and click-to-seek timestamp jumping (`media_seek`).
- Dedicated lyrics button `#lyricsBtn` in player controls with active glow state.

### Universal Microphone Mute (`src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`, `src/index.html`)
- Enabled `Win32_UI_Input_KeyboardAndMouse` in `windows` crate.
- Added Core Audio capture endpoint volume control via `IMMDeviceEnumerator::GetDefaultAudioEndpoint(eCapture, eCommunications)` with `get_mic_mute()` and `toggle_mic_mute()`.
- Added global background hotkey listener for `Ctrl + Alt + M` (`RegisterHotKey`) running in a dedicated Windows message pump thread.
- Added hardware privacy indicator dot `#notchMicDot` inside `.pill-notch-bar` that glows red when microphone is muted.
- Added `#micWrap` toggle button in Now Playing bottom row and instant dynamic island stretch notification toasts on mute/unmute.

### Hardware Screen Brightness & Windows Night Light (`src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`, `src/index.html`)
- Enabled `Win32_Graphics_Gdi` and `Win32_System_Registry` in `windows` crate.
- Added physical external monitor DDC/CI brightness control (`get_screen_brightness()`, `set_screen_brightness()`) using native Win32 `dxva2.dll` (`GetPhysicalMonitorsFromHMONITOR`, `GetMonitorBrightness`, `SetMonitorBrightness`).
- Added Windows Night Light reading and toggling (`get_night_light()`, `toggle_night_light()`) via Windows CloudStore bluelight reduction state registry keys.
- Added `#viewHUD` Quick Controls row with smooth brightness slider (supports click-to-set and mouse wheel scrolling) and warm amber Night Light toggle button.

### Verification
- `cargo test --lib` passed 5/5 tests (`test_hardware_brightness_and_mic_apis`, `core_audio_enumerates_and_reselects_active_endpoint`, `test_power_status`, `formats_ages_and_sizes`, `test_user_notification_listener_api`).
- Validated JavaScript syntax via Node.js `vm.Script`.
- Rebuilt `src-tauri/target/release/rust-island.exe` (2m 01s) and relaunched live via `RustIslandTask` (`PID: 3904`, `Session 1`).



### System HUD (`src/index.html`)
- Added IDs `#hudDownFill` and `#hudUpFill` to the Network Down/Up gauge fills and wired `netBarPct(kb)` (logarithmic scale mapping 0 -> 0%, ~100 KB/s -> 50%, 10 MB/s -> 100%) inside `refreshHUD()`.

### Media Volume Sync & Interaction (`src/index.html`)
- Extracted shared `setVolumeTo(pct)` helper with `lastVolEdit` debounce.
- Added click-to-set volume support on `.vol-bar` alongside mouse-wheel adjustment.
- Wired `refreshVolume()` on `island-expanded` open, inside the 2s live loop while expanded on the Media tab, and after switching audio output devices.

### Clipboard Relative Age (`src-tauri/src/lib.rs`)
- Added `#[serde(skip)] captured_at: Instant` on `ClipItem` and `format_age(elapsed: Duration)` (`Just now`, `Xm ago`, `Xh ago`, `Xd ago`) computed dynamically inside `get_clipboard_history`.

### Pure Rust Audio Endpoint List & Output Switching (`src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`, `src-tauri/media_daemon.py`, `src/index.html`)
- Enabled `Win32_System_Com_StructuredStorage`, `Win32_System_Variant`, `Win32_UI_Shell_PropertiesSystem`, and `Win32_Devices_FunctionDiscovery` features in `windows` (`0.62.2`).
- Replaced PowerShell subprocess polling in `get_audio_devices` with direct Win32 Core Audio enumeration (`IMMDeviceEnumerator::EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)` + `PKEY_Device_FriendlyName`), sorted active-first. Removed unused `get_audio_endpoints` from `media_daemon.py`.
- Added `set_audio_device(id)` calling Windows `IPolicyConfig::SetDefaultEndpoint` (COM CLSID `{870af99c-171d-4f9e-af0d-e63df40c2bc9}`, IID `{f8679f50-850a-41cf-9c72-430f290290c8}`, vtable slot 13) across console, multimedia, and communications roles.
- Updated `renderDevices` and `refreshAudioDevices` so clicking an output row switches the default playback device and refreshes active state + volume.

### Real Bluetooth Connection & Battery Status (`src-tauri/media_daemon.py`, `src/index.html`)
- Updated `get_bluetooth_devices()` to read `DEVPKEY_Device_IsConnected` (`{83DA6326-97A6-4088-9453-A1923F573B29} 15`) and connected Bluetooth battery percentage (`{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2`) instead of marking all paired devices as connected.
- Updated `refreshBtDevices` to show `XX% · Connected` / `Connected` with `.live` styling when connected and `Paired` otherwise.

### Desktop Toggle (`src-tauri/src/lib.rs`, `src/index.html`)
- Added pure-Rust `toggle_desktop_impl()` via `IShellDispatch4::ToggleDesktop`, exposed as `toggle_desktop`, `shell:desktop` target support in `launch_app`, a `Toggle desktop` item in the tray menu (`build_tray`), and a `Desktop` button in `#viewDeck`'s footer.

### Verification
- `cargo check` passed (exit 0).
- `cargo test --lib` passed 2/2 tests (`formats_ages_and_sizes`, `core_audio_enumerates_and_reselects_active_endpoint`).
- `npm run tauri build` compiled `src-tauri/target/release/rust-island.exe` cleanly (4m 49s).
- Launched updated release binary via `RustIslandTask` (`SessionId: 1`).

## 2026-11-26 (Update 2) — Live Media Timer Fix

### Root Cause
- Chromium/YouTube reports Windows SMTC `tl.position` as a snapshot tied to `tl.last_updated_time` rather than advancing it every second, causing the track timer to freeze at the last play/seek timestamp (e.g. `2:37`).

### Fixes
- **Sidecar timeline extrapolation (`src-tauri/media_daemon.py`):** Added `last_updated_time` delta extrapolation scaled by `info.playback_rate` when `playing` is true (guarded for `year >= 2000` uninitialized timestamps and clamped to `[0, end_s]`).
- **Frontend cadence & wave state (`src/index.html`):** Syncs media state immediately on `island-expanded`, polls every `500ms` while expanded on the Media tab (every `2000ms` otherwise), caches `lastThumb` to avoid re-decoding identical cover art, and pauses the scrubber squiggle animation when playback is paused.

### Verification
- Tested `media_daemon.get_media_payload()` live across a 2s interval (`228 -> 230` seconds).
- Rebuilt `src-tauri/target/release/rust-island.exe` (`npm run tauri build`, 1m 50s) and relaunched via `RustIslandTask`.

## 2026-11-26 (Update 3) — HiDPI Tapered Scrubber Wave

### Visual Polish (`src/index.html`)
- Scaled `#waveCanvas` dynamically with `window.devicePixelRatio` at 1px CSS step precision (`canvas#waveCanvas { cursor: pointer; }`) instead of fixed 840x40 non-uniform scaling.
- Replaced the misaligned circular dot thumb with a crisp white vertical capsule pill (`lineCap = 'round'`, `3.2px` wide) matching the NotchPixel / Material 3 style.
- Tapered wave amplitude smoothly to `midY` at both the start edge and before the pill gap with an S-curve envelope, soft `--accent` glow, eased progress transitions, hover rail preview + subtle thumb growth, and animated wave flattening when playback pauses.

### Verification
- Validated inline script syntax (`node` check: `JS syntax OK`).
- Rebuilt `src-tauri/target/release/rust-island.exe` (`npm run tauri build`, 1m 37s) and relaunched via `RustIslandTask`.

## 2026-11-26 (Update 4) — "Lofi Stardust" Cute Dual-Harmonic Scrubber

### Aesthetic Scrubber & Playhead Physics (`src/index.html`)
- **Organic Dual-Harmonic Traveling Wave**: Replaced the single sine wave with superposed dual harmonics ($k_1 \approx 0.196$, $k_2 \approx 0.363$, $\alpha = 0.28$) and continuous boundary envelope tapering ($\sin(\pi u)^{0.85}$) that seamlessly ties into the track origin and the playhead thumb with zero visual offset.
- **Organic Inhalation/Exhalation Breathing & Echo Aura**: Added an LFO breathing envelope ($\sim 0.32\text{ Hz}$) modulating wave amplitude and halo radius, coupled with a soft luminous echo wave underneath during playback.
- **Smooth Pause Flattening**: Critically damped easing (`playState`) transitions the undulating wave smoothly into a calm flat bar when audio is paused.
- **Cute Pearlescent Jelly Playhead**: Rendered an interactive jelly playhead featuring volume-preserving velocity squash-and-stretch on scrub drag, breathing radial glow halo with hover bloom, pearlescent gradient shading, and glossy specular reflection highlight.
- **3D Perspective Orbiting Stardust**: Added dual micro-stardust particles orbiting the jelly playhead in 3D perspective with depth-modulated opacity and twinkling.

### Verification
- Ran `cargo test --lib` (2 passed, 0 failed).
- Terminated existing `rust-island.exe` process cleanly.
- Produced release build via `npm run tauri build` (`src-tauri/target/release/rust-island.exe` compiled in 1m 41s).
- Relaunched application via Task Scheduler `RustIslandTask` (`schtasks /run /tn "RustIslandTask"`).
- Verified `rust-island.exe` (PID 396) active in Session 1.



## 2026-11-26 (Update 5) — Expressive Fluid Wave & Dynamic Media Artwork Color Sync

### Modern Clean Scrubber (`src/index.html`)
- **Style 2: Expressive Fluid Wave (Android 14 / Material You)**: Replaced particle/complex multi-harmonic overhead with a crisp, geometric traveling sine wave ($k = 0.18$, wavelength $\sim 35\text{px}$) with an S-curve boundary envelope that smoothly tapers into a vertical capsule thumb.
- **Smooth Pause Flattening**: When playback pauses, the undulating wave smoothly straightens into a clean, minimalist horizontal rail (`playState` damped easing).
- **Sleek Capsule Thumb**: Clean white vertical capsule pill ($3.8\text{px}$ wide, $13-16.5\text{px}$ high with hover scaling) with a subtle drop shadow and muted unplayed track.

### Dynamic Artwork Color Extraction (`src/index.html`)
- **Offscreen Canvas Color Sampler**: Implemented `extractArtworkAccent(img)` running client-side on thumbnail decode. Samples down to $36 \times 36$, scoring pixels for optimal saturation, non-polar brightness, and midtone vibrancy.
- **Seamless Adaptive Island Palette**: Dynamically overrides `--accent`, `--accent-soft`, and background aura `--glow` across the player to match the dominant vibrant hue of the currently playing music or video thumbnail.
- **Graceful Fallback**: Automatically reverts back to the user's selected preset theme whenever no artwork is available or playback stops.

### Verification
- Tested inline script syntax (`node` check: `JS syntax OK`).
- Verified `cargo test --lib` (2 passed, 0 failed).
- Release binary compiled cleanly via `npm run tauri build` (1m 54s).
- Successfully relaunched via Task Scheduler `RustIslandTask`.
- Process running active in Session 1 (PID 3528, 34.3 MB working set).


## 2026-11-26 (Update 6) — Living Ambient Mesh Aura & 3D Interactive Artwork Tilt

### Living Ambient Artwork Mesh Glow (`src/index.html`)
- **Dual-Harmonic Radial Mesh**: Enhanced `.ambient-glow` with a multi-point radial mesh gradient sampling both the primary vibrant color and a harmonic secondary hue from the playing album artwork/thumbnail.
- **Gentle Liquid Breathing (`@keyframes auraBreath`)**: Added an 8-second organic breathing scale and translation animation with a 28px soft Gaussian blur behind the expanded notch.

### 3D Interactive Perspective Artwork Tilt (`src/index.html`)
- **Spatial Card Physics**: Configured `.thumb-wrap` with CSS `perspective: 500px` and `transform-style: preserve-3d`.
- **Cursor Tracking**: Added smooth mousemove tracking that tilts the album cover up to 14° in 3D perspective toward the cursor with a spring-like return on mouseleave.
- **Dynamic Accent Shadow**: On hover, the artwork card scales slightly and projects a soft drop shadow tinted with the extracted artwork accent color.

### Verification
- Checked inline script syntax (`node` check: `JS syntax OK`).
- Verified `cargo test --lib` (2 passed, 0 failed).
- Release binary compiled via `npm run tauri build` (1m 51s).
- Successfully triggered Task Scheduler `RustIslandTask`.
- Process running active in Session 1 (PID 1944, 32.9 MB working set).


## 2026-11-26 (Update 7) — Tactile Play/Pause Morph & Dynamic Volume Speaker Indicator

### Spring-Physics Play/Pause Morph (`src/index.html`)
- **Fluid Morphing Transition**: Replaced the instant SVG swap with layered `.icon-play` and `.icon-pause` glyphs featuring `cubic-bezier(0.34, 1.56, 0.64, 1)` spring easing.
- **Physical Twist**: When clicking play/pause, the play triangle smoothly scales and rotates out ($90^\circ$) while the pause bars rotate and pop into position with tactile spring inertia.

### Dynamic Audio Waveform Volume Indicator (`src/index.html`)
- **Level-Adaptive Sound Waves**: Added `getVolumeIcon(pct)` which dynamically reflects system master volume:
  - `0%`: Speaker base with muted cross (`×`).
  - `1% - 33%`: Speaker base with 1 subtle sound arc.
  - `34% - 66%`: Speaker base with 2 sound arcs.
  - `67% - 100%`: Speaker base with 3 sound arcs.
- **Click-to-Mute Toggle**: Clicking `#volIcon` toggles mute/unmute directly with volume memory (`lastUnmutedVolume`).

### Verification
- Checked inline script syntax (`node` check: `JS syntax OK`).
- Verified `cargo test --lib` (2 passed, 0 failed).
- Release binary compiled cleanly via `npm run tauri build` (4m 24s).
- Successfully triggered Task Scheduler `RustIslandTask`.
- Process running active in Session 1 (PID 19252, 23.8 MB working set).


## 2026-11-26 (Update 8) — Notch Pill Polish & Generous Hover Detection Hitbox

### Hover Detection Hitbox & Win32 Sizing (`src-tauri/src/lib.rs`)
- **Resting Window Geometry**: Increased `PILL_WINDOW` from `(120.0, 14.0)` to `(200.0, 42.0)` and `PILL_HOVER_HEIGHT` from `8.0` to `36.0`.
- **Generous Cursor Hit Area**: Updated `cursor_on_island()` to detect hovering across a generous ~168px wide by 36px deep trigger zone at the top of the screen. Users can now comfortably move the mouse toward the top notch without having to thread an 8-pixel high sliver.
- **Toggle Command**: Added `toggle_expand` Tauri command and wired click-to-expand directly on `#island`.

### Modern Hardware Notch Design (`src/index.html`)
- **Notch Dimensions & Contours**: Expanded the resting pill from `88x6px` to `124x14px` with a `border-radius: 0 0 10px 10px` curvature that hangs flush against the top display bezel.
- **Resting Indicators**: Added `.pill-notch-bar` with an authentic hardware camera punch-hole dot on the left and a live accent status dot on the right that syncs with current media artwork colors.
- **Subtle Bezel Glow**: Added a refined 1px soft translucent bottom border and elevation shadow for crisp definition against light and dark wallpapers alike.

### Verification
- Verified `cargo test --lib` (2 passed, 0 failed).
- Release binary compiled via `npm run tauri build` (`rust-island.exe` 4.86 MB).
- Successfully relaunched via Task Scheduler `RustIslandTask`.
- Process running active in Session 1 (PID 22664, 34.4 MB working set).


## 2026-11-26 (Update 9) — Zero-Flicker Window Geometry & Direct Island Expand Dispatch

### Direct Synchronous Expand Dispatch (`src-tauri/src/lib.rs`, `src/index.html`)
- **Root Cause**: Win32 hover detection was un-ignoring cursor events (causing CSS `:hover` to light up), but `window.emit('island-expanded')` targeted a window-scoped event bus which bypassed `window.__TAURI__.event.listen` in Tauri v2, preventing `#island` from receiving the `.expanded` class.
- **Direct Webview Evaluation (`window.eval`)**: Added synchronous `window.eval("window.expandIsland && window.expandIsland(true);")` execution directly on the webview dispatcher when hover state changes.
- **Multi-Bus Event Broadcast**: Emits across both `app.emit` and `window.emit` concurrently to guarantee event delivery across global and window-scoped listeners.
- **DOM Hover & Click Fallback**: Exposed `window.expandIsland(open)` and attached direct `mouseenter` and `click` event listeners on `#island` as instant DOM fallbacks.

### Fixed-Canvas Zero-Resize Architecture (`src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`)
- **Eliminated Window Resize Lag**: Sized the transparent Tauri window canvas stably at `CARD` (`480x220`), removing Win32 OS-level window resizes between pill and card.
- **Seamless Click-Through**: `set_ignore_cursor_events(true)` keeps the full 480x220 canvas 100% click-through to apps behind it when resting. The instant the mouse enters the notch hit-box (top 36px, centered 168px), cursor events un-ignore, and the card slides down fluidly with zero boundary clipping.
- **Config**: Set `"resizable": true` in `tauri.conf.json` to prevent Windows from constraining window dimensions.

### Verification
- Verified `cargo test --lib` (2 passed, 0 failed).
- Release binary compiled via `npm run tauri build` (`rust-island.exe` 4.86 MB in 3m 56s).
- Successfully triggered Task Scheduler `RustIslandTask`.
- Process running active in Session 1 (PID 5580, 36.0 MB working set).


## 2026-11-26 (Update 10) — Hoist Volume State TDZ Fix

### Root Cause
- An unhandled runtime error (`ReferenceError: Cannot access 'volumePct' before initialization`) was thrown during frontend startup at line 1234 (`volIcon.innerHTML = getVolumeIcon(volumePct)`), because `let volumePct = 60` and `function getVolumeIcon` were defined lower down in the script (Temporal Dead Zone).
- This exception aborted all subsequent JavaScript execution, preventing `window.expandIsland`, click listeners, and Tauri event handlers from ever binding.

### Fixes (`src/index.html`)
- Hoisted `volumePct`, `lastVolEdit`, `lastUnmutedVolume`, and `getVolumeIcon(pct)` to the top of `<script>` prior to initial icon rendering.
- Removed duplicate declarations lower in the volume block.
- Verified in Edge Playwright that `#island` initializes with zero console/page errors and expands smoothly on click and mouseenter (`expanded` class applied).

### Verification
- Verified with Playwright headless edge runner: `Errors so far: []`, `Island classes after click: expanded`.
- `cargo test --lib` passed 2/2 tests.
- Compiled release build via `npm run tauri build` (`rust-island.exe` 4.86 MB in 3m 48s).
- Relaunched application via Task Scheduler `RustIslandTask`.
- Process running active in Session 1 (PID 18288, 35.4 MB working set).


## 2026-11-26 (Update 11) — Dynamic Playback Speed Tracking & Duration Caching (1.25x / Custom Speeds)

### Root Cause
- Chromium/YouTube reports `playback_rate = 0.0` or `None` to Windows SMTC, so speed cannot be read from SMTC properties directly.
- When YouTube switches playback speed (e.g. 1.25x, 1.5x) or rebuffers, Chromium's SMTC timeline bridge intermittently returns `duration = 0` or missing timeline properties.
- In `src/index.html`, whenever `duration_secs == 0`, `trackDuration` was wiped, which caused `if (!hasTrack)` to trigger and collapse the scrubber into an idle flat line, hiding timers and disabling scrubbing.
- Because `1.0x` was assumed for time extrapolation, the position rapidly fell out of sync with real 1.25x video playback.

### Fixes
- **SMTC Timeline Velocity Auto-Detection (`src-tauri/media_daemon.py`)**:
  - Implemented consecutive timeline delta tracking ($dp / dt$) comparing `tl.position` and `tl.last_updated_time` across Chromium SMTC snapshots.
  - Snapped detected velocity to standard playback speeds ($0.25\times, 0.5\times, 0.75\times, 1.0\times, 1.25\times, 1.5\times, 1.75\times, 2.0\times, 2.5\times, 3.0\times$).
  - Extrapolated live position as $pos += \Delta t \times playback\_rate$ to stay in lockstep with video playback.
  - Reset delta tracking upon user seeks so seek offsets do not accumulate error.
- **Multi-Tier Duration Caching (`src-tauri/media_daemon.py`, `src-tauri/src/lib.rs`, `src/index.html`)**:
  - Cached duration by track title in the Python daemon so transient zero durations during buffer pulses are filled from memory.
  - Preserved previous non-zero duration in Rust `RawMedia` / `MediaState` across polling intervals.
  - Updated frontend `updateMedia` to retain the current `trackDuration` when `data.duration_secs <= 0`, preventing scrubber collapse.
- **Dynamic Wave Cadence (`src/index.html`)**:
  - Wired `mediaPlaybackRate = data.playback_rate || 1.0` and scaled wave phase progression ($\Delta \phi = 0.065 \times playback\_rate$) so the traveling wave animates in sync with 1.25x tempo.

### Verification
- Headless Edge test confirmed duration retention, active wave rendering, and correct current/remaining time formatting (`0:45`, `-2:15`).
- `cargo test --lib` passed 2/2 tests.
- Release binary compiled cleanly via `npm run tauri build` (`rust-island.exe` 4.86 MB in 3m 40s).
- Relaunched application via Task Scheduler `RustIslandTask`.
- Verified process active in Session 1 (PID 5272).


## 2026-11-26 (Update 12) — Dynamic Island Notifications & Pill Stretch Animations

### Features
- **Dynamic Pill Stretch Animation (`src/index.html`)**:
  - When an incoming notification arrives while the island is in compact pill mode, the pill smoothly widens from `124px` to `340px` and deepens to `32px` (`0.32s cubic-bezier(0.16, 1, 0.3, 1)`).
  - Displays circular avatar/icon (SVG or album thumbnail) on the left, bold title on top, and muted body text on bottom.
  - Automatically holds for 4 seconds, pausing when hovered (`mouseenter`).
  - Clicking on the active stretched pill automatically expands into the full card and switches directly to the Notifications Center tab.
- **Windows System Toast Interception (`src-tauri/src/lib.rs`)**:
  - Leveraged pure Rust `windows::UI::Notifications::Management::UserNotificationListener` to capture incoming Windows toast notifications in real-time across apps (Discord, Slack, WhatsApp, Outlook, Chrome, Flow.Launcher, etc.).
  - Tracks seen notification IDs so historical backlog toasts do not spam on startup.
- **Hardware & System Status Alerts (`src-tauri/src/lib.rs`)**:
  - **Power & Battery**: Uses `GetSystemPowerStatus` to detect AC adapter connect/disconnect events (`⚡ Power Connected · Charging`, `🔋 On Battery · X% remaining`) and triggers `🪫 Low Battery` warning when battery falls to $\le 20\%$.
  - **Audio Output Switching**: Monitors default Core Audio render endpoint and alerts with `🎧 Audio Switched · [Device Name]` whenever headphones or speakers switch.
- **Media Track Change Banners (`src/index.html`)**:
  - Detects when music or video track title changes during playback and presents a dynamic banner with album art, track title, and artist.
- **Notification Center View & History (`src/index.html`)**:
  - Replaced test bell icon with a full `#tabNotif` tab and `#viewNotif` panel.
  - Displays a scrollable feed of recent notifications with app tags, bold titles, message previews, and relative timestamps (`Just now`, `Xm ago`).
  - Includes a "Test" trigger button and a "Clear" button.
- **Hit-Testing & Click-Through Integration (`src-tauri/src/lib.rs`)**:
  - Added `toast_active` state to dynamically adjust cursor hit margins (`340px x 34px`) during active toast alerts, ensuring seamless click-through everywhere else.

### Verification
- `cargo test --lib` passed 4/4 tests (`test_power_status`, `test_user_notification_listener_api`, `formats_ages_and_sizes`, `core_audio_enumerates_and_reselects_active_endpoint`).
- Validated JavaScript syntax via Node vm.Script parser.
- Release binary compiled cleanly via `npm run tauri build` (`rust-island.exe` 4.92 MB in 4m 26s).
- Successfully launched updated release binary via Task Scheduler `RustIslandTask`.
- Process running active in Session 1 (PID 25292).
