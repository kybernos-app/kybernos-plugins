"""Exercise Project suggestions through Gate on disposable data. No provider, account or profile required."""
import json
from pathlib import Path
import subprocess
import sys
from playwright.sync_api import sync_playwright

LAB = '''
import { projectLab } from './scripts/lib-project-gate-test.mjs'
import { proposeProjectView } from './packages/kybernos-plugin/project-view-native.mjs'
import { createInterface } from 'node:readline'
const calls = []
const llm = { async * stream ({ messages, signal }) {
  const prompt = messages[0].content[0].text
  if (/Atelier Horizon|Studio Atlas|17293|24000/.test(prompt)) throw Error('Unexpected record')
  calls.push(signal)
  if (prompt.endsWith('"Wait"')) {
    await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
    return
  }
  yield { type: 'text-delta', text: JSON.stringify({ name: 'Projets à risque', mode: 5, filters: [['statut', '=', 'À risque']], sort: [['budget', -1]] }) }
} }
const propose = opts => proposeProjectView({ ...opts, selectModel: () => ({ provider: 'fixture', model: 'fixture' }), llm })
const lab = await projectLab(true, true, true, true, true, propose)
try {
  console.log(JSON.stringify({ reader: lab.link('reader'), owner: lab.link('owner') }))
  for await (const cmd of createInterface({ input: process.stdin })) {
    if (cmd === 'quit') break
    if (cmd === 'revoke') lab.revokeOwner()
    console.log(JSON.stringify({ ...lab.viewState(), calls: calls.length, aborted: calls.filter(s => s.aborted).length }))
  }
} finally { await lab.close() }
'''


def run(browser, proc, output, theme, width):
    def command(cmd=None):
        if cmd:
            print(cmd, file=proc.stdin, flush=True)
        for line in proc.stdout:
            if line.startswith('{'):
                return json.loads(line)
        raise RuntimeError('Project fixture stopped')

    links = command()
    initial = command('state')
    for role in ['reader', 'owner']:
        ctx = browser.new_context(locale='fr-FR', color_scheme=theme, viewport={'width': width, 'height': 820})
        p = ctx.new_page()
        p.set_default_timeout(5000)
        errors = []
        p.on('pageerror', lambda e: errors.append(str(e)))
        try:
            p.goto(links[role])
            p.wait_for_url('**/projects')
        except Exception:
            raise RuntimeError('Fixture login failed') from None
        p.wait_for_selector('body[data-phase=ready]')

        def shot(name):
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
            if output:
                p.evaluate('window.scrollTo(0,0)')
                p.screenshot(path=output / f'{theme}-{name}.png', full_page=True)

        check(p, command, initial, role, shot)
        assert not errors, errors
        ctx.close()


def main():
    output = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    if output:
        output.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        for theme, width in [('light', 1100), ('dark', 360)]:
            with subprocess.Popen(['node', '--input-type=module', '-e', LAB], cwd=Path(__file__).resolve().parents[2],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as proc:
                try:
                    run(browser, proc, output, theme, width)
                    print(theme, 'OK')
                finally:
                    if proc.poll() is None:
                        print('quit', file=proc.stdin, flush=True)
        browser.close()


def check(p, command, initial, role, shot):
    if role == 'reader':
        assert not p.locator('.prjsv-ask, .prjsv-select').count()
        return
    p.click('.prjsv-ask')
    assert p.get_attribute('.prjsv-text', 'maxlength') == '700'
    p.fill('.prjsv-text', 'Wait')
    p.click('.prjas-preview')
    p.wait_for_selector('[data-step=previewing]')
    import time
    end = time.monotonic() + 2
    while not command('state')['calls']:
        assert time.monotonic() < end
    p.click('.prjas-cancel')
    p.fill('.prjsv-text', 'Affiche en cartes les projets à risque, par budget décroissant.')
    p.click('.prjas-preview')
    p.wait_for_selector('.prjas-confirm')
    assert p.locator('.prjsv-project').all_text_contents() == ['Studio Atlas', 'Atelier Horizon']
    assert command('state')['aborted'] == 1
    shot('preview')
    with p.expect_response('**/kybernos-db/project-views'):
        p.click('.prjas-cancel')
    assert command('state')['views'] == initial['views']
    p.click('.prjsv-ask')
    p.fill('.prjsv-text', 'Affiche en cartes les projets à risque, par budget décroissant.')
    p.click('.prjas-preview')
    p.wait_for_selector('.prjas-confirm')
    p.dblclick('.prjas-confirm')
    p.wait_for_selector('[data-prjsv-kind=cards]')
    saved = command('state')
    assert saved['records'] == initial['records'] and len(saved['views']) == len(initial['views']) + 1
    assert all(v in saved['views'] for v in initial['views'])
    key = p.get_attribute('.prjsv-view', 'data-prjsv-id')
    p.click('.prjsv-all')
    p.reload(); p.select_option('.prjsv-select', key)
    p.wait_for_selector('[data-prjsv-kind=cards]')
    body = p.inner_text('.prjsv-view')
    assert body.index('Studio Atlas') < body.index('Atelier Horizon') and 'Portail partenaires' not in body
    shot('reopened')
    command('revoke'); p.reload(); p.wait_for_selector('body[data-phase=forbidden]')
    p.wait_for_function("!document.body.innerText.includes('Studio Atlas')")
    assert command('state') == saved


if __name__ == '__main__':
    main()
