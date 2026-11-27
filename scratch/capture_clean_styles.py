from playwright.sync_api import sync_playwright

html_url = "file:///C:/Users/clint/Documents/antigravity/rust-island/scratch/clean_styles_preview.html"
out_dir = r"C:\Users\clint\.gemini\antigravity\brain\5346d20b-71a0-462f-b46e-b3bb76f5d649"

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        headless=True
    )
    page = browser.new_page(viewport={"width": 960, "height": 1150}, device_scale_factor=2)
    page.goto(html_url)
    page.wait_for_timeout(800)
    
    # 1. Full page overview
    page.screenshot(path=f"{out_dir}\\clean_styles_all.png", full_page=True)
    print("Saved clean_styles_all.png")
    
    # 2. Individual cards
    page.locator("#cardApple").screenshot(path=f"{out_dir}\\clean_apple.png")
    page.locator("#cardAndroid").screenshot(path=f"{out_dir}\\clean_android.png")
    page.locator("#cardSpectrum").screenshot(path=f"{out_dir}\\clean_spectrum.png")
    page.locator("#cardRibbon").screenshot(path=f"{out_dir}\\clean_ribbon.png")
    print("Saved individual cards")
    
    browser.close()
