"""Exercise the fresh-directory operation without mounts, privileges or ownership changes."""
import os
import stat
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import member_seed
from member_linux import Rejected


class Seed(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.members = [dict(person=str(uuid4()), uid=21001+i) for i in range(3)]
        self.roots = [self.base / name for name in ('dsh', 'work')]
        self.fds = []
        for path in self.roots:
            path.mkdir(mode=0o700)
            fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
            self.addCleanup(os.close, fd)
            self.fds.append(fd)
        self.changes = []

    def assign(self, fd, uid, gid):
        meta = os.fstat(fd)
        self.changes.append((meta.st_ino, uid, gid))

    def run_seed(self, assign=None):
        member_seed._seed(self.members, *self.fds, owner=os.getuid(), assign=assign or self.assign)

    def test_exact_private_layout_and_replay(self):
        self.run_seed()
        expected = set()
        for root in self.roots:
            parent = root / 'members'
            self.assertEqual(list(root.iterdir()), [parent])
            self.assertEqual(stat.S_IMODE(parent.stat().st_mode), 0o700)
            self.assertEqual({p.name for p in parent.iterdir()}, {m['person'] for m in self.members})
            for m in self.members:
                leaf = parent / m['person']
                paths = [leaf]
                if root == self.roots[0]:
                    paths.extend([leaf/'profiles', leaf/'profiles/web'])
                self.assertEqual(set(leaf.rglob('*')), set(paths[1:]))
                positions = []
                for path in paths:
                    meta = path.lstat()
                    self.assertTrue(stat.S_ISDIR(meta.st_mode))
                    self.assertEqual(stat.S_IMODE(meta.st_mode), 0o700)
                    change = (meta.st_ino, m['uid'], m['uid'])
                    positions.append(self.changes.index(change))
                    expected.add(change)
                self.assertEqual(positions, sorted(positions, reverse=True))
        self.assertCountEqual(self.changes, expected)
        note = self.roots[1] / 'members' / self.members[0]['person'] / 'note'
        note.write_text('retained')
        with self.assertRaises(Rejected):
            self.run_seed()
        self.assertEqual(note.read_text(), 'retained')
        self.assertEqual(len(self.changes), 12)

    def test_preexisting_second_tree_stops_before_first_write(self):
        target = self.base / 'other'
        target.mkdir()
        (self.roots[1] / 'members').symlink_to(target, target_is_directory=True)
        with self.assertRaises(Rejected):
            self.run_seed()
        self.assertFalse(list(self.roots[0].iterdir()))
        self.assertFalse(list(target.iterdir()))
        self.assertFalse(self.changes)

    def test_same_root_twice(self):
        with self.assertRaises(Rejected):
            member_seed._seed(self.members, self.fds[0], self.fds[0], owner=os.getuid(), assign=self.assign)
        self.assertFalse(list(self.roots[0].iterdir()))

    def test_unsafe_parent(self):
        self.roots[1].chmod(0o770)
        with self.assertRaises(Rejected):
            self.run_seed()
        self.assertFalse(list(self.roots[0].iterdir()))

    def test_repeated_uid_before_creation(self):
        self.members[1]['uid'] = self.members[0]['uid']
        with self.assertRaises(Rejected):
            self.run_seed()
        self.assertFalse(any(list(p.iterdir()) for p in self.roots))

    def test_interruption_never_reassigns(self):
        def stop(fd, uid, gid):
            self.assign(fd, uid, gid)
            if len(self.changes) == 2:
                raise OSError('private diagnostic')
        with self.assertRaises(Rejected) as reason:
            self.run_seed(stop)
        self.assertNotIn('private diagnostic', str(reason.exception))
        with self.assertRaises(Rejected):
            self.run_seed()
        self.assertEqual(len(self.changes), 2)

    def test_guest_preflight_before_open(self):
        table = ('1 0 8:1 / / rw - ext4 root rw\n'
                 '2 1 0:52 / /srv/kybernos/data/dsh rw,nodev,nosuid - virtiofs dsh rw\n'
                 '3 1 0:53 / /srv/kybernos/data/work rw,nodev,nosuid - virtiofs work rw')
        safe = SimpleNamespace(st_mode=stat.S_IFDIR | 0o755, st_uid=0)
        with patch.object(Path, 'read_text') as read, patch.object(Path, 'lstat', return_value=safe) as meta:
            read.return_value = table
            self.assertEqual(member_seed._volumes(), {
                'dsh': (Path('/srv/kybernos/data/dsh'), '0:52'),
                'work': (Path('/srv/kybernos/data/work'), '0:53'),
            })
            for bad in (table.replace('nodev,', ''), table.replace('0:53', '0:52'),
                        table.replace('virtiofs work', 'virtiofs dsh'),
                        table+'\n4 3 8:9 / /srv/kybernos/data/work/nested rw - ext4 other rw'):
                read.return_value = bad
                with self.assertRaises(Rejected):
                    member_seed._volumes()
            read.return_value = table
            meta.return_value = SimpleNamespace(st_mode=stat.S_IFLNK | 0o700, st_uid=0)
            with self.assertRaises(Rejected):
                member_seed._volumes()

    def test_not_a_guest(self):
        with patch('sys.platform', 'darwin'), patch.object(member_seed, '_seed') as create:
            with self.assertRaises(Rejected):
                member_seed.seed(self.members)
            create.assert_not_called()
