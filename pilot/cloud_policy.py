"""Kybernos Cloud Business admission. No upstream URLs, keys or provider selection."""
from decimal import Decimal
import re
from uuid import UUID

CALLS, INPUT, OUTPUT = 4, 4096, 512


def usd(value):
    if not isinstance(value, str) or not re.fullmatch(r'(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,9})?', value):
        raise PermissionError()
    return Decimal(value)


def providers_for(model):
    providers = model['provider']['providers']
    if (model['source'] != 'platform' or model['kind'] != 'chat'
            or not isinstance(model['capabilities'], list) or 'tools' not in model['capabilities']
            or not isinstance(providers, list) or not providers
            or any(not isinstance(p['id'], str) or not p['id'] or p['acceptance'] not in ('accepted','not_required')
                   for p in providers)):
        raise PermissionError()
    ids = tuple(sorted(p['id'] for p in providers))
    if len(set(ids)) != len(ids): raise PermissionError()
    return ids


def check_machine_catalog(catalog, pin):
    # OpenAI-style route: id is the public alias, not the workspace catalog UUID.
    if (not isinstance(catalog['data'], list) or catalog['next_cursor'] is not None
            or type(catalog['total']) is not int or catalog['total'] != len(catalog['data'])):
        raise PermissionError()
    model, = [m for m in catalog['data'] if m['id'] == pin[0]]
    if model['available'] is not True or providers_for(model) != pin[2]: raise PermissionError()


def limits(budget, *, admission=True):
    """The platform enforces quotas. An exhausted window may still be read after delivery."""
    windows = budget['windows']
    if not isinstance(windows, list): raise PermissionError()
    rules = {}
    for row in windows:
        kind, duration = row['kind'], row['window_seconds']
        if (kind not in ('member','pool') or type(duration) is not int or duration <= 0
                or (kind, duration) in rules or row['lifted_by_topup'] is not False
                or type(row['exhausted']) is not bool):
            raise PermissionError()
        limit, spent, left = (usd(row[key]) for key in ('limit_usd','spent_usd','remaining_usd'))
        if (left != max(limit - spent, 0) or row['exhausted'] != (left == 0)
                or (admission and not left)):
            raise PermissionError()
        rules[kind, duration] = limit
    if {kind for kind, _ in rules} != {'member','pool'}: raise PermissionError()
    return tuple(sorted(rules.items()))


def deployment(space, account, workspaces, budget, catalog, alias, *, admission=True):
    """Pin a platform model and eligible provider set, never a provider credential."""
    if (str(UUID(space)) != space or str(UUID(account)) != account or workspaces['actor'] != account
            or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,126}', alias)
            or not isinstance(workspaces['workspaces'], list)
            or any(type(w['personal']) is not bool for w in workspaces['workspaces'])):
        raise PermissionError()
    teams = [w for w in workspaces['workspaces'] if not w['personal']]
    if len(teams) != 1 or teams[0]['id'] != space or teams[0]['role'] not in ('owner', 'admin', 'member'):
        raise PermissionError()
    if (not isinstance(catalog['models'], list) or catalog['next_cursor'] is not None
            or type(catalog['total']) is not int or catalog['total'] != len(catalog['models'])):
        raise PermissionError()
    model, = [m for m in catalog['models'] if m['name'] == alias]
    if model['enabled'] is not True or str(UUID(model['id'])) != model['id']:
        raise PermissionError()
    ids = providers_for(model)
    rates = tuple(usd(model[k]) for k in ('price_in_usd_per_million','price_out_usd_per_million'))
    if not any(rates): raise PermissionError()  # Free routes cannot prove metering.
    return alias, model['id'], ids, rates, limits(budget, admission=admission), teams[0]['role']


def totals(usage, account, model):
    if usage['truncated'] is not False or not isinstance(usage['rows'], list): raise PermissionError()
    sums = [0, 0, 0, Decimal(0)]
    for row in usage['rows']:
        if row['model'] != model or row['user_id'] != account: raise PermissionError()
        sums[3] += usd(row['cost_usd'])
        for i, key in enumerate(('calls','prompt_tokens','completion_tokens')):
            if type(row[key]) is not int or row[key] < (1 if i == 0 else 0): raise PermissionError()
            sums[i] += row[key]
    return sums
