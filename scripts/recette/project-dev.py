"""One signed browser on a fresh local development install. No credentials in URLs or logs."""
import argparse
import json
import os
from pathlib import Path
import subprocess as sp
import tempfile
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
TREE = HERE.parents[1]
args = argparse.ArgumentParser()
args.add_argument('--output', type=Path)
args.add_argument('--interactive', action='store_true')
options = args.parse_args()


def verify(browser, env, root):
    host = '127.0.0.1:' + (root / 'sandbox.port').read_text().strip()
    assert host != '127.0.0.1:3080'
    origin = 'http://' + host
    pilot = origin + '/project-pilot/'
    ctx = browser.new_context(locale='fr-FR', viewport={'width': 1100, 'height': 850})
    assert ctx.request.get(pilot).status in (401, 403)
    code = "import {cookieDeSession} from './scripts/cdp-lib.mjs'; console.log(JSON.stringify(cookieDeSession(process.argv[1])))"
    def login(context):
        c = json.loads(sp.check_output(['node', '--input-type=module', '-e', code, host], cwd=TREE, env=env))
        assert c
        context.add_cookies([dict(url=origin, name=c['nom'], value=c['valeur'], httpOnly=True, sameSite='Strict')])
    login(ctx)
    p = ctx.new_page()
    p.set_default_timeout(6000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('response', lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None)
    assert p.goto(pilot).ok
    p.wait_for_selector('body[data-phase=off]')
    other = browser.new_context()
    login(other)
    for path in ('/project-pilot/state', '/projects', '/kybernos-db/projects'):
        assert other.request.get(origin + path).status in (401, 403), path
    other.close()
    assert ctx.request.post(pilot + 'review', headers={'Origin': 'https://example.invalid'}, data={'action': 'enable', 'revision': 0}).status == 403
    if options.interactive:
        print('Ready: local trial, close the tab to finish.', flush=True)
        p.wait_for_event('close', timeout=0)
        return

    def shot(name):
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if options.output:
            p.screenshot(path=options.output / (name + '.png'), full_page=True)
    p.click('a[href="/projects"]')
    p.wait_for_selector('body[data-phase=ready]')
    shot('projects')
    def edit():
        p.locator('button.name', has_text='Atelier Horizon').first.click()
        p.click('[data-prjed-object=project][data-prjed-op=update]')
        return p.locator('[data-prjed-key=budget]')
    budget = edit()
    assert float(budget.input_value()) == 900
    budget.fill('19000')
    p.click('.prjas-preview'); p.click('.prjas-confirm')
    p.wait_for_selector('#notices .tone-green')
    p.reload(); p.wait_for_selector('body[data-phase=ready]')
    assert float(edit().input_value()) == 19000
    p.click('.prjas-cancel'); p.click('#back')
    p.set_viewport_size({'width': 360, 'height': 810}); p.emulate_media(color_scheme='dark')
    shot('mobile'); p.click('a[href="/project-pilot/"]'); p.wait_for_selector('body[data-phase=off]')
    p.set_viewport_size({'width': 1100, 'height': 850}); p.emulate_media(color_scheme='light')
    assert p.is_disabled('#enable')
    def act(key):
        with p.expect_response(pilot + 'review') as result:
            p.click('#' + key)
        assert result.value.ok, (key, result.value.status)
        data = result.value.json()
        p.wait_for_selector(f'body[data-phase="{data["phase"]}"][data-stage="{data["stage"]}"]')
        return data
    p.check('#consent'); act('enable')
    for i in range(3):
        act('filter'); act('sort'); state = act('finish')
        assert state['phase'] == ('suggested' if i == 2 else 'manual')
    shot('suggestion')
    p.set_viewport_size({'width': 360, 'height': 810}); p.emulate_media(color_scheme='dark')
    rows = act('preview')['rows']
    assert [r['budget'] for r in rows] == [19000, 18000] and p.is_disabled('#accept')
    shot('preview'); p.check('#agree'); act('accept')
    assert act('open')['rows'] == rows
    result = act('finish')['measure']
    assert result['effect'] == dict(before=3, after=2, saved=1)
    shot('measure'); act('stop'); p.reload(); p.wait_for_selector('body[data-phase=stopped]')
    assert not errors, errors
    print('OK: signed session, denied second session and foreign origin, confirmed edit survives reload, private preview tracks edit, opt-in and stop.', result)


with tempfile.TemporaryDirectory(prefix='project-dev-') as tmp:
    root = Path(tmp).resolve()
    home = root / 'home' / '.dsh'
    env = dict(os.environ, KB_DEV_ROOT=str(root), KB_PROJECT_TRIAL=str(root), KB_DEV_PORT='3198',
               KB_DEV_TREE=str(TREE), KB_WORKTREE=str(TREE), KB_SANDBOX_ROOT=str(root), KB_SANDBOX_PORT='3198')
    def run(*cmd):
        sp.run(['bash', *cmd], cwd=TREE, env=env, check=True, stdout=sp.DEVNULL)
    run('scripts/sandbox/setup.sh')
    profile = home / 'profiles/web'
    package = profile / 'node_modules/@local/project-dev-pilot'
    package.mkdir()
    (package / 'index.mjs').symlink_to(HERE / 'project-dev-host.mjs')
    (package / 'package.json').write_text(json.dumps({'name': '@local/project-dev-pilot', 'main': './index.mjs'}))
    with (profile / 'cordis.patch.yml').open('a') as patch:
        patch.write("\n- insert:\n    - id: project-dev-pilot\n      name: '@local/project-dev-pilot'\n")
    try:
        run('scripts/sandbox/start.sh')
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='chrome', headless=not options.interactive)
            verify(browser, dict(env, DSH_HOME=str(home), HOME=str(home.parent)), root)
            browser.close()
    finally:
        run('scripts/dev-instance.sh', 'stop')
