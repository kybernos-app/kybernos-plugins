"""Real SSH handshakes over local socket pairs, with a simulated Linux guest."""
import socket
import json
import os
from functools import partial
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, HTTPServer
import subprocess
import sys
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, nullcontext
from pathlib import Path
from queue import Queue
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import paramiko as ssh
from member_linux import Rejected
from member_access import serve_connection
from member_supervisor import local_gate, supervise
from member_service import run_service
from member_registry import Registry
from member_seed import commission
from member_watch import watching
import member_runtime as runtime


class Sessions(unittest.TestCase):
    def setUp(self):
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        self.host = ssh.ECDSAKey.generate()
        self.people = getattr(self, 'roster', None) or [str(uuid4()) for _ in range(3)]
        self.members = [dict(person=p, uid=21001+i) for i, p in enumerate(self.people)]
        self.keys = {p: ssh.ECDSAKey.generate() for p in self.people}
        self.public = {p: key.asbytes() for p, key in self.keys.items()}
        self.live = set(self.people)
        self.ids = []
        self.created = {}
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
            self.created[cid] = argv
            self.pids[cid] = str(500+len(self.ids))
            return cid
        if op == 'inspect':
            return self.pids[argv[-1]]
        if op == 'rm':
            self.removed.append(argv[-1])
        self.assertIn(op, ('start', 'rm'))
        return ''

    def bridge(self, cid, channel):
        self.started.append(cid)
        channel.sendall(b'ready')
        return lambda: self.stopped.append(cid)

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
            cid = self.started[-1]
            self.assertNotIn(cid, self.ids[:3])
            argv = self.created[cid]
            self.assertEqual(argv[2:2+len(runtime.LIMITS)], list(runtime.LIMITS))
            self.assertEqual(argv[argv.index('--memory')+1], '256m')
            self.assertEqual(argv.count('--mount'), 2)
            self.assertIn(runtime.BIND.format('dsh', person), argv)
            self.assertEqual(argv[-5:], ['-i', '--entrypoint', '/bin/sh', 'sha256:'+'f'*64, '-i'])
            self.assertIn(f'{uid}:{uid}', argv)
            self.assertIn(runtime.BIND.format('work', person), argv)
        self.live.remove(self.people[1])
        self.access.recheck()
        self.assertEqual(self.stopped, [self.ids[4]])
        self.assertEqual(self.removed, self.stopped)
        self.assertEqual(channels[1][1].recv(1), b'')
        for i in (0, 2):
            args, ch = channels[i]
            args[2].sendall(b'ok')
            self.assertEqual(ch.recv(2), b'ok')
        self.live.add(self.people[1])
        with self.assertRaises(ssh.AuthenticationException):
            self.pair(self.people[1], self.keys[self.people[1]])
        self.stack.close()
        self.assertCountEqual(self.stopped, self.ids[3:])
        self.assertEqual(self.removed, self.stopped + self.ids[:3][::-1])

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
        self.assertEqual(self.stopped, [self.ids[3]])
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
        self.assertEqual(self.stopped, [self.ids[3]])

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
        self.assertEqual(self.stopped, [self.ids[3]])

    def test_failed_cleanup_blocks_reentry_until_successful_retry(self):
        docker = self.docker
        attempts = []
        def flaky(argv):
            if argv[1] == 'rm':
                attempts.append(argv[-1])
                if len(attempts) == 1:
                    raise OSError('fixture')
            return docker(argv)
        self.docker = flaky
        self.boot()
        person = self.people[0]
        args, _ = self.shell(person)
        detach = self.attach(*args)
        with self.assertRaisesRegex(Rejected, 'close'):
            detach()
        args, _ = self.shell(person)
        with self.assertRaisesRegex(Rejected, 'shell-busy'):
            self.attach(*args)
        self.access.recheck()
        self.assertEqual(attempts, [self.ids[3]]*2)
        self.assertEqual(self.stopped, [self.ids[3]])
        args, _ = self.shell(person)
        self.attach(*args)()
        self.assertEqual(self.removed, self.ids[3:])

    def test_revoke_during_create_never_starts_client(self):
        docker = self.docker
        def revoke(argv):
            result = docker(argv)
            if argv[1] == 'create' and '/bin/sh' in argv:
                self.access.revoke(self.people[0])
            return result
        self.docker = revoke
        self.boot()
        args, _ = self.shell(self.people[0])
        with self.assertRaisesRegex(Rejected, 'revoked'):
            self.attach(*args)
        self.assertFalse(self.started)
        self.assertEqual(self.removed, [self.ids[3]])

    def test_shared_roster_cuts_both_protocols(self):
        peers = Queue()
        def dial(row):
            local, remote = socket.socketpair()
            peers.put((row, remote))
            return local
        root = Path(self.stack.enter_context(tempfile.TemporaryDirectory(dir='/tmp')))
        self.access, self.attach, paths = self.stack.enter_context(runtime.private_team(
            self.members, 'sha256:'+'f'*64, self.public, self.live.__contains__, root,
            run=self.docker, prepare=lambda _: None, verify=lambda _: None, bridge=self.bridge, dial=dial))
        links = []
        for i, person in enumerate(self.people):
            gate = self.stack.enter_context(socket.socket(socket.AF_UNIX))
            gate.settimeout(3)
            gate.connect(paths[person])
            row, peer = peers.get(timeout=3)
            self.stack.enter_context(peer)
            self.assertEqual(row['pid'], int(self.pids[self.ids[i]]))
            args, ch = self.shell(person)
            self.attach(*args)
            self.assertEqual(ch.recv(5), b'ready')
            links.append((gate, peer, ch, args[2]))
        self.live.remove(self.people[1])
        self.access.recheck()
        self.assertEqual(links[1][0].recv(1), b'')
        self.assertEqual(links[1][2].recv(1), b'')
        for i in (0, 2):
            gate, peer, ch, inbound = links[i]
            peer.sendall(b'web')
            inbound.sendall(b'ssh')
            self.assertEqual(gate.recv(3), b'web')
            self.assertEqual(ch.recv(3), b'ssh')

    def test_service_three_parallel_ssh_clients_and_one_withdrawal(self):
        self.parallel_clients(lambda *_, **kw: self.live.__contains__, None, lambda: self.live.remove(self.people[1]))

    def test_operator_retirement_while_authority_still_allows(self):
        def withdraw():
            p = self.people[1]
            self.registry().revoke(p, self.public[p])
        self.parallel_clients(lambda *_, **kw: self.live.__contains__, None, withdraw, durable=True)

    def parallel_clients(self, authorize, machine, withdraw, *, cadence=0.1, durable=False, activate=lambda *_: True,
                         beat=lambda *_: True, remaining=lambda: True):
        from contextlib import contextmanager
        from test_member_listener import LocalStream
        root = Path(self.stack.enter_context(tempfile.TemporaryDirectory(dir='/tmp')))
        registry_dir = Path(self.stack.enter_context(tempfile.TemporaryDirectory(dir='/tmp'))).resolve()
        computer = getattr(self, 'computer', None) or str(uuid4())
        factory = partial(Registry, directory=registry_dir, owner=os.geteuid())
        workspace = getattr(self, 'workspace', None) or str(uuid4())
        self.registry = partial(factory, computer, self.members, workspace=workspace)
        rows = []
        for member in self.members:
            key = self.keys[member['person']]
            rows.append(dict(member, publicKey=key.get_name()+' '+key.get_base64()))
        document = dict(version=1, computer=computer, workspace=workspace, members=rows)
        with patch('member_seed.Registry', factory), patch('member_seed.exclusive_guest', nullcontext), \
                patch('member_seed._prepare', lambda rows: self.assertEqual(rows, self.members)):
            commission(json.dumps(document).encode(), computer, workspace)
        self.stack.enter_context(patch('member_service.Registry', factory))
        address = str(root / 'ssh')
        listener = self.stack.enter_context(LocalStream())
        pending, release, opened = threading.Event(), threading.Event(), threading.Event()
        def confirm(*args):
            pending.set()
            return release.wait(5) and activate(*args)
        def endpoint():
            listener.bind(address)
            listener.listen(6)
            opened.set()
            return listener, self.host
        retired, stop = threading.Event(), threading.Event()
        serial = threading.Lock()
        channels = {}
        def docker(argv):
            with serial:
                return self.docker(argv)
        def bridge(cid, channel):
            argv = self.created[cid]
            person, = [p for p in self.people if runtime.BIND.format('work', p) in argv]
            channels[person] = channel
            channel.sendall(person.encode())
            return lambda: self.stopped.append(cid)
        @contextmanager
        def gate(routes):
            def retire(person):
                if person == self.people[1]:
                    retired.set()
            yield 3080, retire
        team = partial(supervise, run=docker, prepare=lambda _: None, verify=lambda _: None,
                       bridge=bridge, interval=cadence, dial=lambda row: self.fail('unexpected web request'))
        source = SimpleNamespace(members=self.members, image='sha256:'+'f'*64, computer=computer, workspace=workspace,
                                 public_host=computer + '.kim.dev.kybernos.dev',
                                 api='https://kybernos-dev-server.fly.dev', machine=machine, directory=root, address='10.88.0.74',
                                 sessions={p: os.urandom(32) for p in self.people},
                                 ssh_endpoint=endpoint, healthy=lambda port: port == 3080)
        def connect(person):
            sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            sock.settimeout(4)
            sock.connect(address)
            client = ssh.Transport(sock)
            with serial:
                self.stack.callback(client.join, 2)
                self.stack.callback(client.close)
            client.start_client(timeout=4)
            self.assertEqual(client.get_remote_server_key(), self.host)
            client.auth_timeout = 4
            client.auth_publickey(person, self.keys[person])
            channel = client.open_session(timeout=4)
            channel.settimeout(4)
            channel.invoke_shell()
            self.assertEqual(channel.recv(36), person.encode())
            return channel
        notices = Queue()
        def notify(message):
            if message != 'WATCHDOG=1':
                notices.put(message)
        with ThreadPoolExecutor(max_workers=4) as pool:
            gate.healthy = lambda port: port == 3080
            service = pool.submit(run_service, source, stop, notify, team=team, interval=0.1, authorize=authorize,
                                  gateway=lambda *_: gate, activate=confirm, beat=beat)
            try:
                self.assertEqual(notices.get(timeout=5), 'READY=1')
                self.assertTrue(pending.wait(2))
                self.assertFalse(opened.is_set())
                with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as early:
                    with self.assertRaises(FileNotFoundError):
                        early.connect(address)
                release.set()
                self.assertTrue(opened.wait(15))
                clients = list(pool.map(connect, self.people, timeout=12))
                withdraw()
                self.assertTrue(retired.wait(cadence + 4))
                self.assertEqual(clients[1].recv(1), b'')
                with self.assertRaises(ssh.AuthenticationException):
                    connect(self.people[1])
                for i in (0, 2):
                    channels[self.people[i]].sendall(b'ok')
                    self.assertEqual(clients[i].recv(2), b'ok')
                self.assertTrue(remaining())
            finally:
                stop.set()
                release.set()
                service.result(timeout=12)
        self.assertEqual(notices.get(timeout=1), 'STOPPING=1')
        self.assertEqual(listener.fileno(), -1)
        self.assertCountEqual(self.stopped, self.ids[3:])
        self.assertCountEqual(self.removed, self.ids)
        self.assertEqual(len(self.ids), 6)
        for cid in self.ids[:3]:
            self.assertEqual(self.created[cid][-2:], ['--trusted-host', source.public_host])
        for cid in self.ids[3:]:
            self.assertNotIn('--trusted-host', self.created[cid])
            self.assertNotIn(source.public_host, self.created[cid])
        if durable:
            restarted = self.registry()
            self.assertEqual([restarted.holds(p, self.public[p]) for p in self.people], [True, False, True])
            with self.assertRaises(Rejected):
                restarted.load()
            # Even a new positive membership answer must not revive the old SSH key.
            with self.assertRaisesRegex(Rejected, '^service$'):
                run_service(source, threading.Event(), notify, team=team, authorize=lambda *a, **k: lambda _: True,
                            activate=lambda *_: True, beat=beat)
            self.assertTrue(notices.empty())
            self.assertEqual(len(self.ids), 6)
        else:
            self.assertEqual(self.registry().load(), self.public)

    def test_gate_through_relays_without_ssh(self):
        root = Path(self.stack.enter_context(tempfile.TemporaryDirectory(dir='/tmp')))
        home = root / 'gate'
        home.mkdir(mode=0o700)
        tickets = {os.urandom(18).hex(): p for p in self.people}
        issued = list(tickets)
        machine = os.urandom(24).hex()
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def reply(self, body, status=200):
                self.send_response(status)
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_POST(self):
                if self.path != '/v1/computer/tickets/redeem' or self.headers.get('Authorization') != 'Bearer '+machine:
                    return self.reply(b'{}', 403)
                data = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                person = tickets.pop(data['ticket'], None)
                self.reply(json.dumps(dict(ok=True, person=person)).encode() if person else b'{}', 200 if person else 410)

            def do_GET(self):
                self.reply(self.server.encode())

        controller = self.stack.enter_context(HTTPServer(('127.0.0.1', 0), Handler))
        pool = self.stack.enter_context(ThreadPoolExecutor(max_workers=8))
        pool.submit(controller.serve_forever, 0.05)
        self.stack.callback(controller.shutdown)
        def respond(peer, person):
            with peer:
                peer.settimeout(4)
                Handler(peer, ('127.0.0.1', 0), person)
        def dial(row):
            client, peer = socket.socketpair()
            pool.submit(respond, peer, row['person'])
            return client
        gate = partial(local_gate, home=home, controller=controller.server_port, machine=machine)
        sessions = {p: os.urandom(32) for p in reversed(self.people)}
        def request(path, cookie=''):
            conn = HTTPConnection('127.0.0.1', port, timeout=4)
            try:
                conn.request('GET', path, headers={'Cookie': cookie, 'Accept': 'text/html' if not cookie else 'application/json'})
                res = conn.getresponse()
                cookies = '; '.join(c.split(';')[0] for c in res.headers.get_all('Set-Cookie', []))
                return res.status, res.read(), cookies
            finally:
                conn.close()
        with supervise(self.members, 'sha256:'+'f'*64, self.public, self.live.__contains__, root,
                       gate=gate, sessions=sessions, interval=0.1, run=self.docker,
                       prepare=lambda _: None, verify=lambda _: None, dial=dial) as (access, _, port, check):
            cookies = []
            for ticket in issued:
                status, _, cookie = request('/__gate/ticket?t='+ticket)
                self.assertEqual(status, 200)
                self.assertTrue(cookie)
                cookies.append(cookie)
            calls = [pool.submit(request, '/identity', c) for c in cookies]
            self.assertEqual([f.result()[:2] for f in calls], [(200, p.encode()) for p in self.people])
            self.assertFalse(access.sessions)
            removed = threading.Event()
            cut = access.cut_route
            def observe(person):
                cut(person)
                if person == self.people[1]:
                    removed.set()
            access.cut_route = observe
            self.live.remove(self.people[1])
            self.assertTrue(removed.wait(3))
            check()
            self.assertEqual([request('/identity', c)[0] for c in cookies], [200, 401, 200])
            fresh = os.urandom(18).hex()
            tickets[fresh] = self.people[1]
            self.assertEqual(request('/__gate/ticket?t='+fresh)[0], 403)
        self.assertEqual(self.removed, self.ids[::-1])
        self.assertFalse(list(root.glob('*.sock')))

    def test_watch_failure_revokes_all(self):
        self.boot()
        failure = threading.Event()
        def fail():
            failure.set()
            raise RuntimeError('private detail')
        with self.assertRaisesRegex(Rejected, '^member-watch$'):
            with watching(self.access, interval=0.1):
                self.access.recheck = fail
                self.assertTrue(failure.wait(3))
        self.assertFalse(self.access.keys)

    def test_three_binary_streams_and_process_revocation(self):
        from member_bridge import bridge
        children = []
        # Fixed echo only: input bytes are never evaluated or passed as arguments.
        echo = '''import os, sys
os.write(2, sys.argv[1].encode())
while True:
    block = os.read(0, 4096)
    if not block: break
    sys.stdout.buffer.write(block)
    sys.stdout.buffer.flush()
os.write(1, b'end')
sys.exit(7)'''
        def spawn(argv, **opts):
            self.assertEqual(list(argv), [runtime.DOCKER, 'start', '-a', '-i', self.ids[-1]])
            self.assertFalse(opts.get('shell'))
            self.assertFalse({'SSH_AUTH_SOCK', 'DSH_HOME', 'HTTP_PROXY'} & set(opts['env']))
            child = subprocess.Popen([sys.executable, '-I', '-B', '-c', echo, argv[-1][0]], **opts)
            children.append(child)
            return child
        self.boot(lambda cid, ch: bridge(cid, ch, spawn=spawn))
        channels = []
        for i, p in enumerate(self.people):
            args, ch = self.shell(p)
            detach = self.attach(*args)
            self.assertEqual(ch.recv_stderr(1), str(i+4).encode())
            channels.append((ch, detach))
            ch.sendall(bytes([i]) + bytes(range(256))*1024)
        for i, (ch, _) in enumerate(channels):
            self.assertEqual(ch.makefile('rb').read(262145), bytes([i])+bytes(range(256))*1024)
        self.access.revoke(self.people[1])
        self.assertIsNotNone(children[1].poll())
        self.assertEqual(self.removed, [self.ids[4]])
        for i in (0, 2):
            ch, detach = channels[i]
            self.assertIsNone(children[i].poll())
            ch.sendall(b'peer')
            ch.shutdown_write()
            self.assertEqual(ch.makefile('rb').read(), b'peerend')
            self.assertTrue(ch.status_event.wait(3))
            self.assertEqual(ch.recv_exit_status(), 7)
            detach()
            self.assertEqual(children[i].poll(), 7)
        self.assertCountEqual(self.removed, self.ids[3:])


if __name__ == '__main__':
    unittest.main()
