"""Exclusive use of the offline Linux guest, for seeding or for starting the private team.

exclusive_guest() checks under lock that both stock services are masked and stopped and that
no container exists, running or not. It keeps the lock through teardown. It never stops or cleans
anything. The lock file stays in place: removing it would let two holders lock two files.
Failures raise member_linux.Rejected with a fixed code. Exceptions of the body are left as they are.
A failed systemctl call also carries a docker-* code, since both use member_docker.execute.
"""
import fcntl
import os
import stat
import subprocess
import sys
from contextlib import ExitStack, contextmanager

import member_docker
from member_linux import require
from member_runtime import DOCKER, step

SYSTEMCTL = '/usr/bin/systemctl'
SERVICES = ('kybernos-computer.service', 'kybernos-apps.service')
OFFLINE = ['ActiveState=inactive', 'LoadState=masked', 'SubState=dead']
LOCK = 'kybernos-business.lock'


@contextmanager
def exclusive_guest():
    require(sys.platform == 'linux', 'linux-required')
    require(os.geteuid() == 0, 'root-required')
    with _locked('/run', 0):
        _check(lambda argv: member_docker.execute(subprocess.Popen, argv, 5))
        yield


@contextmanager
def _locked(directory, owner):
    with ExitStack() as stack:
        step('lock-file', _acquire, stack, directory, owner)
        # Closing the descriptor releases the lock. Python never passes it to a child program.
        yield


def _acquire(stack, directory, owner):
    parent = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
    stack.callback(os.close, parent)
    meta = os.fstat(parent)
    require(stat.S_ISDIR(meta.st_mode) and meta.st_uid == owner and not meta.st_mode & 0o022,
            'unsafe-parent')
    # O_NONBLOCK: a FIFO left under this name must be refused, not waited for.
    fd = os.open(LOCK, os.O_RDONLY | os.O_CREAT | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC,
                 0o600, dir_fd=parent)
    stack.callback(os.close, fd)
    # An existing file with another owner or mode is refused, never fixed.
    _check_file(os.fstat(fd), owner)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        busy = False
    except BlockingIOError:
        busy = True
    require(not busy, 'guest-busy')
    # The locked file must still be the one that the next caller would open.
    meta, current = os.fstat(fd), os.stat(LOCK, dir_fd=parent, follow_symlinks=False)
    _check_file(meta, owner)
    require((meta.st_dev, meta.st_ino) == (current.st_dev, current.st_ino), 'changed-lock')


def _check_file(meta, owner):
    require(stat.S_ISREG(meta.st_mode) and meta.st_uid == owner and meta.st_nlink == 1 and
            stat.S_IMODE(meta.st_mode) == 0o600, 'unsafe-lock')


def _check(run):
    """Services first: once masked and stopped, they cannot add a container after the listing."""
    for service in SERVICES:
        output = step('service-state', run,
                      (SYSTEMCTL, 'show', '--property=LoadState,ActiveState,SubState', service))
        # systemctl chooses the order of the lines. Anything missing, repeated or extra is refused.
        require(type(output) is str and sorted(output.splitlines()) == OFFLINE, 'service-not-offline')
    output = step('container-list', run, (DOCKER, 'ps', '--all', '--quiet'))
    require(type(output) is str and output == '', 'container-present')
