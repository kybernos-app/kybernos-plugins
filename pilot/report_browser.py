"""Local attachment interaction only; not a native chat or a model turn."""
from contextlib import AsyncExitStack
import secrets

from aiohttp import web
from playwright.async_api import async_playwright


def attachment():
    return web.Response(content_type='text/html', headers={
        # Chrome sends Origin: null for a POST under no-referrer. Keep the
        # exact origin check without sending a referrer to other sites.
        'Cache-Control': 'private, no-store', 'Referrer-Policy': 'same-origin',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
        'X-Content-Type-Options': 'nosniff',
    }, text='''<!doctype html><html lang="fr"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rapport des projets · Kybernos Business</title>
<style>
:root{color-scheme:light dark;font:16px/1.5 system-ui;color:light-dark(#192839,#f0f3f6);background:light-dark(#f4f6f9,#111820)}
body{margin:0;display:grid;min-height:100dvh;place-items:center}
main{width:min(27rem,calc(100% - 32px));box-sizing:border-box;padding:clamp(18px,5vw,32px);border:1px solid light-dark(#dce2e9,#394554);border-radius:18px;background:light-dark(white,#1d2733)}
small{font-weight:650;color:light-dark(#146254,#7fe1c6)} h1{font-size:1.4rem;line-height:1.2;margin:16px 0 8px}
p{margin:0 0 22px;color:light-dark(#495a6e,#c0cbd9)}
button{font:inherit;font-weight:650;background:light-dark(#136455,#87e2cc);color:light-dark(white,#0e302b);border:0;border-radius:10px;width:100%;padding:12px;cursor:pointer}
button:hover{filter:brightness(.93)}button:focus-visible{outline:3px solid currentColor;outline-offset:3px}
</style><main><small>Kybernos Business · Test local</small><h1>Rapport des projets</h1>
<p>Nombre de projets par statut. Un seul téléchargement, dans la minute qui suit la préparation.</p>
<form method="post"><button>Télécharger le CSV</button></form></main></html>''')


async def exercise(url,tickets,session,other,authorization,sign_out,screens):
    origin=url.removesuffix('/sessions')
    target=origin+'/attachment'
    async with AsyncExitStack() as stack:
        stack.callback(tickets.clear)
        pw=await stack.enter_async_context(async_playwright())
        browser=await pw.chromium.launch(channel='chrome',headless=True,args=['--disable-background-networking'])
        stack.push_async_callback(browser.close)
        ctx=await browser.new_context(accept_downloads=True,service_workers='block',locale='fr-FR')
        stack.push_async_callback(ctx.close)
        async def local(route):
            if route.request.url==target: await route.continue_()
            else: await route.abort()
        await ctx.route('**/*',local)
        async def bind(chat):
            ticket=secrets.token_urlsafe(32)
            tickets[ticket]=(chat,authorization)
            await ctx.add_cookies([dict(name='trial',value=ticket,url=origin,httpOnly=True,sameSite='Strict')])
        async def denied(source):
            res=await ctx.request.post(target,headers={'Origin':source},max_redirects=0)
            assert res.status==403 and 'content-disposition' not in res.headers
        await denied(origin)
        await bind(other)
        await denied(origin)
        await bind(session)
        await denied('https://unrelated.example.test')
        await denied('null')
        page=await ctx.new_page()
        errors=[]
        page.on('pageerror',lambda _: errors.append('page'))
        page.on('requestfailed',lambda _: errors.append('resource'))
        response=await page.goto(target,wait_until='networkidle')
        assert response.status==200 and 'no-store' in response.headers['cache-control']
        button=page.get_by_role('button',name='Télécharger le CSV')
        for width,theme in [(1280,'light'),(320,'dark')]:
            await page.set_viewport_size(dict(width=width,height=720))
            await page.emulate_media(color_scheme=theme)
            await button.wait_for(state='visible',timeout=4000)
            assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth && !document.cookie')
            if screens: await page.screenshot(path=screens/(theme+'.png'))
        assert not errors
        if sign_out:
            await sign_out()
            async with page.expect_response(lambda r:r.request.method=='POST',timeout=6000) as pending:
                await button.click(timeout=5000)
            refused=await pending.value
            assert refused.status==403 and 'content-disposition' not in refused.headers
            return None
        async with page.expect_download(timeout=8000) as pending:
            await button.click(timeout=5000)
        download=await pending.value
        assert download.suggested_filename=='projects.csv' and await download.failure() is None
        data=(await download.path()).read_bytes()
        await download.delete()
        await denied(origin)
        assert (await ctx.request.get(target,max_redirects=0)).status==403
        return data.decode('utf-8')
