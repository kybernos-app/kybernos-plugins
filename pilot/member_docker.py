"""Bounded Docker CLI calls for member_runtime. Nothing is logged.

runner() returns run(argv): only the six exact create commands of the roster, then start, inspect and
rm -f on the container IDs that this runner created. A removed ID is never accepted again.
Failures raise member_linux.Rejected with a fixed code, never the text of the original error.
A create that fails or times out may leave an unstarted container whose ID is unknown here.
"""
import os
import re
import select
import signal
import subprocess
import sys
import threading
import time
from functools import partial

from member_linux import require
from member_runtime import DOCKER, check_members, create_argv, step

# No inherited variable. The local socket is explicit, and the missing home hides any client config or proxy.
ENV = {'PATH': '/usr/bin:/bin', 'HOME': '/nonexistent', 'DOCKER_CONFIG': '/nonexistent',
       'DOCKER_HOST': 'unix:///var/run/docker.sock'}
LIMIT = 4096
REAP = 5


def collect(process, deadline):
    pipe = process.stdout
    poller = select.poll()
    poller.register(pipe, select.POLLIN)
    output = b''
    while True:
        left = deadline - time.monotonic()
        require(left > 0 and poller.poll(left * 1000), 'docker-timeout')
        data = os.read(pipe.fileno(), LIMIT + 1 - len(output))
        if not data:
            break
        output += data
        require(len(output) <= LIMIT, 'docker-overflow')
    code = step('docker-timeout', process.wait, max(0, deadline - time.monotonic()))
    require(code == 0, 'docker-exit')
    return step('docker-output', output.decode, 'ascii')


def finish(process):
    try:
        if process.returncode is None:
            # Not reaped yet, so its process group ID cannot belong to anyone else.
            for kill in (partial(os.killpg, process.pid, signal.SIGKILL), process.kill):
                try:
                    kill()
                except OSError:
                    # Already gone. macOS also refuses to signal a group of zombies.
                    pass
            process.wait(REAP)
    finally:
        process.stdout.close()


def execute(spawn, argv, timeout):
    deadline = time.monotonic() + timeout
    process = step('docker-client', partial(
        spawn, list(argv), shell=False, env=dict(ENV), cwd='/', bufsize=0, start_new_session=True,
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL))
    try:
        return step('docker-io', collect, process, deadline)
    finally:
        step('docker-reap', finish, process)


def runner(members, image, *, spawn=subprocess.Popen, timeout=10, public_host=None):
    """Return run(argv) -> stdout. Safe to call from several threads. Only tests replace spawn.

    public_host must be the one given to member_runtime, otherwise its create commands are refused.
    """
    step('person', check_members, members)
    require(type(image) is str and re.fullmatch('sha256:[0-9a-f]{64}', image), 'image')
    require(type(timeout) in (int, float) and 0.1 <= timeout <= 30, 'timeout')
    require(callable(spawn), 'spawn')
    require(spawn is not subprocess.Popen or sys.platform == 'linux', 'linux-required')
    creates = frozenset(create_argv(member['person'], member['uid'], image, shell=shell, public_host=public_host)
                        for member in members for shell in (False, True))
    # Container ID to live, removing, stuck (failed removal, only rm may be retried) or removed.
    states = {}
    # Guards states only, never held while a process runs.
    lock = threading.Lock()

    def create(argv):
        output = execute(spawn, argv, timeout)
        require(re.fullmatch('[0-9a-f]{64}\n?', output), 'container-id')
        cid = output.strip()
        with lock:
            require(cid not in states, 'duplicate-container')
            states[cid] = 'live'
        return output

    def remove(argv, cid):
        result = 'stuck'
        try:
            output = execute(spawn, argv, timeout)
            result = 'removed'
            return output
        finally:
            with lock:
                states[cid] = result

    def run(argv):
        require(type(argv) in (list, tuple), 'docker-command')
        argv = tuple(argv)
        require(argv and all(type(arg) is str for arg in argv), 'docker-command')
        if argv in creates:
            return create(argv)
        cid = argv[-1]
        removal = argv == (DOCKER, 'rm', '-f', cid)
        require(removal or argv in ((DOCKER, 'start', cid), (DOCKER, 'inspect', '-f', '{{.State.Pid}}', cid)),
                'docker-command')
        with lock:
            state = states.get(cid, 'unknown')
            require(state == 'live' or removal and state == 'stuck', 'container-' + state)
            if removal:
                states[cid] = 'removing'
        return remove(argv, cid) if removal else execute(spawn, argv, timeout)

    return run
