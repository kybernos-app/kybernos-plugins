"""Bounded SSH dispatch. Only private Unix streams; no login or command."""
import errno
import socket
import sys
import tempfile
import threading
import time
import unittest
from contextlib import ExitStack
from pathlib import Path
from uuid import uuid4
from unittest.mock import patch

import paramiko as ssh
from member_access import Access
from member_linux import Rejected
from member_listener import listening


class LocalStream(socket.socket):
    # Darwin AF_UNIX may reject SO_ACCEPTCONN. Only emulate this flag, after real listen().
    accepting = False

    def __init__(self):
        super().__init__(socket.AF_UNIX, socket.SOCK_STREAM)

    def listen(self, backlog):
        super().listen(backlog)
        self.accepting = True

    def getsockopt(self, level, option, *args):
        try:
            return super().getsockopt(level, option, *args)
        except OSError as exc:
            if (sys.platform == 'darwin' and exc.errno == errno.ENOPROTOOPT and not args and
                    (level, option) == (socket.SOL_SOCKET, socket.SO_ACCEPTCONN)):
                return int(self.accepting)
            raise


class Dispatch(unittest.TestCase):
    def setUp(self):
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        root = self.stack.enter_context(tempfile.TemporaryDirectory(dir='/tmp'))
        self.address = str(Path(root) / 'dispatch')
        self.listener = self.stream()
        self.listener.bind(self.address)
        self.listener.listen(8)
        self.host = ssh.ECDSAKey.generate()
        self.keys = [ssh.ECDSAKey.generate() for _ in range(3)]
        self.access = Access({str(uuid4()): key.asbytes() for key in self.keys}, lambda _: True)

    def stream(self):
        sock = self.stack.enter_context(LocalStream())
        sock.settimeout(2)
        return sock

    def client(self):
        sock = self.stream()
        sock.connect(self.address)
        return sock

    def test_limit_includes_pending_handshakes_and_shutdown_drains(self):
        active = set()
        def pending(sock, key, access, attach):
            active.add(sock)
            try:
                sock.sendall(b'+')
                sock.recv(1)
            finally:
                active.remove(sock)
        with listening(self.listener, self.host, self.access, None, serve=pending, limit=3) as check:
            clients = [self.client() for _ in range(3)]
            self.assertEqual([c.recv(1) for c in clients], [b'+']*3)
            self.assertEqual(self.client().recv(1), b'')
            self.assertIs(check(), True)
            self.assertEqual(len(active), 3)
        self.assertEqual(self.listener.fileno(), -1)
        self.assertFalse(active)
        self.assertEqual([c.recv(1) for c in clients], [b'']*3)

    def test_one_failed_client_does_not_poison_next_client(self):
        def serve(sock, *args):
            if sock.recv(1) == b'x':
                raise ValueError('client data')
            sock.sendall(b'+')
        with listening(self.listener, self.host, self.access, None, serve=serve) as check:
            for byte in (b'x', b'y'):
                client = self.client()
                client.sendall(byte)
                self.assertEqual(client.recv(1), b'' if byte == b'x' else b'+')
                self.assertIs(check(), True)

    def test_no_unsigned_host_or_unbound_socket(self):
        for sock, key in [(self.stream(), self.host), (self.listener, ssh.ECDSAKey(data=self.host.asbytes()))]:
            with self.assertRaises(Rejected), listening(sock, key, self.access, None):
                self.fail('unexpected admission')
            self.assertEqual(sock.fileno(), -1)

    def test_host_key_must_not_belong_to_a_member(self):
        with self.assertRaises(Rejected), listening(self.listener, self.keys[0], self.access, None):
            self.fail('shared identity')
        self.assertEqual(self.listener.fileno(), -1)

    def test_worker_launch_failure_is_fatal(self):
        launched = False
        with self.assertRaisesRegex(Rejected, '^listener$'):
            with listening(self.listener, self.host, self.access, None) as check:
                launched = True
                with patch.object(threading.Thread, 'start', side_effect=RuntimeError('detail')):
                    self.assertEqual(self.client().recv(1), b'')
                    until = time.monotonic() + 2
                    while check() and time.monotonic() < until:
                        time.sleep(0.01)
                    self.assertIs(check(), False)
        self.assertTrue(launched)
        self.assertEqual(self.listener.fileno(), -1)
