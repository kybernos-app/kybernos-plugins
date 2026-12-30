"""Offline browser acceptance. Pass a screenshot directory outside git."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
file = Path(__file__).with_name('Orbite-30.html')
assert file.stat().st_size < 1048576
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome',headless=True)
    try:
        for width,height,theme in [(1152,760,'light'),(360,740,'dark'),(740,360,'dark')]:
            context=browser.new_context(viewport={'width':width,'height':height},has_touch=True,offline=True,color_scheme=theme)
            page=context.new_page()
            page.set_default_timeout(4000)
            errors=[]
            page.on('pageerror',lambda e: errors.append(str(e)))
            page.on('request',lambda r: errors.append(r.url) if r.url.startswith('http') else None)
            page.goto(file.resolve().as_uri())
            def snap(label):
                page.screenshot(path=out/f'{label}{width}.png')
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            snap('open')
            assert not errors,errors
            page.keyboard.press('Space')
            page.locator('#board').tap()
            assert page.evaluate('lane===1')
            page.keyboard.press('Space')
            assert page.evaluate('lane===0')
            page.evaluate("window.dispatchEvent(new Event('blur'))")
            assert page.evaluate("mode==='pause'")
            page.locator('#swap').click()
            snap('play')
            page.evaluate('advance(last+30001)')
            page.locator('#prepare').click()
            snap('export')
            code=page.locator('#out').input_value()
            with page.expect_download() as downloaded: page.locator('#save').click()
            png=out/f'card{width}.png'
            downloaded.value.save_as(png)
            assert png.read_bytes()[:8]==b'\x89PNG\r\n\x1a\n'
            assert page.evaluate('''async bytes=>{const img=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'}));const canvas=new OffscreenCanvas(img.width,img.height);const c=canvas.getContext('2d');c.drawImage(img,0,0);return img.width===1080 && img.height===1080 && c.getImageData(540,245,1,1).data[0]>100 && c.getImageData(0,0,1,1).data[0]<100}''',list(png.read_bytes()))
            page.locator('#close').click()
            page.locator('#top').click()
            for bad in [code.replace('O30','O31'),code.replace('A4C9','1234'),code[:-1]]:
                page.fill('#code',bad)
                page.click('#join button')
                assert page.inner_text('#error')
            page.fill('#code',code)
            page.click('#join button')
            assert page.evaluate('challenge(seed)')==code
            assert page.evaluate('score===0')
            results=page.evaluate('''[30,60,120].map(fps=>{start(1234);const t=last=123.456;for(let i=1;i<=30*fps;i++){advance(t+i*1000/fps);if(i%fps===0)lane=1-lane}return [score,attempts,elapsed,mode]})''')
            assert results[0]==results[1]==results[2] and results[0][2:]==[30000,'end'],results
            page.click('#replay')
            assert page.evaluate('score===0 && seed===1234') and not errors,errors
            print(width,theme,results,flush=True)
            context.close()
    finally:
        browser.close()
