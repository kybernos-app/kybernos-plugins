"""Local-only P0 boundary trial. No native DSH upstream or generic request forwarding."""
import asyncio
from contextlib import AsyncExitStack, asynccontextmanager
import json
from pathlib import Path
import sys
import tempfile
import uuid

import aiohttp
from aiohttp import web
from profiles import auth_fixture, NODE

ROOT = Path(__file__).resolve().parent.parent


@asynccontextmanager
async def service(folder, space):
    paths = [ROOT/'pilot/business.mjs', ROOT/'pilot/data.mjs', ROOT/'packages/kybernos-db', folder]
    proc = await asyncio.create_subprocess_exec(NODE, '--permission',
        *['--allow-fs-read='+str(p) for p in paths], '--allow-fs-write='+str(folder),
        str(paths[0]), space, cwd=folder, env={'HOME':str(folder)},
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE)
    try:
        ready = await asyncio.wait_for(proc.stdout.readline(), 10)
        if not ready or json.loads(ready) != {'ready': True}:
            raise RuntimeError('No restricted data service; no fallback')
        yield proc
    finally:
        proc.stdin.close()
        await asyncio.wait_for(proc.wait(), 5)


@asynccontextmanager
async def boundary(cfg, proc, http):
    lock = asyncio.Lock()
    audit = []

    async def principal(token):
        async with http.get(cfg['url']+'/principal', headers={'Authorization':token},
                            allow_redirects=False, timeout=aiohttp.ClientTimeout(total=3)) as res:
            if res.status != 200:
                raise web.HTTPForbidden()
            who = await res.json()
        if who.get('space') != cfg['space'] or who.get('role') not in ('owner', 'member') or not who.get('id'):
            raise web.HTTPForbidden()
        return who

    async def execute(token, source, body, event):
        # Revalidate after queue wait, before dispatch. No caller-supplied identity or target host.
        async with lock:
            who = await principal(token)
            event.update(actor=who['id'], space=who['space'])
            if proc.returncode is not None:
                raise web.HTTPServiceUnavailable()
            message = json.dumps(dict(principal=who, source=source, request=body), allow_nan=False)
            try:
                proc.stdin.write((message+'\n').encode())
                await proc.stdin.drain()
                line = await asyncio.wait_for(proc.stdout.readline(), 5)
                result = json.loads(line)
            except BaseException:
                # A lost response must never be delivered to the next caller.
                if proc.returncode is None:
                    proc.kill()
                raise
            if result.get('status') != 200 or await principal(token) != who:
                raise web.HTTPForbidden()
            return result

    async def handle(req):
        event = {'id':uuid.uuid4().hex, 'result':403, 'action':'denied'}
        audit.append(event)
        try:
            if req.host != origin[7:] or req.method != 'POST' or req.raw_path != '/business' or req.headers.get('Upgrade'):
                raise web.HTTPForbidden()
            if req.content_type != 'application/json' or req.headers.get('Origin',origin) != origin:
                raise web.HTTPForbidden()
            body = await req.json()
            if not isinstance(body,dict) or body.get('action') not in ('projects.list','contacts.rename'):
                raise web.HTTPForbidden()
            event.update(action=body['action'], source='person')
            result = await execute(req.headers.get('Authorization',''), 'person', body, event)
            event['result'] = 200
            return web.json_response(result, headers={'Cache-Control':'no-store'})
        except web.HTTPForbidden:
            return web.json_response({'error':'denied'},status=403)
        except (ValueError, web.HTTPRequestEntityTooLarge):
            return web.json_response({'error':'invalid'},status=400)
        except (web.HTTPServiceUnavailable, aiohttp.ClientError, OSError, asyncio.TimeoutError):
            event['result'] = 503
            return web.json_response({'error':'unavailable'},status=503)

    async def assistant(token, body):
        # A trusted broker holds the user session. The assistant supplies only the action body.
        event = {'id':uuid.uuid4().hex, 'source':'assistant', 'result':403, 'action':'denied'}
        audit.append(event)
        if isinstance(body,dict) and body.get('action') in ('projects.list','contacts.rename'):
            event['action'] = body['action']
        try:
            result = await execute(token, 'assistant', body, event)
        except web.HTTPForbidden:
            return {'status':403}
        event['result'] = 200
        return result

    app = web.Application(client_max_size=2048)
    app.router.add_route('*','/{tail:.*}',handle)
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    try:
        await web.TCPSite(runner,'127.0.0.1',0).start()
        origin = f'http://127.0.0.1:{runner.addresses[0][1]}'
        yield origin, assistant, audit
    finally:
        await runner.cleanup()


async def trial(root, repo):
    async with AsyncExitStack() as stack:
        for name in ('auth','data'):
            (root/name).mkdir(mode=0o700)
        cfg = await stack.enter_async_context(auth_fixture(repo,root/'auth'))
        http = await stack.enter_async_context(aiohttp.ClientSession(cookie_jar=aiohttp.DummyCookieJar()))
        proc = await stack.enter_async_context(service(root/'data',cfg['space']))
        origin, assistant, audit = await stack.enter_async_context(boundary(cfg,proc,http))
        alice, ben = ['Bearer '+cfg[n] for n in ('alice','ben')]
        listing = {'action':'projects.list'}

        async def send(token, body, expected, path='/business'):
            async with http.post(origin+path,json=body,headers={'Authorization':token}) as r:
                assert r.status == expected, (path, expected, r.status)
                return await r.json()

        await send('',listing,403)
        initial = await send(alice,listing,200)
        customer = next(p['customer'] for p in initial['projects'] if p['customer'])
        assert initial == await send(ben,listing,200) == await assistant(alice,listing)
        rename = {'action':'contacts.rename','id':customer['id'],'name':'Studio Pilote'}
        await send(ben,rename,403)
        assert await assistant(alice,rename) == {'status':403}
        await send(alice,dict(rename,role='owner'),403)
        await send(alice,dict(listing,space='other'),403)
        assert await send(alice,listing,200) == initial
        await send(alice,rename,200)
        assert 'Studio Pilote' in json.dumps(await assistant(ben,listing))
        print('PASS: authenticated shared projects, owner-only CRM change, read-only assistant')
        for op in ('terminal','ssh','files','process','browser','automation','agent','plugin','mcp','vault','sandbox','unknown'):
            await send(alice,{'action':op},403)
            assert await assistant(alice,{'action':op}) == {'status':403}
        await send(alice,listing,403,'/api/session/create')
        assert not any('Studio Pilote' in str(e) or cfg['alice'] in str(e) or cfg['ben'] in str(e) for e in audit)
        print('PASS: 12 non-business capability classes denied on both paths; no DSH forwarding')
        async with http.post(cfg['url']+'/revoke',headers={'Authorization':alice}) as r:
            assert r.status == 200
        await send(ben,listing,403)
        assert await assistant(ben,listing) == {'status':403}
        await send(alice,listing,200)
        proc.stdin.close()
        assert await asyncio.wait_for(proc.wait(),5) == 0
        await send(alice,listing,503)
        print('PASS: revocation, redacted trial audit, unavailable service fails closed')


if __name__ == '__main__':
    if not __debug__ or len(sys.argv)!=2:
        raise SystemExit('python3 -B pilot/p0.py SERVER_ROOT')
    with tempfile.TemporaryDirectory() as tmp:
        asyncio.run(trial(Path(tmp).resolve(),Path(sys.argv[1]).resolve(strict=True)))
