"""Offline enrollment with disposable keys and two ordinary temporary directories."""
import json
import os
import tempfile
import unittest
from contextlib import ExitStack, nullcontext
from functools import partial
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import paramiko
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
import member_seed as seed
from member_entry import read_roster
from member_linux import Rejected
from member_registry import Registry, STATE
from member_roster import decode, LIMIT


class Commission(unittest.TestCase):
    def setUp(self):
        self.ids = str(uuid4()), str(uuid4())
        keys = [paramiko.ECDSAKey.generate() for _ in range(3)]
        self.rows = [dict(person=str(uuid4()), uid=21001+i, publicKey=k.get_name()+' '+k.get_base64())
                     for i, k in enumerate(keys)]
        self.public = {r['person']: k.asbytes() for r, k in zip(self.rows, keys)}
        self.document = dict(version=1, computer=self.ids[0], workspace=self.ids[1], members=self.rows)
        self.data = json.dumps(self.document).encode()

    def test_strict_public_document(self):
        members, keys = decode(self.data, *self.ids)
        self.assertEqual(keys, self.public)
        self.assertEqual(members, [dict(person=r['person'], uid=r['uid']) for r in self.rows])
        a, b, c = self.rows
        key = a['publicKey']
        changes = [dict(version=True), dict(version=1.0), dict(workspace=self.ids[0]), dict(extra=1),
                   dict(computer=str(uuid4())), dict(members=[a,b])]
        for field in [dict(person=self.ids[1]), dict(person=b['person']), dict(uid=b['uid']), dict(uid=True),
                      dict(secret='forbidden'), *[dict(publicKey=x) for x in (key+' note', key+'=',
                      'ssh-ed25519 '+key.split()[1], b['publicKey'], 'command=foo '+key, 'invalid')]]:
            changes.append(dict(members=[{**a, **field}, b, c]))
        bad = [json.dumps({**self.document, **change}).encode() for change in changes]
        bad += [self.data+b' '*LIMIT, self.data+b'\xff', self.data.replace(b'"uid":', b'"uid":1,"uid":'),
                self.data.replace(b'"version":', b'"version":1,"version":')]
        for data in bad:
            with self.assertRaisesRegex(Rejected, '^roster$') as error:
                decode(data, *self.ids)
            self.assertIsNone(error.exception.__context__)
        with self.assertRaises(Rejected):
            decode(self.data, *reversed(self.ids))

    def test_mixed_ed25519_and_p256(self):
        key = Ed25519PrivateKey.generate().public_key().public_bytes(Encoding.OpenSSH, PublicFormat.OpenSSH)
        self.rows[0]['publicKey'] = key.decode('ascii')
        _, keys = decode(json.dumps(self.document).encode(), *self.ids)
        parsed = paramiko.Ed25519Key(data=keys[self.rows[0]['person']])
        self.assertEqual(parsed.get_base64(), key.decode().split()[1])

    def test_ack_only_once_after_publication(self):
        from contextlib import redirect_stdout
        from io import StringIO
        from member_entry import commission_from_pipe
        with ExitStack() as stack, redirect_stdout(StringIO()) as output:
            registry, _ = self.trial(stack)
            def send():
                rd, wr = os.pipe()
                stack.callback(os.close, rd)
                with os.fdopen(wr, 'wb') as pipe:
                    pipe.write(self.data)
                commission_from_pipe(rd, *self.ids)
            send()
            self.assertEqual(registry.load(), self.public)
            with self.assertRaises(Rejected):
                send()
            self.assertEqual(output.getvalue(), 'commissioned-v2\n')

    def test_pipe_requires_eof_within_bound(self):
        for close, limit, ok in [(True, LIMIT, True), (False, LIMIT, False), (True, 16, False)]:
            with ExitStack() as stack:
                rd, wr = os.pipe()
                stack.callback(os.close, rd)
                os.write(wr, self.data)
                if close:
                    os.close(wr)
                else:
                    stack.callback(os.close, wr)
                if ok:
                    self.assertEqual(read_roster(rd, limit), self.data)
                else:
                    with self.assertRaises(ValueError):
                        read_roster(rd, limit, timeout=0.05)

    def trial(self, stack):
        root = Path(stack.enter_context(tempfile.TemporaryDirectory())).resolve()
        directory = root / 'registry'
        directory.mkdir(mode=0o700)
        factory = partial(Registry, directory=directory, owner=os.geteuid())
        members, _ = decode(self.data, *self.ids)
        registry = factory(self.ids[0], members, workspace=self.ids[1])
        fds = []
        for path in (root / 'dsh', root / 'work'):
            path.mkdir(mode=0o700)
            fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
            stack.callback(os.close, fd)
            fds.append(fd)
        def create(rows):
            self.assertFalse((directory / STATE).exists())
            seed._seed(rows, *fds, owner=os.geteuid(), assign=lambda *_: None)
        stack.enter_context(patch.object(seed, 'Registry', factory))
        stack.enter_context(patch.object(seed, 'exclusive_guest', nullcontext))
        stack.enter_context(patch.object(seed, '_seed_volumes', side_effect=create))
        stack.enter_context(patch.object(seed, 'prepared', return_value=None))
        return registry, root

    def test_publish_only_after_both_volumes_and_never_repeat(self):
        with ExitStack() as stack:
            registry, root = self.trial(stack)
            with self.assertRaises(Rejected):
                seed.commission(self.data, *reversed(self.ids))
            seed._seed_volumes.assert_not_called()
            seed.commission(self.data, *self.ids)
            self.assertEqual(registry.load(), self.public)
            for name in ('dsh', 'work'):
                self.assertEqual({p.name for p in (root/name/'members').iterdir()}, set(self.public))
            with self.assertRaises(Rejected):
                seed.commission(self.data, *self.ids)
            seed._seed_volumes.assert_called_once()
            self.assertEqual(registry.load(), self.public)

    def test_interruption_preserves_volumes_without_publishing(self):
        with ExitStack() as stack:
            registry, root = self.trial(stack)
            seed.prepared.side_effect = OSError('interrupted')
            with self.assertRaises(Rejected):
                seed.commission(self.data, *self.ids)
            seed.prepared.side_effect = None
            with self.assertRaises(Rejected):
                seed.commission(self.data, *self.ids)
            with self.assertRaises(Rejected):
                registry.load()
            self.assertTrue((root/'work'/'members').is_dir())
            self.assertFalse(list(registry.directory.iterdir()))
