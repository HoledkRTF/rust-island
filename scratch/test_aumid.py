import os
import winreg
import time

def find_exe_from_aumid(aumid):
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

t0 = time.perf_counter()
exe = find_exe_from_aumid("F0DC299D809B9700")
t1 = time.perf_counter()
print(f"Found exe: {exe} in {(t1-t0)*1000:.2f}ms")
