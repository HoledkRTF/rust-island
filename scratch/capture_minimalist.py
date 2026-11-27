import time
from playwright.sync_api import sync_playwright

html_url = "file:///C:/Users/clint/Documents/antigravity/rust-island/scratch/minimalist_gallery.html"
out_dir = r"C:\Users\clint\.gemini\antigravity\brain\5346d20b-71a0-462f-b46e-b3bb76f5d649"

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        headless=True
    )
    page = browser.new_page(viewport={"width": 1280, "height": 1350}, device_scale_factor=2)
    page.goto(html_url)
    
    # Wait for webfonts and animations to settle (2.5s)
    page.wait_for_timeout(2500)
    
    # 1. Capture Luna card
    card_luna = page.locator("#cardLuna")
    card_luna.screenshot(path=f"{out_dir}\\minimalist_luna.png")
    print("Saved minimalist_luna.png")
    
    # 2. Capture Miso card
    card_miso = page.locator("#cardMiso")
    card_miso.screenshot(path=f"{out_dir}\\minimalist_miso.png")
    print("Saved minimalist_miso.png")
    
    # 3. Capture Kai card
    card_kai = page.locator("#cardKai")
    card_kai.screenshot(path=f"{out_dir}\\minimalist_kai.png")
    print("Saved minimalist_kai.png")
    
    # 4. Capture Aria card
    card_aria = page.locator("#cardAria")
    card_aria.screenshot(path=f"{out_dir}\\minimalist_aria.png")
    print("Saved minimalist_aria.png")
    
    # 5. Capture all cards stack
    cards_stack = page.locator(".cards-stack")
    cards_stack.screenshot(path=f"{out_dir}\\minimalist_all.png")
    print("Saved minimalist_all.png")
    
    browser.close()
