"""Offline smoke test of three private Kaby processes. Only for a new, dedicated Linux guest.

Run as root with python3 -B guest_smoke.py sha256:IMAGE_ID, next to member_runtime.py and member_linux.py.
Everything stays on the root disk and all identities are synthetic. No Gate, port, network or credential.
Existing directories are checked and kept, never overwritten. On success the containers stay in place, and a
later run checks them again. On failure only the containers created by this run are removed.
This does not certify the two data volumes, SSH, Gate or a signed-in Kaby session.
"""
import os
import re
import stat
import subprocess
import sys
import tempfile
import time
from contextlib import ExitStack
from functools import partial
from pathlib import Path

from member_linux import Rejected, check_directory, require
from member_runtime import DOCKER, create_argv, step

MEMBERS = [(f'kaby-smoke-{n}', f'00000000-0000-4000-8000-00000000000{n}', 21000 + n) for n in (1, 2, 3)]
DATA = Path('/srv/kybernos/data')
ENV = {'PATH': '/usr/bin:/bin', 'HOME': '/nonexistent', 'DOCKER_CONFIG': '/nonexistent',
       'DOCKER_HOST': 'unix:///var/run/docker.sock'}
# The status only, never the body. 0 means that nothing listens yet.
STATUS = '''fetch('http://127.0.0.1:3081/', {redirect: 'manual', signal: AbortSignal.timeout(5000)})
  .then(r => r.status, () => 0).then(s => { console.log(s); process.exit() })'''
MARK = '''const fs = require('node:fs'), me = process.argv[1];
  try { fs.writeFileSync('/data/work/.smoke-' + me, me, {flag: 'wx', mode: 0o600}) }
  catch (e) { if (e.code !== 'EEXIST') throw e }'''
# A shared directory would show the markers of the other members too.
ALONE = '''const fs = require('node:fs'), me = process.argv[1];
  const seen = fs.readdirSync('/data/work').filter(name => name.startsWith('.smoke-'));
  if (seen.join() !== '.smoke-' + me || fs.readFileSync('/data/work/' + seen[0], 'utf8') !== me) process.exit(1)'''


def docker(code, *args, timeout=30):
    done = step(code, partial(subprocess.run, (DOCKER, *args), env=ENV, cwd='/', timeout=timeout, check=True,
                              stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL))
    return step(code, done.stdout.decode, 'ascii').strip()


def layout():
    """Each parent is checked before anything is created below it. A mounted volume is refused."""
    device = Path('/').stat().st_dev
    parents = [DATA / volume / 'members' for volume in ('dsh', 'work')]
    for parent in parents:
        for path in (*reversed(parent.parents), parent):
            path.mkdir(mode=0o755, exist_ok=True)
            meta = path.lstat()
            require(stat.S_ISDIR(meta.st_mode) and meta.st_uid == 0 and not meta.st_mode & 0o022, 'unsafe-parent')
            require(meta.st_dev == device, 'not-root-disk')
        for _, person, uid in MEMBERS:
            path = parent / person
            if not os.path.lexists(path):
                path.mkdir(mode=0o700)
                os.chown(path, uid, uid)
            require(check_directory(path, uid)[0] == device, 'not-root-disk')


def seed(image, person, uid):
    """Same source as the image's entrypoint, which is not used here. Only fills an empty directory."""
    target = DATA / 'dsh/members' / person
    if any(target.iterdir()):
        require((target / 'profiles/web').is_dir(), 'missing-profile')
        return 0
    with tempfile.TemporaryDirectory(prefix='.seed-', dir=target.parent) as staging:
        fresh = Path(staging) / 'dsh'
        fresh.mkdir()
        # Docker cp rejects the plugin links into /opt. Keep them inside the image namespace.
        # Never clone an image credential or anonymous identity into a member profile.
        docker('profile-copy', 'run', '--rm', '--pull=never', '--network=none', '--read-only',
               '--log-driver=none', '--cap-drop=ALL', '--cap-add=DAC_OVERRIDE',
               '--security-opt=no-new-privileges', '--mount', f'type=bind,src={fresh},dst=/seed',
               '--entrypoint', 'cp', image, '-RP',
               *('/opt/dsh-seed/' + part for part in ('AGENTS.md', 'kybernos', 'lifecycle', 'profiles', 'skills', 'storages')),
               '/seed/', timeout=60)
        require((fresh / 'profiles/web').is_dir(), 'missing-profile')
        for folder, folders, files in os.walk(fresh):
            for entry in (*folders, *files):
                os.lchown(os.path.join(folder, entry), uid, uid)
        os.chown(fresh, uid, uid)
        fresh.chmod(0o700)
        # Atomic, and refused by the kernel if the target is no longer empty.
        fresh.rename(target)
    return 1


def wait_http(name, deadline):
    while True:
        status = docker('http-check', 'exec', name, 'node', '-e', STATUS)
        # Without a session DSH must answer, and must refuse.
        if status == '401':
            return
        require(time.monotonic() < deadline, 'http-status-' + status)
        time.sleep(1)


def smoke(image):
    require(sys.platform == 'linux', 'linux-required')
    require(os.geteuid() == 0, 'root-required')
    require(re.fullmatch('sha256:[0-9a-f]{64}', image), 'image')
    require(docker('image-missing', 'image', 'inspect', '-f', '{{.Id}}', image) == image, 'image')
    existing = set(docker('container-list', 'ps', '--all', '--format', '{{.Names}}').split())
    require(existing <= {name for name, _, _ in MEMBERS}, 'guest-not-dedicated')
    step('layout', layout)
    seeded = 0
    with ExitStack() as cleanup:
        for name, person, uid in MEMBERS:
            if name not in existing:
                cid = docker('docker-create', 'create', '--name', name, *create_argv(person, uid, image)[2:])
                require(re.fullmatch('[0-9a-f]{64}', cid), 'container-id')
                cleanup.callback(docker, 'docker-remove', 'rm', '-f', cid)
            found = docker('docker-inspect', 'inspect', '--type', 'container', '-f',
                           '{{.Image}} {{.Config.User}} {{.HostConfig.NetworkMode}}', name)
            require(found == f'{image} {uid}:{uid} none', 'changed-container')
            seeded += step('profile-seed', seed, image, person, uid)
            # Does nothing when a previous run left it running.
            docker('docker-start', 'start', name)
        deadline = time.monotonic() + 120
        for name, _, _ in MEMBERS:
            wait_http(name, deadline)
        # All markers first, so that each check could see the other two.
        for code, script in (('work-write', MARK), ('work-isolation', ALONE)):
            for name, person, _ in MEMBERS:
                docker(code, 'exec', name, 'node', '-e', script, person)
        cleanup.pop_all()
    count = len(MEMBERS)
    print(f'PASS: {count} containers running ({count - len(existing)} created, {len(existing)} reused), '
          f'{seeded} profiles seeded, {count}/{count} HTTP 401 without a session, '
          f'{count}/{count} private work directories')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('Expected one local image ID: python3 -B guest_smoke.py sha256:IMAGE_ID')
    try:
        smoke(sys.argv[1])
    except Rejected as error:
        sys.exit('BLOCK: ' + str(error))
