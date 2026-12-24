// Loopback-only test harness. The fixture, not the browser, chooses all paths and authority.
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { makeService } from '../packages/kybernos-db/agent/service.mjs'
import { projectsDoor } from '../packages/kybernos-db/modules/projects.mjs'

export const exact = (input, keys) => input && typeof input === 'object' && !Array.isArray(input) && Object.keys(input).length === keys.length && keys.every(k => Object.hasOwn(input, k))
export const refuse = error => ({ ok: false, error })
export const ok = result => { if (!result.ok) throw new Error('Fixture initialization failed'); return result }

export async function businessLab (page, setup) {
  if (!['rule-editor', 'stock-count', 'project-review'].includes(page)) throw new Error('Unknown fixture')
  const files = new Map([['/', ['html', 'text/html']], [`/${page}.css`, ['css', 'text/css']], [`/${page}.mjs`, ['mjs', 'text/javascript']]])
  const parent = realpathSync(tmpdir())
  const root = mkdtempSync(join(parent, 'kb-' + page + '-'))
  const service = makeService({ dir: join(root, 'kybernos-db', 'dbs') })
  const session = randomBytes(32).toString('hex')
  let server, active = true, origin
  const close = async () => {
    active = false
    if (server?.listening) {
      const stopped = once(server, 'close'); server.close(); server.closeAllConnections(); await stopped
    }
    service.close()
    if (dirname(root) !== parent || realpathSync(root) !== root) throw new Error('Unexpected temporary folder')
    rmSync(root, { recursive: true })
  }
  try {
    const id = ok(projectsDoor(service).link({ lang: 'fr' })).db
    const db = ok(service.byId(id)).db
    const { get, post, run, controls, onRevoke } = setup({ service, db, id, active: () => active })
    server = createServer(async (req, res) => {
      const reply = (code, data, type = 'application/json') => {
        res.writeHead(code, { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin', 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'" })
        res.end(type === 'application/json' ? JSON.stringify(data) : data)
      }
      const denied = () => reply(403, refuse('forbidden'))
      const allowed = () => active && 'http://' + req.headers.host === origin && req.headers.cookie?.split(/;\s*/).includes('editor=' + session) && (!req.headers.origin || req.headers.origin === origin)
      try {
        if (!allowed()) return denied()
        const path = req.url
        if (req.method === 'GET' && files.has(path)) {
          const [ext, type] = files.get(path)
          return reply(200, readFileSync(new URL(`./recette/${page}.${ext}`, import.meta.url)), type)
        }
        if (req.method === 'GET' && Object.hasOwn(get, path)) return reply(200, get[path]())
        if (req.method !== 'POST' || !post.includes(path)) return reply(404, refuse('missing'))
        if (req.headers.origin !== origin || req.headers['content-type']?.split(';')[0] !== 'application/json') return denied()
        const chunks = []; let size = 0
        for await (const chunk of req) {
          size += chunk.length
          if (size > 131072) return reply(413, refuse('too-large'))
          chunks.push(chunk)
        }
        if (!allowed()) return denied()
        const result = run(path, JSON.parse(Buffer.concat(chunks).toString('utf8')))
        return reply(result.ok ? 200 : 409, result.ok ? result : refuse(result.error || result.code || 'unavailable'))
      } catch { return reply(400, refuse('invalid')) }
    })
    server.listen(0, '127.0.0.1'); await once(server, 'listening')
    origin = 'http://127.0.0.1:' + server.address().port
    return { ...controls, origin, session, close, db, revoke () { active = false; onRevoke?.() } }
  } catch (error) { await close(); throw error }
}
