"""Static guest unit entry and a separate, explicit offline commissioning mode."""
import hashlib
import os
import select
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
    'member_activation.py',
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
    'member_roster.py',
    'member_runtime.py',
    'member_seed.py',
    'member_service.py',
    'member_supervisor.py',
    'member_watch.py',
)
GATE_ROOT = Path('/opt/kybernos-gate')
# Everything core/guest.mjs imports locally, itself included. Sorted: the digest depends on this order.
GATE_FILES = (
    'apps.mjs',
    'business.mjs',
    'config.mjs',
    'control.mjs',
    'dsh-session.mjs',
    'guest.mjs',
    'limiter.mjs',
    'page-link.mjs',
    'page.mjs',
    'password.mjs',
    'people.mjs',
    'person-header.mjs',
    'proxy.mjs',
    'revoked.mjs',
    'server.mjs',
    'session.mjs',
)
# The image builder replaces this exact line with the SHA-256 hex string. Unset refuses the start.
GATE_DIGEST = None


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


def check_gate(root, expected, *, owner=0):
    """True only if root holds exactly core/ with GATE_FILES, all safe, and their content matches expected."""
    digest = hashlib.sha256()
    try:
        directory = os.open(root, FLAGS | os.O_DIRECTORY)
        try:
            info = os.fstat(directory)
            if info.st_uid != owner or info.st_mode & 0o022 or os.listdir(directory) != ['core']:
                return False
            core = os.open('core', FLAGS | os.O_DIRECTORY, dir_fd=directory)
        finally:
            os.close(directory)
        try:
            info = os.fstat(core)
            if info.st_uid != owner or info.st_mode & 0o022 or sorted(os.listdir(core)) != sorted(GATE_FILES):
                return False
            for name in sorted(GATE_FILES):
                # Nonblocking, so that a planted FIFO cannot hang the start.
                fd = os.open(name, FLAGS | os.O_NONBLOCK, dir_fd=core)
                try:
                    info = os.fstat(fd)
                    if (not stat.S_ISREG(info.st_mode) or info.st_uid != owner or info.st_mode & 0o022 or
                            info.st_nlink != 1 or not 0 < info.st_size <= MAX_BYTES):
                        return False
                    with open(fd, 'rb', closefd=False) as stream:
                        data = stream.read(MAX_BYTES + 1)
                finally:
                    os.close(fd)
                if len(data) != info.st_size:
                    return False
                digest.update(name.encode('ascii') + b'\0' + hashlib.sha256(data).digest())
        finally:
            os.close(core)
    except OSError:
        return False
    return digest.hexdigest() == expected


def read_roster(fd, limit, timeout=3):
    """One short document on a dedicated pipe. EOF is mandatory; never wait on a terminal."""
    if not stat.S_ISFIFO(os.fstat(fd).st_mode):
        raise ValueError()
    end = time.monotonic() + timeout
    data = b''
    while len(data) <= limit:
        left = end - time.monotonic()
        if left <= 0 or not select.select([fd], [], [], left)[0]:
            break
        chunk = os.read(fd, limit + 1 - len(data))
        if not chunk:
            return data
        data += chunk
    raise ValueError()


def commission_from_pipe(fd, computer, workspace):
    from member_roster import LIMIT
    from member_seed import commission
    commission(read_roster(fd, LIMIT), computer, workspace)
    print('commissioned-v2', flush=True)


def main():
    offline = len(sys.argv) == 4 and sys.argv[1] == '--commission'
    if (sys.platform != 'linux' or os.geteuid() != 0 or
            not sys.flags.isolated or not sys.flags.dont_write_bytecode or
            sys.argv[0] != str(ROOT / 'member_entry.py')):
        return 1
    if offline:
        if any(key in os.environ for key in ('NOTIFY_SOCKET', 'WATCHDOG_USEC', 'WATCHDOG_PID')):
            return 1
    elif (len(sys.argv) != 1 or os.environ.get('NOTIFY_SOCKET') != NOTIFY or
          os.environ.get('WATCHDOG_USEC') != '30000000' or
          os.environ.get('WATCHDOG_PID', str(os.getpid())) != str(os.getpid())):
        return 1
    for path in ((ROOT.parent, ROOT) if offline else (ROOT.parent, ROOT, RUNTIME)):
        info = path.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            return 1
        if path == RUNTIME and stat.S_IMODE(info.st_mode) != 0o700:
            return 1
    # Image-owned code only. Require the site adapter here, never from site-packages.
    if not check_image(ROOT):
        return 1
    # The gateway runs these modules with node, so pin their content before any local import.
    if not check_gate(GATE_ROOT, GATE_DIGEST):
        return 1
    # A module loaded earlier, by a .pth file for example, would bypass the checked files.
    if any(name[:-len('.py')] in sys.modules for name in FILES):
        return 1
    sys.path.insert(0, str(ROOT))
    if offline:
        commission_from_pipe(0, sys.argv[2], sys.argv[3])
        return 0
    stop = Shutdown()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, stop.request)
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
