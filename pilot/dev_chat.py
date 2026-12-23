"""One two-turn browser campaign, independent of the scripted loopback engine.

No CLI or ambient login. An authorized host must supply a dedicated, capped
workspace client; neither DSH nor the disposable login receives that client.
"""
import asyncio
import json
import re
from uuid import UUID

from deepinfra_preflight import CALLS, MODEL, OUTPUT
from live_completion import normalize
from shared_chat import ChatRoute


def deployment(space, account, workspaces, status, models, credentials, catalog):
    """Check a single workspace-owned route, not a platform alias or name match."""
    if str(UUID(space)) != space or str(UUID(account)) != account or workspaces['actor'] != account:
        raise PermissionError()
    # The device token is account-wide: a second team breaks pilot isolation.
    teams = [w for w in workspaces['workspaces'] if w['personal'] is False]
    if len(teams) != 1: raise PermissionError()
    team = teams[0]
    if (team['id'] != space or team['role'] not in ('owner', 'admin')
            or status['allowed'] is not True or status['custom_endpoints'] is not True):
        raise PermissionError()
    model, = [m for m in models['models'] if m['enabled'] is True]
    target, = model['deployments']
    key, = [k for k in credentials['credentials'] if k['id'] == target['credential_id']]
    if (not re.fullmatch(r'byok/[a-z0-9][a-z0-9._-]{0,78}', model['name']) or model['kind'] != 'chat'
            or not isinstance(model['capabilities'], list) or 'tools' not in model['capabilities']
            or target['enabled'] is not True or target['upstream_model'] != MODEL
            or key['kind'] != 'custom' or key['usable'] is not True or key['disabled'] is not False
            or key['api_base'] != 'https://api.deepinfra.com/v1/openai'):
        raise PermissionError()
    visible, = [m for m in catalog['models'] if m['name'] == model['name']]
    provider, = visible['provider']['providers']
    if (catalog.get('next_cursor') is not None or visible['source'] != 'workspace'
            or visible['enabled'] is not True or visible['id'] != model['id']
            or provider['id'] != key['provider_id'] or provider['acceptance'] not in ('accepted','not_required')):
        raise PermissionError()
    return model['name'], model['id'], target['id'], key['id'], key['updated_at']


def totals(usage, account, model):
    if usage['truncated'] is not False: raise PermissionError()
    sums = [0, 0, 0]
    for row in usage['rows']:
        if (row['model'] != model or row['user_id'] != account or not isinstance(row['cost_usd'], str)
                or not re.fullmatch(r'0(?:\.0+)?', row['cost_usd'])): raise PermissionError()
        for i, key in enumerate(('calls','prompt_tokens','completion_tokens')):
            if type(row[key]) is not int or row[key] < 0: raise PermissionError()
            sums[i] += row[key]
    return sums


class Campaign:
    """Sequence and charge attempts before transmission. Never replay a failed call."""
    def __init__(self, client, account, space, pin):
        self.client, self.account, self.space, self.pin = client, account, space, pin
        self.used, self.active, self.stopped = 0, None, False
        self.counts = [0, 0, 0]

    def route(self, reports, revoke):
        if (self.active is not None or self.stopped or self.used >= CALLS
                or revoke is not (self.used == 2)):
            raise PermissionError()
        self.active = DevRoute(reports, self)
        return self.active

    async def check(self):
        # A fresh dedicated alias must start with zero activity. The ledger
        # validates delivery, not provider spend (BYOK is always zero here).
        inventory = await self.client.inventory(self.space, self.account)
        if deployment(self.space, self.account, *inventory) != self.pin: raise PermissionError()
        usage = await self.client.usage(self.space)
        if totals(usage, self.account, self.pin[0]) != self.counts: raise PermissionError()

    async def verify(self, route):
        if (self.stopped or route is not self.active or not route.closed or not route.turn_delivered or not route.expected_answer
                or route.calls != 2 or self.used not in (2, CALLS)):
            raise PermissionError()
        self.stopped = True
        await asyncio.wait_for(self.check(), 10)
        self.active = None
        self.stopped = self.used == CALLS


class DevRoute(ChatRoute):
    expected_answer = None

    def __init__(self, reports, campaign):
        super().__init__(reports)
        self.campaign = campaign
        self.label = campaign.client.label
        self.call_id = None

    async def exchange(self, body):
        run = self.campaign
        if run.stopped or run.active is not self or run.used >= CALLS or self.calls != run.used % 2 + 1:
            raise PermissionError()
        run.stopped = True  # Never clear on cancellation, ambiguity or partial response.
        followup = self.calls == 2
        if followup and body['messages'][-1]['tool_call_id'] != self.call_id: raise PermissionError()
        payload = dict(body, model=run.pin[0], stream=False, max_tokens=OUTPUT,
                       service_tier='default', reasoning_effort='none')
        payload['messages'] = [dict(role='system', content=(
            'Réponds en français. Après une préparation réussie, confirme seulement que le rapport est prêt, '
            'en une phrase courte, sans lien ni donnée.'))] + body['messages']
        if len(json.dumps(payload).encode()) > 2048: raise PermissionError()
        await run.check()
        await self.authorize()
        run.used += 1
        reply = await run.client.complete(run.space, payload)
        data, prompt, completion = normalize(reply, followup, run.pin[0])
        message = reply['choices'][0]['message']
        if followup: self.expected_answer = message['content']
        else: self.call_id = message['tool_calls'][0]['id']
        run.counts = [run.used, run.counts[1] + prompt, run.counts[2] + completion]
        await run.check()
        run.stopped = False
        return data
