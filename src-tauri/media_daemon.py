import os
import sys
import json
import base64
import asyncio
import subprocess
from datetime import datetime, timezone
from winrt.windows.media.control import (
    GlobalSystemMediaTransportControlsSessionManager as MediaManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as PlaybackStatus
)
from winrt.windows.storage.streams import DataReader

_duration_cache = {}
_icon_cache = {}
_icon_fail_count = {}
_last_session_title = ""
_last_raw_pos = 0.0
_last_update_time = None
_detected_rate = 1.0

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

def _extract_icon(source):
    """Run the PowerShell helper on a path, exe name or packaged-app AUMID."""
    try:
        env = dict(os.environ)
        env['ISLAND_AUMID'] = source
        res = subprocess.run(
            ['powershell', '-NoProfile', '-NonInteractive', '-Command', _ICON_PS],
            capture_output=True, text=True, env=env,
            creationflags=0x08000000, timeout=15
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
    """Fallback: exe of the app currently producing sound (browsers ship opaque AUMIDs)."""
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

def get_app_icon(aumid):
    """Resolve the media session's source app icon to a base64 PNG (cached per app)."""
    if not aumid:
        return None
    if aumid in _icon_cache:
        if _icon_cache[aumid]:
            return _icon_cache[aumid]
        # Retry occasional failures so a late-starting audio session can resolve.
        _icon_fail_count[aumid] = _icon_fail_count.get(aumid, 0) + 1
        if _icon_fail_count[aumid] % 20 != 0:
            return None

    b64 = _extract_icon(aumid)
    if not b64:
        exe = get_active_audio_exe()
        if exe:
            cached = _icon_cache.get('exe:' + exe)
            b64 = cached if cached is not None else _extract_icon(exe)
            _icon_cache['exe:' + exe] = b64
    _icon_cache[aumid] = b64
    return b64

async def get_media_payload():
    global _last_session_title, _last_raw_pos, _last_update_time, _detected_rate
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

        cur_s = 0
        end_s = 0
        if tl and tl.end_time:
            end_s = int(tl.end_time.total_seconds())

        if end_s > 0 and title:
            _duration_cache[title] = end_s
        elif title in _duration_cache:
            end_s = _duration_cache[title]

        if end_s > 0:
            pos = tl.position.total_seconds() if (tl and tl.position) else 0.0
            # Browsers (Chrome/Edge) send position as a snapshot at last_updated_time.
            if playing and tl and tl.last_updated_time and tl.last_updated_time.year >= 2000:
                tz = tl.last_updated_time.tzinfo or timezone.utc
                elapsed = (datetime.now(tz) - tl.last_updated_time).total_seconds()
                if elapsed > 0:
                    pos += elapsed * rate
            cur_s = max(0, min(end_s, int(pos)))

        thumb_b64 = None
        if prop.thumbnail:
            try:
                stream = await prop.thumbnail.open_read_async()
                reader = DataReader(stream)
                await reader.load_async(stream.size)
                buf = bytearray(stream.size)
                reader.read_bytes(buf)
                thumb_b64 = base64.b64encode(buf).decode('ascii')
            except Exception:
                pass

        return {
            "title": title,
            "artist": artist,
            "is_playing": playing,
            "position_secs": cur_s,
            "duration_secs": end_s,
            "playback_rate": rate,
            "thumbnail_base64": thumb_b64,
            "app_icon_base64": get_app_icon(cur.source_app_user_model_id)
        }
    except Exception:
        return {}

async def seek(position_secs):
    global _last_update_time, _last_raw_pos
    _last_update_time = None
    _last_raw_pos = float(position_secs)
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
