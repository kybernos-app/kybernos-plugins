"""Real SSH handshakes over local socket pairs, with a simulated Linux guest."""
import socket
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from unittest.mock import patch
from uuid import uuid4

import paramiko as ssh
from member_linux import Rejected
from member_access import serve_connection
import member_runtime as runtime


class Sessions(unittest.TestCase):
    def setUp(self):
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        self.host = ssh.ECDSAKey.generate()
        self.people = [str(uuid4()) for _ in range(3)]
        self.members = [dict(person=p, uid=21001+i) for i, p in enumerate(self.people)]
        self.keys = {p: ssh.ECDSAKey.generate() for p in self.people}
        self.public = {p: key.asbytes() for p, key in self.keys.items()}
        self.live = set(self.people)
        self.ids = []
        self.pids = {}
        self.started = []
        self.stopped = []
        self.removed = []
        self.stack.enter_context(patch.object(runtime, 'start_time', lambda p: int(p.name) + 10))

    def docker(self, argv):
        op = argv[1]
        if op == 'create':
            cid = str(len(self.ids)+1) * 64
            self.ids.append(cid)
            self.pids[cid] = str(500+len(self.ids))
            return cid
        if op == 'inspect':
            return self.pids[argv[-1]]
        if op == 'rm':
            self.removed.append(argv[-1])
        self.assertIn(op, ('start', 'rm'))
        return ''

    def bridge(self, argv, channel):
        self.started.append(argv)
        channel.sendall(b'ready')
        return lambda: self.stopped.append(argv[-3])

    def boot(self, bridge=None):
        self.access, self.attach = self.stack.enter_context(runtime.private_shells(
            self.members, 'sha256:'+'f'*64, self.public, self.live.__contains__, run=self.docker,
            bridge=bridge or self.bridge, prepare=lambda _: None, verify=lambda _: None))

    def pair(self, person, key):
        left, right = socket.socketpair()
        server, client = ssh.Transport(left), ssh.Transport(right)
        for transport in (client, server):
            self.stack.callback(transport.join, 2)
            self.stack.callback(transport.close)
        policy = self.access.policy()
        server.add_server_key(self.host)
        server.start_server(event=threading.Event(), server=policy)
        client.start_client(timeout=4)
        self.assertTrue(client.get_remote_server_key() == self.host)
        client.auth_timeout = 4
        if key is None:
            client.auth_password(person, 'fixture', fallback=False)
        else:
            client.auth_publickey(person, key)
        self.assertTrue(client.is_authenticated())
        return client, server, policy

    def shell(self, person):
        client, server, policy = self.pair(person, self.keys[person])
        ch = client.open_session(timeout=3)
        ch.settimeout(3)
        inbound = server.accept(3)
        self.assertIsNotNone(inbound)
        ch.invoke_shell()
        self.assertTrue(policy.shell_requested.wait(2))
        return (server, policy, inbound), ch

    def test_simultaneous_private_sessions(self):
        self.boot()
        channels = []
        for index, person in enumerate(self.people):
            args, ch = self.shell(person)
            self.attach(*args)
            self.assertEqual(ch.recv(5), b'ready')
            channels.append((args, ch))
            uid = 21001+index
            self.assertEqual(self.started[-1], ['/usr/bin/docker', 'exec', '-i', '--user', f'{uid}:{uid}',
                                              '--workdir', '/data/work', self.ids[index], '/bin/sh', '-i'])
        self.live.remove(self.people[1])
        self.access.recheck()
        self.assertEqual(self.stopped, [self.ids[1]])
        self.assertEqual(channels[1][1].recv(1), b'')
        for i in (0, 2):
            args, ch = channels[i]
            args[2].sendall(b'ok')
            self.assertEqual(ch.recv(2), b'ok')
        self.live.add(self.people[1])
        with self.assertRaises(ssh.AuthenticationException):
            self.pair(self.people[1], self.keys[self.people[1]])
        self.stack.close()
        self.assertCountEqual(self.stopped, self.ids)
        self.assertEqual(self.removed, self.ids[::-1])

    def test_crossed_keys_password_and_outsider(self):
        self.boot()
        for p in self.people:
            for other in self.people:
                if p != other:
                    with self.assertRaises(ssh.AuthenticationException):
                        self.pair(p, self.keys[other])
        for key in (None, ssh.ECDSAKey.generate()):
            with self.assertRaises(ssh.AuthenticationException):
                self.pair(self.people[0], key)
        self.assertFalse(self.started)

    def test_refuse_arbitrary_exec_and_forward(self):
        self.boot()
        p = self.people[0]
        client, _, _ = self.pair(p, self.keys[p])
        with self.assertRaises(ssh.ChannelException):
            client.open_channel('direct-tcpip', ('127.0.0.1', 1), ('127.0.0.1', 1), timeout=3)
        ch = client.open_session(timeout=3)
        ch.settimeout(3)
        with self.assertRaises(ssh.SSHException):
            ch.exec_command('untrusted')
        self.assertFalse(self.started)

    def test_no_rebinding_or_replay(self):
        self.boot()
        a, _ = self.shell(self.people[0])
        b, _ = self.shell(self.people[1])
        with self.assertRaisesRegex(Rejected, 'binding'):
            self.attach(a[0], a[1], b[2])
        self.assertFalse(self.started)
        stop = self.attach(*b)
        with self.assertRaisesRegex(Rejected, 'reused'):
            self.attach(*b)
        stop()
        stop()
        self.assertEqual(self.stopped, [self.ids[1]])
        self.assertEqual(len(self.started), 1)

    def test_new_pid_denied(self):
        self.boot()
        args, _ = self.shell(self.people[0])
        self.pids[self.ids[0]] = '900'
        with self.assertRaisesRegex(Rejected, 'changed-container'):
            self.attach(*args)
        self.assertFalse(self.started)

    def test_duplicate_keys_denied_before_creation(self):
        self.public[self.people[0]] = self.public[self.people[1]]
        with self.assertRaisesRegex(Rejected, 'duplicate-key'):
            self.boot()
        self.assertFalse(self.ids)

    def test_offline_member_key_stays_revoked(self):
        self.boot()
        p = self.people[0]
        self.live.remove(p)
        self.access.recheck()
        self.live.add(p)
        with self.assertRaises(ssh.AuthenticationException):
            self.pair(p, self.keys[p])
        self.assertFalse(self.started)

    def test_revocation_during_start_stops_process_once(self):
        p = self.people[1]
        def interrupted(argv, channel):
            stop = self.bridge(argv, channel)
            self.access.revoke(p)
            return stop
        self.boot(interrupted)
        args, _ = self.shell(p)
        with self.assertRaisesRegex(Rejected, 'revoked'):
            self.attach(*args)
        self.access.recheck()
        self.assertEqual(self.stopped, [self.ids[1]])

    def test_deny_membership_loss_before_start(self):
        self.boot()
        p = self.people[0]
        args, _ = self.shell(p)
        self.live.remove(p)
        with self.assertRaisesRegex(Rejected, 'not-allowed'):
            self.attach(*args)
        self.assertFalse(self.started)

    def test_connected_supervisor_rechecks_and_detaches(self):
        self.boot()
        p = self.people[2]
        with ThreadPoolExecutor(max_workers=1) as pool:
            left, right = socket.socketpair()
            task = pool.submit(serve_connection, left, self.host, self.access, self.attach)
            with ssh.Transport(right) as client:
                client.start_client(timeout=4)
                self.assertTrue(client.get_remote_server_key() == self.host)
                client.auth_publickey(p, self.keys[p])
                ch = client.open_session(timeout=3)
                ch.settimeout(3)
                ch.invoke_shell()
                self.assertEqual(ch.recv(5), b'ready')
                self.live.remove(p)
                self.assertEqual(ch.recv(1), b'')
            task.result(timeout=3)
        self.assertEqual(self.stopped, [self.ids[2]])


if __name__ == '__main__':
    unittest.main()
