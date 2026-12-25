"""Disposable macOS acceptance harness only. Not a production isolation boundary."""
import asyncio, json, os, signal, socket, sys, tempfile, uuid
import aiohttp
from aiohttp import web
from urllib.parse import urlsplit
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path

NODE = '/opt/homebrew/bin/node'


def policy(home, port, model_port=None):
    outbound = ''
    if model_port is not None:
        if type(model_port) is not int or not 1024 <= model_port <= 65535:
            raise ValueError('Expected a local model port')
        outbound = f'(allow network-outbound (remote ip "localhost:{model_port}"))'
    return f'''(version 1)
    (allow default)
    (deny file-read-data (require-all (require-any (subpath "/Users") (subpath "/Volumes") (subpath "/private/var/folders") (subpath "/private/tmp")) (require-not (subpath {json.dumps(str(ENGINE))})) (require-not (subpath {json.dumps(str(home))}))))
    (deny file-write* network* signal mach-priv*)
    (allow signal (target self))
    (allow file-read* (subpath {json.dumps(str(ENGINE))}))
    (allow file-write* file-read* (subpath {json.dumps(str(home))}) (literal "/dev/null"))
    (allow network-bind network-inbound (local ip "localhost:{port}"))
    {outbound}
    '''


def command(home, port, model_port=None):
    return ['/usr/bin/sandbox-exec', '-p', policy(home, port, model_port), NODE]


def clean_env(home):
    return dict(PATH='/opt/homebrew/bin:/bin:/usr/bin', HOME=str(home), TMPDIR=str(home),
                DSH_HOME=str(home/'state'), LANG='en_US.UTF-8', CI='1', NO_COLOR='1')


async def spawn(home, port, *args, channel=None, model=None):
    env=clean_env(home)
    if channel is not None: env['KB_TEST_FD']=str(channel.fileno())
    if model is not None: env['KB_CHAT_GRANT']=model[1]
    return await asyncio.create_subprocess_exec(*command(home, port, model[0] if model else None), *args, cwd=home, env=env,
        pass_fds=() if channel is None else (channel.fileno(),),
        start_new_session=True, stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT)


@asynccontextmanager
async def instance(home, channel=None, model=None, *, local_host=None):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    base = f'http://127.0.0.1:{port}'
    extra=[] if channel is None else ['--patch',str(home/'probe.yml')]
    if local_host is not None:
        if not local_host.endswith('.localhost') or len(local_host) != 42 or not set(local_host[:32]) <= set('0123456789abcdef'):
            raise ValueError('Expected a disposable localhost name')
        extra.extend(['--trusted-host', local_host])
    p = await spawn(home, port, str(BIN), 'web', *extra, '--no-open', '--host', '127.0.0.1', '--port', str(port),channel=channel,model=model)
    drain = None
    try:
        while True:
            line = await asyncio.wait_for(p.stdout.readline(), 15)
            if not line:
                raise RuntimeError('isolated DSH did not start')
            if line.startswith(('dsh web: ' + base + '/?token=').encode()):
                break
        drain = asyncio.create_task(p.stdout.read())
        async with aiohttp.ClientSession(cookie_jar=aiohttp.CookieJar(unsafe=True), timeout=aiohttp.ClientTimeout(total=15)) as c:
            # Only the trusted harness exchanges the one-time bootstrap URL of its own child.
            query = urlsplit(line.decode().strip().split()[-1]).query
            async with c.get(base + '/?' + query, allow_redirects=False) as r:
                assert r.status == 303 and r.cookies
            yield base, c, p.pid
    finally:
        if p.returncode is None:
            os.killpg(p.pid, signal.SIGTERM)
            try:
                await asyncio.wait_for(p.wait(), 4)
            except asyncio.TimeoutError:
                os.killpg(p.pid, signal.SIGKILL)
        await p.wait()
        if drain:
            await drain


async def rpc(instance, action, request=None):
    base, c, _ = instance
    body = dict(type='client-request', rpcId=str(uuid.uuid4()), method='session/' + action,
                payload={'args': {('_request' if action == 'list' else 'request'): request or {}}})
    async with c.post(base + '/api/session/' + action, headers={'Origin': base}, json=body) as r:
        assert r.status == 200, (action, r.status)
        result = await r.json()
        assert 'result' in result and 'value' in result['result'], (action, list(result))
        return result['result']['value']


async def boundaries(home, other):
    p = await spawn(home, 43211, '-e', '''
      const fs=require('node:fs');
      if(fs.readFileSync('marker','utf8')!==process.argv[1]) process.exit(1);
      for (const op of [() => fs.readFileSync(process.argv[2]),() => fs.writeFileSync(process.argv[2],'refuse')]) {
        try { op(); process.exit(2) } catch(e) { if(!['EPERM','EACCES'].includes(e.code)) throw e }
      }''', home.name, str(other / 'marker'))
    await p.communicate()
    assert p.returncode == 0, ('sandbox check', p.returncode)


@asynccontextmanager
async def auth_fixture(repo, home, *, business_login=False, three_members=False):
    if business_login and three_members:
        raise ValueError('Choose a single test fixture')
    p = await asyncio.create_subprocess_exec(NODE, str(Path(__file__).with_name('auth')/'start.mjs'), str(repo),
        *(['--business-login'] if business_login else ['--three-members'] if three_members else []),
        env={'PATH': clean_env(repo)['PATH'], 'HOME': str(home), 'TMPDIR': tempfile.gettempdir()},
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
    try:
        while True:
            line = await asyncio.wait_for(p.stdout.readline(), 60)
            if not line:
                raise RuntimeError('Auth fixture exited before ready')
            if line.startswith(b'{'):
                cfg = json.loads(line)
                if all(k in cfg for k in ['alice', 'ben', 'url']):
                    break
        assert cfg['url'].startswith('http://127.0.0.1:')
        yield cfg
    finally:
        p.stdin.close()
        await asyncio.wait_for(p.wait(), 30)
        assert p.returncode == 0


@asynccontextmanager
async def gateway(workers, cfg, http, reports=None, browser_tickets=None):
    # One common address. Only the server can choose the target DSH, never the caller.
    async def resolve(req, authorization=None):
        headers = {'Authorization': req.headers.get('Authorization', '') if authorization is None else authorization}
        async with http.get(cfg['url'] + '/me', headers=headers, allow_redirects=False) as res:
            if res.status != 200:
                raise web.HTTPForbidden()
            actor = await res.json()
        worker = workers.get((actor.get('space'), actor.get('id')))
        if not worker:
            raise web.HTTPForbidden()
        return worker

    async def route(req):
        worker = await resolve(req)
        action = 'create' if req.method == 'POST' else 'list'
        data = await rpc(worker, action)
        if await resolve(req) is not worker:
            raise web.HTTPForbidden()
        if reports is not None and action=='create':
            await reports.bind(worker,data['sessionId'],req.headers['Authorization'])
        return web.json_response(data, headers={'Cache-Control': 'no-store'})

    async def live(req):
        # A narrow, read-only test channel. Never proxy arbitrary DSH messages.
        worker = await resolve(req)
        ws = web.WebSocketResponse(max_msg_size=64)
        await ws.prepare(req)
        try:
            while not ws.closed:
                try:
                    msg = await ws.receive(timeout=0.5)
                except asyncio.TimeoutError:
                    msg = None
                if await resolve(req) is not worker:
                    raise web.HTTPForbidden()
                if msg is None:
                    continue
                if msg.type != aiohttp.WSMsgType.TEXT or msg.data != 'list':
                    break
                data = await rpc(worker, 'list')
                if await resolve(req) is not worker:
                    raise web.HTTPForbidden()
                await ws.send_json(data)
        except (web.HTTPForbidden, aiohttp.ClientError, asyncio.TimeoutError):
            await ws.close(code=1008, message=b'access ended')
        finally:
            await ws.close()
        return ws

    app = web.Application()
    app.router.add_get('/sessions/live', live, allow_head=False)
    app.router.add_get('/sessions', route, allow_head=False)
    app.router.add_post('/sessions', route)
    if reports is not None:
        async def download(req, session, authorization):
            worker=await resolve(req,authorization)
            try:
                csv=await reports.take(worker,session,authorization)
            except PermissionError:
                raise web.HTTPForbidden()
            if await resolve(req,authorization) is not worker: raise web.HTTPForbidden()
            return web.Response(body=csv.encode(),content_type='text/csv',headers={
                'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
                'Content-Disposition':'attachment; filename="projects.csv"'})
        async def api_download(req):
            return await download(req,req.match_info['session'],req.headers.get('Authorization',''))
        app.router.add_post('/sessions/{session}/report',api_download)
        if browser_tickets is not None:
            # Only the disposable browser test provisions these bindings. The
            # browser cannot choose a principal, session, file or destination.
            from report_browser import attachment
            async def browser(req):
                binding=browser_tickets.get(req.cookies.get('trial'))
                if (not binding or req.host!=origin[7:] or req.raw_path!='/attachment'
                        or 'Authorization' in req.headers or req.can_read_body
                        or req.headers.get('Origin',origin)!=origin):
                    raise web.HTTPForbidden()
                session,authorization=binding
                if req.method=='POST':
                    if req.headers.get('Origin')!=origin: raise web.HTTPForbidden()
                    return await download(req,session,authorization)
                worker=await resolve(req,authorization)
                if not reports.available(worker,session,authorization): raise web.HTTPForbidden()
                return attachment()
            app.router.add_get('/attachment',browser,allow_head=False)
            app.router.add_post('/attachment',browser)
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    try:
        await web.TCPSite(runner, '127.0.0.1', 0).start()
        origin=f'http://127.0.0.1:{runner.addresses[0][1]}'
        yield origin+'/sessions'
    finally:
        await runner.cleanup()


async def exercise(homes, cfg):
    workers, ids = {}, {}
    def bearer(name):
        return {'Authorization': 'Bearer ' + cfg[name]}
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=20), cookie_jar=aiohttp.DummyCookieJar()) as http:
        async with gateway(workers, cfg, http) as url:
            async with http.get(url) as r:
                assert r.status == 403
            for phase in ('create', 'restart'):
                async with AsyncExitStack() as stack:
                    for home in homes:
                        workers['north', home.name] = await stack.enter_async_context(instance(home))
                    a, b = workers.values()
                    assert a[2] != b[2]
                    for first, second in [(a, b), (b, a)]:
                        async with first[1].get(second[0] + '/', allow_redirects=False) as r:
                            assert r.status == 401, r.status
                    if phase == 'create':
                        for name in ['alice', 'ben']:
                            async with http.post(url, headers=bearer(name)) as r:
                                assert r.status == 200, r.status
                                ids[name] = (await r.json())['sessionId']
                        assert len(set(ids.values())) == 2
                    for name, other in [('alice', 'ben'), ('ben', 'alice')]:
                        async with http.get(url, headers=bearer(name)) as r:
                            text = await r.text()
                            assert r.status == 200 and ids[name] in text and ids[other] not in text
                    print('PASS:', phase, 'separate DSH histories through one authenticated address')
                    if phase == 'restart':
                        sockets = {}
                        for name in ('alice', 'ben'):
                            ws = await stack.enter_async_context(http.ws_connect(url+'/live', headers=bearer(name)))
                            sockets[name] = ws
                            await ws.send_str('list')
                            assert ids[name] in await ws.receive_str(timeout=5)
                        async with http.post(cfg['url'] + '/revoke', headers=bearer('ben')) as r:
                            assert r.status == 403
                        async with http.post(cfg['url'] + '/revoke', headers=bearer('alice')) as r:
                            assert r.status in (200, 204), r.status
                        end = await sockets['ben'].receive(timeout=5)
                        assert end.type == aiohttp.WSMsgType.CLOSE and end.data == 1008
                        await sockets['alice'].send_str('list')
                        assert ids['alice'] in await sockets['alice'].receive_str(timeout=5)
                        print('PASS: idle pilot channel closed on revocation; owner channel still live')
                        for method in ('GET', 'POST'):
                            async with http.request(method, url, headers=bearer('ben')) as r:
                                assert r.status == 403
                        async with http.get(url, headers=bearer('alice')) as r:
                            assert r.status == 200 and ids['alice'] in await r.text()
                        print('PASS: membership removal blocks read and creation without affecting owner')
                workers.clear()


async def probe():
    with tempfile.TemporaryDirectory() as d:
        homes = [Path(d).resolve()/name for name in ['alice', 'ben']]
        for home in homes:
            home.mkdir(mode=0o700)
            (home/'marker').write_text(home.name)
        await boundaries(*homes)
        await boundaries(*homes[::-1])
        print('PASS: sandbox file read/write checks in both directions')
        auth_home = Path(d).resolve()/'auth'
        auth_home.mkdir(mode=0o700)
        async with auth_fixture(Path(sys.argv[2]).resolve(strict=True), auth_home) as cfg:
            await exercise(homes, cfg)


if __name__ == '__main__':
    if not __debug__ or sys.platform != 'darwin' or len(sys.argv) != 3:
        raise SystemExit('Expected macOS and assertions enabled: python3 -B pilot/profiles.py ENGINE_ROOT SERVER_ROOT')
    ENGINE = Path(sys.argv[1]).resolve(strict=True)
    BIN = ENGINE / 'node_modules/@deepseek-ai/dsh/lib/bin.js'
    if not BIN.is_file() or ENGINE in (Path.home(), Path.home()/'.dsh', Path('/')):
        raise SystemExit('Expected an unpacked DSH npm installation root')
    asyncio.run(probe())
