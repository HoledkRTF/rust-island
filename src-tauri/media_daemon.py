import os
import sys
import json
import base64
import asyncio
import io
import time
import threading
import subprocess
import winreg
from datetime import datetime, timezone

import win32gui
import win32ui
import win32con
import pythoncom
from PIL import Image

try:
    import psutil
except ImportError:
    psutil = None

try:
    import yt_dlp
except ImportError:
    yt_dlp = None

from winrt.windows.media.control import (
    GlobalSystemMediaTransportControlsSessionManager as MediaManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as PlaybackStatus
)
from winrt.windows.storage.streams import DataReader

_duration_cache = {}
_duration_resolving = set()
_duration_lock = threading.Lock()
_icon_cache = {}          # aumid -> (timestamp, b64_or_none)
_resolving_set = set()
_icon_lock = threading.Lock()
_last_session_title = ""
_last_raw_pos = 0.0
_last_update_time = None
_detected_rate = 1.0

_internal_pos = 0.0
_last_pos_time = None
_last_track_title = ""

_thumb_cache = {}

async def get_thumbnail_async(prop, title):
    """Fast non-blocking read of thumbnail stream with per-track in-memory caching."""
    if not title:
        return None
    if title in _thumb_cache:
        return _thumb_cache[title]
    if prop and prop.thumbnail:
        try:
            async def _read():
                stream = await prop.thumbnail.open_read_async()
                reader = DataReader(stream)
                await reader.load_async(stream.size)
                buf = bytearray(stream.size)
                reader.read_bytes(buf)
                return base64.b64encode(buf).decode('ascii')
            b64 = await asyncio.wait_for(_read(), timeout=0.8)
            if b64:
                _thumb_cache[title] = b64
                return b64
        except Exception:
            pass
    return None

_ICON_PS = r"""
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Drawing
$aumid = $env:ISLAND_AUMID
function Emit-Png([string]$path) {
  try {
    if ($path -like '*.png') {
      $img = [System.Drawing.Image]::FromFile($path)
    } else {
      $ico = [System.Drawing.Icon]::ExtractAssociatedIcon($path)
      $img = $ico.ToBitmap()
    }
    if (-not $img) { return }
    $size = 64
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear([System.Drawing.Color]::Transparent)
    $g.DrawImage($img, 0, 0, $size, $size)
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    [Convert]::ToBase64String($ms.ToArray())
    $g.Dispose()
    $bmp.Dispose()
    $img.Dispose()
  } catch { }
}
if ($aumid -and (Test-Path -LiteralPath $aumid)) {
  Emit-Png $aumid
} elseif ($aumid -match '^([^!]+)!') {
  $family = $Matches[1]
  $pkg = Get-AppxPackage -PackageFamilyName $family
  if ($pkg -and $pkg.InstallLocation) {
    $logo = Get-ChildItem -LiteralPath $pkg.InstallLocation -Recurse -Filter 'Square44x44Logo*.png' -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -notmatch 'contrast|black|white' } |
      Sort-Object Length -Descending | Select-Object -First 1
    if (-not $logo) {
      $logo = Get-ChildItem -LiteralPath $pkg.InstallLocation -Recurse -Filter '*.png' -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match 'Logo' -and $_.Name -notmatch 'contrast|black|white|StoreLogo|Wide|Splash' } |
        Sort-Object Length -Descending | Select-Object -First 1
    }
    if ($logo) { Emit-Png $logo.FullName }
  }
} elseif ($aumid) {
  $name = ($aumid -replace '\.exe$', '')
  $proc = Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object { $_.Path } | Select-Object -First 1
  if ($proc) { Emit-Png $proc.Path }
}
"""

def extract_exe_icon(exe_path, size=64):
    """Extract application icon directly via Win32 GDI into a base64 PNG without spawning external processes."""
    if not exe_path or not os.path.exists(exe_path):
        return None
    large, small = None, None
    hicon = None
    hdc_mem = None
    hdc = None
    try:
        large, small = win32gui.ExtractIconEx(exe_path, 0)
        hicon = large[0] if large else (small[0] if small else None)
        if not hicon:
            return None

        hdc_screen = win32gui.GetDC(0)
        hdc = win32ui.CreateDCFromHandle(hdc_screen)
        hbmp = win32ui.CreateBitmap()
        hbmp.CreateCompatibleBitmap(hdc, size, size)
        hdc_mem = hdc.CreateCompatibleDC()
        hdc_mem.SelectObject(hbmp)

        win32gui.DrawIconEx(hdc_mem.GetHandleOutput(), 0, 0, hicon, size, size, 0, 0, win32con.DI_NORMAL)
        bmpinfo = hbmp.GetInfo()
        bmpstr = hbmp.GetBitmapBits(True)
        img = Image.frombuffer('RGBA', (bmpinfo['bmWidth'], bmpinfo['bmHeight']), bmpstr, 'raw', 'BGRA', 0, 1)

        # If alpha is completely transparent (e.g. legacy 24-bit GDI icons), treat non-black pixels as opaque
        alpha = img.split()[3]
        if alpha.getextrema()[1] == 0:
            rgb = img.convert('RGB')
            mask = rgb.point(lambda p: 255 if p > 0 else 0).convert('L')
            img.putalpha(mask)

        buf = io.BytesIO()
        img.save(buf, format='PNG')
        return base64.b64encode(buf.getvalue()).decode('ascii')
    except Exception:
        return None
    finally:
        if hicon:
            try: win32gui.DestroyIcon(hicon)
            except Exception: pass
        if large:
            for h in large[1:]:
                try: win32gui.DestroyIcon(h)
                except Exception: pass
        if small:
            for h in small:
                try: win32gui.DestroyIcon(h)
                except Exception: pass
        if hdc_mem:
            try: hdc_mem.DeleteDC()
            except Exception: pass
        if hdc:
            try: hdc.DeleteDC()
            except Exception: pass

def _extract_icon_ps(source):
    """Fallback: Run the PowerShell helper in background thread on a path, exe name or packaged-app AUMID."""
    try:
        env = dict(os.environ)
        env['ISLAND_AUMID'] = source
        res = subprocess.run(
            ['powershell', '-NoProfile', '-NonInteractive', '-Command', _ICON_PS],
            capture_output=True, text=True, env=env,
            creationflags=0x08000000, timeout=10
        )
        out = (res.stdout or '').strip().splitlines()
        if out:
            candidate = out[-1].strip()
            if len(candidate) > 64:
                return candidate
    except Exception:
        pass
    return None

def get_active_audio_exe():
    """Find the exe of the app currently producing audio (or playing in a session)."""
    try:
        from pycaw.pycaw import AudioUtilities
        from pycaw.api.endpointvolume import IAudioMeterInformation
        best = None
        for session in AudioUtilities.GetAllSessions():
            try:
                if not session.Process:
                    continue
                if session.State != 1:  # AudioSessionStateActive
                    continue
                peak = 0.0
                try:
                    peak = session._ctl.QueryInterface(IAudioMeterInformation).GetPeakValue()
                except Exception:
                    pass
                exe = session.Process.exe()
                if not exe:
                    continue
                if best is None or peak > best[0]:
                    best = (peak, exe)
            except Exception:
                continue
        return best[1] if best else None
    except Exception:
        return None

def find_exe_from_aumid(aumid):
    """Resolve opaque browser AUMIDs (e.g. Zen/Firefox F0DC299D809B9700) to actual exe path via registry."""
    if not aumid:
        return None
    for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        try:
            with winreg.OpenKey(hive, r"Software\Classes") as classes:
                num_subkeys = winreg.QueryInfoKey(classes)[0]
                for i in range(num_subkeys):
                    sname = winreg.EnumKey(classes, i)
                    if aumid.lower() in sname.lower():
                        cmd_path = f"Software\\Classes\\{sname}\\shell\\open\\command"
                        try:
                            with winreg.OpenKey(hive, cmd_path) as k:
                                val, _ = winreg.QueryValueEx(k, "")
                                if val:
                                    parts = val.split(".exe")
                                    if len(parts) > 1:
                                        raw = (parts[0] + ".exe").strip(' "')
                                        if os.path.isfile(raw):
                                            return raw
                        except Exception:
                            pass
        except Exception:
            pass
    return None

def _resolve_duration_worker(track_title, artist):
    """Background worker to query track duration for streams/browsers that do not report WinRT end_time."""
    try:
        if yt_dlp is None:
            return
        query = f"ytsearch1:{track_title} {artist}".strip()
        ydl_opts = {
            'quiet': True,
            'extract_flat': True,
            'skip_download': True,
            'socket_timeout': 6,
        }
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(query, download=False)
            if info and 'entries' in info and len(info['entries']) > 0:
                dur = info['entries'][0].get('duration')
                if dur and dur > 0:
                    with _duration_lock:
                        _duration_cache[track_title] = int(dur)
    except Exception:
        pass
    finally:
        with _duration_lock:
            _duration_resolving.discard(track_title)

def find_uwp_icon(aumid):
    """Resolve UWP / MSIX packaged apps (e.g. Arc: TheBrowserCompany.Arc_ttt1ap7aakyb4!Arc) to their PNG logo."""
    if not aumid:
        return None
    pkg_part = aumid.split('!')[0]
    pkg_prefix = pkg_part.split('_')[0].lower()
    for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        base = r'Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages'
        try:
            with winreg.OpenKey(hive, base) as k:
                num = winreg.QueryInfoKey(k)[0]
                for i in range(num):
                    sub = winreg.EnumKey(k, i)
                    if sub.lower().startswith(pkg_prefix):
                        with winreg.OpenKey(hive, f'{base}\\{sub}') as pk:
                            root, _ = winreg.QueryValueEx(pk, 'PackageRootFolder')
                            if os.path.isdir(root):
                                assets_dir = os.path.join(root, 'assets')
                                if os.path.isdir(assets_dir):
                                    files = os.listdir(assets_dir)
                                    pref = [f for f in files if ('48' in f or '44' in f) and 'unplated' not in f and f.endswith('.png')]
                                    if not pref:
                                        pref = [f for f in files if f.endswith('.png') and 'applist' in f.lower()]
                                    if not pref:
                                        pref = [f for f in files if f.endswith(('.png', '.ico'))]
                                    if pref:
                                        with open(os.path.join(assets_dir, pref[0]), 'rb') as imgf:
                                            return base64.b64encode(imgf.read()).decode('ascii')
        except Exception:
            pass
    return None

def resolve_app_icon(aumid):
    """Resolves an AUMID or process to base64 icon using native Win32 first, fallback second."""
    if not aumid:
        return None

    # 1. Check UWP / MSIX package assets (handles Arc Browser, Spotify from Store, etc.)
    b64_uwp = find_uwp_icon(aumid)
    if b64_uwp:
        return b64_uwp

    # 2. Direct file path
    if os.path.isfile(aumid):
        b64 = extract_exe_icon(aumid)
        if b64:
            return b64

    # 3. Check registered AUMID in Windows Registry (e.g. Zen Browser / Firefox installation hash)
    aumid_exe = find_exe_from_aumid(aumid)
    if aumid_exe and os.path.isfile(aumid_exe):
        b64 = extract_exe_icon(aumid_exe)
        if b64:
            return b64

    # 4. Match running processes via psutil
    if psutil:
        try:
            # Handle AUMID formats: 'TheBrowserCompany.Arc_...!Arc' -> 'Arc'
            target_name = aumid.split('!')[-1].lower().replace('.exe', '')
            for p in psutil.process_iter(['name', 'exe']):
                try:
                    pname = (p.info.get('name') or '').lower().replace('.exe', '')
                    if pname == target_name:
                        pexe = p.info.get('exe')
                        if pexe and os.path.isfile(pexe):
                            b64 = extract_exe_icon(pexe)
                            if b64:
                                return b64
                except (psutil.NoSuchProcess, psutil.AccessDenied):
                    continue
        except Exception:
            pass

    # 5. Check active audio session exe (pycaw) - only when actively emitting sound
    exe = get_active_audio_exe()
    if exe and os.path.isfile(exe):
        b64 = extract_exe_icon(exe)
        if b64:
            return b64

    # 6. PowerShell extraction (only as fallback, safely in background thread)
    b64 = _extract_icon_ps(aumid)
    if b64:
        return b64

    return None

def _icon_worker(aumid):
    pythoncom.CoInitialize()
    try:
        b64 = resolve_app_icon(aumid)
        with _icon_lock:
            _icon_cache[aumid] = (time.time(), b64)
    except Exception:
        with _icon_lock:
            _icon_cache[aumid] = (time.time(), None)
    finally:
        pythoncom.CoUninitialize()
        with _icon_lock:
            _resolving_set.discard(aumid)

def get_app_icon(aumid):
    """Non-blocking: returns cached icon immediately or queues background resolution."""
    if not aumid:
        return None
    now = time.time()
    with _icon_lock:
        if aumid in _icon_cache:
            ts, b64 = _icon_cache[aumid]
            if b64 is not None:
                return b64
            # If resolution failed previously, only retry after 10 seconds
            if now - ts < 10.0:
                return None

        if aumid not in _resolving_set:
            _resolving_set.add(aumid)
            threading.Thread(target=_icon_worker, args=(aumid,), daemon=True).start()
    return None

async def get_media_payload():
    global _last_session_title, _last_raw_pos, _last_update_time, _detected_rate
    global _internal_pos, _last_pos_time, _last_track_title
    try:
        mgr = await MediaManager.request_async()
        cur = mgr.get_current_session()
        if not cur:
            return {}

        prop = await cur.try_get_media_properties_async()
        info = cur.get_playback_info()
        tl = cur.get_timeline_properties()

        playing = (info.playback_status == PlaybackStatus.PLAYING) if info else False
        title = prop.title or ""
        artist = prop.artist or ""

        now = time.time()
        if title != _last_track_title:
            _last_track_title = title
            _internal_pos = 0.0
            _last_pos_time = now

        # Measure / detect real playback speed (Chrome/Edge report 0.0 to WinRT for custom video speeds like 1.25x)
        rate = 1.0
        if info and info.playback_rate and float(info.playback_rate) > 0.1:
            rate = float(info.playback_rate)
            _detected_rate = rate
        elif tl and tl.last_updated_time and tl.position:
            raw_pos = tl.position.total_seconds()
            raw_update = tl.last_updated_time
            if _last_session_title == title and _last_update_time is not None and raw_update > _last_update_time:
                dt = (raw_update - _last_update_time).total_seconds()
                dp = raw_pos - _last_raw_pos
                if dt >= 0.5 and dp > 0:
                    speed_ratio = dp / dt
                    common = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0]
                    closest = min(common, key=lambda s: abs(s - speed_ratio))
                    if abs(closest - speed_ratio) < 0.16:
                        _detected_rate = closest
                    else:
                        _detected_rate = max(0.25, min(4.0, round(speed_ratio, 2)))
            _last_session_title = title
            _last_raw_pos = raw_pos
            _last_update_time = raw_update
            rate = _detected_rate
        else:
            rate = _detected_rate

        # 1. Resolve duration (WinRT -> cache -> background query via yt-dlp)
        end_s = 0
        if tl and tl.end_time and tl.end_time.total_seconds() > 0:
            end_s = int(tl.end_time.total_seconds())
            if title:
                with _duration_lock:
                    _duration_cache[title] = end_s
        elif title:
            with _duration_lock:
                if title in _duration_cache:
                    end_s = _duration_cache[title]
                elif title not in _duration_resolving:
                    _duration_resolving.add(title)
                    threading.Thread(target=_resolve_duration_worker, args=(title, artist), daemon=True).start()

        # 2. Track playback position (supports both WinRT-reporting browsers and non-reporting browsers like Zen/Firefox)
        has_winrt_pos = (tl and tl.position and tl.position.total_seconds() > 0)
        if has_winrt_pos:
            pos = tl.position.total_seconds()
            if playing and tl and tl.last_updated_time and tl.last_updated_time.year >= 2000:
                tz = tl.last_updated_time.tzinfo or timezone.utc
                elapsed = (datetime.now(tz) - tl.last_updated_time).total_seconds()
                if elapsed > 0:
                    pos += elapsed * rate
            _internal_pos = pos
            _last_pos_time = now
        else:
            # For browsers like Zen/Firefox that report 0:00:00 position, advance our internal elapsed clock when playing
            if playing and _last_pos_time is not None:
                dt = now - _last_pos_time
                if dt > 0:
                    _internal_pos += dt * rate
            _last_pos_time = now

        cur_s = int(_internal_pos)
        if end_s > 0:
            cur_s = max(0, min(end_s, cur_s))

        return {
            "title": title,
            "artist": artist,
            "is_playing": playing,
            "position_secs": cur_s,
            "duration_secs": end_s,
            "playback_rate": rate,
            "thumbnail_base64": await get_thumbnail_async(prop, title),
            "app_icon_base64": get_app_icon(cur.source_app_user_model_id)
        }
    except Exception:
        return {}

async def seek(position_secs):
    global _last_update_time, _last_raw_pos, _internal_pos, _last_pos_time
    _last_update_time = None
    _last_raw_pos = float(position_secs)
    _internal_pos = float(position_secs)
    _last_pos_time = time.time()
    try:
        mgr = await MediaManager.request_async()
        cur = mgr.get_current_session()
        if cur:
            # WinRT expects the position in 100-nanosecond ticks.
            await cur.try_change_playback_position_async(int(position_secs * 10_000_000))
    except Exception:
        pass

async def control(cmd):
    try:
        mgr = await MediaManager.request_async()
        cur = mgr.get_current_session()
        if cur:
            if cmd == "play":
                await cur.try_toggle_play_pause_async()
            elif cmd == "next":
                await cur.try_skip_next_async()
            elif cmd == "prev":
                await cur.try_skip_previous_async()
    except Exception:
        pass

def get_bluetooth_devices():
    """Return paired Bluetooth devices with real connection status and battery (when connected)."""
    ps_cmd = (
        "$bt = Get-PnpDevice -Class Bluetooth -Status OK -ErrorAction SilentlyContinue | "
        "Where-Object { $_.FriendlyName -notmatch 'Enumerator|Protocol|Generic|Service|Transport|Intel|Adapter' }; "
        "$bthNodes = @(Get-PnpDevice -Status OK -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -like 'BTH*' }); "
        "$out = foreach ($d in $bt) { "
        "$n = $d.FriendlyName; "
        "$conn = [bool](Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName '{83DA6326-97A6-4088-9453-A1923F573B29} 15' -ErrorAction SilentlyContinue).Data; "
        "$bat = $null; "
        "if ($conn) { "
        "$bat = ($bthNodes | Where-Object { $_.FriendlyName -like \"*$n*\" } | ForEach-Object { "
        "(Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2' -ErrorAction SilentlyContinue).Data "
        "} | Where-Object { $null -ne $_ } | Select-Object -First 1); "
        "}; "
        "[PSCustomObject]@{ name=$n; id=$d.InstanceId; connected=$conn; battery=$bat; status=$(if($conn){'Connected'}else{'Paired'}) } "
        "}; "
        "@($out) | Sort-Object -Property @{Expression='connected';Descending=$true}, Name | ConvertTo-Json -Compress"
    )
    try:
        res = subprocess.run(
            ['powershell', '-NoProfile', '-Command', ps_cmd],
            capture_output=True, text=True, creationflags=0x08000000
        )
        raw = res.stdout.strip()
        if not raw:
            return []
        data = json.loads(raw)
        return [data] if isinstance(data, dict) else data
    except Exception:
        return []

def main():
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)

    while True:
        line = sys.stdin.readline()
        if not line:
            break
        cmd = line.strip()
        if cmd == "get":
            res = loop.run_until_complete(get_media_payload())
            print(json.dumps(res))
            sys.stdout.flush()
        elif cmd in ("play", "next", "prev"):
            loop.run_until_complete(control(cmd))
            print(json.dumps({"status": "ok"}))
            sys.stdout.flush()
        elif cmd.startswith("seek "):
            try:
                secs = float(cmd.split(" ", 1)[1])
            except ValueError:
                secs = 0.0
            loop.run_until_complete(seek(secs))
            print(json.dumps({"status": "ok"}))
            sys.stdout.flush()
        elif cmd == "get_bluetooth_devices":
            bt = get_bluetooth_devices()
            print(json.dumps(bt))
            sys.stdout.flush()
        else:
            print(json.dumps({}))
            sys.stdout.flush()

    loop.close()

if __name__ == "__main__":
    main()
