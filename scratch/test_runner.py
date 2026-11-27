from playwright.sync_api import sync_playwright
import os

with open(r'C:\Users\clint\Documents\antigravity\rust-island\src\index.html', 'r', encoding='utf-8') as f:
    html = f.read()

# Fix volumePct placement
html_fixed = html.replace(
    "const island = document.getElementById('island');",
    "const island = document.getElementById('island');\n    let volumePct = 60;\n    let lastVolEdit = 0;\n    let lastUnmutedVolume = 60;"
)
# Also remove duplicate let volumePct = 60 below
html_fixed = html_fixed.replace("let volumePct = 60;\n    let lastVolEdit = 0;\n    let lastUnmutedVolume = 60;", "// volume state hoisted", 1)

with open('scratch/test_fixed.html', 'w', encoding='utf-8') as f:
    f.write(html_fixed)

with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', headless=True)
    page = browser.new_page()
    
    page.on('console', lambda msg: print(f'CONSOLE [{msg.type}]: {msg.text}'))
    page.on('pageerror', lambda err: print(f'PAGE ERROR: {err}'))

    page.add_init_script('''
        window.__TAURI__ = {
            core: {
                invoke: async (cmd, args) => {
                    console.log('TAURI INVOKE:', cmd);
                    if (cmd === 'island_state') return false;
                    if (cmd === 'get_media_state') return {};
                    if (cmd === 'get_master_volume') return 0.5;
                    if (cmd === 'get_clipboard_history') return [];
                    if (cmd === 'get_stashed_files') return [];
                    if (cmd === 'get_system_stats') return { cpu_usage: 10, ram_usage: 40, ram_free_gb: 8.0, net_down_kb: 0, net_up_kb: 0 };
                    return null;
                }
            },
            event: {
                listen: (event, handler) => {
                    console.log('TAURI LISTEN:', event);
                    return () => {};
                }
            }
        };
    ''')

    url = 'file:///' + os.path.abspath('scratch/test_fixed.html').replace('\\', '/')
    page.goto(url)
    page.wait_for_timeout(1000)

    print('Clicking #island...')
    page.click('#island')
    page.wait_for_timeout(500)

    classes = page.eval_on_selector('#island', 'el => el.className')
    print('Island classes after click:', classes)
    
    browser.close()
