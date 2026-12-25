"""Synthetic Cloud-only admission tests. No network, stored identity or live allowance."""
from datetime import datetime, timezone
from hashlib import sha256
import secrets
import time
import unittest
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import aiohttp
from cloud_policy import check_machine_catalog, deployment, limits, usd
from dev_chat import CloudClient
from dev_inspection import Binding, Evidence, HOST
from test_dev_chat import Rehearsal


class Policy(unittest.TestCase):
    def test_strict_decimal(self):
        for value in (0, True, None, '', '-0.01', '1e3', 'NaN', 'Infinity', '0.0000000001', '1.00\n'):
            with self.assertRaises(PermissionError): usd(value)

    def test_both_finite_unique_windows_required(self):
        member, pool = Rehearsal().budget['windows']
        for windows in ([], [member], [pool], [member, pool, member], [member, dict(pool, kind='other')]):
            with self.assertRaises(PermissionError): limits(dict(windows=windows))
        for change in (dict(window_seconds=True), dict(limit_usd=None), dict(lifted_by_topup=True),
                       dict(remaining_usd='2'), dict(exhausted=True), dict(spent_usd='1')):
            with self.assertRaises(PermissionError): limits(dict(windows=[member, dict(pool, **change)]))

    def test_last_charge_is_readable_but_another_call_is_not(self):
        for kind in (0, 1):
            budget = Rehearsal().budget
            original = limits(budget)
            budget['windows'][kind].update(spent_usd='1', remaining_usd='0', exhausted=True)
            self.assertEqual(limits(budget, admission=False), original)
            with self.assertRaises(PermissionError): limits(budget)

    def test_platform_pool_is_order_independent_not_extensible(self):
        c = Rehearsal()
        def pin(): return deployment(c.space, c.owner, *c.data, c.name)
        providers = c.visible['provider']['providers']
        providers.reverse()
        self.assertEqual(pin(), c.run.pin)
        providers.append(dict(id='unapproved', acceptance='accepted'))
        self.assertNotEqual(pin(), c.run.pin)
        providers.append(c.provider)
        with self.assertRaises(PermissionError): pin()

    def test_no_free_or_workspace_route(self):
        c = Rehearsal()
        c.visible.update(price_in_usd_per_million='0', price_out_usd_per_million='0')
        with self.assertRaises(PermissionError): deployment(c.space, c.owner, *c.data, c.name)
        with self.assertRaises(PermissionError): deployment(c.space, c.owner, *c.data, 'byok/pilot')


class Host(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        class Source(Rehearsal):
            name = 'approved-cloud-alias'
        c = self.c = Source()
        c.team['created_at'] = datetime.now(timezone.utc).isoformat().replace('+00:00','Z')
        self.who = dict(id=c.owner, space=c.space, role='owner')
        self.http = Mock(headers={}, trust_env=False, cookie_jar=Mock(spec=aiohttp.DummyCookieJar))
        self.auth = 'Bearer kyd_' + secrets.token_urlsafe(32)
        self.machine = 'Bearer kyd_' + secrets.token_urlsafe(32)
        self.reserve = AsyncMock(return_value=False)
        binding = Binding(c.owner, c.space, str(uuid4()), c.name)
        self.evidence = tuple(Evidence(binding, c.run.pin, time.monotonic()-age,
                                       sha256(self.auth[7:].encode()).digest()) for age in (2,1))
        self.payload = dict(model=c.name, max_tokens=512, stream=False)
        self.model = dict(c.visible, id=c.name, available=True)
        self.catalog = dict(data=[self.model], total=1, next_cursor=None)

    def client(self, **kw):
        config = dict(origin='https://'+HOST, authorization=self.auth, who=self.who, alias=self.c.name,
                      reserve=self.reserve, machine=self.machine, inspections=self.evidence)
        return CloudClient(self.http, **dict(config, **kw))

    async def test_no_ambient_account_or_unreserved_route(self):
        for change in (dict(origin='https://example.test'), dict(origin='http://127.0.0.1:8000'),
                       dict(machine=None), dict(machine=self.auth), dict(reserve=None), dict(inspections=()),
                       dict(inspections=self.evidence[::-1]), dict(authorization='Bearer kyd_'+secrets.token_urlsafe(32))):
            with self.assertRaises(PermissionError): self.client(**change)
        self.http.request.assert_not_called()

    async def prepared(self, teams=None):
        c = self.c
        client = self.client()
        profile = dict(id=c.owner, mfa=True)
        client._request = AsyncMock(side_effect=[profile, c.data[0], *c.data[1:], profile,
                                    teams or c.data[0], self.catalog, {'ok': True}])
        await client.inventory(c.space, c.owner)
        return client

    async def test_machine_cannot_see_other_workspaces(self):
        client = await self.prepared(dict(workspaces=[self.c.team, dict(personal=True)]))
        with self.assertRaises((ValueError, PermissionError)): await client.complete(self.c.space, self.payload)
        self.reserve.assert_not_awaited()

    async def test_machine_requires_matching_available_model(self):
        for change in (dict(source='workspace'),dict(available=False),dict(provider=dict(providers=[]))):
            with self.assertRaises(PermissionError):
                check_machine_catalog(dict(self.catalog, data=[dict(self.model, **change)]), self.c.run.pin)

    async def test_reservation_denied_before_post(self):
        client = await self.prepared()
        with self.assertRaises(PermissionError): await client.complete(self.c.space, self.payload)
        self.reserve.assert_awaited_once()
        self.assertNotIn('/v1/chat/completions', [call.args[0] for call in client._request.await_args_list])

    async def test_only_machine_performs_post(self):
        client = await self.prepared()
        self.reserve.return_value = True
        self.assertEqual(await client.complete(self.c.space, self.payload), {'ok': True})
        client._request.assert_awaited_with('/v1/chat/completions', self.payload, computer=True)
        self.reserve.assert_awaited_once_with(self.c.owner, self.c.space, self.c.run.pin, 512)
        self.http.request.assert_not_called()
