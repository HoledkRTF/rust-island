import os, sys
sys.path.insert(0, 'src-tauri')
import media_daemon, time

aumid = "F0DC299D809B9700"
t0 = time.perf_counter()
exe = media_daemon.find_exe_from_aumid(aumid) if hasattr(media_daemon, 'find_exe_from_aumid') else None
print('find_exe_from_aumid:', exe)
