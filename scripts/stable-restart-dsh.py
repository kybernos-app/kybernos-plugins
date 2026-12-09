#!/usr/bin/env python3
"""Restart the hand-started `dsh web` listening on a port, with the binary, arguments,
environment, folder and log files it was started with. macOS only.

Nothing secret is printed or written: the environment stays in memory.

usage: python3 -I restart-dsh.py [--apply] [--port N]      (without --apply: dry run)
"""
import ctypes
import ctypes.util
import os
import signal
import struct
import subprocess
import sys
import time

PORT = int(sys.argv[sys.argv.index('--port') + 1]) if '--port' in sys.argv else 3080
APPLY = '--apply' in sys.argv


def listeners():
    out = subprocess.run(['lsof', '-nP', f'-tiTCP:{PORT}', '-sTCP:LISTEN'], capture_output=True, text=True).stdout
    return [int(x) for x in out.split()]


def procargs(pid):
    """Executable path, argv and environment as given at exec time (KERN_PROCARGS2)."""
    libc = ctypes.CDLL(ctypes.util.find_library('c'), use_errno=True)
    mib = (ctypes.c_int * 3)(1, 49, pid)
    size = ctypes.c_size_t(1 << 20)
    buf = ctypes.create_string_buffer(size.value)
    if libc.sysctl(mib, 3, buf, ctypes.byref(size), None, 0):
        raise OSError(ctypes.get_errno(), 'cannot read the process arguments')
    data = buf.raw[:size.value]
    argc = struct.unpack_from('i', data)[0]
    rest = data[4:]
    end = rest.index(b'\0')
    exe = rest[:end]
    i = end
    while i < len(rest) and rest[i] == 0:
        i += 1
    parts = rest[i:].split(b'\0')
    env = {}
    for item in parts[argc:]:
        if not item:
            break
        name, sep, value = item.partition(b'=')
        if sep:
            env[name] = value
    return exe, parts[:argc], env


def fd_path(pid, fd):
    out = subprocess.run(['lsof', '-a', '-p', str(pid), '-d', fd, '-Fn'], capture_output=True, text=True).stdout
    return next((line[1:] for line in out.splitlines() if line.startswith('n')), None)


def alive(pid):
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False


pids = listeners()
if len(pids) != 1:
    sys.exit(f'refused: {len(pids)} listeners on {PORT}')
old = pids[0]
exe, argv, env = procargs(old)
cwd = fd_path(old, 'cwd')
logs = []
for fd, fallback in (('1', '~/.dsh/logs/dsh-web.out.log'), ('2', '~/.dsh/logs/dsh-web.err.log')):
    path = fd_path(old, fd)
    logs.append(path if path and os.path.isfile(path) else os.path.expanduser(fallback))
parent = subprocess.run(['ps', '-o', 'ppid=', '-p', str(old)], capture_output=True, text=True).stdout.strip()
sandbox = ctypes.CDLL('/usr/lib/libSystem.B.dylib').sandbox_check(os.getpid(), None, 0)

print(f'running pid={old} parent={parent}')
print('binary:', exe.decode())
print('arguments:', [a.decode() for a in argv])
print('folder:', cwd)
print('logs:', [p.replace(os.path.expanduser('~'), '~') for p in logs])
print(f'environment: {len(env)} names; PATH={b"PATH" in env} DSH_HOME={b"DSH_HOME" in env} '
      f'CLAUDE names={sum(1 for k in env if k.startswith(b"CLAUDE"))}')
print('this shell is sandboxed:', bool(sandbox))

# A server that is the child of the Kybernos app (or any macOS app) is restarted by quitting and reopening that app:
# the app starts its own server again, which loads the profile as it is now.
parent_cmd = subprocess.run(['ps', '-o', 'command=', '-p', parent], capture_output=True, text=True).stdout.strip() if parent not in ('', '1') else ''
app = parent_cmd.split('/Contents/MacOS/')[0] if '.app/Contents/MacOS/' in parent_cmd else ''
if app:
    print('started by the app:', app.replace(os.path.expanduser('~'), '~'))
    if sandbox:
        sys.exit('refused: not sandboxed')
    if not APPLY:
        print('dry run: nothing was stopped or started (the app would be quit and opened again)')
        sys.exit(0)
    app_pid = int(parent)
    subprocess.run(['osascript', '-e', f'tell application "{app}" to quit'], capture_output=True, timeout=30)
    started = time.time()
    while alive(app_pid) or alive(old):
        if time.time() - started > 20:
            for pid in (app_pid, old):
                if alive(pid):
                    os.kill(pid, signal.SIGTERM)
        if time.time() - started > 45:
            sys.exit(f'refused: the app (pid {app_pid}) still runs 45 s after it was asked to quit')
        time.sleep(0.3)
    while listeners():
        if time.time() - started > 60:
            sys.exit(f'FAILED: port {PORT} still taken after the app quit')
        time.sleep(0.3)
    print(f'quit the app in {time.time() - started:.1f} s')
    subprocess.run(['open', app], capture_output=True, timeout=30)
    started = time.time()
    while len(listeners()) != 1:
        if time.time() - started > 90:
            sys.exit(f'FAILED: the app was opened again but nothing listens on {PORT} after 90 s')
        time.sleep(0.5)
    print(f'opened the app again, listening after {time.time() - started:.1f} s')
    sys.exit(0)

checks = {
    'web server arguments': b'web' in argv and str(PORT).encode() in argv,
    'enough environment': len(env) >= 10 and b'PATH' in env,
    'binary exists': os.path.isfile(exe),
    'folder exists': bool(cwd) and os.path.isdir(cwd),
    'not sandboxed': not sandbox,
    'started on its own': parent == '1',
}
failed = [name for name, ok in checks.items() if not ok]
if failed:
    sys.exit('refused: ' + ', '.join(failed))
if not APPLY:
    print('dry run: nothing was stopped or started')
    sys.exit(0)

marks = [os.path.getsize(p) if os.path.isfile(p) else 0 for p in logs]
os.kill(old, signal.SIGTERM)
started = time.time()
while alive(old) or listeners():
    if time.time() - started > 30:
        sys.exit(f'refused: pid {old} still running 30 s after SIGTERM, nothing started')
    time.sleep(0.3)
print(f'stopped pid={old} in {time.time() - started:.1f} s')

with open(logs[0], 'ab') as out, open(logs[1], 'ab') as err:
    child = subprocess.Popen(argv, executable=exe, env=env, cwd=cwd, start_new_session=True,
                             stdin=subprocess.DEVNULL, stdout=out, stderr=err)
started = time.time()
while listeners() != [child.pid]:
    if child.poll() is not None:
        sys.exit(f'FAILED: the new process ended with code {child.returncode}; see the error log')
    if time.time() - started > 60:
        sys.exit(f'FAILED: pid {child.pid} not listening after 60 s')
    time.sleep(0.5)
print(f'started pid={child.pid}, listening after {time.time() - started:.1f} s')
print('log offsets before the restart:', marks)
