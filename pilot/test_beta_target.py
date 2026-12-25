"""No network, operator profile, VM or real key needed."""
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

from accept_native import beta_settings, run_beta, stage_env
from beta_target import resolve_alias, ssh_args


class BetaTarget(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.folder = self.root/'kim-beta.fixture'
        self.folder.mkdir(mode=0o700)
        self.config = self.folder/'config'
        for path in (self.config, self.folder/'id_ed25519', self.folder/'known_hosts'):
            path.touch(mode=0o600)
        self.source = f'''Host kim-par-b
  HostName 192.0.2.2
Host kim-beta
  HostName 192.0.2.1
  User ubuntu
  IdentityFile {self.folder}/id_ed25519
  IdentitiesOnly yes
  UserKnownHostsFile {self.folder}/known_hosts
  StrictHostKeyChecking yes
'''
        self.config.write_text(self.source)
        proc = patch('beta_target.subprocess.run')
        self.command = proc.start()
        self.addCleanup(proc.stop)
        self.command.return_value.returncode = 0

    def test_exact_alias_only_and_no_config_execution(self):
        settings = resolve_alias(self.root)
        self.assertEqual(settings['KIM_BETA_IPV4'], '192.0.2.1')
        self.command.assert_called_once()
        self.assertEqual(self.command.call_args.args[0][:3], ['/usr/bin/ssh-keygen','-F','192.0.2.1'])
        args = ssh_args(settings)
        self.assertEqual(args[-1], 'ubuntu@192.0.2.1')
        for value in ('/dev/null','IdentityAgent=none','StrictHostKeyChecking=yes','GlobalKnownHostsFile=/dev/null'):
            self.assertIn(value, args)
        self.assertNotIn('KIM_BETA_IPV4', stage_env('cloud-host',self.root,settings))
        self.assertEqual(stage_env('native-beta',self.root,settings)['KIM_BETA_IPV4'],'192.0.2.1')

    def test_multiple_or_missing_profiles_stop_before_lookup(self):
        other = self.root/'kim-beta.second'
        other.mkdir(mode=0o700)
        with self.assertRaises(RuntimeError): resolve_alias(self.root)
        with self.assertRaises(RuntimeError): resolve_alias(other)
        self.command.assert_not_called()

    def test_ambiguous_or_indirect_hosts_refused(self):
        for change in ('Host kim-beta','Host *','Match exec ignored','Include ignored',
                       'ProxyCommand ignored','HostName 192.0.2.3'):
            with self.subTest(change=change):
                self.config.write_text(self.source+change+'\n')
                with self.assertRaises(RuntimeError): resolve_alias(self.root)
        self.command.assert_not_called()

    def test_pin_and_file_permissions_required(self):
        self.command.return_value.returncode = 1
        with self.assertRaises(RuntimeError): resolve_alias(self.root)
        self.command.reset_mock()
        self.config.chmod(0o644)
        with self.assertRaises(RuntimeError): resolve_alias(self.root)
        self.command.assert_not_called()

    def test_no_fallback_or_mixed_source(self):
        with patch.dict(os.environ,{},clear=True), patch('accept_native.resolve_alias') as lookup:
            with self.assertRaises(RuntimeError): beta_settings(False)
            os.environ['KIM_BETA_IPV4']='192.0.2.3'
            with self.assertRaises(RuntimeError): beta_settings(False)
            with self.assertRaises(RuntimeError): beta_settings(True)
            lookup.assert_not_called()

    def test_bad_preflight_never_launches(self):
        launch = Mock()
        with patch('accept_native.inventory',side_effect=RuntimeError()):
            with self.assertRaises(RuntimeError): run_beta({},launch)
        launch.assert_not_called()

    @patch('accept_native.print')
    def test_postflight_even_on_failure_and_no_retry(self, _output):
        launch = Mock(side_effect=OSError())
        with patch('accept_native.inventory',side_effect=[b'before',b'before']) as check:
            with self.assertRaises(OSError): run_beta({},launch)
            self.assertEqual(check.call_count,2)
        launch.assert_called_once()

    @patch('accept_native.print')
    def test_changed_inventory_blocks_success(self, _output):
        launch = Mock()
        with patch('accept_native.inventory',side_effect=[b'before',b'after']):
            with self.assertRaises(RuntimeError): run_beta({},launch)
        launch.assert_called_once()
