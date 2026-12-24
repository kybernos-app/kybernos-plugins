// A disposable owner session. No production database path, authority or publication port is accepted.
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { makeService } from '../packages/kybernos-db/agent/service.mjs'
import { projectsDoor } from '../packages/kybernos-db/modules/projects.mjs'
import { projectTasksDoor } from '../packages/kybernos-db/modules/project-tasks.mjs'
import { ruleAdmin } from '../packages/kybernos-db/modules/rule-admin.mjs'

const files = new Map([['/', ['html', 'text/html']], ['/rule-editor.css', ['css', 'text/css']], ['/rule-editor.mjs', ['mjs', 'text/javascript']]])
const exact = (input, keys) => input && typeof input === 'object' && !Array.isArray(input) && Object.keys(input).length === keys.length && keys.every(k => Object.hasOwn(input, k))
const refuse = error => ({ ok: false, error })
const ok = result => { if (!result.ok) throw new Error('Fixture initialization failed'); return result }

export async function editorLab () {
  const root = mkdtempSync(join(tmpdir(), 'kb-rule-editor-'))
  const service = makeService({ dir: join(root, 'kybernos-db', 'dbs') })
  let server, active = true, origin
  const close = async () => {
    active = false
    if (server?.listening) {
      const stopped = once(server, 'close'); server.close(); server.closeAllConnections(); await stopped
    }
    service.close(); rmSync(root, { recursive: true, force: true })
  }
  try {
    const id = ok(projectsDoor(service).link({ lang: 'fr' })).db
    ok(projectTasksDoor(service).link())
    const db = ok(service.byId(id)).db
    const actor = 'fixture-owner'
    const session = randomBytes(32).toString('hex')
    const admin = ruleAdmin({ db, authorize: q => active && q.actor === actor && q.db === id })
    const tables = () => ['project', 'project_task'].map(key => {
      const obj = db.objects().find(o => o.key === key)
      const fields = obj.fields.filter(f => f.protection === 'normal' && !f.total && !f.many && ['text', 'number', 'date', 'choice', 'checkbox'].includes(f.type))
        .map(({ key, label, type, options }) => ({ key, label, type, ...(type === 'choice' ? { options: options.map(({ key, label }) => ({ key, label })) } : {}) }))
      return { key, label: obj.label, fields, rules: db.recordRules(key) }
    })
    const run = (path, body) => {
      if (path === '/preview' && exact(body, ['object', 'version', 'rules', 'samples'])) {
        if (body.version !== db.info().version) return refuse('changed')
        const table = tables().find(t => t.key === body.object)
        if (!table || !Array.isArray(body.rules) || !body.rules.every(r => table.fields.some(f => f.key === r?.when?.field))) return refuse('invalid-rules')
        return admin.preview({ actor, object: table.key, rules: body.rules, samples: body.samples })
      }
      if (path === '/confirm' && exact(body, ['token', 'confirm'])) return admin.confirm({ actor, token: body.token, confirm: body.confirm })
      if (path === '/cancel' && exact(body, ['token'])) return admin.cancel({ actor, token: body.token })
      return refuse('invalid-input')
    }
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
          return reply(200, readFileSync(new URL('../packages/kybernos-db/rule-editor.' + ext, import.meta.url)), type)
        }
        if (req.method === 'GET' && path === '/state') return reply(200, { ok: true, version: db.info().version, tables: tables(), audit: db.ruleAudit() })
        if (req.method !== 'POST' || !['/preview', '/confirm', '/cancel'].includes(path)) return reply(404, refuse('missing'))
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
      } catch { return reply(400, refuse('invalid-input')) }
    })
    server.listen(0, '127.0.0.1'); await once(server, 'listening')
    origin = 'http://127.0.0.1:' + server.address().port
    return { origin, session, close, db, revoke () { active = false } }
  } catch (error) { await close(); throw error }
}
