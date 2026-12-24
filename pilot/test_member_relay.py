"""Private relay acceptance without entering a namespace or opening a TCP port."""
import os
import socket
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from pathlib import Path
from queue import Queue
from uuid import uuid4

from member_linux import Rejected
from member_relay import relays


class Relays(unittest.TestCase):
    def setUp(self):
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        self.root = Path(self.stack.enter_context(tempfile.TemporaryDirectory(dir='/tmp')))
        self.rows = [dict(person=str(uuid4()), pid=101+i, uid=21001+i, start=201+i) for i in range(3)]
        self.checked = []
        self.peers = Queue()

    def dial(self, row):
        local, peer = socket.socketpair()
        peer.settimeout(3)
        self.peers.put((row, peer))
        return local

    def launch(self):
        return relays(self.rows, self.root, verify=self.checked.append, dial=self.dial)

    def connect(self, path):
        ch = self.stack.enter_context(socket.socket(socket.AF_UNIX))
        ch.settimeout(3)
        ch.connect(path)
        return ch

    def test_simultaneous_private_routes(self):
        with self.launch() as (paths, revoke):
            self.assertEqual(self.checked, [self.rows])
            channels = []
            for i, row in enumerate(self.rows):
                path = paths[row['person']]
                self.assertEqual(path, str(self.root / (row['person'] + '.sock')))
                self.assertEqual(os.stat(path).st_mode & 0o777, 0o600)
                ch = self.connect(path)
                found, peer = self.peers.get(timeout=3)
                self.stack.enter_context(peer)
                self.assertEqual(found, row)
                channels.append((ch, peer))
            # macOS Unix socket buffers can be smaller than one relay chunk.
            with ThreadPoolExecutor(max_workers=6) as pool:
                sends = []
                for i, (ch, peer) in enumerate(channels):
                    sends.append(pool.submit(ch.sendall, bytes([i]) + b'\x00' * 131072))
                    sends.append(pool.submit(peer.sendall, bytes([10+i]) + b'\xff' * 131072))
                for i, (ch, peer) in enumerate(channels):
                    self.assertEqual(peer.makefile('rb').read(131073), bytes([i]) + b'\x00' * 131072)
                    self.assertEqual(ch.makefile('rb').read(131073), bytes([10+i]) + b'\xff' * 131072)
                for send in sends:
                    send.result(timeout=3)
            person = self.rows[1]['person']
            revoke(person)
            revoke(person)
            for ch in channels[1]:
                self.assertEqual(ch.recv(1), b'')
            try:
                denied = self.connect(paths[person])
                self.assertEqual(denied.recv(1), b'')
            except (FileNotFoundError, ConnectionRefusedError, ConnectionResetError):
                pass
            self.assertTrue(self.peers.empty())
            for i in (0, 2):
                ch, peer = channels[i]
                peer.sendall(b'ok')
                self.assertEqual(ch.recv(2), b'ok')
        self.assertFalse(list(self.root.iterdir()))
        for ch, peer in channels:
            self.assertEqual(ch.recv(1), b'')
            self.assertEqual(peer.recv(1), b'')

    def test_collision_preserves_existing_entry(self):
        other = self.root / (self.rows[1]['person'] + '.sock')
        other.write_bytes(b'preserve')
        with self.assertRaises((Rejected, OSError)), self.launch():
            self.fail('unexpected admission')
        self.assertEqual(list(self.root.iterdir()), [other])
        self.assertEqual(other.read_bytes(), b'preserve')

    def test_untrusted_directory_or_duplicate_identity(self):
        self.root.chmod(0o755)
        with self.assertRaises(Rejected), self.launch():
            self.fail('public relay directory')
        self.root.chmod(0o700)
        self.rows[1]['uid'] = self.rows[0]['uid']
        with self.assertRaises(Rejected), self.launch():
            self.fail('duplicate uid')
        self.assertFalse(list(self.root.iterdir()))
