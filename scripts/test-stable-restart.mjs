#!/usr/bin/env node
// scripts/stable-restart-dsh.py, the branch that restarts a server started by the app: the window opened again too early (R25-05), the plain case, and an app that never brings a server.
// The real functions, with the clock, the processes and `open` replaced: nothing is started or stopped.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const check = `
import ast, sys
tree = ast.parse(open(sys.argv[1]).read())
keep = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in ('quit_app', 'open_app')]
assert len(keep) == 2

class World:
    """An app that starts a server 5 s after it was opened, unless it was opened over a stopping one."""
    def __init__(self, running=(), dead=0):
        self.t = 0.0; self.apps = set(running); self.next = 100; self.server = None; self.calls = []; self.dead = dead
    def ns(self):
        w = self
        class Time:
            time = staticmethod(lambda: w.t)
            @staticmethod
            def sleep(s): w.t += s
        class Sub:
            @staticmethod
            def run(cmd, **k):
                w.calls.append(cmd[0])
                if cmd[0] == 'osascript': w.apps.clear()
                if cmd[0] == 'open' and not w.apps:
                    w.apps.add(w.next); w.next += 1
                    if w.dead > 0: w.dead -= 1
                    else: w.server = w.t + 5
        class Os:
            kill = staticmethod(lambda pid, sig: w.apps.discard(pid))
        class Sig: SIGTERM = 15
        g = dict(time=Time, subprocess=Sub, os=Os, signal=Sig, print=lambda *a: None,
                 alive=lambda pid: pid in w.apps, app_pids=lambda app: list(w.apps),
                 listeners=lambda: [1] if w.server is not None and w.t >= w.server else [])
        exec(compile(ast.Module(body=keep, type_ignores=[]), 'x', 'exec'), g)
        return g

w = World(); took = w.ns()['open_app']('/A.app')
assert took is not None and w.calls == ['open'], w.calls
w = World(running=[7]); took = w.ns()['open_app']('/A.app')
assert took is not None and w.calls == ['osascript', 'open'], w.calls
w = World(dead=1); took = w.ns()['open_app']('/A.app')
assert took is not None and w.calls == ['open', 'osascript', 'open'] and w.t < 60, (w.calls, w.t)
w = World(dead=9); took = w.ns()['open_app']('/A.app')
assert took is None and w.calls.count('open') == 2 and w.t < 100, (w.calls, w.t)
print('4 cases')
`
const r = spawnSync('python3', ['-I', '-c', check, fileURLToPath(new URL('./stable-restart-dsh.py', import.meta.url))], { encoding: 'utf8' })
if (r.status !== 0) { console.error(r.stdout + r.stderr); process.exit(1) }
console.log('stable restart: ' + r.stdout.trim() + ', all pass')
