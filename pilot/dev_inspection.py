"""Read-only inspection for an explicitly paired test device. No login, writes or inference."""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from http.client import HTTPSConnection
import json
import re
import time
from urllib.parse import urlencode
from uuid import UUID

from dev_chat import deployment

HOST = 'kybernos-dev-server.fly.dev'
MAX_BYTES = 1024 * 1024
TTL = 30


def require(condition):
    if not condition:
        raise PermissionError('Dev inspection refused')


def instant(value):
    require(isinstance(value, str) and value.endswith('Z'))
    return datetime.fromisoformat(value[:-1] + '+00:00')


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs))
    return obj


@dataclass(frozen=True, repr=False)
class Binding:
    account: str
    space: str
    device: str

    def __post_init__(self):
        for value in (self.account, self.space, self.device):
            require(isinstance(value, str) and re.fullmatch(r'[0-9a-f-]{36}', value))
            require(str(UUID(value)) == value and UUID(value).int != 0)
        require(len({self.account, self.space, self.device}) == 3)


@dataclass(frozen=True, repr=False)
class Evidence:
    """Volatile observation only. Contains neither authorization nor a secret."""
    binding: Binding
    pin: tuple
    observed: float
    fingerprint: bytes

    def matches(self, other):
        now = time.monotonic()
        return (self.binding == other.binding and self.pin == other.pin and self.fingerprint == other.fingerprint
                and 0 <= now - self.observed < TTL and 0 <= now - other.observed < TTL)


def team_in(doc, binding):
    rows = doc['workspaces']
    require(isinstance(rows, list) and all(type(w['personal']) is bool for w in rows))
    require(len({w['id'] for w in rows}) == len(rows))
    team, = [w for w in rows if not w['personal']]
    require(team['id'] == binding.space and team['role'] in ('admin', 'owner'))
    return team


def _read(device_token, binding, *, revoked):
    # Create one direct connection per GET: no ambient proxy, cookies, redirect
    # following, retries or credential reuse on another host.
    require(type(binding) is Binding and re.fullmatch(r'kyd_[A-Za-z0-9_-]{43}', device_token))
    start = time.monotonic()
    now = datetime.now(timezone.utc)
    base = '/v1/workspaces/' + binding.space + '/llm/'

    def get(path):
        left = TTL - (time.monotonic() - start)
        require(left > 0)
        conn = HTTPSConnection(HOST, timeout=min(5, left))
        try:
            conn.request('GET', path, headers={'Authorization': 'Bearer ' + device_token,
                         'Accept': 'application/json', 'Cache-Control': 'no-store', 'Connection': 'close'})
            response = conn.getresponse()
            if revoked:
                require(path == '/v1/me' and response.status == 401)
                return None
            require(response.status == 200 and response.headers.get_content_type() == 'application/json')
            require(not response.headers.get('Content-Encoding') and not response.headers.get('X-Pilot-Engine'))
            raw = response.read(MAX_BYTES + 1)
            require(len(raw) <= MAX_BYTES and time.monotonic() - start < TTL)
            value = json.loads(raw, object_pairs_hook=unique)
            require(isinstance(value, dict) and value.get('next_cursor') is None)
            return value
        finally:
            conn.close()

    profile = get('/v1/me')
    if revoked: return None
    require(profile['id'] == binding.account and profile['mfa'] is True)
    sessions = get('/v1/sessions')['sessions']
    require(isinstance(sessions, list) and all(type(s['current']) is bool for s in sessions))
    session, = [s for s in sessions if s['current']]
    require(session['kind'] == 'device' and session['id'] == binding.device)
    require(now - timedelta(minutes=10) <= instant(session['created_at']) <= now)
    require(instant(session['expires_at']) > now + timedelta(seconds=TTL))
    memberships = get('/v1/workspaces')
    team = team_in(memberships, binding)
    # Start slightly before creation to cover timestamp rounding; never default
    # to the server's 30-day window or request more than its 400-day maximum.
    created = instant(team['created_at'])
    require(now - timedelta(days=399) <= created <= now)
    since = (created - timedelta(seconds=1)).strftime('%Y-%m-%dT%H:%M:%SZ')
    status = get(base + 'byok')
    require(status['allowed'] is True and status['custom_endpoints'] is True)
    models = get(base + 'byok/models')
    keys = get(base + 'byok/credentials')
    catalog = get(base + 'models')
    require(catalog['next_cursor'] is None and type(catalog['total']) is int
            and isinstance(catalog['models'], list) and catalog['total'] == len(catalog['models']))
    pin = deployment(binding.space, binding.account, dict(memberships, actor=profile['id']),
                     status, models, keys, catalog)
    require(all(isinstance(value, str) and value for value in pin))
    usage = get(base + 'usage?' + urlencode({'group_by':'detail', 'from':since}))
    require(usage['truncated'] is False and usage['rows'] == [])
    require(team_in(get('/v1/workspaces'), binding) == team)
    return Evidence(binding, pin, start, sha256(device_token.encode()).digest())


def inspect_device(device_token, binding):
    """Run on a supervisor thread; never accept credentials from the CLI or DSH."""
    try:
        return _read(device_token, binding, revoked=False)
    except Exception:
        pass
    # Raise outside the handler: even __context__ must not carry a request.
    raise PermissionError('Dev inspection refused')


def confirm_revoked(device_token, evidence):
    """For a previously inspected device only. Does not itself delete a session."""
    try:
        require(type(evidence) is Evidence and evidence.fingerprint == sha256(device_token.encode()).digest())
        return _read(device_token, evidence.binding, revoked=True)
    except Exception:
        pass
    raise PermissionError('Device revocation unconfirmed')
