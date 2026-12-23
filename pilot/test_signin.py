"""Disposable sign-in and shared API refusals. Never print startup data or response bodies."""
import asyncio
from pathlib import Path
import sys
import tempfile

import aiohttp
from profiles import auth_fixture
from shared_chat import MODEL, PROMPT, TOOL


async def check(repo, home, business):
    async with auth_fixture(repo,home,business_login=business) as cfg, aiohttp.ClientSession(
            cookie_jar=aiohttp.DummyCookieJar(),timeout=aiohttp.ClientTimeout(total=50)) as http:
        async def call(path, status, token=None, body=None, workspace=None):
            headers={}
            if token: headers['Authorization']='Bearer '+token
            if workspace: headers['x-kybernos-workspace']=workspace
            async with http.request('GET' if body is None else 'POST',cfg['url']+path,
                    headers=headers,json=body,allow_redirects=False) as res:
                assert res.status==status, (path,res.status)
                data=await res.json()
                if status>=400: assert 'token' not in data
                return data

        if not business:
            assert 'login' not in cfg and 'businessSpace' not in cfg
            assert await call('/me',200,cfg['alice'])==dict(id='alice',space='north')
            assert (await call('/principal',200,cfg['alice']))['space']==cfg['space']
            await call('/business-principal',404,cfg['alice'])
            await call('/sign-in',404,body={})
            await call('/v1/chat/completions',404,body={})
            await call('/sign-out',200,cfg['alice'],{})
            await call('/me',403,cfg['alice'])
            return

        login=cfg['login']
        space=cfg['businessSpace']
        assert space and space!=cfg['space'] and set(login)=={'email','password'}
        assert login['email'].endswith('@fixture.example.test') and len(login['password'])>=32
        await call('/sign-in',401,body=dict(login,email='other@fixture.example.test'))
        await call('/sign-in',401,body=dict(login,password='invalid'))
        await call('/sign-in',400,body={'email':login['email']})
        first=await call('/sign-in',200,body=login)
        assert set(first)=={'token'} and first['token']
        token=first['token']
        assert await call('/me',200,token)==dict(id='owner',space='business')
        owner=await call('/principal',200,token)
        assert owner['role']=='owner' and owner['space']==space and owner['id'] not in ('','owner')
        assert await call('/business-principal',200,token)==owner
        member=await call('/business-principal',200,cfg['ben'])
        assert member['role']=='member' and member['space']==space and member['id']!=owner['id']
        assert (await call('/principal',200,cfg['ben']))['space']==cfg['space']
        assert await call('/me',200,cfg['ben'])==dict(id='ben',space='north')
        await call('/business-principal',403,cfg['alice'])
        path='/v1/chat/completions'
        request=dict(model=MODEL,stream=True,messages=[dict(role='user',content=PROMPT)],
                     tools=[dict(type='function',function=dict(name=TOOL))])
        for user,ws in [(None,space),(cfg['ben'],space),(cfg['dana'],space),(token,None),(token,cfg['space'])]:
            await call(path,403,user,request,ws)
        for change in (dict(model='other'),dict(tool_choice='required'),dict(tools=[])):
            await call(path,400,token,dict(request,**change),space)
        await call('/sign-out',200,token,{})
        for endpoint in ('/me','/principal','/business-principal'): await call(endpoint,403,token)
        await call(path,403,token,request,space)
        await call('/sign-out',403,token,{})
        assert await call('/business-principal',200,cfg['ben'])==member
        second=(await call('/sign-in',200,body=login))['token']
        assert second and second!=token and await call('/principal',200,second)==owner
        await call('/sign-out',200,second,{})


if __name__=='__main__':
    if not __debug__ or len(sys.argv)!=2: raise SystemExit('Pass the server checkout, without optimization')
    for business in (False,True):
        with tempfile.TemporaryDirectory() as home:
            asyncio.run(check(Path(sys.argv[1]).resolve(strict=True),Path(home).resolve(),business))
        print('PASS: dedicated login and shared API refusals' if business else 'PASS: legacy auth fixture')
