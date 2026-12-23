"""One disposable stdio connection, one synthetic owner, one report. Never mount as a shared service."""
import asyncio
from contextlib import AsyncExitStack, redirect_stdout
import json
from pathlib import Path
import sys
import tempfile
import time
import uuid

import aiohttp
from missions import Broker, Manager, OneShot, disposable
from p0 import auth_fixture, boundary, service

TOOLS=[
    dict(name='projects_report',description='Create one private CSV of aggregate project status counts. No project names or contacts.',
         inputSchema={'type':'object','properties':{},'additionalProperties':False}),
    dict(name='projects_read_report',description='Read your temporary status CSV before its 60-second expiry.',
         inputSchema={'type':'object','properties':{'id':{'type':'string','pattern':'^[0-9a-f]{32}$'}},'required':['id'],'additionalProperties':False})]


class Report:
    def __init__(self, broker):
        self.broker=broker
        self.used=False
        self.entry=None

    async def call(self,token,name,args):
        who=await self.broker.principal(token)
        if who['role']!='owner': raise PermissionError()
        if name=='projects_report' and args=={} and not self.used:
            self.used=True
            request={'task':'projects.report'}
            if type(self.broker.adapter) is OneShot:
                manager=Manager(self.broker,who['space'],seats=1)
                ticket=await manager.enqueue(token,request)
                await manager.drain()
                result=ticket.result()
            else:
                result=await self.broker.run(token,request)
            if await self.broker.principal(token)!=who: raise PermissionError()
            ref=uuid.uuid4().hex
            self.entry=(who,ref,time.monotonic()+60,result['report'])
            return {'id':ref,'filename':'projects.csv','total':result['total']}
        if name=='projects_read_report' and self.entry:
            owner,ref,until,data=self.entry
            if time.monotonic()>=until:
                self.entry=None
            elif who==owner and args=={'id':ref}:
                self.entry=None
                return {'csv':data}
        raise PermissionError()


async def serve(root,repo,mode,output):
    async with AsyncExitStack() as stack:
        for name in ('auth','data'): (root/name).mkdir(mode=0o700)
        cfg=await stack.enter_async_context(auth_fixture(repo,root/'auth'))
        http=await stack.enter_async_context(aiohttp.ClientSession(cookie_jar=aiohttp.DummyCookieJar()))
        proc=await stack.enter_async_context(service(root/'data',cfg['space']))
        _,assistant,_=await stack.enter_async_context(boundary(cfg,proc,http))
        broker=Broker(cfg,http,assistant,OneShot() if mode=='--incus-beta' else disposable)
        report=Report(broker)
        alice,ben=['Bearer '+cfg[n] for n in ('alice','ben')]
        try: await report.call(ben,'projects_report',{})
        except PermissionError: pass
        else: raise AssertionError('Member export allowed')
        assert not report.used
        initialized=False
        for _ in range(24):
            line=await asyncio.to_thread(sys.stdin.buffer.readline,4097)
            if not line or len(line)>4096: break
            msg=json.loads(line)
            if not isinstance(msg,dict) or msg.get('jsonrpc')!='2.0': break
            if 'id' not in msg: continue
            reply={'jsonrpc':'2.0','id':msg['id']}
            method=msg.get('method')
            params=msg.get('params',{})
            if method=='initialize' and not initialized:
                initialized=True
                reply['result']={'protocolVersion':'2025-11-25','capabilities':{'tools':{}},'serverInfo':{'name':'business-trial','version':'1.0.0'}}
            elif initialized and method=='tools/list': reply['result']={'tools':TOOLS}
            elif initialized and method=='tools/call':
                try:
                    if not isinstance(params,dict) or set(params)-{'name','arguments','_meta'}: raise PermissionError()
                    result=await report.call(alice,params.get('name'),params.get('arguments',{}))
                    if 'id' in result:
                        try: await report.call(ben,'projects_read_report',{'id':result['id']})
                        except PermissionError: pass
                        else: raise AssertionError('Cross-user read')
                    reply['result']={'content':[{'type':'text','text':json.dumps(result)}]}
                except PermissionError:
                    reply['result']={'isError':True,'content':[{'type':'text','text':'Denied'}]}
            else: reply['error']={'code':-32601,'message':'Unsupported'}
            print(json.dumps(reply),file=output,flush=True)


if __name__=='__main__':
    if not __debug__ or len(sys.argv)!=3 or sys.argv[2] not in ('--incus-beta','--docker'):
        raise SystemExit('Explicit disposable trial required')
    out=sys.stdout
    with tempfile.TemporaryDirectory() as tmp, redirect_stdout(sys.stderr):
        asyncio.run(serve(Path(tmp).resolve(),Path(sys.argv[1]).resolve(strict=True),sys.argv[2],out))
