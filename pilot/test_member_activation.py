"""Synthetic activation exchanges only. No DNS, TLS, disk or operator credentials."""
import contextlib
import io
import json
import threading
import time
import unittest
from email.message import Message
from unittest.mock import patch
from uuid import UUID, uuid4

import member_activation
from member_activation import ATTEMPTS, LIMIT, PAUSE, activated
from member_authority import ORIGIN
from member_entry import Shutdown


class RecordingStop(threading.Event):
    """Record the pauses instead of sleeping."""
    def __init__(self):
        super().__init__()
        self.pauses = []

    def wait(self, timeout=None):
        self.pauses.append(timeout)
        return self.is_set()


class Activation(unittest.TestCase):
    def setUp(self):
        self.computer = str(uuid4())
        self.token = 'kyd_' + 'a'*43
        self.stop = RecordingStop()
        self.sent = []
        self.timeouts = []
        self.statuses = []
        self.status = 200
        self.fields = {'computer_id': self.computer, 'desired': 'running', 'state': 'running', 'paused_reason': None}
        self.body = json.dumps(self.fields).encode()
        self.headers = Message()
        self.headers['Content-Type'] = 'application/json; charset=utf-8'
        self.on_connect = lambda: None
        self.on_response = lambda: None
        self.closed = threading.Event()

    def ask(self, **options):
        return activated(ORIGIN, self.token, self.computer, self.stop, connect=self.connection, **options)

    def connection(self, host, *, timeout):
        case = self
        case.timeouts.append(timeout)
        class Fake:
            def connect(self):
                case.on_connect()

            def request(self, method, path, *, body, headers):
                case.sent.append((host, method, path, body, headers))

            def getresponse(self):
                case.on_response()
                res = io.BytesIO(case.body)
                res.status = case.statuses.pop(0) if case.statuses else case.status
                res.headers = case.headers
                return res

            def close(self):
                case.closed.set()
        return Fake()

    def test_aggregate_heartbeat_never_retries(self):
        def beat(n, **options):
            return member_activation.heartbeat(ORIGIN, self.token, self.computer, self.stop, n,
                                               connect=self.connection, **options)
        for n in (True, None, -1, 4, '3', 1.0):
            self.assertIs(beat(n), False)
        self.assertIs(beat(1, timeout=3), False)
        self.assertEqual(self.sent, [])
        self.assertIs(beat(3), True)
        self.assertEqual(self.sent[0][1:4], ('POST', '/v1/computer/heartbeat', b'{"sessions":3}'))
        self.statuses = [401, 200]
        self.assertIs(beat(0), False)
        self.body = json.dumps(dict(self.fields, state='resuming')).encode()
        self.assertIs(beat(1), False)
        self.assertEqual(len(self.sent), 3)
        self.assertEqual(self.stop.pauses, [])

    def test_exact_request_and_informative_fields(self):
        self.assertIs(self.ask(), True)
        self.assertEqual(self.sent, [('kybernos-dev-server.fly.dev', 'POST', '/v1/computer/ready', b'{}',
                                      {'Authorization': 'Bearer '+self.token, 'Content-Type': 'application/json'})])
        self.assertTrue(0 < self.timeouts[0] <= 12)
        self.assertTrue(self.closed.is_set())
        self.body = json.dumps(dict(self.fields, name='Home', mode='sleep', load={'cpu': 1})).encode()
        self.headers['Content-Length'] = str(len(self.body))
        self.assertIs(self.ask(), True)

    def test_refuse_any_other_description(self):
        changes = [{'computer_id': str(uuid4())}, {'computer_id': self.computer.upper()+' '}, {'computer_id': None},
                   {'desired': 'suspended'}, {'state': 'starting'}, {'state': True},
                   {'state': 'resuming', 'paused_reason': 'hours'}, {'state': 'resuming', 'computer_id': str(uuid4())},
                   {'paused_reason': 'hours'}, {'paused_reason': ''}, {'paused_reason': False}]
        bodies = [json.dumps(dict(self.fields, **change)).encode() for change in changes]
        for name in self.fields:
            bodies.append(json.dumps({k: v for k, v in self.fields.items() if k != name}).encode())
        good = self.body
        bodies += [b'', b'[]', b'null', b'not-json', b'\xff', good+b'{}', good.decode().encode('utf-16'),
                   good[:-1]+b',"state":"running"}', good[:-1]+b',"load":{"a":1,"a":1}}',
                   good[:-1]+b',"load":NaN}', good+b' '*LIMIT]
        for self.body in bodies:
            with self.subTest(body=self.body[:120]):
                self.assertIs(self.ask(), False)
        # One request each: a bad description is final.
        self.assertEqual(len(self.sent), len(bodies))

    def test_refuse_ambiguous_framing(self):
        size = str(len(self.body))
        for extra in ([('Content-Length', '9')], [('Content-Length', '-1')], [('Content-Length', '99999')],
                      [('Content-Length', size), ('Content-Length', size)],
                      [('Content-Type', 'text/html')], [('Content-Encoding', 'identity'), ('Content-Encoding', 'gzip')],
                      [('Content-Length', size), ('Transfer-Encoding', 'chunked')], [('Content-Encoding', 'gzip')]):
            self.headers = Message()
            self.headers['Content-Type'] = 'application/json'
            for name, value in extra:
                self.headers[name] = value
            with self.subTest(extra=extra):
                self.assertIs(self.ask(), False)
        self.headers = Message()
        self.headers['Content-Type'] = 'text/html'
        self.assertIs(self.ask(), False)

    def test_other_statuses_are_final(self):
        statuses = (201, 204, 301, 302, 307, 308, 400, 403, 404, 409, 429, 500, 503)
        for self.status in statuses:
            self.assertIs(self.ask(), False)
        self.assertEqual(len(self.sent), len(statuses))
        self.assertEqual(self.stop.pauses, [])

    def test_provisional_token_is_retried(self):
        self.statuses = [401, 401]
        self.assertIs(self.ask(), True)
        self.assertEqual(len(self.sent), 3)
        self.assertEqual(self.stop.pauses, [PAUSE]*2)

    def test_guest_shutdown_signal(self):
        self.stop = Shutdown()
        self.assertIs(self.ask(), True)
        self.stop.request(None, None)
        self.assertIs(self.ask(), False)
        self.assertEqual(len(self.sent), 1)

    def test_existing_token_during_cold_wake(self):
        def transition():
            state = 'resuming' if len(self.sent) == 1 else 'running'
            self.body = json.dumps(dict(self.fields, state=state)).encode()
        self.on_response = transition
        self.assertIs(self.ask(), True)
        self.assertEqual(self.stop.pauses, [PAUSE])
        self.on_response = lambda: None
        self.body = json.dumps(dict(self.fields, state='resuming')).encode()
        self.assertIs(self.ask(), False)
        self.assertEqual(len(self.sent), ATTEMPTS + 2)

    def test_retries_are_bounded_and_spaced(self):
        self.status = 401
        self.assertIs(self.ask(), False)
        self.assertEqual(len(self.sent), ATTEMPTS)
        self.assertEqual(self.stop.pauses, [PAUSE]*(ATTEMPTS-1))

    def test_deadline_covers_all_attempts(self):
        self.stop = threading.Event()
        self.status = 401
        started = time.monotonic()
        with patch.object(member_activation, 'PAUSE', 0.15):
            self.assertIs(self.ask(timeout=0.4), False)
        self.assertLess(time.monotonic() - started, 2)
        self.assertTrue(1 <= len(self.sent) < ATTEMPTS)

    def test_reject_arguments_without_connecting(self):
        good = {'origin': ORIGIN, 'token': self.token, 'computer': self.computer, 'stop': self.stop, 'timeout': 12}
        for change in ({'origin': ORIGIN+'/'}, {'origin': ORIGIN+'.test'}, {'origin': ORIGIN.replace('https', 'http')},
                       {'origin': None}, {'token': self.token+'\n'}, {'token': self.token[:-1]}, {'token': None},
                       {'computer': '{'+self.computer+'}'}, {'computer': self.computer.replace('-', '')},
                       {'computer': str(UUID(int=0))}, {'computer': UUID(self.computer)}, {'stop': None},
                       {'timeout': 0}, {'timeout': 12.1}, {'timeout': True}, {'timeout': float('nan')}):
            with self.subTest(change=list(change)):
                self.assertIs(activated(connect=self.connection, **dict(good, **change)), False)
        self.assertIs(activated(connect=None, **good), False)
        self.assertEqual(self.timeouts, [])

    def test_errors_refuse_silently(self):
        output = io.StringIO()
        for error in (OSError(self.token), TimeoutError(), ValueError(self.token), SystemExit(self.token)):
            def fail():
                raise error
            for hook in ('on_connect', 'on_response'):
                with patch.object(self, hook, fail), contextlib.redirect_stderr(output), \
                        contextlib.redirect_stdout(output):
                    self.assertIs(self.ask(), False)
        self.assertEqual(output.getvalue(), '')
        self.assertEqual(self.stop.pauses, [])
        with patch('member_activation.threading.Thread.start', side_effect=RuntimeError):
            self.assertIs(self.ask(), False)

    def test_slow_connection_never_sends_after_timeout(self):
        release = threading.Event()
        self.on_connect = lambda: release.wait(5)
        try:
            self.assertIs(self.ask(timeout=0.1), False)
        finally:
            release.set()
        self.assertTrue(self.closed.wait(5))
        self.assertEqual(self.sent, [])

    def test_late_answer_is_ignored(self):
        release = threading.Event()
        self.on_response = lambda: release.wait(5)
        try:
            self.assertIs(self.ask(timeout=0.1), False)
        finally:
            release.set()
        self.assertTrue(self.closed.wait(5))
        self.assertEqual(len(self.sent), 1)

    def test_stop_before_the_call(self):
        self.stop.set()
        self.assertIs(self.ask(), False)
        self.assertEqual(self.timeouts, [])

    def test_stop_interrupts_a_blocked_connection(self):
        release = threading.Event()
        def block():
            self.stop.set()
            release.wait(5)
        self.on_connect = block
        started = time.monotonic()
        try:
            self.assertIs(self.ask(), False)
            self.assertLess(time.monotonic() - started, 2)
            # Even cleared, stop has ended this call for good.
            self.stop.clear()
        finally:
            release.set()
        self.assertTrue(self.closed.wait(5))
        self.assertEqual(self.sent, [])

    def test_stop_during_the_answer_or_the_pause(self):
        self.on_response = self.stop.set
        for self.status in (200, 401):
            self.stop.clear()
            self.sent.clear()
            self.assertIs(self.ask(), False)
            self.assertEqual(len(self.sent), 1)


if __name__ == '__main__':
    unittest.main()
