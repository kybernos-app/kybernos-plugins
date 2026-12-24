"""Three private DSH containers on the Linux guest. Not an authorization to open SSH.

The trusted supervisor injects everything that touches the machine:
  run(argv)         one Docker CLI call, returns its stdout, raises on failure, clean client config;
  prepare(members)  both data volumes mounted nodev,nosuid, private directories and profiles in place;
  verify(rows)      waits for readiness, then member_linux.inspect(rows).
Failures raise member_linux.Rejected with a fixed code, never the text of the original error.
"""
import re
import stat
import sys
import threading
import time
from contextlib import ExitStack, contextmanager
from pathlib import Path
from uuid import UUID

import member_linux
from member_linux import Rejected, require, start_time

DOCKER = '/usr/bin/docker'
DSH = '/home/node/.npm-global/bin/dsh'
HOME = '/home/member'
KABY_MIB = 1536
SHELL_MIB = 256
# A Docker bind keeps the nodev,nosuid flags of its source mount: --mount cannot add them.
BIND = 'type=bind,source=/srv/kybernos/data/{0}/members/{1},target=/data/{0},bind-propagation=rprivate'
# DSH prints its sign-in token on stdout, so no log driver. The image's health check probes the absent gate.
LIMITS = ('--pull', 'never', '--restart', 'no', '--log-driver', 'none', '--no-healthcheck',
          '--network', 'none', '--ipc', 'private', '--cap-drop', 'ALL',
          '--security-opt', 'no-new-privileges', '--read-only',
          '--tmpfs', '/tmp:rw,noexec,nosuid,nodev,size=128m,mode=1777')
COMMAND = ('web', '--no-open', '--host', '127.0.0.1', '--port', '3081')
PUBLIC_SUFFIX = '.kim.dev.kybernos.dev'


def step(code, action, *args):
    try:
        return action(*args)
    except Rejected:
        raise
    except Exception:
        pass
    # Raised outside the handler, so that the original error is not kept as context.
    raise Rejected(code)


def check_members(members):
    require(type(members) is list and len(members) == 3, 'member-count')
    for member in members:
        require(type(member) is dict and set(member) == {'person', 'uid'}, 'member')
        person, uid = member['person'], member['uid']
        require(type(uid) is int and 21001 <= uid <= 59999, 'uid')
        require(type(person) is str and str(UUID(person)) == person and UUID(person).int, 'person')
    for key in ('person', 'uid'):
        require(len({member[key] for member in members}) == 3, 'duplicate-' + key)


def check_public_host(public_host):
    """Exactly <computer UUID>.kim.dev.kybernos.dev. None is for local fixtures only."""
    if public_host is None:
        return
    require(type(public_host) is str and len(public_host) == 36 + len(PUBLIC_SUFFIX) and
            public_host.endswith(PUBLIC_SUFFIX), 'public-host')
    name = public_host[:-len(PUBLIC_SUFFIX)]
    computer = step('public-host', UUID, name)
    require(str(computer) == name and computer.int, 'public-host')


def create_argv(person, uid, image, *, shell=False, public_host=None):
    check_public_host(public_host)
    memory = f'{SHELL_MIB if shell else KABY_MIB}m'
    # A shell never receives the public host.
    trusted = () if public_host is None else ('--trusted-host', public_host)
    tail = (('-i', '--entrypoint', '/bin/sh', image, '-i') if shell
            else ('--entrypoint', DSH, image, *COMMAND, *trusted))
    return (DOCKER, 'create', *LIMITS,
            '--cpus', '0.5' if shell else '1', '--memory', memory, '--memory-swap', memory,
            '--pids-limit', '64' if shell else '256',
            '--user', f'{uid}:{uid}',
            # Native modules need an executable cache. Only the private home, not /tmp.
            '--tmpfs', f'{HOME}:rw,exec,nosuid,nodev,size=128m,mode=0700,uid={uid},gid={uid}',
            '--mount', BIND.format('dsh', person), '--mount', BIND.format('work', person),
            '--env', 'HOME=' + HOME, '--env', 'TMPDIR=' + HOME, '--env', 'DSH_HOME=/data/dsh',
            '--env', 'KYBERNOS_WORKSPACE=/data/work',
            '--workdir', '/data/work', *tail)


def launch(stack, member, image, run, *, public_host=None):
    def docker(code, *args):
        return step(code, run, [DOCKER, *args])

    person, uid = member['person'], member['uid']
    cid = step('docker-create', run, list(create_argv(person, uid, image, public_host=public_host)))
    require(type(cid) is str and re.fullmatch('[0-9a-f]{64}', cid.strip()), 'container-id')
    cid = cid.strip()
    # Registered before the start. Only this ID is ever removed, never a name or a label.
    stack.callback(docker, 'docker-remove', 'rm', '-f', cid)
    docker('docker-start', 'start', cid)
    pid = docker('docker-inspect', 'inspect', '-f', '{{.State.Pid}}', cid)
    require(type(pid) is str and re.fullmatch('[1-9][0-9]{0,9}', pid.strip()), 'container-pid')
    pid = int(pid)
    row = dict(person=person, uid=uid, pid=pid, start=step('start-time', start_time, Path('/proc') / str(pid)))
    return row, cid


def prepared(members):
    """Only accept pre-seeded, operator-owned mount trees. Never fix ownership at boot."""
    require(sys.platform == 'linux', 'linux-required')
    table = Path('/proc/self/mountinfo').read_text()
    devices = member_linux.volumes(table)
    mounts = member_linux.mounts(table)
    seen = set()
    for target in devices:
        root = Path('/srv/kybernos' + target)
        flags = mounts[str(root)][2]
        require({'nodev', 'nosuid', 'rw'} <= flags, 'unsafe-volume')
        parent = root / 'members'
        for path in (*reversed(parent.parents), parent):
            meta = path.lstat()
            require(stat.S_ISDIR(meta.st_mode) and meta.st_uid == 0 and not meta.st_mode & 0o022,
                    'unsafe-parent')
        require(not any(p.startswith(str(root) + '/') for p in mounts), 'nested-mount')
        for member in members:
            path = parent / member['person']
            identity = member_linux.check_directory(path, member['uid'])
            require(identity not in seen, 'duplicate-directory')
            seen.add(identity)
            if target == '/data/dsh':
                for profile in (path / 'profiles', path / 'profiles/web'):
                    meta = profile.lstat()
                    require(stat.S_ISDIR(meta.st_mode) and meta.st_uid == member['uid'], 'missing-profile')


def ready(rows):
    """Retry only startup transients. An isolation mismatch is never a readiness delay."""
    deadline = time.monotonic() + 45
    while True:
        try:
            member_linux.inspect(rows)
            return
        except Rejected as error:
            if str(error) not in ('listener-count', 'unexpected-runtime'):
                raise
        require(time.monotonic() < deadline, 'startup-timeout')
        time.sleep(0.25)


@contextmanager
def _containers(members, image, *, run, prepare, verify, public_host=None):
    step('person', check_members, members)
    require(type(image) is str and re.fullmatch('sha256:[0-9a-f]{64}', image), 'image')
    check_public_host(public_host)
    members = [dict(member) for member in members]
    step('prepare', prepare, [dict(member) for member in members])
    # ExitStack removes in reverse order and goes on when one removal fails, then raises.
    with ExitStack() as stack:
        launched = [launch(stack, member, image, run, public_host=public_host) for member in members]
        rows = [row for row, _ in launched]
        require(len({cid for _, cid in launched}) == 3, 'duplicate-container')
        step('runtime-identity', member_linux.roster, rows)
        step('verify', verify, rows)
        yield launched


@contextmanager
def running(members, image, *, run, prepare=prepared, verify=ready, public_host=None):
    with _containers(members, image, run=run, prepare=prepare, verify=verify, public_host=public_host) as launched:
        rows = [row for row, _ in launched]
        yield rows


@contextmanager
def private_shells(members, image, keys, allowed, *, run, bridge=None, prepare=prepared, verify=ready,
                   public_host=None):
    with _private(members, image, keys, allowed, run=run, bridge=bridge, prepare=prepare, verify=verify,
                  public_host=public_host) as result:
        yield result[:2]


@contextmanager
def private_team(members, image, keys, allowed, directory, *, run, bridge=None, prepare=prepared, verify=ready, dial=None,
                 public_host=None):
    """One verified roster for SSH and Gate. Pass paths[person] to Gate as socketPath.

    The supervisor must call access.recheck() even when no SSH client is connected.
    """
    from member_relay import linux_dial, relays
    with _private(members, image, keys, allowed, run=run, bridge=bridge, prepare=prepare, verify=verify,
                  public_host=public_host) as result:
        access, attach, rows = result
        with relays(rows, directory, verify=verify, dial=linux_dial if dial is None else dial) as (paths, revoke):
            access.cut_route = revoke
            access.recheck()
            require(len(access.keys) == 3, 'unauthorized-roster')
            yield access, attach, paths


@contextmanager
def _private(members, image, keys, allowed, *, run, bridge, prepare, verify, public_host=None):
    """One disposable PID namespace per member shell, never docker exec into Kaby.

    Removing this container also stops detached children without stopping the member's
    Kaby. The caller drives access.recheck() and joins connection threads before exit.
    """
    from member_access import Access
    if bridge is None:
        from member_bridge import bridge
    step('person', check_members, members)
    require(type(keys) is dict and set(keys) == {m['person'] for m in members}, 'key-roster')
    access = Access(keys, allowed)
    keys = dict(keys)
    with _containers(members, image, run=run, prepare=prepare, verify=verify, public_host=public_host) as launched:
        bindings = {r['person']: (r, cid) for r, cid in launched}
        slots = {p: threading.Lock() for p in bindings}
        protected = {cid for _, cid in launched}
        registry = threading.Lock()
        pending = {}

        def start(person, channel):
            row, cid = bindings[person]
            uid = row['uid']
            pid = step('docker-inspect', run, [DOCKER, 'inspect', '-f', '{{.State.Pid}}', cid])
            require(type(pid) is str and pid.strip() == str(row['pid']), 'changed-container')
            step('verify', verify, [dict(r) for r, _ in launched])
            slot = slots[person]
            require(slot.acquire(False), 'shell-busy')
            shell_id = client = None

            def stop():
                nonlocal shell_id, client
                try:
                    if client is not None:
                        client()
                        client = None
                finally:
                    if shell_id is not None:
                        step('shell-remove', run, [DOCKER, 'rm', '-f', shell_id])
                        with registry:
                            pending.pop(shell_id)
                        shell_id = None
                slot.release()

            def authorized():
                require(not channel.closed and access.permits(person) and access.holds(person, keys[person]),
                        'revoked')

            try:
                authorized()
                argv = create_argv(person, uid, image, shell=True)
                raw = step('shell-create', run, list(argv))
                require(type(raw) is str and re.fullmatch('[0-9a-f]{64}', raw.strip()) and
                        raw.strip() not in protected, 'shell-id')
                with registry:
                    require(raw.strip() not in pending, 'shell-id')
                    shell_id = raw.strip()
                    pending[shell_id] = stop
                authorized()
                callback = step('bridge', bridge, shell_id, channel)
                require(callable(callback), 'bridge-stop')
                client = callback
                return stop
            except BaseException:
                stop()
                raise

        def attach(transport, policy, channel):
            return access.attach(transport, policy, channel, start)

        def retry_pending():
            # Also covers a failed removal before start() could return its callback.
            with ExitStack() as retries:
                for stop in list(pending.values()):
                    retries.callback(stop)

        with ExitStack() as sessions:
            sessions.callback(retry_pending)
            for person in bindings:
                sessions.callback(access.revoke, person)
            yield access, attach, [dict(row) for row, _ in launched]
