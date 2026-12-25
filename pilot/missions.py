"""Synthetic, offline execution test only. Never run this supervisor on a shared Business computer."""
import asyncio
from contextlib import AsyncExitStack, asynccontextmanager
import json
from pathlib import Path
import sys
import os
import shlex
import time
import tempfile
import uuid

import aiohttp
from beta_target import ssh_args
from p0 import auth_fixture, boundary, service
from pool import Manager

IMAGE = 'node@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202'
SOCKET = Path.home()/'.docker/run/docker.sock'
CODE = Path(__file__).with_name('mission.cjs').read_text()


async def docker(*args):
    if not SOCKET.is_socket():
        raise RuntimeError('No local Docker Desktop. No fallback.')
    return await asyncio.create_subprocess_exec('/usr/local/bin/docker', '--host', 'unix://'+str(SOCKET), *args,
        env={'HOME':str(Path.home()), 'PATH':'/usr/local/bin:/usr/bin:/bin'},
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)


async def command(*args):
    p = await docker(*args)
    try:
        data, _ = await asyncio.wait_for(p.communicate(), 12)
    finally:
        if p.returncode is None:
            p.kill()
            await p.wait()
    if p.returncode != 0:
        raise RuntimeError('Docker operation failed: '+args[0])
    return data.decode().strip()


@asynccontextmanager
async def disposable(job):
    # The supervisor makes its own unique name and captures the immutable ID before starting.
    name = 'kb-pilot-'+job
    cid = await command('create','--pull=never','--name',name,'--label','kybernos.trial='+job,
        '-i','--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges',
        '--user=21001:21001','--cpus=0.5','--pids-limit=48','--memory=256m','--memory-swap=256m',
        '--tmpfs','/tmp:rw,noexec,nosuid,nodev,size=16m,mode=1777','--log-driver=none',
        '--restart=no',IMAGE,'timeout','30','node','-e',CODE)
    if len(cid)!=64 or any(c not in '0123456789abcdef' for c in cid):
        raise RuntimeError('Missing container ID')
    p = None
    try:
        info = json.loads(await command('inspect','--format','{{json .}}',cid))
        config = info['HostConfig']
        if (info['Name']!='/'+name or info['Config']['Labels'].get('kybernos.trial')!=job
                or config['Privileged'] or config['Binds'] or config['NetworkMode']!='none'
                or not config['ReadonlyRootfs'] or any(m['Type']!='tmpfs' for m in info['Mounts'])):
            raise RuntimeError('Unexpected job configuration')
        p = await docker('start','-ai',cid)
        yield p
    finally:
        # Only the disposable container created by this invocation is eligible for removal.
        if await command('inspect','--format','{{.Name}}',cid) != '/'+name:
            raise RuntimeError('Unexpected identity at teardown')
        await command('rm','--force',cid)
        if p is not None:
            await asyncio.wait_for(p.communicate(), 8)
        if await command('ps','-aq','--filter','label=kybernos.trial='+job):
            raise RuntimeError('Job still present after cleanup')


@asynccontextmanager
async def beta(job, peer='', mode='cold'):
    script = Path(__file__).with_name('incus_trial.py').read_text()
    p = await asyncio.create_subprocess_exec(*ssh_args(os.environ),
        shlex.join(['sudo','-n','/usr/bin/python3','-I','-c',script,job,peer,mode]),
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    try:
        yield p
    finally:
        p.stdin.close()
        try:
            _,log = await asyncio.wait_for(p.communicate(),140)
        except asyncio.TimeoutError as err:
            raise RuntimeError('No confirmed cleanup; reconcile inventory') from err
        if p.returncode!=0 or ('CLEAN '+job).encode() not in log.splitlines():
            raise RuntimeError('Beta trial failed: inspect inventory before retry')
        print(' '.join(s for s in log.decode().splitlines() if s.startswith(('boot_seconds=','check='))),
              'verified VM and disk cleanup',flush=True)


class OneShot:
    def __init__(self):
        self.ready = []
        self.boots = set()

    async def park(self, stack, job, peer):
        start = time.monotonic()
        manager = beta(job,peer,'warm')
        runner = await manager.__aenter__()
        async def close():
            nonlocal manager
            if manager is not None:
                current,manager = manager,None
                await current.__aexit__(None,None,None)
        stack.push_async_callback(close)
        msg = await asyncio.wait_for(runner.stdout.readline(),120)
        if not msg.startswith(b'PARKED '):
            raise RuntimeError('No verified warm guest')
        boot = uuid.UUID(msg.split()[1].decode())
        if boot in self.boots:
            raise RuntimeError('Duplicate boot')
        self.boots.add(boot)
        self.ready.append((job,runner,close,time.monotonic()))
        print('PARKED %.3fs'%(time.monotonic()-start),flush=True)

    @asynccontextmanager
    async def __call__(self, job):
        if not self.ready:
            raise BlockingIOError('No warm VM available')
        # No await between testing availability and removing the slot. Never put it back.
        slot,runner,close,parked = self.ready.pop()
        try:
            if runner.returncode is not None or time.monotonic()-parked>35:
                raise TimeoutError('Expired slot')
            yield runner
        finally:
            await close()


def checked_report(result, states):
    if type(result) is not dict or set(result)!={'total','completed','report'}:
        raise ValueError('Unexpected fields')
    if any(type(result[k]) is not int for k in ('total','completed')):
        raise ValueError('Invalid counts')
    expected='status,count\n'+''.join(f'{s},{states.count(s)}\n' for s in ('planned','in_progress','done'))
    if result != {'total':len(states),'completed':states.count('done'),'report':expected}:
        raise ValueError('Rejected report')
    return result


class Broker:
    def __init__(self, cfg, http, assistant, adapter=None):
        self.cfg, self.http, self.assistant = cfg, http, assistant
        self.adapter = adapter
        self.active = set()
        self.audit = []

    async def principal(self, token):
        async with self.http.get(self.cfg['url']+'/principal',headers={'Authorization':token},
                                 allow_redirects=False,timeout=aiohttp.ClientTimeout(total=3)) as r:
            if r.status != 200:
                raise PermissionError()
            who = await r.json()
        if who.get('space') != self.cfg['space'] or who.get('role') not in ('owner','member') or not who.get('id'):
            raise PermissionError()
        return who

    async def run(self, token, request, *, checkpoint=None, release=None, limit=120):
        # checkpoint/release are controlled by the trial, never part of a user request.
        start=time.monotonic()
        warm=type(self.adapter) is OneShot
        export=request=={'task':'projects.report'}
        if (not warm and self.adapter not in (disposable,beta)) or (not export and request != {'task':'projects.summary'}):
            raise PermissionError()
        who = await self.principal(token)
        if export and who['role']!='owner': raise PermissionError()
        if (not warm and self.active) or (warm and not self.adapter.ready):
            raise BlockingIOError('No pilot slot available')
        job = uuid.uuid4().hex
        self.active.add(job)
        event = dict(job=job, actor=who['id'], space=who['space'], outcome='error')
        self.audit.append(event)
        try:
            rows = await self.assistant(token, {'action':'projects.list'})
            if rows.get('status') != 200:
                raise PermissionError()
            states = [p['status'] for p in rows['projects']]
            if len(states)>1000 or not all(s in ('planned','in_progress','done') for s in states):
                raise ValueError('Unsupported status projection')
            async with self.adapter(job) as runner:
                async def authorize():
                    if await self.principal(token)!=who:
                        raise PermissionError()

                async def compute():
                    if await runner.stdout.readline()!=b'READY\n':
                        raise RuntimeError('Guest preflight failed')
                    await authorize()
                    runner.stdin.write(json.dumps(states).encode()+b'\n')
                    await runner.stdin.drain()
                    if await runner.stdout.readline()!=b'COMPUTED\n':
                        raise RuntimeError('Guest failed')
                    event['computed']=time.monotonic()-start
                    if checkpoint:
                        checkpoint.set()
                    if release:
                        await release.wait()
                    await authorize()
                    runner.stdin.write(b'RELEASE\n')
                    await runner.stdin.drain()
                    runner.stdin.close()
                    line = await runner.stdout.readline()
                    event['received']=time.monotonic()-start
                    if len(line)>192 or await runner.wait()!=0:
                        raise RuntimeError('Invalid guest output')
                    result = checked_report(json.loads(line),states)
                    if not export: del result['report']
                    return result

                async def monitor():
                    while True:
                        await authorize()
                        await asyncio.sleep(.35)

                work, guard = asyncio.create_task(compute()), asyncio.create_task(monitor())
                try:
                    done,_ = await asyncio.wait([work,guard],timeout=limit,return_when=asyncio.FIRST_COMPLETED)
                    if not done:
                        raise asyncio.TimeoutError()
                    if guard in done:
                        await guard
                    result = await work
                finally:
                    for task in (work,guard):
                        task.cancel()
                    await asyncio.gather(work,guard,return_exceptions=True)
            await authorize()
            event['outcome']='delivered'
            event['delivery']=time.monotonic()-start
            return result
        except PermissionError:
            event['outcome']='denied'
            raise
        except asyncio.TimeoutError:
            event['outcome']='timeout'
            raise
        except asyncio.CancelledError:
            event['outcome']='cancelled'
            raise
        finally:
            self.active.discard(job)


async def expect_failure(kind, op):
    try:
        await op
    except kind:
        return
    raise AssertionError('Expected '+kind.__name__)


async def warm_trial(cfg,http,assistant,alice,ben):
    pool=OneShot()
    broker=Broker(cfg,http,assistant,pool)
    a,b=uuid.uuid4().hex,uuid.uuid4().hex
    job={'task':'projects.summary'}
    async with AsyncExitStack() as stack:
        attempts=await asyncio.gather(pool.park(stack,a,b),pool.park(stack,b,a),return_exceptions=True)
        for result in attempts:
            if isinstance(result,BaseException): raise result
        assert len(pool.boots)==len(pool.ready)==2
        await expect_failure(PermissionError,broker.run('',job))
        assert len(pool.ready)==2
        release=asyncio.Event()
        first,second=asyncio.Event(),asyncio.Event()
        tasks=[asyncio.create_task(broker.run(t,job,checkpoint=c,release=release,limit=25))
               for t,c in [(alice,first),(ben,second)]]
        try:
            await asyncio.wait_for(asyncio.gather(first.wait(),second.wait()),10)
            assert not pool.ready and len(broker.active)==2
            await expect_failure(BlockingIOError,broker.run(alice,job))
            release.set()
            results=await asyncio.gather(*tasks)
            assert results==[{'total':3,'completed':1}]*2
        finally:
            for task in tasks: task.cancel()
            await asyncio.gather(*tasks,return_exceptions=True)
        await expect_failure(BlockingIOError,broker.run(ben,job))
        assert len({e['actor'] for e in broker.audit})==2 and not broker.active
        for event in broker.audit:
            print('computed %.3fs received %.3fs delivered after cleanup %.3fs' %
                  (event['computed'],event['received'],event['delivery']))
        print('PASS: two boot identities, two simultaneous principals, third request refused, no reuse')


async def managed_trial(cfg,http,assistant,alice,ben,cleo=None):
    pool=OneShot()
    broker=Broker(cfg,http,assistant,pool)
    manager=Manager(broker,cfg['space'],backlog=1)
    job={'task':'projects.summary'}
    first=await manager.enqueue(alice,job)
    if cleo is None:
        third=await manager.enqueue(alice,job)
        await expect_failure(BlockingIOError,manager.enqueue(alice,job))
    else:
        people=[await broker.principal(token) for token in (alice,ben,cleo)]
        assert len({who['id'] for who in people})==3
        await expect_failure(PermissionError,broker.principal('Bearer '+cfg['dana']))
        third=await manager.enqueue(cleo,job)
    second=await manager.enqueue(ben,job)
    await expect_failure(BlockingIOError,manager.enqueue(ben,job))
    await manager.drain()
    assert [first.result(),second.result(),third.result()]==[{'total':3,'completed':1}]*3
    assert manager.waves==[2,1] and len(pool.boots)==3 and not manager.counts and not pool.ready
    if cleo is not None:
        assert len(broker.audit)==3 and {e['actor'] for e in broker.audit}=={who['id'] for who in people}
        assert len({e['job'] for e in broker.audit})==3 and all(e['outcome']=='delivered' for e in broker.audit)
        print('PASS: three distinct authenticated actors, one workspace, outsider refused',flush=True)
    print('PASS: workspace cap, FIFO backlog, 2 -> 1 -> 0, three distinct boots',flush=True)
    queued=await manager.enqueue(ben,job)
    async with http.post(cfg['url']+'/revoke',headers={'Authorization':alice}) as response:
        assert response.status==200
    await manager.drain()
    await expect_failure(PermissionError,queued)
    assert manager.waves==[2,1] and not manager.counts and not broker.active
    print('PASS: queued user revoked before provisioning; no replacement guest created')


async def trial(root, repo, adapter, *, three_members=False):
    async with AsyncExitStack() as stack:
        for name in ('auth','data'):
            (root/name).mkdir(mode=0o700)
        cfg = await stack.enter_async_context(auth_fixture(repo,root/'auth',three_members=three_members))
        http = await stack.enter_async_context(aiohttp.ClientSession(cookie_jar=aiohttp.DummyCookieJar()))
        proc = await stack.enter_async_context(service(root/'data',cfg['space']))
        _, assistant, _ = await stack.enter_async_context(boundary(cfg,proc,http))
        alice, ben = ['Bearer '+cfg[n] for n in ('alice','ben')]
        if adapter is Manager:
            return await managed_trial(cfg,http,assistant,alice,ben,'Bearer '+cfg['cleo'] if three_members else None)
        if adapter is OneShot:
            return await warm_trial(cfg,http,assistant,alice,ben)
        job = {'task':'projects.summary'}
        await expect_failure(PermissionError,Broker(cfg,http,assistant).run(alice,job))
        broker = Broker(cfg,http,assistant,adapter)
        await expect_failure(PermissionError,broker.run(alice,dict(job,command='not-supported')))
        assert not broker.audit
        print('PASS: no runner by default; only the fixed workload is accepted',flush=True)
        assert await broker.run(ben,job)=={'total':3,'completed':1}
        print('PASS: isolated non-root status summary and verified removal',flush=True)
        ready = asyncio.Event()
        pending = asyncio.create_task(broker.run(ben,job,checkpoint=ready,release=asyncio.Event()))
        try:
            gate = asyncio.create_task(ready.wait())
            done,_ = await asyncio.wait([pending,gate],timeout=130,return_when=asyncio.FIRST_COMPLETED)
            if pending in done: await pending
            assert ready.is_set()
            await expect_failure(BlockingIOError,broker.run(alice,job))
            async with http.post(cfg['url']+'/revoke',headers={'Authorization':alice}) as r:
                assert r.status==200
            await expect_failure(PermissionError,asyncio.wait_for(pending,65))
        finally:
            pending.cancel()
            await asyncio.gather(pending,return_exceptions=True)
        await expect_failure(PermissionError,broker.run(ben,job))
        print('PASS: busy slot, member removed while result pending, job destroyed, retry denied',flush=True)
        await expect_failure(asyncio.TimeoutError,broker.run(alice,job,release=asyncio.Event(),limit=2))
        assert await broker.run(alice,job)=={'total':3,'completed':1}
        assert [e['outcome'] for e in broker.audit]==['delivered','denied','timeout','delivered']
        assert len({e['job'] for e in broker.audit})==4 and not broker.active
        print('PASS: timeout, clean subsequent job, no active slots; all four environments removed')


if __name__ == '__main__':
    modes = {'--offline-docker-trial':disposable,'--incus-beta-trial':beta,'--warm-beta-trial':OneShot,
             '--managed-beta-trial':Manager,'--team-beta-trial':Manager,'--recovery-beta-trial':'recovery'}
    if not __debug__ or len(sys.argv)!=3 or sys.argv[2] not in modes:
        raise SystemExit('Select an explicit trial mode')
    if modes[sys.argv[2]]=='recovery':
        async def recovery():
            async with beta(uuid.uuid4().hex,mode='recovery') as p:
                assert await p.wait()==0
            print('PASS: parent reclaimed stopped VM and disk after worker loss')
        asyncio.run(recovery())
    else:
        with tempfile.TemporaryDirectory() as tmp:
            asyncio.run(trial(Path(tmp).resolve(),Path(sys.argv[1]).resolve(strict=True),modes[sys.argv[2]],three_members=sys.argv[2]=='--team-beta-trial'))
