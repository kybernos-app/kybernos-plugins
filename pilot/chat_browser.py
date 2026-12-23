"""Disposable, single-turn Business client. No access to DSH's HTTP or WebSocket APIs."""
import asyncio
from contextlib import AsyncExitStack
from html import escape
from pathlib import Path
import secrets
import sys
import tempfile
import time

import aiohttp
from aiohttp import web
from playwright.async_api import async_playwright

import profiles
from report_gateway import ChatReports
from report_tool import Broker, boundary, disposable, service
from shared_chat import ChatRoute, PROMPT, listen

HEADERS = {'Cache-Control':'private, no-store', 'Referrer-Policy':'same-origin',
           'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
           'X-Content-Type-Options':'nosniff'}


def page(body, label):
    return web.Response(content_type='text/html', headers=HEADERS, text='''<!doctype html>
<html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kybernos Business · Recette</title><style>
:root{color-scheme:light dark;font:16px/1.48 system-ui;color:light-dark(#192839,#f0f3f6);background:light-dark(#f4f6f9,#111820)}
body{margin:0;min-height:100dvh;display:grid;place-items:center}
main{width:min(32rem,calc(100% - 24px));box-sizing:border-box;padding:clamp(16px,5vw,32px);border:1px solid light-dark(#dce2e9,#394554);border-radius:18px;background:light-dark(white,#1d2733)}
header{font-weight:680;letter-spacing:-.02em}small{display:block;color:light-dark(#546477,#b9c9d9)}
h1{font-size:1.4rem;line-height:1.25;margin:24px 0 16px}p{margin:4px 0 14px}
article{background:light-dark(#edf2f7,#2a3746);border-radius:12px;padding:14px 16px;margin:12px 0 20px 10%}
article p{margin:4px 0}strong{color:light-dark(#146254,#87e2cc)}
input,textarea,button{box-sizing:border-box;font:inherit;width:100%;padding:11px 12px;border-radius:10px;border:1px solid light-dark(#8a9aad,#738497)}
input,textarea{display:block;margin:6px 0 14px}textarea{resize:vertical;min-height:8.5rem}
button{font-weight:650;background:light-dark(#136455,#87e2cc);color:light-dark(white,#0e302b);border:0;cursor:pointer;margin-top:12px}
button:hover{filter:brightness(.93)}:focus-visible{outline:3px solid light-dark(#2061be,#acdfff);outline-offset:3px}
</style><main><header>Kybernos Business</header><small>'''+escape(label)+'</small>'+body+'</main></html>')


class BrowserChat:
    def __init__(self, http, cfg, chat):
        self.cfg, self.http, self.chat = cfg, http, chat
        self.ticket = self.token = self.session = None
        self.started = self.consumed = False
        self.lock = asyncio.Lock()
        self.app = web.Application(client_max_size=2048)
        self.app.router.add_get('/', self.handle, allow_head=False)
        for path in ('/login','/chat','/report'):
            self.app.router.add_post(path,self.handle)

    async def check(self):
        if time.monotonic()>=self.expires: raise PermissionError()
        if await self.chat.reports.broker.principal(self.token)!=self.owner: raise PermissionError()

    async def handle(self, req):
        if (req.host!=self.origin[7:] or req.raw_path!=req.path or 'Authorization' in req.headers
                or (req.method=='POST' and req.headers.get('Origin')!=self.origin)):
            raise web.HTTPForbidden()
        async with self.lock:
            try: return await self.respond(req)
            except PermissionError: raise web.HTTPForbidden() from None

    async def respond(self, req):
        if req.path=='/':
            return page('''<h1>Connexion Business</h1><form action="/login" method="post" autocomplete="off">
              <label>Adresse e-mail<input name="email" type="email" required></label>
              <label>Mot de passe<input name="password" type="password" required></label>
              <button>Se connecter</button></form>''', self.chat.label)
        if req.path=='/login':
            form=await req.post()
            if self.ticket or sorted(form.keys())!=['email','password']: raise PermissionError()
            async with self.http.post(self.cfg['url']+'/sign-in',json=dict(form),allow_redirects=False) as res:
                if res.status!=200: raise PermissionError()
                self.token='Bearer '+(await res.json())['token']
            self.owner=await self.chat.reports.broker.principal(self.token)
            if self.owner['role']!='owner': raise PermissionError()
            self.ticket=secrets.token_urlsafe(32)
            self.expires=time.monotonic()+120
            response=page(f'''<h1>Rapport des projets</h1><form action="/chat" method="post">
              <label>Votre message à Kaby<textarea name="message" readonly>{escape(PROMPT)}</textarea></label>
              <small>Demande fixe pour cette recette.</small>
              <button>Envoyer</button></form>''', self.chat.label)
            response.set_cookie('business',self.ticket,httponly=True,samesite='Strict',max_age=120)
            return response
        if not self.ticket or not secrets.compare_digest(req.cookies.get('business','').encode(),self.ticket.encode()):
            raise PermissionError()
        await self.check()
        if req.path=='/chat':
            if self.started or list((await req.post()).items())!=[('message',PROMPT)]: raise PermissionError()
            self.started=True
            self.session, answer=await self.chat.turn(self.token)
            await self.check()
            if not self.chat.reports.available(self.chat.worker,self.session,self.token): raise PermissionError()
            return page(f'''<h1>Rapport des projets</h1><article><b>Vous</b><p>{escape(PROMPT)}</p></article>
              <strong>Kaby</strong><p>{escape(answer)}</p><small>Un seul téléchargement dans la minute qui suit la préparation.</small>
              <form method="post" action="/report"><button>Télécharger le CSV</button></form>''', self.chat.label)
        if req.path!='/report' or self.consumed or req.can_read_body or not self.session: raise PermissionError()
        self.consumed=True
        data=await self.chat.reports.take(self.chat.worker,self.session,self.token)
        await self.check()
        return web.Response(body=data.encode(),content_type='text/csv',headers={**HEADERS,
                            'Content-Disposition':'attachment; filename="projects.csv"'})


async def exercise(root, repo, revoke, screens=None, *, trial=None):
    for folder in ('web','auth','data'): (root/folder).mkdir(mode=0o700)
    async with AsyncExitStack() as stack:
        enter=stack.enter_async_context
        cfg=await enter(profiles.auth_fixture(repo,root/'auth',business_login=True))
        login=cfg.pop('login')
        business=dict(url=cfg['url'],space=cfg['businessSpace'])
        http=await enter(aiohttp.ClientSession(cookie_jar=aiohttp.DummyCookieJar(),timeout=aiohttp.ClientTimeout(total=50)))
        proc=await enter(service(root/'data',business['space']))
        _,assistant,_=await enter(boundary(business,proc,http))
        reports=ChatReports(Broker(business,http,assistant,disposable))
        route=ChatRoute(reports) if trial is None else trial(reports)
        chat=await enter(route.open(root/'web'))
        ui=BrowserChat(http,cfg,chat)
        port=await enter(listen(ui.app))
        ui.origin=f'http://127.0.0.1:{port}'
        pw=await enter(async_playwright())
        browser=await pw.chromium.launch(channel='chrome',headless=True,args=['--disable-background-networking'])
        stack.push_async_callback(browser.close)
        ctx=await browser.new_context(accept_downloads=True,service_workers='block',locale='fr-FR')
        stack.push_async_callback(ctx.close)
        async def local(route):
            if route.request.url.startswith(ui.origin+'/'): await route.continue_()
            else: await route.abort()
        await ctx.route('**/*',local)
        tab=await ctx.new_page()
        errors=[]
        tab.on('pageerror',lambda _:errors.append('script'))
        tab.on('requestfailed',lambda _:errors.append('resource'))
        async def inspect(stage):
            await tab.wait_for_load_state('networkidle')
            for width,theme in [(1280,'light'),(390,'light'),(320,'dark')]:
                await tab.set_viewport_size(dict(width=width,height=720))
                await tab.emulate_media(color_scheme=theme)
                assert await tab.evaluate('document.documentElement.scrollWidth <= innerWidth && !document.cookie')
                if screens: await tab.screenshot(path=screens/f'{stage}-{width}.png',full_page=True)
            assert not errors
        async def denied(source):
            response=await ctx.request.post(ui.origin+'/report',headers={'Origin':source},max_redirects=0)
            assert response.status==403 and 'content-disposition' not in response.headers
        await denied(ui.origin)
        assert (await tab.goto(ui.origin,wait_until='networkidle')).status==200
        await inspect('login')
        for name,value in login.items(): await tab.locator(f'input[name={name}]').fill(value)
        async def click(label):
            async with tab.expect_response(lambda r:r.request.method=='POST',timeout=65000) as action:
                await tab.get_by_role('button',name=label).click(timeout=65000)
            return (await action.value).status
        assert await click('Se connecter')==200
        await inspect('compose')
        await denied(ui.origin)
        assert await tab.get_by_role('textbox').input_value()==PROMPT
        assert await click('Envoyer')==200
        await inspect('ready')
        assert chat.calls==2 and len(reports.broker.audit)==1
        assert await tab.get_by_text(chat.expected_answer, exact=True).count()==1
        async def usage(token,status):
            async with http.get(cfg['url']+'/business-usage',headers={'Authorization':token},allow_redirects=False) as res:
                assert res.status==status
                if status==200: assert await res.json()==dict(calls=2,correct=True)
        await usage(ui.token,200)
        if trial is not None:
            assert chat.campaign.counts == [2,200,40] and chat.campaign.charged > 0
            assert chat.campaign.active is None and chat.campaign.account == ui.owner['id']
        await usage('Bearer '+cfg['ben'],403)
        await denied('null')
        await denied('https://unrelated.example.test')
        other=(await profiles.rpc(chat.worker,'create'))['sessionId']
        await reports.bind(chat.worker,other,ui.token)
        for session,token in [(other,ui.token),(ui.session,'Bearer '+cfg['ben']),(ui.session,'Bearer '+cfg['dana'])]:
            try: await reports.take(chat.worker,session,token)
            except PermissionError: pass
            else: raise AssertionError('Cross-chat or cross-principal download')
        if revoke:
            async with http.post(cfg['url']+'/sign-out',headers={'Authorization':ui.token},allow_redirects=False) as res:
                assert res.status==200
            await usage(ui.token,403)
            assert await click('Télécharger le CSV')==403
            assert reports.available(chat.worker,ui.session,ui.token)
        else:
            # Move only the browser grant clock, not the database session or report TTL.
            expires=ui.expires
            ui.expires=0
            await denied(ui.origin)
            ui.expires=expires
            async with tab.expect_download(timeout=8000) as pending:
                await tab.get_by_role('button',name='Télécharger le CSV').click(timeout=8000)
            download=await pending.value
            try:
                assert download.suggested_filename=='projects.csv' and await download.failure() is None
                assert (await download.path()).read_bytes()==b'status,count\nplanned,1\nin_progress,1\ndone,1\n'
            finally: await download.delete()
            await denied(ui.origin)
    print('PASS:',chat.label,'— signed-in DSH chat,', 'revoked' if revoke else 'download and replay')


if __name__=='__main__':
    if not __debug__ or sys.argv[3:]!=['--offline-transport']: raise SystemExit('Explicit offline fixture required')
    profiles.ENGINE=Path(sys.argv[1]).resolve(strict=True)
    profiles.BIN=profiles.ENGINE/'node_modules/@deepseek-ai/dsh/lib/bin.js'
    for revoke in [False, True]:
        with tempfile.TemporaryDirectory() as tmp:
            asyncio.run(exercise(Path(tmp).resolve(),Path(sys.argv[2]).resolve(strict=True),revoke))
