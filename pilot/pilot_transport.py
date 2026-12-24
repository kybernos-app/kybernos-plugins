"""Private Playwright-only transport. One isolated browser context per pinned operator stream."""
import asyncio
import base64
import itertools
import json
import os
import sys
from urllib.parse import urlsplit

BASE = 'http://127.0.0.1:3081'


class Member:
    def __init__(self, index):
        self.index = index
        self.ids = itertools.count(1)
        self.pending = {}
        self.sockets = {}
        self.active = set()
        self.queues = {}
        self.received = 0
        self.resources = 0
        self.proc = None

    async def open(self):
        driver = os.environ['PILOT_OPERATOR_DRIVER']
        if self.index not in (1, 2, 3) or self.proc or not os.path.isabs(driver):
            raise ValueError('operator')
        self.proc = await asyncio.create_subprocess_exec(sys.executable, '-B', driver, str(self.index),
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
            limit=32 * 1024 * 1024)
        line = await asyncio.wait_for(self.proc.stdout.readline(), 25)
        if json.loads(line) != {'ready': 21000 + self.index}:
            raise ValueError('wrong member')
        self.reader = asyncio.create_task(self.read())

    def send(self, **msg):
        self.proc.stdin.write(json.dumps(msg).encode() + b'\n')

    async def read(self):
        try:
            while line := await self.proc.stdout.readline():
                msg = json.loads(line)
                key = msg.pop('id')
                if key in self.pending:
                    future = self.pending.pop(key)
                    if not future.done():
                        future.set_result(msg)
                elif key in self.sockets:
                    ws = self.sockets[key]
                    if msg.get('event') == 'open':
                        self.active.add(key)
                        for item in self.queues.pop(key, []):
                            self.send(**item)
                    elif msg.get('event') == 'message':
                        self.received += 1
                        ws.send(base64.b64decode(msg['data']) if msg['binary'] else msg['data'])
                    else:
                        self.active.discard(key)
                        self.sockets.pop(key)
                        await ws.close()
        finally:
            self.active.clear()
            for f in self.pending.values():
                if not f.done():
                    f.cancel()

    async def http(self, route):
        req = route.request
        if not self.proc or not req.url.startswith(BASE + '/'):
            return await route.abort()
        key = next(self.ids)
        future = self.pending[key] = asyncio.get_running_loop().create_future()
        self.send(id=key, op='http', target=req.url[len(BASE):], method=req.method,
                  data=base64.b64encode(req.post_data_buffer or b'').decode(), mime=req.headers.get('content-type'))
        result = await asyncio.wait_for(future, 40)
        if result['status'] == 200:
            self.resources += 1
        result['body'] = base64.b64decode(result.get('body', ''))
        await route.fulfill(**result)

    async def websocket(self, ws):
        url = urlsplit(ws.url)
        if not self.proc or url.scheme != 'ws' or url.netloc != '127.0.0.1:3081':
            return await ws.close()
        key = next(self.ids)
        self.sockets[key] = ws
        self.queues[key] = []
        self.send(id=key, op='ws', target=url.path + ('?' + url.query if url.query else ''))

        def forward(data):
            binary = isinstance(data, bytes)
            item = dict(id=key, op='send', binary=binary, data=base64.b64encode(data).decode() if binary else data)
            if key in self.queues:
                self.queues[key].append(item)
            else:
                self.send(**item)
        ws.on_message(forward)
        ws.on_close(lambda *_: self.send(id=key, op='close'))

    async def close(self):
        if self.proc:
            self.proc.stdin.close()
            try:
                await asyncio.wait_for(self.proc.wait(), 6)
            except asyncio.TimeoutError:
                self.proc.kill()
                await self.proc.wait()
            if hasattr(self, 'reader'):
                await asyncio.gather(self.reader, return_exceptions=True)
