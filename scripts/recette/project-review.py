"""Exercise voluntary review measurement on one disposable base per Chrome context."""
import argparse
import json
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright

LAB = '''
import { reviewLab } from './scripts/lib-project-review-test.mjs'
import { createInterface } from 'node:readline'
const lab = await reviewLab()
try {
  console.log(JSON.stringify({ origin: lab.origin, session: lab.session }))
  for await (const cmd of createInterface({ input: process.stdin })) {
    if (cmd === 'quit') break
    if (cmd === 'revoke') lab.revoke()
    console.log(JSON.stringify(lab.inspect()))
  }
} finally { await lab.close() }
'''


def run(browser, proc, width, theme, locale, scenario, args):
    def command(cmd=None):
        if cmd:
            print(cmd, file=proc.stdin, flush=True)
        return json.loads(proc.stdout.readline())

    lab = command()
    origin = lab['origin']
    ctx = browser.new_context(locale=locale, color_scheme=theme, viewport={'width': width, 'height': 850})
    ctx.add_cookies([{'url': origin, 'name': 'editor', 'value': lab['session'], 'httpOnly': True, 'sameSite': 'Strict'}])
    p = ctx.new_page()
    p.set_default_timeout(6000)
    errors, requests = [], []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('request', lambda r: requests.append(r.url))
    p.on('response', lambda r: errors.append(r.status) if not r.ok and r.status != 403 else None)
    p.goto(origin)
    p.wait_for_selector('body[data-phase=off]')
    if args.interactive:
        p.wait_for_event('close', timeout=0)
        return

    def shot(name):
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth && !localStorage.length && !sessionStorage.length')
        if args.output:
            p.screenshot(path=args.output / f'{theme}-{width}-{name}.png', full_page=True)

    def act(action):
        with p.expect_response(origin + '/review') as result:
            p.click('#' + action)
        response = result.value
        assert response.ok, (action, response.status)
        assert sorted(response.request.post_data_json) == ['action', 'revision']
        data = response.json()
        p.wait_for_selector(f'body[data-phase="{data["phase"]}"][data-stage="{data["stage"]}"]')
        return data

    def ordered():
        rows = p.inner_text('#rows')
        assert rows.index('Studio Atlas') < rows.index('Atelier Horizon') and 'Portail partenaires' not in rows

    assert not p.is_checked('#consent') and p.is_disabled('#enable')
    assert command('inspect') == {'unchanged': True, 'reviews': 0, 'phase': 'off'}
    shot('consent')
    p.check('#consent'); act('enable')
    for i in range(3):
        act('filter'); act('sort'); ordered()
        result = act('finish')
        assert result['reviews'] == i + 1
        if i < 2:
            assert result['phase'] == 'manual' and result['evidence'] is None
    assert result['evidence']['steps'] == 9 and result['evidence']['days'] == 3
    shot('suggested')
    act('preview'); ordered(); shot('preview')
    assert p.is_disabled('#accept') and not p.is_checked('#agree')
    if scenario == 'decline':
        act('decline'); p.reload(); p.wait_for_selector('body[data-phase=stopped]')
    elif scenario == 'revoke':
        command('revoke'); p.check('#agree')
        with p.expect_response(origin + '/review') as denied:
            p.click('#accept')
        assert denied.value.status == 403
        p.wait_for_function("!document.body.innerText.includes('Studio Atlas')")
        shot('revoked')
    else:
        p.check('#agree'); act('cancel'); act('preview'); assert not p.is_checked('#agree')
        p.check('#agree')
        if width == 360:
            def drop(route):
                assert route.fetch().ok
                route.abort()
            sent = requests.count(origin + '/review')
            p.route('**/review', drop, times=1)
            p.click('#accept'); p.wait_for_selector('[data-notice=unsure]')
            assert p.is_disabled('#accept') and not p.is_checked('#agree')
            with p.expect_response(origin + '/state') as recovered:
                p.click('#reread')
            p.wait_for_selector('body[data-phase=active]')
            assert requests.count(origin + '/review') == sent + 1
            result = recovered.value.json()
        else:
            result = act('accept')
        assert result['measure']['effect'] is None
        act('open'); ordered(); result = act('finish')
        assert result['measure']['effect'] == {'before': 3, 'after': 2, 'saved': 1}
        act('filter'); act('sort'); result = act('finish')
        assert result['measure']['effect'] == {'before': 3, 'after': 2.5, 'saved': 0.5}
        shot('measure'); act('stop')
    assert command('inspect') == {'unchanged': True, 'reviews': 0, 'phase': 'stopped'}
    assert not errors and all(url.startswith(origin + '/') for url in requests), errors
    print(theme, width, locale, scenario, 'OK')
    ctx.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--interactive', action='store_true')
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    if not __debug__:
        raise RuntimeError('Assertions are required')
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=not args.interactive)
        for case in [(1100, 'light', 'fr-FR', 'accept'), (360, 'dark', 'fr-FR', 'accept'),
                     (480, 'light', 'en-US', 'decline'), (390, 'dark', 'en-US', 'revoke')]:
            with subprocess.Popen(['node', '--input-type=module', '-e', LAB], cwd=Path(__file__).resolve().parents[2],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as proc:
                try:
                    run(browser, proc, *case, args)
                finally:
                    if proc.poll() is None:
                        print('quit', file=proc.stdin, flush=True)
            if proc.returncode:
                raise RuntimeError('Fixture failed')
            if args.interactive:
                break
        browser.close()
