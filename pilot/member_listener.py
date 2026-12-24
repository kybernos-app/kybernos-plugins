"""Accept SSH clients on a socket the operator already bound and set listening. No bind, key file or log here.

  with listening(listener, host_key, access, attach) as check_ssh: ...
The listener belongs to this context as soon as it is passed: it is closed on every exit, refusals included.
check_ssh() is True only while new clients are accepted. A client that fails only loses its own connection.
serve(sock, host_key, access, attach) runs on one thread per client and bounds its own negotiation.
Failures raise member_linux.Rejected('listener'), never the text of the original error.
Paramiko keeps its own loggers: the supervisor decides where they go.
"""
import socket
import threading
import time
from contextlib import contextmanager

from member_access import KINDS, quiet, serve_connection
from member_linux import require
from member_relay import shut
from member_runtime import step

CODE = 'listener'
TICK = 0.2
# Longer than one bridge stop (7 s) and one Docker removal (10 s), well inside the 45 s of the unit.
STOP = 20


def check_arguments(listener, host_key, access, limit, serve):
    require(listener.type == socket.SOCK_STREAM, CODE)
    # Any nonzero value: BSD systems return the flag itself, not 1.
    require(listener.getsockopt(socket.SOL_SOCKET, socket.SO_ACCEPTCONN) != 0, CODE)
    kind = KINDS.get(host_key.get_name())
    require(kind is not None and type(host_key) is kind and host_key.can_sign(), CODE)
    # A member must never be able to impersonate the guest with their own SSH key.
    public = host_key.asbytes()
    with access.lock:
        require(len(access.keys) == 3 and public not in access.keys.values(), CODE)
    require(type(limit) is int and 3 <= limit <= 12 and callable(serve), CODE)


class Listener:
    """The lock guards the table: a client is counted from its admission until its socket is closed."""
    def __init__(self, listener, limit, serve):
        self.listener = listener
        self.limit = limit
        self.serve = serve
        self.lock = threading.Lock()
        self.stopping = threading.Event()
        self.failed = threading.Event()
        self.clients = {}
        # Daemon, like the workers: a blocked one must not keep the supervisor process alive.
        self.acceptor = threading.Thread(target=self.accept, name=CODE, daemon=True)

    def start(self):
        self.listener.settimeout(TICK)
        self.acceptor.start()

    def check(self):
        return self.acceptor.is_alive() and not self.failed.is_set() and not self.stopping.is_set()

    def accept(self):
        try:
            while not self.stopping.is_set():
                try:
                    client = self.listener.accept()[0]
                except (socket.timeout, ConnectionAbortedError):
                    # Aborted: that client left before its turn. Anyone can do it, so it is not a failure.
                    continue
                self.admit(client)
        except BaseException:
            # Even SystemExit: this thread must not end while check() still answers True.
            self.failed.set()

    def admit(self, client):
        try:
            with self.lock:
                if not self.stopping.is_set() and len(self.clients) < self.limit:
                    thread = threading.Thread(target=self.work, args=(client,), daemon=True)
                    # The thread needs this lock before it touches the table.
                    thread.start()
                    self.clients[thread] = client
                    return
        except BaseException:
            client.close()
            raise
        client.close()

    def work(self, client):
        try:
            self.serve(client)
        except BaseException:
            # Nothing is reported: the client only sees a closed connection.
            pass
        finally:
            quiet(client.close)
            with self.lock:
                del self.clients[threading.current_thread()]

    def stop(self):
        """Every client first, then one deadline for all the threads."""
        deadline = time.monotonic() + STOP
        with self.lock:
            # Under the lock: no client can be admitted after this copy.
            self.stopping.set()
            clients = dict(self.clients)
        for client in clients.values():
            shut(client, socket.SHUT_RDWR)
        threads = [self.acceptor, *clients]
        for thread in threads:
            thread.join(max(0, deadline - time.monotonic()))
        if any(thread.is_alive() for thread in threads):
            self.failed.set()


@contextmanager
def listening(listener, host_key, access, attach, *, limit=12, serve=serve_connection):
    """Yield check_ssh(). Leave it before the team closes: attach() must still work while clients end."""
    require(isinstance(listener, socket.socket), CODE)
    with listener:
        step(CODE, check_arguments, listener, host_key, access, limit, serve)
        server = Listener(listener, limit, lambda client: serve(client, host_key, access, attach))
        step(CODE, server.start)
        try:
            yield server.check
        except BaseException:
            # The error of the body wins over a failure of the listener.
            quiet(server.stop)
            raise
        step(CODE, server.stop)
        require(not server.failed.is_set(), CODE)
