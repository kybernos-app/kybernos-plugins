"""Run fixed Python children instead of Docker. No Docker socket or shell is used."""
import subprocess
import sys
import time
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import member_runtime as runtime
from member_linux import Rejected
from member_docker import runner
import member_supervisor as supervisor

IMAGE = 'sha256:' + 'e'*64
IDS = [str(n)*64 for n in range(1, 7)]
CHILD = '''import os, sys, time
mode = sys.argv[1]
if mode == 'error':
    os.write(2, b'private diagnostic')
    sys.exit(9)
if mode == 'hang':
    os.close(1)
    time.sleep(20)
if mode == 'flood':
    while True: os.write(1, b'X'*16384)
print(mode)
'''


class Docker(unittest.TestCase):
    def setUp(self):
        self.members = [dict(person=str(uuid4()), uid=21001+i) for i in range(3)]
        self.calls = []
        self.children = []
        self.ids = iter(IDS)
        self.override = {}
        self.run_cli = runner(self.members, IMAGE, spawn=self.spawn, timeout=2)

    def spawn(self, argv, **opts):
        self.calls.append((list(argv), opts))
        op = argv[1]
        mode = self.override.get((op, argv[-1]))
        if mode is None:
            if op == 'create':
                mode = next(self.ids)
            elif op == 'inspect':
                mode = str(500 + IDS.index(argv[-1]))
            else:
                mode = argv[-1]
        child = subprocess.Popen([sys.executable, '-I', '-B', '-c', CHILD, mode], **opts)
        self.children.append(child)
        return child

    def create(self, i=0, shell=False):
        return list(runtime.create_argv(**self.members[i], image=IMAGE, shell=shell))

    def launch(self):
        return runtime.running(self.members, IMAGE, run=self.run_cli, prepare=lambda _: None, verify=lambda _: None)

    def test_only_the_bound_machine_is_trusted(self):
        suffix = '.kim.dev.kybernos.dev'
        host = str(uuid4()) + suffix
        for bad in (False, '', '*' + suffix, host.upper(), host + '.', 'https://' + host,
                    host + ':443', host + '\n', host + ' --host 0.0.0.0', '0'*36 + suffix):
            with self.assertRaisesRegex(Rejected, '^public-host$'):
                runner(self.members, IMAGE, spawn=self.spawn, public_host=bad)
        run = runner(self.members, IMAGE, spawn=self.spawn, public_host=host)
        base = self.create()
        bound = base + ['--trusted-host', host]
        for bad in (base, bound[:-1] + [str(uuid4()) + suffix], bound + bound[-2:],
                    self.create(shell=True) + bound[-2:]):
            with self.assertRaises(Rejected):
                run(bad)
        self.assertFalse(self.calls)
        self.assertEqual(run(bound).strip(), IDS[0])
        self.assertEqual(run(self.create(shell=True)).strip(), IDS[1])

    def test_guest_memory_before_first_create(self):
        minimum = 6400 * 1024
        with patch.object(supervisor.sys, 'platform', 'linux'), patch.object(supervisor, 'prepared'), \
             patch.object(Path, 'read_text') as read:
            for value in ('', 'MemAvailable: 8192 MB', 'MemAvailable: 4194304 kB',
                          f'MemAvailable: {minimum-1} kB', 'MemAvailable: 9000000 kB\nMemAvailable: 1 kB'):
                read.return_value = value
                with self.assertRaisesRegex(Rejected, 'guest-memory'), runtime.running(
                        self.members, IMAGE, run=self.run_cli, prepare=supervisor.guest_preflight):
                    self.fail('unexpected launch')
            read.return_value = f'MemAvailable: {minimum} kB'
            supervisor.guest_preflight(self.members)
        self.assertFalse(self.calls)

    def test_unauthorized_roster_never_runs_docker(self):
        roster = {m['person']: bytes([i])*32 for i, m in enumerate(self.members)}
        with self.assertRaisesRegex(Rejected, 'unauthorized-roster'), supervisor.supervise(
                self.members, IMAGE, roster, lambda p: p != self.members[1]['person'], None,
                gate=None, sessions=roster, run=self.run_cli):
            self.fail('unexpected launch')
        self.assertFalse(self.calls)

    def test_complete_lifecycle(self):
        with patch.object(runtime, 'start_time', lambda p: int(p.name)+1), self.launch() as rows:
            self.assertEqual([row['pid'] for row in rows], [500, 501, 502])
            for i in range(3):
                cid = self.run_cli(self.create(i, shell=True)).strip()
                self.assertEqual(cid, IDS[i+3])
                self.run_cli([runtime.DOCKER, 'rm', '-f', cid])
        self.assertEqual([a[-1] for a, _ in self.calls if a[1] == 'rm'], IDS[3:] + IDS[:3][::-1])
        for argv, opts in self.calls:
            self.assertEqual(argv[0], runtime.DOCKER)
            self.assertFalse(opts.get('shell'))
            self.assertEqual(opts['stdin'], subprocess.DEVNULL)
            self.assertEqual(opts['stderr'], subprocess.DEVNULL)
            self.assertEqual(opts['stdout'], subprocess.PIPE)
            self.assertEqual(opts['env']['DOCKER_HOST'], 'unix:///var/run/docker.sock')
            self.assertTrue(opts['start_new_session'])
            self.assertFalse({'SSH_AUTH_SOCK', 'DSH_HOME', 'HTTP_PROXY', 'DOCKER_CONTEXT'} & opts['env'].keys())
        self.assertTrue(all(child.poll() == 0 for child in self.children))

    def test_denies_foreign_ids_and_modified_commands_before_spawn(self):
        valid = self.create()
        for argv in ([runtime.DOCKER, 'rm', '-f', IDS[0]], [runtime.DOCKER, 'start', IDS[0]],
                     [runtime.DOCKER, 'inspect', '-f', '{{.State.Pid}}', IDS[0]],
                     valid+['--privileged'], [s if s != 'none' else 'host' for s in valid],
                     [s.replace(self.members[0]['person'], self.members[1]['person']) for s in valid],
                     [s.replace(IMAGE, 'latest') for s in valid], ['docker']+valid[1:]):
            with self.assertRaises(Rejected):
                self.run_cli(argv)
        self.assertFalse(self.calls)

    def test_partial_launch_rolls_back_both(self):
        self.override['start', IDS[1]] = 'error'
        with patch.object(runtime, 'start_time', lambda p: int(p.name)+1), self.assertRaises(Rejected) as err, self.launch():
            self.fail('unexpected admission')
        self.assertNotIn('private diagnostic', str(err.exception))
        self.assertEqual([a[-1] for a, _ in self.calls if a[1] == 'rm'], [IDS[1], IDS[0]])

    def test_cleanup_retry_then_replay_denied(self):
        cid = self.run_cli(self.create()).strip()
        remove = [runtime.DOCKER, 'rm', '-f', cid]
        self.override['rm', cid] = 'error'
        with self.assertRaises(Rejected):
            self.run_cli(remove)
        self.override.clear()
        self.run_cli(remove)
        with self.assertRaises(Rejected):
            self.run_cli(remove)
        self.assertEqual(len(self.calls), 3)

    def test_bounded_output_and_deadline_even_after_eof(self):
        for mode in ('flood', 'hang'):
            with self.subTest(mode=mode):
                run = runner(self.members, IMAGE, spawn=self.spawn, timeout=0.3)
                self.override['create', self.create()[-1]] = mode
                start = time.monotonic()
                with self.assertRaisesRegex(Rejected, 'docker-overflow' if mode == 'flood' else 'docker-timeout'):
                    run(self.create())
                self.assertLess(time.monotonic()-start, 3)
                self.assertIsNotNone(self.children[-1].returncode)
