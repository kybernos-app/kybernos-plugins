"""Chrome cold-wake trial. All traffic stays on the fixture's private pipes."""
import asyncio
import base64
import json
import os
import sys
import traceback
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.async_api import async_playwright


async def run(data):
    origin, mode = data['origin'], data['mode']
    lock = asyncio.Lock()
    errors = []

    async def exchange(**request):
        async with lock:
            print(json.dumps(request), flush=True)
            return json.loads(await asyncio.to_thread(sys.stdin.readline))

    async def answer(route):
        req = route.request
        url = urlsplit(req.url)
        if url.path == '/__gate/ticket' and req.is_navigation_request() and req.method == 'GET':
            ticket, = parse_qs(url.query)['t']
            assert await exchange(method='gate', body=ticket)
            return await route.fulfill(status=200, content_type='text/plain', body='Redeemed')
        if not req.url.startswith(origin + '/'):
            errors.append('external')
            return await route.abort()
        headers = await req.all_headers()
        result = await exchange(method=req.method, path=req.url[len(origin):], cookie=headers.get('cookie', ''),
                                origin=headers.get('origin', ''), expected=headers.get('x-kybernos-open-as'), body=req.post_data)
        result['body'] = base64.b64decode(result['body'])
        await route.fulfill(**result)

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(channel='chrome', args=['--disable-background-networking', '--no-proxy-server'])
        try:
            dark = mode == 'list'
            ctx = await browser.new_context(service_workers='block', locale='fr-FR', color_scheme='dark' if dark else 'light')
            await ctx.route('**/*', answer)
            await ctx.route_web_socket('**/*', lambda ws: ws.close())

            async def identity(cookie):
                await ctx.clear_cookies()
                for pair in cookie.split('; '):
                    name, value = pair.split('=', 1)
                    await ctx.add_cookies([dict(name=name, value=value, url=origin, httpOnly=True)])

            await identity(data['cookie'])
            page = await ctx.new_page()
            page.on('pageerror', lambda _: errors.append('js'))
            page.set_default_timeout(7000)
            response = await page.goto(origin + '/account?lang=fr&ws=' + data['workspace'] + '#plan')
            assert response.status == 200
            button = page.locator('#kybOpen')
            if mode == 'list':
                await page.locator('#nav-computers').click()
                button = page.locator('[data-vmopen="' + data['computer'] + '"]:visible').first
            async with page.expect_popup() as opened:
                await button.click()
            popup = await opened.value
            popup.set_default_timeout(9000)
            await popup.set_viewport_size(dict(width=360 if dark else 1120, height=660))
            await popup.locator('main[role=status] h1').wait_for()
            assert popup.url == 'about:blank'
            assert await popup.evaluate('document.documentElement.scrollWidth <= innerWidth')
            if os.environ.get('TRIAL_SHOTS') and mode != 'switch':
                with (Path(os.environ['TRIAL_SHOTS']) / f'wake-{mode}.png').open('xb') as out:
                    out.write(await popup.screenshot())
            if mode == 'switch':
                await identity(data['other'])
                async with popup.expect_event('close', timeout=10000):
                    assert await exchange(method='resume')
            else:
                assert await exchange(method='resume')
                await popup.get_by_text('Redeemed', exact=True).wait_for()
                assert await popup.evaluate('window.opener === null')
            assert not errors, errors
            assert len(ctx.pages) == (1 if mode == 'switch' else 2)
        finally:
            await browser.close()


if __name__ == '__main__':
    try:
        asyncio.run(run(json.loads(sys.stdin.readline())))
        print('verified', flush=True)
    except Exception as exc:
        print('error', type(exc).__name__, *(f.lineno for f in traceback.extract_tb(exc.__traceback__)
                                            if f.filename == __file__), flush=True)
        sys.exit(1)
