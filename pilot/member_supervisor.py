"""Private team startup. Gate material is supplied in memory by the trusted caller only."""
import json
import os
import select
import shutil
import subprocess
import sys
import threading
from contextlib import contextmanager
from pathlib import Path

from member_linux import require
from member_boot import exclusive_guest
from member_runtime import KABY_MIB, SHELL_MIB, check_members, private_team, step, prepared
from member_relay import check_directory
from member_watch import watching


def guest_preflight(members):
    """Dedicated guest only. Leave 1 GiB available beyond the six container limits."""
    require(sys.platform == 'linux', 'linux-required')
    prepared(members)
    available = [line.split() for line in Path('/proc/meminfo').read_text().splitlines()
                 if line.startswith('MemAvailable:')]
    require(len(available) == 1 and len(available[0]) == 3 and available[0][2] == 'kB' and
            available[0][1].isdigit() and int(available[0][1]) >= (len(members)*(KABY_MIB+SHELL_MIB)+1024)*1024,
            'guest-memory')


@contextmanager
def linux_team(members, image, keys, allowed, directory, *, gate, sessions, public_host, interval=3.0):
    """Explicit guest entry point. No fallback to a remote daemon or a host shell."""
    from member_docker import runner
    require(sys.platform == 'linux', 'linux-required')
    require(type(public_host) is str and public_host, 'origin')
    with exclusive_guest():
        with supervise(members, image, keys, allowed, directory, gate=gate, sessions=sessions,
                       public_host=public_host, interval=interval, prepare=guest_preflight,
                       run=runner(members, image, public_host=public_host)) as team:
            yield team


@contextmanager
def local_gate(routes, *, home, controller, machine):
    """Loopback fixture, not a production ticket endpoint. No inherited operator settings."""
    check_directory(home)
    require(type(controller) is int and 1024 <= controller <= 65535, 'controller')
    require(type(machine) is str and 32 <= len(machine) <= 256 and machine.isascii() and
            machine.isprintable(), 'machine')
    node = shutil.which('node')
    require(node and os.path.isabs(node), 'node')
    data = json.dumps(dict(controller=controller, machine=machine,
                           routes=[dict(r, secret=r['secret'].hex()) for r in routes])).encode() + b'\n'
    require(len(data) <= 4096, 'gate-input')
    def spawn():
        return subprocess.Popen([node, str(Path(__file__).with_name('private_gate.mjs').resolve())],
                                cwd=home, env={'HOME': str(home), 'PATH': '/usr/bin:/bin'},
                                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    with step('gate-process', spawn) as child:
        try:
            def ready():
                child.stdin.write(data)
                child.stdin.flush()
                require(select.select([child.stdout], [], [], 5)[0], 'gate-timeout')
                port = int(child.stdout.readline(8))
                require(1024 <= port <= 65535 and child.poll() is None, 'gate-port')
                return port
            lock = threading.Lock()
            def retire(person):
                with lock:
                    child.stdin.write(person.encode('ascii') + b'\n')
                    child.stdin.flush()
                    require(select.select([child.stdout], [], [], 2)[0] and
                            child.stdout.readline(9) == b'retired\n', 'gate-retire')
            yield step('gate-start', ready), retire
        finally:
            child.stdin.close()
            try:
                child.wait(timeout=3)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()
        require(child.returncode == 0, 'gate-exit')


@contextmanager
def supervise(members, image, keys, allowed, directory, *, gate, sessions, interval=1.0, **options):
    """Use UUID bindings, not roster order. Stop Gate before tearing down the three relays."""
    step('person', check_members, members)
    require(type(keys) is dict and set(keys) == {m['person'] for m in members} and
            type(sessions) is dict and set(sessions) == set(keys) and
            all(type(s) is bytes and len(s) == 32 for s in sessions.values()) and
            len(set(sessions.values())) == 3, 'session-bindings')
    sessions = dict(sessions)
    require(all(step('membership', allowed, person) is True for person in sessions), 'unauthorized-roster')
    with private_team(members, image, keys, allowed, directory, **options) as (access, attach, paths):
        routes = [dict(person=p, socketPath=path, secret=sessions[p]) for p, path in paths.items()]
        with gate(routes) as (port, retire):
            cut = access.cut_route
            def disconnect(person):
                try:
                    cut(person)
                finally:
                    retire(person)
            access.cut_route = disconnect
            try:
                with watching(access, interval=interval) as check:
                    require(len(access.keys) == 3, 'roster-changed')
                    yield access, attach, port, check
            finally:
                access.cut_route = cut
