"""Chrome console trial for three members. Browser traffic stays on the fixture's private pipes; the transport only gets an index."""
import asyncio
import base64
import json
import os
from pathlib import Path
import sys
import traceback
from urllib.parse import parse_qs, urlsplit

from playwright.async_api import async_playwright


async def run(data):
    # Imported here so that a missing transport is reported like any other failure.
    from pilot_transport import Member, BASE
    members = []

    origin = data['origin']
    lock = asyncio.Lock()
    errors = []

    async def exchange(**request):
        async with lock:
            print(json.dumps(request), flush=True)
            return json.loads(await asyncio.to_thread(sys.stdin.readline))

    async def member(browser, index, cookie):
        link = Member(index)
        members.append(link)
        connected = asyncio.get_running_loop().create_future()

        async def gate(route, url):
            try:
                assert not connected.done()
                ticket, = parse_qs(url.query)['t']
                assert await exchange(index=index, method='gate', body=ticket) is True
                await link.open()
                await route.fulfill(status=200, content_type='text/html', headers={'referrer-policy': 'no-referrer'},
                                    body=f'<script>location.replace("{BASE}/")</script>')
                connected.set_result(True)
            except Exception as exc:
                errors.append('gate')
                if not connected.done():
                    connected.set_exception(exc)

        async def answer(route):
            req = route.request
            url = urlsplit(req.url)
            if req.url.startswith(BASE + '/'):
                return await link.http(route)
            if url.path == '/__gate/ticket' and req.is_navigation_request() and req.method == 'GET':
                return await gate(route, url)
            if not req.url.startswith(origin + '/'):
                errors.append('external')
                return await route.abort()
            headers = await req.all_headers()
            result = await exchange(index=index, method=req.method, path=req.url[len(origin):], cookie=headers.get('cookie', ''),
                                    origin=headers.get('origin', ''), expected=headers.get('x-kybernos-open-as'), body=req.post_data)
            result['body'] = base64.b64decode(result['body'])
            await route.fulfill(**result)

        ctx = await browser.new_context(service_workers='block', locale='fr-FR', color_scheme='dark' if index == 2 else 'light')
        await ctx.route('**/*', answer)
        await ctx.route_web_socket('**/*', link.websocket)
        for pair in cookie.split('; '):
            name, value = pair.split('=', 1)
            await ctx.add_cookies([dict(name=name, value=value, url=origin, httpOnly=True)])
        page = await ctx.new_page()
        page.on('pageerror', lambda _: errors.append('js'))
        page.set_default_timeout(7000)
        response = await page.goto(origin + '/account?lang=fr&ws=' + data['workspace'] + '#plan')
        assert response.status == 200
        # The Plan card shows a person's own computer: the owner has it, the others use the team's list.
        button = page.locator('#kybOpen')
        if index > 1:
            await page.locator('#nav-computers').click()
            button = page.locator('[data-vmopen="' + data['computer'] + '"]:visible').first
        async with page.expect_popup() as opened:
            await button.click()
        popup = await opened.value
        await asyncio.wait_for(connected, 60)
        await popup.set_viewport_size(dict(width=[1120, 390, 900][index-1], height=780))
        await popup.wait_for_url(BASE + '/', wait_until='domcontentloaded', timeout=40000)
        for _ in range(150):
            if link.active and link.received and await popup.locator('button:visible').count() >= 3:
                break
            await asyncio.sleep(.2)
        if os.environ.get('TRIAL_SHOTS'):
            await popup.screenshot(path=str(Path(os.environ['TRIAL_SHOTS']) / f'profile-{index}.png'))
        if not (link.active and link.received and link.resources > 2):
            raise RuntimeError('not connected')
        assert await popup.evaluate('window.opener === null')
        assert len(ctx.pages) == 2
        return popup, link

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(channel='chrome', args=['--disable-background-networking', '--no-proxy-server'])
        try:
            # One after the other, every window kept open until all three are connected.
            receipts = [await member(browser, index, cookie) for index, cookie in enumerate(data['cookies'], 1)]
            assert len(receipts) == 3
            for popup, link in receipts:
                assert link.active and await popup.locator('button:visible').count() >= 3
            assert not errors, errors
        finally:
            await browser.close()
            await asyncio.gather(*(m.close() for m in members))


if __name__ == '__main__':
    try:
        asyncio.run(run(json.loads(sys.stdin.readline())))
        print('verified', flush=True)
    except Exception as exc:
        # Type and line numbers only: a message could carry a ticket or a cookie.
        print('error', type(exc).__name__, *(f.lineno for f in traceback.extract_tb(exc.__traceback__)
                                            if f.filename == __file__), flush=True)
        sys.exit(1)
