"""One host, two temporary businesses, three independent browser sessions."""
import json
from pathlib import Path
from subprocess import Popen, PIPE
from tempfile import mkdtemp
from playwright.sync_api import sync_playwright, expect


def post(page, path, body=None):
    return page.evaluate('''async ([url,data]) => {
      const r = await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
      return [r.status, await r.json()]
    }''', [path, body or {}])


def run(browser, url, fixtures):
    out = Path(mkdtemp(prefix='kb-team-screens-'))
    print(out)
    pages = {}
    errors = []
    for who, width, theme in [('alice', 1280, 'light'), ('ben', 390, 'dark'), ('cleo', 340, 'light')]:
        ctx = browser.new_context(viewport={'width': width, 'height': 850}, color_scheme=theme)
        ctx.add_cookies([dict(name='pilot', value=fixtures[who], url=url, httpOnly=True, sameSite='Strict')])
        page = ctx.new_page()
        pages[who] = page
        page.on('pageerror', lambda error: errors.append(str(error)))
        assert page.goto(url).status == 200
        expect(page.locator('.row')).to_have_count(3)
        expect(page.locator('#projects')).to_contain_text('Atelier Lune')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    a, b, c = pages.values()
    assert browser.new_context().request.get(url + '/me').status == 403
    expect(b.locator('#editor')).to_be_hidden()
    north = a.request.get(url + '/spaces/north').json()
    assert c.request.get(url + '/spaces/north').status == 404
    contact = next(x['id'] for x in north['contacts'] if x['name'] == 'Atelier Lune')
    edit = {'contact': contact, 'name': 'Invalide'}
    assert post(b, '/spaces/north/rename', edit)[0] == 403
    assert post(c, '/spaces/south/rename', edit)[0] == 400
    a.locator('#name').fill('Atelier Lune Studio')
    a.get_by_role('button', name='Enregistrer').click()
    for page in [a, b]:
        expect(page.locator('#projects')).to_contain_text('Atelier Lune Studio')
    b.reload()
    expect(b.locator('#projects')).to_contain_text('Atelier Lune Studio')
    c.reload()
    expect(c.locator('#projects')).to_contain_text('Atelier Lune')
    expect(c.locator('#projects')).not_to_contain_text('Atelier Lune Studio')
    for who, page in pages.items():
        page.screenshot(path=out / (who+'.png'), full_page=True)
    status, job = post(b, '/queue')
    assert status == 202 and post(c, '/resume', job)[0] == 404
    assert post(a, '/resume', job) == [200, {'total': 3}]
    assert post(a, '/resume', job)[0] == 404
    status, pending = post(b, '/queue')
    assert status == 202 and post(a, '/revoke')[0] == 200
    expect(b.locator('#state')).to_be_visible()
    expect(b.locator('section')).to_have_count(0)
    assert b.request.get(url + '/spaces/north').status == 403
    assert post(a, '/resume', pending) == [409, {'reason':'revoked'}]
    assert b.reload().status == 403
    assert a.request.get(url + '/spaces/north').status == 200
    assert not errors, errors
    print('PASS: live CRM update, reload, reader scope, tenant separation, job scope and revocation')


with Popen(['node','server.mjs','--synthetic'], cwd=Path(__file__).resolve().parent, stdin=PIPE, stdout=PIPE, text=True) as host:
    try:
        config = json.loads(host.stdout.readline())
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='chrome', headless=True)
            try:
                run(browser, **config)
            finally:
                browser.close()
    finally:
        host.stdin.close()
        host.wait(timeout=10)
        assert host.returncode == 0
