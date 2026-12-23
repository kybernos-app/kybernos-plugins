import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from report_gateway import ChatReports


class ChatIsolation(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.worker=object()
        self.owner=dict(id='person',space='company',role='owner')
        self.broker=SimpleNamespace(principal=AsyncMock(return_value=self.owner),adapter=None,
                                    run=AsyncMock(return_value={'total':1,'report':'private'}))
        self.reports=ChatReports(self.broker)
        await self.reports.bind(self.worker,'chat','login-1')

    async def test_no_rebinding_or_foreign_worker(self):
        with self.assertRaises(PermissionError): await self.reports.bind(object(),'chat','login-2')
        with self.assertRaises(PermissionError): await self.reports.prepare(object(),'chat')
        self.broker.run.assert_not_awaited()

    async def test_same_account_different_login_cannot_take(self):
        await self.reports.prepare(self.worker,'chat')
        with self.assertRaises(PermissionError): await self.reports.take(self.worker,'chat','login-2')
        self.assertEqual(await self.reports.take(self.worker,'chat','login-1'),'private')
        with self.assertRaises(PermissionError): await self.reports.take(self.worker,'chat','login-1')

    async def test_workspace_change_denies_download(self):
        await self.reports.prepare(self.worker,'chat')
        self.broker.principal.return_value=dict(self.owner,space='other')
        with self.assertRaises(PermissionError): await self.reports.take(self.worker,'chat','login-1')

    async def test_display_is_bound_and_expires(self):
        self.assertFalse(self.reports.available(self.worker,'chat','login-1'))
        await self.reports.prepare(self.worker,'chat')
        self.assertTrue(self.reports.available(self.worker,'chat','login-1'))
        for args in [(object(),'chat','login-1'),(self.worker,'other','login-1'),(self.worker,'chat','login-2')]:
            self.assertFalse(self.reports.available(*args))
        with patch('report_tool.time',SimpleNamespace(monotonic=lambda:float('inf'))):
            self.assertFalse(self.reports.available(self.worker,'chat','login-1'))
        with self.assertRaises(PermissionError): await self.reports.take(self.worker,'chat','login-1')

    async def test_concurrent_clicks_release_only_once(self):
        await self.reports.prepare(self.worker,'chat')
        async def principal(token):
            await asyncio.sleep(0)
            return self.owner
        self.broker.principal.side_effect=principal
        results=await asyncio.gather(*(self.reports.take(self.worker,'chat','login-1') for _ in range(2)),
                                     return_exceptions=True)
        self.assertEqual(results.count('private'),1)
        self.assertEqual(sum(isinstance(r,PermissionError) for r in results),1)
        self.assertFalse(self.reports.available(self.worker,'chat','login-1'))

    async def test_member_denied_before_runner(self):
        self.broker.principal.return_value=dict(self.owner,role='member')
        await self.reports.bind(self.worker,'second','member-login')
        with self.assertRaises(PermissionError): await self.reports.prepare(self.worker,'second')
        self.broker.run.assert_not_awaited()
