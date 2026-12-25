"""The guest's Gate process, for member_supervisor.supervise and member_service. Nothing is logged.

GuestGate(...) is the gate callable of the supervisor and healthy(port) the probe of the service.
The bindings and secrets only travel on the private stdin of the child, never in argv, environment or files.
ASCII lines, one request at a time, one exact answer each:
  one JSON object       ready 3080
  ping                  pong
  retire <person>       retired <person>
End of input stops the child, so it cannot outlive the supervisor.
Any failed exchange is final and kills the child at once: a gate that may have missed a retirement must not serve.
Failures raise member_linux.Rejected('guest-gate'), never the text of the original error.
"""
import json
import os
import re
import select
import subprocess
import sys
import threading
import time
from contextlib import contextmanager
from functools import partial
from uuid import UUID

from member_access import quiet
from member_authority import TOKEN
from member_docker import finish
from member_linux import require
from member_runtime import PUBLIC_SUFFIX, step

CODE = 'guest-gate'
PORT = 3080
RUNTIME = '/run/kybernos-business'
COMMAND = ('/usr/bin/node', '/opt/kybernos-gate/core/guest.mjs')
# No inherited variable: NODE_OPTIONS or a proxy would change what the child runs or contacts.
ENV = {'PATH': '/usr/bin:/bin', 'HOME': '/nonexistent'}
ADDRESS = re.compile(r'10\.88\.0\.([1-9][0-9]{0,2})')
LIMIT = 4096


def check_identity(value):
    require(type(value) is str and str(UUID(value)) == value and UUID(value).int, CODE)


def check_binding(computer, public_host, address, machine, spawn, timeout):
    check_identity(computer)
    require(type(public_host) is str and public_host == computer + PUBLIC_SUFFIX, CODE)
    match = ADDRESS.fullmatch(address) if type(address) is str else None
    # .1 is the bridge, .255 its broadcast address.
    require(match and 2 <= int(match.group(1)) <= 254, CODE)
    require(type(machine) is str and TOKEN.fullmatch(machine), CODE)
    require(type(timeout) in (int, float) and 0 < timeout <= 10, CODE)
    require(callable(spawn), CODE)
    require(spawn is not subprocess.Popen or (sys.platform == 'linux' and os.geteuid() == 0), CODE)


def check_routes(routes, computer):
    require(type(routes) is list and len(routes) == 3, CODE)
    for route in routes:
        require(type(route) is dict and set(route) == {'person', 'socketPath', 'secret'}, CODE)
        person, secret = route['person'], route['secret']
        check_identity(person)
        require(person != computer and route['socketPath'] == f'{RUNTIME}/{person}.sock', CODE)
        require(type(secret) is bytes and len(secret) == 32, CODE)
    for key in ('person', 'secret'):
        require(len({route[key] for route in routes}) == 3, CODE)


def poll(pipe, event, seconds):
    poller = select.poll()
    poller.register(pipe, event)
    return poller.poll(seconds * 1000)


class GuestGate:
    """One run per instance. Only tests replace spawn.

    timeout covers each exchange, the start of Node and its shutdown included. The lock is held for a whole
    exchange, and each one has a deadline, so waiting for it is bounded too.
    """
    def __init__(self, computer, public_host, address, machine, *, spawn=subprocess.Popen, timeout=2):
        step(CODE, check_binding, computer, public_host, address, machine, spawn, timeout)
        self.binding = dict(computer=computer, publicHost=public_host, address=address, machine=machine)
        self.spawn = spawn
        self.timeout = timeout
        self.lock = threading.Lock()
        # Everything below changes only under the lock.
        self.people = frozenset()
        self.process = None
        self.running = False

    @contextmanager
    def __call__(self, routes):
        self.start(step(CODE, self.frame, routes), frozenset(route['person'] for route in routes))
        try:
            yield PORT, self.retire
        except BaseException:
            # The error of the body wins over a failure of the shutdown.
            quiet(self.close)
            raise
        self.close()

    def healthy(self, port):
        return type(port) is int and port == PORT and quiet(partial(self.request, b'ping\n', b'pong\n'))

    def retire(self, person):
        """Return once the gate has confirmed. An unknown person is refused without touching the gate."""
        require(type(person) is str and person in self.people, CODE)
        name = person.encode('ascii')
        self.request(b'retire ' + name + b'\n', b'retired ' + name + b'\n')

    def frame(self, routes):
        check_routes(routes, self.binding['computer'])
        data = json.dumps(dict(self.binding, routes=[dict(r, secret=r['secret'].hex()) for r in routes]),
                          separators=(',', ':')).encode('ascii') + b'\n'
        require(len(data) <= LIMIT, CODE)
        return data

    def start(self, data, people):
        with self.lock:
            require(self.process is None, CODE)
            self.process = step(CODE, partial(
                self.spawn, list(COMMAND), shell=False, env=dict(ENV), cwd=RUNTIME, bufsize=0,
                start_new_session=True, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL))
            self.people = people
            self.attempt(self.greet, data)

    def request(self, data, reply):
        with self.lock:
            require(self.running, CODE)
            self.attempt(self.exchange, data, reply)

    def attempt(self, action, *args):
        self.running = False
        try:
            step(CODE, action, *args)
            self.running = True
        finally:
            if not self.running:
                step(CODE, self.discard)

    def greet(self, data):
        for pipe in (self.process.stdin, self.process.stdout):
            os.set_blocking(pipe.fileno(), False)
        self.exchange(data, b'ready %d\n' % PORT)

    def exchange(self, data, reply):
        deadline = time.monotonic() + self.timeout
        stdin, stdout = self.process.stdin, self.process.stdout
        # Nothing is expected between two requests: an early answer or a closed pipe is a failure.
        require(not poll(stdout, select.POLLIN, 0), CODE)
        while data:
            self.ready(stdin, select.POLLOUT, deadline)
            # A ready pipe accepts PIPE_BUF bytes without blocking.
            data = data[os.write(stdin.fileno(), data[:select.PIPE_BUF]):]
        got = b''
        while got != reply:
            # The same deadline for every piece: a partial answer never extends it.
            self.ready(stdout, select.POLLIN, deadline)
            # One byte more than expected, so that trailing output is seen.
            piece = os.read(stdout.fileno(), len(reply) + 1 - len(got))
            got += piece
            require(piece and reply.startswith(got), CODE)

    def ready(self, pipe, event, deadline):
        left = deadline - time.monotonic()
        require(left > 0 and poll(pipe, event, left), CODE)

    def leave(self):
        deadline = time.monotonic() + self.timeout
        self.process.stdin.close()
        # End of output before reaping: while a descendant holds the pipe, discard() can still kill the group.
        self.ready(self.process.stdout, select.POLLIN, deadline)
        require(os.read(self.process.stdout.fileno(), 1) == b'', CODE)
        require(self.process.wait(max(0, deadline - time.monotonic())) == 0, CODE)

    def discard(self):
        """Safe to call again. Kills the process group unless the child was already reaped."""
        self.process.stdin.close()
        finish(self.process)

    def close(self):
        with self.lock:
            running, self.running = self.running, False
            try:
                # A gate that failed earlier is already dead: report it, even if the caller ignored it.
                require(running, CODE)
                step(CODE, self.leave)
            finally:
                step(CODE, self.discard)
