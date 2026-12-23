"""Local admission tests: no Docker socket, host connection or real sessions."""
import asyncio
import time
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock

from missions import OneShot


class WarmTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.pool = OneShot()
        self.close = AsyncMock()
        self.runner = SimpleNamespace(returncode=None)
        self.pool.ready.append(('test', self.runner, self.close, time.monotonic()))

    async def test_last_slot_has_one_winner(self):
        claimed = asyncio.Event()
        release = asyncio.Event()

        async def submit(job):
            async with self.pool(job) as runner:
                self.assertIs(runner, self.runner)
                claimed.set()
                await release.wait()

        winner = asyncio.create_task(submit('A'))
        await asyncio.wait_for(claimed.wait(), 1)
        try:
            with self.assertRaises(BlockingIOError):
                await asyncio.wait_for(submit('B'), 1)
        finally:
            release.set()
            await winner
        with self.assertRaises(BlockingIOError):
            await submit('C')
        self.close.assert_awaited_once()

    async def test_expired_before_dispatch(self):
        self.pool.ready[0] = (*self.pool.ready[0][:3], time.monotonic()-36)
        with self.assertRaises(TimeoutError):
            async with self.pool('A'):
                self.fail('expired slot received a job')
        self.assertFalse(self.pool.ready)
        self.close.assert_awaited_once()

    async def test_dead_runner_not_replaced(self):
        self.runner.returncode = 1
        with self.assertRaises(TimeoutError):
            async with self.pool('A'):
                self.fail('dead runner received a job')
        self.close.assert_awaited_once()
        self.assertFalse(self.pool.ready)

    async def test_cancellation_consumes_the_slot(self):
        with self.assertRaises(asyncio.CancelledError):
            async with self.pool('A'):
                raise asyncio.CancelledError()
        self.close.assert_awaited_once()
        self.assertFalse(self.pool.ready)

    async def test_cleanup_error_blocks_return(self):
        self.close.side_effect = RuntimeError('unverified cleanup')
        with self.assertRaisesRegex(RuntimeError,'unverified cleanup'):
            async with self.pool('A'):
                pass
        self.assertFalse(self.pool.ready)


if __name__ == '__main__':
    unittest.main()
