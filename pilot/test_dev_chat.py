"""Synthetic provider contract. Never authenticates or connects to a provider."""
import asyncio
import json
from pathlib import Path
import secrets
import sys
import tempfile
import time
import unittest
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import profiles
import aiohttp
from aiohttp import web
from deepinfra_preflight import MODEL
from dev_chat import Campaign, deployment, totals
from shared_chat import listen, project, READY, TOOL
from test_live_completion import tool_call_reply, text_reply
from test_shared_chat import request


class Rehearsal:
    label = 'Recette locale · Modèle simulé'
    name = 'byok/pilot-test'

    def __init__(self):
        self.space, self.owner = str(uuid4()), str(uuid4())
        self.team = dict(id=self.space, personal=False, role='owner')
        self.key = dict(id='key', updated_at='start', disabled=False, usable=True, kind='custom',
                        provider_id='provider', api_base='https://api.deepinfra.com/v1/openai')
        self.target = dict(id='target', credential_id='key', enabled=True, upstream_model=MODEL)
        self.model = dict(id='model', name=self.name, enabled=True, kind='chat', capabilities=['tools'],
                          deployments=[self.target])
        self.provider = dict(id='provider', acceptance='accepted')
        self.visible = dict(id='model', name=self.name, enabled=True, source='workspace',
                            provider=dict(providers=[self.provider]))
        self.data = [dict(actor=self.owner, workspaces=[self.team]), dict(allowed=True, custom_endpoints=True),
                     dict(models=[self.model]), dict(credentials=[self.key]), dict(models=[self.visible])]
        self.calls = []
        self.rows = []
        self.run = Campaign(self, self.owner, self.space, deployment(self.space, self.owner, *self.data))

    async def inventory(self, space, account):
        if (space, account) != (self.space, self.owner): raise PermissionError()
        return self.data

    async def usage(self, space):
        if space != self.space: raise PermissionError()
        return dict(truncated=False, rows=self.rows)

    async def complete(self, space, payload):
        assert space == self.space and payload['model'] == self.name
        assert sorted(payload) == ['max_tokens','messages','model','reasoning_effort','service_tier','stream','tools']
        assert payload['stream'] is False and payload['service_tier']=='default'
        assert payload['max_tokens']==512 and payload['reasoning_effort']=='none'
        assert 'private marker' not in json.dumps(payload)
        self.calls.append(payload)
        if len(self.calls) % 2:
            assert [m['role'] for m in payload['messages']] == ['system','user']
            self.call_id = 'call_' + secrets.token_hex(10)
            reply = tool_call_reply(model=self.name, call_id=self.call_id)
        else:
            assert payload['messages'][-1] == dict(role='tool', content=READY, tool_call_id=self.call_id)
            reply = text_reply('Le rapport CSV est prêt.', model=self.name)
        self.rows.append(dict(model=self.name, user_id=self.owner, calls=1, prompt_tokens=100,
                              completion_tokens=20, cost_usd='0.00'))
        return reply


def followup(call_id, raw=False):
    body = request()
    call = dict(type='function', id=call_id, function=dict(name=TOOL, arguments='{}'))
    body['messages'].extend([dict(role='assistant', tool_calls=[call]),
                             dict(role='tool', tool_call_id=call_id, content=READY)])
    return body if raw else project(body, True)


class Guards(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.client = Rehearsal()
        self.run = self.client.run
        self.route = self.run.route(Mock(), False)
        self.route.authorize = AsyncMock()
        self.route.calls = 1

    async def test_no_personal_platform_fallback_or_changed_key(self):
        for name, changes in [('team',dict(personal=True)), ('team',dict(role='member')),
                              ('team',dict(id=str(uuid4()))), ('visible',dict(source='platform')),
                              ('model',dict(deployments=[self.client.target]*2)),
                              ('target',dict(upstream_model='other')), ('target',dict(enabled=False)),
                              ('key',dict(api_base='https://example.test')), ('key',dict(updated_at='changed')),
                              ('provider',dict(acceptance='required'))]:
            c = Rehearsal()
            getattr(c, name).update(changes)
            with self.assertRaises((PermissionError, ValueError)): await c.run.check()
            self.assertFalse(c.calls)

    async def test_ambiguous_attempt_is_consumed(self):
        self.client.complete = AsyncMock(side_effect=TimeoutError())
        with self.assertRaises(TimeoutError): await self.route.exchange(project(request(), False))
        with self.assertRaises(PermissionError): await self.route.exchange(project(request(), False))
        with self.assertRaises(PermissionError): self.run.route(Mock(), False)
        self.assertEqual(self.run.used, 1)
        self.client.complete.assert_awaited_once()

    async def test_wrong_actor_or_incomplete_catalog_cannot_start(self):
        for index, patch in [(0, dict(actor=str(uuid4()))), (4, dict(next_cursor='another-page'))]:
            client = Rehearsal()
            client.data[index].update(patch)
            with self.assertRaises(PermissionError): await client.run.check()
            self.assertFalse(client.calls)

    async def test_failed_end_check_is_terminal(self):
        await self.route.exchange(project(request(), False))
        self.route.calls = 2
        await self.route.exchange(followup(self.client.call_id))
        self.route.closed = True
        self.route.turn_delivered = True
        self.client.provider['acceptance'] = 'required'
        with self.assertRaises(PermissionError): await self.run.verify(self.route)
        self.client.provider['acceptance'] = 'accepted'
        with self.assertRaises(PermissionError): await self.run.verify(self.route)
        with self.assertRaises(PermissionError): self.run.route(Mock(), True)

    async def post(self, payload):
        app = web.Application()
        app.router.add_post('/v1/chat/completions', self.route.complete)
        async with listen(app) as port, aiohttp.ClientSession() as http:
            self.route.port = port
            headers = {'Authorization': 'Bearer ' + self.route.key}
            async with http.post(f'http://127.0.0.1:{port}/v1/chat/completions',
                                 headers=headers, json=payload) as res:
                return res.status

    async def test_lost_final_response_is_not_a_completed_turn(self):
        await self.route.exchange(project(request(), False))
        self.route.deadline = time.monotonic() + 10
        self.route.bound = ('worker','chat','login',{})
        self.route.authorize.side_effect = [None, None, PermissionError()]
        self.assertEqual(await self.post(followup(self.client.call_id, raw=True)), 403)
        self.assertEqual(self.run.counts, [2,200,40])
        self.assertTrue(self.route.closed)
        with self.assertRaises(PermissionError): await self.run.verify(self.route)
        with self.assertRaises(PermissionError): self.run.route(Mock(), True)

    async def test_stalled_call_consumes_slot_and_stops_at_grant_deadline(self):
        self.route.calls = 0
        self.route.deadline = time.monotonic() + 0.3
        async def stall(*_): await asyncio.Event().wait()
        self.client.complete = AsyncMock(side_effect=stall)
        self.assertEqual(await asyncio.wait_for(self.post(request()), 3), 403)
        self.assertEqual(self.run.used, 1)
        self.assertTrue(self.route.closed and self.run.stopped)
        self.client.complete.assert_awaited_once()

    async def test_account_with_another_team_is_not_isolated(self):
        self.client.data[0]['workspaces'].append(dict(self.client.team, id=str(uuid4())))
        with self.assertRaises(PermissionError): await self.run.check()

    async def test_wrong_call_id_stops_followup(self):
        await self.route.exchange(project(request(), False))
        self.route.calls = 2
        with self.assertRaises(PermissionError): await self.route.exchange(followup('replaced'))
        self.assertEqual(len(self.client.calls), 1)

    async def test_reject_drift_without_retry(self):
        await self.route.exchange(project(request(), False))
        self.client.rows[0]['completion_tokens'] += 1
        self.route.calls = 2
        with self.assertRaises(PermissionError): await self.route.exchange(followup(self.client.call_id))
        self.assertEqual(len(self.client.calls), 1)

    async def test_reject_lost_ledger_write(self):
        self.client.usage = AsyncMock(return_value=dict(rows=[], truncated=False))
        with self.assertRaises(PermissionError): await self.route.exchange(project(request(), False))
        self.assertTrue(self.run.stopped)
        self.assertEqual(self.run.used, 1)

    async def test_usage_must_be_complete_and_workspace_billed(self):
        await self.route.exchange(project(request(), False))
        for change in (dict(user_id='other'), dict(cost_usd='0.00001'), dict(prompt_tokens=True),
                       dict(model='other'), dict(cost_usd=False), dict(cost_usd='garbage')):
            with self.assertRaises(PermissionError):
                totals(dict(rows=[dict(self.client.rows[0], **change)], truncated=False), self.client.owner, self.client.name)
        with self.assertRaises(PermissionError): totals(dict(rows=[], truncated=True), self.client.owner, self.client.name)

    async def test_exhaustion_and_order(self):
        with self.assertRaises(PermissionError): self.run.route(Mock(), True)
        for revoke in (False, True):
            if revoke:
                with self.assertRaises(PermissionError): self.run.route(Mock(), False)
                self.route = self.run.route(Mock(), True)
                self.route.authorize = AsyncMock()
                self.route.calls = 1
            await self.route.exchange(project(request(), False))
            self.route.calls = 2
            await self.route.exchange(followup(self.client.call_id))
            self.route.closed = True
            self.route.turn_delivered = True
            await self.run.verify(self.route)
        self.assertEqual(self.run.counts, [4,400,80])
        with self.assertRaises(PermissionError): self.run.route(Mock(), False)


async def browser_rehearsal(repo, screens):
    from chat_browser import exercise
    client = Rehearsal()
    for revoke in (False, True):
        with tempfile.TemporaryDirectory() as tmp:
            await exercise(Path(tmp).resolve(), repo, revoke, screens if not revoke else None, trial=client.run)
    assert client.run.counts == [4,400,80] and len(client.calls)==4 and client.run.active is None
    print('PASS: offline provider contract, four simulated calls, no live inference')


if __name__ == '__main__':
    if not __debug__ or len(sys.argv) not in (4,5) or sys.argv[3] != '--offline-contract':
        raise SystemExit('Explicit offline contract rehearsal required')
    profiles.ENGINE = Path(sys.argv[1]).resolve(strict=True)
    profiles.BIN = profiles.ENGINE/'node_modules/@deepseek-ai/dsh/lib/bin.js'
    screens = Path(sys.argv[4]).resolve(strict=True) if len(sys.argv)==5 else None
    asyncio.run(browser_rehearsal(Path(sys.argv[2]).resolve(strict=True), screens))
