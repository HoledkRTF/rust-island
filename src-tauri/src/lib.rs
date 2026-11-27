use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::io::{BufRead, BufReader, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use sysinfo::{Networks, System};
use tauri::menu::{CheckMenuItem, Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager};
use windows::core::{GUID, HRESULT, HSTRING, Interface, PCWSTR, PWSTR};
use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
use windows::Win32::Foundation::{CloseHandle, HANDLE, HWND, POINT, RECT};
use windows::Win32::Graphics::Gdi::{
    GetMonitorInfoW, MonitorFromPoint, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTOPRIMARY,
    MONITOR_DEFAULTTONEAREST,
};
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{
    DEVICE_STATE_ACTIVE, eCapture, eCommunications, eMultimedia, eRender, IMMDeviceEnumerator,
    MMDeviceEnumerator,
};
use windows::Win32::System::Com::StructuredStorage::PropVariantClear;
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree,
    STGM_READ,
};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
    PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::System::Variant::VT_LPWSTR;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, UnregisterHotKey, MOD_ALT, MOD_CONTROL,
};
use windows::Win32::UI::Shell::{
    IShellDispatch4, Shell, QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
    SHQueryUserNotificationState,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetClassNameW, GetCursorPos, GetForegroundWindow, GetMessageW, GetWindowLongW, GetWindowRect,
    GetWindowTextW, GetWindowThreadProcessId, IsWindowVisible, PeekMessageW, SetWindowLongW,
    GWL_EXSTYLE, GWL_STYLE, MSG, PM_NOREMOVE, WM_HOTKEY, WS_CAPTION, WS_EX_TRANSPARENT,
    WS_THICKFRAME,
};

const CREATE_NO_WINDOW: u32 = 0x08000000;
const CLSID_POLICY_CONFIG: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);
const IID_POLICY_CONFIG: GUID = GUID::from_u128(0xf8679f50_850a_41cf_9c72_430f290290c8);
// Window geometry in CSS pixels: the resting pill and the open card.
const PILL_VISIBLE: (f64, f64) = (124.0, 14.0);
const PILL_HOVER_HEIGHT: f64 = 36.0;
const CARD: (f64, f64) = (480.0, 220.0);
const CARD_HOVER_HEIGHT: f64 = 185.0;
/// Size of the "keep the notch active in this app?" bar, in CSS pixels.
const PROMPT_BAR: (f64, f64) = (400.0, 56.0);
const PROMPT_TIMEOUT: Duration = Duration::from_secs(15);
const DAEMON_RETRY_AFTER: Duration = Duration::from_secs(30);
const MAX_CLIPS: usize = 20;
const MAX_STASHED_FILES: usize = 10;

#[derive(Serialize, Clone, Debug)]
pub struct MediaState {
    pub title: String,
    pub artist: String,
    pub is_playing: bool,
    pub position_secs: u64,
    pub duration_secs: u64,
    pub playback_rate: f64,
    pub thumbnail_base64: Option<String>,
    pub app_icon_base64: Option<String>,
}

impl Default for MediaState {
    fn default() -> Self {
        Self {
            title: String::new(),
            artist: String::new(),
            is_playing: false,
            position_secs: 0,
            duration_secs: 0,
            playback_rate: 1.0,
            thumbnail_base64: None,
            app_icon_base64: None,
        }
    }
}



#[derive(Deserialize)]
struct RawMedia {
    title: Option<String>,
    artist: Option<String>,
    is_playing: Option<bool>,
    position_secs: Option<u64>,
    duration_secs: Option<u64>,
    playback_rate: Option<f64>,
    thumbnail_base64: Option<String>,
    app_icon_base64: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
pub struct IslandNotification {
    pub id: String,
    pub title: String,
    pub body: String,
    pub app_name: String,
    pub icon: String,
    pub timestamp_ms: u64,
}

#[derive(Serialize, Clone, Debug)]
pub struct ClipItem {
    pub id: usize,
    pub text: String,
    pub time_ago: String,
    #[serde(skip)]
    captured_at: Instant,
}

#[derive(Serialize, Clone, Debug)]
pub struct AudioDevice {
    pub id: String,
    pub name: String,
    pub is_active: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct SystemStats {
    pub cpu_usage: u32,
    pub ram_usage: u32,
    pub ram_free_gb: f32,
    pub net_down_kb: u64,
    pub net_up_kb: u64,
}

#[derive(Serialize, Clone, Debug)]
pub struct StashedFile {
    pub name: String,
    pub path: String,
    pub size_str: String,
}

/// A fullscreen app the island has been asked about (or is about to ask about).
#[derive(Clone, Debug)]
struct ForegroundApp {
    /// Stable identity: lowercased exe path, or `title:<window title>` as a fallback.
    key: String,
    /// Short label shown in the prompt.
    name: String,
}

struct DaemonConnection {
    child: Child,
    responses: Receiver<String>,
}

struct NetSample {
    instant: Instant,
    down: u64,
    up: u64,
}

struct AppState {
    clips: Mutex<Vec<ClipItem>>,
    next_clip_id: Mutex<usize>,
    last_clip_text: Mutex<String>,
    stashed_files: Mutex<Vec<StashedFile>>,
    sys: Mutex<System>,
    networks: Mutex<Networks>,
    daemon: Mutex<Option<DaemonConnection>>,
    daemon_script: Mutex<Option<PathBuf>>,
    daemon_retry_after: Mutex<Option<Instant>>,
    last_media: Mutex<Option<MediaState>>,
    last_net_sample: Mutex<Option<NetSample>>,
    expanded: AtomicBool,
    /// Set from the tray icon: keeps the card open regardless of the pointer.
    pinned: AtomicBool,
    toast_active: AtomicBool,
    lyrics_active: AtomicBool,
    /// Set from the tray icon: always keep the island click-through, even when hovered.
    gaming_forced: AtomicBool,
    /// Persisted per-app answer to "keep the notch active while fullscreen?".
    /// `true` = notch stays active, `false` = notch stays click-through.
    fullscreen_decisions: Mutex<HashMap<String, bool>>,
    /// Apps already asked about this session (answered or timed out).
    fullscreen_asked: Mutex<HashSet<String>>,
    /// The app currently being asked about, if the prompt is open.
    fullscreen_prompt: Mutex<Option<ForegroundApp>>,
    /// Last detected fullscreen app, retained while the island itself briefly
    /// owns foreground focus (e.g. while clicking the prompt).
    active_fullscreen_app: Mutex<Option<ForegroundApp>>,
    /// Safety-net deadline for the prompt (the UI also auto-dismisses).
    prompt_until: Mutex<Option<Instant>>,
    /// Where `fullscreen_decisions` is stored between runs.
    decisions_path: Mutex<Option<PathBuf>>,
}

impl AppState {
    /// Bundled resource first, then the crate directory (dev runs).
    fn daemon_script(&self) -> PathBuf {
        if let Some(script) = self.daemon_script.lock().unwrap().clone() {
            return script;
        }
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("media_daemon.py")
    }

    fn ensure_daemon(&self, slot: &mut Option<DaemonConnection>) -> bool {
        let now = Instant::now();
        if let Some(until) = *self.daemon_retry_after.lock().unwrap() {
            if now < until {
                return false;
            }
        }
        match spawn_daemon(&self.daemon_script()) {
            Some(conn) => {
                *slot = Some(conn);
                *self.daemon_retry_after.lock().unwrap() = None;
                true
            }
            None => {
                *self.daemon_retry_after.lock().unwrap() = Some(now + DAEMON_RETRY_AFTER);
                false
            }
        }
    }

    fn send_daemon_cmd(&self, cmd: &str) -> Option<String> {
        let mut slot = self.daemon.lock().unwrap();
        if slot.is_none() && !self.ensure_daemon(&mut slot) {
            return None;
        }

        let response = {
            let conn = match slot.as_mut() {
                Some(conn) => conn,
                None => return None,
            };
            let stdin = match conn.child.stdin.as_mut() {
                Some(stdin) => stdin,
                None => return None,
            };
            if writeln!(stdin, "{}", cmd).is_err() || stdin.flush().is_err() {
                None
            } else {
                // Never let a stalled Python/WinRT call block the UI command
                // indefinitely. The stdout reader runs separately so the
                // timeout also applies while the daemon is still alive.
                conn.responses
                    .recv_timeout(Duration::from_secs(2))
                    .ok()
            }
        };

        match response {
            Some(line) if !line.is_empty() => Some(line),
            _ => {
                // A late response could otherwise be mistaken for the next
                // command's reply. Kill and discard this daemon, then avoid
                // respawning it on every UI poll while it is unhealthy.
                if let Some(mut conn) = slot.take() {
                    let _ = conn.child.kill();
                }
                *self.daemon_retry_after.lock().unwrap() =
                    Some(Instant::now() + DAEMON_RETRY_AFTER);
                None
            }
        }
    }
}

fn spawn_daemon(script: &Path) -> Option<DaemonConnection> {
    if !script.exists() {
        return None;
    }
    for exe in ["pythonw", "python"] {
        let spawned = Command::new(exe)
            .creation_flags(CREATE_NO_WINDOW)
            .arg(script)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn();
        if let Ok(mut child) = spawned {
            if let Some(stdout) = child.stdout.take() {
                let (response_tx, response_rx) = mpsc::channel();
                std::thread::spawn(move || {
                    let mut reader = BufReader::new(stdout);
                    loop {
                        let mut line = String::new();
                        match reader.read_line(&mut line) {
                            Ok(n) if n > 0 => {
                                if response_tx.send(line.trim().to_string()).is_err() {
                                    break;
                                }
                            }
                            _ => break,
                        }
                    }
                });
                return Some(DaemonConnection {
                    child,
                    responses: response_rx,
                });
            }
        }
    }
    None
}

fn format_size(bytes: u64) -> String {
    if bytes >= 1024 * 1024 {
        format!("{:.1} MB", bytes as f64 / (1024.0 * 1024.0))
    } else {
        format!("{:.0} KB", bytes as f64 / 1024.0)
    }
}

fn push_stashed_file(state: &AppState, path: String) {
    let p = Path::new(&path);
    if !p.exists() {
        return;
    }
    let name = p
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "File".into());
    let size_str = match p.metadata() {
        Ok(meta) => format_size(meta.len()),
        Err(_) => "Unknown size".into(),
    };

    let mut files = state.stashed_files.lock().unwrap();
    if files.iter().any(|f| f.path == path) {
        return;
    }
    files.insert(0, StashedFile { name, path, size_str });
    if files.len() > MAX_STASHED_FILES {
        files.truncate(MAX_STASHED_FILES);
    }
}



// 1. Media Commands
#[tauri::command]
fn get_media_state(state: tauri::State<AppState>) -> MediaState {
    if let Some(json_str) = state.send_daemon_cmd("get") {
        if let Ok(raw) = serde_json::from_str::<RawMedia>(&json_str) {
            let has_session = raw.title.as_ref().map(|t| !t.is_empty()).unwrap_or(false)
                || raw.duration_secs.unwrap_or(0) > 0;
            if has_session {
                let mut last = state.last_media.lock().unwrap();
                let title = raw.title.unwrap_or_default();
                let mut duration = raw.duration_secs.unwrap_or(0);
                if duration == 0 {
                    if let Some(prev) = last.as_ref() {
                        if prev.title == title && prev.duration_secs > 0 {
                            duration = prev.duration_secs;
                        }
                    }
                }
                let media = MediaState {
                    title,
                    artist: raw.artist.unwrap_or_default(),
                    is_playing: raw.is_playing.unwrap_or(false),
                    position_secs: raw.position_secs.unwrap_or(0),
                    duration_secs: duration,
                    playback_rate: raw.playback_rate.unwrap_or(1.0),
                    thumbnail_base64: raw.thumbnail_base64,
                    app_icon_base64: raw.app_icon_base64,
                };
                *last = Some(media.clone());
                return media;
            }
        }
    }

    // Nothing is playing (or the daemon is unavailable): keep the last known track
    // instead of inventing one, and fall back to an idle state.
    state
        .last_media
        .lock()
        .unwrap()
        .clone()
        .unwrap_or_default()
}

#[tauri::command]
fn media_play_pause(state: tauri::State<AppState>) {
    let _ = state.send_daemon_cmd("play");
}

#[tauri::command]
fn media_next(state: tauri::State<AppState>) {
    let _ = state.send_daemon_cmd("next");
}

#[tauri::command]
fn media_previous(state: tauri::State<AppState>) {
    let _ = state.send_daemon_cmd("prev");
}

#[tauri::command]
fn media_seek(secs: u64, state: tauri::State<AppState>) {
    let _ = state.send_daemon_cmd(&format!("seek {}", secs));
}

fn init_com() {
    // Commands run on Tauri worker threads, so each one needs its own COM init.
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    }
}

struct ComPtr(*mut std::ffi::c_void);
impl Drop for ComPtr {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                let vtbl = *(self.0 as *const *const *const std::ffi::c_void);
                let release: unsafe extern "system" fn(*mut std::ffi::c_void) -> u32 =
                    std::mem::transmute(*vtbl.add(2));
                release(self.0);
            }
        }
    }
}

// 1b. System volume through Core Audio
/// Runs `f` against the default render device's volume interface.
fn with_endpoint_volume<T>(f: impl FnOnce(&IAudioEndpointVolume) -> T) -> Option<T> {
    init_com();
    unsafe {
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
        let device = enumerator
            .GetDefaultAudioEndpoint(eRender, eMultimedia)
            .ok()?;
        let volume: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None).ok()?;
        Some(f(&volume))
    }
}



#[tauri::command]
fn get_volume() -> u32 {
    with_endpoint_volume(|volume| unsafe {
        volume
            .GetMasterVolumeLevelScalar()
            .map(|level| (level * 100.0).round() as u32)
            .unwrap_or(0)
    })
    .unwrap_or(0)
}

#[tauri::command]
fn set_volume(percent: u32) -> u32 {
    let percent = percent.min(100);
    with_endpoint_volume(|volume| unsafe {
        let _ = volume.SetMasterVolumeLevelScalar(percent as f32 / 100.0, std::ptr::null());
    });
    percent
}

// 1c. Universal Microphone Control
fn with_mic_endpoint_volume<T>(f: impl FnOnce(&IAudioEndpointVolume) -> T) -> Option<T> {
    init_com();
    unsafe {
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
        let device = enumerator
            .GetDefaultAudioEndpoint(eCapture, eCommunications)
            .or_else(|_| enumerator.GetDefaultAudioEndpoint(eCapture, eMultimedia))
            .ok()?;
        let volume: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None).ok()?;
        Some(f(&volume))
    }
}

#[tauri::command]
fn get_mic_mute() -> bool {
    with_mic_endpoint_volume(|volume| unsafe {
        volume.GetMute().map(|m| m.as_bool()).unwrap_or(false)
    })
    .unwrap_or(false)
}

#[tauri::command]
fn toggle_mic_mute() -> bool {
    with_mic_endpoint_volume(|volume| unsafe {
        let current = volume.GetMute().map(|m| m.as_bool()).unwrap_or(false);
        let new_state = !current;
        let _ = volume.SetMute(new_state, std::ptr::null());
        new_state
    })
    .unwrap_or(false)
}

fn spawn_mic_hotkey_monitor(app_handle: tauri::AppHandle) {
    std::thread::spawn(move || unsafe {
        let mut msg = MSG::default();
        let _ = PeekMessageW(&mut msg, None, 0, 0, PM_NOREMOVE);
        if RegisterHotKey(None, 101, MOD_CONTROL | MOD_ALT, 0x4D).is_ok() {
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                if msg.message == WM_HOTKEY && msg.wParam.0 == 101 {
                    let is_muted = toggle_mic_mute();
                    let payload = IslandNotification {
                        id: format!("mic-mute-{}", Instant::now().elapsed().as_millis()),
                        title: if is_muted { "🎤 Mic Muted".into() } else { "🎙️ Mic Live".into() },
                        body: if is_muted {
                            "Microphone is now muted globally (Ctrl+Alt+M)".into()
                        } else {
                            "Microphone is now LIVE (Ctrl+Alt+M)".into()
                        },
                        app_name: "Privacy & Mic".into(),
                        icon: if is_muted { "mic-off".into() } else { "mic".into() },
                        timestamp_ms: std::time::SystemTime::now()
                            .duration_since(std::time::UNIX_EPOCH)
                            .map(|d| d.as_millis() as u64)
                            .unwrap_or(0),
                    };
                    let _ = app_handle.emit("island-notification", &payload);
                    let _ = app_handle.emit("mic-state-changed", serde_json::json!({ "is_muted": is_muted }));
                }
            }
            let _ = UnregisterHotKey(None, 101);
        }
    });
}

// 1d. Hardware Display Brightness (DDC/CI via dxva2.dll) & Night Light
#[repr(C)]
#[derive(Copy, Clone)]
#[allow(non_snake_case)]
struct PHYSICAL_MONITOR {
    hPhysicalMonitor: HANDLE,
    szPhysicalMonitorDescription: [u16; 128],
}

#[link(name = "dxva2")]
unsafe extern "system" {
    fn GetNumberOfPhysicalMonitorsFromHMONITOR(
        hMonitor: isize,
        pdwNumberOfPhysicalMonitors: *mut u32,
    ) -> i32;
    fn GetPhysicalMonitorsFromHMONITOR(
        hMonitor: isize,
        dwPhysicalMonitorArraySize: u32,
        pPhysicalMonitorArray: *mut PHYSICAL_MONITOR,
    ) -> i32;
    fn DestroyPhysicalMonitors(
        dwPhysicalMonitorArraySize: u32,
        pPhysicalMonitorArray: *mut PHYSICAL_MONITOR,
    ) -> i32;
    fn GetMonitorBrightness(
        hMonitor: HANDLE,
        pdwMinimumBrightness: *mut u32,
        pdwCurrentBrightness: *mut u32,
        pdwMaximumBrightness: *mut u32,
    ) -> i32;
    fn SetMonitorBrightness(hMonitor: HANDLE, dwNewBrightness: u32) -> i32;
}

#[tauri::command]
fn get_screen_brightness() -> u32 {
    unsafe {
        let h_mon = MonitorFromPoint(POINT { x: 0, y: 0 }, MONITOR_DEFAULTTOPRIMARY);
        if h_mon.0.is_null() {
            return 50;
        }
        let mut count = 0u32;
        if GetNumberOfPhysicalMonitorsFromHMONITOR(h_mon.0 as isize, &mut count) != 0 && count > 0 {
            let mut phys = vec![
                PHYSICAL_MONITOR {
                    hPhysicalMonitor: HANDLE(std::ptr::null_mut()),
                    szPhysicalMonitorDescription: [0; 128],
                };
                count as usize
            ];
            if GetPhysicalMonitorsFromHMONITOR(h_mon.0 as isize, count, phys.as_mut_ptr()) != 0 {
                let mut min_b = 0u32;
                let mut cur_b = 0u32;
                let mut max_b = 100u32;
                let success = GetMonitorBrightness(
                    phys[0].hPhysicalMonitor,
                    &mut min_b,
                    &mut cur_b,
                    &mut max_b,
                );
                let _ = DestroyPhysicalMonitors(count, phys.as_mut_ptr());
                if success != 0 {
                    return cur_b;
                }
            }
        }
        50
    }
}

#[tauri::command]
fn set_screen_brightness(percent: u32) -> u32 {
    let percent = percent.min(100);
    unsafe {
        let h_mon = MonitorFromPoint(POINT { x: 0, y: 0 }, MONITOR_DEFAULTTOPRIMARY);
        if !h_mon.0.is_null() {
            let mut count = 0u32;
            if GetNumberOfPhysicalMonitorsFromHMONITOR(h_mon.0 as isize, &mut count) != 0 && count > 0 {
                let mut phys = vec![
                    PHYSICAL_MONITOR {
                        hPhysicalMonitor: HANDLE(std::ptr::null_mut()),
                        szPhysicalMonitorDescription: [0; 128],
                    };
                    count as usize
                ];
                if GetPhysicalMonitorsFromHMONITOR(h_mon.0 as isize, count, phys.as_mut_ptr()) != 0 {
                    let _ = SetMonitorBrightness(phys[0].hPhysicalMonitor, percent);
                    let _ = DestroyPhysicalMonitors(count, phys.as_mut_ptr());
                }
            }
        }
    }
    percent
}

#[tauri::command]
fn get_night_light() -> bool {
    use windows::core::w;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY_CURRENT_USER, KEY_READ, REG_BINARY,
    };
    unsafe {
        let subkey = w!(r"Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\default$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate");
        let mut hkey = windows::Win32::System::Registry::HKEY::default();
        if RegOpenKeyExW(HKEY_CURRENT_USER, subkey, Some(0), KEY_READ, &mut hkey).is_ok() {
            let val_name = w!("Data");
            let mut data_type = REG_BINARY;
            let mut buf = [0u8; 128];
            let mut buf_len = buf.len() as u32;
            let res = RegQueryValueExW(
                hkey,
                val_name,
                None,
                Some(&mut data_type),
                Some(buf.as_mut_ptr()),
                Some(&mut buf_len),
            );
            let _ = RegCloseKey(hkey);
            if res.is_ok() && buf_len > 18 {
                return buf[18] == 0x15;
            }
        }
        false
    }
}

#[tauri::command]
fn toggle_night_light() -> bool {
    use windows::core::w;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY_CURRENT_USER, KEY_READ,
        KEY_WRITE, REG_BINARY,
    };
    unsafe {
        let subkey = w!(r"Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\default$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate");
        let mut hkey = windows::Win32::System::Registry::HKEY::default();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            subkey,
            Some(0),
            KEY_READ | KEY_WRITE,
            &mut hkey,
        )
        .is_ok()
        {
            let val_name = w!("Data");
            let mut data_type = REG_BINARY;
            let mut buf = [0u8; 128];
            let mut buf_len = buf.len() as u32;
            let query_res = RegQueryValueExW(
                hkey,
                val_name,
                None,
                Some(&mut data_type),
                Some(buf.as_mut_ptr()),
                Some(&mut buf_len),
            );
            if query_res.is_ok() && buf_len > 18 {
                let new_state = buf[18] != 0x15;
                buf[18] = if new_state { 0x15 } else { 0x13 };
                let _ = RegSetValueExW(hkey, val_name, Some(0), REG_BINARY, Some(&buf[..buf_len as usize]));
                let _ = RegCloseKey(hkey);
                return new_state;
            }
            let _ = RegCloseKey(hkey);
        }
        false
    }
}

// 1e. Master Audio Mute & Focus Assist & Quick Settings Controls
#[tauri::command]
fn get_master_mute() -> bool {
    with_endpoint_volume(|volume| unsafe {
        volume.GetMute().map(|m| m.as_bool()).unwrap_or(false)
    })
    .unwrap_or(false)
}

#[tauri::command]
fn toggle_master_mute() -> bool {
    with_endpoint_volume(|volume| unsafe {
        let current = volume.GetMute().map(|m| m.as_bool()).unwrap_or(false);
        let new_state = !current;
        let _ = volume.SetMute(new_state, std::ptr::null());
        new_state
    })
    .unwrap_or(false)
}

#[tauri::command]
fn get_focus_assist() -> bool {
    use windows::core::w;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY_CURRENT_USER, KEY_READ, REG_DWORD,
    };
    unsafe {
        let subkey = w!(r"Software\Microsoft\Windows\CurrentVersion\Notifications\QuietHours");
        let mut hkey = windows::Win32::System::Registry::HKEY::default();
        if RegOpenKeyExW(HKEY_CURRENT_USER, subkey, Some(0), KEY_READ, &mut hkey).is_ok() {
            let val_name = w!("QuietHoursServiceState");
            let mut data_type = REG_DWORD;
            let mut val: u32 = 0;
            let mut val_len = std::mem::size_of::<u32>() as u32;
            let res = RegQueryValueExW(
                hkey,
                val_name,
                None,
                Some(&mut data_type),
                Some(&mut val as *mut u32 as *mut u8),
                Some(&mut val_len),
            );
            let _ = RegCloseKey(hkey);
            if res.is_ok() {
                return val != 0;
            }
        }
        false
    }
}

#[tauri::command]
fn toggle_focus_assist() -> bool {
    use windows::core::w;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY_CURRENT_USER, KEY_READ,
        KEY_WRITE, REG_DWORD,
    };
    unsafe {
        let subkey = w!(r"Software\Microsoft\Windows\CurrentVersion\Notifications\QuietHours");
        let mut hkey = windows::Win32::System::Registry::HKEY::default();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            subkey,
            Some(0),
            KEY_READ | KEY_WRITE,
            &mut hkey,
        )
        .is_ok()
        {
            let val_name = w!("QuietHoursServiceState");
            let mut data_type = REG_DWORD;
            let mut val: u32 = 0;
            let mut val_len = std::mem::size_of::<u32>() as u32;
            let _ = RegQueryValueExW(
                hkey,
                val_name,
                None,
                Some(&mut data_type),
                Some(&mut val as *mut u32 as *mut u8),
                Some(&mut val_len),
            );
            let new_val: u32 = if val == 0 { 1 } else { 0 };
            let val_bytes = new_val.to_le_bytes();
            let _ = RegSetValueExW(
                hkey,
                val_name,
                Some(0),
                REG_DWORD,
                Some(&val_bytes),
            );
            let _ = RegCloseKey(hkey);
            return new_val != 0;
        }
        false
    }
}

#[derive(serde::Serialize)]
struct BatteryInfo {
    percent: u8,
    ac_online: bool,
    status_text: String,
}

#[repr(C)]
#[allow(non_snake_case)]
struct SYSTEM_POWER_STATUS {
    ACLineStatus: u8,
    BatteryFlag: u8,
    BatteryLifePercent: u8,
    SystemStatusFlag: u8,
    BatteryLifeTime: u32,
    BatteryFullLifeTime: u32,
}

unsafe extern "system" {
    fn GetSystemPowerStatus(lpSystemPowerStatus: *mut SYSTEM_POWER_STATUS) -> i32;
}

#[tauri::command]
fn get_battery_info() -> BatteryInfo {
    unsafe {
        let mut sps = std::mem::zeroed::<SYSTEM_POWER_STATUS>();
        if GetSystemPowerStatus(&mut sps) != 0 {
            let ac_online = sps.ACLineStatus == 1;
            let percent = if sps.BatteryLifePercent > 100 { 100 } else { sps.BatteryLifePercent };
            let status_text = if ac_online {
                format!("{}% Plugged in", percent)
            } else {
                format!("{}% Battery", percent)
            };
            BatteryInfo {
                percent,
                ac_online,
                status_text,
            }
        } else {
            BatteryInfo {
                percent: 100,
                ac_online: true,
                status_text: "100% Plugged in".to_string(),
            }
        }
    }
}

#[tauri::command]
fn get_power_mode() -> String {
    if let Ok(output) = Command::new("powercfg")
        .creation_flags(CREATE_NO_WINDOW)
        .arg("/getactivescheme")
        .output()
    {
        let text = String::from_utf8_lossy(&output.stdout).to_lowercase();
        if text.contains("saver") || text.contains("battery") || text.contains("a1841308") {
            return "Battery".to_string();
        } else if text.contains("balanced") || text.contains("381b4222") {
            return "Balanced".to_string();
        } else {
            return "Performance".to_string();
        }
    }
    "Balanced".to_string()
}

#[tauri::command]
fn set_power_mode(mode: String) -> String {
    let guid = match mode.to_lowercase().as_str() {
        "battery" | "saver" => "a1841308-3541-4fab-bc81-f71556f20b4a",
        "balanced" => "381b4222-f694-41f0-9685-ff5bb260df2e",
        _ => "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c",
    };
    let _ = Command::new("powercfg")
        .creation_flags(CREATE_NO_WINDOW)
        .args(&["/setactive", guid])
        .output();
    get_power_mode()
}

#[tauri::command]
fn get_wifi_state() -> bool {
    if let Ok(output) = Command::new("netsh")
        .creation_flags(CREATE_NO_WINDOW)
        .args(&["interface", "show", "interface"])
        .output()
    {
        let text = String::from_utf8_lossy(&output.stdout);
        for line in text.lines() {
            if line.contains("Wi-Fi") {
                return line.contains("Connected");
            }
        }
    }
    false
}

#[tauri::command]
fn open_network_settings() {
    let _ = Command::new("explorer")
        .arg("ms-availablenetworks:")
        .spawn();
}

#[tauri::command]
fn get_bluetooth_state() -> bool {
    if let Ok(output) = Command::new("sc")
        .creation_flags(CREATE_NO_WINDOW)
        .args(&["query", "bthserv"])
        .output()
    {
        let text = String::from_utf8_lossy(&output.stdout);
        return text.contains("RUNNING");
    }
    true
}

#[tauri::command]
fn open_bluetooth_settings() {
    let _ = Command::new("explorer")
        .arg("ms-settings:bluetooth")
        .spawn();
}

fn format_age(elapsed: Duration) -> String {
    let secs = elapsed.as_secs();
    if secs < 60 {
        "Just now".into()
    } else if secs < 3600 {
        format!("{}m ago", secs / 60)
    } else if secs < 86400 {
        format!("{}h ago", secs / 3600)
    } else {
        format!("{}d ago", secs / 86400)
    }
}



// 2. Clipboard Commands
#[tauri::command]
fn get_clipboard_history(state: tauri::State<AppState>) -> Vec<ClipItem> {
    if let Ok(mut cb) = arboard::Clipboard::new() {
        if let Ok(text) = cb.get_text() {
            let trimmed = text.trim();
            if !trimmed.is_empty() {
                let mut last = state.last_clip_text.lock().unwrap();
                if *last != trimmed {
                    *last = trimmed.to_string();
                    let mut id_lock = state.next_clip_id.lock().unwrap();
                    let id = *id_lock;
                    *id_lock += 1;

                    let mut clips = state.clips.lock().unwrap();
                    clips.insert(
                        0,
                        ClipItem {
                            id,
                            text: trimmed.to_string(),
                            time_ago: "Just now".into(),
                            captured_at: Instant::now(),
                        },
                    );
                    if clips.len() > MAX_CLIPS {
                        clips.truncate(MAX_CLIPS);
                    }
                }
            }
        }
    }
    let now = Instant::now();
    state
        .clips
        .lock()
        .unwrap()
        .iter()
        .map(|clip| ClipItem {
            id: clip.id,
            text: clip.text.clone(),
            time_ago: format_age(now.duration_since(clip.captured_at)),
            captured_at: clip.captured_at,
        })
        .collect()
}

#[tauri::command]
fn copy_clip_to_system(text: String, state: tauri::State<AppState>) -> bool {
    if let Ok(mut cb) = arboard::Clipboard::new() {
        if cb.set_text(&text).is_ok() {
            *state.last_clip_text.lock().unwrap() = text;
            return true;
        }
    }
    false
}

#[tauri::command]
fn clear_clipboard_history(state: tauri::State<AppState>) {
    state.clips.lock().unwrap().clear();
}

// 3. Dropzone / File Shelf Commands
#[tauri::command]
fn add_stashed_file(path: String, state: tauri::State<AppState>) -> Vec<StashedFile> {
    push_stashed_file(&state, path);
    state.stashed_files.lock().unwrap().clone()
}

#[tauri::command]
fn get_stashed_files(state: tauri::State<AppState>) -> Vec<StashedFile> {
    state.stashed_files.lock().unwrap().clone()
}

#[tauri::command]
fn open_stashed_file(path: String) -> bool {
    open::that(path).is_ok()
}

#[tauri::command]
fn clear_stashed_files(state: tauri::State<AppState>) {
    state.stashed_files.lock().unwrap().clear();
}

// 4. System Diagnostics / Hardware HUD
#[tauri::command]
fn get_system_stats(state: tauri::State<AppState>) -> SystemStats {
    let mut sys = state.sys.lock().unwrap();
    sys.refresh_cpu_usage();
    sys.refresh_memory();

    let (down_total, up_total) = {
        let mut net = state.networks.lock().unwrap();
        net.refresh(false);
        let mut down = 0u64;
        let mut up = 0u64;
        for (_name, data) in net.iter() {
            down += data.received();
            up += data.transmitted();
        }
        (down, up)
    };

    // Convert the cumulative byte counters into a rate over the sample window.
    let now = Instant::now();
    let mut last = state.last_net_sample.lock().unwrap();
    let (down_kb, up_kb) = match last.as_ref() {
        Some(prev) => {
            let secs = now.duration_since(prev.instant).as_secs_f64().max(0.2);
            (
                ((down_total.saturating_sub(prev.down) as f64 / 1024.0) / secs).round() as u64,
                ((up_total.saturating_sub(prev.up) as f64 / 1024.0) / secs).round() as u64,
            )
        }
        None => (0, 0),
    };
    *last = Some(NetSample {
        instant: now,
        down: down_total,
        up: up_total,
    });
    drop(last);

    let cpu = sys.global_cpu_usage() as u32;
    let used_mem = sys.used_memory();
    let total_mem = sys.total_memory();
    let ram_pct = if total_mem > 0 {
        ((used_mem as f64 / total_mem as f64) * 100.0) as u32
    } else {
        0
    };
    let free_gb = (total_mem.saturating_sub(used_mem) as f32) / (1024.0 * 1024.0 * 1024.0);

    SystemStats {
        cpu_usage: cpu,
        ram_usage: ram_pct,
        ram_free_gb: (free_gb * 10.0).round() / 10.0,
        net_down_kb: down_kb,
        net_up_kb: up_kb,
    }
}

fn toggle_desktop_impl() -> bool {
    init_com();
    unsafe {
        CoCreateInstance::<_, IShellDispatch4>(&Shell, None, CLSCTX_ALL)
            .and_then(|shell| shell.ToggleDesktop())
            .is_ok()
    }
}



// 5. Quick Launch Deck
#[tauri::command]
fn launch_app(target: String) -> bool {
    if target.eq_ignore_ascii_case("shell:desktop") {
        return toggle_desktop_impl();
    }
    open::that(&target).is_ok()
}

#[tauri::command]
fn toggle_desktop() -> bool {
    toggle_desktop_impl()
}

// 6. Audio & Bluetooth Device Queries
/// Lists active Windows playback endpoints via Core Audio (faster and render-only vs PnP).
#[tauri::command]
fn get_audio_devices() -> Vec<AudioDevice> {
    init_com();
    unsafe {
        let Ok(enumerator) =
            CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL)
        else {
            return Vec::new();
        };

        let active_id = enumerator
            .GetDefaultAudioEndpoint(eRender, eMultimedia)
            .ok()
            .and_then(|dev| dev.GetId().ok())
            .map(|pw| {
                let s = pw.to_string().unwrap_or_default();
                CoTaskMemFree(Some(pw.as_ptr() as *const _));
                s
            })
            .unwrap_or_default();

        let Ok(collection) = enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) else {
            return Vec::new();
        };
        let count = collection.GetCount().unwrap_or(0);
        let mut devices = Vec::with_capacity(count as usize);

        for i in 0..count {
            let Ok(dev) = collection.Item(i) else { continue };
            let Ok(id_pw) = dev.GetId() else { continue };
            let id = id_pw.to_string().unwrap_or_default();
            CoTaskMemFree(Some(id_pw.as_ptr() as *const _));

            let name = dev
                .OpenPropertyStore(STGM_READ)
                .ok()
                .and_then(|store| {
                    let mut prop = store.GetValue(&PKEY_Device_FriendlyName).ok()?;
                    let text = if prop.Anonymous.Anonymous.vt == VT_LPWSTR {
                        prop.Anonymous.Anonymous.Anonymous.pwszVal.to_string().ok()
                    } else {
                        None
                    };
                    let _ = PropVariantClear(&mut prop);
                    text
                })
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "Audio Output".into());

            devices.push(AudioDevice {
                is_active: !active_id.is_empty() && id.eq_ignore_ascii_case(&active_id),
                id,
                name,
            });
        }

        devices.sort_by(|a, b| b.is_active.cmp(&a.is_active).then_with(|| a.name.cmp(&b.name)));
        devices
    }
}

/// Switches the Windows default playback device using undocumented IPolicyConfig COM vtable slot 13.
#[tauri::command]
fn set_audio_device(id: String) -> bool {
    init_com();
    unsafe {
        let Ok(unknown) = CoCreateInstance::<_, windows::core::IUnknown>(
            &CLSID_POLICY_CONFIG,
            None,
            CLSCTX_ALL,
        ) else {
            return false;
        };
        let mut raw = std::ptr::null_mut();
        if unknown.query(&IID_POLICY_CONFIG, &mut raw).is_err() || raw.is_null() {
            return false;
        }
        let policy = ComPtr(raw);
        let vtbl = *(policy.0 as *const *const *const std::ffi::c_void);
        let set_default: unsafe extern "system" fn(*mut std::ffi::c_void, PCWSTR, u32) -> HRESULT =
            std::mem::transmute(*vtbl.add(13));
        let wide = HSTRING::from(id.as_str());
        let pcw = PCWSTR::from_raw(wide.as_ptr());

        // Switch across console (0), multimedia (1), and communications (2) roles together.
        (0..3u32).all(|role| set_default(policy.0, pcw, role).is_ok())
    }
}



#[tauri::command]
fn get_bluetooth_devices(state: tauri::State<AppState>) -> String {
    state
        .send_daemon_cmd("get_bluetooth_devices")
        .unwrap_or_else(|| "[]".into())
}

// 8. Island Window Geometry
fn place_island(window: &tauri::WebviewWindow) {
    let monitor = window
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| window.primary_monitor().ok().flatten());

    let Some(monitor) = monitor else {
        return;
    };

    let scale = monitor.scale_factor();
    let screen_size = monitor.size();
    let screen_pos = monitor.position();

    let win_w = (CARD.0 * scale).round() as u32;
    let win_h = (CARD.1 * scale).round() as u32;
    let x = screen_pos.x + ((screen_size.width as i64 - win_w as i64) / 2) as i32;
    let y = screen_pos.y;

    let _ = window.set_size(tauri::Size::Physical(tauri::PhysicalSize {
        width: win_w,
        height: win_h,
    }));
    let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition { x, y }));
}

#[tauri::command]
fn island_state(state: tauri::State<AppState>) -> bool {
    state.expanded.load(Ordering::Relaxed)
}

/// Idempotent open request from the UI. The hover monitor owns collapsing, so a
/// duplicate open must not flip the shared state back to closed.
#[tauri::command]
fn expand_island(app: tauri::AppHandle, state: tauri::State<AppState>) -> bool {
    state.expanded.store(true, Ordering::Relaxed);
    let _ = app.emit("island-expanded", true);
    true
}

#[tauri::command]
fn set_toast_active(active: bool, state: tauri::State<AppState>) {
    state.toast_active.store(active, Ordering::Relaxed);
}

#[tauri::command]
fn trigger_test_toast(app: tauri::AppHandle) {
    let payload = IslandNotification {
        id: format!("test-{}", Instant::now().elapsed().as_millis()),
        title: "Dynamic Island".into(),
        body: "All systems nominal · Notifications active".into(),
        app_name: "System".into(),
        icon: "bell".into(),
        timestamp_ms: std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0),
    };
    let _ = app.emit("island-notification", &payload);
}

#[tauri::command]
fn set_lyrics_island_active(active: bool, state: tauri::State<AppState>) {
    state.lyrics_active.store(active, Ordering::Relaxed);
}

/// Name of the app whose "keep notch active?" prompt is open, if any.
#[tauri::command]
fn get_pending_fullscreen_prompt(state: tauri::State<AppState>) -> Option<String> {
    state
        .fullscreen_prompt
        .lock()
        .unwrap()
        .as_ref()
        .map(|prompt| prompt.name.clone())
}

/// Records the user's answer for the app in the open prompt and applies it now.
#[tauri::command]
fn answer_fullscreen_prompt(
    allow: bool,
    app: tauri::AppHandle,
    state: tauri::State<AppState>,
) -> bool {
    let Some(prompt) = state.fullscreen_prompt.lock().unwrap().take() else {
        return allow;
    };
    *state.prompt_until.lock().unwrap() = None;

    let decisions = {
        let mut decisions = state.fullscreen_decisions.lock().unwrap();
        decisions.insert(prompt.key, allow);
        decisions.clone()
    };
    if let Some(path) = state.decisions_path.lock().unwrap().clone() {
        save_fullscreen_decisions(&path, &decisions);
    }

    let _ = app.emit("fullscreen-prompt-close", ());
    allow
}

/// Closes the prompt without remembering an answer (notch stays off this session).
#[tauri::command]
fn dismiss_fullscreen_prompt(app: tauri::AppHandle, state: tauri::State<AppState>) {
    close_fullscreen_prompt(&state, &app);
}

/// Clears every remembered fullscreen-app answer so the prompts come back.
#[tauri::command]
fn forget_fullscreen_apps(app: tauri::AppHandle, state: tauri::State<AppState>) {
    let decisions = {
        let mut decisions = state.fullscreen_decisions.lock().unwrap();
        decisions.clear();
        HashMap::new()
    };
    state.fullscreen_asked.lock().unwrap().clear();
    if let Some(path) = state.decisions_path.lock().unwrap().clone() {
        save_fullscreen_decisions(&path, &decisions);
    }
    close_fullscreen_prompt(&state, &app);
}

/// True when the OS cursor sits on the part of the window that is drawn:
/// the visible pill with generous hover margins while resting, the whole card while open.
fn cursor_on_island(hwnd: windows::Win32::Foundation::HWND, expanded: bool, toast_active: bool, lyrics_active: bool) -> bool {
    let mut rect = RECT::default();
    if unsafe { GetWindowRect(hwnd, &mut rect) }.is_err() {
        return false;
    }
    let mut point = POINT::default();
    if unsafe { GetCursorPos(&mut point) }.is_err() {
        return false;
    }
    let (x, y) = (point.x, point.y);
    let win_w = (rect.right - rect.left).max(1);
    let scale = (win_w as f64 / CARD.0).max(0.5);

    if expanded {
        let card_h = (CARD_HOVER_HEIGHT * scale) as i32;
        return x >= rect.left
            && x < rect.right
            && y >= rect.top
            && y < rect.top + card_h;
    }

    if toast_active {
        let hover_w = ((340.0 + 24.0) * scale) as i32;
        let hover_h = ((34.0 + 10.0) * scale) as i32;
        let left = rect.left + (win_w - hover_w) / 2;
        return x >= left && x < left + hover_w && y >= rect.top && y < rect.top + hover_h;
    }

    if lyrics_active {
        let hover_w = ((380.0 + 24.0) * scale) as i32;
        let hover_h = ((36.0 + 10.0) * scale) as i32;
        let left = rect.left + (win_w - hover_w) / 2;
        return x >= left && x < left + hover_w && y >= rect.top && y < rect.top + hover_h;
    }

    // Resting: generous hover area around the visible pill so any natural mouse movement
    // to the top notch triggers card expansion smoothly.
    let hover_w = ((PILL_VISIBLE.0 + 44.0) * scale) as i32;
    let hover_h = (PILL_HOVER_HEIGHT * scale).max(1.0) as i32;
    let left = rect.left + (win_w - hover_w) / 2;
    x >= left && x < left + hover_w && y >= rect.top && y < rect.top + hover_h
}

/// True when the pointer is deliberately over the fullscreen prompt bar, the
/// only region that may receive clicks while a game is running.
fn cursor_on_prompt(hwnd: HWND) -> bool {
    let mut rect = RECT::default();
    if unsafe { GetWindowRect(hwnd, &mut rect) }.is_err() {
        return false;
    }
    let mut point = POINT::default();
    if unsafe { GetCursorPos(&mut point) }.is_err() {
        return false;
    }
    let win_w = (rect.right - rect.left).max(1);
    let scale = (win_w as f64 / CARD.0).max(0.5);
    let width = (PROMPT_BAR.0 * scale) as i32;
    let height = (PROMPT_BAR.1 * scale) as i32;
    let left = rect.left + (win_w - width) / 2;
    point.x >= left && point.x < left + width && point.y >= rect.top && point.y < rect.top + height
}

/// Identifies the window behind the prompt: the exe path gives a stable identity,
/// the window title gives a readable label ("StateOfDecay2", not
/// "StateOfDecay2-Win64-Shipping").
fn describe_window(hwnd: HWND) -> ForegroundApp {
    unsafe {
        let mut title = [0u16; 256];
        let title_len = GetWindowTextW(hwnd, &mut title).max(0) as usize;
        let title = String::from_utf16_lossy(&title[..title_len.min(256)]);
        let title = title.trim();

        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));

        if pid != 0 {
            if let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                let mut buf = [0u16; 1024];
                let mut len = buf.len() as u32;
                let resolved = QueryFullProcessImageNameW(
                    handle,
                    PROCESS_NAME_WIN32,
                    PWSTR(buf.as_mut_ptr()),
                    &mut len,
                )
                .is_ok()
                    && len > 0;
                let _ = CloseHandle(handle);
                if resolved {
                    let path = String::from_utf16_lossy(&buf[..len as usize]);
                    let stem = Path::new(&path)
                        .file_stem()
                        .map(|stem| stem.to_string_lossy().to_string())
                        .filter(|stem| !stem.is_empty());
                    let name = if !title.is_empty() && title.chars().count() <= 48 {
                        title.to_string()
                    } else {
                        stem.unwrap_or_else(|| "Fullscreen app".into())
                    };
                    return ForegroundApp {
                        key: path.to_lowercase(),
                        name,
                    };
                }
            }
        }

        // Protected / elevated processes can refuse the exe query; the title is
        // a usable identity as long as it is stable enough.
        let name = if title.is_empty() { "Fullscreen app" } else { title };
        ForegroundApp {
            key: format!("title:{}", name.to_lowercase()),
            name: name.to_string(),
        }
    }
}

/// Returns the app owning the foreground when it is running fullscreen.
///
/// Gamers aim at the top-centre of the screen, which is exactly where the notch
/// sits. Exclusive D3D games are reported by the shell; borderless/windowed
/// fullscreen games are detected by a caption-less foreground window covering
/// exactly one monitor.
fn fullscreen_foreground_app(own: HWND) -> Option<ForegroundApp> {
    unsafe {
        let shell_fullscreen = SHQueryUserNotificationState()
            .map(|state| {
                state == QUNS_RUNNING_D3D_FULL_SCREEN
                    || state == QUNS_BUSY
                    || state == QUNS_PRESENTATION_MODE
            })
            .unwrap_or(false);

        let foreground = GetForegroundWindow();
        if foreground.0.is_null() || foreground == own || !IsWindowVisible(foreground).as_bool() {
            return None;
        }

        // Ignore the desktop/shell: they are caption-less and can cover the screen.
        let mut class_buf = [0u16; 128];
        let class_len = GetClassNameW(foreground, &mut class_buf);
        if class_len > 0 {
            let class = String::from_utf16_lossy(&class_buf[..class_len as usize]);
            if matches!(
                class.as_str(),
                "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd" | "TaskListThumbnailWnd"
            ) {
                return None;
            }
        }

        if !shell_fullscreen {
            // A maximized desktop window keeps its caption/thick frame; fullscreen
            // games and video players drop both.
            let style = GetWindowLongW(foreground, GWL_STYLE) as u32;
            if style & (WS_CAPTION.0 | WS_THICKFRAME.0) != 0 {
                return None;
            }

            let monitor = MonitorFromWindow(foreground, MONITOR_DEFAULTTONEAREST);
            if monitor.0.is_null() {
                return None;
            }
            let mut info = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            if !GetMonitorInfoW(monitor, &mut info).as_bool() {
                return None;
            }
            let mut rect = RECT::default();
            if GetWindowRect(foreground, &mut rect).is_err() {
                return None;
            }
            let screen = info.rcMonitor;
            const TOLERANCE: i32 = 2;
            let covers_monitor = (rect.left - screen.left).abs() <= TOLERANCE
                && (rect.top - screen.top).abs() <= TOLERANCE
                && (rect.right - screen.right).abs() <= TOLERANCE
                && (rect.bottom - screen.bottom).abs() <= TOLERANCE;
            if !covers_monitor {
                return None;
            }
        }

        Some(describe_window(foreground))
    }
}

fn load_fullscreen_decisions(path: &Path) -> HashMap<String, bool> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn save_fullscreen_decisions(path: &Path, decisions: &HashMap<String, bool>) {
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(text) = serde_json::to_string_pretty(decisions) {
        let _ = std::fs::write(path, text);
    }
}

fn is_browser_app(app: &ForegroundApp) -> bool {
    let exe = app.key.rsplit(['\\', '/']).next().unwrap_or(&app.key);
    matches!(
        exe,
        "arc.exe"
            | "brave.exe"
            | "chrome.exe"
            | "firefox.exe"
            | "msedge.exe"
            | "opera.exe"
            | "vivaldi.exe"
            | "zen.exe"
    )
}

fn close_fullscreen_prompt(state: &AppState, app: &tauri::AppHandle) {
    let was_open = state.fullscreen_prompt.lock().unwrap().take().is_some();
    *state.prompt_until.lock().unwrap() = None;
    if was_open {
        let _ = app.emit("fullscreen-prompt-close", ());
    }
}

/// Decides whether the island must stay inert, and asks about apps it has not
/// seen before (once per session). Returns the effective gaming state.
fn refresh_gaming_state(state: &AppState, app: &tauri::AppHandle, hwnd: HWND) -> bool {
    // An unanswered prompt defaults to "notch off" and is remembered for the session.
    let expired = {
        let mut until = state.prompt_until.lock().unwrap();
        match *until {
            Some(deadline) if Instant::now() >= deadline => {
                *until = None;
                true
            }
            _ => false,
        }
    };
    if expired {
        close_fullscreen_prompt(state, app);
    }

    if state.gaming_forced.load(Ordering::Relaxed) {
        close_fullscreen_prompt(state, app);
        return true;
    }

    let foreground = fullscreen_foreground_app(hwnd);
    if let Some(foreground) = foreground.as_ref().filter(|app| is_browser_app(app)) {
        // Browser fullscreen is commonly just F11/YouTube, not a game. Leave
        // hover available by default; retain an explicit saved per-app choice.
        let decision = state
            .fullscreen_decisions
            .lock()
            .unwrap()
            .get(&foreground.key)
            .copied();
        *state.active_fullscreen_app.lock().unwrap() = None;
        close_fullscreen_prompt(state, app);
        return decision == Some(false);
    }
    let foreground = match foreground {
        Some(foreground) => {
            *state.active_fullscreen_app.lock().unwrap() = Some(foreground.clone());
            foreground
        }
        None => {
            // Clicking the prompt or the island can make the island foreground.
            // Do not mistake that temporary focus change for the game exiting:
            // keep using the last fullscreen app's explicit choice. This avoids
            // turning click-through off for a few hundred ms and trapping clicks.
            if unsafe { GetForegroundWindow() } == hwnd {
                if let Some(last_app) = state.active_fullscreen_app.lock().unwrap().clone() {
                    let decision = state
                        .fullscreen_decisions
                        .lock()
                        .unwrap()
                        .get(&last_app.key)
                        .copied();
                    return match decision {
                        Some(allow) => !allow,
                        // No answer means the safe default: keep the notch
                        // click-through, even if the prompt already timed out.
                        None => true,
                    };
                }
            }

            // Keep a currently visible question through transient focus changes,
            // but discard the active-app latch once another window owns focus.
            *state.active_fullscreen_app.lock().unwrap() = None;
            if state.fullscreen_prompt.lock().unwrap().is_some() {
                return true;
            }
            return false;
        }
    };

    let decision = state
        .fullscreen_decisions
        .lock()
        .unwrap()
        .get(&foreground.key)
        .copied();

    match decision {
        Some(allow) => {
            close_fullscreen_prompt(state, app);
            !allow
        }
        None => {
            let prompt_open = state
                .fullscreen_prompt
                .lock()
                .unwrap()
                .as_ref()
                .map(|prompt| prompt.key == foreground.key)
                .unwrap_or(false);

            if !prompt_open {
                // `insert` returns false when this app was already asked about.
                let first_ask = state
                    .fullscreen_asked
                    .lock()
                    .unwrap()
                    .insert(foreground.key.clone());
                if first_ask {
                    *state.fullscreen_prompt.lock().unwrap() = Some(foreground.clone());
                    *state.prompt_until.lock().unwrap() = Some(Instant::now() + PROMPT_TIMEOUT);
                    let _ = app.emit(
                        "fullscreen-prompt",
                        serde_json::json!({ "app": foreground.name }),
                    );
                }
            }
            true
        }
    }
}

fn set_click_through(hwnd: windows::Win32::Foundation::HWND, click_through: bool) {
    unsafe {
        let cur = GetWindowLongW(hwnd, GWL_EXSTYLE);
        let flag = WS_EX_TRANSPARENT.0 as i32;
        let next = if click_through {
            cur | flag
        } else {
            cur & !flag
        };
        if cur != next {
            SetWindowLongW(hwnd, GWL_EXSTYLE, next);
        }
    }
}

/// Opens the card when the pointer rests on the pill and closes it when the
/// pointer leaves, while keeping the window click-through the rest of the time
/// so it never swallows clicks meant for the app underneath.
/// UI updates are sent through Tauri events; never synchronously eval the
/// WebView from this worker thread, which can stall the WebView message loop.
fn spawn_hover_monitor(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        let mut expanded_at = Instant::now();
        let mut click_through: Option<bool> = None;
        let mut gaming = false;
        let mut gaming_prev = false;
        let mut gaming_checked_at = Instant::now();

        loop {
            std::thread::sleep(Duration::from_millis(60));
            let Some(window) = app.get_webview_window("main") else {
                continue;
            };
            let Ok(hwnd) = window.hwnd() else {
                continue;
            };

            // Fullscreen games are polled less often than the hover area; the
            // shell query is cheap but pointless at 16 Hz.
            if gaming_checked_at.elapsed() >= Duration::from_millis(400) {
                gaming = refresh_gaming_state(&window.state::<AppState>(), &app, hwnd);
                gaming_checked_at = Instant::now();
            }

            let state = window.state::<AppState>();
            let pinned = state.pinned.load(Ordering::Relaxed);
            let toast_active = state.toast_active.load(Ordering::Relaxed);
            let lyrics_active = state.lyrics_active.load(Ordering::Relaxed);
            // The shared flag is the single source of truth: the UI can request an
            // open, but only this loop closes it, so a stale local copy can never
            // leave the card hanging over a fullscreen game.
            let is_open = state.expanded.load(Ordering::Relaxed);

            // While a game is fullscreen the island is inert: no hover expansion,
            // no click capture. The only interactive zone is the one-time
            // "keep the notch active?" prompt, and only once the pointer is
            // deliberately over it so stray clicks still reach the game.
            if gaming {
                // Force-collapse on entering gaming as well, so a webview that was
                // left expanded by a stale event is retracted no matter what.
                if is_open || !gaming_prev {
                    expanded_at = Instant::now();
                    state.expanded.store(false, Ordering::Relaxed);
                    let _ = app.emit("island-expanded", false);
                }
                gaming_prev = true;
                let prompt_open = state.fullscreen_prompt.lock().unwrap().is_some();
                let want_click_through = !(prompt_open && cursor_on_prompt(hwnd));
                if click_through != Some(want_click_through) {
                    set_click_through(hwnd, want_click_through);
                    click_through = Some(want_click_through);
                }
                continue;
            }
            gaming_prev = false;

            let hovered = cursor_on_island(hwnd, is_open, toast_active, lyrics_active) || pinned;
            let want_click_through = !hovered;

            if click_through != Some(want_click_through) {
                set_click_through(hwnd, want_click_through);
                click_through = Some(want_click_through);
            }

            if hovered && !is_open {
                if !toast_active {
                    expanded_at = Instant::now();
                    state.expanded.store(true, Ordering::Relaxed);
                    let _ = app.emit("island-expanded", true);
                }
            } else if !hovered && is_open && expanded_at.elapsed() > Duration::from_millis(250) {
                state.expanded.store(false, Ordering::Relaxed);
                let _ = app.emit("island-expanded", false);
            }
        }
    });
}

fn spawn_notification_monitor(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        init_com();
        let rt = match tokio::runtime::Builder::new_current_thread().enable_all().build() {
            Ok(rt) => rt,
            Err(_) => return,
        };

        rt.block_on(async move {
            let mut seen_toast_ids = std::collections::HashSet::new();
            if let Ok(listener) = windows::UI::Notifications::Management::UserNotificationListener::Current() {
                if let Ok(access_op) = listener.RequestAccessAsync() {
                    if let Ok(access) = access_op.await {
                        if access == windows::UI::Notifications::Management::UserNotificationListenerAccessStatus::Allowed {
                            if let Ok(notifs_op) = listener.GetNotificationsAsync(windows::UI::Notifications::NotificationKinds::Toast) {
                                if let Ok(notifs) = notifs_op.await {
                                    for n in notifs {
                                        if let Ok(id) = n.Id() {
                                            seen_toast_ids.insert(id);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            let mut last_ac: Option<u8> = None;
            let mut last_battery_low = false;
            let mut last_audio_name: Option<String> = None;

            unsafe {
                if let Ok(enumerator) = CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL) {
                    if let Ok(dev) = enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia) {
                        if let Ok(store) = dev.OpenPropertyStore(STGM_READ) {
                            let mut prop = store.GetValue(&PKEY_Device_FriendlyName).unwrap_or_default();
                            if prop.Anonymous.Anonymous.vt == VT_LPWSTR {
                                last_audio_name = prop.Anonymous.Anonymous.Anonymous.pwszVal.to_string().ok();
                            }
                            let _ = PropVariantClear(&mut prop);
                        }
                    }
                }
            }

            let mut interval = tokio::time::interval(Duration::from_millis(1000));
            loop {
                interval.tick().await;

                // 1. Windows Toasts
                if let Ok(listener) = windows::UI::Notifications::Management::UserNotificationListener::Current() {
                    if let Ok(notifs_op) = listener.GetNotificationsAsync(windows::UI::Notifications::NotificationKinds::Toast) {
                        if let Ok(notifs) = notifs_op.await {
                            for n in notifs {
                                let Ok(id) = n.Id() else { continue };
                                if seen_toast_ids.contains(&id) {
                                    continue;
                                }
                                seen_toast_ids.insert(id);

                                let app_name = n.AppInfo().ok()
                                    .and_then(|a| a.DisplayInfo().ok())
                                    .and_then(|d| d.DisplayName().ok())
                                    .map(|h| h.to_string())
                                    .unwrap_or_else(|| "Windows".into());

                                let mut texts = Vec::new();
                                if let Ok(notif) = n.Notification() {
                                    if let Ok(vis) = notif.Visual() {
                                        if let Ok(binding) = vis.GetBinding(&windows::core::HSTRING::from("ToastGeneric")) {
                                            if let Ok(elems) = binding.GetTextElements() {
                                                for t in elems {
                                                    if let Ok(txt) = t.Text() {
                                                        let s = txt.to_string();
                                                        if !s.trim().is_empty() {
                                                            texts.push(s);
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }

                                if !texts.is_empty() {
                                    let title = texts[0].clone();
                                    let body = if texts.len() > 1 { texts[1..].join(" · ") } else { String::new() };
                                    let payload = IslandNotification {
                                        id: format!("win-toast-{}", id),
                                        title,
                                        body,
                                        app_name,
                                        icon: "bell".into(),
                                        timestamp_ms: std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0),
                                    };
                                    let _ = app.emit("island-notification", &payload);
                                }
                            }
                        }
                    }
                }

                // 2. Power & Battery Status
                use windows::Win32::System::Power::*;
                let mut pwr = SYSTEM_POWER_STATUS::default();
                if unsafe { GetSystemPowerStatus(&mut pwr) }.is_ok() {
                    let ac = pwr.ACLineStatus;
                    let pct = pwr.BatteryLifePercent;
                    if let Some(prev) = last_ac {
                        if prev == 0 && ac == 1 {
                            let body = if pct <= 100 { format!("Charging · {}%", pct) } else { "Power adapter connected".into() };
                            let payload = IslandNotification {
                                id: format!("power-on-{}", Instant::now().elapsed().as_millis()),
                                title: "⚡ Power Connected".into(),
                                body,
                                app_name: "Battery".into(),
                                icon: "batteryCharging".into(),
                                timestamp_ms: std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0),
                            };
                            let _ = app.emit("island-notification", &payload);
                        } else if prev == 1 && ac == 0 {
                            let body = if pct <= 100 { format!("{}% remaining", pct) } else { "Running on battery".into() };
                            let payload = IslandNotification {
                                id: format!("power-off-{}", Instant::now().elapsed().as_millis()),
                                title: "🔋 On Battery".into(),
                                body,
                                app_name: "Battery".into(),
                                icon: "battery".into(),
                                timestamp_ms: std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0),
                            };
                            let _ = app.emit("island-notification", &payload);
                        }
                    }
                    last_ac = Some(ac);

                    if pct <= 20 && !last_battery_low && ac == 0 {
                        last_battery_low = true;
                        let payload = IslandNotification {
                            id: format!("battery-low-{}", Instant::now().elapsed().as_millis()),
                            title: "🪫 Low Battery".into(),
                            body: format!("{}% remaining — plug in your PC", pct),
                            app_name: "Battery".into(),
                            icon: "batteryAlert".into(),
                            timestamp_ms: std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0),
                        };
                        let _ = app.emit("island-notification", &payload);
                    } else if pct > 25 {
                        last_battery_low = false;
                    }
                }

                // 3. Audio Device Changes
                unsafe {
                    if let Ok(enumerator) = CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL) {
                        if let Ok(dev) = enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia) {
                            if let Ok(store) = dev.OpenPropertyStore(STGM_READ) {
                                let mut prop = store.GetValue(&PKEY_Device_FriendlyName).unwrap_or_default();
                                let current = if prop.Anonymous.Anonymous.vt == VT_LPWSTR {
                                    prop.Anonymous.Anonymous.Anonymous.pwszVal.to_string().ok()
                                } else {
                                    None
                                };
                                let _ = PropVariantClear(&mut prop);

                                if let Some(curr) = current {
                                    if let Some(prev) = &last_audio_name {
                                        if !curr.eq_ignore_ascii_case(prev) {
                                            let payload = IslandNotification {
                                                id: format!("audio-switched-{}", Instant::now().elapsed().as_millis()),
                                                title: "🎧 Audio Switched".into(),
                                                body: curr.clone(),
                                                app_name: "Audio Output".into(),
                                                icon: "headphones".into(),
                                                timestamp_ms: std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0),
                                            };
                                            let _ = app.emit("island-notification", &payload);
                                        }
                                    }
                                    last_audio_name = Some(curr);
                                }
                            }
                        }
                    }
                }
            }
        });
    });
}

/// The tray icon is the only way to open the island without hovering it, and the
/// only discoverable way to quit (the window has no taskbar entry).
fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open island", true, None::<&str>)?;
    let gaming = CheckMenuItem::with_id(
        app,
        "gaming",
        "Gaming mode (block notch)",
        true,
        false,
        None::<&str>,
    )?;
    let forget_games =
        MenuItem::with_id(app, "forget-games", "Forget fullscreen app choices", true, None::<&str>)?;
    let desktop = MenuItem::with_id(app, "desktop", "Toggle desktop", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &gaming, &forget_games, &desktop, &quit])?;

    let gaming_item = gaming.clone();

    let mut builder = TrayIconBuilder::with_id("island-tray")
        .tooltip("Dynamic Island")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "quit" => app.exit(0),
            "open" => toggle_pinned(app),
            "gaming" => {
                if let Some(state) = app.try_state::<AppState>() {
                    let next = !state.gaming_forced.load(Ordering::Relaxed);
                    state.gaming_forced.store(next, Ordering::Relaxed);
                    let _ = gaming_item.set_checked(next);
                }
            }
            "forget-games" => {
                if let Some(state) = app.try_state::<AppState>() {
                    state.fullscreen_decisions.lock().unwrap().clear();
                    state.fullscreen_asked.lock().unwrap().clear();
                    if let Some(path) = state.decisions_path.lock().unwrap().clone() {
                        save_fullscreen_decisions(&path, &HashMap::new());
                    }
                    close_fullscreen_prompt(&state, app);
                }
            }
            "desktop" => {
                toggle_desktop_impl();
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_pinned(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

fn toggle_pinned(app: &tauri::AppHandle) {
    if let Some(state) = app.try_state::<AppState>() {
        let pinned = !state.pinned.load(Ordering::Relaxed);
        state.pinned.store(pinned, Ordering::Relaxed);
    }
}



#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut sys = System::new().expect("failed to init system");
    sys.refresh_all();
    let networks = Networks::new_with_refreshed_list().expect("failed to init networks");

    tauri::Builder::default()
        .manage(AppState {
            clips: Mutex::new(Vec::new()),
            next_clip_id: Mutex::new(1),
            last_clip_text: Mutex::new(String::new()),
            stashed_files: Mutex::new(Vec::new()),
            sys: Mutex::new(sys),
            networks: Mutex::new(networks),
            daemon: Mutex::new(None),
            daemon_script: Mutex::new(None),
            daemon_retry_after: Mutex::new(None),
            last_media: Mutex::new(None),
            last_net_sample: Mutex::new(None),
            expanded: AtomicBool::new(false),
            pinned: AtomicBool::new(false),
            toast_active: AtomicBool::new(false),
            lyrics_active: AtomicBool::new(false),
            gaming_forced: AtomicBool::new(false),
            fullscreen_decisions: Mutex::new(HashMap::new()),
            fullscreen_asked: Mutex::new(HashSet::new()),
            fullscreen_prompt: Mutex::new(None),
            active_fullscreen_app: Mutex::new(None),
            prompt_until: Mutex::new(None),
            decisions_path: Mutex::new(None),
        })
        .setup(|app| {
            // Prefer the daemon script shipped next to the executable (bundled resource).
            if let Ok(dir) = app.path().resource_dir() {
                let bundled = dir.join("media_daemon.py");
                if bundled.exists() {
                    let state = app.state::<AppState>();
                    *state.daemon_script.lock().unwrap() = Some(bundled);
                }
            }

            // Remember which fullscreen apps the user allowed the notch in.
            if let Ok(dir) = app.path().app_config_dir() {
                let path = dir.join("fullscreen_apps.json");
                let decisions = load_fullscreen_decisions(&path);
                let state = app.state::<AppState>();
                *state.decisions_path.lock().unwrap() = Some(path);
                *state.fullscreen_decisions.lock().unwrap() = decisions;
            }

            if let Some(window) = app.get_webview_window("main") {
                place_island(&window);
                let _ = window.set_ignore_cursor_events(true);
            }
            spawn_hover_monitor(app.handle().clone());
            spawn_notification_monitor(app.handle().clone());
            spawn_mic_hotkey_monitor(app.handle().clone());
            build_tray(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Files dropped anywhere on the island go straight to the shelf.
            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                let state = window.state::<AppState>();
                for path in paths {
                    push_stashed_file(&state, path.to_string_lossy().to_string());
                }
                let _ = window.emit("shelf-updated", ());
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_media_state,
            media_play_pause,
            media_next,
            media_previous,
            media_seek,
            get_volume,
            set_volume,
            get_clipboard_history,
            copy_clip_to_system,
            clear_clipboard_history,
            add_stashed_file,
            get_stashed_files,
            open_stashed_file,
            clear_stashed_files,
            get_system_stats,
            launch_app,
            toggle_desktop,
            get_audio_devices,
            set_audio_device,
            get_bluetooth_devices,
            island_state,
            expand_island,
            set_toast_active,
            set_lyrics_island_active,
            get_pending_fullscreen_prompt,
            answer_fullscreen_prompt,
            dismiss_fullscreen_prompt,
            forget_fullscreen_apps,
            trigger_test_toast,
            get_mic_mute,
            toggle_mic_mute,
            get_screen_brightness,
            set_screen_brightness,
            get_night_light,
            toggle_night_light,
            get_master_mute,
            toggle_master_mute,
            get_focus_assist,
            toggle_focus_assist,
            get_battery_info,
            get_power_mode,
            set_power_mode,
            get_wifi_state,
            open_network_settings,
            get_bluetooth_state,
            open_bluetooth_settings
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn browser_fullscreen_is_not_game_mode_by_default() {
        let browser = ForegroundApp {
            key: r"c:\program files\zen browser\zen.exe".into(),
            name: "YouTube".into(),
        };
        let game = ForegroundApp {
            key: r"c:\games\example\game.exe".into(),
            name: "Example Game".into(),
        };

        assert!(is_browser_app(&browser));
        assert!(!is_browser_app(&game));
    }

    #[test]
    fn formats_ages_and_sizes() {
        assert_eq!(format_age(Duration::from_secs(0)), "Just now");
        assert_eq!(format_age(Duration::from_secs(59)), "Just now");
        assert_eq!(format_age(Duration::from_secs(60)), "1m ago");
        assert_eq!(format_age(Duration::from_secs(3600)), "1h ago");
        assert_eq!(format_age(Duration::from_secs(86400)), "1d ago");

        assert_eq!(format_size(2048), "2 KB");
        assert_eq!(format_size(2 * 1024 * 1024), "2.0 MB");
    }

    #[test]
    fn core_audio_enumerates_and_reselects_active_endpoint() {
        let devices = get_audio_devices();
        assert!(!devices.is_empty(), "expected at least one active render endpoint");
        assert!(devices.iter().all(|d| !d.id.is_empty() && !d.name.is_empty()));
        if let Some(active) = devices.iter().find(|d| d.is_active) {
            assert!(set_audio_device(active.id.clone()));
        }
    }

    #[tokio::test]
    async fn test_user_notification_listener_api() {
        use windows::UI::Notifications::*;
        use windows::UI::Notifications::Management::*;
        let listener = UserNotificationListener::Current().expect("failed to get Current()");
        let access = listener.RequestAccessAsync().expect("request_access").await.expect("get access");
        println!("UserNotificationListener access: {:?}", access);
        if access == UserNotificationListenerAccessStatus::Allowed {
            if let Ok(notifs_op) = listener.GetNotificationsAsync(NotificationKinds::Toast) {
                if let Ok(notifs) = notifs_op.await {
                    println!("Existing toasts count: {}", notifs.Size().unwrap_or(0));
                    for n in notifs {
                        let id = n.Id().unwrap_or(0);
                        let app = n.AppInfo().ok().and_then(|a| a.DisplayInfo().ok()).and_then(|d| d.DisplayName().ok()).map(|h| h.to_string()).unwrap_or_default();
                        let mut texts = Vec::new();
                        if let Ok(notif) = n.Notification() {
                            if let Ok(vis) = notif.Visual() {
                                if let Ok(binding) = vis.GetBinding(&windows::core::HSTRING::from("ToastGeneric")) {
                                    if let Ok(elems) = binding.GetTextElements() {
                                        for t in elems {
                                            if let Ok(txt) = t.Text() {
                                                texts.push(txt.to_string());
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        println!("Toast #{} from App '{}': {:?}", id, app, texts);
                    }
                }
            }
        }
    }

    #[test]
    fn test_power_status() {
        use windows::Win32::System::Power::*;
        let mut status = SYSTEM_POWER_STATUS::default();
        let ok = unsafe { GetSystemPowerStatus(&mut status) };
        println!("GetSystemPowerStatus ok: {:?}, AC: {}, Battery%: {}", ok.is_ok(), status.ACLineStatus, status.BatteryLifePercent);
    }

    #[test]
    fn test_hardware_brightness_and_mic_apis() {
        let b = get_screen_brightness();
        println!("get_screen_brightness: {}", b);
        assert!(b <= 100);

        let mic_muted = get_mic_mute();
        println!("get_mic_mute: {}", mic_muted);

        let nl = get_night_light();
        println!("get_night_light: {}", nl);
    }
}
