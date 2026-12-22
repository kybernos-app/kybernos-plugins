// An address that cannot be decoded must not stop an app made from a template (acceptance pass of 2026-12-22, SEC22-08).
import { cpSync, mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { spawn } from 'node:child_process'

const templates = new URL('./templates/', import.meta.url).pathname
let failed = 0
const ok = (what, yes) => { console.log((yes ? 'ok   ' : 'FAIL ') + what); if (!yes) failed++ }
const freePort = () => new Promise((resolve) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
// The raw path: `fetch` would refuse or rewrite it.
const status = (port, path) => new Promise((resolve) => { const r = request({ host: '127.0.0.1', port, path }, (res) => { res.resume(); resolve(res.statusCode) }); r.on('error', () => resolve(0)); r.end() })

for (const stack of ['statique', 'web']) {
  const dir = mkdtempSync(join(tmpdir(), 'kyb-bad-address-'))
  let child = null
  try {
    cpSync(join(templates, stack), dir, { recursive: true })
    const port = await freePort()
    child = spawn(process.execPath, ['server.js'], { cwd: dir, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] })
    await new Promise((resolve) => { child.stdout.once('data', resolve); child.once('exit', resolve); setTimeout(resolve, 8000).unref() })
    ok(stack + ': the page is served', existsSync(join(dir, 'public')) && await status(port, '/') === 200)
    ok(stack + ': /% is refused', await status(port, '/%') === 400)
    if (stack === 'web') ok('web: /api/% is refused', await status(port, '/api/%') >= 400)
    ok(stack + ': the app is still there', await status(port, '/') === 200 && child.exitCode === null)
  } finally {
    child?.kill()
    rmSync(dir, { recursive: true, force: true })
  }
}
console.log(failed === 0 ? 'ALL PASS' : failed + ' FAILED')
process.exit(failed === 0 ? 0 : 1)
