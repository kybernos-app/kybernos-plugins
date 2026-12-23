"""Local policy tests. No real account, container or VM."""
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from missions import checked_report
from report_tool import Report


class ReportTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.csv='status,count\nplanned,1\nin_progress,0\ndone,1\n'
        self.result={'report':self.csv,'total':2,'completed':1}
        self.owner={'id':'a','space':'s','role':'owner'}
        self.b=SimpleNamespace(principal=AsyncMock(return_value=self.owner),adapter=None,run=AsyncMock(return_value=self.result))
        self.tool=Report(self.b)

    async def create(self):
        info=await self.tool.call('test','projects_report',{})
        return {'id':info['id']}

    async def test_principal_binding(self):
        args=await self.create()
        for change in ({'id':'b'},{'space':'elsewhere'},{'role':'member'}):
            self.b.principal.return_value=dict(self.owner,**change)
            with self.assertRaises(PermissionError): await self.tool.call('test','projects_read_report',args)
        self.b.principal.return_value=self.owner
        self.assertEqual(await self.tool.call('test','projects_read_report',args),{'csv':self.csv})
        with self.assertRaises(PermissionError): await self.tool.call('test','projects_read_report',args)

    async def test_expiry(self):
        args=await self.create()
        with patch('report_tool.time',SimpleNamespace(monotonic=lambda:float('inf'))):
            with self.assertRaises(PermissionError): await self.tool.call('test','projects_read_report',args)
        self.assertIsNone(self.tool.entry)

    async def test_revocation_at_delivery(self):
        self.b.principal.side_effect=[self.owner,PermissionError()]
        with self.assertRaises(PermissionError): await self.create()
        self.assertIsNone(self.tool.entry)

    async def test_failed_cleanup(self):
        self.b.run.side_effect=RuntimeError('cleanup failed')
        with self.assertRaises(RuntimeError): await self.create()
        self.assertIsNone(self.tool.entry)
        with self.assertRaises(PermissionError): await self.create()

    def test_strict_content(self):
        statuses=['planned','done']
        self.assertEqual(checked_report(self.result,statuses),self.result)
        for change in ({'report':self.csv+'=1+1\n'},{'report':self.csv.replace('done,1','done,2')},
                       {'completed':True},{'total':1},{'extra':0},{'report':'\x00'},{'report':'x'*200}):
            with self.assertRaises(ValueError): checked_report(dict(self.result,**change),statuses)


if __name__=='__main__': unittest.main()
