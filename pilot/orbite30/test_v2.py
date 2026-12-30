from playwright.sync_api import sync_playwright
from pathlib import Path
import sys
base=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    try:
        errors=[]
        def open_game(file,width,height):
            page=browser.new_page(viewport=dict(width=width,height=height),has_touch=True,offline=True,color_scheme='dark' if width<800 else 'light')
            page.set_default_timeout(3500)
            page.on('pageerror',lambda e: errors.append(str(e)))
            page.on('request',lambda r: errors.append(r.url) if r.url.startswith('http') else None)
            page.goto(file.resolve().as_uri());page.wait_for_load_state('networkidle');return page
        def snap(p,name):
            p.screenshot(path=out/(name+'.png'))
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),name
        for w,h in [(1100,750),(375,760),(740,360)]:
            p=open_game(Path(__file__).with_name('Pico.html'),w,h);s=str(w)
            snap(p,'home'+s);assert p.inner_text('#wallet')=='100',errors
            p.evaluate('() => {Storage.prototype.setItem=()=>{throw Error("blocked")}}');p.tap('#shop');p.locator('.cost').first.tap();assert p.inner_text('#wallet')=='100' and p.evaluate('save.items.length===0');p.reload()
            p.tap('#shop');snap(p,'shop'+s);p.locator('.cost').first.tap();assert p.inner_text('#wallet')=='25'
            assert p.locator('.cost:disabled').count()==4
            p.click('#close');p.reload();assert p.inner_text('#wallet')=='25'
            p.click('#play');p.keyboard.down('ArrowRight');p.wait_for_timeout(320);p.keyboard.up('ArrowRight');assert p.evaluate('p.x>95')
            p.tap('#jump');p.wait_for_timeout(110);assert p.evaluate('p.y<390');p.tap('#jump');p.wait_for_timeout(70);assert p.evaluate('!extra')
            snap(p,'play'+s);p.keyboard.press('Escape');assert p.locator('dialog').is_visible();p.click('#content button');p.close()
        p=open_game(Path(__file__).with_name('Pico.html'),960,680)
        p.click('#play')
        # Feed only movement and jump inputs into the fixed substep physics.
        for i in range(5):
            r=p.evaluate('''() => {begin(idx);let track=[];for(let t=0;t<12000&&mode==='run';t++){
              down('right'); const tile=tiles.find(a=>p.x>=a.x-10&&p.x<=a.x+a.w+10&&Math.abs(p.y-a.y)<.2);
              if(p.floor&&tile&&!tile.end){const next=tiles[tile.i+1], dist=tile.x+tile.w-p.x;
                if(dist<[32,22,2,14,next.y>tile.y?50:5][idx]){down('jump');track.push(tile.i)} }
              step(1/120)
            }return [idx,mode,previous,hp,Math.round(p.x),track.slice(-20),save.bank,save.items.length]}''');print('level',r,flush=True)
            assert r[2]=='win' and r[7]==0,r
            if i<4:p.click('#content button')
        p.reload();assert p.evaluate('save.open===4 && save.won.length===5');p.close()
        for game in ['puzzle','fusion','arcade']:
            for w,h in [(1120,760),(360,740)]:
                p=open_game(base/(game+'.html'),w,h);snap(p,game+str(w));assert not errors,errors
                p.tap('#go')
                if game=='puzzle':p.evaluate('game.solution().forEach(x=>game.tap(...x))')
                if game=='fusion':p.evaluate('for(let i=0;i<500&&state!=="done";i++)game.tap(...game.empty()[0])')
                if game=='arcade':p.evaluate('game.tap(0);game.step(30000)')
                assert p.evaluate('state')=='done',game
                p.wait_for_timeout(70);p.click('#invite');code=p.input_value('#out');assert p.locator('#challenge').evaluate('el=>el.naturalWidth===1080');p.click('#close');p.click('#entry');p.fill('#code',code);p.click('#join button');assert p.evaluate('state==="ready" && score===0');p.close()
        assert not errors,errors
    finally:browser.close()
