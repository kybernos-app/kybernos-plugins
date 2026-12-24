"""Check task deadlines in Chrome with disposable SQLite and two local dates at one instant."""
import json
from pathlib import Path
import subprocess
import sys
from playwright.sync_api import sync_playwright

LAB = '''
import { projectLab } from './scripts/lib-project-gate-test.mjs'
import { createInterface } from 'node:readline'
const lab = await projectLab(true, false, true, true, false, null, { calendar: true, hideDue: true })
try {
  console.log(JSON.stringify({ reader: lab.link('reader'), owner: lab.link('owner') }))
  for await (const cmd of createInterface({ input: process.stdin })) {
    if (cmd === 'quit') break
    if (cmd === 'revoke') lab.revokeOwner()
    if (cmd === 'hide') lab.access.visible = false
    if (cmd === 'restore') lab.access.visible = true
    console.log(JSON.stringify({ unchanged: lab.unchanged() }))
  }
} finally { await lab.close() }
'''
MODE = '[data-prjvw-mode=calendar]'


def summary(p, role, theme, output):
    requests = []
    observe = lambda r: requests.append(r.method)
    p.on('request', observe)
    toggle = '.prjsum-toggle'
    panel = '.prjsum-panel'

    def facts(scope):
        assert p.locator(f'[data-prjsum-scope={scope}]').count() == 1 and not p.is_visible(panel)
        p.press(toggle, 'Enter')
        assert p.locator(toggle + ':focus').count() and p.is_visible(panel)
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        return p.locator('[data-prjsum-field]').evaluate_all('''nodes => Object.fromEntries(nodes.map(el =>
            [el.dataset.prjsumField, el.querySelector('dd').innerText.replace(/\\s/g,'')]))''')

    def shot(name):
        p.locator('.prjsum').evaluate('el => el.scrollIntoView({block:"center"})')
        if output:
            p.screenshot(path=output / f'{theme}-summary-{role}-{name}.png')

    owner = role == 'owner'
    total = facts('list')
    assert total['count'] == '3' and total['taskCount'] == '6' and total['risk'] == '1'
    if owner:
        assert total['budget'] == '21393€' and total['undated'] == '1'
    else:
        assert not {'budget', 'nextDue', 'undated'}.intersection(total)
    shot('list')
    p.fill('#search', 'Horizon')
    assert facts('list')['count'] == '1'
    p.click('[data-prjvw-mode=cards]')
    assert facts('list')['taskCount'] == '4'
    p.click('.prjvw-card button.name')
    project = facts('project')
    assert project['progress'] == '42%' and project['done'] == '0' and project['taskCount'] == '4'
    assert project['end_date'].startswith('14') and 'due_date' not in project
    if owner:
        assert project['nextDue'].startswith('1f') and project['budget'] == '17293€'
    else:
        assert not {'budget', 'nextDue', 'undated'}.intersection(project)
    shot('project')
    p.locator('.prjnav-task').filter(has_text='Validation <test>').click()
    task = facts('task')
    assert task['parentTitle'] == 'AtelierHorizon' and 'end_date' not in task and 'budget' not in task
    assert ('due_date' in task) == owner and not p.locator('test').count()
    if owner:
        assert task['due_date'].startswith('29')
    shot('task')
    p.click('#back'); p.click('#back')
    p.fill('#search', '')
    p.click('[data-prjvw-mode=list]')
    assert not p.is_visible(panel) and not requests
    assert p.evaluate('localStorage.length + sessionStorage.length') == 0
    p.remove_listener('request', observe)


def navigation(p, command, theme, output):
    def shot(name):
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if output:
            p.screenshot(path=output / f'{theme}-{name}.png', full_page=True)

    requests = []
    observe = lambda r: requests.append(r.method)
    p.on('request', observe)
    original = (p.url, p.title())
    p.click('[data-prjvw-mode=cards]')
    p.fill('#search', 'Horizon')
    p.select_option('[data-prjvw-filter=health]', 'at_risk')
    p.press('.prjvw-card button.name', 'Enter')
    p.press('.prjnav-customer', 'Enter')
    customer = '.prjnav-detail[data-prjnav-kind=customer]'
    p.wait_for_selector(customer)
    assert not p.locator('.prjsum-toggle').count()
    assert 'Maison Alba' in p.inner_text('body')
    assert p.locator('.prjnav-project').count() == 2
    assert 'Identité visuelle' not in p.inner_text(customer)
    shot('customer')
    p.locator('.prjnav-project').filter(has_text='Portail partenaires').press('Enter')
    assert p.inner_text('#title') == 'Portail partenaires'
    p.locator('.prjnav-task').filter(has_text='Atelier client').press('Enter')
    p.wait_for_selector('.prjnav-detail[data-prjnav-kind=task]')
    body = p.inner_text('body')
    assert all(s in body for s in ['Atelier client', 'Portail partenaires', '2028'])
    assert not p.locator('.prjed-open, .prjas-open').count()
    shot('task')
    p.keyboard.press('Escape')
    assert 'Atelier client' in p.inner_text('.prjnav-task:focus')
    p.click('#back')
    assert 'Portail partenaires' in p.inner_text('.prjnav-project:focus')
    p.keyboard.press('Escape')
    assert p.locator('.prjnav-customer:focus').count() and p.inner_text('#title') == 'Atelier Horizon'
    p.click('#back')
    assert p.input_value('#search') == 'Horizon' and p.input_value('[data-prjvw-filter=health]') == 'at_risk'
    assert p.inner_text('.prjvw-card button.name:focus') == 'Atelier Horizon'
    p.click('.prjvw-reset')
    p.get_by_text('Atelier Horizon', exact=True).first.click()
    p.click('.prjnav-customer')
    p.locator('.prjnav-project').filter(has_text='Atelier Horizon').click()
    p.click('#back')
    p.wait_for_selector('.prjvw-card button.name:focus')
    p.get_by_text('Atelier Horizon', exact=True).first.click()
    p.click('.prjnav-customer')
    assert not requests and original == (p.url, p.title())
    assert p.evaluate('localStorage.length + sessionStorage.length') == 0
    p.remove_listener('request', observe)
    assert command('hide')['unchanged']
    p.click('#refresh')
    p.wait_for_selector('body[data-phase=ready]')
    assert not p.locator('.prjnav-detail, .prjnav-customer').count() and 'Maison Alba' not in p.content()
    assert command('restore')['unchanged']
    p.reload()
    p.wait_for_selector('body[data-phase=ready]')
    p.get_by_text('Atelier Horizon', exact=True).first.click()
    p.locator('.related .prjed-open').first.click()
    p.fill('[data-prjed-key=title]', 'Pending draft')
    assert not p.locator('.prjsum-toggle').count()
    p.keyboard.press('Escape')
    assert p.get_attribute('#back', 'aria-disabled') == 'true'
    p.locator('#back').evaluate('el => el.click()')
    assert p.input_value('[data-prjed-key=title]') == 'Pending draft'
    for selector in ['.prjnav-task', '.prjnav-customer']:
        # Even programmatic activation while a panel is open must not discard the draft.
        p.locator(selector).evaluate_all('nodes => nodes.forEach(n => n.click())')
        assert p.input_value('[data-prjed-key=title]') == 'Pending draft'
    p.click('.prjas-preview')
    p.wait_for_selector('.prjas-confirm')
    p.locator('.prjnav-task, .prjnav-customer').evaluate_all('nodes => nodes.forEach(n => n.click())')
    assert 'Pending draft' in p.inner_text('.prjed-panel')
    p.click('.prjas-cancel')
    p.click('#back')
    assert command('state')['unchanged']


def run(browser, proc, width, theme, zone, today, output):
    def command(cmd=None):
        if cmd:
            print(cmd, file=proc.stdin, flush=True)
        for line in proc.stdout:
            if line.startswith('{'):
                return json.loads(line)
        raise RuntimeError('Fixture stopped')

    links = command()
    errors = []
    for role in ['reader', 'owner']:
        ctx = browser.new_context(locale='fr-FR', color_scheme=theme, timezone_id=zone,
                                  viewport={'width': width, 'height': 820})
        p = ctx.new_page()
        p.set_default_timeout(5000)
        p.on('pageerror', lambda e: errors.append('script error'))
        p.on('response', lambda r: errors.append(r.status) if r.status >= 400 and r.status != 403 else None)
        try:
            p.goto(links[role])
            p.wait_for_url('**/projects')
        except Exception:
            raise RuntimeError('Fixture login failed') from None
        p.wait_for_selector('body[data-phase=ready]')
        summary(p, role, theme, output)
        if role == 'reader':
            assert not p.locator(MODE).count()
            p.get_by_text('Atelier Horizon', exact=True).first.click()
            assert 'Validation <test>' in p.inner_text('.related') and '2028' not in p.inner_text('.related')
            assert not p.locator('.prjnav-customer').count() and 'Maison Alba' not in p.content()
            assert not p.locator('.prjact-toggle, .prjchat-toggle').count()
            p.locator('.prjnav-task').filter(has_text='Validation <test>').click()
            assert 'Validation <test>' in p.inner_text('body') and not p.locator('test').count()
            assert '2028' not in p.inner_text('.prjnav-detail') and not p.locator('.prjed-open').count()
            ctx.close()
            continue
        navigation(p, command, theme, output)
        # Freeze calendar time only after checking real server-issued approval deadlines.
        p.clock.set_fixed_time('2027-12-31T12:00:00Z')
        p.click(MODE)
        assert p.locator('.prjcal-day').count() == 29
        leap = p.locator('[data-prjcal-day="2028-02-29"]')
        assert leap.evaluate('el => el.cellIndex') == 1
        assert leap.locator('button').count() == 2 and not leap.locator('test').count()
        assert not p.locator('[data-prjcal-day="2028-02-14"] button').count()
        assert p.locator('.prjcal-undated .prjcal-title').all_text_contents() == ['À planifier']
        assert p.locator('.prjcal-grid .prjcal-task:visible').count() == 4
        assert p.locator('.prjcal-day:visible').count() == (29 if width > 760 else 3)
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if output:
            p.screenshot(path=output / f'{theme}.png', full_page=True)
        p.fill('#search', 'Horizon')
        assert leap.locator('.prjcal-title').all_text_contents() == ['Validation <test>']
        p.fill('#search', '')
        p.click('[data-prjcal-go=next]')
        target = p.locator('[data-prjcal-day="2028-03-01"] button')
        key = target.get_attribute('data-prjcal-task')
        target.press('Enter')
        assert p.inner_text('#title') == 'Atelier Horizon'
        assert p.locator('li:focus').get_attribute('data-prjcal-task') == key
        p.click('li:focus .prjnav-task')
        p.click('#back')
        assert p.locator('li:has(.prjnav-task:focus)').get_attribute('data-prjcal-task') == key
        p.click('li:has(.prjnav-task:focus) .prjed-open')
        p.click('.prjas-cancel')
        p.click('#back')
        assert p.locator('button:focus').get_attribute('data-prjcal-task') == key
        p.click('[data-prjcal-go=previous]')
        assert leap.is_visible()
        p.click('[data-prjcal-go=today]')
        assert p.get_attribute('[aria-current=date]', 'data-prjcal-day') == today
        # Exercise unusual response shapes separately from the real Gate checks above.
        def override(route):
            response = route.fetch()
            data = response.json()
            task = next(row for row in data['tasks'] if row['values']['title'] == 'Cadrage')
            task['values'].update(title='X' * 140, due_date=sample)
            data['tasks'] = [task]
            data['truncated'] = sample == 'hidden'
            if sample == 'hidden':
                del task['values']['due_date']
            elif sample == 'empty':
                data['tasks'] = []
            elif sample == 'denied':
                data['tasks'] = None
            route.fulfill(response=response, json=data)

        endpoint = '**/kybernos-db/projects'
        p.route(endpoint, override)
        for sample, direction in [('0001-01-01', 'previous'), ('9999-12-31', 'next')]:
            p.reload()
            p.click(MODE)
            assert p.get_attribute(f'[data-prjcal-go={direction}]', 'aria-disabled') == 'true'
            assert p.locator(f'[data-prjcal-day="{sample}"] button').is_visible()
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        for sample in ['hidden', 'empty', 'denied']:
            p.click('#refresh')
            p.wait_for_selector('body[data-phase=ready] [data-prjvw-mode=list][aria-pressed=true]')
            assert not p.locator('.prjcal-view, ' + MODE).count()
            p.get_by_text('Atelier Horizon', exact=True).first.click()
            state = {'hidden': 'list', 'empty': 'empty', 'denied': 'unavailable'}[sample]
            assert p.locator(f'[data-tasks={state}]').count() == 1
            p.click('.prjsum-toggle')
            assert p.locator('.prjsum-partial').count() == int(sample == 'hidden')
            assert p.locator('[data-prjsum-field=taskCount]').count() == int(sample != 'denied')
            assert not p.locator('[data-prjsum-field=nextDue], [data-prjsum-field=undated]').count()
            if sample == 'hidden':
                p.click('.prjnav-customer')
                assert p.locator('[data-prjnav-partial]').is_visible()
                p.click('#back')
                p.click('.prjnav-task')
                assert not p.locator('[data-field=due_date]').count()
                assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
                p.click('#back')
            p.click('#back')
        p.unroute(endpoint)
        p.click('#refresh')
        p.click(MODE)
        assert leap.is_visible()
        leap.locator('button').first.click()
        p.click('.prjnav-customer')
        p.wait_for_selector('.prjnav-detail')
        assert command('revoke')['unchanged']
        p.click('#refresh')
        p.wait_for_selector('body[data-phase=forbidden]')
        assert not p.locator('.prjcal-view, [data-prjcal-task], ' + MODE).count()
        assert 'Horizon' not in p.inner_text('body') and 'Maison Alba' not in p.content() and command('state')['unchanged']
        ctx.close()
    assert not errors, errors


if __name__ == '__main__':
    output = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    if output:
        output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        for case in [(1100, 'light', 'Pacific/Kiritimati', '2028-01-01'), (360, 'dark', 'America/Los_Angeles', '2027-12-31')]:
            with subprocess.Popen(['node', '--input-type=module', '-e', LAB], cwd=Path(__file__).resolve().parents[2],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as proc:
                try:
                    run(browser, proc, *case, output)
                    print(case, 'OK')
                finally:
                    if proc.poll() is None:
                        print('quit', file=proc.stdin, flush=True)
        browser.close()
