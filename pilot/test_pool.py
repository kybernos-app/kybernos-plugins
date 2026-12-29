"""Deterministic queue tests; no SSH or containers."""
import asyncio
import unittest
from pool import Manager

JOB={'task':'projects.summary'}


class Fake:
    def __init__(self):
        self.adapter=self
        self.active=set()
        self.ready=[]
        self.calls=[]
        self.revoked=set()
        self.open=asyncio.Event()
        self.open.set()
        self.started=asyncio.Event()
        self.fail=False

    async def principal(self,token):
        if token in self.revoked: raise PermissionError()
        return {'id':token,'space':'foreign' if token=='unknown' else 'test','role':'member'}

    async def park(self,stack,job,peer):
        self.started.set()
        await self.open.wait()
        self.ready.append(job)
        def close():
            if self.fail: raise RuntimeError('unconfirmed')
        stack.callback(close)

    async def run(self,token,request,limit):
        self.ready.pop()
        self.calls.append(token)
        return len(self.calls)


class Tests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.b=Fake()
        self.m=Manager(self.b,'test',backlog=1)

    async def test_identity_and_limits(self):
        with self.assertRaises(PermissionError): await self.m.enqueue('unknown',JOB)
        with self.assertRaises(PermissionError): await self.m.enqueue('a',dict(JOB,space='foreign'))
        a=await self.m.enqueue('a',JOB)
        b=await self.m.enqueue('a',JOB)
        with self.assertRaises(BlockingIOError): await self.m.enqueue('a',JOB)
        c=await self.m.enqueue('b',JOB)
        with self.assertRaises(BlockingIOError): await self.m.enqueue('c',JOB)
        await self.m.drain()
        self.assertEqual([a.result(),b.result(),c.result()],[1,3,2])
        self.assertEqual(self.b.calls,['a','b','a'])
        self.assertEqual(self.m.waves,[2,1])
        self.assertFalse(self.m.counts)

    async def test_abandoned_tickets_release_capacity_before_refill(self):
        a = await self.m.enqueue('a', JOB)
        b = await self.m.enqueue('a', JOB)
        a.cancel()
        self.m.queue[-1].deadline = 0
        c = await self.m.enqueue('a', JOB)
        d = await self.m.enqueue('a', JOB)
        with self.assertRaises(TimeoutError): await b
        await self.m.drain()
        self.assertEqual([c.result(), d.result()], [1, 2])
        self.assertEqual(self.m.waves, [2])
        self.assertFalse(self.m.counts)

    async def test_revoked_during_preparation(self):
        self.b.open.clear()
        denied=await self.m.enqueue('a',JOB)
        running=asyncio.create_task(self.m.drain())
        await asyncio.wait_for(self.b.started.wait(),1)
        with self.assertRaises(BlockingIOError): await self.m.drain()
        self.b.revoked.add('a')
        allowed=await self.m.enqueue('b',JOB)
        self.b.open.set()
        await running
        with self.assertRaises(PermissionError): await denied
        self.assertEqual(await allowed,1)
        self.assertEqual(self.b.calls,['b'])
        self.assertFalse(self.b.ready)

    async def test_expired_and_cancelled(self):
        a=await self.m.enqueue('a',JOB)
        a.cancel()
        b=await self.m.enqueue('b',JOB)
        self.m.queue[-1].deadline=0
        await self.m.drain()
        with self.assertRaises(TimeoutError): await b
        self.assertFalse(self.m.waves)
        self.assertFalse(self.m.counts)

    async def test_cleanup_failure_blocks_backlog_and_delivery(self):
        self.b.fail=True
        tickets=[await self.m.enqueue(t,JOB) for t in 'abc']
        with self.assertRaises(RuntimeError): await self.m.drain()
        for ticket in tickets:
            with self.assertRaises(RuntimeError): await ticket
        with self.assertRaises(BlockingIOError): await self.m.enqueue('a',JOB)
        self.assertEqual(self.m.waves,[2])
        self.assertFalse(self.m.counts)

    async def test_single_seat_policy(self):
        manager=Manager(self.b,'test',seats=1)
        results=[await manager.enqueue(t,JOB) for t in 'abc']
        await manager.drain()
        self.assertEqual([t.result() for t in results],[1,2,3])
        self.assertEqual(manager.waves,[1,1,1])


if __name__=='__main__': unittest.main()
