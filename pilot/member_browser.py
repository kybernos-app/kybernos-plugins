"""Synthetic local Chrome acceptance. No existing browser profile or live account."""
import asyncio
import json
import re
import secrets
import sys
import tempfile
import uuid
from contextlib import AsyncExitStack
from pathlib import Path
from urllib.parse import urlsplit

import aiohttp
from playwright.async_api import async_playwright
import profiles
from member_trial import gate


async def run(root):
    people = [str(uuid.uuid4()) for _ in range(3)]
    hosts = [secrets.token_hex(16) + '.localhost' for _ in people]
    tickets = {}
    checked = {p: asyncio.Event() for p in people}
    workers = {}
    async with AsyncExitStack() as stack:
        (root / 'gate').mkdir(mode=0o700)
        for i in range(3):
            home = root / f'member-{i}'
            home.mkdir(mode=0o700)
            workers[i] = await stack.enter_async_context(profiles.instance(home, local_host=hosts[i]))
        ids = [(await profiles.rpc(w, 'create'))['sessionId'] for w in workers.values()]
        assert len(set(ids)) == 3
        base = await stack.enter_async_context(gate(root / 'gate', workers, people, tickets, checked, hosts,
                                                   workspace=str(uuid.uuid4()), create=True))
        origins = [base.replace('127.0.0.1', host) for host in hosts]
        common = base.replace('127.0.0.1', 'team.localhost')
        issued, leaks, posts = set(), [], []
        pw = await stack.enter_async_context(async_playwright())
        browser = await pw.chromium.launch(channel='chrome', headless=True, args=['--disable-background-networking', '--no-proxy-server'])
        stack.push_async_callback(browser.close)

        async def local(route):
            if route.request.url.startswith(common + '/__gate/ticket?'):
                return await route.continue_()
            if any(route.request.url.startswith(o + '/') for o in origins):
                req = route.request
                if any(code in req.url or code in str(req.headers) or code.encode() in (req.post_data_buffer or b'') for code in issued):
                    leaks.append(True)
                if req.url.endswith('/__gate/transfer'):
                    posts.append((req.method, req.headers.get('origin')))
                await route.continue_()
            else:
                await route.abort()

        async def socket(ws):
            if any(ws.url.startswith(o.replace('http:', 'ws:') + '/') for o in origins):
                ws.connect_to_server()
            else:
                await ws.close()

        async def tab():
            ctx = await browser.new_context(service_workers='block')
            stack.push_async_callback(ctx.close)
            await ctx.route('**/*', local)
            await ctx.route_web_socket('**/*', socket)
            return await ctx.new_page()

        def link(i, target=None):
            ticket = secrets.token_urlsafe(32)
            tickets[ticket] = people[i]
            if target is None:  # Monitor common-entry tickets, not the deliberate wrong-host request.
                issued.add(ticket)
            return (common if target is None else origins[target]) + '/__gate/ticket?t=' + ticket

        async def history(page, i):
            result = await page.evaluate('''async () => {
              const r = await fetch('/api/session/list', {method:'POST', headers:{'content-type':'application/json'},
                body:JSON.stringify({type:'client-request',rpcId:crypto.randomUUID(),method:'session/list',payload:{args:{_request:{}}}})})
              return r.ok ? (await r.json()).result.value : r.status
            }''')
            assert [v in json.dumps(result) for v in ids] == [i == j for j in range(3)], ('history', i, type(result).__name__)

        async def login(page, i):
            response = await page.goto(link(i), wait_until='commit')
            assert response.status == 200, ('ticket', response.status)
            await page.wait_for_url(origins[i] + '/', wait_until='networkidle', timeout=15000)
            assert await page.evaluate('Boolean(window.__DSH_BOOT__)'), 'Missing DSH shell'
            assert not await page.context.cookies(common)
            await history(page, i)

        pages = [await tab() for _ in people]
        await asyncio.gather(*(login(page, i) for i, page in enumerate(pages)))
        assert not leaks and posts == [('POST', common)] * 3 and not tickets
        print('PASS: common entry, three private Chrome histories, no common cookies or ticket forwarded')
        a, b, c = pages
        key = await a.evaluate('''async () => {
          const r = await fetch('/__gate/shares', {method:'POST', headers:{'X-Team-Share':'1',
            'Content-Type':'application/octet-stream'}, body:new Uint8Array([0,42,255])})
          return r.status === 201 ? (await r.json()).id : null
        }''')
        assert key
        for page in [b, c]:
            assert await page.evaluate('''async key => {
              const r = await fetch('/__gate/shares/'+key, {headers:{'X-Team-Share':'1'}})
              return Array.from(new Uint8Array(await r.arrayBuffer()))
            }''', key) == [0, 42, 255]
        assert await a.evaluate('''key => fetch('/__gate/shares/'+key, {method:'DELETE',
          headers:{'X-Team-Share':'1'}}).then(r=>r.status)''', key) == 204
        assert await b.evaluate('''key => fetch('/__gate/shares/'+key,
          {headers:{'X-Team-Share':'1'}}).then(r=>r.status)''', key) == 404
        print('PASS: voluntary binary sharing across three origins and withdrawal')
        await a.evaluate("localStorage.setItem('test-private','A'); sessionStorage.setItem('test-private','A')")
        assert await a.evaluate("localStorage.getItem('test-private') === 'A' && sessionStorage.getItem('test-private') === 'A'")
        cookies = await a.context.cookies(origins[0])
        cookie = next(k for k in cookies if k['name'] == 'kybernos_gate')
        assert cookie['httpOnly']
        async with aiohttp.ClientSession() as client:
            for i, expected in [(0, 200), (1, 401)]:
                async with client.get(base + '/__gate/shares', headers={
                    'Host': urlsplit(origins[i]).netloc, 'X-Team-Share': '1',
                    'Cookie': 'kybernos_gate=' + cookie['value']}) as r:
                    assert r.status == expected, ('cookie binding', r.status)
        sibling = await a.context.new_page()
        assert (await sibling.goto(origins[0] + '/__gate/health')).status == 200
        await history(sibling, 0)
        assert await a.evaluate("fetch('/__gate/logout',{method:'POST'}).then(r=>r.status)") == 200
        assert await sibling.evaluate("fetch('/__gate/shares',{headers:{'X-Team-Share':'1'}}).then(r=>r.status)") == 401
        assert (await a.goto(link(1, 0))).status == 403
        await login(a, 1)
        assert await a.evaluate("localStorage.getItem('test-private') === null && sessionStorage.getItem('test-private') === null")
        assert await sibling.evaluate("fetch('/__gate/shares',{headers:{'X-Team-Share':'1'}}).then(r=>r.status)") == 401
        await asyncio.gather(history(b, 1), history(c, 2))
        assert not leaks and posts == [('POST', common)] * 4
        print('PASS: host-bound cookies and tickets, sibling logout, A to B storage separation, peers unaffected')

        async with aiohttp.ClientSession(cookie_jar=aiohttp.DummyCookieJar()) as client:
            async def begin():
                path = link(0).removeprefix(common)
                for expected in [200, 403]:
                    async with client.get(base + path, headers={'Host': urlsplit(common).netloc}) as r:
                        assert r.status == expected and not r.cookies
                        if expected == 200:
                            text = await r.text()
                            assert not any(t in text for t in issued)
                            code = re.search(r'name="pass" value="([\w-]{43})"', text)[1]
                return code

            async def finish(code, target=0, origin=common):
                headers = {'Host': urlsplit(origins[target]).netloc, 'Origin': origin}
                async with client.post(base + '/__gate/transfer', headers=headers, data={'pass': code}) as r:
                    assert bool(r.cookies) == (r.status == 200)
                    return r.status

            code = await begin()
            assert await finish(code, 1) == await finish(code, origin='null') == 403
            assert sorted(await asyncio.gather(finish(code), finish(code))) == [200, 403]
            assert await finish(code) == 403
            code = await begin()
            removed = people.pop(0)
            try:
                assert await finish(code) == 403
            finally:
                people.insert(0, removed)
            assert await finish(code) == 403
            print('PASS: wrong host/origin, ticket replay, simultaneous reuse and removal during transfer')


if __name__ == '__main__':
    if not __debug__ or sys.platform != 'darwin' or len(sys.argv) != 2:
        raise SystemExit('Expected macOS, assertions enabled and ENGINE_ROOT')
    profiles.ENGINE = Path(sys.argv[1]).resolve(strict=True)
    profiles.BIN = profiles.ENGINE / 'node_modules/@deepseek-ai/dsh/lib/bin.js'
    assert profiles.BIN.is_file() and profiles.ENGINE not in (Path.home(), Path.home()/'.dsh', Path('/'))
    with tempfile.TemporaryDirectory(prefix='business-chrome-') as tmp:
        asyncio.run(run(Path(tmp).resolve()))
