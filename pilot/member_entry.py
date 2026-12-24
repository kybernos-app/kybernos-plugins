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
MAX_BYTES = 256 * 1024
FLAGS = os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC
# Everything member_service can import locally, deferred imports included, plus the seed and the site adapter.
FILES = (
    'business_bindings.py',
    'member_access.py',
    'member_authority.py',
    'member_boot.py',
    'member_bridge.py',
    'member_docker.py',
    'member_entry.py',
    'member_gateway.py',
    'member_linux.py',
    'member_listener.py',
    'member_registry.py',
    'member_relay.py',
    'member_runtime.py',
    'member_seed.py',
    'member_service.py',
    'member_supervisor.py',
    'member_watch.py',
)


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


def check_image(root, *, owner=0):
    """True only if root holds exactly FILES, all safe. Metadata only; the caller checks the ancestors."""
    try:
        directory = os.open(root, FLAGS | os.O_DIRECTORY)
        try:
            info = os.fstat(directory)
            if info.st_uid != owner or info.st_mode & 0o022 or sorted(os.listdir(directory)) != sorted(FILES):
                return False
            for name in FILES:
                # Nonblocking, so that a planted FIFO cannot hang the start.
                fd = os.open(name, FLAGS | os.O_NONBLOCK, dir_fd=directory)
                try:
                    info = os.fstat(fd)
                finally:
                    os.close(fd)
                if (not stat.S_ISREG(info.st_mode) or info.st_uid != owner or info.st_mode & 0o022 or
                        info.st_nlink != 1 or not 0 < info.st_size <= MAX_BYTES):
                    return False
        finally:
            os.close(directory)
    except OSError:
        return False
    return True


def main():
    if (sys.platform != 'linux' or os.geteuid() != 0 or
            not sys.flags.isolated or not sys.flags.dont_write_bytecode or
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
    if not check_image(ROOT):
        return 1
    # A module loaded earlier, by a .pth file for example, would bypass the checked files.
    if any(name[:-len('.py')] in sys.modules for name in FILES):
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
