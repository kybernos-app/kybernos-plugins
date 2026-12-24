// Opt-in recipe adapter: the Project page and the budget review pilot on a local development DSH, over a disposable base of made-up projects.
// Nothing mounts it by itself, and it never opens a profile's databases.
//
//   GET  /projects, /project-view.css, /project-view.mjs, /project-core/*.mjs   the shipped page, with a link to the pilot
//   GET  /kybernos-db/projects        the projects and their tasks (projectReadHandler)
//   POST /kybernos-db/project-edit    preview, confirm, cancel (projectChangeHandler)
//   GET  /project-pilot/, /project-pilot/project-review.css, /project-pilot/project-review.mjs   the review page
//   GET  /project-pilot/state         the whole review state
//   POST /project-pilot/review        { action, revision }: the state after the action
//
// Every request needs this exact host, DSH's signed session and the caller's own `authorized`; a POST also needs this exact origin. The rights are asked again once a body has been read.
// There is one owner, chosen here: DSH's local session names nobody, so the adapter signs that fixed id for the Project handlers and replaces whatever the browser sent.

import { lstatSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { makeService } from '../../packages/kybernos-db/agent/service.mjs'
import { makeApi } from '../../packages/kybernos-db/api.mjs'
import { makeProjectEdit } from '../../packages/kybernos-db/modules/project-edit.mjs'
import { projectTasksDoor } from '../../packages/kybernos-db/modules/project-tasks.mjs'
import { projectsDoor } from '../../packages/kybernos-db/modules/projects.mjs'
import { PERSON_HEADER } from '../../packages/kybernos-db/page-person.mjs'
import { ROUTE, projectChangeHandler, projectReadHandler, projectViewRoutes } from '../../packages/kybernos-db/routes.mjs'
import { sessionSource, writeGuard } from '../../packages/kybernos-db/session-guard.mjs'
import { personHeader } from '../../packages/kybernos-gate/core/person-header.mjs'
import { ok, refuse } from '../lib-business-lab.mjs'
import { reviewFlow } from '../lib-project-review-test.mjs'

const PILOT = '/project-pilot/'
const ACTOR = 'dev-owner-local'
const SPACE = 'dev-recipe'
const BODY_MAX = 4096
/** The projects of scripts/lib-project-review-test.mjs. */
const PROJECTS = [['Atelier Horizon', 'at_risk', 900], ['Portail partenaires', 'on_track', 90000], ['Studio Atlas', 'at_risk', 18000]]

const HEADERS = {
  'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
}
function send (res, status, body, type = 'application/json') {
  res.writeHead(status, { ...HEADERS, 'content-type': type + '; charset=utf-8' })
  res.end(type === 'application/json' ? JSON.stringify(body) : body)
}

/** Replaces text that must be there exactly once, so that a change of the page is noticed when mounting. */
function swap (text, from, to) {
  if (text.split(from).length !== 2) throw new Error('The review page has changed: ' + from)
  return text.replace(from, () => to)
}

/** The review page under PILOT, `[[path, type, text]]`. */
function pilotFiles (fr) {
  const read = ext => readFileSync(new URL('./project-review.' + ext, import.meta.url), 'utf8')
  let html = swap(read('html'), 'href="/project-review.css"', `href="${PILOT}project-review.css"`)
  html = swap(html, 'src="/project-review.mjs"', `src="${PILOT}project-review.mjs"`)
  html = swap(html, '</header>', `  <a class="muted" href="/projects">${fr ? 'Ouvrir les projets' : 'Open Projects'}</a>\n  </header>`)
  const script = swap(swap(read('mjs'), "ask('/state')", `ask('${PILOT}state')`), "ask('/review',", `ask('${PILOT}review',`)
  return [['', 'text/html', html], ['project-review.css', 'text/css', read('css')], ['project-review.mjs', 'text/javascript', script]]
}

/** The shipped handler writes its page itself: the way back to the pilot is added as it goes out. */
function addPilotLink (res, fr) {
  const count = '<span id="count" class="count" hidden></span>'
  const end = res.end
  res.end = body => end.call(res, String(body).replace(count, () => `${count}<a class="muted" href="${PILOT}">${fr ? 'Revue budget' : 'Budget review'}</a>`))
}

/** The real path of a private, empty folder of this user, or an exception. */
function emptyRoot (root) {
  if (typeof root !== 'string' || !isAbsolute(root)) throw new Error('root must be an absolute path')
  const info = lstatSync(root)
  if (!info.isDirectory() || (info.mode & 0o077) !== 0 || info.uid !== process.getuid() || readdirSync(root).length) throw new Error('root must be a new, private and empty folder')
  return realpathSync(root)
}

async function readJson (req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > BODY_MAX) throw new Error('too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

/**
 * Mounts everything on DSH's own web server, or nothing: a path already taken throws once the rest is taken off.
 *   server      `register({ kind: 'exact', path, handler })`, which gives back the way to remove the route
 *   root        a new, private and empty temporary folder; the caller made it and removes it
 *   authorized  `(req) => boolean`, synchronous: whether this is the owner's DSH session. Anything but `true` is a refusal
 *   origin      `http://127.0.0.1:<port>`, the only address served
 * Answers the cleanup: it ends the review session, removes the routes, closes the base and deletes it. Calling it again does nothing.
 */
export function mountProjectDev ({ server, root, authorized, origin }) {
  if (typeof server?.register !== 'function' || typeof authorized !== 'function') throw new Error('server and authorized are required')
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || new URL(origin).origin !== origin) throw new Error('origin must be http://127.0.0.1:<port>')
  const store = join(emptyRoot(root), 'kybernos-db')
  const service = makeService({ dir: join(store, 'dbs') })
  const offs = []
  let active = true
  let flow

  function dispose () {
    if (!active) return
    active = false
    const failures = []
    for (const step of [() => flow?.onRevoke(), ...offs.splice(0).reverse(), () => service.close(), () => rmSync(store, { recursive: true, force: true })]) {
      try { step() } catch (error) { failures.push(error) }
    }
    if (failures.length) throw new AggregateError(failures, 'The project recipe was not fully cleaned up')
  }

  function allowed (req) {
    try {
      const { host, origin: from } = req.headers
      const sameOrigin = from === origin || (from === undefined && req.method === 'GET')
      return active && 'http://' + host === origin && sameOrigin && writeGuard(req) === null && authorized(req) === true
    } catch { return false }
  }

  function mount (path, method, run) {
    const off = server.register({ kind: 'exact', path, handler: async (req, res) => {
      try {
        if (!allowed(req)) return send(res, 403, refuse('forbidden'))
        if (req.url !== path) return send(res, 404, refuse('missing'))
        if (req.method !== method) return send(res, 405, refuse('invalid'))
        await run(req, res)
      } catch {
        if (res.headersSent) res.destroy()
        else send(res, 400, refuse('invalid'))
      }
    } })
    if (typeof off !== 'function') throw new Error('The server gave no way to remove ' + path)
    offs.push(off)
  }

  /** A Project handler, made for each request so that its rights are those of that request. */
  const asOwner = make => (req, res) => {
    req.headers[PERSON_HEADER] = personHeader(ACTOR, sessionSource.secret(), sessionSource.now())
    return make(req)(req, res)
  }

  try {
    const id = ok(projectsDoor(service).link({ lang: 'fr' })).db
    ok(projectTasksDoor(service).link())
    const db = ok(service.byId(id)).db
    for (const [title, health, budget] of PROJECTS) ok(db.create('project', { title, health, budget, currency: 'EUR' }, 'person'))

    const api = makeApi({ service })
    const owner = q => active && q.db === id && q.id === ACTOR ? { ...q, kind: 'person', role: 'owner', status: 'active' } : null
    const edit = makeProjectEdit({ service, api, db: id, space: SPACE, isPublished: key => key !== id,
      lookupGrant: q => { const grant = owner(q); return grant && { ...grant, write: true } } })
    // It takes its projects from the base, so it comes after them.
    flow = reviewFlow({ service, db, id, active: () => active, actor: ACTOR, space: SPACE })

    const french = req => /^fr/i.test(req.headers['accept-language'] || '')
    for (const { path, handler } of projectViewRoutes(() => active)) {
      mount(path, 'GET', (req, res) => {
        if (path === '/projects') addPilotLink(res, french(req))
        return handler(req, res)
      })
    }
    mount(ROUTE + 'projects', 'GET', asOwner(req => projectReadHandler({ service, api, db: id, changes: { edit }, lookupGrant: q => allowed(req) ? owner(q) : null })))
    mount(ROUTE + 'project-edit', 'POST', asOwner(req => projectChangeHandler('edit', edit, () => allowed(req))))

    const translated = new Map(pilotFiles(true).map(([name, , text]) => [name, text]))
    for (const [name, type, text] of pilotFiles(false)) mount(PILOT + name, 'GET', (req, res) => send(res, 200, french(req) ? translated.get(name) : text, type))
    mount(PILOT + 'state', 'GET', (_, res) => send(res, 200, flow.get['/state']()))
    mount(PILOT + 'review', 'POST', async (req, res) => {
      if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return send(res, 415, refuse('invalid'))
      const input = await readJson(req)
      if (!allowed(req)) return send(res, 403, refuse('forbidden'))
      const result = flow.run('/review', input)
      return send(res, result.ok ? 200 : 409, result.ok ? result : refuse(result.error || 'unavailable'))
    })
  } catch (error) {
    try { dispose() } catch { /* the first failure says more */ }
    throw error
  }
  return dispose
}
