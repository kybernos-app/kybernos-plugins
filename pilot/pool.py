"""Demand-driven one-shot VM manager. One authenticated workspace per pilot instance."""
import asyncio
import time
import uuid
from collections import Counter, deque
from contextlib import AsyncExitStack
from dataclasses import dataclass, field


@dataclass
class Ticket:
    principal: dict
    token: str = field(repr=False)
    result: asyncio.Future = field(repr=False)
    deadline: float
    task: str


class Manager:
    def __init__(self, broker, space, *, seats=2, backlog=2, per_person=2, ttl=180):
        if seats not in (1, 2) or not 1 <= backlog <= 8 or not 1 <= per_person <= 4 or not 0 < ttl <= 300:
            raise ValueError('Invalid pilot limits')
        self.broker, self.space = broker, space
        self.seats, self.capacity, self.per_person = seats, seats+backlog, per_person
        self.ttl = ttl
        self.queue = deque()
        self.counts = Counter()
        self.waves = []
        self.busy = False
        self.blocked = False

    async def enqueue(self, token, request):
        if request not in ({'task':'projects.summary'},{'task':'projects.report'}):
            raise PermissionError()
        who = await self.broker.principal(token)
        if who['space'] != self.space or (request['task']=='projects.report' and who['role']!='owner'):
            raise PermissionError()
        # A cancelled or expired waiter must not occupy a seat until the next refill.
        now = time.monotonic()
        for ticket in tuple(self.queue):
            if ticket.result.cancelled() or now >= ticket.deadline:
                self.queue.remove(ticket)
                self.finish(ticket, error=TimeoutError('Queue lease expired'))
        if self.blocked or sum(self.counts.values()) >= self.capacity or self.counts[who['id']] >= self.per_person:
            raise BlockingIOError('Admission closed')
        future = asyncio.get_running_loop().create_future()
        self.queue.append(Ticket(who, token, future, time.monotonic()+self.ttl,request['task']))
        self.counts[who['id']] += 1
        return future

    def finish(self, ticket, value=None, error=None):
        actor = ticket.principal['id']
        self.counts[actor] -= 1
        if not self.counts[actor]: del self.counts[actor]
        ticket.token = ''
        if not ticket.result.done():
            if error is not None: ticket.result.set_exception(error)
            else: ticket.result.set_result(value)

    async def check(self, ticket):
        if ticket.result.cancelled() or time.monotonic() >= ticket.deadline:
            raise TimeoutError('Queue lease expired')
        if await self.broker.principal(ticket.token) != ticket.principal:
            raise PermissionError()

    async def dispatch(self, ticket):
        try:
            await self.check(ticket)
            return await self.broker.run(ticket.token, {'task':ticket.task},limit=25)
        except (PermissionError, TimeoutError) as err:
            return err

    def next_ticket(self, wave):
        # First slot always goes to the oldest waiter. Prefer a different
        # member for the second slot, retaining FIFO order within each member.
        if wave:
            first = wave[0].principal['id']
            for ticket in self.queue:
                if ticket.principal['id'] != first:
                    self.queue.remove(ticket)
                    return ticket
        return self.queue.popleft()

    async def drain(self):
        if self.busy or self.blocked: raise BlockingIOError('Refill unavailable')
        self.busy = True
        wave = []
        pool = self.broker.adapter
        try:
            while self.queue:
                while self.queue and len(wave)<self.seats:
                    ticket=self.next_ticket(wave)
                    wave.append(ticket)
                    try: await self.check(ticket)
                    except (PermissionError,TimeoutError) as err:
                        self.finish(wave.pop(),error=err)
                if not wave: continue
                if pool.ready or self.broker.active: raise RuntimeError('Unreconciled capacity')
                self.waves.append(len(wave))
                ids=[uuid.uuid4().hex for _ in wave]
                async with AsyncExitStack() as stack:
                    parked = await asyncio.gather(*(pool.park(stack, job, ids[1-i] if len(ids)==2 else '')
                                                    for i,job in enumerate(ids)),return_exceptions=True)
                    for outcome in parked:
                        if isinstance(outcome,BaseException): raise outcome
                    results=await asyncio.gather(*(self.dispatch(t) for t in wave),return_exceptions=True)
                    for outcome in results:
                        if isinstance(outcome,BaseException) and not isinstance(outcome,(PermissionError,TimeoutError)):
                            raise outcome
                # The stack also disposed of any guest left unclaimed by a revoked caller.
                pool.ready.clear()
                for ticket,value in zip(wave,results):
                    if isinstance(value,BaseException): self.finish(ticket,error=value)
                    else:
                        try: await self.check(ticket)
                        except (PermissionError,TimeoutError) as err: self.finish(ticket,error=err)
                        else: self.finish(ticket,value=value)
                wave.clear()
        except BaseException:
            self.blocked = True
            for ticket in [*wave,*self.queue]:
                if ticket.token: self.finish(ticket,error=RuntimeError('Manager halted; reconcile inventory'))
            self.queue.clear()
            raise
        finally:
            self.busy = False
