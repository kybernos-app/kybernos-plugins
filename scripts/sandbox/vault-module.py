"""Chrome acceptance for the dedicated sandbox only. Never use an owner's cookie/profile."""
import os
import re
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

host = os.environ['KB_HOST']
state = Path(os.environ['KB_SANDBOX_STATE']).resolve()
if host != '127.0.0.1:3194' or state != Path.home() / '.kybernos-sandbox/vault-module-ui':
    raise SystemExit('Expected the dedicated vault-module-ui sandbox')
base = 'http://' + host
cookie = subprocess.check_output(['node', '--input-type=module', '-e', "import {cookieDeSession} from './scripts/cdp-lib.mjs';const c=cookieDeSession(process.env.KB_HOST);console.log(c.nom+' '+c.valeur)"], env=dict(os.environ, HOME=str(state / 'home')), text=True).strip().split(' ')
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome')
    context = browser.new_context(viewport={'width': 1500, 'height': 920})
    context.add_cookies([dict(name=cookie[0], value=cookie[1], url=base, httpOnly=True)])
    context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base + '/') else route.abort())
    p = context.new_page()
    p.set_default_timeout(5000)
    errors = []
    p.on('pageerror', lambda e: errors.append(e.name))
    writes = []
    p.on('request', lambda r: writes.append(r.url.split('/')[-1]) if r.method == 'POST' and '/kybernos-vault/' in r.url else None)
    p.on('response', lambda r: errors.append((r.url.split('?')[0],r.status)) if r.status >= 400 and '/screens/' in r.url else None)
    p.goto(base, wait_until='networkidle')
    print('seams', p.evaluate("[typeof window.__KB_TABLES__?.Vault,window.__KB_LAUNCHER__?.list().some(t=>t.id==='vault')]"))
    apps = p.get_by_text('Applications', exact=True)
    apps.first.click()
    tile = p.locator('.khh-app').filter(has_text='Vault')
    tile.scroll_into_view_if_needed()
    p.screenshot(path=state / 'launcher.png')
    tile.click()
    p.frame_locator('iframe[src*="vault.html"]').locator('#side [data-a="nav:home"]').wait_for()
    assert p.locator('[data-kb-page="vault"] iframe').count() == 1
    f = p.frame_locator('iframe[src*="vault.html"]')
    def act(a): return f.locator('[data-a="'+a+'"]').first
    def snap(name):
        p.mouse.move(2, 2)
        assert not f.locator('#vshown,#vkit').count()
        assert not f.locator('#side svg:empty,#main svg:empty').count(), name
        f.locator('#toast').wait_for(state='hidden')
        for root in [p, f]:
            root.locator('body').evaluate('el => Promise.all(el.ownerDocument.getAnimations().filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})))')
        p.screenshot(path=state / (name + '.png'))
    def entries():
        reply = context.request.get(base + '/kybernos-vault/list').json()
        assert reply['ok']
        return reply['entries']
    assert f.locator('#side [data-a^="nav:"]').count() == 5
    expect(f.locator('#side [data-a="brush"]')).to_be_visible()
    assert not p.locator('[role="dialog"]:visible').count()
    assert not errors
    test_name = 'Pilot inventory'
    if entries():
        raise SystemExit('Refusing to modify a non-empty vault. Use a fresh dedicated sandbox.')
    if not entries():
        snap('empty')
        act('vanew').click()
        act('vakind:apikey').click()
        f.locator('#vf-name').fill(test_name)
        f.locator('#vf-origin0').fill('https://api.scaleway.com')
        f.locator('#vf-value').fill('invented-only-1234')
        act('vasave:apikey||all').click()
        act('mkpage:who').wait_for()
    item = next(x for x in entries() if x['name'] in (test_name, 'Paris inventory'))
    key = item['id']
    act('nav:Item').click()
    for kind in ['login','s3','card','secret','apikey']:
        act('vanew').click()
        act('vakind:' + kind).click()
        expect(f.locator('#vf-name')).to_be_visible()
        f.locator('#vf-name').fill('Never saved')
        p.keyboard.press('Escape')
        expect(f.locator('#vf-name')).to_have_count(0)
    assert not any(x['name'] == 'Never saved' for x in entries())
    act('openRec:Item/'+key).click()
    act('vachg:'+key).click()
    expect(f.locator('#vf-value')).to_have_value('')
    new_name = 'Paris inventory' if item['name'] == test_name else test_name
    f.locator('#vf-name').fill(new_name)
    act('vasave:apikey|'+key+'|all').click()
    expect(f.locator('.mhero')).to_contain_text(new_name)
    assert any(x['id'] == key and x['name'] == new_name for x in entries())
    frame = next(frame for frame in p.frames if 'vault.html' in frame.url)
    frame.goto(frame.url, wait_until='networkidle')
    act('nav:Item').click()
    expect(f.locator('#main')).to_contain_text(new_name)
    act('openRec:Item/'+key).click()
    snap('overview')
    marker = 'invented-only-1234'
    act('vasee:'+key+'|value').click()
    act('close').click()
    assert 'reveal' not in writes
    act('vasee:'+key+'|value').click()
    act('vaconfirm:'+key+'|value|show').click()
    f.locator('#vshown').wait_for()
    assert f.locator('#vshown').input_value() == marker and marker not in frame.content()
    p.keyboard.press('Escape')
    expect(f.locator('#vshown')).to_have_count(0)
    assert marker not in frame.content() and marker not in frame.evaluate('JSON.stringify(MK.recs)')
    act('vasee:'+key+'|value').click()
    act('vaconfirm:'+key+'|value|show').click()
    f.locator('#vshown').wait_for()
    f.locator('#vshown').wait_for(state='detached', timeout=11500)
    assert marker not in context.request.get(base + '/kybernos-vault/activity').text()
    act('mkpage:who').click()
    ws = f.locator('[data-k^="workspace:"]').first
    if ws.get_attribute('aria-checked') == 'false':
        ws.click()
        expect(ws).to_have_attribute('aria-checked','true')
    expect(ws).to_be_enabled()
    ws.click()
    act('mksure').wait_for()
    act('close').click()
    assert any(g.startswith('workspace:') for g in next(x for x in entries() if x['id']==key)['access'])
    snap('permissions')
    ws.click()
    act('mksure').click()
    expect(ws).to_have_attribute('aria-checked','false')
    assert next(x for x in entries() if x['id']==key)['access'] == ['chats']
    act('nav:vsec').click()
    act('vaimp').click()
    f.locator('#vcsv').set_input_files({'name':'test.csv','mimeType':'text/csv','buffer':b'name,url,username,password\nStudio,https://studio.example,example,invented-only-1234\n'})
    expect(f.locator('#vimportconfirm')).to_be_enabled()
    assert marker not in frame.content()
    act('close').click()
    expect(f.locator('#vcsv')).to_have_count(0)
    assert 'kit' not in writes and writes.count('import') == 1
    for kind, name in [('secret','Studio notes'), ('apikey','Maps key')]:
        if any(x['name'] == name for x in entries()): continue
        act('nav:Item').click()
        act('vanew').click()
        act('vakind:' + kind).click()
        f.locator('#vf-name').fill(name)
        f.locator('#vf-value').fill(marker)
        act('vasave:'+kind+'||all').click()
        expect(f.locator('.mhero')).to_contain_text(name)
    for page in ['Item','Event','vbra','vsec','home']:
        act('nav:'+page).click()
        assert marker not in frame.content()
        snap(page)
    print('Verified launch, edits, reload, private display, access scope, CSV preview, five screens')
    frame.goto(frame.url.replace('lang=en','lang=fr'), wait_until='networkidle')
    expect(f.locator('#side')).to_contain_text('Sécurité')
    snap('accueil')
    act('nav:Élément').click()
    snap('elements')
    act('openRec:Élément/'+key).click()
    act('mkpage:who').click()
    expect(f.locator('#main')).to_contain_text('Automatisations')
    snap('acces')
    act('nav:home').click()
    p.set_viewport_size({'width':390, 'height':844})
    p.wait_for_function('document.querySelector("iframe[src*=vault]").getBoundingClientRect().width > 320')
    expect(act('menu')).to_be_visible()
    p.wait_for_function('document.elementFromPoint(160,400)?.tagName === "IFRAME"')
    snap('phone')
    act('menu').click()
    expect(f.locator('body')).to_have_class(re.compile(r'\bnav\b'))
    snap('phone-menu')
    act('nav:Élément').click()
    act('openRec:Élément/'+key).click()
    snap('phone-item')
    p.set_viewport_size({'width':1500,'height':920})
    frame.goto(frame.url.replace('lang=fr','lang=en'), wait_until='networkidle')
    q = context.new_page()
    q.on('pageerror',lambda e: errors.append(e.name))
    q.set_viewport_size({'width':1280,'height':900})
    q.emulate_media(color_scheme='light')
    direct = base + '/kybernos-db/screens/vault.html?app=vault&lang=fr'
    q.goto(direct,wait_until='networkidle')
    expect(q.locator('#side')).to_contain_text('Sécurité')
    q.screenshot(path=state/'clair.png')
    q.locator('[data-a="nav:Élément"]').click()
    q.screenshot(path=state/'liste.png')
    q.set_extra_http_headers({'x-kybernos-tunnel':'1'})
    q.reload(wait_until='networkidle')
    expect(q.locator('#main')).to_contain_text('Lecture seule')
    q.locator('[data-a="nav:Élément"]').click()
    assert q.locator('[data-a="vanew"]').count()==0
    q.locator('[data-a="openRec:Élément/'+key+'"]').first.click()
    assert not q.locator('[data-a^="vasee:"],[data-a^="vachg:"]').count()
    q.set_extra_http_headers({})
    # Render exceptional states with isolated response fixtures, without changing any key.
    for source, label in [('keychain','Trousseau'), ('passphrase','Verrouiller'), ('env','fournie par le serveur')]:
        q.route('**/kybernos-vault/status', lambda r: r.fulfill(json={'ok':True,'available':True,'keySource':source}))
        q.reload(wait_until='networkidle')
        q.locator('[data-a="nav:vsec"]').click()
        expect(q.locator('#main')).to_contain_text(label)
        q.unroute('**/kybernos-vault/status')
    q.route('**/kybernos-vault/status', lambda r:r.fulfill(json={'ok':True,'available':True,'locked':True,'unlockable':True,'keySource':'passphrase'}))
    q.reload(wait_until='networkidle')
    expect(q.locator('#vph')).to_be_visible()
    q.locator('[data-a="nav:Élément"]').click()
    expect(q.locator('#vph')).to_be_visible()
    assert new_name not in q.content()
    q.unroute('**/kybernos-vault/status')
    q.route('**/kybernos-vault/list', lambda r:r.fulfill(status=409,json={'ok':False,'error':'wrong_key'}))
    q.reload(wait_until='networkidle')
    expect(q.locator('#main')).to_contain_text('Cette clé ne peut pas ouvrir le coffre')
    assert not q.locator('#vf-name,#vph').count()
    q.close()
    created = entries()
    if len(created) != 3 or {x['name'] for x in created} != {new_name, 'Studio notes', 'Maps key'}:
        raise SystemExit('Unexpected items; no cleanup attempted')
    for x in created:
        act('nav:Item').click()
        act('openRec:Item/'+x['id']).click()
        act('mkpage:set').click()
        act('vadel:'+x['id']).click()
        act('mksure').click()
        expect(f.locator('[data-a="mkpage:set"]')).to_have_count(0)
        assert not any(y['id']==x['id'] for y in entries())
    assert entries() == []
    act('apps').click()
    tile.wait_for()
    assert not errors, errors
    print('Verified mobile, French, linked-phone read only, deletion and return to Applications')
    # Detach the test shell and its open connections before closing the driver.
    p.goto('about:blank', wait_until='commit')
    context.unroute_all(behavior='wait')
    context.close()
    browser.close()
print('Integrated sandbox and browser closed')
