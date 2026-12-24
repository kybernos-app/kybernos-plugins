"""Static guest unit entry. No CLI, roster files or fallback to test bindings."""
import os
import signal
import socket
import stat
import sys
import time
from pathlib import Path

ROOT = Path('/opt/kybernos-business')
RUNTIME = Path('/run/kybernos-business')
NOTIFY = '/run/systemd/notify'


class Shutdown:
    # Do not acquire a threading.Event lock recursively from a Python signal handler.
    requested = False

    def request(self, signum, frame):
        self.requested = True

    def is_set(self):
        return self.requested

    def wait(self, interval):
        until = time.monotonic() + interval
        while not self.requested:
            remaining = until - time.monotonic()
            if remaining <= 0:
                break
            time.sleep(min(remaining, 0.1))
        return self.requested


def notify(message):
    if message not in ('READY=1', 'WATCHDOG=1', 'STOPPING=1'):
        raise ValueError('notification')
    data = message.encode('ascii')
    with socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as channel:
        channel.settimeout(1)
        if channel.sendto(data, NOTIFY) != len(data):
            raise OSError('notification')


def main():
    if (sys.platform != 'linux' or os.geteuid() != 0 or not sys.flags.isolated or
            sys.argv != [str(ROOT / 'member_entry.py')] or os.environ.get('NOTIFY_SOCKET') != NOTIFY or
            os.environ.get('WATCHDOG_USEC') != '30000000' or
            os.environ.get('WATCHDOG_PID', str(os.getpid())) != str(os.getpid())):
        return 1
    stop = Shutdown()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, stop.request)
    for path in (ROOT.parent, ROOT, RUNTIME):
        info = path.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            return 1
        if path == RUNTIME and stat.S_IMODE(info.st_mode) != 0o700:
            return 1
    # Image-owned code only. Require the site adapter here, never from site-packages.
    adapter = (ROOT / 'business_bindings.py').lstat()
    if not stat.S_ISREG(adapter.st_mode) or adapter.st_uid != 0 or adapter.st_mode & 0o022:
        return 1
    sys.path.insert(0, str(ROOT))
    from member_service import run_service
    from business_bindings import bindings
    with bindings() as source:
        if source.directory != RUNTIME:
            return 1
        run_service(source, stop, notify)
    return 0 if stop.is_set() else 1


if __name__ == '__main__':
    try:
        result = main()
    except BaseException:
        result = 1
    sys.exit(result)
