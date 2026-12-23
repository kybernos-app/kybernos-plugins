"""Loopback-only DSH native client acceptance trial. No real credentials or models."""
import asyncio
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path
import secrets
import sys
import tempfile
from urllib.parse import urlsplit

import aiohttp
from aiohttp import web
from playwright.async_api import async_playwright
import profiles

LOCK = '''<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kybernos Business</title><style>:root{color-scheme:light dark}body{margin:0;font:16px/1.5 system-ui;display:grid;min-height:100dvh;place-items:center}main{max-width:28rem;padding:24px}b{font-size:14px}h1{font-size:24px}</style>
<main><b>Kybernos Business</b><h1>Accès interrompu</h1><p>Ton accès à cet espace a pris fin. Contacte l’administrateur de ton entreprise si nécessaire.</p></main></html>'''

# Only in the temporary proxy, not a patch to the engine. Clear the page even when the user is idle.
GUARD = b'''<style>@media(max-width:480px){[data-trial-actions]{display:flex!important;flex-direction:column!important;gap:8px!important}[data-trial-actions]>button{width:100%!important;min-height:40px!important}}</style><script>
new MutationObserver((_,observer)=>{for(const b of document.querySelectorAll('button')){
 if(b.textContent.trim()==='Ajouter une cl\\u00e9 API' && b.parentElement.children.length===2){
 b.parentElement.setAttribute('data-trial-actions','');observer.disconnect();break}
}}).observe(document.documentElement,{subtree:true,childList:true});
(()=>{const check=async()=>{try{const r=await fetch('/_pilot/check',{cache:'no-store',signal:AbortSignal.timeout(3500)});if(r.status===204){setTimeout(check,750);return}}catch{}document.documentElement.replaceChildren();location.replace('/_pilot/locked')};check()})()</script>'''


@asynccontextmanager
async def native_gateway(clients, cfg, http):
    tickets = {name: secrets.token_urlsafe(32) for name in clients}
    active = {name: set() for name in clients}
    ended = {name: asyncio.Event() for name in clients}
    identity = {v: k for k, v in tickets.items()}

    async def allowed(name):
        if not name or ended[name].is_set():
            return False
        try:
            async with http.get(cfg['url'] + '/me', headers={'Authorization': 'Bearer ' + cfg[name]},
                                allow_redirects=False, timeout=aiohttp.ClientTimeout(total=3)) as r:
                ok = r.status == 200 and await r.json() == {'id': name, 'space': 'north'}
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError):
            ok = False
        if not ok:
            ended[name].set()
        return ok and not ended[name].is_set()

    async def relay(src, dst, name):
        async for message in src:
            if ended[name].is_set():
                break
            if message.type == aiohttp.WSMsgType.TEXT:
                await dst.send_str(message.data)
            elif message.type == aiohttp.WSMsgType.BINARY:
                await dst.send_bytes(message.data)
            else:
                break

    async def watch(name):
        while await allowed(name):
            try:
                await asyncio.wait_for(ended[name].wait(), 0.5)
            except asyncio.TimeoutError:
                continue
            return

    async def handle(req):
        if req.host != origin[7:] or req.headers.get('Origin', origin) != origin:
            raise web.HTTPForbidden()
        name = identity.get(req.cookies.get('trial'))
        if req.path == '/_pilot/locked' or not await allowed(name):
            return web.Response(status=403, text=LOCK, content_type='text/html', headers={'Cache-Control': 'no-store'})
        if req.path == '/_pilot/check':
            return web.Response(status=204, headers={'Cache-Control': 'no-store'})
        base, client, _ = clients[name]
        if not req.raw_path.startswith('/') or req.raw_path.startswith('//') or 'token' in req.query:
            raise web.HTTPForbidden()
        target = base + req.raw_path
        if req.headers.get('Upgrade', '').lower() == 'websocket':
            if req.headers.get('Origin') != origin:
                raise web.HTTPForbidden()
            async with client.ws_connect(target, origin=base) as upstream:
                ws = web.WebSocketResponse()
                await ws.prepare(req)
                active[name].add(ws)
                tasks = [asyncio.create_task(op) for op in (relay(ws, upstream, name), relay(upstream, ws, name), watch(name))]
                try:
                    await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                finally:
                    for task in tasks:
                        task.cancel()
                    await asyncio.gather(*tasks, return_exceptions=True)
                    await ws.close(code=1008 if ended[name].is_set() else 1000)
                    active[name].discard(ws)
                return ws
        if req.method not in ('GET', 'HEAD', 'POST') or (req.method == 'POST' and req.headers.get('Origin') != origin):
            raise web.HTTPForbidden()
        headers = {k: req.headers[k] for k in ('Content-Type', 'Accept', 'Accept-Language') if k in req.headers}
        headers['Origin'] = base
        async with client.request(req.method, target, headers=headers, data=await req.read() or None, allow_redirects=False) as r:
            if r.status in (301, 302, 303, 307, 308):
                raise web.HTTPForbidden()
            body = await r.read()
            if req.path == '/' and r.content_type == 'text/html':
                body = body.replace(b'</head>', GUARD + b'</head>', 1)
            if ended[name].is_set() or (req.path.startswith('/api/') and not await allowed(name)):
                raise web.HTTPForbidden()
            return web.Response(status=r.status, body=body, headers={'Cache-Control': 'no-store',
                'Content-Type': r.headers.get('Content-Type', 'application/octet-stream'), 'X-Frame-Options': 'DENY'})

    app = web.Application()
    app.router.add_route('*', '/{tail:.*}', handle)
    runner = web.AppRunner(app, access_log=None, shutdown_timeout=2)
    await runner.setup()
    try:
        await web.TCPSite(runner, '127.0.0.1', 0).start()
        origin = f'http://127.0.0.1:{runner.addresses[0][1]}'
        yield origin, tickets, active, ended
    finally:
        for event in ended.values():
            event.set()
        await runner.cleanup()


async def trial(root, repo):
    out = Path(tempfile.mkdtemp(prefix='kb-native-check-'))
    print(out, flush=True)
    async with AsyncExitStack() as stack:
        for name in ('alice', 'ben', 'auth'):
            (root/name).mkdir(mode=0o700)
        cfg = await stack.enter_async_context(profiles.auth_fixture(repo, root/'auth'))
        http = await stack.enter_async_context(aiohttp.ClientSession(cookie_jar=aiohttp.DummyCookieJar()))
        clients = {n: await stack.enter_async_context(profiles.instance(root/n)) for n in ('alice', 'ben')}
        ids = {n: (await profiles.rpc(c, 'create'))['sessionId'] for n, c in clients.items()}
        origin, tickets, active, ended = await stack.enter_async_context(native_gateway(clients, cfg, http))
        pw = await stack.enter_async_context(async_playwright())
        browser = await pw.chromium.launch(channel='chrome', headless=True, args=['--disable-background-networking'])
        stack.push_async_callback(browser.close)
        pages = {}
        errors = []
        async def local(route):
            if route.request.url.startswith(origin + '/'):
                await route.continue_()
            else:
                await route.abort()
        for name, width, theme in [('alice', 1280, 'light'), ('ben', 390, 'dark')]:
            ctx = await browser.new_context(viewport={'width': width, 'height': 820}, locale='fr-FR', color_scheme=theme, service_workers='block')
            await ctx.route('**/*', local)
            await ctx.add_cookies([dict(name='trial', value=tickets[name], url=origin, httpOnly=True, sameSite='Strict')])
            page = await ctx.new_page()
            pages[name] = page
            page.on('pageerror', lambda e: errors.append(type(e).__name__))
            page.on('response', lambda r: errors.append((r.status, urlsplit(r.url).path[:55])) if r.status >= 400 else None)
            response = await page.goto(origin, wait_until='networkidle', timeout=25000)
            assert response.status == 200
            await page.get_by_role('button', name='Continuer', exact=True).first.click(timeout=5000)
            await page.get_by_text("Avis d'aperçu", exact=True).wait_for(state='hidden', timeout=5000)
            await page.get_by_text('Ajouter une clé API', exact=True).first.wait_for(timeout=5000)
            await page.evaluate('''async () => {await document.fonts.ready; await Promise.allSettled(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished))}''')
            await page.screenshot(path=out/(name+'.png'))
            print(name, len(active[name]), errors[:6], await page.locator('[data-trial-actions]').count(), flush=True)
            assert active[name]
        assert not errors, errors[:5]
        await pages['ben'].set_viewport_size({'width':340,'height':820})
        await pages['ben'].get_by_text('Ajouter une clé API', exact=True).first.wait_for(timeout=5000)
        await pages['ben'].screenshot(path=out/'narrow.png')
        for name, other in [('alice','ben'),('ben','alice')]:
            result = await pages[name].evaluate('''async () => (await fetch('/api/session/list', {method:'POST', headers:{'content-type':'application/json'},body:JSON.stringify({type:'client-request',rpcId:crypto.randomUUID(),method:'session/list',payload:{args:{_request:{}}}})})).text()''')
            assert ids[name] in result and ids[other] not in result
        closed = asyncio.Event()
        pages['ben'].on('websocket', lambda s: s.on('close', lambda _: closed.set()))
        await pages['ben'].reload(wait_until='networkidle')
        assert active['ben']
        async with http.post(cfg['url']+'/revoke', headers={'Authorization':'Bearer '+cfg['alice']}) as r:
            assert r.status == 200
        await asyncio.wait_for(ended['ben'].wait(), 6)
        await asyncio.wait_for(closed.wait(), 6)
        await pages['ben'].wait_for_url(origin+'/_pilot/locked', timeout=6500)
        await pages['ben'].get_by_role('heading', name='Accès interrompu').wait_for(timeout=3000)
        await pages['ben'].screenshot(path=out/'locked.png')
        assert (await pages['ben'].goto(origin)).status == 403
        assert (await pages['alice'].reload(wait_until='networkidle')).status == 200 and active['alice']
        print('PASS: native sessions and revocation')


if __name__ == '__main__':
    if not __debug__ or len(sys.argv) != 4 or sys.argv[3] != '--disposable-ui-only' or sys.platform != 'darwin':
        raise SystemExit('Native forwarding excluded from Business. For local UI regression only: append --disposable-ui-only')
    profiles.ENGINE = Path(sys.argv[1]).resolve(strict=True)
    profiles.BIN = profiles.ENGINE / 'node_modules/@deepseek-ai/dsh/lib/bin.js'
    assert profiles.BIN.is_file() and profiles.ENGINE not in (Path.home(), Path.home()/'.dsh', Path('/'))
    with tempfile.TemporaryDirectory() as temp:
        asyncio.run(trial(Path(temp).resolve(), Path(sys.argv[2]).resolve(strict=True)))
