"""Ask the Kybernos dev server whether a member may still use this computer. Nothing is cached or logged.

allowed(person) follows the contract of member_watch: current answer, hard deadline, any thread.
Only a strict {"allowed": true} received in time accepts. Every other outcome returns False.
connect(host, timeout=...) returns an http.client.HTTPSConnection or an object with the same
connect(), request(), getresponse() and close(). The default verifies TLS, uses no proxy and follows no redirect.
Invalid arguments raise member_linux.Rejected('authority'), never the text of the original error.
"""
import http.client
import json
import re
import threading
import time
from collections import deque
from contextlib import closing
from uuid import UUID

from member_linux import require
from member_runtime import step

CODE = 'authority'
HOST = 'kybernos-dev-server.fly.dev'
ORIGIN = 'https://' + HOST
PATH = '/v1/computer/people/check'
TOKEN = re.compile(r'kyd_[A-Za-z0-9_-]{43}')
DEADLINE = 2
SLOTS = 12
BUDGET = 120
WINDOW = 60
LIMIT = 1024


def check_arguments(origin, token, people, connect, timeout):
    require(type(origin) is str and origin == ORIGIN, CODE)
    require(type(token) is str and TOKEN.fullmatch(token), CODE)
    require(type(people) is list and len(people) == 3, CODE)
    for person in people:
        require(type(person) is str and str(UUID(person)) == person and UUID(person).int, CODE)
    require(len(set(people)) == 3, CODE)
    require(callable(connect), CODE)
    require(type(timeout) in (int, float) and 0 < timeout <= DEADLINE, CODE)


def decision(response):
    # Only an explicit, well-formed negative decision may revoke a key on disk.
    if (response.status != 200 or response.headers.get_content_type() != 'application/json' or
            response.headers.get('Content-Encoding', 'identity').lower() != 'identity'):
        return None
    lengths = response.headers.get_all('Content-Length', [])
    if lengths and (len(lengths) != 1 or 'Transfer-Encoding' in response.headers or
                    not re.fullmatch('[0-9]{1,4}', lengths[0]) or int(lengths[0]) > LIMIT):
        return None
    body = response.read(LIMIT + 1)
    if len(body) > LIMIT or (lengths and len(body) != int(lengths[0])):
        return None
    # Objects become tuples of pairs, so a duplicate key stays visible and an array never looks like an object.
    # Decoded here: json.loads would also guess UTF-16 and UTF-32 from bytes.
    answer = json.loads(body.decode('utf-8'), object_pairs_hook=tuple)
    # Identity, because 1 == True.
    if type(answer) is tuple and len(answer) == 1 and answer[0][0] == 'allowed' and type(answer[0][1]) is bool:
        return answer[0][1]
    return None


def authority(origin, token, people, *, connect=http.client.HTTPSConnection, timeout=1.8, on_denied=None):
    """Return allowed(person). The budget and the slots belong to this instance."""
    step(CODE, check_arguments, origin, token, people, connect, timeout)
    require(on_denied is None or callable(on_denied), CODE)
    members = frozenset(people)
    headers = {'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'}
    lock = threading.Lock()
    # One busy identity must not consume the other two members' watch capacity.
    slots = {p: threading.BoundedSemaphore(SLOTS // len(members)) for p in members}
    history = {p: deque() for p in members}

    def admit(person):
        with lock:
            starts = history[person]
            now = time.monotonic()
            while starts and now - starts[0] >= WINDOW:
                starts.popleft()
            if len(starts) >= BUDGET // len(members) or not slots[person].acquire(blocking=False):
                return False
            starts.append(now)
            return True

    def ask(person, deadline):
        with closing(connect(HOST, timeout=timeout)) as connection:
            # Separate from request(): a slow DNS answer must not send the token after the deadline.
            connection.connect()
            if time.monotonic() >= deadline:
                return False
            connection.request('POST', PATH, body=json.dumps({'person': person}).encode(), headers=headers)
            with closing(connection.getresponse()) as response:
                result = decision(response)
        if result is False and on_denied is not None and time.monotonic() < deadline:
            on_denied(person)
        return result is True

    def work(person, deadline, answers):
        try:
            answers.append(ask(person, deadline))
        except BaseException:
            # Even SystemExit: nothing may reach the thread's error output. No answer refuses.
            pass
        finally:
            # Only here: a blocked thread keeps its slot, even long after its caller was refused.
            slots[person].release()

    def allowed(person):
        deadline = time.monotonic() + timeout
        if type(person) is not str or person not in members or not admit(person):
            return False
        answers = []
        # Daemon: socket timeouts do not cover DNS, and a blocked lookup must not keep the process alive.
        thread = threading.Thread(target=work, args=(person, deadline, answers), name='member-authority', daemon=True)
        try:
            thread.start()
        except Exception:
            # The thread never ran, so it cannot release its slot.
            slots[person].release()
            return False
        thread.join(max(0, deadline - time.monotonic()))
        # A late answer stays in this list, which nobody reads again.
        return time.monotonic() < deadline and answers == [True]

    return allowed
