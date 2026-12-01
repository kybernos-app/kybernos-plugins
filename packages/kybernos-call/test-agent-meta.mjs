// kybernos-call: the worker's Python side, through Python's own test runner.
//   · test_call_meta.py  — who a call is with, what is worth saying aloud, the speech poll. Standard library only.
//   · test_call_voice.py — which voice a call asks the app's voice engine for, the request, the decoding (PyAV).
//   · test_call_stt.py   — listening through the host (a model of the user's provider, or the app's dictation). Standard library only.
//   · test_call_face.py  — which face a call starts, against stand-ins with the plugins' signatures. Standard library only.
//   · test_call_agent.py — who answers (the session or the small model), the loop that speaks the session's
//     replies, and the voice adapter against a fake engine. They need livekit-agents / PyAV, so those tests are
//     skipped where that is not installed (CI); on a machine with the worker's venv they run for real:
//     <venv>/bin/python agent/test_call_agent.py
// The whole file is skipped when python3 is not installed.
//
//   node packages/kybernos-call/test-agent-meta.mjs
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const agentDir = join(dirname(fileURLToPath(import.meta.url)), 'agent')
const env = Object.assign({}, process.env, { PYTHONDONTWRITEBYTECODE: '1' })
const python = ['python3', 'python'].find((c) => spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0)
if (python === undefined) { console.log('SKIPPED: the kybernos-call agent (python) tests — no python3 on this machine'); console.log('kybernos-call agent (python): 0 tests run, SKIPPED'); process.exit(0) }

let ran = 0
let skipped = 0
for (const file of ['test_call_meta.py', 'test_call_voice.py', 'test_call_stt.py', 'test_call_face.py', 'test_call_agent.py']) {
  const run = spawnSync(python, ['-B', file], { cwd: agentDir, encoding: 'utf8', env })
  if (run.status !== 0) {
    process.stdout.write(String(run.stdout))
    process.stderr.write(String(run.stderr))
    console.log('✗ ' + file)
    process.exit(1)
  }
  const n = /Ran (\d+) tests?/.exec(String(run.stderr))
  const s = /skipped=(\d+)/.exec(String(run.stderr))
  ran += n ? Number(n[1]) : 0
  skipped += s ? Number(s[1]) : 0
}
if (skipped > 0) console.log('SKIPPED: ' + skipped + ' python tests of the kybernos-call agent — livekit-agents is not installed here')
console.log('✓ kybernos-call agent (python): ' + ran + ' tests' + (skipped > 0 ? ', ' + skipped + ' SKIPPED (not covered)' : ''))
