import os, sys, time, threading
sys.path.insert(0, 'src-tauri')
import media_daemon, asyncio

# Let's test yt_dlp lookup directly for current track
title = "Twitch Chat and I ranked the greatest Fidget Toys"
artist = "DougDoug"
dur = None
try:
    import yt_dlp
    query = f"ytsearch1:{title} {artist}".strip()
    ydl_opts = {
        'quiet': True,
        'extract_flat': True,
        'skip_download': True,
        'socket_timeout': 5,
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(query, download=False)
        if info and 'entries' in info and len(info['entries']) > 0:
            dur = info['entries'][0].get('duration')
except Exception as e:
    print('Error:', e)

print('Resolved duration:', dur)
