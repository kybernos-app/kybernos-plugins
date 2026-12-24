"""Loopback SSH contract only. No shell, system accounts, SSH agent or key files."""
import asyncio
import socket
import threading
import time
from contextlib import ExitStack, asynccontextmanager

import paramiko as ssh
import profiles


# Only this server-defined diagnostic runs. No client command text reaches a process.
PROBE = '''
const fs = require('node:fs');
const marker = fs.readFileSync('marker', 'utf8');
fs.writeFileSync('ssh-proof', marker);
for (const path of process.argv.slice(1)) {
  for (const mode of ['r', 'r+']) {
    try { fs.openSync(path, mode); process.exit(2) }
    catch (e) { if (!['EPERM','EACCES'].includes(e.code)) throw e }
  }
}
console.log(marker);
setInterval(() => {}, 60000);
'''


class Diagnostic(ssh.ServerInterface):
    # Paramiko denies shell, subsystem, env, PTY, agent, X11 and forwarding by default.
    def __init__(self, roster):
        self.roster = roster
        self.person = None
        self.channel = None

    def get_allowed_auths(self, username):
        return 'publickey'

    def check_auth_publickey(self, username, key):
        if self.roster.get(username) != key.asbytes():
            return ssh.AUTH_FAILED
        self.person = username
        return ssh.AUTH_SUCCESSFUL

    def check_channel_request(self, kind, chanid):
        if kind == 'session' and self.person in self.roster and self.channel is None:
            return ssh.OPEN_SUCCEEDED
        return ssh.OPEN_FAILED_ADMINISTRATIVELY_PROHIBITED

    def check_channel_exec_request(self, channel, command):
        if command != b'profile-check' or self.person not in self.roster or self.channel is not None:
            return False
        self.channel = channel
        return True


def pair(stack, listener, host, roster, person, key):
    # The fixture pairs exactly its own sockets; no accept loop for other clients.
    outgoing = stack.enter_context(socket.create_connection(listener.getsockname(), timeout=4))
    incoming, remote = listener.accept()
    stack.enter_context(incoming)
    assert remote == outgoing.getsockname()
    server = ssh.Transport(incoming)
    stack.callback(server.close)
    server.add_server_key(host)
    policy = Diagnostic(roster)
    server.start_server(event=threading.Event(), server=policy)
    client = ssh.Transport(outgoing)
    stack.callback(client.close)
    client.auth_timeout = 4
    client.start_client(timeout=4)
    assert client.get_remote_server_key().asbytes() == host.asbytes()
    if key is None:
        client.auth_password(person, 'fixture-only', fallback=False)
    else:
        client.auth_publickey(person, key)
    assert client.is_authenticated() and server.is_authenticated()
    return client, server, policy


def refused(listener, host, roster, person, key):
    with ExitStack() as stack:
        try:
            pair(stack, listener, host, roster, person, key)
        except ssh.AuthenticationException:
            return
        raise AssertionError('Unexpected SSH admission')


def restrict(client):
    try:
        client.open_channel('direct-tcpip', ('127.0.0.1', 1), ('127.0.0.1', 1), timeout=3)
    except ssh.ChannelException as err:
        assert err.code == ssh.OPEN_FAILED_ADMINISTRATIVELY_PROHIBITED
    else:
        raise AssertionError('SSH forwarding enabled')
    for action in (lambda ch: ch.get_pty(), lambda ch: ch.invoke_shell(),
                   lambda ch: ch.invoke_subsystem('sftp'), lambda ch: ch.exec_command('other')):
        with client.open_session(timeout=3) as ch:
            ch.settimeout(3)
            try:
                action(ch)
            except ssh.SSHException:
                assert ch.closed and client.is_authenticated()
            else:
                raise AssertionError('Unexpected SSH channel capability')


@asynccontextmanager
async def exercise(people, homes, previous_keys):
    members = tuple(people)
    mapping = dict(zip(members, homes))
    keys = {p: ssh.ECDSAKey.generate() for p in members}
    roster = {p: k.asbytes() for p, k in keys.items()}
    assert len(set(roster.values())) == len(mapping) == 3
    host = ssh.ECDSAKey.generate()
    processes = {}
    with ExitStack() as stack:
        listener = stack.enter_context(socket.socket())
        listener.bind(('127.0.0.1', 0))
        listener.listen(3)
        listener.settimeout(4)
        if previous_keys:
            assert set(previous_keys) == set(members)
            for person, old in previous_keys.items():
                refused(listener, host, roster, person, old)
            print('PASS: all previous SSH keys refused after fixture key rotation, including the readmitted member')
        previous_keys.update(keys)
        for person in members:
            for other in members:
                if person != other:
                    refused(listener, host, roster, person, keys[other])
        refused(listener, host, roster, members[0], None)
        refused(listener, host, roster, members[0], ssh.ECDSAKey.generate())
        connections = {p: pair(stack, listener, host, roster, p, keys[p]) for p in members}
        restrict(connections[members[0]][0])
        channels = {}
        try:
            for person, (client, server, policy) in connections.items():
                ch = client.open_session(timeout=4)
                ch.settimeout(4)
                ch.exec_command('profile-check')
                channels[person] = ch
                assert server.get_username() == policy.person == person and policy.channel is not None
                home = mapping[server.get_username()]
                others = [str(h / 'marker') for h in homes if h != home]
                child = await profiles.spawn(home, 43211, '-e', PROBE, *others)
                processes[person] = child
                line = await asyncio.wait_for(child.stdout.readline(), 4)
                assert line == (home.name + '\n').encode()
                policy.channel.sendall(line)
                assert ch.makefile('rb').readline() == line
                assert (home / 'ssh-proof').read_text() == home.name
            assert len({p.pid for p in processes.values() if p.returncode is None}) == 3
            print('PASS: three SSH sessions, six crossed keys denied, unknown key/password and extra capabilities refused')

            async def revoke(person):
                start = time.monotonic()
                del roster[person]
                client, server, _ = connections[person]
                child = processes[person]
                child.terminate()
                server.close()
                await asyncio.wait_for(child.wait(), 2)
                await asyncio.to_thread(client.join, 2)
                elapsed = time.monotonic() - start
                assert elapsed < 2 and child.returncode == -15 and not client.is_active() and channels[person].closed
                refused(listener, host, roster, person, keys[person])
                for peer in roster:
                    assert processes[peer].returncode is None
                    connections[peer][2].channel.sendall(b'ok')
                    assert channels[peer].makefile('rb').read(2) == b'ok'
                print(f'PASS: active SSH revoked in {elapsed*1000:.0f} ms, child exited, reconnect refused, both peers live')

            yield revoke
        finally:
            for child in processes.values():
                if child.returncode is None:
                    child.kill()
                await child.wait()
