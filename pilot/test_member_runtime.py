"""Exercise the Linux supervisor without Docker, system identities or sockets."""
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import member_linux
import member_runtime as runtime

IMAGE = 'sha256:' + 'a' * 64
IDS = [str(n) * 64 for n in (1, 2, 3)]


class Supervisor(unittest.TestCase):
    def setUp(self):
        self.members = [dict(person=str(uuid4()), uid=21001+i) for i in range(3)]
        self.calls = []
        self.failures = set()
        self.created = []
        self.removed = []
        self.ready = []
        self.prepared = []
        self.pid = 100
        proc = patch.object(runtime, 'start_time', lambda p: int(p.name) + 10)
        proc.start()
        self.addCleanup(proc.stop)

    def docker(self, argv):
        self.assertEqual(argv[0], '/usr/bin/docker')
        op = argv[1]
        self.calls.append(argv)
        if op == 'rm':
            self.removed.append(argv[-1])
        if (op, argv[-1]) in self.failures:
            raise RuntimeError('sensitive fixture output')
        if op == 'create':
            self.assertEqual(self.prepared, [self.members])
            self.created.append(argv)
            return IDS[len(self.created)-1] + '\n'
        if op == 'inspect':
            self.pid += 1
            return str(self.pid) + '\n'
        self.assertIn(op, ('start', 'rm'))
        return argv[-1] + '\n'

    def launch(self, members=None, image=IMAGE, **extra):
        opts = dict(run=self.docker, prepare=self.prepared.append, verify=self.ready.append)
        opts.update(extra)
        return runtime.running(self.members if members is None else members, image, **opts)

    def test_isolated_kaby(self):
        with self.launch() as rows:
            member_linux.roster(rows)
            self.assertEqual(self.ready, [rows])
            self.assertEqual(self.removed, [])
            self.assertEqual(len(self.created), 3)
            for i, (row, argv) in enumerate(zip(rows, self.created)):
                self.assertEqual(row, dict(self.members[i], pid=101+i, start=111+i))
                args = ' '.join(argv).replace('=', ' ')
                uid = row['uid']
                for required in ('--network none', '--cap-drop ALL', '--read-only', '--pull never',
                                 '--log-driver none', '--no-healthcheck', 'TMPDIR /home/member',
                                 '/tmp:rw,noexec,nosuid,nodev', '/home/member:rw,exec,nosuid,nodev',
                                 '--security-opt no-new-privileges', '--pids-limit ', '--cpus ', '--memory ',
                                 f'--user {uid}:{uid}', 'DSH_HOME /data/dsh', '--workdir /data/work',
                                 '--entrypoint /home/node/.npm-global/bin/dsh',
                                 IMAGE+' web --no-open --host 127.0.0.1 --port 3081'):
                    self.assertIn(required, args)
                for bad in ('--privileged', '--cap-add', '--publish', '--init', '--env-file', '--volume',
                            'docker.sock', 'KYBERNOS_COMPUTER_TOKEN', '--network host', '--pid host'):
                    self.assertNotIn(bad, args)
                self.assertEqual(args.count('--mount '), 2)
                for volume in ('dsh', 'work'):
                    self.assertIn('/srv/kybernos/data/'+volume+'/members/'+row['person'], args)
                for other in self.members:
                    if other['uid'] != uid:
                        self.assertNotIn(other['person'], args)
        self.assertEqual(self.removed, IDS[::-1])

    def test_guest_preflight_before_first_create(self):
        table = ('1 0 8:1 / / rw - ext4 root rw\n'
                 '2 1 0:52 / /srv/kybernos/data/dsh rw,nodev,nosuid - virtiofs dsh rw\n'
                 '3 1 0:53 / /srv/kybernos/data/work rw,nodev,nosuid - virtiofs work rw')
        identities = {m['person']: m['uid'] for m in self.members}
        def metadata(path):
            uid = next((identities[p] for p in path.parts if p in identities), 0)
            return SimpleNamespace(st_mode=0o40700, st_uid=uid, st_gid=uid, st_dev=1, st_ino=str(path))
        with patch.object(runtime.sys, 'platform', 'linux'), patch.object(Path, 'lstat', metadata), \
             patch.object(Path, 'read_text', return_value=table) as mountinfo:
            runtime.prepared(self.members)
            mountinfo.return_value = table.replace('nodev,', '', 1)
            with self.assertRaisesRegex(member_linux.Rejected, 'unsafe-volume'), self.launch(prepare=runtime.prepared):
                self.fail('unexpected launch')
            mountinfo.return_value = table
            with patch.object(Path, 'lstat', return_value=SimpleNamespace(st_mode=0o40777, st_uid=0)), \
                 self.assertRaisesRegex(member_linux.Rejected, 'unsafe-parent'), self.launch(prepare=runtime.prepared):
                self.fail('unexpected launch')
        self.assertFalse(self.calls)

    def test_waits_for_listener_but_not_for_isolation_failure(self):
        with patch.object(runtime.time, 'sleep') as sleep, patch.object(member_linux, 'inspect') as check:
            check.side_effect = [member_linux.Rejected('listener-count'), None]
            with self.launch(verify=runtime.ready) as rows:
                check.assert_called_with(rows)
            sleep.assert_called_once()
            check.side_effect = member_linux.Rejected('shared-net')
            with self.assertRaisesRegex(member_linux.Rejected, 'shared-net'):
                runtime.ready(rows)
            sleep.assert_called_once()

    def test_duplicate_pid_rolls_back_before_admission(self):
        def duplicate(argv):
            out = self.docker(argv)
            return '123' if argv[1] == 'inspect' else out
        with self.assertRaisesRegex(member_linux.Rejected, 'duplicate-pid'), self.launch(run=duplicate):
            self.fail('unexpected launch')
        self.assertFalse(self.ready)
        self.assertEqual(self.removed, IDS[::-1])

    def test_no_side_effects_for_invalid_input(self):
        first, second, third = self.members
        for bad in [dict(first, uid=True), dict(first, uid=0), dict(first, uid=second['uid']),
                    dict(first, person=third['person']), dict(first, person='../other'), dict(first, env={})]:
            with self.assertRaises(member_linux.Rejected), self.launch([bad, second, third]):
                self.fail('unexpected launch')
        for image in ['current', 'img:latest', IMAGE+'\n', 'sha256:'+'x'*64]:
            with self.assertRaises(member_linux.Rejected), self.launch(image=image):
                self.fail('unexpected launch')
        self.assertFalse(self.prepared or self.calls)

    def test_start_failure_rolls_back_only_owned_ids(self):
        self.failures.add(('start', IDS[1]))
        with self.assertRaisesRegex(member_linux.Rejected, 'docker-start') as err, self.launch():
            raise AssertionError('unexpected admission')
        self.assertNotIn('sensitive fixture output', str(err.exception))
        self.assertEqual(self.removed, IDS[:2][::-1])
        self.assertFalse(self.ready)

    def test_verification_failure_never_admits(self):
        def reject(rows):
            raise member_linux.Rejected('shared-net')
        with self.assertRaisesRegex(member_linux.Rejected, 'shared-net'), self.launch(verify=reject):
            self.ready.append('admitted')
        self.assertFalse(self.ready)
        self.assertEqual(self.removed, IDS[::-1])

    def test_cleanup_failure_does_not_skip_other_members(self):
        self.failures.add(('rm', IDS[2]))
        with self.assertRaisesRegex(member_linux.Rejected, 'docker-remove') as err, self.launch():
            pass
        self.assertNotIn('sensitive fixture output', str(err.exception))
        self.assertEqual(self.removed, IDS[::-1])


if __name__ == '__main__':
    unittest.main()
