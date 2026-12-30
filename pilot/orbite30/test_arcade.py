"""Exercise the arcade with a temporary local database, or read-only on a given URL."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import sys, tempfile, subprocess, os, socket, secrets
out=Path(sys.argv[1]);out.mkdir(exist_ok=True)
public=len(sys.argv)>2
errors=[]
with tempfile.TemporaryDirectory() as temp,sync_playwright() as pw:
    server=browser=None
    try:
        if public:url=sys.argv[2]
        else:
            with socket.socket() as sock:
                sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
            url=f'http://127.0.0.1:{port}/'
            server=subprocess.Popen(['node',str(Path(__file__).with_name('arcade.mjs'))],env=dict(PATH=os.environ['PATH'],PICO_PORT=str(port),PICO_DATA=temp),stdout=subprocess.PIPE)
            assert 'demo' in server.stdout.readline().decode()
        browser=pw.chromium.launch(channel='chrome',headless=True)
        def page(w,h):
            p=browser.new_page(viewport=dict(width=w,height=h),color_scheme='dark' if w<800 else 'light',has_touch=True)
            p.on('pageerror',lambda e:errors.append(str(e)));p.on('request',lambda r:errors.append('external') if not r.url.startswith(url) else None)
            p.on('response',lambda r:errors.append([r.status,r.url]) if r.status>=400 else None)
            p.set_default_timeout(4300);p.goto(url);p.wait_for_load_state('networkidle');assert not errors,errors
            assert p.locator('.gamecard').count()==4,p.locator('body').inner_text()[:250]
            return p
        def snap(name):
            p.screenshot(path=out/(name+'.png'));assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),name
        def enter(game):
            p.tap('[data-game='+game+']');f=p.frame_locator('#machine');f.locator('#start' if game=='orbite' else '#go').wait_for();return p.locator('#machine').element_handle().content_frame()
        def btn(name):p.get_by_role('button',name=name,exact=True).first.tap()
        for w,h in [(1200,820),(375,790),(740,360)]:
            p=page(w,h);s=str(w);snap('lobby'+s);p.tap('#openMarket');snap('market'+s);p.tap('#close')
            p.tap('#featuredPlay');p.tap('#play');p.keyboard.down('ArrowRight');p.wait_for_timeout(270);p.keyboard.up('ArrowRight');assert p.evaluate('p.x>97');snap('pico'+s);p.tap('#returnHub')
            if w==740:p.close();continue
            if not public:
                p.tap('#identity');p.fill('#nick','Mistral');p.fill('#email',f'player{w}@example.invalid');p.fill('#pwd',secrets.token_urlsafe(16));p.tap('form button');p.wait_for_selector('.cards');p.tap('[data-item=skin1] button');btn('Acheter et équiper');p.wait_for_selector('[data-item=skin1] button:disabled');p.tap('#close');assert p.evaluate('player.balance===40&&player.skin===1');snap('profile'+s)
            for id in ['puzzle','fusion','arcade','orbite']:
                f=enter(id);snap(id+s)
                if not public:
                    assert p.get_attribute('#identity','data-avatar')=='1';p.tap('#openMarket');p.wait_for_selector('[data-item=skin1] button:disabled');assert p.evaluate('player.balance===40');p.tap('#close')
                    f.tap('#start' if id=='orbite' else '#go')
                    f.evaluate({'orbite':'advance(last+30001)','puzzle':'game.solution().forEach(x=>game.tap(...x))','arcade':'game.step(100000)','fusion':'for(let i=0;i<500&&state!=="done";i++)game.tap(...game.empty()[0])'}[id]);p.wait_for_selector('#arcNotice');assert not errors,errors
                    p.tap('#openRanks');p.wait_for_selector('.rankRow');assert p.inner_text('.rankRow b')=='Mistral';snap('rank'+id+s);btn('Défier');p.wait_for_load_state('networkidle');p.wait_for_timeout(120)
                    if id=='orbite':p.frame_locator('#machine').locator('#active').wait_for()
                    else:p.frame_locator('#machine').locator('#go').wait_for()
                p.tap('#returnHub')
            if not public:
                p.tap('#openCode');p.fill('#rankBody input','PUZZLE-1-69F1CADD-2-0000003A');btn('Relever le défi');p.wait_for_load_state('networkidle');p.wait_for_timeout(150);assert p.locator('#machine').element_handle().content_frame().evaluate('code().endsWith("0000003A")')
                p.reload();p.wait_for_load_state('networkidle');assert p.evaluate('player.skin===1&&player.balance===40');p.tap('#returnHub');p.tap('#featuredPlay');assert p.evaluate('player.skin===1');p.tap('#returnHub')
            print('PASS',w,flush=True);p.close()
        assert not errors,errors
    except Exception:
        print(errors,flush=True)
        if 'p' in globals() and not p.is_closed():p.screenshot(path=out/'failure.png')
        raise
    finally:
        if browser:browser.close()
        if server:server.terminate();server.wait(timeout=5)
