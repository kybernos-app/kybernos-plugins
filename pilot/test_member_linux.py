"""Synthetic Linux evidence. No privileged operations or account lookups."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import member_linux as audit


HOST = '''1 0 8:1 / / rw - ext4 root rw
2 1 8:2 / /srv/kybernos/data/dsh rw - ext4 dsh rw
3 1 8:3 / /srv/kybernos/data/work rw - ext4 work rw'''
PRIVATE = '''1 0 0:1 / / ro - overlay root ro
2 1 8:2 /members/{person} /data/dsh rw,nodev,nosuid - ext4 dsh rw
3 1 8:3 /members/{person} /data/work rw,nodev,nosuid - ext4 work rw'''
STATUS = '''Uid: {uid} {uid} {uid} {uid}
Gid: {uid} {uid} {uid} {uid}
Groups: {uid}
CapPrm: 0000
CapEff: 0000
CapInh: 0000
CapAmb: 0000
NoNewPrivs: 1'''
MAP = '0 0 4294967295'


class Preflight(unittest.TestCase):
    def setUp(self):
        self.rows = [dict(person=str(uuid4()), pid=101+i, uid=21001+i, start=200+i) for i in range(3)]

    def test_duplicates(self):
        audit.roster(self.rows)
        for field in ('pid', 'uid', 'person'):
            rows = [r.copy() for r in self.rows]
            rows[1][field] = rows[0][field]
            with self.assertRaisesRegex(audit.Rejected, 'duplicate-' + field):
                audit.roster(rows)

    def test_shared_namespace(self):
        for field in ('net', 'pid', 'mnt'):
            for other in (0, 1):
                ns = [dict(net=i, pid=i, mnt=i) for i in range(4)]
                audit.check_namespaces(ns)
                ns[3][field] = ns[other][field]
                with self.assertRaisesRegex(audit.Rejected, 'shared-' + field):
                    audit.check_namespaces(ns)

    def test_privilege_failures(self):
        status = STATUS.format(uid=21001)
        audit.check_status(status, 21001, MAP, MAP)
        for bad in (status.replace('NoNewPrivs: 1', 'NoNewPrivs: 0'), status.replace('Groups:', 'Groups: 998'),
                    status.replace('21001', '0', 1), status.replace('CapAmb: 0000', 'CapAmb: 0001')):
            with self.assertRaises(audit.Rejected):
                audit.check_status(bad, 21001, MAP, MAP)
        for mapped in ('0 21001 1', '0 50000 65536'):
            with self.assertRaisesRegex(audit.Rejected, 'root-or-unmapped'):
                audit.check_status(status, 21001, mapped, MAP)

    def test_private_binds(self):
        devices = audit.volumes(HOST)
        for row in self.rows:
            person = row['person']
            valid = PRIVATE.format(person=person)
            audit.check_mounts(valid, devices, person)
            for bad in (valid.replace(person, str(uuid4()), 1), valid.replace('nosuid', 'suid'),
                        valid.replace('8:2', '8:3'), valid.split('\n3 ')[0],
                        valid + '\n4 1 8:2 / /backup rw - ext4 dsh rw',
                        valid + '\n4 1 0:2 /kybernos-apps/docker.sock /run/other rw - tmpfs tmpfs rw'):
                with self.assertRaises(audit.Rejected):
                    audit.check_mounts(bad, devices, person)

    def test_incus_private_mounts(self):
        # Example tags only. The supervisor reads the guest's own mount table.
        def incus(text):
            return (text.replace('8:2', '0:52').replace('8:3', '0:53')
                    .replace('ext4 dsh', 'virtiofs incus_dsh')
                    .replace('ext4 work', 'virtiofs incus_work'))

        host = incus(HOST)
        devices = audit.volumes(host)
        for row in self.rows:
            person = row['person']
            valid = incus(PRIVATE.format(person=person))
            audit.check_mounts(valid, devices, person)
            for bad in (valid.replace('incus_work', 'incus_dsh'), valid.replace('0:52', '0:54'),
                        valid.replace('virtiofs', 'ext4'), valid.replace(person, str(uuid4()), 1),
                        valid.replace('/members/' + person, '/members'), valid.replace('nodev,', ''),
                        valid + '\n4 1 0:54 / /mnt rw - virtiofs incus_work rw',
                        valid + '\n4 1 0:55 / /other rw - virtiofs untrusted rw'):
                with self.subTest(mount=bad), self.assertRaises(audit.Rejected):
                    audit.check_mounts(bad, devices, person)

        for bad in (host.replace('incus_dsh', 'incus_work'), host.replace('0:52', '0:53'),
                    host.replace('incus_dsh', ''), host.replace('incus_work', 'none'),
                    host.replace('virtiofs', 'xfs', 1),
                    host + '\n4 1 0:54 / /srv/kybernos/data/work/members rw - tmpfs tmpfs rw',
                    host + '\n4 1 0:55 / /other rw - virtiofs incus_dsh rw',
                    host.replace('work rw -', 'work ro -'), host.replace('incus_work rw', 'incus_work ro'),
                    host.replace('virtiofs', '9p')):
            with self.subTest(host=bad), self.assertRaises(audit.Rejected):
                audit.volumes(bad)

    def test_host_volume_failures(self):
        for bad in (HOST.replace('8:2', '8:1'), HOST.replace('8:2', '8:3'), HOST.replace('ext4 dsh', 'tmpfs dsh'),
                    HOST.replace('/data/work', '/data/other')):
            with self.assertRaises(audit.Rejected):
                audit.volumes(bad)

    def test_start_time(self):
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / 'stat').write_text('123 (a ) b) S ' + '0 ' * 18 + '999 123')
            self.assertEqual(audit.start_time(Path(tmp)), 999)

    def test_listener_belongs_to_process(self):
        with tempfile.TemporaryDirectory() as tmp:
            proc = Path(tmp)
            (proc / 'net').mkdir()
            (proc / 'fd').mkdir()
            header = 'sl local_address rem_address st tx_queue rx_queue tr tm->when retrnsmt uid timeout inode\n'
            line = '0: 0100007F:0C09 00000000:0000 0A 0:0 00:0 0 21001 0 1337\n'
            v4 = proc / 'net/tcp'
            v6 = proc / 'net/tcp6'
            v6.write_text(header)
            v4.write_text(header + line)
            with self.assertRaisesRegex(audit.Rejected, 'listener-owner'):
                audit.check_listener(proc, 21001)
            (proc / 'fd/7').symlink_to('socket:[1337]')
            audit.check_listener(proc, 21001)
            for bad in ('', line * 2, line.replace('0100007F', '00000000'), line.replace('21001', '21002'),
                        line.replace('0C09', '0C0A'), line.replace('1337', '1338')):
                v4.write_text(header + bad)
                with self.assertRaises(audit.Rejected):
                    audit.check_listener(proc, 21001)
            v4.write_text(header + line)
            v6.write_text(header + line.replace('0100007F', '0'*32))
            with self.assertRaisesRegex(audit.Rejected, 'unexpected-listener'):
                audit.check_listener(proc, 21001)

    def test_full_snapshot_and_pid_reuse(self):
        files = {'/proc/self/mountinfo': HOST}
        dirs = {}
        for row in self.rows:
            p = '/proc/' + str(row['pid'])
            files.update({p+'/status': STATUS.format(**row), p+'/uid_map': MAP, p+'/gid_map': MAP,
                          p+'/mountinfo': PRIVATE.format(**row)})
            for name in ('dsh', 'work'):
                dirs['/srv/kybernos/data/'+name+'/members/'+row['person']] = (row['uid'], name)
                dirs[p+'/root/data/'+name] = (row['uid'], name)
        def link(path):
            return '/bin/node' if path.name == 'exe' else str(path)
        with patch.object(audit.sys, 'platform', 'linux'), patch.object(audit.os, 'readlink', link), \
             patch.object(audit, 'check_listener') as listener, \
             patch.object(Path, 'read_text', lambda path: files[str(path)]), \
             patch.object(audit, 'check_directory', lambda path, uid: dirs[str(path)]), \
             patch.object(audit, 'start_time') as start:
            start.side_effect = [200, 201, 202] * 2
            audit.inspect(self.rows)
            self.assertEqual(listener.call_count, 3)
            start.side_effect = [200, 201, 202, 205]
            with self.assertRaisesRegex(audit.Rejected, 'runtime-changed'):
                audit.inspect(self.rows)
            start.side_effect = [200, 201, 202]
            dirs['/proc/103/root/data/work'] = (21001, 'work')
            with self.assertRaisesRegex(audit.Rejected, 'directory-mismatch'):
                audit.inspect(self.rows)


if __name__ == '__main__':
    unittest.main()
