"""One signed-in Business chat through the disposable Kybernos API, not a general proxy."""
import asyncio
from contextlib import asynccontextmanager
import json
from pathlib import Path
import re
import secrets
import shutil
import socket
import time
import uuid

import aiohttp
from aiohttp import web

import profiles

MODEL = 'deepseek-business-test'
TOOL = 'business_projects_report'
PROMPT = 'Prépare le rapport CSV des projets par statut, sans afficher les données.'
READY = 'Private project report prepared.'


@asynccontextmanager
async def listen(app):
    runner = web.AppRunner(app, access_log=None, shutdown_timeout=2)
    await runner.setup()
    try:
        await web.TCPSite(runner, '127.0.0.1', 0).start()
        yield runner.addresses[0][1]
    finally:
        await runner.cleanup()


def install(home, port):
    src = Path(__file__).resolve().parent
    shutil.copyfile(src/'chat-host.mjs', home/'host.mjs')
    shutil.copyfile(src.parent/'packages/kybernos-cloud/business-report.mjs', home/'business-report.mjs')
    (home/'probe.yml').write_text(f'''- id: ui-cua
  config:
    enabled: false
- id: llm-retry
  disabled: true
- id: session-title-llm
  disabled: true
- id: agent-default-model
  config:
    provider: business-trial
    model: {MODEL}
- id: llm-pi-ai
  config:
    providers:
      business-trial:
        api: openai-completions
        baseURL: http://127.0.0.1:{port}/v1
        apiKeyEnv: KB_CHAT_GRANT
        models:
          - id: {MODEL}
            name: Business transport fixture
            contextWindow: 65536
            maxTokens: 512
            input: [text]
- insert:
    - id: business-chat-test
      name: {json.dumps(str(home/'host.mjs'))}
''')


@asynccontextmanager
async def isolated(home, port, key):
    install(home, port)
    parent, child = socket.socketpair()
    with parent, child:
        reader, writer = await asyncio.open_connection(sock=parent, limit=2048)
        async def receive():
            line = await asyncio.wait_for(reader.readline(), 25)
            if not line: raise RuntimeError('No DSH host event')
            return json.loads(line)
        def send(**data):
            writer.write(json.dumps(data).encode()+b'\n')
        try:
            async with profiles.instance(home, child, (port, key)) as worker:
                child.close()
                if await receive() != {'type':'host'}: raise RuntimeError('Unexpected host')
                yield worker, send, receive
        finally:
            writer.close()
            await writer.wait_closed()


async def prompt(worker, session):
    request = dict(requestId=str(uuid.uuid4()), sessionId=session, mode='queue',
                   content=[dict(type='text', text=PROMPT)])
    result = await profiles.rpc(worker, 'prompt', request)
    if result.get('accepted') is not True: raise RuntimeError('Chat prompt refused')


def project(body, followup):
    # Never relay ambient context, credentials, paths, custom system instructions,
    # provider controls or arbitrary history. Only the exact trial task can leave.
    if (not isinstance(body, dict) or body.get('model') != MODEL or body.get('stream') is not True
            or body.get('tool_choice', 'auto') != 'auto' or len(body['tools']) != 1
            or 'function_call' in body or 'functions' in body):
        raise PermissionError()
    tool = body['tools'][0]
    schema = {'type':'object', 'properties':{}, 'additionalProperties':False}
    if (tool['type'] != 'function' or tool['function']['name'] != TOOL
            or tool['function']['parameters'] != schema): raise PermissionError()
    history = body['messages']
    def contains(message, text):
        content = message['content']
        return content == text or content == [{'type':'text', 'text':text}]
    if sum(m['role']=='user' and contains(m, PROMPT) for m in history) != 1:
        raise PermissionError()
    messages = [dict(role='user', content=PROMPT)]
    actions = [m for m in history if m['role'] in ('assistant','tool')]
    if followup:
        assistant, result = actions
        call, = assistant['tool_calls']
        if (assistant['role']!='assistant' or call['type']!='function'
                or call['function']['name']!=TOOL or json.loads(call['function']['arguments'])!={}
                or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',call['id'])
                or result['role']!='tool' or result['tool_call_id']!=call['id'] or not contains(result,READY)):
            raise PermissionError()
        messages.extend([dict(role='assistant', content=None, tool_calls=[dict(id=call['id'], type='function',
            function=dict(name=TOOL, arguments='{}'))]), dict(role='tool',tool_call_id=call['id'],content=READY)])
    elif actions: raise PermissionError()
    public = dict(type='function',function=dict(name=TOOL,parameters=schema,
                  description='Prepare the private CSV of project counts by status for the signed-in owner.'))
    return dict(model=MODEL, stream=True, messages=messages, tools=[public], max_tokens=512)


class ChatRoute:
    """The grant addresses exactly one worker/chat, never a provider or the account itself."""
    expected_answer = 'Rapport prêt.'
    label = 'Recette locale · Modèle simulé'

    def __init__(self, reports):
        self.reports = reports
        self.key = secrets.token_urlsafe(32)
        self.bound = None
        self.calls = 0
        self.upstream_status = None
        self.busy = False
        self.closed = False
        self.turn_delivered = False

    async def bind(self, worker, session, authorization):
        if self.bound or self.closed: raise PermissionError()
        who = await self.reports.broker.principal(authorization)
        if self.bound or self.closed or who['role']!='owner': raise PermissionError()
        self.bound = worker, session, authorization, who
        self.deadline = time.monotonic()+90
        await self.reports.bind(worker,session,authorization)

    async def authorize(self):
        if not self.bound or self.closed or time.monotonic()>=self.deadline: raise PermissionError()
        worker, session, token, who = self.bound
        if self.reports.lookup(worker,session)[1]!=token or await self.reports.broker.principal(token)!=who:
            raise PermissionError()
        if self.closed or time.monotonic()>=self.deadline: raise PermissionError()
        return token, who['space']

    async def complete(self, req):
        if (self.busy or self.calls>=2 or req.raw_path!='/v1/chat/completions'
                or req.host!=f'127.0.0.1:{self.port}' or req.content_type!='application/json'
                or any(k.lower().startswith('x-kybernos-') for k in req.headers)
                or 'Origin' in req.headers or 'Cookie' in req.headers
                or len(req.headers.getall('Authorization',[]))!=1
                or not secrets.compare_digest(req.headers['Authorization'].encode(), ('Bearer '+self.key).encode())):
            raise web.HTTPForbidden()
        self.busy = True
        try:
            body = project(await asyncio.wait_for(req.json(),3),self.calls==1)
            await self.authorize()
            if self.calls and not self.reports.available(*self.bound[:3]): raise PermissionError()
            self.calls += 1
            data = await asyncio.wait_for(self.exchange(body), min(20, self.deadline - time.monotonic()))
            await self.authorize()
            return web.Response(body=bytes(data),content_type='text/event-stream',headers={'Cache-Control':'no-store'})
        except asyncio.CancelledError:
            self.closed = True
            raise
        except Exception:
            # No client exception (possibly carrying upstream headers) belongs in a browser or log.
            self.closed = True
            raise web.HTTPForbidden() from None
        finally:
            self.busy = False

    async def exchange(self, body):
        # Auth and the scripted model route belong to the same disposable server.
        token, space = await self.authorize()
        broker = self.reports.broker
        base = broker.cfg['url']
        if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]{1,5}',base): raise PermissionError()
        async with broker.http.post(base+'/v1/chat/completions', json=body, allow_redirects=False,
                timeout=aiohttp.ClientTimeout(total=15), headers={'Authorization':token,
                'x-kybernos-workspace':space}) as res:
            self.upstream_status = res.status
            if (res.status!=200 or res.content_type!='text/event-stream'
                    or res.headers.get('X-Pilot-Engine')!='fixture'):
                raise PermissionError()
            data = bytearray()
            async for part in res.content.iter_chunked(4096):
                data.extend(part)
                if len(data)>65536: raise PermissionError()
            if not data.rstrip().endswith(b'data: [DONE]'): raise PermissionError()
            return data

    @asynccontextmanager
    async def open(self, home):
        app = web.Application(client_max_size=128*1024)
        app.router.add_post('/v1/chat/completions',self.complete)
        async with listen(app) as self.port, isolated(home,self.port,self.key) as client:
            self.worker,self.send,self.receive = client
            try: yield self
            finally: self.closed = True

    async def turn(self, authorization):
        worker = self.worker
        session = (await profiles.rpc(worker,'create'))['sessionId']
        await self.bind(worker,session,authorization)
        try:
            self.send(session=session)
            if await self.receive()!={'type':'bound'}: raise RuntimeError('Unexpected DSH tool scope')
            await self.authorize()
            await prompt(worker,session)
            event = await self.receive()
            if event!=dict(type='prepare',session=session) or self.calls!=1:
                raise RuntimeError(f'No native report after {self.calls} API calls; HTTP {self.upstream_status}; '
                                   f'messages={event.get("messages")} calls={event.get("calls")} results={event.get("results")}')
            await self.authorize()
            await self.reports.prepare(worker,session)
            await self.authorize()
            self.send(ready=True)
            end = await self.receive()
            if not self.expected_answer or self.calls!=2 or end!=dict(type='end', messages=2, calls=1, results=1,
                                           delivered=True, answer=self.expected_answer):
                raise RuntimeError(f'Incomplete turn after {self.calls} API calls; HTTP {self.upstream_status}; '
                                   f'messages={end.get("messages")} calls={end.get("calls")} results={end.get("results")}')
            await self.authorize()
            self.turn_delivered = True
            return session,end['answer']
        finally:
            self.closed = True
