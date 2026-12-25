"""Read back an offline guest layer without running its adapter, Docker or systemd."""
import ast
import io
import json
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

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
                             ['etc/systemd/system/kybernos-business.service'] +
                             ['opt/kybernos-gate/core/'+n for n in entry.GATE_FILES])
            gate = self.base / 'kybernos-gate'
            core = gate / 'core'
            core.mkdir(parents=True)
            for item in files:
                self.assertEqual((item.uid, item.gid, item.mode, item.isreg()), (0, 0, 0o644, True))
                if item.name.endswith('.py'):
                    (self.root / Path(item.name).name).write_bytes(files.extractfile(item).read())
                elif item.name.endswith('.mjs'):
                    (core / Path(item.name).name).write_bytes(files.extractfile(item).read())
        # Load the packaged entry only, never the supplied site adapter.
        probe = '''
import runpy, os, sys
entry = runpy.run_path(sys.argv[1])
assert entry['check_gate'](sys.argv[2], entry['GATE_DIGEST'], owner=os.geteuid())
'''
        subprocess.run([sys.executable, '-I', '-B', '-c', probe, self.root/'member_entry.py', gate],
                       env={}, cwd=self.base, timeout=5, check=True)
        # Observe the actual ESM loader, not a grep of import statements. No valid input or port.
        trace = '''
import { registerHooks } from 'node:module'
import { writeSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const root = pathToFileURL(process.cwd() + '/').href
const seen = new Set()
registerHooks({ resolve (name, context, next) {
  const resolved = next(name, context)
  if (!resolved.url.startsWith('node:')) {
    if (!resolved.url.startsWith(root)) throw Error('unpackaged import')
    seen.add(resolved.url.slice(root.length))
  }
  return resolved
} })
process.on('exit', () => writeSync(1, JSON.stringify([...seen].sort())))
await import('./guest.mjs')
'''
        result = subprocess.run([shutil.which('node'), '--input-type=module', '-e', trace], cwd=core,
                                env={}, input=b'', capture_output=True, timeout=5)
        self.assertEqual((result.returncode, result.stderr), (1, b''))
        self.assertEqual(json.loads(result.stdout), list(entry.GATE_FILES))
        # Reuse the concurrent handshake trial in a fresh interpreter. Only the test
        # driver comes from the checkout; both runtime halves must come from the tar.
        trial = '''
import runpy, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import member_service, member_gateway
assert Path(member_gateway.__file__).parent == Path(sys.argv[1])
case = runpy.run_path(sys.argv[3])['Channel']
case.core = Path(sys.argv[2])
case('test_control_and_parallel_probes').debug()
'''
        subprocess.run([sys.executable, '-B', '-c', trial, self.root, core, package.SOURCE/'test_member_gateway.py'],
                       env={'PATH': os.environ['PATH']}, cwd=self.base, timeout=10, check=True)
        self.assertTrue(self.valid())
        self.assertFalse(entry.check_image(self.root, owner=os.geteuid()+1))
        (self.root / '__pycache__').mkdir()
        self.assertFalse(self.valid())

    def test_gate_content_and_layout_are_bound_to_entry(self):
        modules, digest = package.gate_snapshot()
        core = self.root / 'core'
        core.mkdir()
        for name, data in modules.items():
            (core / name).write_bytes(data)
        def valid(expected=digest):
            return entry.check_gate(self.root, expected, owner=os.geteuid())
        self.assertTrue(valid())
        self.assertFalse(valid(None))
        self.assertFalse(entry.check_gate(self.root, digest, owner=os.geteuid()+1))
        file = core / 'guest.mjs'
        file.write_bytes(b'X' + modules[file.name][1:])
        self.assertFalse(valid())
        file.write_bytes(modules[file.name])
        file.chmod(0o666)
        self.assertFalse(valid())
        with patch.object(package, 'CORE', core), self.assertRaises(ValueError):
            package.layer(self.adapter)
        file.chmod(0o644)
        self.assertTrue(valid())
        (self.root / 'node_modules').mkdir()
        self.assertFalse(valid())

    def test_gate_rejects_linked_sources_and_directories(self):
        modules, digest = package.gate_snapshot()
        core = self.base / 'original'
        core.mkdir()
        for name, data in modules.items():
            (core / name).write_bytes(data)
        alias = self.root / 'core'
        alias.symlink_to(core, target_is_directory=True)
        self.assertFalse(entry.check_gate(self.root, digest, owner=os.geteuid()))
        with patch.object(package, 'CORE', alias), self.assertRaises(ValueError):
            package.layer(self.adapter)
        os.link(core / 'guest.mjs', self.base / 'alias')
        with patch.object(package, 'CORE', core), self.assertRaises(ValueError):
            package.layer(self.adapter)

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
