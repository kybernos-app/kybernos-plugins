"""Disposable public keys and an operator directory, never a member's profile."""
import os
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import paramiko as ssh
from member_linux import Rejected
from member_registry import Registry, STATE


def public():
    return ssh.ECDSAKey.generate().asbytes()


class Enrollment(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name).resolve() / 'registry'
        self.path.mkdir(mode=0o700)
        self.computer = str(uuid4())
        self.members = [dict(person=str(uuid4()), uid=21001+i) for i in range(3)]
        self.keys = {row['person']: public() for row in self.members}
        self.a, self.b, self.c = self.keys

    def open(self, **kw):
        return Registry(kw.get('computer', self.computer), kw.get('members', self.members),
                        directory=kw.get('directory', self.path), owner=os.geteuid())

    def test_missing_duplicate_wrong_machine_and_reassigned_uid(self):
        with self.assertRaises(Rejected):
            self.open().load()
        for bad in (b'not a public key', self.keys[self.a]+b'!', self.keys[self.b]):
            with self.assertRaises(Rejected):
                self.open().enroll({**self.keys, self.a: bad})
        self.open().enroll(self.keys)
        with self.assertRaises(Rejected):
            self.open().enroll(self.keys)
        with self.assertRaises(Rejected):
            self.open(computer=str(uuid4())).load()
        with self.assertRaises(Rejected):
            self.open(members=[dict(self.members[0], uid=31001), *self.members[1:]]).load()
        self.assertEqual(self.open(members=self.members[::-1]).load(), self.keys)

    def test_revoke_rotate_and_stale_request(self):
        old, fresh = self.keys[self.a], public()
        self.open().enroll(self.keys)
        with self.assertRaises(Rejected):
            self.open().replace(self.a, old, fresh)
        self.open().revoke(self.a, old)
        self.open().revoke(self.a, old)
        with self.assertRaises(Rejected):
            self.open().load()
        self.assertFalse(self.open().holds(self.a, old))
        self.assertTrue(self.open().holds(self.b, self.keys[self.b]))
        self.open().replace(self.a, old, fresh)
        self.open().revoke(self.a, old)  # late replay is a no-op, not a revocation of the new key
        self.assertEqual(self.open().load(), {**self.keys, self.a: fresh})
        self.open().revoke(self.b, self.keys[self.b])
        with self.assertRaises(Rejected):
            self.open().replace(self.b, self.keys[self.b], old)

    def test_competing_replacements_cannot_both_win(self):
        self.open().enroll(self.keys)
        self.open().revoke(self.a, self.keys[self.a])
        barrier = threading.Barrier(2, timeout=3)
        def attempt(key):
            reg = self.open()
            barrier.wait()
            try:
                reg.replace(self.a, self.keys[self.a], key)
                return key
            except Rejected:
                return None
        with ThreadPoolExecutor(max_workers=2) as pool:
            winners = [k for k in pool.map(attempt, [public(), public()]) if k]
        self.assertEqual(winners, [self.open().load()[self.a]])

    def test_unsafe_operator_directory(self):
        self.open().enroll(self.keys)
        alias = self.path.parent / 'alias'
        alias.symlink_to(self.path, target_is_directory=True)
        with self.assertRaises(Rejected):
            self.open(directory=alias).load()
        self.path.chmod(0o750)
        with self.assertRaises(Rejected):
            self.open().load()

    def test_interrupted_replacement_never_reactivates_old_key(self):
        self.open().enroll(self.keys)
        old, fresh = self.keys[self.a], public()
        self.open().revoke(self.a, old)
        with patch('member_registry.os.replace', side_effect=OSError('private detail')):
            with self.assertRaisesRegex(Rejected, '^storage$'):
                self.open().replace(self.a, old, fresh)
        for key in (old, fresh):
            self.assertFalse(self.open().holds(self.a, key))
        self.open().replace(self.a, old, fresh)
        self.assertTrue(self.open().holds(self.a, fresh))

    def test_bad_snapshot_is_never_replaced_by_enrollment(self):
        self.open().enroll(self.keys)
        path = self.path / STATE
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        path.chmod(0o644)
        self.assertFalse(self.open().holds(self.a, self.keys[self.a]))
        path.chmod(0o600)
        path.write_bytes(b'partial')
        with self.assertRaises(Rejected):
            self.open().load()
        with self.assertRaises(Rejected):
            self.open().enroll(self.keys)
        self.assertEqual(path.read_bytes(), b'partial')
