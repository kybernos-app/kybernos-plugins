"""Periodic recheck of the member roster, even when no SSH client is connected. No disk or credential here.

Use it inside member_runtime.private_team, and call check() regularly from the supervisor loop:
  with watching(access) as check: ...
Losing one member closes only that member. A recheck that raises (a failed close) revokes everyone.
Failures raise member_linux.Rejected('member-watch'), never the text of the original error.

What allowed(person), given to Access, must guarantee:
  - a hard deadline of its own, 2 seconds at most: a blocked call cannot be interrupted from here;
  - the current answer, not a cached one: any cache age adds to the delay below;
  - calls from several threads at once: SSH connections recheck the roster too.
A late or failed answer refuses, and a refusal is final for this Access: retry inside the deadline.
All members are asked before any is closed, so a removal takes effect within about
interval + 2 * (3 * deadline) seconds, plus the time taken by the closes themselves.
"""
import threading
from contextlib import contextmanager
from functools import partial

from member_access import Access, quiet
from member_linux import require

CODE = 'member-watch'
# Longer than one full pass: three answers at their deadline, then the closes.
STOP_TIMEOUT = 30


def revoke_all(access):
    # One failed close must not keep another member connected.
    for person in access.members:
        quiet(partial(access.revoke, person))


@contextmanager
def watching(access, *, interval=1.0):
    require(isinstance(access, Access), 'access')
    require(type(interval) in (int, float) and 0.1 <= interval <= 5, 'interval')
    stop = threading.Event()
    failed = threading.Event()

    def watch():
        while not stop.wait(interval):
            try:
                if not failed.is_set():
                    access.recheck()
                    continue
            except BaseException:
                # Even SystemExit: this thread must not end silently and leave the roster unwatched.
                failed.set()
            # Repeated on each turn after a failure: Access keeps what it could not close.
            revoke_all(access)

    def check():
        require(not failed.is_set(), CODE)

    def finish():
        stop.set()
        thread.join(STOP_TIMEOUT)
        if thread.is_alive():
            failed.set()
            revoke_all(access)

    # Daemon: a blocked authority must not keep the supervisor process alive.
    thread = threading.Thread(target=watch, name=CODE, daemon=True)
    if not (quiet(access.recheck) and quiet(thread.start)):
        failed.set()
        revoke_all(access)
    check()
    try:
        yield check
    except BaseException:
        # The error of the body wins over a failure of the watch.
        finish()
        raise
    finish()
    check()
