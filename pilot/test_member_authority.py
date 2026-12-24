"""Synthetic authorization exchanges only. No DNS, TLS, disk or operator credentials."""
import io
import json
import threading
import unittest
from email.message import Message
from unittest.mock import patch
from uuid import uuid4

from member_authority import ORIGIN, authority
from member_linux import Rejected


class Authority(unittest.TestCase):
    def setUp(self):
        self.people = [str(uuid4()) for _ in range(3)]
        self.token = 'kyd_' + 'a'*43
        self.sent = []
        self.status = 200
        self.body = b'{"allowed":true}'
        self.headers = Message()
        self.headers['Content-Type'] = 'application/json; charset=utf-8'
        self.respond = lambda: None
        self.closed = threading.Event()

    def client(self, **options):
        return authority(ORIGIN, self.token, self.people, connect=self.connection, **options)

    def connection(self, host, *, timeout):
        case = self
        class Fake:
            def connect(self):
                case.respond()

            def request(self, method, path, *, body, headers):
                case.sent.append((host, method, path, json.loads(body), headers))

            def getresponse(self):
                res = io.BytesIO(case.body)
                res.status = case.status
                res.headers = case.headers
                return res

            def close(self):
                case.closed.set()
        return Fake()

    def test_strict_scope_and_current_answer(self):
        allowed = self.client()
        self.assertNotIn(self.token, repr(allowed))
        self.assertFalse(allowed(str(uuid4())))
        self.assertEqual(self.sent, [])
        p = self.people[0]
        self.assertIs(allowed(p), True)
        self.assertEqual(self.sent, [('kybernos-dev-server.fly.dev', 'POST', '/v1/computer/people/check',
                                      {'person': p}, {'Authorization': 'Bearer '+self.token, 'Content-Type': 'application/json'})])
        for self.status in (301, 401, 403, 429, 503):
            self.assertIs(allowed(p), False)
        self.status = 200
        for self.body in (b'{"allowed":false}', b'{"allowed":1}', b'{"allowed":true,"allowed":true}',
                          b'{"allowed":true,"other":0}', b'[]', b'\xff', b'{"allowed":true}'+b' '*1024):
            self.assertIs(allowed(p), False)
        self.body = b'{"allowed":true}'
        self.headers['Content-Length'] = '200'
        self.assertFalse(allowed(p))
        del self.headers['Content-Length']
        self.headers['Content-Encoding'] = 'gzip'
        self.assertFalse(allowed(p))

    def test_only_confirmed_withdrawal_triggers_durable_denial(self):
        retired = []
        allowed = self.client(on_denied=retired.append)
        p = self.people[0]
        for self.status, self.body in [(503, b'{"allowed":false}'), (200, b'{"allowed":0}'),
                                      (200, b'{"allowed":false,"allowed":false}'), (200, b'not-json')]:
            self.assertFalse(allowed(p))
        self.assertEqual(retired, [])
        self.body = b'{"allowed":false}'
        self.assertFalse(allowed(p))
        self.assertEqual(retired, [p])

    def test_reject_origin_roster_and_header_injection(self):
        for origin, token, people in [(ORIGIN+'/', self.token, self.people), (ORIGIN+'.test', self.token, self.people),
                                      (ORIGIN, self.token+'\n', self.people), (ORIGIN, self.token, self.people[:1]*3)]:
            with self.assertRaisesRegex(Rejected, '^authority$'):
                authority(origin, token, people, connect=self.connection)

    def test_slow_connection_never_sends_after_timeout(self):
        release = threading.Event()
        self.respond = lambda: release.wait(2)
        try:
            self.assertFalse(self.client(timeout=0.1)(self.people[0]))
        finally:
            release.set()
        self.assertTrue(self.closed.wait(2))
        self.assertFalse(self.sent)

    def test_each_member_has_independent_budget_and_expiry(self):
        allowed = self.client()
        with patch('member_authority.time.monotonic', return_value=100) as clock:
            for _ in range(40):
                self.assertTrue(allowed(self.people[0]))
            self.assertFalse(allowed(self.people[0]))
            for p in self.people[1:]:
                self.assertTrue(allowed(p))
            self.assertEqual(len(self.sent), 42)
            clock.return_value = 160
            self.assertTrue(allowed(self.people[0]))
