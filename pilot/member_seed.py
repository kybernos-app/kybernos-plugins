"""First seeding of the two empty member volumes. An explicit root operation, never part of boot.

Run commission once on the offline Linux guest, before any member container exists.
It creates empty directories only: no file, no secret. Existing data is never chowned and
nothing is ever removed, even after a failure: a partial seed is refused on replay and
left to the operator. Failures raise member_linux.Rejected with a fixed code.
"""
import os
import stat
import sys
from contextlib import ExitStack
from pathlib import Path

import member_linux
from member_boot import exclusive_guest
from member_linux import require
from member_registry import Registry
from member_roster import decode
from member_runtime import check_members, prepared, step

FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW


def commission(data, computer, workspace):
    """Explicit offline enrollment. The two expected identities come from trusted inventory."""
    members, keys = decode(data, computer, workspace)
    with exclusive_guest():
        registry = Registry(computer, members, workspace=workspace)

        registry.enroll(keys, prepare=lambda: _prepare(members))
        require(registry.load() == keys, 'enrollment')


def seed(members):
    step('person', check_members, members)
    members = [dict(member) for member in members]
    require(sys.platform == 'linux', 'linux-required')
    require(os.geteuid() == 0, 'root-required')
    with exclusive_guest():
        _prepare(members)


def _prepare(members):
    step('seed', _seed_volumes, members)
    step('prepare', prepared, members)


def _seed_volumes(members):
    devices = step('unsafe-volume', _volumes)
    with ExitStack() as stack:
        fds = [step('open-volume', _open_volume, stack, *devices[name]) for name in ('dsh', 'work')]
        _seed(members, *fds)


def _volumes():
    """Same mount and parent rules as member_runtime.prepared, before members/ exists."""
    table = Path('/proc/self/mountinfo').read_text()
    devices = member_linux.volumes(table)
    mounts = member_linux.mounts(table)
    result = {}
    for target, (dev, _, _) in devices.items():
        root = Path('/srv/kybernos' + target)
        require({'nodev', 'nosuid', 'rw'} <= mounts[str(root)][2], 'unsafe-volume')
        for path in (*reversed(root.parents), root):
            meta = path.lstat()
            require(stat.S_ISDIR(meta.st_mode) and meta.st_uid == 0 and not meta.st_mode & 0o022,
                    'unsafe-parent')
        require(not any(p.startswith(str(root) + '/') for p in mounts), 'nested-mount')
        result[root.name] = (root, dev)
    return result


def _open_volume(stack, root, dev):
    fd = os.open(root, FLAGS)
    stack.callback(os.close, fd)
    # The descriptor must be on the mounted volume, not on the directory underneath.
    device = os.fstat(fd).st_dev
    require(f'{os.major(device)}:{os.minor(device)}' == dev, 'changed-volume')
    return fd


def _seed(members, dsh_fd, work_fd, *, owner=0, assign=os.fchown):
    """Descriptors of both volume roots. The caller keeps and closes them."""
    step('person', check_members, members)
    members = [dict(member) for member in members]
    step('unsafe-volume', _check_empty, (dsh_fd, work_fd), owner)
    step('seed-write', _write, members, dsh_fd, work_fd, owner, assign)


def _check_empty(fds, owner):
    identities = set()
    for fd in fds:
        meta = os.fstat(fd)
        require(stat.S_ISDIR(meta.st_mode) and meta.st_uid == owner and not meta.st_mode & 0o022,
                'unsafe-volume')
        identities.add((meta.st_dev, meta.st_ino))
    require(len(identities) == 2, 'duplicate-directory')
    # Both are checked before the first write. This also refuses any replay.
    require(not any(os.listdir(fd) for fd in fds), 'volume-not-empty')


def _write(members, dsh_fd, work_fd, owner, assign):
    with ExitStack() as stack:
        fresh = []
        for volume, profiles in ((dsh_fd, ('profiles', 'web')), (work_fd, ())):
            # members/ itself stays with the operator.
            parent = _make(stack, volume, 'members', owner)
            for member in members:
                fd = parent
                for name in (member['person'], *profiles):
                    fd = _make(stack, fd, name, owner)
                    fresh.append((fd, member['uid']))
        # Children before parents: no member owns a path that still leads to operator directories.
        for fd, uid in reversed(fresh):
            assign(fd, uid, uid)


def _make(stack, parent, name, owner):
    # mkdir fails on any existing entry, so everything opened below is new.
    os.mkdir(name, 0o700, dir_fd=parent)
    fd = os.open(name, FLAGS, dir_fd=parent)
    stack.callback(os.close, fd)
    meta = os.fstat(fd)
    require(meta.st_uid == owner and meta.st_dev == os.fstat(parent).st_dev and not os.listdir(fd),
            'fresh-directory')
    # The umask or an inherited setgid bit may have changed the requested mode.
    os.fchmod(fd, 0o700)
    return fd
