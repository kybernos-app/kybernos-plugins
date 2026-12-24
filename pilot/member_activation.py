"""Confirm to the Kybernos dev server that this computer is ready. Nothing is cached or logged.

activated(origin, token, computer, stop) blocks the caller for at most timeout seconds, DNS included.
Only a strict description of this same computer, wanted and running and not paused, returns True.
Every other outcome returns False, invalid arguments and cancellation through stop included.
Retry only a provisional 401 or this same machine still resuming, never a denial or a paused machine.
connect follows the contract of member_authority: verified TLS, no proxy, no redirect.
"""
import http.client
import json
import re
import threading
import time
from contextlib import closing
from uuid import UUID

from member_authority import HOST, ORIGIN, TOKEN
from member_linux import require

CODE = 'activation'
PATH = '/v1/computer/ready'
DEADLINE = 12
ATTEMPTS = 10
PAUSE = 1
TICK = 0.05
LIMIT = 16384


def check_arguments(origin, token, computer, stop, connect, timeout):
    require(type(origin) is str and origin == ORIGIN, CODE)
    require(type(token) is str and TOKEN.fullmatch(token), CODE)
    require(type(computer) is str and str(UUID(computer)) == computer and UUID(computer).int, CODE)
    # The signal-safe guest Shutdown implements this subset without Event's recursive lock hazard.
    require(callable(stop.is_set) and callable(stop.wait), CODE)
    require(callable(connect), CODE)
    require(type(timeout) in (int, float) and 0 < timeout <= DEADLINE, CODE)


def unique(pairs):
    fields = dict(pairs)
    require(len(fields) == len(pairs), CODE)
    return fields


def refuse_constant(_):
    # json.loads accepts NaN and Infinity, which are not JSON.
    require(False, CODE)


def confirmed(response, computer):
    if (response.status != 200 or len(response.headers.get_all('Content-Type', [])) != 1 or
            len(response.headers.get_all('Content-Encoding', [])) > 1 or
            response.headers.get_content_type() != 'application/json' or
            response.headers.get('Content-Encoding', 'identity').lower() != 'identity'):
        return False
    lengths = response.headers.get_all('Content-Length', [])
    if lengths and (len(lengths) != 1 or 'Transfer-Encoding' in response.headers or
                    not re.fullmatch('[0-9]{1,5}', lengths[0]) or int(lengths[0]) > LIMIT):
        return False
    body = response.read(LIMIT + 1)
    if len(body) > LIMIT or (lengths and len(body) != int(lengths[0])):
        return False
    # Decoded here: json.loads would also guess UTF-16 and UTF-32 from bytes.
    answer = json.loads(body.decode('utf-8'), object_pairs_hook=unique, parse_constant=refuse_constant)
    # The other fields are informative. paused_reason must be present: its absence proves nothing.
    if not (type(answer) is dict and answer.get('computer_id') == computer and
            answer.get('desired') == 'running' and 'paused_reason' in answer and answer['paused_reason'] is None):
        return False
    # On a cold wake the existing token already resolves before the host returns to the controller.
    return None if answer.get('state') == 'resuming' else answer.get('state') == 'running'


def activated(origin, token, computer, stop, *, connect=http.client.HTTPSConnection, timeout=12):
    """Return True only if the server confirmed this computer in time and stop is not set."""
    return _exchange(origin, token, computer, stop, connect, timeout, None)


def heartbeat(origin, token, computer, stop, sessions, *, connect=http.client.HTTPSConnection, timeout=1.8):
    """One attempt, aggregate SSH activity only. No retries after activation."""
    if type(sessions) is not int or not 0 <= sessions <= 3 or type(timeout) not in (int, float) or not 0 < timeout <= 2:
        return False
    return _exchange(origin, token, computer, stop, connect, timeout, sessions)


def _exchange(origin, token, computer, stop, connect, timeout, sessions):
    began = time.monotonic()
    try:
        check_arguments(origin, token, computer, stop, connect, timeout)
    except Exception:
        return False
    deadline = began + timeout
    path = PATH if sessions is None else '/v1/computer/heartbeat'
    body = b'{}' if sessions is None else json.dumps({'sessions': sessions}, separators=(',', ':')).encode()
    headers = {'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'}
    abandoned = threading.Event()
    answers = []

    def live():
        return not abandoned.is_set() and not stop.is_set() and time.monotonic() < deadline

    def ask():
        """Return the final answer, or None while activation is pending."""
        with closing(connect(HOST, timeout=max(TICK, deadline - time.monotonic()))) as connection:
            # Separate from request(): a slow DNS answer must not send the token after the deadline.
            connection.connect()
            if not live():
                return False
            connection.request('POST', path, body=body, headers=headers)
            with closing(connection.getresponse()) as response:
                return None if response.status == 401 else confirmed(response, computer)

    def work():
        try:
            for attempt in range(ATTEMPTS if sessions is None else 1):
                if attempt and stop.wait(PAUSE):
                    return
                if not live():
                    return
                answer = ask()
                if answer is not None:
                    answers.append(answer)
                    return
        except BaseException:
            # Even SystemExit: nothing may reach the thread's error output. No answer refuses.
            pass

    if not live():
        return False
    # Daemon: socket timeouts do not cover DNS, and a blocked lookup must not keep the process alive.
    thread = threading.Thread(target=work, name='member-activation', daemon=True)
    try:
        thread.start()
    except Exception:
        return False
    try:
        # Short joins, because stop must also interrupt a blocked lookup.
        while live() and thread.is_alive():
            thread.join(min(TICK, max(0, deadline - time.monotonic())))
        # A late answer stays in this list, which nobody reads again.
        return answers == [True] and live()
    finally:
        # Clearing stop later must not let a blocked thread send the token.
        abandoned.set()
