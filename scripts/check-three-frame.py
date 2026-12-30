"""Read-only journeys on an isolated Kybernos sandbox. Never targets the installed app."""
import json, os, re, subprocess, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

host = os.environ['KB_HOST']
home = Path(os.environ['DSH_HOME']).resolve()
if (not re.fullmatch(r'127\.0\.0\.1:\d+', host) or host.endswith(':3080') or
        '.kybernos-sandbox' not in home.parts or Path(os.environ['KB_WORKTREE']).resolve() != Path.cwd() or
        (home.parents[1] / 'sandbox.port').read_text().strip() != host.split(':')[1]):
    sys.exit('Use the sandbox of this checkout only')
out = Path(sys.argv[1]).resolve()
out.mkdir(parents=True, exist_ok=True)
cookie = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', '''
import {cookieDeSession} from './scripts/cdp-lib.mjs';const c=cookieDeSession(process.env.KB_HOST);
console.log(JSON.stringify({name:c.nom,value:c.valeur,domain:'127.0.0.1',path:'/',httpOnly:true,sameSite:'Strict'}))''']))
skills = [dict(name=f'review-{i}', title=f'Check documents {i}', description='Review a draft',
               active=True, origin='local', uses=i, modifiedAt=1798000000000) for i in range(120)]
fleet = None
def populate(can_create, can_manage):
    now = datetime.now(timezone.utc)
    rows = [dict(id=f'00000000-0000-4000-8000-{i:012}', name=name, state='awake' if not i else 'asleep', actions=[])
            for i, name in enumerate(['Draft review', 'Office'])]
    rows[0]['stats'] = dict(at=int(now.timestamp()*1000),level='busy',running=1,allowed=3,waiting=0,cpuPerCore=0.7)
    rows[1]['info'] = dict(lastActive=int((now-timedelta(days=40)).timestamp()*1000))
    return {'status': dict(ok=True, connected=True, state=dict(active_workspace_id='demo',workspaces=[dict(id='demo',personal=True)])),
            'computers': dict(ok=True, connected=True, computers=rows[:1]),
            'fleet': dict(ok=True, connected=True, computers=rows, total=2, pageSize=20,
                          canCreate=can_create, canManagePolicy=can_manage,
                          summary=dict(total=2,awake=1,asleep=1,high=0,reporting=1)),
            'computers/approvals':dict(ok=True, approvals=[dict(id='00000000-0000-4000-8000-000000000033', ref='draft-review',
                         kind='edit', summary='Review the draft', state='pending', expiresAt=(now+timedelta(hours=1)).isoformat())]),
            'computers/tasks':dict(ok=True,tasks=[dict(ref='draft-review',state='pending')]),
            'computers/runs':dict(ok=True,runs=[dict(ref='weekly-check',endedAt=now.isoformat(),outcome='completed')])}

def local(route):
    url = urlparse(route.request.url)
    if url.netloc != host:
        return route.abort()
    if url.path == '/kybernos-skills/app/list':
        return route.fulfill(json=dict(ok=True, skills=skills, roots=[], asks=[], changes=[]))
    if url.path.startswith('/kybernos-skills/covers/'):
        return route.fulfill(json=dict(ok=True, can=False, items={}))
    if url.path.startswith('/kybernos-cloud/') and route.request.method != 'GET':
        return route.abort()
    if fleet and url.path.startswith('/kybernos-cloud/'):
        resource = url.path[len('/kybernos-cloud/'):]
        if resource in fleet:
            return route.fulfill(json=fleet[resource])
    return route.continue_()

def open_module(page, name):
    key = 'applications' if name == 'computers' else name
    page.locator(f'[data-kb-row="{key}"]').first.evaluate('e=>e.click()')
    if name == 'computers':
        page.locator('.khh-app:visible').filter(has_text=re.compile('^Cloud (?:& Computers|et ordinateurs)$')).first.click()
    if name == 'tasks':
        frame = page
        page.locator('[data-kb="page-automations"] h1:visible').first.wait_for()
    else:
        # The host can replace the initial iframe before the module title appears.
        frame = page.frame_locator(f'iframe:visible[src*="/screens/{name}.html"]').first
        frame.locator('#main h1').first.wait_for()
        if name == 'skills':
            frame.locator('#main h1').filter(has_text='120').first.wait_for()
    page.wait_for_timeout(450)
    return frame

def inspect(frame, key):
    return frame.locator('body').evaluate('''(body,key)=>{
      const base=key==='tasks'?document.querySelector('[data-kb="page-automations"]'):document.body;
      const side=base.querySelector('#side,[data-kb="module-side"]');
      const home=side?.querySelector('[data-a="nav:home"],[data-kb="section-home"]');
      const kaby=side?.querySelector('[data-a="kabyopen"],.kb-ask');
      const title=base.querySelector('h1'), rect=e=>e?.getBoundingClientRect();
      const icon=rect(title.querySelector('.hi')), text=title.querySelector('span'), label=rect(text);
      const head=title.closest('header'), list=base.querySelector('.lw');
      return {title:title.innerText.trim(), sidebar:!!side, home:!!home,
        heads:base.querySelectorAll('header.hd>h1').length, sideWidth:rect(side)?.width, height:rect(head)?.height,
        icon:icon?.x,label:label?.x,actions:[...(head?.querySelectorAll('button')||[])].map(e=>e.dataset.a||e.dataset.kb||e.title),
        kaby:!!(home&&kaby&&home.nextElementSibling?.contains(kaby)&&kaby.textContent.trim()),
        listOverflow:list?list.scrollWidth-list.clientWidth:0, clipped:!!text && (text.scrollWidth>text.clientWidth+1 || text.scrollHeight>text.clientHeight+1 || label.bottom>rect(head).bottom+1),
        performance:!!base.querySelector('.cc-grid'), oldTabs:!!base.querySelector('[data-kb="automations-module"][role="tablist"]'),
        order:icon?.width&&label?.width?(icon.x<label.x?'first':'last'):'hidden',
        overflow:Math.max(document.documentElement.scrollWidth-innerWidth,base.scrollWidth-base.clientWidth)}
    }''', key)

def check_hint(frame, selector, width):
    # Measure independently of the product's canvas helper, including real font metrics.
    field = frame.locator(selector)
    field.wait_for()
    state = field.evaluate('''async el=>{
      await document.fonts.ready;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const style=getComputedStyle(el), label=getComputedStyle(el,'::placeholder');
      const span=document.createElement('span');
      Object.assign(span.style,{position:'fixed',visibility:'hidden',whiteSpace:'pre',font:label.font||style.font,letterSpacing:label.letterSpacing});
      const measure=text=>{span.textContent=text;return span.getBoundingClientRect().width};
      document.body.append(span);
      try {
        const available=el.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
        const full=el.dataset.searchHint||el.getAttribute('aria-label');
        return {available,required:measure(el.placeholder),fullWidth:measure(full),long:el.placeholder===full,
          hint:el.placeholder,label:el.getAttribute('aria-label'),empty:!el.value};
      }finally{span.remove()}
    }''')
    measurements.append(dict(kind='search',theme=theme,selector=selector,width=width,**state))
    assert state['empty'] and state['hint'] and state['label'], (selector,width,state)
    assert state['long'] or state['hint']==('Rechercher' if french else 'Search'), (selector,width,state)
    assert state['required'] <= state['available']+1, (selector,width,state)
    if state['available'] >= state['fullWidth']+(22 if selector=='#cc-q' else 4)+1:
        assert state['long'], ('example not restored',selector,width,state)

def check_approval(frame, width):
    # Never click an approval. A page may fit while a button still spills out of its card.
    buttons = frame.locator('#cc-home [data-ccj-approval]>.mkt>button')
    findings = buttons.evaluate_all('''buttons=>buttons.map(b=>{
      const row=b.parentElement.getBoundingClientRect(),r=b.getBoundingClientRect(),card=b.closest('[data-ccj-approval]').getBoundingClientRect();
      return {height:r.height,width:r.width,spill:Math.max(row.left-r.left,r.right-row.right,row.top-r.top,r.bottom-row.bottom,
        card.left-r.left,r.right-card.right,card.top-r.top,r.bottom-card.bottom),
        overflow:Math.max(b.scrollWidth-b.clientWidth,b.scrollHeight-b.clientHeight)}
    })''')
    measurements.append(dict(kind='approval',theme=theme,width=width,targets=findings))
    assert len(findings)==3, ('approval count',width,findings)
    assert all(r['spill']<=1 and r['overflow']<=1 and min(r['width'],r['height'])>=(44 if width<=760 else 36) for r in findings), ('approval geometry',width,findings)

def check_drawer(side, menu, key, theme, width):
    # Measure after the slide finishes, without activating any drawer actions.
    targets = side.evaluate('''async root=>{
      await Promise.allSettled(root.getAnimations().filter(a=>a.transitionProperty==='transform').map(a=>a.finished));
      const buttons=[...root.querySelectorAll('button')].filter(b=>b.offsetWidth && getComputedStyle(b).visibility==='visible');
      return buttons.map(b=>{
        const r=b.getBoundingClientRect(), label=b.querySelector('span'), hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        return {action:b.matches('.kb-ask,.kaby-launch')?'ask':b.dataset.a,width:r.width,height:r.height,
          reachable:b.contains(hit),clipped:!!label && label.scrollWidth>label.clientWidth+1};
      });
    }''')
    trigger = menu.bounding_box()
    measurements.append(dict(kind='targets',module=key,theme=theme,width=width,trigger=trigger,targets=targets))
    actions = [item['action'] for item in targets]
    assert trigger and min(trigger['width'],trigger['height'])>=44, ('menu trigger',key,width,trigger)
    assert all(actions.count(a)==1 for a in ('nav:home','ask','apps')) and 'sidefold' not in actions, (key,width,actions)
    for item in targets:
        assert min(item['height'],item['width'])>=44 and item['reachable'] and not item['clipped'], ('drawer target',key,width,item)

def journey(p, f, key, theme):
    prefix = '[data-kb="page-automations"] ' if key=='tasks' else ''
    def find(sel): return f.locator(prefix+sel).first
    def shot(name):
        p.wait_for_timeout(300)
        p.screenshot(path=out/f'{theme}-{key}-{name}.png')
    def nav(name): find(f'[data-a="nav:{name}"]').click()
    if key=='tasks':
        ask = find('[data-kb="module-side"] .kb-ask')
        ask.click()
        find('[data-kb="module-side"] .kb-ask[aria-pressed=true]').wait_for()
        p.locator('[data-kb=kaby-panel]:focus').first.wait_for()
        find('.kba-kpi').click()
        p.locator('.kbrq-pop').first.wait_for()
        p.keyboard.press('Escape')
        p.locator('.kbrq-pop').first.wait_for(state='hidden')
        p.keyboard.press('Escape')
        find('[data-kb="module-side"] .kb-ask[aria-pressed=false]:focus').wait_for()
        for section in ['calendar','journal','rules','discover','settings','yours']:
            nav(section); find(f'[data-a="nav:{section}"][aria-current=page]').wait_for()
            assert find('header.hd').is_visible(), section
        shot('list')
        assert find('[data-kb=toolbar-line]').bounding_box()['y'] < find('.kba-lcard').bounding_box()['y']
        nav('home')
    else:
        find('[data-a=kabyopen]').click()
        find('#kwc').wait_for()
        host_chat = p.locator('[data-kb=kaby-chat]:visible').first
        host_chat.wait_for()
        shot('chat')
        if key=='computers':
            find('[data-a=kwpick]').click()
            find('[data-a=kwpick][aria-pressed=true]').wait_for()
            find('[data-a=kwpick]').click()
        find('[data-a=kwshut]').click()
        host_chat.wait_for(state='hidden')
        find('[data-a=kabyopen]:focus').wait_for()
    if key=='skills':
        check_hint(f,'#lq',1440)
        for width in [1280,1150,900,761]:
            p.set_viewport_size({'width':width,'height':920}); shot(str(width))
            check_hint(f,'#lq',width)
            assert inspect(f,key)['listOverflow']<=1, (key,width,'table overflow')
    if key=='computers':
        find('#cc-home .cc-home').wait_for()
        nav('computers'); shot('list')
        assert not find('#cc-list h2').count(), 'duplicate heading'
        find('[data-a="ccSelect:"]').click()
        find('.cc-grid').wait_for(); shot('local'); nav('home')
        assert not find('.cc-grid').count()
    for width in [390,320]:
        p.set_viewport_size({'width':width,'height':844}); shot(str(width))
        if key=='skills': check_hint(f,'#lq',width)
        info=inspect(f,key)
        assert info['overflow']<=1 and not info['clipped'], (key,width,info)
        menu = find('header.hd [data-kb="module-menu"]' if key=='tasks' else 'header.hd .burger')
        mid = lambda box: box['y']+box['height']/2
        delta = abs(mid(menu.bounding_box())-mid(find('header.hd h1').bounding_box()))
        action_delta = abs(mid(menu.bounding_box())-mid(find('[data-kb="new-automation"]').bounding_box())) if key=='tasks' else None
        measurements.append(dict(kind='title',module=key,theme=theme,width=width,delta=delta,actionDelta=action_delta))
        assert delta<2, ('mobile title alignment',key,width,delta)
        if key=='tasks': assert action_delta<2, ('Create wrapped below title',width,action_delta)
        menu.click()
        find('[data-a="nav:home"]').wait_for()
        side = find('[data-kb="module-side"]' if key=='tasks' else '#side')
        shot('drawer' if width==390 else 'drawer-320')
        check_drawer(side,menu,key,theme,width)
        if key=='tasks':
            find('[data-kb=module-side] [data-a="nav:home"]:focus').wait_for()
            p.keyboard.press('Shift+Tab')
            find('[data-kb=module-side] [data-a="apps"]:focus').wait_for()
        p.keyboard.press('Escape')
        assert menu.evaluate('el=>el===document.activeElement'), (key,width,'menu focus')
        if key=='tasks':
            # Use the real keyboard order, not a programmatic focus racing a passive effect.
            menu.click()
            find('[data-kb=module-menu][aria-expanded=true]').wait_for()
            find('[data-kb=module-side] [data-a="nav:home"]:focus').wait_for()
            p.keyboard.press('Tab')
            find('[data-kb=module-side] .kb-ask:focus').wait_for()
            p.keyboard.press('Enter')
            p.locator('[data-kb=kaby-panel]:focus').first.wait_for()
            find('[data-kb=module-menu][aria-expanded=false]').wait_for()
            p.keyboard.press('Escape')
            p.locator('[data-kb=kaby-panel]').first.wait_for(state='hidden')
            find('[data-kb=module-menu]:focus').wait_for()
            measurements.append(dict(kind='drawer',theme=theme,width=width,focus=['home','ask','panel','menu']))
            if width==390:
                menu.click(); nav('yours'); shot('list-phone'); menu.click(); nav('home')
    p.set_viewport_size({'width':1440,'height':920})
    p.wait_for_timeout(400)
    if key=='skills': check_hint(f,'#lq',1440)

def check_fleet(p,f,theme):
    global fleet
    for create, policy in [(False,False),(True,False),(False,True)]:
        fleet = populate(create,policy)
        f.locator('[data-a="nav:home"]').first.click()
        f.locator('[data-a=ccRefresh]').first.click()
        f.get_by_text('Review the draft', exact=False).first.wait_for()
        if create:
            for width in [390,320,1440]:
                p.set_viewport_size({'width':width,'height':844 if width<400 else 920}); p.wait_for_timeout(350)
                p.screenshot(path=out/f'{theme}-computers-populated-{width}.png')
                check_approval(f,width)
                assert f.locator('#main').evaluate('el=>el.scrollWidth<=el.clientWidth+1'), ('populated overflow',width)
                if width==320:
                    f.locator('#cc-home .cc-block').last.scroll_into_view_if_needed()
                    p.screenshot(path=out/f'{theme}-computers-results-{width}.png')
                    f.locator('#main').evaluate('el=>el.scrollTop=0')
        f.locator('[data-a="nav:computers"]').first.click()
        f.locator('[data-a^="ccSelect:0000"]').first.wait_for()
        p.wait_for_timeout(300)
        assert bool(f.locator('[data-a=ccNew]').count())==create, 'creation rights'
        assert bool(f.locator('[data-a=ccPolicy]').count())==policy, 'policy rights'
        if create:
            for width in [390,320,1440]:
                p.set_viewport_size({'width':width,'height':844 if width<400 else 920}); p.wait_for_timeout(350)
                p.screenshot(path=out/f'{theme}-computers-cards-{width}.png')
                check_hint(f,'#cc-q',width)
                assert f.locator('#main').evaluate('el=>el.scrollWidth<=el.clientWidth+1'), ('cards overflow',width)
    fleet = None

errors, metrics, measurements = [], {}, []
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome')
    for theme in (['dark'] if '--quick' in sys.argv else ['dark','light']):
        french = '--fr' in sys.argv
        ctx = browser.new_context(viewport={'width':1440,'height':920},color_scheme=theme,locale='fr-FR' if french else 'en-US',service_workers='block')
        if french:
            ctx.add_init_script("""const get=Storage.prototype.getItem; Storage.prototype.getItem=function(k){return k==='kybernos.theme.lang'?'kybernos':get.call(this,k)}""")
        ctx.route('**/*',local)
        ctx.add_cookies([cookie])
        p = ctx.new_page()
        p.set_default_timeout(10000)
        p.on('pageerror', lambda e: errors.append(str(e)[:150]))
        response = p.goto('http://'+host+'/',wait_until='domcontentloaded',timeout=20000)
        assert response.status == 200
        p.locator('[data-kb-row=applications]').first.wait_for(state='attached',timeout=20000)
        p.wait_for_function("typeof window.__KB_THEME_MODE__==='function'")
        p.evaluate('theme=>window.__KB_THEME_MODE__(theme)',theme)
        p.wait_for_timeout(600)
        locale = p.evaluate('window.__KB_LANG_RESOLVE__()')
        assert locale=='kybernos' if french else locale.split('-')[0]=='en', ('Unexpected pilot locale',locale)
        assert p.evaluate('document.body.hasAttribute("data-ds-dark-theme")')==(theme=='dark'), 'Unexpected pilot theme'
        for key in (['skills'] if '--skills' in sys.argv else ['skills','tasks','computers']):
            p.set_viewport_size({'width':1440,'height':920})
            frame = open_module(p,key)
            data = inspect(frame,key)
            print(theme, key, data, flush=True)
            metrics[theme+'-'+key]=data
            p.screenshot(path=out/f'{theme}-{key}.png')
            order = 'last' if '--reversed' in sys.argv else 'first'
            if (not data['kaby'] or data['performance'] or data['oldTabs'] or data['overflow']>1 or data['listOverflow']>1 or
                    data['heads']!=1 or data['order']!=order or data['clipped'] or data['sideWidth']!=248 or data['height']!=66):
                errors.append(key+' frame')
            elif '--quick' not in sys.argv:
                try:
                    journey(p,frame,key,theme)
                    if key=='computers': check_fleet(p,frame,theme)
                except Exception as exc:
                    print(key, str(exc)[:650],flush=True)
                    p.screenshot(path=out/f'{theme}-{key}-failure.png')
                    errors.append(key+' journey'); fleet=None
        ctx.close()
    browser.close()
(out/'metrics.json').write_text(json.dumps(metrics,indent=2))
(out/'controls.json').write_text(json.dumps(measurements,indent=2))
if errors:
    sys.exit('Failed: '+str(errors))
