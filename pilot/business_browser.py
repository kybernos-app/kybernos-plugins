"""Driven by business.integration.mjs. Disposable browser and three sandboxed engines."""
import asyncio
import json
import re
import secrets
import sys
import tempfile
import time
import traceback
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path
from playwright.async_api import async_playwright
import profiles
import business_ui

# Constant phase names and monotonic start times, printed on error only.
PHASES = []


def mark(phase):
    PHASES.append((phase, time.monotonic()))


@asynccontextmanager
async def mark_cleanup():
    try:
        yield
    finally:
        mark('cleanup')


@asynccontextmanager
async def fixture(home, script, data):
    home.mkdir(mode=0o700)
    proc = await asyncio.create_subprocess_exec(profiles.NODE, str(Path(__file__).with_name(script)),
        cwd=home, env=profiles.clean_env(home), stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
    try:
        proc.stdin.write(json.dumps(data).encode() + b'\n')
        await proc.stdin.drain()
        yield json.loads(await asyncio.wait_for(proc.stdout.readline(), 10))
    finally:
        proc.stdin.close()
        try:
            assert await asyncio.wait_for(proc.wait(), 4) == 0
        except asyncio.TimeoutError:
            proc.kill()
            await proc.wait()
            raise


async def run(root, data):
    mark('startup')
    members = data['members']
    hosts = [secrets.token_hex(16) + '.localhost' for _ in members]
    assert len(set(m['id'] for m in members)) == len(members) == 3
    # Exits first, so cleanup is marked before the stack unwinds.
    async with AsyncExitStack() as stack, mark_cleanup():
        enter = stack.enter_async_context
        roster, ids, clients = [], [], []
        public = {key: data[key] for key in ['controller', 'workspace', 'computer']}
        for i, member in enumerate(members):
            home = root / f'member-{i}'
            home.mkdir(mode=0o700)
            worker = await enter(profiles.instance(home, local_host=hosts[i]))
            ids.append((await profiles.rpc(worker, 'create'))['sessionId'])
            roster.append(dict(person=member['id'], localHost=hosts[i], port=int(worker[0].split(':')[-1])))
            clients.append(await enter(fixture(root / f'client-{i}', 'business_host.mjs', dict(public, member=member))))
        assert len(set(ids)) == 3
        port = await enter(fixture(root / 'gate', 'member_gate.mjs', dict(public, members=roster, machine=data['machine'], create=True)))
        common = f'http://team.localhost:{port}'
        origins = [f'http://{host}:{port}' for host in hosts]
        pw = await enter(async_playwright())
        browser = await pw.chromium.launch(channel='chrome', headless=True, args=['--disable-background-networking', '--no-proxy-server'])
        # A stuck context must not consume the whole deadline before the browser
        # and the sandbox processes can close. Propagate any cleanup failure.
        async def close_chrome(resource, phase):
            mark(phase)
            # Playwright may need its own shutdown grace period for Chrome.
            await asyncio.wait_for(resource.close(), 40 if resource is browser else 8)
            if resource is browser:
                mark('driver-stop')

        stack.push_async_callback(close_chrome, browser, 'close-browser')

        async def open_member(i):
            client = clients[i]
            origin = 'http://127.0.0.1:' + str(client['port'])
            ctx = await browser.new_context(service_workers='block')
            stack.push_async_callback(close_chrome, ctx, f'close-context-{i}')

            issued, leaks = set(), []
            opened = []

            def transport(url):
                assert re.fullmatch(r'https://onboarding-team\.kybernos\.test/__gate/ticket\?t=[\w-]{43}', url)
                issued.add(url.split('?t=')[1])
                return common + url.removeprefix('https://onboarding-team.kybernos.test')

            async def local(route):
                req = route.request
                if req.is_navigation_request() and req.url.startswith('https://onboarding-team.kybernos.test/'):
                    opened.append(transport(req.url))
                    return await route.fulfill(status=302, headers={'location': opened[-1], 'cache-control': 'no-store'})
                if req.url.startswith(origins[i] + '/'):
                    if any(code in req.url or code in str(req.headers) or code.encode() in (req.post_data_buffer or b'')
                           for code in issued):
                        leaks.append(True)
                if any(route.request.url.startswith(o + '/') for o in (origin, common, origins[i])):
                    return await route.continue_()
                await route.abort()

            async def socket(ws):
                if ws.url.startswith(origins[i].replace('http:', 'ws:') + '/'):
                    ws.connect_to_server()
                else:
                    await ws.close()

            await ctx.route('**/*', local)
            await ctx.route_web_socket('**/*', socket)
            name, value = client['cookie'].split('=', 1)
            await ctx.add_cookies([dict(name=name, value=value, url=origin, httpOnly=True)])
            page = await ctx.new_page()
            await page.goto(origin)

            async def post(path, body):
                return await page.evaluate('''async ([path, body]) => (await fetch('/kybernos-cloud/'+path,
                  {method:'POST', headers:{'content-type':'application/json'},body:JSON.stringify(body)})).json()''', [path, body])

            async def ticket():
                return await post('team-dsh/open', {'workspace_id': data['workspace']})

            page.set_default_timeout(5000)
            await business_ui.mount(page, i == 2)
            if i:
                assert not (await ticket())['ok']
                button = await business_ui.join(page, members[i], i == 2)
            else:
                button = page.locator('[data-kb="space-row"][data-space="' + data['workspace'] + '"]')

            async def address():
                return transport((await ticket())['signed_url'])

            async with page.expect_popup(timeout=10000) as popup:
                if i:
                    async with page.expect_response(origin + '/kybernos-cloud/invitation/accept') as accepted:
                        await button.click()
                    joined = (await (await accepted.value).json())['joined']
                    assert joined['id'] == data['workspace'] and joined['plan_key'] == 'trialteam'
                else:
                    await button.click()
            private = await popup.value
            await private.wait_for_url(origins[i] + '/', wait_until='networkidle', timeout=15000)
            assert len(opened) == 1
            if i:
                assert not (await post('invitation/accept', {'token': members[i]['invitation']}))['ok']
            assert not await ctx.cookies(common)
            assert await private.evaluate('Boolean(window.__DSH_BOOT__)')
            assert (await page.goto(opened[0])).status == 403
            await page.goto(origin)
            assert not leaks
            return private, ticket, address

        async def history(i, denied=False):
            page = sessions[i][0]
            result = await page.evaluate('''async () => {
              const r = await fetch('/api/session/list', {method:'POST', headers:{'content-type':'application/json'},
                body:JSON.stringify({type:'client-request',rpcId:crypto.randomUUID(),method:'session/list',payload:{args:{_request:{}}}})})
              return r.ok ? (await r.json()).result.value : r.status
            }''')
            if denied:
                assert result == 401
            else:
                assert [v in json.dumps(result) for v in ids] == [i == j for j in range(3)]

        mark('open')
        sessions = await asyncio.gather(*(open_member(i) for i in range(3)))
        mark('first-read')
        await asyncio.gather(*(history(i) for i in range(3)))
        # Track actual accepted browser connections, not an attempted reconnect.
        live = [set() for _ in sessions]
        closed = asyncio.Event()
        for i, (tab, _, _) in enumerate(sessions):
            cdp = await tab.context.new_cdp_session(tab)
            await cdp.send('Network.enable')

            def handshake(event, index=i):
                if event['response']['status'] == 101:
                    live[index].add(event['requestId'])

            def ended(event, index=i):
                live[index].discard(event['requestId'])
                if index == 1 and not live[index]:
                    closed.set()

            cdp.on('Network.webSocketHandshakeResponseReceived', handshake)
            cdp.on('Network.webSocketClosed', ended)
        mark('reload')
        await asyncio.gather(*(s[0].reload(wait_until='networkidle', timeout=10000) for s in sessions))
        mark('reload-read')
        await asyncio.gather(*(history(i) for i in range(3)))
        page, retry, address = sessions[1]
        mark('owner-cancel-wait')
        print('opened', flush=True)
        assert await asyncio.to_thread(sys.stdin.readline) == 'cancelled\n'
        mark('active-read')
        await asyncio.gather(*(history(i) for i in range(3)))
        pending = await address()
        assert all(live)
        original = [group.copy() for group in live]
        closed.clear()
        mark('owner-remove-wait')
        print('still-active', flush=True)
        assert await asyncio.to_thread(sys.stdin.readline) == 'removed\n'
        mark('revocation')
        # No share read or other forced revalidation until the open tunnel closes.
        await asyncio.wait_for(closed.wait(), 50)
        assert not live[1] and all(original[i] <= live[i] for i in (0, 2))
        mark('revoked-read')
        print('disconnected', flush=True)
        await asyncio.gather(history(0), history(1, True), history(2))
        mark('replay')
        replay = await page.context.new_page()
        assert (await replay.goto(pending)).status == 403
        mark('retry')
        assert (await retry()) == {'ok': False, 'error': 'business_unavailable'}
        mark('shares')
        assert await page.evaluate("fetch('/__gate/shares',{headers:{'X-Team-Share':'1'}}).then(r=>r.status)") == 401
        mark('final-read')
        await asyncio.gather(history(0), history(1, True), history(2))
    print('revoked', flush=True)


if __name__ == '__main__':
    if not __debug__ or sys.platform != 'darwin' or len(sys.argv) != 2:
        raise SystemExit('Expected macOS, assertions and a test engine')
    profiles.ENGINE = Path(sys.argv[1]).resolve(strict=True)
    profiles.BIN = profiles.ENGINE / 'node_modules/@deepseek-ai/dsh/lib/bin.js'
    try:
        with tempfile.TemporaryDirectory(prefix='business-chain-') as tmp:
            asyncio.run(asyncio.wait_for(run(Path(tmp).resolve(), json.loads(sys.stdin.readline())), 105))
    except Exception as error:
        mark('failed')
        print('error', type(error).__name__, *(Path(f.filename).stem + ':' + str(f.lineno) for f in traceback.extract_tb(error.__traceback__) if Path(f.filename).stem.startswith('business_')),
            *(f'{phase}:{round((at - PHASES[0][1]) * 1000)}' for phase, at in PHASES), flush=True)
        sys.exit(1)
