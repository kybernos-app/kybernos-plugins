"""Exercise guest notifications on private Unix sockets without opening a network port."""
import configparser
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import unittest
from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import member_entry as entry
from member_linux import Rejected
from member_service import run_service


class Guest(unittest.TestCase):
    def setUp(self):
        self.events = []
        self.stop = entry.Shutdown()
        self.port = 3080
        self.access = SimpleNamespace(lock=threading.Lock(), keys=dict.fromkeys('abc'), recheck=lambda: None)
        self.source = SimpleNamespace(members=[], image=None, computer=str(uuid4()), api=None, machine=None, directory=entry.RUNTIME,
                                      address='10.88.0.74', sessions={}, ssh_endpoint=lambda: (None, None), healthy=lambda port: port == 3080)
        self.gateway = SimpleNamespace(healthy=lambda port: port == 3080)
        self.source.workspace = str(uuid4())
        self.source.public_host = self.source.computer + '.kim.dev.kybernos.dev'
        self.ssh_ok = self.watch_ok = True
        self.confirm = lambda: True
        self.access.sessions = []
        self.beat = lambda *_: True

    @contextmanager
    def team(self, members, image, keys, allowed, directory, *, gate, sessions, public_host):
        self.assertEqual(public_host, self.source.public_host)
        self.assertIs(gate, self.gateway)
        def watch():
            if not self.watch_ok:
                raise RuntimeError('private detail')
        self.events.append('team')
        try:
            yield self.access, None, self.port, watch
        finally:
            self.events.append('team closed')

    @contextmanager
    def ssh(self, listener, host_key, access, attach, *, serve):
        self.events.append('ssh')
        try:
            yield lambda: self.ssh_ok
        finally:
            self.events.append('ssh closed')

    def serve(self, callback=lambda message: None, ticks=1):
        def activate(api, machine, computer, stop):
            self.events.append('activation')
            return self.confirm()
        def emit(message):
            self.events.append(message)
            callback(message)
            if message == 'WATCHDOG=1' and self.events.count(message) == ticks:
                self.stop.request(signal.SIGTERM, None)
        with patch('member_service.listening', self.ssh), patch('member_service.Registry') as registry:
            registry.return_value.load.return_value = dict.fromkeys('abc', b'fixture')
            run_service(self.source, self.stop, emit, team=self.team, interval=0.1, authorize=lambda *_, **kw: None,
                        gateway=lambda *_: self.gateway, activate=activate, beat=self.beat)

    def test_activity_is_periodic_and_changes_are_rate_limited(self):
        reports = []
        self.beat = lambda *args: reports.append(args[-1]) is None
        def watch(message):
            if message == 'WATCHDOG=1' and not self.access.sessions:
                self.access.sessions.append(SimpleNamespace(person='a', stop=True, closing=False))
        with patch('member_service.monotonic', side_effect=[0, 0.5, 1, 8, 9]):
            self.serve(watch, ticks=5)
        self.assertEqual(reports, [0, 1, 1])

    def test_only_attached_sessions_count_and_failed_beat_stops_service(self):
        counts = []
        self.access.sessions = [SimpleNamespace(person=p, stop=s, closing=c) for p, s, c in
                                [('a', True, False), ('b', None, False), ('c', True, True), ('d', True, False)]]
        def beat(*args):
            counts.append((args[-1], self.access.lock.locked()))
            return False
        self.beat = beat
        with self.assertRaisesRegex(Rejected, '^service$'):
            self.serve()
        self.assertEqual(counts, [(1, False)])
        self.assertIn('STOPPING=1', self.events)
        self.assertNotIn('WATCHDOG=1', self.events)

    def test_activation_must_succeed_before_binding(self):
        for outcome in ('stop', 'withdrawal', 'error', False, None, 1):
            with self.subTest(outcome=outcome):
                self.setUp()
                self.source.ssh_endpoint = lambda: self.events.append('bound')
                def confirm():
                    if outcome == 'stop':
                        self.stop.request(signal.SIGTERM, None)
                        return True
                    if outcome == 'withdrawal':
                        del self.access.keys['b']
                        return True
                    if outcome == 'error':
                        raise OSError('private detail')
                    return outcome
                self.confirm = confirm
                if outcome == 'stop':
                    self.serve()
                else:
                    with self.assertRaisesRegex(Rejected, '^service$'):
                        self.serve()
                self.assertEqual(self.events, ['team', 'READY=1', 'activation', 'STOPPING=1', 'team closed'])

    def test_gateway_failure_overrides_positive_site_probe(self):
        for started in (False, True):
            self.setUp()
            self.gateway.healthy = lambda port: started and 'READY=1' not in self.events
            with self.assertRaisesRegex(Rejected, '^service$'):
                self.serve()
            self.assertEqual('READY=1' in self.events, started)
            self.assertEqual('STOPPING=1' in self.events, started)
            self.assertNotIn('WATCHDOG=1', self.events)

    def test_wrong_machine_or_alias_rejected_before_start(self):
        for host in (None, str(uuid4()) + '.kim.dev.kybernos.dev', 'team.dev.kybernos.dev',
                     self.source.public_host + '.invalid', self.source.public_host + ':443'):
            self.source.public_host = host
            with self.assertRaisesRegex(Rejected, '^service$'):
                self.serve()
            self.assertEqual(self.events, [])

    def test_selective_retirement_and_shutdown_datagrams(self):
        with tempfile.TemporaryDirectory(dir='/tmp') as tmp, socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as peer:
            address = str(Path(tmp) / 'notify')
            peer.bind(address)
            peer.settimeout(1)
            def send(message):
                entry.notify(message)
            def endpoint():
                del self.access.keys['b']
                return None, None
            self.source.ssh_endpoint = endpoint
            with patch.object(entry, 'NOTIFY', address):
                self.serve(send)
                with self.assertRaises(ValueError):
                    entry.notify('READY=1\nSTATUS=anything')
            self.assertEqual([peer.recv(64) for _ in range(3)], [b'READY=1', b'WATCHDOG=1', b'STOPPING=1'])
        self.assertEqual(self.events, ['team', 'READY=1', 'activation', 'ssh', 'WATCHDOG=1', 'STOPPING=1', 'ssh closed', 'team closed'])

    def test_no_readiness_on_partial_start(self):
        for field in ('port', 'watch_ok', 'healthy', 'roster'):
            with self.subTest(field=field):
                self.setUp()
                if field == 'roster':
                    self.access.recheck = lambda: self.access.keys.pop('a', None)
                elif field == 'healthy':
                    self.source.healthy = lambda port: 1
                else:
                    setattr(self, field, False)
                with self.assertRaisesRegex(Rejected, '^service$'):
                    self.serve()
                self.assertNotIn('READY=1', self.events)
                self.assertEqual(self.events[-1], 'team closed')

    def test_health_loss_stops_before_cleanup(self):
        for failure in ('watch', 'empty', 'ssh', 'gate', 'notification'):
            with self.subTest(failure=failure):
                self.setUp()
                def fail(message):
                    if message == 'READY=1':
                        if failure == 'watch':
                            self.watch_ok = False
                        if failure == 'empty':
                            self.access.keys.clear()
                        if failure == 'ssh':
                            self.ssh_ok = False
                        if failure == 'gate':
                            self.source.healthy = lambda port: False
                    if failure == 'notification' and message != 'READY=1':
                        raise OSError('private detail')
                with self.assertRaisesRegex(Rejected, '^service$'):
                    self.serve(fail)
                if failure in ('ssh', 'notification'):
                    self.assertEqual(self.events[-3:], ['STOPPING=1', 'ssh closed', 'team closed'])
                else:
                    self.assertNotIn('ssh', self.events)
                    self.assertEqual(self.events[-2:], ['STOPPING=1', 'team closed'])
                if failure != 'notification':
                    self.assertNotIn('WATCHDOG=1', self.events)

    def test_watch_failed_during_health_probe(self):
        def late_failure(port):
            self.watch_ok = False
            return True
        self.source.healthy = late_failure
        with self.assertRaisesRegex(Rejected, '^service$'):
            self.serve()
        self.assertNotIn('READY=1', self.events)

    def test_ready_receipt_uncertain(self):
        def lost(message):
            if message == 'READY=1':
                raise OSError('private detail')
        with self.assertRaisesRegex(Rejected, '^service$') as error:
            self.serve(lost)
        self.assertIsNone(error.exception.__context__)
        self.assertEqual(self.events, ['team', 'READY=1', 'STOPPING=1', 'team closed'])

    def test_stop_before_and_during_start(self):
        self.stop.request(signal.SIGINT, None)
        self.serve()
        self.assertEqual(self.events, [])
        self.stop = entry.Shutdown()
        self.source.healthy = lambda port: self.stop.request(signal.SIGTERM, None) is None
        self.serve()
        self.assertNotIn('READY=1', self.events)
        self.assertEqual(self.events, ['team', 'team closed'])

    def test_manual_unit_and_refusal_outside_guest(self):
        path = Path(entry.__file__)
        unit = configparser.ConfigParser(interpolation=None)
        self.assertTrue(unit.read(path.with_name('kybernos-business.service')))
        self.assertNotIn('Install', unit)
        service = unit['Service']
        self.assertEqual((service['Type'], service['NotifyAccess'], service['Restart']), ('notify', 'main', 'no'))
        self.assertEqual(service['ExecStart'], f'/usr/bin/python3 -I -B {entry.ROOT}/{path.name}')
        self.assertEqual(service['WatchdogSec'], '30s')
        result = subprocess.run([sys.executable, '-I', '-B', str(path)], env={}, capture_output=True, timeout=5)
        self.assertEqual((result.returncode, result.stdout, result.stderr), (1, b'', b''))
