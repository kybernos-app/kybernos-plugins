"""Reference order from the 28 December archive. Real kit, intercepted metadata, no real Vault writes."""
import datetime
import os
import subprocess
import time
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

host = os.environ['KB_HOST']
state = Path(os.environ['KB_SANDBOX_STATE']).resolve()
if host != '127.0.0.1:3194' or state != Path.home() / '.kybernos-sandbox/vault-module-ui':
    raise SystemExit('Use the dedicated sandbox only')
base = 'http://' + host
cookie = subprocess.check_output(['node', '--input-type=module', '-e', "import {cookieDeSession} from './scripts/cdp-lib.mjs';const c=cookieDeSession(process.env.KB_HOST);console.log(c.nom+' '+c.valeur)"], env=dict(os.environ, HOME=str(state / 'home')), text=True).strip().split(' ')
now = int(time.time() * 1000)
day = 86400000
expiry = datetime.date.today().strftime('%m/%y')
items = []
for i, (kind, name, site) in enumerate([
    ('login', 'Shopify, back office', 'admin.shopify.example'), ('apikey', 'Paris inventory', 'api.scaleway.com'),
    ('card', 'Workshop Visa', ''), ('secret', 'Alarm code', ''), ('s3', 'Backups in Paris', ''),
    ('apikey', 'Newsletter', ''), ('login', 'Old supplier site', 'supplier.example'), ('apikey', 'Maps key', 'maps.example'), ('login', 'Bank', 'bank.example')
]):
    row = dict(id='i'+str(i), name=name, kind=kind, origins=['https://'+site] if site else [], status='ok', createdAt=now-460*day, updatedAt=now-day, access=['chats'])
    if kind == 'card': row.update(brand='Visa', last4='0000', expiry=expiry, hasCvv=False, payMode='ask')
    if i == 0: row.update(hasTotp=True, access=['chats','team:shop'])
    if i == 7: row.update(access=['team:shop'])
    if kind == 's3': row.update(bucket='workshop-backups')
    items.append(row)
events = []
for i, (action, idx, origin, reason) in enumerate([
    ('pay_prepared', 2, 'https://paper.example', ''), ('signin', 0, 'https://admin.shopify.example', ''),
    ('automation_denied', 1, 'https://api.scaleway.com', ''), ('reveal', 8, '', 'owner:copy:password'), ('add', 5, '', ''),
    ('use', 1, '', ''), ('use', 0, '', ''), ('use', 1, '', ''), ('pay_refused', 2, '', 'amount_changed')
]):
    events.append(dict(id='e'+str(i), at=now-(i+1)*1800000, action=action, itemId='i'+str(idx), origin=origin, reason=reason,
                       by='direct team:shop ws:shop' if action == 'use' else 'automation' if action == 'automation_denied' else None))
tasks = [dict(id='task-'+str(i), name='Inventory '+str(i), workspace='shop', revision='a'*64) for i in range(8)]
feeds = [dict(stopId='a'*32, entryId='i1', label='Servers in Paris', every=60, title='Inventory report', expiresAt=now+3600000)]
responses = {
    'status': dict(available=True, keySource='passphrase', locked=False, unlockable=True), 'list': dict(entries=items), 'activity': dict(activity=events),
    'scopes': dict(teams=[dict(id='shop', name='Shop team'), dict(id='sales', name='Sales team')], workspaces=[dict(id='shop', name='Accounting'), dict(id='office', name='Studio')]),
    'notices': dict(kit={}, inactive=['i6'], suggestions=[dict(id='i1', kind='review-space', workspace='shop', count=2), dict(id='i6',kind='review-age',count=1)]),
    'browser/status': dict(browser=dict(chromeFound=True, profile=True, modelHeld=False, ownerWindow=False), browserUse=dict(on=True, installed=True, mounted=True)),
    'pay/links': dict(links=[dict(requestId='pending', itemId='i2', chat='test-chat', amount=dict(value=48.90,currency='EUR'), title='Paper for the shop', shop='https://paper.example', expiresAt=now+900000)]),
    'feeds': dict(available=True, feeds=feeds), 'automation-access': dict(available=True, origin='https://api.scaleway.com', action='scw-servers-par1', tasks=tasks, grants=[])
}
errors, checked, stops = [], set(), []
output = state / 'parity'
output.mkdir(exist_ok=True)


def intercept(route):
    r = route.request
    path = urlparse(r.url).path
    if not r.url.startswith(base+'/'):
        return route.abort()
    if path == '/parity-shell':
        return route.fulfill(content_type='text/html', body='''<!doctype html><style>body{margin:0;font:15px system-ui,sans-serif;background:#fff;--kybernos-accent:#d95700}body[data-ds-dark-theme]{background:#272625;--kybernos-accent:#ff801b}iframe{display:block;width:100%;height:100vh;border:0}</style>
        <script>window.__KB_VAULT_PAGE__=(op,args)=>window.chatOpened=op==='chat'&&args[0]==='test-chat'</script>
        <iframe src="/kybernos-db/screens/vault.html?app=vault&lang=en&chat=1"></iframe>''')
    if path.startswith('/kybernos-vault/'):
        key = path.split('/kybernos-vault/')[1]
        if r.method == 'GET' and key in responses:
            return route.fulfill(json={'ok': True, **responses[key]})
        if key == 'feeds' and r.method == 'POST' and r.post_data_json == dict(op='stop', stopId='a'*32, confirm=True):
            stops.append(True); feeds.clear()
            return route.fulfill(json=dict(ok=True, stopped=True))
        errors.append((r.method, key))
        return route.abort()
    if r.method == 'GET' and path.startswith('/kybernos-db/screens/'): return route.continue_()
    return route.abort()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome')
    ctx = browser.new_context(viewport=dict(width=1280,height=900), reduced_motion='reduce', color_scheme='light')
    ctx.add_cookies([dict(name=cookie[0],value=cookie[1],url=base,httpOnly=True)])
    ctx.route('**/*',intercept)
    p = ctx.new_page(); p.set_default_timeout(3200)
    p.on('pageerror', lambda e: errors.append(str(e)[:150]))
    p.goto(base+'/parity-shell')
    f = p.frames[1]
    def act(a): return f.locator('[data-a="'+a+'"]:visible').first
    def click(a): act(a).click()
    def nav(a): click('nav:'+a)
    def load():
        f.goto(base+'/kybernos-db/screens/vault.html?app=vault&lang=en&chat=1')
        f.locator('#side [data-a="nav:home"]').wait_for(state='attached')
    def check(n, text, sel='#main'):
        if errors: raise AssertionError(errors)
        expect(f.locator(sel)).to_contain_text(text, timeout=2200)
        assert not f.locator('#vshown,#vkit').count()
        assert not f.locator('#main svg:empty,#side svg:empty,#dlg svg:empty').count(), n
        p.mouse.move(2, 2)
        f.evaluate('Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})))')
        assert f.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), n
        if n in [2,3,33]:
            clipped = f.locator('.lt .lr>.x:visible').evaluate_all('xs=>xs.filter(x=>x.scrollWidth>x.clientWidth+1 || x.scrollHeight>x.clientHeight+1).length')
            assert not clipped, (n,clipped)
        p.screenshot(path=output/(str(n)+'.png'), animations='disabled')
        checked.add(n); print(n, end=' ', flush=True)
    def dialog(n,a,text):
        click(a); check(n,text,'#dlg[open]'); click('close')
    def item(i):
        nav('Item'); click('openRec:Item/i'+str(i))
    def menu(n,key,text):
        click(key); check(n,text,'#pop'); p.keyboard.press('Escape')
    def widths(table):
        for width in [1101, 960, 921, 820, 761, 390]:
            p.set_viewport_size(dict(width=width,height=844))
            f.evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))')
            overflow = f.locator('#main,.lt,.lr,.lw').evaluate_all('xs=>xs.filter(x=>x.scrollWidth>x.clientWidth+2).map(x=>[x.className,x.scrollWidth-x.clientWidth]).slice(0,3)')
            if width == 390:
                expect(f.locator('.lt .lr>.x').filter(has_text='No site allowed' if table=='items' else 'Payment prepared').first).to_be_visible()
                assert f.locator('.lt .lr').evaluate_all('rows=>rows.every(r=>r.querySelector(".t2").getBoundingClientRect().bottom<=r.querySelector(".x").getBoundingClientRect().top)'), table
            if width in [820,390] or overflow:
                p.screenshot(path=output/(table+'-'+str(width)+'.png'), animations='disabled')
            assert not overflow, (table,width,overflow)
        p.set_viewport_size(dict(width=1280,height=900))

    try:
        check(1,'Old supplier site'); check(38, 'Paper for the shop')
        click('vapayment:pending'); p.wait_for_function('window.chatOpened === true')
        dialog(39,'vakit','Is it you?')
        dialog(40,'vasadd:i5','Allowed websites')
        nav('Item'); check(2,'Shopify, back office')
        widths('items')
        dialog(43,'vanew','Bring all my passwords')
        menu(42,'filters','Kind'); menu(44,'pf:kind','S3 bucket'); menu(45,'pf:#look','No recorded use for a year'); menu(46,'pf:#sort','Most Used'); menu(47,'tots','Items')
        nav('Event'); check(3,'Payment prepared'); menu(48,'tots','Refused')
        widths('events')
        nav('vbra'); check(4,'Recent Sign-In Activity'); dialog(49,'vawin','Website address'); dialog(50,'vaforget','Sign out everywhere?')
        responses['browser/status']['browser'].update(ownerWindow=True,modelHeld=True)
        f.evaluate('vPollBrowser()'); expect(act('vakeep')).to_be_visible()
        responses['browser/status']['browser'].update(modelHeld=False)
        f.evaluate('vPollBrowser()'); expect(act('vakeep')).to_have_count(0); check('pause','The pause has ended')
        nav('vsec'); check(5,'Servers in Paris'); dialog(51,'vahow','Exact addresses'); dialog(52,'vaimp','CSV')
        click('vastopfeed:'+'a'*32); click('close'); assert not stops
        click('vastopfeed:'+'a'*32); click('mksure'); expect(f.locator('#main')).to_contain_text('No live numbers running.'); assert len(stops)==1
        f.locator('#toast').wait_for(state='hidden',timeout=5000)
        for i, first in enumerate([6,10,14,19,22]):
            item(i); check(first, items[i]['name'], '.mhero')
            if i==0: dialog(53,'vachg:i0','Generate')
            if i==1: dialog(56,'vachg:i1','Change: Paris inventory')
            if i==2: dialog(41,'vachg:i2','Change: Workshop Visa')
            tabs = (['pay'] if i==2 else []) + ([] if i==3 else ['who']) + ['act','set']
            for j, tab in enumerate(tabs,1):
                click('mkpage:'+tab)
                if i==1 and tab=='who': act('vatadd:i1').wait_for()
                check(first+j,dict(pay='Approval required',who='Who Can Use It',act='Activity',set='Danger Zone')[tab],'.mfi')
                if tab=='who' and i==1:
                    click('vatadd:i1'); check(31,'Inventory 4','#dlg'); check(54,'1–5','#dlg')
                    click('mkpg:vpicker|1'); expect(f.locator('#dlg')).to_contain_text('Inventory 7')
                    f.locator('#dlg [data-mkq]').fill('Inventory 6'); expect(f.locator('#dlg')).not_to_contain_text('Inventory 7')
                    click('vatreview:task-6'); check('review','One read per run','#dlg'); click('close')
                if tab=='pay': dialog(58,'vacode:i2','Anyone who opens this vault')
                if tab=='set' and i<4: dialog([55,57,59,60][i],'vadel:i'+str(i),items[i]['name'])
        for i, label in enumerate(['Payment prepared','Sign-in attempted','Read refused','Password copied','Added']):
            nav('Event'); click('openRec:Event/e'+str(i)); check(26+i,label,'.mfi')
        responses['list']['entries'] = items + [dict(items[0],id='extra'+str(i),name='Example '+str(i)) for i in range(491)]
        load(); check(32,'500'); nav('Item'); check(33,'500'); assert f.locator('[data-a^="openRec:Item/"]').count() >= 20
        responses['list']['entries'] = []; responses['pay/links']['links'] = []; responses['activity']['activity']=[]
        load(); check(34,'Start Here'); nav('Item'); check(35,'The vault is empty')
        responses['status']['locked'] = True
        load(); check(36,'The vault is locked'); nav('Item'); check(37,'The vault is locked'); dialog(61,'varec','Recovery kit')
        responses['status'] = dict(cloudComputer=True, available=False, readOnly=True)
        load(); check('cloud','cloud computer'); assert not f.locator('#vph').count()
        responses['status'] = dict(available=True,locked=False,keySource='file'); responses['list']['entries']=items; responses['activity']['activity']=events
        p.emulate_media(color_scheme='dark'); p.evaluate("document.body.setAttribute('data-ds-dark-theme','')"); load(); item(2); click('mkpage:pay'); check('dark','Approval required')
        assert f.evaluate("document.documentElement.dataset.theme === 'dark'")
        p.set_viewport_size(dict(width=390,height=844)); check('mobile','Approval required'); dialog('mobile-code','vacode:i2','Anyone who opens this vault')
        assert not errors, errors
        assert set(range(1,62)) <= checked
        print('\n61 archive positions exercised, including safe substitutions. No live Vault mutations or providers.')
    except Exception:
        print('\nErrors:',errors,'\nVisible controls:', f.locator('[data-a]:visible').evaluate_all('xs=>xs.map(x=>x.dataset.a).slice(0,40)'))
        p.screenshot(path=output/'debug.png'); raise
    finally:
        p.close(); ctx.close(); browser.close()
