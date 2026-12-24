"""Local macOS acceptance: real Business gate and three disposable DSH processes.

Run with python3 -B pilot/member_trial.py ENGINE_ROOT. No external API or model.
The ticket issuer is synthetic. This does not certify Linux or SSH isolation.
"""
import asyncio
import json
import secrets
import sys
import tempfile
import uuid
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path
from urllib.parse import urlsplit

import aiohttp
from aiohttp import web
import profiles


@asynccontextmanager
async def gate(root, workers, people, tickets, checked, hosts=None):
    async def redeem(request):
        who = tickets.pop((await request.json()).get('ticket'), None)
        if who is None:
            raise web.HTTPGone()
        return web.json_response({'ok': True, 'person': who})

    async def check(request):
        who = (await request.json()).get('person')
        allowed = who in people
        checked[who].set()
        return web.json_response({'allowed': allowed})

    app = web.Application()
    app.router.add_post('/v1/computer/tickets/redeem', redeem)
    app.router.add_post('/v1/computer/people/check', check)
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    try:
        await web.TCPSite(runner, '127.0.0.1', 0).start()
        config = {'controller': runner.addresses[0][1], 'members': [
            {'person': who, 'port': urlsplit(workers[i][0]).port} for i, who in enumerate(people)]}
        if hosts is not None:
            assert len(hosts) == len(people)
            for member, host in zip(config['members'], hosts):
                member['localHost'] = host
        proc = await asyncio.create_subprocess_exec(
            profiles.NODE, str(Path(__file__).resolve().with_name('member_gate.mjs')),
            cwd=root, env=profiles.clean_env(root), stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        try:
            proc.stdin.write((json.dumps(config) + '\n').encode())
            await proc.stdin.drain()
            port = (await asyncio.wait_for(proc.stdout.readline(), 10)).strip()
            assert port.isdigit(), 'Gate did not start'
            yield 'http://127.0.0.1:' + port.decode()
        finally:
            proc.stdin.close()
            try:
                await asyncio.wait_for(proc.wait(), 5)
            except asyncio.TimeoutError:
                proc.kill()
                await proc.wait()
                raise
            assert proc.returncode == 0, 'Gate fixture failed'
    finally:
        await runner.cleanup()


async def probe(home, other, port):
    # Missing paths or a stopped listener must not count as a denial.
    process = await profiles.spawn(home, 43211, '-e', '''
      const fs = require('node:fs'), net = require('node:net');
      const target = process.argv[1];
      if (fs.readFileSync('marker', 'utf8') !== process.argv[2]) process.exit(1);
      fs.writeFileSync('own-copy', 'ok');
      fs.symlinkSync(target, 'link');
      for (const op of [() => fs.readFileSync(target), () => fs.readFileSync('link'),
        () => fs.writeFileSync(target, 'no'), () => fs.readdirSync(require('node:path').dirname(target)),
        () => fs.linkSync(target, 'hardlink')]) {
        try { op(); process.exit(2) } catch (e) { if (!['EACCES', 'EPERM'].includes(e.code)) throw e }
      }
      fs.unlinkSync('link');
      const socket = net.connect(Number(process.argv[3]), '127.0.0.1');
      socket.on('connect', () => process.exit(3));
      socket.on('error', e => { if (!['EPERM','EACCES'].includes(e.code)) process.exit(4) });
      ''', str(other / 'marker'), home.name, str(port))
    await process.communicate()
    assert process.returncode == 0, ('boundary probe', process.returncode)
    assert (other / 'marker').read_text() == other.name


async def sharing(clients, people, homes, checked):
    base = clients[0][0]
    url = base + '/__gate/shares'
    a, b, c = [client for _, client, _ in clients]
    headers = {'Origin': base, 'X-Team-Share': '1'}

    async def call(client, method, status, suffix='', data=None, h=headers):
        async with client.request(method, url + suffix, headers=h, data=data, allow_redirects=False) as r:
            assert r.status == status, (method, status, r.status)
            assert 'no-store' in r.headers['Cache-Control']
            if status == 200 and suffix:
                assert r.content_type == 'application/octet-stream' and r.headers['Content-Disposition'].startswith('attachment;')
                assert r.headers['X-Content-Type-Options'] == 'nosniff'
                return await r.read()
            if status in (200, 201):
                return await r.json()

    for client in (a, b, c):
        assert await call(client, 'GET', 200) == []
    async with aiohttp.ClientSession() as anonymous:
        await call(anonymous, 'GET', 401)
    await call(a, 'POST', 403, data=b'x', h={'X-Team-Share': '1'})
    await call(a, 'POST', 403, data=b'x', h={**headers, 'Origin': 'https://other.invalid'})
    await call(a, 'POST', 413, data=b'x' * 65537)
    original = homes[0] / 'selected'
    payload = b'<script>test</script>\x00' + secrets.token_bytes(32)
    original.write_bytes(payload)
    key = (await call(a, 'POST', 201, data=original.read_bytes()))['id']
    path = '/' + key
    original.write_bytes(b'private revision')
    for client in (a, b, c):
        assert await call(client, 'GET', 200) == [{'id': key, 'mine': client is a, 'size': len(payload)}]
        assert await call(client, 'GET', 200, path) == payload
    await call(b, 'DELETE', 404, path, h={**headers, 'X-Kybernos-Person': people[0]})
    await call(a, 'DELETE', 204, path)
    for client in (a, b, c):
        await call(client, 'GET', 404, path)
    assert original.read_bytes() == b'private revision'
    for _ in range(4):
        await call(a, 'POST', 201, data=b'quota')
    await call(a, 'POST', 429, data=b'overflow')
    victim = people[2]
    checked[victim].clear()

    async def interrupted():
        yield b'a'
        await asyncio.wait_for(checked[victim].wait(), 3)
        people.remove(victim)
        yield b'b'

    try:
        await call(c, 'POST', 401, data=interrupted(), h={**headers, 'Content-Length': '2', 'Content-Type': 'application/octet-stream'})
        assert len(await call(b, 'GET', 200)) == 4
        await call(c, 'GET', 401)
    finally:
        people.append(victim)
    await call(c, 'GET', 401)
    old = {cookie.key: cookie.value for cookie in b.cookie_jar}
    assert 'kybernos_gate' in old
    async with aiohttp.ClientSession(cookies=old) as replay:
        assert len(await call(replay, 'GET', 200)) == 4
        async with b.post(base + '/__gate/logout', headers=headers) as r:
            assert r.status == 200 and (await r.json())['ok']
        await call(replay, 'GET', 401)
        await call(b, 'GET', 401)
    assert len(await call(a, 'GET', 200)) == 4
    print('PASS: snapshot isolation, owner withdrawal, quota, mid-upload revocation and logout replay refusal')


async def run(root):
    people = [str(uuid.uuid4()) for _ in range(3)]
    homes = [root / f'member-{i}' for i in range(3)]
    for home in homes:
        home.mkdir(mode=0o700)
        (home / 'marker').write_text(home.name)
    (root / 'gate').mkdir(mode=0o700)
    ids = []
    for phase, order in [('initial', [0, 1, 2]), ('recreated', [2, 0, 1])]:
        async with AsyncExitStack() as stack:
            workers = {i: await stack.enter_async_context(profiles.instance(homes[i])) for i in order}
            assert len({w[2] for w in workers.values()}) == 3
            tickets = {}
            checked = {p: asyncio.Event() for p in people}
            base = await stack.enter_async_context(gate(root / 'gate', workers, people, tickets, checked))
            clients = []
            for who in people:
                c = await stack.enter_async_context(aiohttp.ClientSession(
                    cookie_jar=aiohttp.CookieJar(unsafe=True), timeout=aiohttp.ClientTimeout(total=10)))
                t = secrets.token_urlsafe(32)
                tickets[t] = who
                for expected in [200, 403]:
                    async with c.get(base + '/__gate/ticket', params={'t': t}, allow_redirects=False) as r:
                        assert r.status == expected, ('ticket', r.status)
                clients.append((base, c, None))
            if not ids:
                created = await asyncio.gather(*(profiles.rpc(c, 'create') for c in clients))
                ids = [row['sessionId'] for row in created]
                assert len(set(ids)) == 3
            results = await asyncio.gather(*(profiles.rpc(c, 'list') for c in clients))
            direct = await asyncio.gather(*(profiles.rpc(workers[i], 'list') for i in range(3)))
            for i, result in enumerate(results):
                for history in (result, direct[i]):
                    assert [v in json.dumps(history) for v in ids] == [i == j for j in range(3)], 'history mismatch'
                for j in range(3):
                    if i != j:
                        await probe(homes[i], homes[j], urlsplit(workers[j][0]).port)
            print('PASS:', phase, 'three histories matched directly, ticket replay refused, six directed file/network denials')
            await sharing(clients, people, homes, checked)


if __name__ == '__main__':
    if not __debug__ or sys.platform != 'darwin' or len(sys.argv) != 2:
        raise SystemExit('Expected macOS, assertions enabled and ENGINE_ROOT')
    profiles.ENGINE = Path(sys.argv[1]).resolve(strict=True)
    profiles.BIN = profiles.ENGINE / 'node_modules/@deepseek-ai/dsh/lib/bin.js'
    assert profiles.BIN.is_file() and profiles.ENGINE not in (Path.home(), Path.home()/'.dsh', Path('/'))
    with tempfile.TemporaryDirectory(prefix='business-members-') as tmp:
        asyncio.run(run(Path(tmp).resolve()))
