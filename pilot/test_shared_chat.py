"""Offline safety checks for the disposable shared inference boundary."""
import json
import unittest
from unittest.mock import AsyncMock, Mock

import aiohttp
from aiohttp import web

from shared_chat import ChatRoute, MODEL, PROMPT, READY, TOOL, listen, project


def request():
    schema = dict(type='object',properties={},additionalProperties=False)
    tool = dict(type='function',function=dict(name=TOOL,parameters=schema,description='private marker'))
    return dict(model=MODEL,stream=True,tools=[tool],messages=[
        dict(role='system',content='private marker'),dict(role='user',content=PROMPT),
        dict(role='user',content='private marker')])


class Projection(unittest.TestCase):
    def test_strip_context(self):
        body = dict(request(),user='private marker',headers={'Authorization':'private marker'})
        shaped = project(body,False)
        self.assertNotIn('private marker',json.dumps(shaped))
        self.assertEqual(shaped['messages'],[dict(role='user',content=PROMPT)])
        self.assertNotIn('tool_choice',shaped)

    def test_reject_substitutions(self):
        for change in (dict(model='other'),dict(stream=False),dict(tool_choice='required'),
                       dict(tools=[]),dict(tools=request()['tools']*2),dict(messages=[])):
            with self.assertRaises(PermissionError): project(dict(request(),**change),False)
        body=request()
        body['tools'][0]['function']['name']='other'
        with self.assertRaises(PermissionError): project(body,False)

    def test_readiness_only(self):
        body=request()
        call=dict(type='function',id='call_id',function=dict(name=TOOL,arguments='{}'))
        body['messages'].extend([dict(role='assistant',tool_calls=[call]),
                                 dict(role='tool',tool_call_id='call_id',content=READY)])
        self.assertEqual(project(body,True)['messages'][-1]['content'],READY)
        with self.assertRaises(PermissionError): project(body,False)
        body['messages'][-1]['content']='private marker'
        with self.assertRaises(PermissionError): project(body,True)


class Grant(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.reports=Mock()
        self.reports.broker.principal=AsyncMock(return_value=dict(role='owner',space='business',id='one'))
        self.reports.bind=AsyncMock()
        self.reports.lookup.return_value=('worker','login',None)
        self.chat=ChatRoute(self.reports)

    async def test_member_denied(self):
        self.reports.broker.principal.return_value['role']='member'
        with self.assertRaises(PermissionError): await self.chat.bind('worker','chat','login')
        self.reports.bind.assert_not_called()

    async def test_rebind_and_expiry(self):
        await self.chat.bind('worker','chat','login')
        self.assertEqual(await self.chat.authorize(),('login','business'))
        with self.assertRaises(PermissionError): await self.chat.bind('worker','other','login')
        self.chat.deadline=0
        with self.assertRaises(PermissionError): await self.chat.authorize()

    async def test_workspace_switch_and_logout(self):
        await self.chat.bind('worker','chat','login')
        self.reports.broker.principal.return_value=dict(role='owner',space='other',id='one')
        with self.assertRaises(PermissionError): await self.chat.authorize()
        self.reports.broker.principal.side_effect=PermissionError
        with self.assertRaises(PermissionError): await self.chat.authorize()

    async def test_reject_untrusted_headers_and_over_budget(self):
        app=web.Application()
        app.router.add_post('/v1/chat/completions',self.chat.complete)
        async with listen(app) as port, aiohttp.ClientSession() as http:
            self.chat.port=port
            auth={'Authorization':'Bearer '+self.chat.key}
            url=f'http://127.0.0.1:{port}/v1/chat/completions'
            for headers in ({},{'Authorization':'Bearer invalid'},dict(auth,Origin='null'),
                            {**auth,'x-kybernos-workspace':'other'},dict(auth,Cookie='test')):
                async with http.post(url,json=request(),headers=headers) as res: self.assertEqual(res.status,403)
            self.chat.calls=2
            async with http.post(url,json=request(),headers=auth) as res: self.assertEqual(res.status,403)
        self.reports.broker.http.post.assert_not_called()
