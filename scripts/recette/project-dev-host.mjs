// Only loaded by the temporary web profile in project-dev.py. One local browser session per run.
import { createHash } from 'node:crypto'
import { mkdtempSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { writeGuard } from '../../packages/kybernos-db/session-guard.mjs'
import { mountProjectDev } from './project-dev.mjs'

export const name = 'project-dev-pilot'
export function apply (ctx) {
  const { KB_PROJECT_TRIAL: trial, DSH_HOME: home, DSH_WEB_PORT: port } = process.env
  if (!trial || !home || !/^\d+$/.test(port) || Number(port) === 3080 ||
      realpathSync(home) !== join(realpathSync(trial), 'home', '.dsh')) return
  const authority = `127.0.0.1:${port}`
  const digest = s => createHash('sha256').update(s).digest('base64url')
  const key = 'dsh-auth-' + digest(authority) + '='
  let owner
  function authorized (req) {
    if (req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== authority ||
        req.headers['x-kybernos-tunnel'] !== undefined || writeGuard(req)) return false
    const values = req.headers.cookie.split(';').map(v => v.trim()).filter(v => v.startsWith(key))
    if (values.length !== 1) return false
    const session = digest(values[0])
    if (!owner && req.method === 'GET' && req.url === '/project-pilot/') owner = session
    return session === owner
  }
  ctx.inject(['webServer'], c => {
    c.effect(() => mountProjectDev({ server: c.get('webServer'), authorized,
      origin: 'http://' + authority, root: mkdtempSync(join(trial, 'fixture-')) }), name)
  })
}
