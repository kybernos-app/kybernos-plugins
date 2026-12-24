"""Exercise two local Gate sessions with private messages on disposable SQLite."""
import json
from pathlib import Path
import subprocess
import sys
from playwright.sync_api import sync_playwright

LAB = '''
import { projectLab } from './scripts/lib-project-gate-test.mjs'
import { createInterface } from 'node:readline'
import { randomUUID } from 'node:crypto'
const lab = await projectLab(true, false, true, false, false, null, { chat: true, history: true, hideDue: true, personal: true })
try {
  console.log(JSON.stringify({ reader: lab.link('reader'), owner: lab.link('owner') }))
  for await (const cmd of createInterface({ input: process.stdin })) {
    if (cmd === 'quit') break
    if (cmd === 'revoke') lab.revokeOwner()
    if (cmd === 'rotate') lab.access.epoch = randomUUID()
    if (cmd === 'restrict') lab.access.people = lab.access.people.slice(0, 1)
    console.log(JSON.stringify({ unchanged: lab.unchanged(), messages: lab.access.messages() }))
  }
} finally { await lab.close() }
'''
PATH = '/kybernos-db/project-discussion'
TOGGLE = '.prjchat-toggle'
INPUT = '.prjchat-input'
POST = '.prjchat-post'
MESSAGE = '.prjchat-message'
AUDIENCE = '.prjchat-audience'
TEXT = 'Relire <test> & confirmer avec @Kaby.'


def run(browser, proc, width, theme, output):
    def command(cmd=None):
        if cmd:
            print(cmd, file=proc.stdin, flush=True)
        for line in proc.stdout:
            if line.startswith('{'):
                return json.loads(line)
        raise RuntimeError('Fixture stopped')

    def check(count, cmd='state'):
        assert command(cmd) == {'unchanged': True, 'messages': count}

    def shot(p, label):
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if output:
            p.locator('.prjchat').evaluate('el => el.scrollIntoView({block:"center"})')
            p.screenshot(path=output / f'{theme}-{label}.png')

    links = command()
    errors, requests, pages = [], [], {}
    for role in ['reader', 'owner']:
        ctx = browser.new_context(locale='fr-FR', color_scheme=theme, timezone_id='Europe/Paris',
                                  viewport={'width': width, 'height': 820})
        p = pages[role] = ctx.new_page()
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
    reader = pages['reader']
    p = pages['owner']
    p.locator('.related .prjed-open').first.click()
    p.fill('[data-prjed-key=title]', 'Draft')
    p.locator(TOGGLE).evaluate_all('nodes => nodes.forEach(n => n.click())')
    assert p.input_value('[data-prjed-key=title]') == 'Draft' and not requests
    p.click('.prjas-cancel')
    p.click(TOGGLE)
    p.wait_for_selector(INPUT)
    assert all(name in p.inner_text(AUDIENCE) for name in ['Lina Martin', 'Sam Noël'])
    p.fill(INPUT, 'Draft')
    p.click('.prjact-toggle')
    p.wait_for_selector('.prjact-event')
    p.click('.prjsum-toggle')
    assert 'Draft' not in p.inner_text('.prjsum-panel') and 'Lina Martin' not in p.inner_text('.prjsum-panel')
    assert p.input_value(INPUT) == 'Draft' and p.locator('.prjact-event').count() == 20
    p.click('.prjsum-toggle'); p.click('.prjact-toggle')
    p.focus(INPUT)
    p.keyboard.press('Enter')
    p.keyboard.press('Escape')
    p.locator('#back, .prjnav-task, .prjed-open, #refresh, .prjpf-star').evaluate_all('nodes => nodes.forEach(n => n.click())')
    assert p.input_value(INPUT).strip() == 'Draft' and len(requests) == 1
    p.click('.prjchat-cancel')
    check(0)
    if not p.locator(INPUT).is_visible():
        p.click(TOGGLE)
    p.fill(INPUT, TEXT)
    p.locator(POST).evaluate('el => { el.click(); el.click() }')
    p.wait_for_selector(MESSAGE)
    assert len([r for r in requests if r['action'] == 'post']) == 1
    assert TEXT in p.inner_text(MESSAGE) and not p.locator('test').count()
    check(1)
    shot(p, 'owner')
    reader.click(TOGGLE)
    reader.wait_for_selector(MESSAGE)
    assert TEXT in reader.inner_text(MESSAGE) and not reader.locator(INPUT + ', ' + POST).count()
    shot(reader, 'reader')
    p.click('.prjnav-task')
    p.click(TOGGLE)
    p.wait_for_selector(INPUT)
    assert not p.locator(MESSAGE).count()
    p.fill(INPUT, 'Vérifier le dossier.')
    # Commit once, lose the response, then explicitly retry the same intent.
    def lose(route):
        assert route.fetch().json()['ok']
        route.abort()
    p.route('**' + PATH, lose, times=1)
    p.click(POST)
    p.wait_for_selector('.prjchat-error')
    check(2)
    p.click(POST)
    p.wait_for_selector(MESSAGE)
    assert requests[-1] == requests[-2] and p.locator(MESSAGE).count() == 1
    check(2)
    p.fill(INPUT, 'Bound to the previous audience')
    check(2, 'rotate')
    p.click('.prjchat-reload')
    p.wait_for_selector('.prjchat-changed')
    assert not p.locator(INPUT).is_editable() and p.get_attribute(POST, 'aria-disabled') == 'true'
    p.locator(POST).evaluate('el => el.click()')
    p.click('.prjchat-cancel')
    check(2)
    p.fill(INPUT, 'Do not publish to another group')
    check(2, 'restrict')
    with p.expect_response('**/kybernos-db/projects'):
        p.click(POST)
    p.wait_for_selector('body[data-phase=ready]')
    assert not p.locator(MESSAGE).count() and 'Do not publish' not in p.inner_text('body')
    reader.click(TOGGLE)
    with reader.expect_response('**/kybernos-db/projects'):
        reader.click(TOGGLE)
    reader.wait_for_selector('body[data-phase=ready]')
    assert TEXT not in reader.inner_text('body')
    if not p.locator(TOGGLE).is_visible():
        p.get_by_text('Atelier Horizon', exact=True).first.click()
    p.click(TOGGLE)
    p.wait_for_selector(INPUT)
    assert not p.locator(MESSAGE).count() and 'Sam Noël' not in p.inner_text(AUDIENCE)
    p.fill(INPUT, 'Revoked')
    check(2, 'revoke')
    p.click(POST)
    p.wait_for_selector('body[data-phase=forbidden]')
    assert not p.locator(INPUT).count() and not errors
    check(2)
    for page in pages.values():
        page.context.close()
    print(theme, 'OK')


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
