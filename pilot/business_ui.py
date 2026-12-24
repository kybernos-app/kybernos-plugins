"""Mount the unmodified Cloud footer and its CSS, with only the shell slot stubbed."""
import os
from pathlib import Path


async def mount(page, narrow):
    await page.set_viewport_size({'width': 360 if narrow else 960, 'height': 740})
    await page.emulate_media(color_scheme='dark' if narrow else 'light')
    await page.add_style_tag(content='''
      * {box-sizing:border-box} body {margin:0;font:14px system-ui;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}
      #footer {position:fixed;bottom:12px;left:12px;width:280px}
      html {--dsw-alias-bg-layer-1:#f6f7fa;--dsw-alias-bg-layer-2:white;--dsw-alias-label-primary:#20242a;--dsw-alias-label-secondary:#535c68}
      @media(prefers-color-scheme:dark){html {--dsw-alias-bg-layer-1:#17181b;--dsw-alias-bg-layer-2:#24262a;--dsw-alias-label-primary:#f4f4f5;--dsw-alias-label-secondary:#bcc1ca}}
    ''')
    await page.evaluate('''() => {
      document.body.innerHTML='<div id="footer"></div>'
      if(matchMedia('(prefers-color-scheme:dark)').matches) document.documentElement.setAttribute('data-ds-dark-theme','true')
      window.__KB_LANG_RESOLVE__=()=> 'fr'
      window.modules={}; window.require=name=>modules[name]
      window.__ModuleLoader__={load(m){
        const slots={inject:(key,f)=>{if(key==='sidebar.footer.action') f()},register:(info,Foot)=>{
          require('react-dom/client').createRoot(document.querySelector('#footer')).render(require('react').createElement(Foot))
        }}
        m.factory(require).apply({get:key=>key==='slots'?slots:undefined,inject:()=>{},effect:(f,label)=>{
          if(['kybernos-cloud: styles','kybernos-cloud: profile row in the sidebar footer'].includes(label)) f()
        }})
      }}
    }''')
    root = Path(os.environ['TRIAL_REACT'])
    for name in ['scheduler', 'react', 'react-dom', 'react-dom/client']:
        path = root / name.split('/')[0] / 'cjs' / (name.replace('/', '-') + '.production.js')
        await page.add_script_tag(content=f"(function(exports,require){{\n{path.read_text()}\n}})(modules['{name}']={{}},require);")
    await page.add_script_tag(path=str(Path(__file__).resolve().parents[1] / 'packages/kybernos-cloud/client.js'))
    await page.locator('.kbfp-cardmain').click(timeout=5000)


async def join(page, member, narrow):
    def control(key):
        return page.locator(f'[data-kb="{key}"]')

    async def inspect(step):
        card = control('join-team')
        assert await card.evaluate('''el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth && el.getBoundingClientRect().left >= 0''')
        if os.environ.get('TRIAL_SHOTS'):
            path = Path(os.environ['TRIAL_SHOTS']) / (step + ('-dark.png' if narrow else '-light.png'))
            with path.open('xb') as out:
                out.write(await page.screenshot())

    await control('space-join').click(timeout=5000)
    await control('join-input').wait_for(timeout=5000)
    await inspect('paste')
    await control('join-input').fill('not a link')
    await control('join-check').click()
    await control('join-note').wait_for(timeout=3000)
    await control('join-input').fill(member['link'] if narrow else member['invitation'])
    await control('join-check').click()
    await control('join-accept').wait_for(timeout=5000)
    assert 'Business trial' in await control('join-who').inner_text()
    assert member['email'] in await control('join-sent-to').inner_text()
    assert not await control('join-mismatch').count()
    await inspect('preview')
    return control('join-accept')
