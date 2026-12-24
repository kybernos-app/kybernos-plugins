"""Exercise the isolated count screen against a disposable SQLite business base."""
import argparse
import json
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright

LAB = '''
import { stockLab } from './scripts/lib-stock-count-test.mjs'
import { createInterface } from 'node:readline'
const lab = await stockLab()
try {
  console.log(JSON.stringify({ origin: lab.origin, session: lab.session }))
  for await (const cmd of createInterface({ input: process.stdin })) {
    if (cmd === 'quit') break
    if (cmd === 'revoke') lab.revoke()
    console.log(JSON.stringify(lab.inspect(cmd)))
  }
} finally { await lab.close() }
'''


def run(browser, proc, width, theme, locale, args):
    def command(cmd=None):
        if cmd:
            print(cmd, file=proc.stdin, flush=True)
        for line in proc.stdout:
            if line.startswith('{'):
                return json.loads(line)
        raise RuntimeError('Fixture stopped')

    lab = command()
    origin = lab['origin']
    ctx = browser.new_context(locale=locale, color_scheme=theme, viewport={'width': width, 'height': 850})
    ctx.add_cookies([{'url': origin, 'name': 'editor', 'value': lab['session'], 'httpOnly': True, 'sameSite': 'Strict'}])
    p = ctx.new_page()
    p.set_default_timeout(6000)
    errors, actions = [], []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('request', lambda r: actions.append(r.post_data_json['action']) if r.url == origin + '/count' else None)
    p.on('response', lambda r: errors.append(r.status) if not r.ok and r.status not in [403, 409] else None)
    with p.expect_response(origin + '/items') as response:
        p.goto(origin)
    items = response.value.json()['items']
    mug = next(row for row in items if row['stock'] == 10)
    book = next(row for row in items if row['stock'] is None)
    p.wait_for_selector('#variant:enabled')
    if args.interactive:
        p.wait_for_event('close', timeout=0)
        return

    def shot(name):
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth && !localStorage.length && !sessionStorage.length')
        if args.output:
            p.screenshot(path=args.output / f'{theme}-{width}-{name}.png', full_page=True)

    def preview(value, row=mug):
        p.select_option('#variant', row['variant'])
        p.fill('#quantity', value)
        with p.expect_response(origin + '/count') as result:
            p.click('#preview')
        p.wait_for_selector('#impact')
        assert not p.is_checked('#agree') and p.is_disabled('#confirm')
        return result.value.json()['impact']

    def cancel():
        with p.expect_response(origin + '/count') as result:
            p.click('#cancel')
        assert result.value.ok
        p.wait_for_selector('#impact', state='hidden')

    def confirm(status):
        p.check('#agree')
        count = actions.count('confirm')
        with p.expect_response(origin + '/items') as read, p.expect_response(origin + '/count') as result:
            p.locator('#confirm').evaluate('button => { button.click(); button.click() }')
        assert result.value.status == status and actions.count('confirm') == count + 1
        p.wait_for_selector('#impact', state='hidden')
        p.wait_for_selector('#variant:enabled')
        return next(row['stock'] for row in read.value.json()['items'] if row['variant'] == mug['variant'])

    baseline = command('state')
    assert baseline == {'count': 2, 'stock': 10, 'total': 14, 'projectUnchanged': True}
    p.select_option('#variant', mug['variant'])
    shot('initial')
    for invalid in ['-1', '0.1234567', '1000000001']:
        p.fill('#quantity', invalid)
        p.locator('#preview').evaluate('el => el.click()')
    assert not actions
    first = preview('8')
    assert first['before'] == 10 and first['after'] == 8 and first['delta'] == -2
    shot('preview')
    assert command('state') == baseline
    cancel()
    assert command('state') == baseline and actions == ['preview', 'cancel']
    unknown = preview('0', book)
    assert unknown['before'] is None and unknown['after'] == 0
    assert 'Carnet <A5>' in p.inner_text('#impact') and not p.locator('a5').count()
    cancel()
    assert preview('8,5' if locale == 'fr-FR' else '8.5')['delta'] == -1.5
    assert command('adjust')['stock'] == 9
    assert confirm(409) == 9 and command('state')['count'] == 3
    assert p.is_visible('#status [data-notice=changed]')
    shot('conflict')
    assert preview('8')['delta'] == -1
    assert confirm(200) == 8
    assert p.is_visible('#status [data-notice=saved]')
    expected = {'count': 4, 'stock': 8, 'total': 12, 'projectUnchanged': True}
    assert command('state') == expected
    shot('success')
    p.reload()
    assert preview('7')['before'] == 8
    command('expire')
    assert confirm(409) == 8 and p.is_visible('#status [data-notice=expired]')
    assert command('state') == expected

    def lose(route):
        response = route.fetch()
        assert response.ok
        route.abort()

    assert preview('7')['before'] == 8
    sent = actions.count('confirm')
    p.route('**/count', lose, times=1)
    p.check('#agree')
    p.click('#confirm')
    p.wait_for_selector('body[data-phase=unknown]')
    assert p.is_visible('#status [data-notice=unknown]') and p.is_hidden('#impact')
    expected = {'count': 5, 'stock': 7, 'total': 11, 'projectUnchanged': True}
    assert command('state') == expected
    p.click('#refresh')
    p.wait_for_selector('#variant:enabled')
    assert preview('6')['before'] == 7 and actions.count('confirm') == sent + 1
    command('revoke')
    p.check('#agree')
    with p.expect_response(origin + '/count') as denied:
        p.click('#confirm')
    assert denied.value.status == 403
    p.wait_for_function("!document.body.textContent.includes('Mug en grès') && !document.body.textContent.includes('Carnet <A5>')")
    assert command('state') == expected and not errors, errors
    ctx.close()
    print(theme, width, locale, 'OK')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--interactive', action='store_true')
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    if not __debug__:
        raise RuntimeError('Assertions are required')
    if args.output:
        args.output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=not args.interactive)
        for case in [(1100, 'light', 'fr-FR'), (360, 'dark', 'fr-FR'), (480, 'light', 'en-US')]:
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
