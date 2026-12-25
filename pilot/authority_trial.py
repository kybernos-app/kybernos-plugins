"""Disposable integration only: the machine and users come from the server test harness via stdin."""
import json
import sys
from functools import partial
from http.client import HTTPConnection

from threading import Event

from member_activation import activated, heartbeat
from member_authority import authority
from test_member_access import Sessions


def trial():
    fixture = json.loads(sys.stdin.readline())
    def connect(host, *, timeout):
        if host != 'kybernos-dev-server.fly.dev':
            raise ValueError('origin')
        return HTTPConnection('127.0.0.1', fixture['port'], timeout=timeout)

    full, pair = Event(), Event()
    def beat(*args):
        if not heartbeat(*args, connect=connect):
            return False
        if args[-1] == 3:
            full.set()
        elif args[-1] == 2 and full.is_set():
            pair.set()
        return True

    def withdraw():
        if not full.wait(5):
            raise ValueError('activity')
        print('connected', flush=True)
        if sys.stdin.readline() != 'removed\n':
            raise ValueError('withdrawal')

    case = Sessions()
    case.roster = fixture['people']
    case.computer = fixture['computer']
    case.workspace = fixture['workspace']
    case.setUp()
    try:
        case.parallel_clients(partial(authority, connect=connect), fixture['machine'], withdraw, cadence=3, durable=True,
                              activate=partial(activated, connect=connect), beat=beat, remaining=lambda: pair.wait(5))
    finally:
        case.doCleanups()
    print('verified', flush=True)


if __name__ == '__main__':
    trial()
