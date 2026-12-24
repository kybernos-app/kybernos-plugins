"""Read-only prerequisites, not authorization to open SSH. Run on the Linux guest.

Trusted supervisor supplies three JSON records on stdin, each with person (UUID),
uid (also primary gid), pid and start (field 22 from /proc/PID/stat at launch).
One private bind per member per dedicated data volume. No secret or argv reads.
"""
import json
import os
import stat
import sys
from pathlib import Path
from uuid import UUID


class Rejected(Exception):
    pass


def require(ok, code):
    if not ok:
        raise Rejected(code)


def roster(rows):
    require(type(rows) is list and len(rows) == 3, 'member-count')
    for row in rows:
        require(type(row) is dict and set(row) == {'person', 'pid', 'start', 'uid'}, 'record')
        require(all(type(row[k]) is int and row[k] > 0 for k in ('pid', 'start', 'uid')),
                'numeric-identity')
        require(row['pid'] > 1 and 1000 <= row['uid'] < 65534, 'reserved-account')
        person = row['person']
        require(type(person) is str and str(UUID(person)) == person and UUID(person).int, 'person')
    for key in ('person', 'pid', 'uid'):
        require(len({row[key] for row in rows}) == 3, 'duplicate-' + key)


def mounts(text):
    entries = {}
    for line in text.splitlines():
        left, right = line.split(' - ', 1)
        fields = left.split()
        path = fields[4]
        require(path not in entries, 'stacked-mount')
        entries[path] = (fields[2], fields[3], set(fields[5].split(',')), right.split()[0])
    return entries


def volumes(text):
    host = mounts(text)
    result = {}
    for name in ('dsh', 'work'):
        path = '/srv/kybernos/data/' + name
        require(path in host, 'missing-persistent-mount')
        dev, root, _, kind = host[path]
        require(kind in ('ext4', 'xfs') and root == '/' and dev != host['/'][0], 'volume-source')
        result['/data/' + name] = dev
    require(len(set(result.values())) == 2, 'shared-device')
    return result


def check_mounts(text, devices, person):
    seen = set()
    for path, (dev, root, flags, kind) in mounts(text).items():
        require(not any(s in root or s in path for s in ('docker.sock', 'incus/sock', 'kybernos-apps', 'shares.sqlite')),
                'control-mount')
        if path in devices:
            require(dev == devices[path] and root == '/members/' + person, 'member-source')
            require({'rw', 'nodev', 'nosuid'} <= flags and kind in ('ext4', 'xfs'), 'member-options')
            seen.add(path)
        else:
            require(dev not in devices.values() and path != '/data' and not path.startswith('/data/'), 'extra-data-mount')
    require(seen == set(devices), 'missing-private-bind')


def check_status(text, uid, mapping, groups):
    fields = dict(line.split(':', 1) for line in text.splitlines() if ':' in line)
    for field in ('Uid', 'Gid'):
        require(fields[field].split() == [str(uid)] * 4, 'wrong-' + field)
    require(set(fields['Groups'].split()) <= {str(uid)}, 'supplementary-groups')
    for field in ('CapEff', 'CapPrm', 'CapInh', 'CapAmb'):
        require(int(fields[field], 16) == 0, 'capabilities')
    require(fields['NoNewPrivs'].strip() == '1', 'privilege-escalation')
    for table in (mapping, groups):
        mapped = []
        for line in table.splitlines():
            inside, outside, count = map(int, line.split())
            if outside <= uid < outside + count:
                mapped.append(inside + uid - outside)
        require(len(mapped) == 1 and mapped[0] > 0, 'root-or-unmapped')


def start_time(proc):
    # comm can contain whitespace and right parentheses.
    return int((proc / 'stat').read_text().rsplit(')', 1)[1].split()[19])


def namespaces(proc):
    return {name: os.readlink(proc / 'ns' / name) for name in ('net', 'pid', 'mnt')}


def check_listener(proc, uid):
    # The current computer image binds DSH to 127.0.0.1:3081. A namespace-wide
    # listener is not proof of process ownership without the matching socket fd.
    listeners = []
    for family in ('tcp', 'tcp6'):
        lines = (proc / 'net' / family).read_text().splitlines()
        require(lines and 'local_address' in lines[0] and 'inode' in lines[0], 'socket-table')
        for line in lines[1:]:
            fields = line.split()
            if fields[3] == '0A':
                require(family == 'tcp' and fields[1] == '0100007F:0C09' and int(fields[7]) == uid,
                        'unexpected-listener')
                listeners.append(int(fields[9]))
    require(len(listeners) == 1 and listeners[0] > 0, 'listener-count')
    sockets = {os.readlink(fd) for fd in (proc / 'fd').iterdir()}
    require('socket:[%d]' % listeners[0] in sockets, 'listener-owner')


def check_namespaces(rows):
    for name in ('net', 'pid', 'mnt'):
        require(len({ns[name] for ns in rows}) == 4, 'shared-' + name)


def check_directory(path, uid):
    meta = path.lstat()
    require(stat.S_ISDIR(meta.st_mode) and meta.st_uid == meta.st_gid == uid and
            stat.S_IMODE(meta.st_mode) == 0o700, 'private-directory')
    return meta.st_dev, meta.st_ino


def inspect(rows):
    roster(rows)
    require(sys.platform == 'linux', 'linux-required')
    devices = volumes(Path('/proc/self/mountinfo').read_text())
    spaces = [namespaces(Path('/proc/1'))]
    identities = set()
    for row in rows:
        proc = Path('/proc') / str(row['pid'])
        require(start_time(proc) == row['start'], 'stale-pid')
        require(Path(os.readlink(proc / 'exe')).name == 'node', 'unexpected-runtime')
        spaces.append(namespaces(proc))
        check_status((proc / 'status').read_text(), row['uid'], (proc / 'uid_map').read_text(),
                     (proc / 'gid_map').read_text())
        check_mounts((proc / 'mountinfo').read_text(), devices, row['person'])
        check_listener(proc, row['uid'])
        for target in devices:
            expected = Path('/srv/kybernos' + target) / 'members' / row['person']
            source = check_directory(expected, row['uid'])
            require(source not in identities and source == check_directory(proc / 'root' / target[1:], row['uid']),
                    'directory-mismatch')
            identities.add(source)
    check_namespaces(spaces)
    for row, original in zip(rows, spaces[1:]):
        proc = Path('/proc') / str(row['pid'])
        require(namespaces(proc) == original and start_time(proc) == row['start'], 'runtime-changed')


if __name__ == '__main__':
    try:
        data = sys.stdin.buffer.read(4097)
        require(len(data) <= 4096, 'oversized-input')
        inspect(json.loads(data))
    except Rejected as error:
        sys.exit('BLOCK: ' + str(error))
    except (OSError, ValueError, KeyError, IndexError, TypeError, RecursionError):
        sys.exit('BLOCK: unreadable or incomplete evidence')
    print('Prerequisites only: three identities, namespaces, TCP listeners and data mounts. SSH remains unverified.')
