# rust-island

A Windows "Dynamic Island": a small always-on-top pill at the top of the screen that expands into a
control card when you hover it.

## Features

| Panel | What it does |
| --- | --- |
| Now Playing | Global media session via WinRT: title, artist, artwork, transport controls, click-to-seek timeline, wheel/click master volume |
| Web | Search Google or open a URL in the default browser |
| HUD | CPU load, RAM usage/free, live up/down network rates with log-scaled meters |
| Shelf | Drop files or screenshots on the island; click a chip to open it |
| Clipboard | Copy history (20 entries) captured while the app runs with All/Text/Links filters & live age; click to re-copy |
| Deck | Customizable app launcher (localStorage) + Desktop toggle |
| Audio / Bluetooth | Native Core Audio playback list (click to switch default output) & Bluetooth paired/connected state + battery |
| Extra | Tray pin & Desktop toggle, palette cycling (`Black`, `Graphite`, `Sakura`, `Mint`), description card notifications |

Hover the collapsed pill to expand it; it collapses again shortly after the cursor leaves.

## Requirements

- Windows 10/11 with WebView2
- Rust (MSVC toolchain) and the Tauri CLI
- Python 3.9+ with the WinRT packages, for media and device panels:

```
pip install -r src-tauri/requirements.txt
```

Without those packages the app still runs; the media panel just reports "Nothing playing" and the
audio/Bluetooth lists stay empty.

## Run

```
npm install
npm run tauri dev
```

```
npm run tauri build
```

## Layout

- `src/index.html` - the whole UI (markup, styles and script)
- `src-tauri/src/lib.rs` - Tauri commands, window geometry, drag-and-drop, system stats
- `src-tauri/media_daemon.py` - long-lived Python sidecar spoken to over stdin/stdout JSON lines

The sidecar is located from the bundled resources first, then from the crate directory for dev runs.
