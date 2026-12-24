"""Read permitted history through Gate in Chrome, on disposable databases only."""
import json
from pathlib import Path
import subprocess
import sys
from playwright.sync_api import sync_playwright

LAB = '''
import { projectLab } from './scripts/lib-project-gate-test.mjs'
import { createInterface } from 'node:readline'
const lab = await projectLab(true, false, true, false, false, null, { history: true, hideDue: true })
try {
  console.log(JSON.stringify({ reader: lab.link('reader'), owner: lab.link('owner') }))
  for await (const cmd of createInterface({ input: process.stdin })) {
    if (cmd === 'quit') break
    if (cmd === 'revoke') lab.revokeOwner()
    if (cmd === 'off' || cmd === 'on') lab.access.active = cmd === 'on'
    console.log(JSON.stringify({ unchanged: lab.unchanged() }))
  }
} finally { await lab.close() }
'''
TOGGLE = '.prjact-toggle'
PATH = '/kybernos-db/project-activity'


def run(browser, proc, width, theme, output):
    def command(cmd=None):
        if cmd:
            print(cmd, file=proc.stdin, flush=True)
        for line in proc.stdout:
            if line.startswith('{'):
                return json.loads(line)
        raise RuntimeError('Fixture stopped')

    links = command()
    for role in ['reader', 'owner']:
        owner = role == 'owner'
        errors, requests = [], []
        ctx = browser.new_context(locale='fr-FR', color_scheme=theme, timezone_id='Europe/Paris',
                                  viewport={'width': width, 'height': 820})
        p = ctx.new_page()
        p.set_default_timeout(5000)
        p.on('pageerror', lambda e: errors.append('script error'))
        p.on('request', lambda r: requests.append(r.post_data_json) if r.url.endswith(PATH) else None)
        try:
            p.goto(links[role])
            p.wait_for_url('**/projects')
        except Exception:
            raise RuntimeError('Fixture login failed') from None
        p.get_by_text('Atelier Horizon', exact=True).first.click()
        assert not requests
        for obj, count in [('project', 20 if owner else 4), ('project_task', 3 if owner else 2)]:
            if obj == 'project_task':
                p.click('.prjnav-task')
                assert not p.locator('.prjact-event').count() and len(requests) == 1
            p.focus(TOGGLE)
            p.keyboard.press('Enter')
            p.wait_for_selector('.prjact-event')
            assert p.locator(TOGGLE + ':focus').count() == 1
            assert requests[-1] == {'action': 'read', 'object': obj, 'id': p.get_attribute('.prjact', 'data-prjact-id')}
            assert p.locator('.prjact-event').count() == count
            assert p.locator('.prjact-more').count() == int(count == 20)
            text = p.inner_text('.prjact-panel')
            assert not any(s in text for s in ['Private operator', '66021', 'undefined'])
            if obj == 'project':
                assert ('Budget' in text) == owner
                if not owner:
                    assert 'Avancement' in text and 'Restauration' in text
            else:
                assert 'Statut' in text and ('Échéance' in text) == owner
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
            if output:
                p.locator('.prjact').evaluate('el => el.scrollIntoView({block:"center"})')
                p.screenshot(path=output / f'{theme}-{role}-{obj}.png')
        p.click('#back')
        assert p.locator('.prjnav-task:focus').count() and not p.locator('.prjact-event').count()
        if owner:
            p.locator('.related .prjed-open').first.click()
            p.fill('[data-prjed-key=title]', 'Draft')
            p.locator(TOGGLE).evaluate('el => el.click()')
            assert p.input_value('[data-prjed-key=title]') == 'Draft' and len(requests) == 2
            p.click('.prjas-cancel')
        else:
            for field in ['budget', 'status']:
                def wrong(route):
                    body = route.request.post_data_json
                    route.fulfill(json={'ok': True, 'object': 'project', 'id': body['id'] if field == 'budget' else '0'*26,
                                        'more': False, 'events': [{'kind': 'update', 'at': '2026-01-01T00:00:00.000Z', 'fields': [field]}]})
                p.route('**' + PATH, wrong, times=1)
                p.click(TOGGLE)
                p.wait_for_selector('.prjact-error')
                assert not p.locator('.prjact-event').count()
                p.click(TOGGLE)
            # A late refusal must not reset a different sheet, even if fetch ignored cancellation.
            p.evaluate('''() => {
              const original = window.fetch
              window.fetch = (url, opts) => new Promise(resolve => {
                window.fetch = original
                window.finish = () => resolve(new Response('{}', {status:403}))
                window.pendingSignal = opts.signal
              })
            }''')
            p.click(TOGGLE)
            p.wait_for_selector('.prjact-loading')
            p.click('.prjnav-task')
            assert p.evaluate('pendingSignal.aborted')
            p.evaluate('async () => { finish(); await new Promise(requestAnimationFrame) }')
            assert p.locator('[data-prjnav-kind=task]').count()
            p.click('#back')
        assert command('revoke' if owner else 'off')['unchanged']
        with p.expect_response('**/kybernos-db/projects'):
            p.click(TOGGLE)
        p.wait_for_selector('body[data-phase=forbidden]' if owner else 'body[data-phase=ready]')
        assert not p.locator(TOGGLE).count()
        if owner:
            assert 'Atelier Horizon' not in p.inner_text('body')
        assert command('on')['unchanged'] and not errors
        ctx.close()
        print(theme, role, 'OK')


if __name__ == '__main__':
    output = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    if output:
        output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        for case in [(1100, 'light'), (360, 'dark')]:
            with subprocess.Popen(['node', '--input-type=module', '-e', LAB], cwd=Path(__file__).resolve().parents[2],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as proc:
                try:
                    run(browser, proc, *case, output)
                finally:
                    if proc.poll() is None:
                        print('quit', file=proc.stdin, flush=True)
        browser.close()
