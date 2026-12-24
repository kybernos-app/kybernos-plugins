"""Read back an offline guest layer without running its adapter, Docker or systemd."""
import ast
import io
import os
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

import member_entry as entry
import member_package as package


class Image(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.adapter = self.base / package.ADAPTER
        self.adapter.write_text('raise RuntimeError("never import")\ndef bindings(): pass\n')
        self.root = self.base / 'installed'
        self.root.mkdir(mode=0o755)

    def valid(self):
        return entry.check_image(self.root, owner=os.geteuid())

    def test_exact_transitive_imports_including_deferred_modules(self):
        pending = ['member_entry', 'member_seed']
        found = set()
        while pending:
            name = pending.pop()
            if name in found:
                continue
            found.add(name)
            if name == 'business_bindings':
                continue
            tree = ast.parse((package.SOURCE / (name + '.py')).read_bytes())
            for node in ast.walk(tree):
                refs = [node.module] if isinstance(node, ast.ImportFrom) else (
                    [alias.name for alias in node.names] if isinstance(node, ast.Import) else [])
                pending.extend(r for r in refs if r.startswith('member_') or r == 'business_bindings')
        self.assertCountEqual(entry.FILES, [name+'.py' for name in found])

    def test_build_reopen_and_verify_exact_layout(self):
        out = self.base / 'layer.tar'
        cmd = [sys.executable, '-B', package.__file__, self.adapter, out]
        subprocess.run(cmd, check=True, capture_output=True, timeout=5)
        self.assertNotEqual(subprocess.run(cmd, capture_output=True, timeout=5).returncode, 0)
        self.assertEqual(out.stat().st_mode & 0o777, 0o600)
        self.assertEqual(out.read_bytes(), package.layer(self.adapter))
        with tarfile.open(fileobj=io.BytesIO(out.read_bytes())) as files:
            self.assertEqual(files.getnames(), ['opt/kybernos-business/'+n for n in entry.FILES] +
                             ['etc/systemd/system/kybernos-business.service'])
            for item in files:
                self.assertEqual((item.uid, item.gid, item.mode, item.isreg()), (0, 0, 0o644, True))
                if item.name.endswith('.py'):
                    (self.root / Path(item.name).name).write_bytes(files.extractfile(item).read())
        self.assertTrue(self.valid())
        self.assertFalse(entry.check_image(self.root, owner=os.geteuid()+1))
        (self.root / '__pycache__').mkdir()
        self.assertFalse(self.valid())

    def test_missing_unsafe_or_shadowed_module_refused(self):
        for name in entry.FILES:
            if name != package.ADAPTER:
                (self.root / name).write_bytes(b'pass')
        self.assertFalse(self.valid())
        dest = self.root / package.ADAPTER
        dest.write_text('pass')
        self.assertTrue(self.valid())
        dest.chmod(0o666)
        self.assertFalse(self.valid())
        dest.chmod(0o600)
        os.link(dest, self.base / 'alias')
        self.assertFalse(self.valid())

    def test_unsafe_site_adapter_refused(self):
        self.adapter.write_text('pass')
        with self.assertRaisesRegex(ValueError, 'bindings required'):
            package.layer(self.adapter)
        dest = self.root / package.ADAPTER
        dest.symlink_to(self.adapter)
        with self.assertRaises(OSError):
            package.layer(dest)
        self.adapter.write_bytes(b'x' * (entry.MAX_BYTES + 1))
        with self.assertRaisesRegex(ValueError, 'unsafe source'):
            package.layer(self.adapter)
