"""Private SSH sessions on connections the supervisor already accepted. No socket, shell or process here.

The trusted supervisor injects everything that touches the machine:
  allowed(person)         True only while the member is authorized now; anything else, or a failure, refuses;
  start(person, channel)  starts the private process once, returns stop(), cleans up itself when it raises.
It waits for policy.shell_requested, calls attach(), then detach() when the channel or the process ends.
It also puts a deadline on connections that never ask for a shell: they are not tracked here.
Failures raise member_linux.Rejected with a fixed code, never the text of the original error.
"""
import threading
import time
from functools import partial
from uuid import UUID

import paramiko as ssh
from member_linux import require
from member_runtime import step

KINDS = {'ssh-ed25519': ssh.Ed25519Key, 'ecdsa-sha2-nistp256': ssh.ECDSAKey}


def check_keys(keys):
    require(type(keys) is dict and len(keys) == 3, 'member-count')
    for person, blob in keys.items():
        require(type(person) is str and str(UUID(person)) == person and UUID(person).int, 'person')
        require(type(blob) is bytes and blob, 'key')
        kind = KINDS.get(ssh.Message(blob).get_text())
        # The round trip refuses trailing bytes and any second encoding of the same key.
        require(kind is not None and kind(data=blob).asbytes() == blob, 'key')
    require(len(set(keys.values())) == 3, 'duplicate-key')


def quiet(action):
    try:
        action()
        return True
    except Exception:
        return False


class Policy(ssh.ServerInterface):
    """One connection. Its callbacks only record a request, on the Paramiko thread; attach() does the work."""
    # Paramiko denies password, exec, env, PTY, agent, X11 and forwarding by default.
    def __init__(self, access):
        self.access = access
        self.person = None
        self.key = None
        self.opened = False
        self.channel = None
        self.claimed = False
        self.shell_requested = threading.Event()

    def get_allowed_auths(self, username):
        return 'publickey'

    def check_auth_publickey(self, username, key):
        # Also called before the signature: only transport.is_authenticated() proves the identity.
        blob = key.asbytes()
        if not self.access.holds(username, blob) or not self.access.permits(username):
            return ssh.AUTH_FAILED
        self.person, self.key = username, blob
        return ssh.AUTH_SUCCESSFUL

    def check_channel_request(self, kind, chanid):
        if kind != 'session' or self.opened or not self.access.holds(self.person, self.key):
            return ssh.OPEN_FAILED_ADMINISTRATIVELY_PROHIBITED
        self.opened = True
        return ssh.OPEN_SUCCEEDED

    def check_channel_shell_request(self, channel):
        if self.channel is not None or not self.access.holds(self.person, self.key):
            return False
        self.channel = channel
        self.shell_requested.set()
        return True

    def check_channel_subsystem_request(self, channel, name):
        # The default would run a handler registered on the transport.
        return False


class Session:
    # stop and closing change only under Access.lock.
    def __init__(self, person, transport):
        self.person = person
        self.transport = transport
        self.stop = None
        self.closing = False


class Access:
    """The lock only guards the tables. allowed, start, stop and transport.close always run outside it."""
    def __init__(self, keys, allowed):
        step('keys', check_keys, keys)
        require(callable(allowed), 'allowed')
        self.keys = dict(keys)
        self.members = frozenset(keys)
        self.allowed = allowed
        self.sessions = set()
        self.lock = threading.Lock()
        self.cut_route = None
        self.cut_pending = set()

    def policy(self):
        return Policy(self)

    def holds(self, person, key):
        with self.lock:
            return key is not None and self.keys.get(person) == key

    def permits(self, person):
        try:
            return self.allowed(person) is True
        except Exception:
            return False

    def bound(self, transport, policy, channel):
        return (type(policy) is Policy and policy.access is self and
                transport.server_mode and transport.server_object is policy and transport.is_authenticated() and
                policy.shell_requested.is_set() and policy.channel is channel and
                channel.get_transport() is transport and
                policy.person is not None and transport.get_username() == policy.person)

    def attach(self, transport, policy, channel, start):
        """Start the private process and return detach().

        A wrong binding or a second call is refused and closes nothing: the transport may carry a live
        session. Any later refusal closes the transport and stops the process if it was started.
        """
        require(step('binding', self.bound, transport, policy, channel), 'binding')
        person = policy.person
        session = Session(person, transport)
        with self.lock:
            require(not policy.claimed, 'reused')
            policy.claimed = True
            # Registered before the checks, so that a concurrent revoke() or recheck() always sees it.
            self.sessions.add(session)
        try:
            self.check(session, policy)
            stop = step('start', start, person, channel)
            require(callable(stop), 'stop-callback')
            with self.lock:
                session.stop = stop
            # Again: access or the connection may have been lost while the process was starting.
            self.check(session, policy)
        except BaseException:
            self.end([session])
            raise
        return partial(self.end, [session])

    def check(self, session, policy):
        require(self.holds(policy.person, policy.key), 'revoked')
        if not self.permits(policy.person):
            self.revoke(policy.person)
            require(False, 'not-allowed')
        require(session.transport.is_authenticated() and not policy.channel.closed, 'disconnected')
        with self.lock:
            require(not session.closing, 'closed')

    def end(self, sessions):
        with self.lock:
            for session in sessions:
                session.closing = True
            self.sessions.difference_update(sessions)
        # Every transport first: a slow stop() must not leave another connection open.
        left = [session for session in sessions if not quiet(session.transport.close)]
        for session in sessions:
            with self.lock:
                stop, session.stop = session.stop, None
            if stop is not None and not quiet(stop):
                with self.lock:
                    session.stop = stop
                left.append(session)
        with self.lock:
            # Kept for another try by detach(), revoke() or recheck().
            self.sessions.update(left)
        require(not left, 'close')

    def revoke(self, person):
        """Final for this Access. An attach() still in start() stops its own process when start() returns."""
        require(person in self.members, 'person')
        with self.lock:
            if self.keys.pop(person, None) is not None:
                self.cut_pending.add(person)
            sessions = [session for session in self.sessions if session.person == person]
        self.disconnect(sessions)

    def disconnect(self, sessions):
        # A failed SSH cleanup must not prevent the independent Gate cutoff, or vice versa.
        try:
            self.end(sessions)
        finally:
            with self.lock:
                pending = tuple(self.cut_pending)
            failed = False
            for person in pending:
                if self.cut_route is not None and not quiet(partial(self.cut_route, person)):
                    failed = True
                else:
                    with self.lock:
                        self.cut_pending.discard(person)
            require(not failed, 'route-close')

    def recheck(self):
        # A removed member must be enrolled again, even if they were offline when
        # removed. An unavailable authority also fails closed for this roster.
        with self.lock:
            people = tuple(self.keys)
        denied = [person for person in people if not self.permits(person)]
        with self.lock:
            for person in denied:
                self.keys.pop(person, None)
                self.cut_pending.add(person)
            closing = [s for s in self.sessions if s.closing or s.person not in self.keys]
        self.disconnect(closing)


def serve_connection(sock, host_key, access, attach, *, timeout=10, watched=False):
    """Handle one already connected socket. A bridge closes its channel on process exit.

    Run on a dedicated thread. Only the supervised listener has an independent roster watch.
    """
    transport = ssh.Transport(sock)
    detach = None
    try:
        policy = access.policy()
        transport.add_server_key(host_key)
        transport.auth_timeout = timeout
        transport.banner_timeout = timeout
        deadline = time.monotonic() + timeout
        transport.start_server(event=threading.Event(), server=policy)
        while not policy.shell_requested.wait(0.1):
            if not transport.is_active():
                return
            require(time.monotonic() < deadline, 'ssh-timeout')
        require(time.monotonic() < deadline, 'ssh-timeout')
        channel = transport.accept(max(0, deadline - time.monotonic()))
        require(channel is not None, 'missing-channel')
        detach = attach(transport, policy, channel)
        while transport.is_active() and not channel.closed:
            transport.join(0.5)
            if not watched:
                access.recheck()
    finally:
        try:
            if detach is not None:
                detach()
        finally:
            transport.close()
