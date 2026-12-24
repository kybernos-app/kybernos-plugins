"""Exercise the isolated Project page in installed Chrome. No persistent profile or network service is needed."""
import json
from pathlib import Path
import subprocess
import sys

from playwright.sync_api import sync_playwright

LAB = """
import { projectLab } from './scripts/lib-project-gate-test.mjs'
import { createInterface } from 'node:readline'
const lab = await projectLab(true, true, true, true, true)
try {
  console.log(JSON.stringify({ reader: lab.link('reader'), owner: lab.link('owner'), mobile: lab.link('owner') }))
  for await (const cmd of createInterface({ input: process.stdin })) {
    if (cmd === 'quit') break
    if (cmd === 'revoke') lab.revokeOwner()
    console.log(JSON.stringify({ unchanged: lab.unchanged(), changes: lab.changes() }))
  }
} finally { await lab.close() }
"""


def run(browser, proc, output):
    def command(cmd=None):
        if cmd:
            print(cmd, file=proc.stdin, flush=True)
        for line in proc.stdout:
            if line.startswith('{'):
                return json.loads(line)
        raise RuntimeError('Project fixture stopped')

    links = command()
    errors = []
    for role, width, theme in [('owner', 1100, 'light'), ('reader', 360, 'dark'), ('mobile', 360, 'dark')]:
        ctx = browser.new_context(locale='en-US' if role == 'reader' else 'fr-FR', color_scheme=theme,
                                  viewport={'width': width, 'height': 780})
        p = ctx.new_page()
        p.set_default_timeout(6000)
        p.on('pageerror', lambda e: errors.append('script error'))
        p.on('console', lambda m: errors.append('console error') if m.type == 'error' and '403' not in m.text else None)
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
                p.wait_for_function('window.scrollY === 0')
                p.screenshot(path=output / f'{role}-{name}.png', full_page=True)

        def start(obj, op):
            p.click(f'[data-prjed-object={obj}][data-prjed-op={op}]')
            p.wait_for_selector('.prjed-panel')

        def field(key):
            return p.locator(f'[data-prjed-key={key}]')

        def preview(*keys):
            p.click('.prjas-preview')
            p.wait_for_selector('.prjas-confirm')
            diff = p.locator('[data-prjed-diff]').evaluate_all('(rows) => rows.map(r => r.dataset.prjedDiff)')
            assert sorted(diff) == sorted(keys), diff

        def save():
            p.dblclick('.prjas-confirm')
            p.wait_for_selector('#notices .tone-green')
            p.wait_for_selector('body[data-view=detail]')

        def reopen():
            row = p.locator('button.name', has_text='Rénovation Agora')
            row.first.wait_for()
            assert row.count() == 1
            row.click()
            p.wait_for_selector('body[data-view=detail]')

        cards = p.locator('[data-prjvw-mode=cards]')
        assert cards.get_attribute('aria-pressed') == 'false'
        cards.click()
        names = p.locator('.prjvw-card button.name')
        if role == 'reader':
            assert not p.locator('[data-prjvw-field=budget]').count()
            assert 'Studio Azur' not in p.inner_text('body')
            assert not p.locator('.prjed-open').count()
            reopen()
            assert not p.locator('.prjed-open, .prjas-open').count()
            assert 'Budget' not in p.inner_text('body')
        elif role == 'owner':
            p.select_option('[data-prjvw-filter=sort]', 'progress')
            assert names.all_inner_texts() == ['Identité visuelle', 'Atelier Horizon', 'Portail partenaires']
            shot('cards')
            p.select_option('[data-prjvw-filter=sort]', 'title')
            assert names.first.inner_text() == 'Atelier Horizon'
            p.select_option('[data-prjvw-filter=health]', 'on_track')
            assert names.count() == 2
            p.select_option('[data-prjvw-filter=status]', 'planned')
            assert names.all_inner_texts() == ['Portail partenaires']
            names.first.click(); p.click('#back')
            assert names.count() == 1 and cards.get_attribute('aria-pressed') == 'true'
            p.fill('#search', 'absent'); assert not names.count()
            p.click('.prjvw-reset'); assert names.count() == 3 and not p.input_value('#search')
            names.filter(has_text='Atelier Horizon').click()
            start('project', 'update')
            assert 'étapes restantes' in p.inner_text('[data-rule-hints]')
            shot('load')
            field('progress').fill('0')
            assert 'départ <test>' in p.inner_text('[data-rule-hints]') and not p.locator('[data-rule-hints] test').count()
            field('title').fill('Draft')
            assert 'départ <test>' in p.inner_text('[data-rule-hints]')
            field('progress').fill('42')
            assert 'départ' not in p.inner_text('[data-rule-hints]')
            p.click('.prjas-cancel'); p.click('#back')
            start('project', 'create')
            field('progress').fill('0')
            assert 'départ' in p.inner_text('[data-rule-hints]')
            field('progress').fill('')
            p.click('.prjas-preview')
            assert field('title').get_attribute('aria-invalid') == 'true'
            field('title').fill('Brouillon')
            preview('title')
            p.click('.prjas-cancel')
            p.wait_for_selector('.prjed-panel', state='detached')
            assert command('check')['unchanged']
            start('project', 'create')
            field('title').fill('Rénovation Agora')
            clients = field('customer').locator('option')
            twins = clients.filter(has_text='Maison Alba').all_inner_texts()
            assert clients.count() == 4 and len(set(twins)) == 2
            customer = clients.filter(has_text='Studio Azur').get_attribute('value')
            field('customer').select_option(customer)
            field('status').select_option('in_progress')
            field('health').select_option('on_track')
            field('budget').fill('1250,50')
            field('progress').fill('101')
            field('currency').fill('eur')
            p.click('.prjas-preview')
            assert field('currency').get_attribute('aria-invalid') == 'true'
            assert field('progress').get_attribute('aria-invalid') == 'true'
            assert field('budget').input_value() == '1250,50'
            field('progress').fill('0')
            field('currency').fill('EUR')
            field('start_date').fill('2027-01-21')
            shot('form')
            keys = ('title', 'customer', 'status', 'health', 'progress', 'budget', 'currency', 'start_date')
            preview(*keys)
            assert 'Studio Azur' in p.inner_text('[data-prjed-diff=customer]')
            assert customer in p.inner_text('[data-prjed-diff=customer]')
            p.click('.prjed-amend')
            field('title').wait_for()
            assert field('budget').input_value() == '1250,50'
            field('progress').fill('15')
            preview(*keys)
            assert command('check')['unchanged']
            save()
            p.reload()
            p.fill('#search', 'studio azur')
            assert p.locator('button.name').count() == 1
            reopen()
            assert 'Studio Azur' in p.inner_text('[data-field=customer]')
            start('project', 'update')
            assert field('customer').input_value() == customer
            field('customer').select_option('')
            assert field('progress').input_value() == '15'
            assert field('budget').input_value().replace(',', '.') == '1250.5'
            field('progress').fill('42')
            field('health').select_option('at_risk')
            preview('progress', 'health', 'customer')
            shot('diff')
            save()
            assert command('check')['changes'] == 1
        else:
            p.select_option('[data-prjvw-filter=health]', 'at_risk')
            shot('cards')
            reopen()
            assert 'Studio Azur' not in p.inner_text('body')
            assert '42' in p.inner_text('body')
            start('project_task', 'create')
            field('title').fill('Valider le devis')
            field('status').select_option('done')
            assert 'Relis le dossier' in p.inner_text('[data-rule-hints]')
            shot('hint')
            field('status').select_option('todo')
            assert not p.inner_text('[data-rule-hints]')
            field('due_date').fill('2027-02-02')
            shot('form')
            preview('title', 'status', 'due_date', 'project')
            assert 'Rénovation Agora' in p.inner_text('[data-prjed-diff=project]')
            assert p.locator('[data-prjed-diff=project] small').evaluate(
                'el => { const r = document.createRange(); r.selectNodeContents(el); return r.getClientRects().length === 1 }')
            shot('preview')
            save()
            p.reload()
            reopen()
            assert p.inner_text('body').count('Valider le devis') == 1
            start('project_task', 'update')
            field('status').select_option('done')
            field('due_date').fill('')
            assert 'Relis le dossier' in p.inner_text('[data-rule-hints]')
            preview('status', 'due_date')
            save()
            p.reload()
            reopen()
            start('project_task', 'update')
            assert field('status').input_value() == 'done' and not field('due_date').input_value()
            field('title').fill('Never committed')
            preview('title')
            command('revoke')
            p.click('.prjas-confirm')
            p.wait_for_selector('body[data-phase=forbidden]')
            assert 'Agora' not in p.inner_text('body') and not p.locator('.prjed-panel').count()
            assert command('check')['changes'] == 2
        ctx.close()
        assert not errors, errors
        print(role, 'OK')


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run without -O: assertions are required')
    destination = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    if destination:
        destination.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        process = subprocess.Popen(['node', '--input-type=module', '-e', LAB], cwd=Path(__file__).resolve().parents[2],
                                   stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        try:
            run(chrome, process, destination)
        finally:
            chrome.close()
            if process.poll() is None:
                process.stdin.write('quit\n')
                process.stdin.close()
            try:
                assert process.wait(timeout=10) == 0
            except subprocess.TimeoutExpired:
                process.terminate()
                process.wait(timeout=5)
                raise
