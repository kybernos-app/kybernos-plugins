"""Run against an isolated demo database, or inspect a supplied local URL read-only."""
from pathlib import Path
import subprocess,sys,os,secrets,tempfile,socket
from playwright.sync_api import sync_playwright
out=Path(sys.argv[1]);out.mkdir(exist_ok=True)
check_only=len(sys.argv)>2
errors=[]
with tempfile.TemporaryDirectory() as temp,sync_playwright() as pw:
    server=browser=None
    try:
        if check_only:url=sys.argv[2]
        else:
            with socket.socket() as sock:
                sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
            url=f'http://127.0.0.1:{port}/'
            server=subprocess.Popen(['node',str(Path(__file__).with_name('server.mjs'))],env=dict(PATH=os.environ['PATH'],PICO_PORT=str(port),PICO_DATA=temp),stdout=subprocess.PIPE)
            assert 'demo' in server.stdout.readline().decode()
        browser=pw.chromium.launch(channel='chrome',headless=True)
        def page(w,h):
            p=browser.new_page(viewport=dict(width=w,height=h),color_scheme='dark' if w<800 else 'light',has_touch=True)
            p.on('pageerror',lambda e:errors.append(str(e)));p.on('request',lambda r:errors.append('external') if not r.url.startswith(url) else None)
            p.set_default_timeout(4500);p.goto(url);p.wait_for_load_state('networkidle');assert not errors,errors
            return p
        def snap(p,name):
            p.screenshot(path=out/(name+'.png'));assert p.evaluate('document.documentElement.scrollWidth<=innerWidth && modal.scrollWidth<=modal.clientWidth+1'),name
        def btn(name):p.get_by_role('button',name=name,exact=True).first.tap()
        def card(item):p.locator('[data-item='+item+'] button').tap()
        for w,h in [(1100,760),(375,790),(740,360)]:
            p=page(w,h);s=str(w);snap(p,'home'+s);p.tap('#shop');snap(p,'guest'+s);p.tap('#close');p.tap('#account');snap(p,'auth'+s)
            if check_only or w==740:
                p.tap('#close');p.tap('#play');p.keyboard.down('ArrowRight');p.wait_for_timeout(260);p.keyboard.up('ArrowRight');assert p.evaluate('p.x>92');p.close();continue
            p.tap('#close');p.tap('#shop');btn('Pièces ◆');p.locator('.cost').first.tap();assert p.locator('.filters').is_visible();assert p.inner_text('#wallet')=='25';p.tap('#close');p.tap('#account')
            password=secrets.token_urlsafe(16);email=f'pilot{w}@example.invalid'
            p.fill('#nick','Capucine');p.fill('#email',email);p.fill('#pwd',password);p.tap('form button');p.wait_for_selector('.cards');snap(p,'market'+s)
            assert p.evaluate('player.balance===100');card('skin1');btn('Annuler');assert p.evaluate('player.balance===100');card('skin1');btn('Acheter et équiper');p.wait_for_selector('.cards');btn('Pouvoirs');snap(p,'powers'+s);card('skill1');btn('Acheter et équiper');p.wait_for_selector('.cards');assert p.evaluate('player.balance===0&&power(1)&&player.skin===1')
            btn('Mon sac');snap(p,'bag'+s);card('skin0');p.wait_for_selector('[data-item=skin0] button:disabled');card('skin1');p.wait_for_selector('[data-item=skin1] button:disabled');assert p.evaluate('player.history.length===3')
            btn('Recharger');snap(p,'packs'+s);btn('Simuler');btn('Confirmer la simulation');p.wait_for_selector('.plus');snap(p,'history'+s);assert p.evaluate('player.balance===500')
            p.tap('#close');snap(p,'buddy'+s);p.tap('#play');p.tap('#scene');assert p.evaluate("!keys.has('jump')");assert p.evaluate('''()=>{p.floor=false;p.y=120;p.vy=430;extra=false;grace=0;down('jump');step(.008);return p.vy===170}''')
            assert p.evaluate('''()=>{begin(0);for(let t=0;t<5000&&mode==='run';t++){down('right');const tile=tiles.find(a=>p.x>=a.x-10&&p.x<=a.x+a.w+10&&Math.abs(p.y-a.y)<.2);if(p.floor&&tile&&!tile.end&&tile.x+tile.w-p.x<32){down('jump');keys.delete('jump')}step(1/120)}return previous==='win'}''')
            p.evaluate('pending');assert p.evaluate('stored');p.close()
            p=page(w,h);p.tap('#account');btn('Déjà inscrit ? Connexion');p.fill('#email',email);p.fill('#pwd',password);p.tap('form button');p.wait_for_selector('.cards');assert p.evaluate('player.balance===500&&player.skin===1&&player.skill===1&&save.open===1&&save.won.length===1')
            btn('Pouvoirs');card('skill2');btn('Acheter et équiper');p.wait_for_selector('.cards');p.tap('#close');p.tap('#play');assert p.evaluate('()=>{step(.008);return grace>.2}')
            p.tap('#shop');btn('Pouvoirs');card('skill3');btn('Acheter et équiper');p.wait_for_selector('.cards');p.tap('#close');assert p.evaluate('()=>{const n=hp;hurt();if(hp!==n)return false;hurt();return hp===n-1}')
            p.tap('#account')
            with p.expect_response(lambda r:r.url==url+'api/logout') as logout:btn('Déconnexion')
            assert logout.value.status==200
            p.wait_for_selector('#account:enabled:text-is("Compte")');assert p.evaluate('player===null');p.close();print(w,'OK')
        assert not errors,errors
    finally:
        if browser:browser.close()
        if server:server.terminate();server.wait(timeout=5)
