"""Exercise the cleanup guard without accessing an Incus daemon."""
from contextlib import ExitStack
import unittest
from unittest.mock import patch

import incus_trial as host


class Recovery(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        self.job = '1'*32
        self.name = 'kb-trial-'+self.job
        self.info = {'ephemeral':True,'profiles':[],'config':{'user.kb_trial':self.job},
                     'devices':{'root':{'pool':'kim'}},'type':'virtual-machine'}
        for target, result in [('socket.gethostname','kim-beta-20261217'),('os.getuid',0),
                               ('os.getloadavg',(0,0,0)),('Path.is_char_device',True),
                               ('Path.read_text','MemAvailable: 32000000 kB'),('socket.socket',None),
                               ('os.fork',123),('os.waitpid',(123,79<<8)),('metadata',self.info)]:
            mock = stack.enter_context(patch('incus_trial.'+target))
            if result is not None: mock.return_value=result
        self.inventory=stack.enter_context(patch('incus_trial.inventory',side_effect=[{'existing'},{'existing',self.name},{'existing'}]))
        self.incus=stack.enter_context(patch('incus_trial.incus',return_value=''))

    def assert_refused(self):
        with self.assertRaises(RuntimeError): host.run(self.job,mode='recovery')
        self.assertFalse(any(c.args[0]=='delete' for c in self.incus.call_args_list))

    def test_marker_mismatch(self):
        self.info['config']['user.kb_trial']='different'
        self.assert_refused()

    def test_persistent_target(self):
        self.info['ephemeral']=False
        self.assert_refused()

    def test_extra_device(self):
        self.info['devices']['data']={}
        self.assert_refused()

    def test_leftover_disk(self):
        self.incus.return_value='virtual-machine,kb-trial-unresolved'
        self.assert_refused()

    def test_unknown_guest(self):
        self.inventory.side_effect=[{'kb-trial-other'}]
        self.assert_refused()


if __name__=='__main__': unittest.main()
