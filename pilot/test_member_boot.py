"""No system services, Docker or privilege changes. Real advisory locks on temporary files."""
import os
import stat
import tempfile
import unittest
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import member_boot as boot
import member_seed as seed
import member_supervisor as supervisor
from member_linux import Rejected

MASKED = 'SubState=dead\nLoadState=masked\nActiveState=inactive\n'
UNITS = ('kybernos-computer.service', 'kybernos-apps.service')


class Boot(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.owner = os.getuid()
        self.file = self.root / 'kybernos-business.lock'
        self.members = [dict(person=str(uuid4()), uid=21001+i) for i in range(3)]

    def lock(self):
        return boot._locked(self.root, self.owner)

    def busy(self):
        with self.assertRaises(Rejected), self.lock():
            self.fail('unexpected second admission')

    def test_contention_and_recovery(self):
        with self.assertRaisesRegex(RuntimeError, 'body'):
            with self.lock():
                inode = self.file.stat().st_ino
                self.assertEqual(stat.S_IMODE(self.file.stat().st_mode), 0o600)
                self.busy()
                raise RuntimeError('body')
        with self.lock():
            self.assertEqual(inode, self.file.stat().st_ino)

    def test_symlink(self):
        other = self.root / 'other'
        other.write_text('leave intact')
        self.file.symlink_to(other)
        self.busy()
        self.assertEqual(other.read_text(), 'leave intact')

    def test_hardlink(self):
        self.file.touch(mode=0o600)
        os.link(self.file, self.root / 'alias')
        self.busy()

    def test_unsafe_parent(self):
        self.root.chmod(0o770)
        self.busy()
        self.assertFalse(self.file.exists())

    def check(self, replies):
        seen = []
        def run(argv):
            if argv[0] == '/usr/bin/systemctl':
                self.assertIn('show', argv)
                unit, = [name for name in UNITS if name in argv]
            else:
                self.assertEqual(tuple(argv), ('/usr/bin/docker', 'ps', '--all', '--quiet'))
                unit = 'docker'
            seen.append(unit)
            return replies.get(unit, '' if unit == 'docker' else MASKED)
        boot._check(run)
        self.assertCountEqual(seen, (*UNITS, 'docker'))

    def test_read_only_checks(self):
        self.check({})
        for unit in UNITS:
            for reply in ('', MASKED.replace('masked', 'loaded'), MASKED.replace('inactive', 'active'),
                          MASKED.replace('dead', 'running'), MASKED+'ActiveState=inactive\n'):
                with self.subTest(unit=unit, reply=reply), self.assertRaises(Rejected):
                    self.check({unit: reply})
        with self.assertRaises(Rejected):
            self.check({'docker': 'deadbeef1234\n'})

    def test_real_admission_blocks_seed_and_launch_on_stale_container(self):
        # Substitute only the lock location and the read-only command transport.
        locked = boot._locked
        def redirected(path, uid):
            self.assertEqual((path, uid), ('/run', 0))
            return locked(self.root, self.owner)
        seen = []
        def execute(spawn, argv, timeout):
            self.assertEqual(timeout, 5)
            with self.assertRaisesRegex(Rejected, '^guest-busy$'), locked(self.root, self.owner):
                self.fail('checks outside lock')
            seen.append(argv[-1])
            return MASKED if argv[0] == '/usr/bin/systemctl' else 'old-container\n'
        with patch('sys.platform', 'linux'), patch('os.geteuid', return_value=0), \
             patch.object(boot, '_locked', redirected), patch('member_docker.execute', execute), \
             patch.object(seed, '_seed_volumes') as write, patch('member_docker.runner') as runner:
            with self.assertRaisesRegex(Rejected, '^container-present$'):
                seed.seed(self.members)
            with self.assertRaisesRegex(Rejected, '^container-present$'), \
                 supervisor.linux_team(self.members, None, {}, None, self.root, gate=None, sessions={},
                                       public_host=self.members[0]['person'] + '.kim.dev.kybernos.dev'):
                self.fail('unexpected launch')
            write.assert_not_called()
            runner.assert_not_called()
        self.assertEqual(seen, [*UNITS, '--quiet'] * 2)

    def test_lock_mode_is_not_repaired(self):
        self.file.touch()
        self.file.chmod(0o644)
        self.busy()
        self.assertEqual(stat.S_IMODE(self.file.stat().st_mode), 0o644)

    def test_seed_and_runtime_hold_same_lock_through_cleanup(self):
        events = []
        @contextmanager
        def running(*args, **kwargs):
            self.busy()
            events.append('start')
            try:
                yield 'team'
            finally:
                self.busy()
                events.append('cleanup')
        def observe(members):
            self.busy()
            events.append('prepare')
        with patch('sys.platform', 'linux'), patch('os.geteuid', return_value=0), \
             patch.object(seed, 'exclusive_guest', self.lock), patch.object(supervisor, 'exclusive_guest', self.lock), \
             patch.object(seed, '_seed_volumes', observe), patch.object(seed, 'prepared', observe), \
             patch.object(supervisor, 'supervise', running), patch('member_docker.runner', return_value=None):
            seed.seed(self.members)
            with supervisor.linux_team(self.members, None, {}, None, self.root, gate=None, sessions={},
                                       public_host=self.members[0]['person'] + '.kim.dev.kybernos.dev') as team:
                self.assertEqual(team, 'team')
                with self.assertRaises(Rejected):
                    seed.seed(self.members)
            self.assertEqual(events, ['prepare', 'prepare', 'start', 'cleanup'])
            with self.lock():
                pass
