"""Bounded Business turns through Kybernos Cloud. Never select an upstream endpoint."""
import asyncio
from decimal import Decimal
from hashlib import sha256
import json
import re
from uuid import UUID

import aiohttp
from cloud_policy import CALLS, OUTPUT, check_machine_catalog, deployment, totals
from dev_inspection import HOST, Evidence, unique, usage_path
from live_completion import normalize
from shared_chat import ChatRoute, MODEL


class CloudClient:
    """Host-side client. Only the isolated DSH worker gets a ChatRoute grant.

    There is no ambient login or live CLI. Outside a disposable fixture, the
    trusted supervisor must supply a scoped Cloud identity and a durable spend
    reservation callback. Neither is accepted from a chat request.
    """
    def __init__(self, http, origin, authorization, who, alias, *, reserve=None, machine=None, inspections=()):
        self.fixture = bool(re.fullmatch(r'http://127\.0\.0\.1:[0-9]{1,5}', origin))
        self.pin = self.history = None
        if self.fixture:
            if reserve is not None or alias != MODEL or machine is not None or inspections: raise PermissionError()
        else:
            if (origin != 'https://' + HOST or not callable(reserve) or not machine or machine == authorization
                    or not all(re.fullmatch(r'Bearer kyd_[A-Za-z0-9_-]{43}', v) for v in (authorization, machine))
                    or alias == MODEL or len(inspections) != 2 or not all(type(v) is Evidence for v in inspections)):
                raise PermissionError()
            first, last = inspections
            binding = last.binding
            if (first.observed >= last.observed or not first.matches(last)
                    or last.fingerprint != sha256(authorization[7:].encode()).digest()
                    or (binding.account, binding.space, binding.model) != (who['id'], who['space'], alias)
                    or last.pin[0] != alias or last.pin[-1] != who['role']):
                raise PermissionError()
            self.pin = last.pin
        if (http.trust_env or not isinstance(http.cookie_jar, aiohttp.DummyCookieJar)
                or http.headers or str(UUID(who['space'])) != who['space'] or str(UUID(who['id'])) != who['id']):
            raise PermissionError()
        self.http, self.origin, self.authorization = http, origin, authorization
        self.machine = machine
        self.space, self.account, self.alias, self.reserve = who['space'], who['id'], alias, reserve
        self.base = '/v1/workspaces/' + self.space + '/llm/'
        self.label = 'Recette locale · Modèle simulé' if self.fixture else 'Kybernos Cloud'

    async def _request(self, path, payload=None, *, computer=False):
        if not self.fixture and payload is not None and not computer: raise PermissionError()
        headers = {'Authorization':self.machine if computer else self.authorization, 'x-kybernos-workspace':self.space,
                   'Accept':'application/json', 'Cache-Control':'no-store'}
        async with self.http.request('GET' if payload is None else 'POST', self.origin + path,
                headers=headers, allow_redirects=False, json=payload, timeout=aiohttp.ClientTimeout(total=10)) as res:
            if (res.status != 200 or res.content_type != 'application/json'
                    or res.headers.get('X-Pilot-Engine') != ('fixture' if self.fixture else None)):
                raise PermissionError()
            data = bytearray()
            async for part in res.content.iter_chunked(8192):
                data.extend(part)
                if len(data) > (65536 if payload is not None else 1048576): raise PermissionError()
            obj = json.loads(data, object_pairs_hook=unique)
            if not isinstance(obj, dict) or obj.get('next_cursor') is not None: raise PermissionError()
            return obj

    async def inventory(self, space, account):
        if (space, account) != (self.space, self.account): raise PermissionError()
        profile = await self._request('/v1/me')
        if profile['id'] != account or profile['mfa'] is not True: raise PermissionError()
        teams = await self._request('/v1/workspaces')
        team, = [w for w in teams['workspaces'] if w['personal'] is False]
        if team['id'] != space or team['role'] != 'owner': raise PermissionError()
        history = usage_path(space, team)
        if self.history and self.history != history: raise PermissionError()
        self.history = history
        data = (dict(teams, actor=account), await self._request(self.base+'budget'),
                await self._request(self.base+'models'))
        if self.pin and deployment(space, account, *data, self.alias, admission=False) != self.pin:
            raise PermissionError()
        return data

    async def usage(self, space):
        if space != self.space or not self.history: raise PermissionError()
        return await self._request(self.history)

    async def complete(self, space, payload):
        if (space != self.space or payload['model'] != self.alias or payload['max_tokens'] != OUTPUT
                or payload['stream'] is not False or not self.history): raise PermissionError()
        if self.fixture: return await self._request('/v1/chat/completions', payload)
        # A regular device also sees the personal workspace. The machine must
        # see only our team and must belong to this exact report owner.
        profile = await self._request('/v1/me', computer=True)
        teams = await self._request('/v1/workspaces', computer=True)
        team, = teams['workspaces']
        if (profile['id'] != self.account or team['personal'] is not False or team['id'] != space
                or team['role'] != 'owner' or usage_path(space, team) != self.history):
            raise PermissionError()
        check_machine_catalog(await self._request('/v1/models', computer=True), self.pin)
        if await self.reserve(self.account, space, self.pin, OUTPUT) is not True: raise PermissionError()
        return await self._request('/v1/chat/completions', payload, computer=True)


class Campaign:
    """Sequence and charge attempts before transmission. Never replay a failed call."""
    def __init__(self, client, account, space, pin):
        self.client, self.account, self.space, self.pin = client, account, space, pin
        self.used, self.active, self.stopped = 0, None, False
        self.counts = [0, 0, 0]
        self.charged = Decimal(0)

    def route(self, reports, revoke):
        if (self.active is not None or self.stopped or self.used >= CALLS
                or revoke is not (self.used == 2)):
            raise PermissionError()
        self.active = DevRoute(reports, self)
        return self.active

    async def check(self, *, admission=True):
        inventory = await self.client.inventory(self.space, self.account)
        if deployment(self.space, self.account, *inventory, self.pin[0], admission=admission) != self.pin:
            raise PermissionError()
        usage = await self.client.usage(self.space)
        actual = totals(usage, self.account, self.pin[0])
        if actual[:3] != self.counts or actual[3] != self.charged: raise PermissionError()

    async def verify(self, route):
        if (self.stopped or route is not self.active or not route.closed or not route.turn_delivered or not route.expected_answer
                or route.calls != 2 or self.used not in (2, CALLS)):
            raise PermissionError()
        self.stopped = True
        await asyncio.wait_for(self.check(admission=False), 10)
        self.active = None
        self.stopped = self.used == CALLS


class DevRoute(ChatRoute):
    expected_answer = None

    def __init__(self, reports, campaign=None):
        super().__init__(reports)
        self.campaign = campaign
        if campaign: self.label = campaign.client.label
        self.call_id = None

    async def bind(self, worker, session, authorization):
        await super().bind(worker, session, authorization)
        who = self.bound[3]
        if self.campaign is None:
            broker = self.reports.broker
            client = CloudClient(broker.http, broker.cfg['url'], authorization, who, MODEL)
            if not client.fixture: raise PermissionError()
            data = await client.inventory(who['space'], who['id'])
            pin = deployment(who['space'], who['id'], *data, MODEL)
            self.campaign = Campaign(client, who['id'], who['space'], pin)
            self.campaign.active = self
        if (who['id'], who['space'], who['role']) != (self.campaign.account, self.campaign.space, self.campaign.pin[-1]):
            raise PermissionError()

    async def turn(self, authorization):
        result = await super().turn(authorization)
        await self.campaign.verify(self)
        return result

    async def exchange(self, body):
        run = self.campaign
        if run.stopped or run.active is not self or run.used >= CALLS or self.calls != run.used % 2 + 1:
            raise PermissionError()
        run.stopped = True  # Never clear on cancellation, ambiguity or partial response.
        followup = self.calls == 2
        if followup and body['messages'][-1]['tool_call_id'] != self.call_id: raise PermissionError()
        payload = dict(body, model=run.pin[0], stream=False, max_tokens=OUTPUT)
        payload['messages'] = [dict(role='system', content=(
            'Réponds en français. Après une préparation réussie, confirme seulement que le rapport est prêt, '
            'en une phrase courte, sans lien ni donnée.'))] + body['messages']
        if len(json.dumps(payload).encode()) > 2048: raise PermissionError()
        await run.check()
        await self.authorize()
        run.used += 1
        reply = await run.client.complete(run.space, payload)
        if not followup and not getattr(run.client, 'fixture', False):
            if reply['choices'][0]['message']['tool_calls'][0]['id'] == 'call_pool_fixture': raise PermissionError()
        data, prompt, completion = normalize(reply, followup, run.pin[0])
        message = reply['choices'][0]['message']
        if followup: self.expected_answer = message['content']
        else: self.call_id = message['tool_calls'][0]['id']
        run.counts = [run.used, run.counts[1] + prompt, run.counts[2] + completion]
        incoming, outgoing = run.pin[3]
        run.charged += (prompt * incoming + completion * outgoing) / 1_000_000
        await run.check(admission=False)
        run.stopped = False
        return data
