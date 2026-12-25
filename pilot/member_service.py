"""Lifecycle of the private Business team under a service manager. No CLI, signal handler or log here.

The trusted caller owns stop, a threading.Event, and injects everything else:
  notify(message)          sends one service manager state, returns None or raises;
  b.ssh_endpoint()         only now binds and listens, transferring the socket and its in-memory host key;
  check_ssh(), b.healthy(port)  True only while they work, also after a member was removed.
Each of them needs its own deadline: a blocked call cannot be interrupted from here, only by the
watchdog of the service manager.
Any failure, teardown included, raises member_linux.Rejected('service'), never the original error.
"""
from contextlib import ExitStack
from functools import partial
from threading import Event, Lock
from time import monotonic

from member_access import serve_connection
from member_activation import activated, heartbeat
from member_authority import authority
from member_gateway import GuestGate
from member_linux import Rejected, require
from member_listener import listening
from member_registry import Registry
from member_runtime import PUBLIC_SUFFIX
from member_supervisor import linux_team

CODE = 'service'
PORT = 3080


def run_service(b, stop, notify, *, team=linux_team, interval=1.0, authorize=authority, gateway=GuestGate,
                activate=activated, beat=heartbeat):
    """Block until stop is set, then return once everything is closed."""
    try:
        _serve(b, stop, notify, team, interval, authorize, gateway, activate, beat)
        return
    except Exception:
        pass
    # Raised outside the handler, so that the original error is not kept as context.
    raise Rejected(CODE)


def _serve(b, stop, notify, team, interval, authorize, gateway, activate, beat):
    require(type(interval) in (int, float) and 0 < interval <= 5, 'interval')
    if stop.is_set():
        return
    computer = b.computer
    registry = Registry(computer, b.members, workspace=b.workspace)
    # KIM rewrites the team's browser authority to the machine's TLS name.
    # Only the operator's guest settings may supply this, never request headers.
    public_host = b.public_host
    require(type(public_host) is str and public_host == computer + PUBLIC_SUFFIX, 'origin')
    keys = registry.load()
    failed = Event()
    writes = Lock()

    def retire(person):
        try:
            with writes:
                registry.revoke(person, keys[person])
        except Exception:
            # A failed durable write requires operator intervention, never a healthy heartbeat.
            failed.set()
            raise

    machine = b.machine
    api = b.api
    current = authorize(api, machine, list(keys), on_denied=retire)
    gate = gateway(computer, public_host, b.address, machine)

    def allowed(person):
        key = keys.get(person)
        return (key is not None and registry.holds(person, key) is True and
                current(person) is True and registry.holds(person, key) is True)

    with team(b.members, b.image, keys, allowed, b.directory,
              gate=gate, sessions=b.sessions, public_host=public_host) as (access, attach, port, check):
        require(type(port) is int and port == PORT, 'port')
        if stop.is_set():
            return
        def verify(minimum):
            check()
            require(b.healthy(port) is True, 'health')
            if minimum == 3:
                access.recheck()
            require(gate.healthy(port) is True, 'gateway')
            # The watch can fail while probes or authorization checks are in flight.
            check()
            with access.lock:
                count = len(access.keys)
            require(minimum <= count <= 3, 'roster')
            require(not failed.is_set(), 'registry-write')

        verify(3)
        if stop.is_set():
            return
        with ExitStack() as stack:
            try:
                # The host needs READY to finish creation. Only the subsequent API commit permits SSH.
                notify('READY=1')
                if stop.is_set():
                    return
                confirmed = activate(api, machine, computer, stop)
                if stop.is_set():
                    return
                require(confirmed is True, 'activation')
                verify(3)
                if stop.is_set():
                    return
                listener, host_key = b.ssh_endpoint()
                check_ssh = stack.enter_context(listening(listener, host_key, access, attach,
                                                          serve=partial(serve_connection, watched=True)))
                require(check_ssh() is True, 'ssh')
                previous, sent = None, 0
                while not stop.wait(interval):
                    # Losing one or two members must not disconnect the others.
                    verify(1)
                    require(check_ssh() is True, 'ssh')
                    if stop.is_set():
                        break
                    with access.lock:
                        count = sum(1 for s in access.sessions if not s.closing and s.stop is not None
                                    and s.person in access.keys)
                    now = monotonic()
                    if previous is None or now - sent >= (1 if count != previous else 8):
                        accepted = beat(api, machine, computer, stop, count)
                        if stop.is_set():
                            break
                        require(accepted is True, 'heartbeat')
                        previous, sent = count, now
                    notify('WATCHDOG=1')
            finally:
                # Before the SSH listener closes. If this raises, the teardown still runs.
                notify('STOPPING=1')
