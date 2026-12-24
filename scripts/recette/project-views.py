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
const personal = process.argv[1] === '--personal'
const lab = await projectLab(true, true, true, true, true, propose, { personal, manage: personal })
try {
  console.log(JSON.stringify({ reader: lab.link('reader'), owner: lab.link('owner') }))
  for await (const cmd of createInterface({ input: process.stdin })) {
    if (cmd === 'quit') break
    if (cmd === 'revoke') lab.revokeOwner()
    if (cmd === 'hide') lab.access.allowed = false
    if (cmd === 'restore') lab.access.allowed = true
    console.log(JSON.stringify({ ...lab.viewState(), calls: calls.length, aborted: calls.filter(s => s.aborted).length }))
  }
} finally { await lab.close() }
'''


def run(browser, proc, output, theme, width, personal=False):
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

        if personal:
            check_personal(p, command, initial, role, shot)
        else:
            assert not p.locator('.prjpf-select, .prjpf-only').count()
            check(p, command, initial, role, shot)
        assert not errors, errors
        ctx.close()


def main():
    personal = '--personal' in sys.argv[1:]
    output = next((Path(arg) for arg in sys.argv[1:] if arg != '--personal'), None)
    if output:
        output.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        for theme, width in [('light', 1100), ('dark', 360)]:
            with subprocess.Popen(['node', '--input-type=module', '-e', LAB, '--'] + (['--personal'] if personal else []), cwd=Path(__file__).resolve().parents[2],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as proc:
                try:
                    run(browser, proc, output, theme, width, personal)
                    print(theme, 'OK')
                finally:
                    if proc.poll() is None:
                        print('quit', file=proc.stdin, flush=True)
        browser.close()


def check_personal(p, command, initial, role, shot):
    endpoint = '**/kybernos-db/project-preferences'
    select = '.prjpf-select'

    def choose(key):
        with p.expect_response(endpoint) as response:
            p.select_option(select, key)
        assert response.value.json()['ok']
        p.wait_for_selector(select + ':enabled')
        assert p.input_value(select) == key

    assert p.input_value(select) == ''
    p.click('.prjpf-only')
    assert not p.locator('#content [data-id]').count()
    p.click('.prjvw-reset')
    stale = p.context.new_page()
    stale.set_default_timeout(5000)
    stale.goto(p.url)
    stale.wait_for_selector(select)
    p.get_by_text('Atelier Horizon', exact=True).first.click()
    assert p.get_attribute('.prjpf-star', 'aria-pressed') == 'false'
    p.click('.prjpf-star')
    p.wait_for_selector('.prjpf-star[aria-pressed=true]:enabled')
    shot(role + '-star')
    with stale.expect_response(endpoint) as response:
        stale.select_option(select, 'mode:cards')
    assert response.value.json()['error'] == 'changed'
    stale.wait_for_selector('#notices .tone-red')
    assert stale.input_value(select) == ''
    stale.close()
    p.click('#back')
    p.click('.prjpf-only')
    assert p.locator('#content [data-id]').count() == 1
    p.fill('#search', 'Portail')
    assert not p.locator('#content [data-id]').count()
    p.fill('#search', '')
    choose('mode:cards')
    assert p.get_attribute('[data-prjvw-mode=list]', 'aria-pressed') == 'true'
    p.reload()
    p.wait_for_selector('[data-prjvw-mode=cards][aria-pressed=true]')
    p.click('.prjpf-only')
    assert p.locator('#content [data-id]').count() == 1 and 'Atelier Horizon' in p.inner_text('#content')
    assert p.evaluate('localStorage.length + sessionStorage.length') == 0
    shot(role + '-favorites')
    assert command('state') == initial
    if role == 'reader':
        assert not p.locator('option[value="mode:calendar"], .prjsv-ask').count()
        return
    choose('mode:calendar')
    p.reload()
    p.wait_for_selector('.prjcal-view')
    p.click('.prjsv-ask')
    p.fill('.prjsv-text', 'Affiche en cartes les projets à risque, par budget décroissant.')
    p.click('.prjas-preview')
    p.click('.prjas-confirm')
    key = p.get_attribute('.prjsv-view', 'data-prjsv-id')
    saved = command('state')
    assert len(saved['views']) == len(initial['views']) + 1 and saved['records'] == initial['records']
    p.click('.prjsv-all')
    choose('view:' + key)
    p.reload()
    assert p.get_attribute('.prjsv-view', 'data-prjsv-id') == key
    assert 'Portail partenaires' not in p.inner_text('.prjsv-view')
    shot('opening')
    def control(op):
        return '.prjmg-open[data-prjmg-op=' + op + ']'

    def preview(op, name=None):
        p.click(control(op))
        if name:
            p.fill('.prjmg-name', name)
            p.click('.prjas-preview')
        p.wait_for_selector('.prjmg-diff')
        assert p.locator('.prjsv-project').all_text_contents() == ['Studio Atlas', 'Atelier Horizon']
        if name:
            assert name in p.inner_text('.prjmg-diff .prjas-after')

    def confirm(pinned=False):
        p.dblclick('.prjas-confirm')
        p.wait_for_selector(control('unpin' if pinned else 'pin'))
        assert p.input_value(select) == 'view:' + key
        return p.get_attribute('.prjsv-view', 'data-prjsv-id')

    renamed = 'Suivi des risques'
    preview('rename', renamed)
    shot('rename')
    p.click('.prjas-cancel')
    p.wait_for_selector(control('rename') + ':focus')
    assert command('state') == saved
    preview('rename', renamed)
    assert confirm() == key
    preview('pin')
    shot('pin')
    assert confirm(True) == key
    preview('duplicate', 'Copie des risques')
    copy = confirm()
    assert copy != key
    source = next(v for v in saved['views'] if v['id'] == key)
    expected = initial['views'] + [dict(source, name=renamed, fav=True), dict(source, id=copy, name='Copie des risques', fav=False)]
    assert command('state')['views'] == expected
    p.reload()
    p.wait_for_selector(control('unpin'))
    assert p.get_attribute('.prjsv-view', 'data-prjsv-id') == key
    assert renamed in p.inner_text('.prjsv-view')
    preview('unpin')
    assert confirm() == key
    saved = command('state')
    expected[-2]['fav'] = False
    assert saved['views'] == expected and saved['calls'] == 1 and saved['records'] == initial['records']
    command('hide')
    p.reload()
    p.wait_for_selector('[data-prjvw-mode=list][aria-pressed=true]')
    assert p.input_value(select) == 'unavailable' and key not in p.content()
    choose('')
    command('restore')
    p.reload()
    p.wait_for_selector('[data-prjvw-mode=list][aria-pressed=true]')
    command('revoke')
    p.select_option(select, 'mode:cards')
    p.wait_for_selector('body[data-phase=forbidden]')
    assert not p.locator('.prjpf-select, .prjpf-only, [data-id]').count()
    assert command('state') == saved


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
    p.click('.prjsum-toggle')
    assert p.inner_text('[data-prjsum-field=count] dd') == '2'
    assert not p.locator('[data-prjsum-field=taskCount]').count()
    assert ''.join(p.inner_text('[data-prjsum-field=budget] dd').split()) == '41293€'
    assert 'vue enregistrée' in p.inner_text('.prjsum-scope')
    p.click('.prjsum-toggle')
    assert not p.locator('.prjmg-open').count()
    p.get_by_text('Atelier Horizon', exact=True).first.click()
    p.click('.prjnav-task')
    assert 'Revue du dossier' in p.inner_text('body')
    p.click('#back'); p.click('#back')
    assert p.get_attribute('.prjsv-view', 'data-prjsv-id') == key
    assert 'Atelier Horizon' in p.inner_text('.prjsv-view button:focus')
    # A title-only view must not contribute any hidden field to its summary.
    def narrow(route):
        response = route.fetch()
        data = response.json()
        data['view']['columns'] = ['title']
        route.fulfill(response=response, json=data)
    p.click('.prjsv-all')
    p.route('**/kybernos-db/project-views', narrow, times=1)
    p.select_option('.prjsv-select', key)
    p.click('.prjsv-view .prjsum-toggle')
    assert p.locator('[data-prjsum-field]').count() == 1 and p.inner_text('[data-prjsum-field=count] dd') == '2'
    command('revoke'); p.reload(); p.wait_for_selector('body[data-phase=forbidden]')
    p.wait_for_function("!document.body.innerText.includes('Studio Atlas')")
    assert command('state') == saved


if __name__ == '__main__':
    main()
