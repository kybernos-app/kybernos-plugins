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
import time
from contextlib import ExitStack, contextmanager
from pathlib import Path
from uuid import UUID

import member_linux
from member_linux import Rejected, require, start_time

DOCKER = '/usr/bin/docker'
DSH = '/home/node/.npm-global/bin/dsh'
HOME = '/home/member'
# A Docker bind keeps the nodev,nosuid flags of its source mount: --mount cannot add them.
BIND = 'type=bind,source=/srv/kybernos/data/{0}/members/{1},target=/data/{0},bind-propagation=rprivate'
# DSH prints its sign-in token on stdout, so no log driver. The image's health check probes the absent gate.
LIMITS = ('--pull', 'never', '--restart', 'no', '--log-driver', 'none', '--no-healthcheck',
          '--network', 'none', '--ipc', 'private', '--cap-drop', 'ALL',
          '--security-opt', 'no-new-privileges', '--read-only',
          '--cpus', '1', '--memory', '1536m', '--memory-swap', '1536m', '--pids-limit', '256',
          '--tmpfs', '/tmp:rw,noexec,nosuid,nodev,size=128m,mode=1777')
COMMAND = ('web', '--no-open', '--host', '127.0.0.1', '--port', '3081')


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


def create_argv(person, uid, image):
    return (DOCKER, 'create', *LIMITS,
            '--user', f'{uid}:{uid}',
            # Native modules need an executable cache. Only the private home, not /tmp.
            '--tmpfs', f'{HOME}:rw,exec,nosuid,nodev,size=128m,mode=0700,uid={uid},gid={uid}',
            '--mount', BIND.format('dsh', person), '--mount', BIND.format('work', person),
            '--env', 'HOME=' + HOME, '--env', 'TMPDIR=' + HOME, '--env', 'DSH_HOME=/data/dsh',
            '--env', 'KYBERNOS_WORKSPACE=/data/work',
            '--workdir', '/data/work', '--entrypoint', DSH, image, *COMMAND)


def launch(stack, member, image, run):
    def docker(code, *args):
        return step(code, run, [DOCKER, *args])

    person, uid = member['person'], member['uid']
    cid = step('docker-create', run, list(create_argv(person, uid, image)))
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
def _containers(members, image, *, run, prepare, verify):
    step('person', check_members, members)
    require(type(image) is str and re.fullmatch('sha256:[0-9a-f]{64}', image), 'image')
    members = [dict(member) for member in members]
    step('prepare', prepare, [dict(member) for member in members])
    # ExitStack removes in reverse order and goes on when one removal fails, then raises.
    with ExitStack() as stack:
        launched = [launch(stack, member, image, run) for member in members]
        rows = [row for row, _ in launched]
        require(len({cid for _, cid in launched}) == 3, 'duplicate-container')
        step('runtime-identity', member_linux.roster, rows)
        step('verify', verify, rows)
        yield launched


@contextmanager
def running(members, image, *, run, prepare=prepared, verify=ready):
    with _containers(members, image, run=run, prepare=prepare, verify=verify) as launched:
        rows = [row for row, _ in launched]
        yield rows


@contextmanager
def private_shells(members, image, keys, allowed, *, run, bridge, prepare=prepared, verify=ready):
    """The trusted bridge starts a fixed container process, returning its termination callback.

    No host command supplied by SSH is accepted. The bridge must terminate the in-container
    process tree, not merely disconnect the Docker client. The caller drives access.recheck().
    """
    from member_access import Access
    step('person', check_members, members)
    require(type(keys) is dict and set(keys) == {m['person'] for m in members}, 'key-roster')
    access = Access(keys, allowed)
    with _containers(members, image, run=run, prepare=prepare, verify=verify) as launched:
        bindings = {r['person']: (r, cid) for r, cid in launched}

        def start(person, channel):
            row, cid = bindings[person]
            uid = row['uid']
            pid = step('docker-inspect', run, [DOCKER, 'inspect', '-f', '{{.State.Pid}}', cid])
            require(type(pid) is str and pid.strip() == str(row['pid']), 'changed-container')
            step('verify', verify, [dict(r) for r, _ in launched])
            argv = [DOCKER, 'exec', '-i', '--user', f'{uid}:{uid}', '--workdir', '/data/work',
                    cid, '/bin/sh', '-i']
            return step('bridge', bridge, argv, channel)

        def attach(transport, policy, channel):
            return access.attach(transport, policy, channel, start)

        with ExitStack() as sessions:
            for person in bindings:
                sessions.callback(access.revoke, person)
            yield access, attach
