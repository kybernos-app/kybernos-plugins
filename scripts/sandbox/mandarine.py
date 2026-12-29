"""Run after sourcing scripts/sandbox/env.sh; no preset reset or library wipe."""
import json
import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(os.environ['KB_SANDBOX_STATE']).resolve()
home = Path(os.environ['DSH_HOME']).resolve()
port = int((root / 'sandbox.port').read_text())
host = f'127.0.0.1:{port}'
if port == 3080 or os.environ['KB_HOST'] != host or home != root / 'home' / '.dsh':
    raise SystemExit('Only a matching isolated sandbox may run this check')
os.kill(int((root / 'sandbox.pid').read_text()), 0)
url = 'http://' + host
repo = Path(__file__).resolve().parents[2]
# Keep the signed cookie in memory. It never appears in the URL or test output.
script = "import {cookieDeSession} from './scripts/cdp-lib.mjs'; console.log(JSON.stringify(cookieDeSession(process.argv[1])))"
cookie = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', script, host], cwd=repo))
if not cookie:
    raise SystemExit('Sandbox session unavailable')

with sync_playwright() as browser_api:
    browser = browser_api.chromium.launch(channel='chrome')
    context = browser.new_context(viewport={'width': 1360, 'height': 840})
    context.add_cookies([dict(name=cookie['nom'], value=cookie['valeur'], url=url, httpOnly=True)])
    page = context.new_page()
    page.set_default_timeout(12000)
    page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(url + '/') else route.abort())
    errors = []
    page.on('pageerror', lambda error: errors.append(type(error).__name__))
    try:
        if page.goto(url, wait_until='domcontentloaded').status != 200:
            raise RuntimeError('Sandbox did not load')
        page.wait_for_function('!!window.__KB_OPEN__ && !!document.querySelector("[data-kb=page-width]")')
        footer = '[data-kb="foot-signin"],[data-kb="workspace-card"]'
        page.wait_for_function('''s => {const b=document.querySelector(s); return b && !/loading|chargement/i.test(b.innerText)}''', arg=footer)
        for selector in [footer, '[data-kb="menu-display"]', '[data-act="mode-theme"]']:
            page.locator(selector).first.click()
        page.locator('[data-kb="theme-studio8"], [data-kb="theme-hub"], .kbth-page').first.wait_for(state='attached')
        page.evaluate("window.dispatchEvent(new CustomEvent('kb-theme-editor'))")
        tile = page.locator('[data-kb="theme-preset"][data-id="vibe:mandarine"]')
        button = tile.locator('[data-kb="theme-preset-open"]')
        button.wait_for()
        library = "JSON.parse(localStorage.getItem('kybernos.theme.presets.v1')||'{}').presets || []"
        before = page.evaluate(library)
        for mode, bg in [('light', '#fffbf7'), ('dark', '#17120f')]:
            if not page.locator('[data-kb="theme-st-mood"]').is_visible():
                page.locator('[data-chip="mood"]').first.click()
            page.locator(f'[data-kb="theme-st-mood"] [role="radio"][data-id="{mode}"]').click()
            for _ in range(2):
                button.click()
                page.wait_for_function('''([mode,bg]) => {
                  const s=JSON.parse(localStorage.getItem('kybernos.theme.v1') || '{}')
                  return s.skin==='mandarine' && s.mode===mode &&
                    getComputedStyle(document.body).getPropertyValue('--dsw-alias-bg-base').trim().toLowerCase()===bg &&
                    document.querySelectorAll('[data-kb="theme-preset"][data-id^="vibe:"].use').length===1
                }''', arg=[mode, bg])
                if page.evaluate(library) != before:
                    raise RuntimeError('Selecting a built-in appearance changed the library')
            page.screenshot(path=str(root / f'mandarine-{mode}.png'), animations='disabled')
            print(mode, 'two selections, one active appearance, no library change')
        page.reload()
        page.wait_for_function('!!window.__KB_OPEN__')
        page.evaluate("window.__KB_OPEN__({view:'tasks'})")
        page.locator('[data-kb="automation-home"], [data-kb="automations-onboarding"]').first.wait_for()
        page.wait_for_function('''getComputedStyle(document.body).getPropertyValue('--kybernos-accent').toLowerCase().includes('#ff9854')''')
        page.set_viewport_size({'width': 390, 'height': 844})
        page.keyboard.press('Escape')
        page.locator('[data-kb="automations-module"]').wait_for()
        page.screenshot(path=str(root / 'mandarine-mobile.png'), animations='disabled')
        if errors:
            raise RuntimeError(f'{len(errors)} browser exceptions')
        print('Reload and mobile Automations: shared Mandarine accent verified')
    finally:
        browser.close()
