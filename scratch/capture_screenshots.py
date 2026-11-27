import time
from playwright.sync_api import sync_playwright

html_url = "file:///C:/Users/clint/Documents/antigravity/rust-island/scratch/tournament.html"
out_dir = r"C:\Users\clint\.gemini\antigravity\brain\5346d20b-71a0-462f-b46e-b3bb76f5d649"

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        headless=True
    )
    page = browser.new_page(viewport={"width": 1280, "height": 1100}, device_scale_factor=2)
    page.goto(html_url)
    
    # Let animation play for 2 seconds to see bubbles, waves, particles
    page.wait_for_timeout(2500)
    
    # 1. Capture Boba Jelly card
    card_jelly = page.locator("#cardJelly")
    card_jelly.screenshot(path=f"{out_dir}\\scrubber_jelly.png")
    print("Saved scrubber_jelly.png")
    
    # 2. Capture Aurora card
    card_aurora = page.locator("#cardAurora")
    card_aurora.screenshot(path=f"{out_dir}\\scrubber_aurora.png")
    print("Saved scrubber_aurora.png")
    
    # 3. Capture Stardust card
    card_stardust = page.locator("#cardStardust")
    card_stardust.screenshot(path=f"{out_dir}\\scrubber_stardust.png")
    print("Saved scrubber_stardust.png")
    
    # 4. Capture all cards stack
    cards_stack = page.locator(".cards-stack")
    cards_stack.screenshot(path=f"{out_dir}\\scrubber_all.png")
    print("Saved scrubber_all.png")
    
    browser.close()
