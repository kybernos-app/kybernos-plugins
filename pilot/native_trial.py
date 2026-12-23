"""Exercise the native Business tool in a disposable web profile, without a model provider."""
import asyncio, json, shutil, socket, sys, tempfile
from contextlib import AsyncExitStack
from pathlib import Path
import aiohttp
import profiles
from report_tool import Broker, OneShot, disposable, auth_fixture, service, boundary
from report_gateway import ChatReports


async def test(root,repo,mode):
    src=Path(__file__).resolve().parent
    home=root/'web'
    for folder in (home,root/'auth',root/'data'): folder.mkdir(mode=0o700)
    shutil.copyfile(src/'native-report-host.mjs',home/'host.mjs')
    shutil.copyfile(src.parent/'packages/kybernos-cloud/business-report.mjs',home/'business-report.mjs')
    (home/'probe.yml').write_text('- insert:\n    - id: business-report-probe\n      name: '+json.dumps(str(home/'host.mjs'))+'\n')
    async with AsyncExitStack() as stack:
        cfg=await stack.enter_async_context(auth_fixture(repo,root/'auth'))
        http=await stack.enter_async_context(aiohttp.ClientSession(cookie_jar=aiohttp.DummyCookieJar()))
        proc=await stack.enter_async_context(service(root/'data',cfg['space']))
        _,assistant,_=await stack.enter_async_context(boundary(cfg,proc,http))
        broker=Broker(cfg,http,assistant,OneShot() if mode=='--incus-beta' else disposable)
        parent,child=socket.socketpair()
        stack.callback(child.close)
        reader,writer=await asyncio.open_connection(sock=parent,limit=2048)
        stack.callback(writer.close)
        worker=await stack.enter_async_context(profiles.instance(home,child))
        child.close()
        async def receive():
            line=await asyncio.wait_for(reader.readline(),6)
            if not line: raise RuntimeError('Missing host channel')
            return json.loads(line)
        assert await receive()=={'type':'host'}
        reports=ChatReports(broker)
        workers={('north','alice'):worker}
        url=await stack.enter_async_context(profiles.gateway(workers,cfg,http,reports))
        owner={'Authorization':'Bearer '+cfg['alice']}
        member={'Authorization':'Bearer '+cfg['ben']}
        async def create():
            async with http.post(url,headers=owner) as res:
                assert res.status==200
                return (await res.json())['sessionId']
        session,other=await create(),await create()
        assert session and other and session!=other
        writer.write(json.dumps(dict(session=session,other=other)).encode()+b'\n')
        event=await receive()
        assert event==dict(type='prepare',session=session),event.get('type')
        await reports.prepare(worker,event['session'])
        writer.write(b'{"ready":true}\n')
        assert await receive()==dict(type='result',ready=True,keys=['ready'])
        async def fetch(chat,headers,status):
            async with http.post(f'{url}/{chat}/report',headers=headers,allow_redirects=False) as res:
                assert res.status==status
                if status==200:
                    assert res.content_type=='text/csv' and 'no-store' in res.headers['Cache-Control']
                    assert res.headers['Content-Disposition']=='attachment; filename="projects.csv"'
                    return await res.text()
        await fetch(session,{},403)
        await fetch(session,member,403)
        await fetch(other,owner,403)
        csv=await fetch(session,owner,200)
        await fetch(session,owner,403)
        assert csv=='status,count\nplanned,1\nin_progress,1\ndone,1\n'
        print('PASS: native DSH web tool, two chats, private report, no CSV in tool result',mode)


if __name__=='__main__':
    if not __debug__ or len(sys.argv)!=4 or sys.argv[3] not in ('--docker','--incus-beta'): raise SystemExit('Explicit disposable trial required')
    profiles.ENGINE=Path(sys.argv[1]).resolve(strict=True)
    profiles.BIN=profiles.ENGINE/'node_modules/@deepseek-ai/dsh/lib/bin.js'
    with tempfile.TemporaryDirectory() as tmp:
        asyncio.run(test(Path(tmp).resolve(),Path(sys.argv[2]).resolve(strict=True),sys.argv[3]))
