import os
from pathlib import Path
import unittest
from unittest.mock import patch

from accept_native import stage_env


class StageIsolation(unittest.TestCase):
    def test_operator_settings_are_not_forwarded(self):
        home = Path('/disposable')
        inherited = dict(HOME='/operator', DSH_HOME='/operator/profile', DSH_PROFILE_DIR='/operator',
                         KIM_BETA_IPV4='192.0.2.1', KIM_BETA_SSH_DIR='/dedicated', PROVIDER_TOKEN='unused')
        with patch.dict(os.environ, inherited, clear=True):
            for name in ('unit', 'cloud-host', 'profiles', 'native-docker', 'attachment-browser', 'native-beta'):
                with self.subTest(stage=name):
                    env = stage_env(name, home)
                    self.assertEqual(env['DSH_HOME'], str(home/'state'))
                    docker = name in ('native-docker','attachment-browser')
                    self.assertEqual(env['HOME'], '/operator' if docker else str(home))
                    self.assertNotIn('DSH_PROFILE_DIR', env)
                    self.assertNotIn('PROVIDER_TOKEN', env)
                    for key in ('KIM_BETA_IPV4', 'KIM_BETA_SSH_DIR'):
                        self.assertEqual(env.get(key), inherited[key] if name == 'native-beta' else None)
