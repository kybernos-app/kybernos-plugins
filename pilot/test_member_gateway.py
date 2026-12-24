"""Exercise the two ends of the control pipe without a network or guest credentials."""
import os
import shutil
import subprocess
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

from member_gateway import GuestGate
from member_linux import Rejected

CORE = Path(__file__).resolve().parents[1] / 'packages/kybernos-gate/core'
CHILD = '''
import { control } from './control.mjs'
import { guestOptions } from './business.mjs'
const retired = new Set()
let closed = false
await control(process.stdin, process.stdout, async binding => {
  const { config, options } = await guestOptions(binding)
  return {
    server: { listening: true, address: () => ({ address: config.host, port: config.port }) },
    listen () {},
    retire (id) {
      if (id !== options.members[1].person) throw Error()
      retired.add(id)
    },
    close () { closed = true }
  }
})
if (!closed || retired.size !== 1) process.exit(1)
'''


class Channel(unittest.TestCase):
    core = CORE

    def setUp(self):
        self.computer = str(uuid4())
        self.routes = [dict(person=p, socketPath=f'/run/kybernos-business/{p}.sock', secret=os.urandom(32))
                       for p in (str(uuid4()) for _ in range(3))]
        self.children = []

    def gate(self, script=CHILD, timeout=2):
        def spawn(command, **kwargs):
            self.assertEqual(command, ['/usr/bin/node', '/opt/kybernos-gate/core/guest.mjs'])
            self.assertFalse(kwargs['shell'])
            self.assertTrue(kwargs['start_new_session'])
            self.assertEqual(kwargs['stderr'], subprocess.DEVNULL)
            self.assertEqual(kwargs['env'], {'PATH': '/usr/bin:/bin', 'HOME': '/nonexistent'})
            self.assertEqual(kwargs['cwd'], '/run/kybernos-business')
            kwargs['cwd'] = self.core
            child = subprocess.Popen([shutil.which('node'), '--input-type=module', '-e', script], **kwargs)
            self.children.append(child)
            return child
        return GuestGate(self.computer, self.computer + '.kim.dev.kybernos.dev', '10.88.0.74',
                         'kyd_' + 'a' * 43, spawn=spawn, timeout=timeout)

    def tearDown(self):
        for child in self.children:
            self.assertIsNotNone(child.returncode)
            self.assertTrue(child.stdout.closed and child.stdin.closed)

    def test_control_and_parallel_probes(self):
        gate = self.gate()
        with gate(self.routes) as (port, retire):
            self.assertIs(gate.healthy(3081), False)
            with ThreadPoolExecutor(max_workers=4) as pool:
                jobs = [pool.submit(gate.healthy, port) for _ in range(8)]
                retire(self.routes[1]['person'])
                self.assertTrue(all(f.result() is True for f in jobs))
        self.assertEqual(self.children[0].returncode, 0)
        self.assertFalse(gate.healthy(port))
        with self.assertRaises(Rejected), gate(self.routes):
            self.fail('unexpected restart')
        self.assertEqual(len(self.children), 1)

    def test_reject_crossed_socket_before_spawn(self):
        self.routes[1]['socketPath'] = self.routes[0]['socketPath']
        with self.assertRaises(Rejected), self.gate()(self.routes):
            self.fail('accepted wrong path')
        self.assertFalse(self.children)

    def test_partial_greeting_has_deadline(self):
        start = time.monotonic()
        gate = self.gate("process.stdin.resume(); process.stdout.write('ready ')", 0.4)
        with self.assertRaisesRegex(Rejected, '^guest-gate$'), gate(self.routes):
            self.fail('accepted partial greeting')
        self.assertLess(time.monotonic() - start, 3)
        self.assertEqual(len(self.children), 1)

    def test_unconfirmed_withdrawal_or_dead_child_is_fatal(self):
        for action in ('retire', 'kill', 'wrong-ack'):
            with self.subTest(action=action):
                gate = self.gate('''
                    import { createInterface } from 'node:readline'
                    let initial = true
                    for await (const line of createInterface({ input: process.stdin })) {
                      console.log(initial ? 'ready 3080' : 'retired wrong-person')
                      initial = false
                    }
                ''' if action == 'wrong-ack' else CHILD)
                entered = False
                with self.assertRaisesRegex(Rejected, '^guest-gate$'):
                    with gate(self.routes) as (port, retire):
                        entered = True
                        if action == 'kill':
                            self.children[-1].kill()
                            self.children[-1].wait(2)
                        else:
                            with self.assertRaises(Rejected):
                                retire(self.routes[0]['person'])
                        self.assertFalse(gate.healthy(port))
                        self.assertIsNotNone(self.children[-1].returncode)
                self.assertTrue(entered)
