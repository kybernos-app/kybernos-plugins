"""Open a local development instance without sharing the daily browser's cookies."""

import os
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit


def address(root):
    port = int((root / 'sandbox.port').read_text().strip())
    if not 1024 <= port <= 65535 or port == 3080:
        raise ValueError('not a sandbox port')
    origin = f'http://127.0.0.1:{port}'
    pattern = re.compile(re.escape(origin) + r'/\?token=[A-Za-z0-9_.~-]+')
    latest = None
    with (root / 'sandbox.log').open(errors='replace') as log:
        for line in log:
            for match in pattern.finditer(line):
                latest = match.group()
    if not latest:
        raise ValueError('missing sandbox address')
    return origin, latest


def open_session(pw, root, *, headless=False):
    origin, url = address(root)
    browser = pw.chromium.launch(channel='chrome', headless=headless,
                                 args=['--disable-background-networking'])
    try:
        context = browser.new_context(no_viewport=True)
        page = context.new_page()
        response = page.goto(url, wait_until='domcontentloaded', timeout=15000)
        target = urlsplit(page.url)
        if not response or not response.ok or f'{target.scheme}://{target.netloc}' != origin or 'token=' in target.query:
            raise RuntimeError('sandbox sign-in failed')
        return browser, context, page
    except BaseException:
        browser.close()
        raise


def main(root):
    # Playwright's debug trace can include the navigation URL.
    for key in ('DEBUG', 'PWDEBUG', 'DEBUG_FILE'):
        os.environ.pop(key, None)
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        sys.exit('Isolated dev browsing requires Python Playwright and Google Chrome. No browser opened.')
    try:
        with sync_playwright() as pw:
            browser, context, _ = open_session(pw, root)
            print('Isolated Chrome session ready. Close its windows or press Ctrl+C to finish.', flush=True)
            try:
                while browser.is_connected() and context.pages:
                    context.pages[0].wait_for_event('close', timeout=0)
            finally:
                browser.close()
    except KeyboardInterrupt:
        return
    except Exception:
        # Never print Playwright errors: they can contain the signed address.
        sys.exit('Could not open isolated Chrome. Check Chrome, the sandbox port and sign-in log.')


if __name__ == '__main__':
    main(Path(sys.argv[1]))
