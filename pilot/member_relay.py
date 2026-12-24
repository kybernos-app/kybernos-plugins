"""One private Unix socket per member, relayed to that member's Kaby only. Nothing is parsed or logged.

The trusted supervisor injects what touches the machine:
  dial(row)     called on a fresh thread per connection, returns a connected socket, bounds its own delay;
  verify(rows)  member_linux.inspect(rows), before the first socket exists.
Any process with the supervisor's uid can connect: the caller authenticates people before using a path.
Failures raise member_linux.Rejected with a fixed code, never the text of the original error.
"""
import ctypes
import os
import select
import socket
import stat
import sys
import threading
import time
from contextlib import ExitStack, contextmanager
from pathlib import Path

import member_linux
from member_linux import require, start_time
from member_runtime import step

CLONE_NEWNET = 0x40000000
TARGET = ('127.0.0.1', 3081)
DIAL = 2
LIMIT = 64
CHUNK = 65536
TICK = 0.1
STOP = 5


class Disposable(threading.Thread):
    """Serves one connection, then ends. Its network namespace may change and is never restored."""


def linux_dial(row):
    require(sys.platform == 'linux', 'linux-required')
    require(isinstance(threading.current_thread(), Disposable), 'disposable-thread')
    proc = Path('/proc') / str(row['pid'])
    require(start_time(proc) == row['start'], 'stale-pid')
    fd = os.open(proc / 'ns/net', os.O_RDONLY | os.O_CLOEXEC)
    try:
        # Same process on both sides of the open, so the descriptor is not that of a reused PID.
        require(start_time(proc) == row['start'], 'stale-pid')
        member = os.fstat(fd)
        for host in ('/proc/1/ns/net', '/proc/self/ns/net'):
            require(not os.path.samestat(member, os.stat(host)), 'host-network')
        # os.setns needs Python 3.12. The call only moves the calling thread.
        if ctypes.CDLL(None, use_errno=True).setns(fd, CLONE_NEWNET):
            raise OSError(ctypes.get_errno(), 'setns')
        require(os.path.samestat(member, os.stat('/proc/thread-self/ns/net')), 'member-network')
    finally:
        os.close(fd)
    upstream = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        upstream.settimeout(DIAL)
        upstream.connect(TARGET)
        upstream.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    except BaseException:
        upstream.close()
        raise
    return upstream


def pump(client, upstream, stopping):
    """Each direction holds one chunk at most: a slow side makes the other wait. Any error ends both."""
    peers = {client: upstream, upstream: client}
    # Read from the key, not yet written to its peer. None once its end of stream was passed on.
    pending = {client: b'', upstream: b''}
    for sock in peers:
        sock.setblocking(False)
    while not stopping.is_set() and any(data is not None for data in pending.values()):
        poller = select.poll()
        watched = {}
        for sock, peer in peers.items():
            events = (select.POLLIN if pending[sock] == b'' else 0) | (select.POLLOUT if pending[peer] else 0)
            # A hangup is always reported: only watch for it alone where it is acted upon below.
            if events or (sock is client and pending[client] is None):
                poller.register(sock, events)
                watched[sock.fileno()] = sock
        # Revocation shuts both sockets down, which wakes this call. The timeout is only a safety net.
        for fd, got in poller.poll(1000):
            sock = watched[fd]
            peer = peers[sock]
            failed = got & ~(select.POLLIN | select.POLLOUT)
            if failed and sock is client and pending[client] is None:
                # Not a half close: nobody is left to read the answer.
                return
            try:
                if pending[peer] and (failed or got & select.POLLOUT):
                    pending[peer] = pending[peer][sock.send(pending[peer]):]
                if pending[sock] == b'' and (failed or got & select.POLLIN):
                    data = sock.recv(CHUNK)
                    pending[sock] = data or None
                    if not data:
                        shut(peer, socket.SHUT_WR)
            except BlockingIOError:
                pass


def shut(sock, how):
    try:
        sock.shutdown(how)
    except OSError:
        # The peer is already gone.
        pass


class Relay:
    """One member. The lock guards the table and every close, so that cut() never hits a reused descriptor."""
    def __init__(self, row, listener, dial):
        self.row = row
        self.listener = listener
        self.dial = dial
        self.lock = threading.Lock()
        self.stopping = threading.Event()
        self.sockets = {}
        self.acceptor = threading.Thread(target=self.accept, daemon=True)

    def start(self):
        self.listener.listen(LIMIT)
        self.acceptor.start()

    def accept(self):
        poller = select.poll()
        poller.register(self.listener, select.POLLIN)
        while not self.stopping.is_set():
            try:
                if poller.poll(TICK * 1000):
                    self.admit(self.listener.accept()[0])
            except OSError:
                # Out of descriptors, for example: keep the member's other connections.
                self.stopping.wait(TICK)

    def admit(self, client):
        thread = Disposable(target=self.serve, args=(client,), daemon=True)
        with self.lock:
            if not self.stopping.is_set() and len(self.sockets) < LIMIT:
                try:
                    # The thread needs this lock before it touches the table.
                    thread.start()
                    self.sockets[thread] = [client]
                    return
                except RuntimeError:
                    pass
        client.close()

    def serve(self, client):
        thread = threading.current_thread()
        try:
            upstream = self.dial(dict(self.row))
            with self.lock:
                self.sockets[thread].append(upstream)
            # Checks stopping first: access may have been revoked during the dial.
            pump(client, upstream, self.stopping)
        except Exception:
            # The client only sees a closed connection.
            pass
        finally:
            with self.lock:
                for sock in self.sockets.pop(thread):
                    sock.close()

    def cut(self):
        with self.lock:
            self.stopping.set()
            for sockets in self.sockets.values():
                for sock in sockets:
                    shut(sock, socket.SHUT_RDWR)
            return list(self.sockets)

    def stop(self):
        """Final, and safe to call again. Returns once every connection is closed."""
        threads = self.cut()
        self.acceptor.join()
        # Also drops the connections that were never accepted.
        self.listener.close()
        deadline = time.monotonic() + STOP
        for thread in threads:
            thread.join(max(0, deadline - time.monotonic()))
        require(not any(thread.is_alive() for thread in threads), 'relay-stop')


def check_directory(directory):
    require(isinstance(directory, Path) and directory.is_absolute(), 'directory')
    meta = directory.lstat()
    require(stat.S_ISDIR(meta.st_mode) and meta.st_uid == os.geteuid() and
            stat.S_IMODE(meta.st_mode) == 0o700, 'private-directory')


def remove(path, created):
    try:
        meta = path.lstat()
    except FileNotFoundError:
        return
    require(stat.S_ISSOCK(meta.st_mode) and os.path.samestat(meta, created), 'foreign-socket')
    path.unlink()


def bind(stack, path):
    listener = stack.enter_context(socket.socket(socket.AF_UNIX, socket.SOCK_STREAM))
    listener.setblocking(False)
    # Fails when the name exists: nothing is ever replaced.
    listener.bind(str(path))
    stack.callback(step, 'socket-remove', remove, path, path.lstat())
    # Connections are refused until listen(), so the final mode always comes first.
    path.chmod(0o600)
    return listener


@contextmanager
def relays(rows, directory, *, dial=linux_dial, verify=member_linux.inspect):
    """Yield (paths, revoke). revoke(person) is final for this context."""
    step('runtime-identity', member_linux.roster, rows)
    require(callable(dial) and callable(verify), 'callbacks')
    rows = [dict(row) for row in rows]
    step('directory', check_directory, directory)
    step('verify', verify, [dict(row) for row in rows])
    members, paths = {}, {}

    def revoke(person):
        require(type(person) is str and person in members, 'person')
        members[person].stop()

    # ExitStack goes on when one cleanup fails, then raises.
    with ExitStack() as stack:
        for row in rows:
            path = directory / (row['person'] + '.sock')
            members[row['person']] = Relay(row, step('socket-bind', bind, stack, path), dial)
            paths[row['person']] = str(path)
        # All three names are held before the first connection is accepted.
        for relay in members.values():
            step('relay-start', relay.start)
            stack.callback(relay.stop)
        try:
            yield paths, revoke
        finally:
            # Everyone first: a slow stop() must not leave another member connected.
            for relay in members.values():
                relay.cut()
