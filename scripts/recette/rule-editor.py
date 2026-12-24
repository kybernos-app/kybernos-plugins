"""Open a temporary owner-only rule editor, with no persistent profile or real records."""
import argparse
from contextlib import contextmanager
import json
from pathlib import Path
import subprocess

from playwright.sync_api import sync_playwright

LAB = '''
import { editorLab } from './scripts/lib-rule-editor-test.mjs'
import { createInterface } from 'node:readline'
const lab = await editorLab()
try {
  console.log(JSON.stringify({ origin: lab.origin, session: lab.session }))
  for await (const cmd of createInterface({ input: process.stdin })) {
    if (cmd === 'quit') break
    if (cmd === 'revoke') lab.revoke()
    console.log(JSON.stringify({ version: lab.db.info().version, rules: lab.db.recordRules('project'), history: lab.db.hasRuleHistory() }))
  }
} finally { await lab.close() }
'''


@contextmanager
def fixture():
    with subprocess.Popen(['node', '--input-type=module', '-e', LAB], cwd=Path(__file__).resolve().parents[2],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as proc:
        def command(cmd=None):
            if cmd:
                print(cmd, file=proc.stdin, flush=True)
            for line in proc.stdout:
                if line.startswith('{'):
                    return json.loads(line)
            raise RuntimeError('Editor fixture stopped')
        try:
            yield command(), command
        finally:
            if proc.poll() is None:
                proc.stdin.close()
                proc.wait(timeout=10)


def open_editor(browser, lab, width, theme):
    ctx = browser.new_context(locale='fr-FR', color_scheme=theme, viewport={'width': width, 'height': 850})
    ctx.add_cookies([{'url': lab['origin'], 'name': 'editor', 'value': lab['session'], 'httpOnly': True, 'sameSite': 'Strict'}])
    page = ctx.new_page()
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('response', lambda r: errors.append(r.status) if r.status >= 400 else None)
    with page.expect_response(lab['origin'] + '/state') as response:
        page.goto(lab['origin'])
    assert response.value.ok and not errors, errors
    return page, errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--interactive', action='store_true', help='Keep the temporary window open until you close it.')
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    if not __debug__:
        raise RuntimeError('Assertions are required')
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=not args.interactive)
        try:
            for width, theme in [(1100, 'light'), (360, 'dark')]:
                with fixture() as (lab, command):
                    page, errors = open_editor(browser, lab, width, theme)
                    if args.interactive:
                        page.wait_for_event('close', timeout=0)
                        break
                    check(page, command, args.output, theme)
                    assert not errors, errors
                    page.context.close()
                    print(theme, 'OK')
        finally:
            browser.close()


def check(page, command, output, theme):
    def shot(name):
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if output:
            output.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=output / f'{theme}-{name}.png', full_page=True)

    def approve():
        assert page.is_disabled('#confirm')
        page.check('#agree')
        with page.expect_response('**/state'):
            page.click('#confirm')
        page.wait_for_selector('#add-rule')

    page.wait_for_selector('#add-rule')
    state = command('state')
    assert not state['rules']
    shot('initial')
    page.select_option('#table', 'project_task')
    page.select_option('#table', 'project')
    page.click('#add-rule')
    page.select_option('#rule-event', 'beforeUpdate')
    page.select_option('#rule-field', 'progress')
    page.select_option('#rule-op', 'eq')
    page.fill('#rule-value', '13')
    page.fill('#rule-message', 'Vérifie les étapes <test>.')
    shot('form')
    page.click('#rule-save')
    page.fill('[data-side=before][data-field=progress]', '0')
    page.fill('[data-side=after][data-field=progress]', '13')
    page.click('#simulate')
    page.wait_for_selector('[data-effect]')
    assert page.evaluate("document.querySelector('#review-title').getBoundingClientRect().top >= document.querySelector('header').getBoundingClientRect().bottom")
    assert '<test>' in page.inner_text('#review-after') and not page.locator('test').count()
    assert command('state') == state
    shot('preview')
    with page.expect_response('**/cancel'):
        page.click('#back')
    assert command('state') == state
    page.click('#simulate'); page.wait_for_selector('#agree'); approve()
    saved = command('state')
    assert saved['history'] and len(saved['rules']) == 1 and saved['version'] == state['version'] + 1
    page.reload(); page.wait_for_selector('[data-mark=same]')
    page.click('#remove-' + saved['rules'][0]['id'])
    page.click('#simulate'); page.wait_for_selector('#agree'); approve()
    last = command('state')
    assert not last['rules'] and last['history'] and last['version'] == saved['version'] + 1


if __name__ == '__main__':
    main()
