import os, sys, time
sys.path.insert(0, 'src-tauri')
import media_daemon, asyncio

# Let's inspect live payload with updated code
async def test():
    for i in range(3):
        res = await media_daemon.get_media_payload()
        print(f"Tick {i}: cur_s={res.get('position_secs')}, end_s={res.get('duration_secs')}, icon={bool(res.get('app_icon_base64'))}")
        await asyncio.sleep(1.0)

asyncio.run(test())
