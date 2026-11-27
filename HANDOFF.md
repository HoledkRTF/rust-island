# Project Handoff & Session State

**Timestamp:** 2026-11-27 20:45 IST  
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
  - Rolling Codenames: `.agents/AGENTS.md`

---

## 2. Active Process & Runtime Constraints

- **Running Binary:** `rust-island.exe` (Session 1) - built with release profile
- **Startup on PC Boot / Logon:** Configured via Windows Scheduled Task `RustIslandTask` (`LogonTrigger`), starts automatically on user login with interactive token, zero battery restrictions, and continuous execution.
- **Zero-Console Subsystem:** Configured with unconditional `#![windows_subsystem = "windows"]` in `src-tauri/src/main.rs`, ensuring Windows never opens a terminal window.
- **Zero-Flicker Launch Constraint:**
  - **NEVER** launch via shell `Start-Process`, `cargo run`, or `npm run tauri dev` in normal user interaction as it causes CMD window flashing and cursor spinning in Session 1.
  - **ALWAYS** launch via the pre-configured Windows Scheduled Task:
    ```powershell
    schtasks /run /tn "RustIslandTask"
    ```
  - Before building or updating binaries, stop the running instances cleanly:
    ```powershell
    Stop-Process -Name rust-island,pythonw -Force -ErrorAction SilentlyContinue
    ```
  - Compile command:
    ```powershell
    cargo build --release --manifest-path src-tauri/Cargo.toml
    ```
  - Ensure daemon script is copied to the release folder alongside the binary:
    ```powershell
    Copy-Item src-tauri/media_daemon.py src-tauri/target/release/media_daemon.py -Force
    ```

---

## 3. What Was Built & Solved (Complete Update 13 Log)

### Update 13n: Browser Fullscreen Exemption & Non-Blocking Hover (`Zenith-Hover`)
- **Fullscreen Browser Exemption:** Web browsers (`arc.exe`, `zen.exe`, `chrome.exe`, `firefox.exe`, `msedge.exe`, `brave.exe`, `opera.exe`, `vivaldi.exe`) in fullscreen (F11 / YouTube theater) no longer trigger game mode lockouts, so Dynamic Island remains fully hoverable and accessible. Games continue to trigger the prompt and click-through protection.
- **Non-Blocking UI Updates:** Replaced synchronous WebView `eval()` calls from the background hover worker thread with asynchronous Tauri event emissions (`island-expanded`), preventing WebView2 message-loop freezes.

### Update 13m: Fullscreen Focus Latch & Idempotent Expand
- **Focus Latch:** Retains the active fullscreen app identity while the island owns foreground focus during prompt interactions, preventing transient focus changes from disabling click-through.
- **Idempotent Expand:** Replaced racy `toggle_expand` command with `expand_island`, ensuring delayed or duplicate hover calls cannot accidentally collapse the island.

### Update 13l: Fullscreen App Gaming Prompt
- **One-Time Prompt:** When a new fullscreen game is detected, Dynamic Island slides down a 400×56 pill asking: *"<app> is fullscreen — keep the notch active in this app?"* with interactive **Notch off** / **Notch on** buttons.
- **Persistent Preferences:** Decisions are saved to `%APPDATA%/com.clint.rust-island/fullscreen_apps.json`.

### Update 13k: Fullscreen Detection & Click-Through Game Mode
- **Zero Click Interception in Games:** Uses native Win32 `GetForegroundWindow` + `GetWindowRect` to detect borderless/exclusive fullscreen games and automatically sets `WS_EX_TRANSPARENT`, preventing clicks from being swallowed during gaming sessions.

### Update 13j: Universal Playback Time Tracking & AUMID Registry Resolution
- **Internal Elapsed Clock:** Restored real-time timekeeping for browsers (Zen Browser / Firefox) that report `0:00:00` for WinRT timeline properties.
- **Background Video Duration (`yt-dlp`):** Background resolution for video duration populated to `_duration_cache[title]`, enabling full scrubber and remaining time display.
- **Direct AUMID Registry Lookup:** Mapped Zen Browser's hash `F0DC299D809B9700` directly to `zen.exe` in registry, preventing background games from hijacking the badge icon.

### Update 13i: Lyrics Precision Sync, Arc Browser Icon & Async Thumbnails (`Arc-Cadence`)
- **60 FPS Lyrics Sync:** Interpolated playback position smoothly on every animation frame via `performance.now()`, and introduced a 0.50s vocal anticipation lead-in so active lyric lines highlight right on the vocal attack instead of lagging behind.
- **Arc Browser MSIX/UWP Icon:** Resolved Arc's AppX package family name via `Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages` to extract its high-resolution PNG icon from package assets.
- **8ms Async Thumbnail Stream:** Eliminated cross-apartment COM threading deadlocks in `media_daemon.py` by switching to direct async `DataReader` stream loading with in-memory caching.

### Update 13h: Script Compilation Recovery (`Pulse-Drop`)
- **Duplicate Variable Fix:** Resolved a `SyntaxError: Identifier 'isDraggingVol' has already been declared` in `src/index.html` between HUD control center and media volume sliders that prevented frontend script compilation.

### Update 13g: Hover Notification Suppression (`Silent-Flow`)
- **Uninterrupted Hover:** Suppresses Now Playing notification cards whenever the island is actively hovered or expanded, while preserving the resting pill toast when collapsed in the notch.

### Update 13f: Dynamic Mini Lyrics Island (`Echo-Pill`)
- **Mini Lyrics Island:** When lyrics are open and the mouse leaves the expanded card, Dynamic Island transforms into a compact 380×34 floating pill displaying the thumbnail, live synced lyric line, and animated equalizer bars. Hovering springs back into the full card.

### Update 13e: Bezel Protection & Scoped Scrolling (`Lyric-Anchor`)
- **Zero Document Scroll:** Replaced global `scrollIntoView()` with container-scoped `list.scrollTo()` on `#lyricsList`, enforced `overflow: hidden !important`, and added window scroll locking to eliminate top-bezel cut-offs.

### Update 13d: Apple Control Center HUD (`Solar-Control`)
- **Control Center Redesign:** Interactive dual Brightness & Volume sliders, 5 quick-action pills (Wi-Fi, Bluetooth, Night Light, Focus, Mute), battery indicator, and 3-segment Windows power profile selector (Battery, Balanced, Performance).

---

## 4. Recent Codenames (Rolling 5)

| Codename | Date | Focus Area |
| :--- | :--- | :--- |
| **Zenith-Hover** | 2026-11-27 | Exemption for fullscreen browsers + non-blocking Tauri hover event pipeline |
| **Arc-Cadence** | 2026-11-27 | 60 FPS sub-second lyrics sync + Arc MSIX icon resolution + 8ms async thumbnails |
| **Pulse-Drop** | 2026-11-27 | Duplicate HUD variable declaration fix restoring notch expansion |
| **Silent-Flow** | 2026-11-27 | Notification suppression during hover/expanded views |
| **Echo-Pill** | 2026-11-27 | Persistent 380×34 Mini Lyrics Island mode on mouse departure |

---

## 5. Verification Ritual for New Turns

When modifying code in future sessions:
1. Verify JavaScript syntax before compiling:
   ```powershell
   python -c "import re, subprocess, os; html = open('src/index.html', encoding='utf-8').read(); scripts = re.findall(r'<script.*?>([\s\S]*?)</script>', html, re.IGNORECASE); [subprocess.run(['node', '--check'], input=s, text=True, check=True) for s in scripts]; print('JS Syntax Valid!')"
   ```
2. Stop active processes:
   ```powershell
   Stop-Process -Name rust-island,pythonw -Force -ErrorAction SilentlyContinue
   ```
3. Build release binary:
   ```powershell
   cargo build --release --manifest-path src-tauri/Cargo.toml
   ```
4. Copy sidecar daemon to release output:
   ```powershell
   Copy-Item src-tauri/media_daemon.py src-tauri/target/release/media_daemon.py -Force
   ```
5. Relaunch via Task Scheduler (guarantees zero console flicker):
   ```powershell
   schtasks /run /tn "RustIslandTask"
   ```
6. Confirm running instance:
   ```powershell
   Get-Process -Name rust-island
   ```
