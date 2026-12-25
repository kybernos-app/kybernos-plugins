"""Durable SSH key roster of one Business computer. Public keys only, no secret, socket or process here.

The directory already exists: operator-owned, 0700, on the VM disk, never on a member data volume.
  enroll(keys, prepare=...)       prepare empty volumes under the writer lock, then publish the first roster;
  load()                          the same dict, only while the three keys are active;
  holds(person, blob)             True only for the current active key; an unreadable state returns False;
  revoke(person, expected)        safe to repeat, never touches a replacement key;
  replace(person, expected, new)  only after revoke(); a key used once by any member is never accepted again.
Nothing is cached: each call reads one complete snapshot, without a lock. Writers never wait: 'busy' refuses.
After 'storage' a change may or may not be visible. The next writer first makes the visible state durable.
This is not an authorization, and it closes no session: the supervisor still calls Access.revoke().
Failures raise member_linux.Rejected with a fixed code, never the text of the original error.
"""
import fcntl
import json
import os
import stat
from base64 import b64decode, b64encode
from contextlib import ExitStack, contextmanager
from hashlib import sha256
from pathlib import Path
from uuid import UUID

from member_access import check_keys
from member_linux import require
from member_runtime import check_members, step

STATE = 'registry.json'
# Written in full, then renamed. One left by a crash was never published: the next writer removes it.
DRAFT = 'registry.new'
# Per member, current key included. A full history refuses replace(), never revoke().
HISTORY = 64
LIMIT = 32 * 1024
FLAGS = os.O_NOFOLLOW | os.O_CLOEXEC


def check_arguments(computer, workspace, directory, owner):
    require(type(computer) is str and str(UUID(computer)) == computer and UUID(computer).int, 'computer')
    require(type(workspace) is str and str(UUID(workspace)) == workspace and UUID(workspace).int and
            workspace != computer, 'workspace')
    require(isinstance(directory, Path) and directory.is_absolute() and '..' not in directory.parts, 'directory')
    require(type(owner) is int and owner == os.geteuid(), 'owner')


def check_file(meta, owner):
    # No link left is normal: a writer replaced the file after this reader opened it.
    require(stat.S_ISREG(meta.st_mode) and meta.st_uid == owner and meta.st_nlink <= 1 and
            stat.S_IMODE(meta.st_mode) == 0o600, 'unsafe-state')


def seal(body):
    # Detects damage, not forgery: the operator can write anything here.
    return sha256(body).hexdigest().encode() + b'\n' + body


class Registry:
    """Any thread or process may use its own instance: all shared state is on disk."""
    def __init__(self, computer, members, *, workspace, directory=Path('/var/lib/kybernos-business'), owner=0):
        step('arguments', check_arguments, computer, workspace, directory, owner)
        step('person', check_members, members)
        self.computer = computer
        self.workspace = workspace
        self.uids = {member['person']: member['uid'] for member in members}
        require(not {computer, workspace}.intersection(self.uids), 'identity')
        self.directory = directory
        self.owner = owner
        with self._opened():
            pass

    def enroll(self, keys, *, prepare):
        step('keys', check_keys, keys)
        keys = dict(keys)
        require(set(keys) == set(self.uids), 'key-roster')
        with self._exclusive() as directory:
            # Never seed over an old roster or even an unpublished first draft.
            require(not step('storage', os.listdir, directory), 'enrolled')
            step('prepare', prepare)
            people = {person: {'active': True, 'keys': [blob]} for person, blob in keys.items()}
            step('storage', self._write, directory, people)

    def load(self):
        people = self._snapshot()
        require(all(row['active'] for row in people.values()), 'inactive')
        return {person: row['keys'][-1] for person, row in people.items()}

    def holds(self, person, blob):
        if type(person) is not str or person not in self.uids or type(blob) is not bytes:
            return False
        try:
            row = self._snapshot()[person]
        except Exception:
            return False
        return row['active'] and row['keys'][-1] == blob

    def revoke(self, person, expected_blob):
        self._check_person(person)
        require(type(expected_blob) is bytes, 'key')
        with self._exclusive() as directory:
            people = step('state', self._read, directory)
            row = people[person]
            require(expected_blob in row['keys'], 'conflict')
            # Otherwise this key is already retired, and possibly replaced: nothing to change.
            if row['active'] and row['keys'][-1] == expected_blob:
                row['active'] = False
                step('storage', self._write, directory, people)

    def replace(self, person, expected_blob, new_blob):
        self._check_person(person)
        require(type(expected_blob) is bytes and type(new_blob) is bytes, 'key')
        with self._exclusive() as directory:
            people = step('state', self._read, directory)
            row = people[person]
            require(row['keys'][-1] == expected_blob, 'conflict')
            require(not row['active'], 'active')
            require(all(new_blob not in other['keys'] for other in people.values()), 'reused-key')
            require(len(row['keys']) < HISTORY, 'history-full')
            row['keys'].append(new_blob)
            row['active'] = True
            step('key', check_keys, {other: people[other]['keys'][-1] for other in people})
            step('storage', self._write, directory, people)

    def _check_person(self, person):
        require(type(person) is str and person in self.uids, 'person')

    @contextmanager
    def _opened(self):
        with ExitStack() as stack:
            yield step('directory', self._open, stack)

    def _open(self, stack):
        """Walk from the root, so that no component can be a symbolic link."""
        fd = os.open('/', os.O_RDONLY | os.O_DIRECTORY | FLAGS)
        stack.callback(os.close, fd)
        disk = os.fstat(fd).st_dev
        for name in self.directory.parts[1:]:
            meta = os.fstat(fd)
            # In a sticky directory such as /tmp, nobody else can rename an entry of this owner.
            require(meta.st_uid in (0, self.owner) and
                    (not meta.st_mode & 0o022 or meta.st_mode & stat.S_ISVTX), 'unsafe-parent')
            fd = os.open(name, os.O_RDONLY | os.O_DIRECTORY | FLAGS, dir_fd=fd)
            stack.callback(os.close, fd)
        meta = os.fstat(fd)
        require(meta.st_uid == self.owner and stat.S_IMODE(meta.st_mode) == 0o700, 'unsafe-directory')
        # The real guest runs as root. A test directory may be on another disk.
        require(self.owner != 0 or meta.st_dev == disk, 'unsafe-volume')
        return fd

    @contextmanager
    def _exclusive(self):
        with self._opened() as directory:
            # Closing the descriptor releases the lock. Two threads conflict too: each one opens its own.
            step('storage', self._lock, directory)
            yield directory

    def _lock(self, directory):
        try:
            fcntl.flock(directory, fcntl.LOCK_EX | fcntl.LOCK_NB)
            busy = False
        except BlockingIOError:
            busy = True
        require(not busy, 'busy')
        # An earlier writer may have failed between its rename and its sync.
        os.fsync(directory)

    def _snapshot(self):
        with self._opened() as directory:
            return step('state', self._read, directory)

    def _read(self, directory):
        require(STATE in os.listdir(directory), 'not-enrolled')
        with ExitStack() as stack:
            # O_NONBLOCK: a FIFO left under this name must be refused, not waited for.
            fd = os.open(STATE, os.O_RDONLY | os.O_NONBLOCK | FLAGS, dir_fd=directory)
            stack.callback(os.close, fd)
            check_file(os.fstat(fd), self.owner)
            with open(fd, 'rb', closefd=False) as file:
                data = file.read(LIMIT + 1)
        require(len(data) <= LIMIT, 'state')
        return self._decode(data)

    def _write(self, directory, people):
        data = self._encode(people)
        require(len(data) <= LIMIT, 'state')
        if DRAFT in os.listdir(directory):
            check_file(os.stat(DRAFT, dir_fd=directory, follow_symlinks=False), self.owner)
            os.unlink(DRAFT, dir_fd=directory)
        with ExitStack() as stack:
            fd = os.open(DRAFT, os.O_WRONLY | os.O_CREAT | os.O_EXCL | FLAGS, 0o600, dir_fd=directory)
            stack.callback(os.close, fd)
            check_file(os.fstat(fd), self.owner)
            with open(fd, 'wb', closefd=False) as file:
                file.write(data)
            os.fsync(fd)
        os.replace(DRAFT, STATE, src_dir_fd=directory, dst_dir_fd=directory)
        os.fsync(directory)

    def _encode(self, people):
        members = {person: {'uid': self.uids[person], 'active': row['active'],
                            'keys': [b64encode(blob).decode() for blob in row['keys']]}
                   for person, row in people.items()}
        state = {'version': 2, 'computer': self.computer, 'workspace': self.workspace, 'members': members}
        return seal(json.dumps(state, sort_keys=True, separators=(',', ':')).encode())

    def _decode(self, data):
        body = data.partition(b'\n')[2]
        require(seal(body) == data, 'state')
        state = json.loads(body)
        require(state.get('version') == 2 and state.get('workspace') == self.workspace and state['computer'] == self.computer and
                {person: row['uid'] for person, row in state['members'].items()} == self.uids, 'binding')
        people = {}
        for person, row in state['members'].items():
            require(type(row['active']) is bool and type(row['keys']) is list and
                    1 <= len(row['keys']) <= HISTORY, 'state')
            people[person] = {'active': row['active'], 'keys': [b64decode(key) for key in row['keys']]}
        blobs = [blob for row in people.values() for blob in row['keys']]
        require(len(set(blobs)) == len(blobs), 'state')
        check_keys({person: row['keys'][-1] for person, row in people.items()})
        # Refuses anything this version would not have written: extra fields, second encodings.
        require(self._encode(people) == data, 'state')
        return people
