// One disposable Cloud plugin per paired device. No daily profile or external API.
import http from 'node:http'
import { createInterface } from 'node:readline'
import { writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sessionSource } from '../packages/kybernos-cloud/session-guard.mjs'
import { SESSION_SECRET, sessionCookie } from '../packages/kybernos-cloud/lib-session-test.mjs'

const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]()
const { controller, workspace, computer, member } = JSON.parse((await lines.next()).value)
if (process.cwd() !== process.env.HOME || !Number.isInteger(controller) || controller < 1024 || controller > 65535) throw Error('Invalid fixture')
const api = `http://127.0.0.1:${controller}`
const state = join(process.cwd(), 'trial.json')
process.env.KYBERNOS_CLOUD_STATE = state
process.env.KYBERNOS_CLOUD_API = api
process.env.KYBERNOS_SERVERS_FILE = join(process.cwd(), 'servers.json')
process.env.KYBERNOS_BUSINESS_TRIAL = [api, workspace, computer, 'onboarding-team.kybernos.test'].join('|')
const workspaces = (await (await fetch(api + '/v1/workspaces', {
  headers: { authorization: 'Bearer ' + member.token }, redirect: 'error'
})).json()).workspaces
writeFileSync(state, JSON.stringify({ api, token: member.token, user: { id: member.id, email: member.email }, workspaces,
  active_workspace_id: workspaces.find(w => w.personal).id }), { flag: 'wx', mode: 0o600 })
sessionSource.secret = () => SESSION_SECRET
const routes = new Map()
const webServer = { register: r => { routes.set(r.path, r.handler); return () => routes.delete(r.path) } }
const ctx = { get: k => k === 'webServer' ? webServer : undefined, inject: (_, f) => f(ctx), effect: f => f(), on: () => {}, systemPrompt: { context: () => {} }, tools: { register: () => () => {} } }
// stdout is the private JSON channel, not the plugin's diagnostic console.
console.log = console.info = console.warn = console.error = () => {}
ctx.systemPrompt.section = () => {}
const mod = await import('../packages/kybernos-cloud/index.js')
mod.MEMORY_TUNING.writeRefreshMs = -1
mod.MEMORY_TUNING.tickMs = mod.PROFILE_REFRESH_TUNING.firstMs = mod.PROFILE_REFRESH_TUNING.tickMs = 3600000
mod.apply(ctx)
const allowed = new Set(['/kybernos-cloud/invitation/preview', '/kybernos-cloud/invitation/accept', '/kybernos-cloud/team-dsh/open'])
const server = http.createServer((req, res) => {
  if (req.url === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Local test</title>')
  if (!(req.method === 'GET' && req.url === '/kybernos-cloud/status') &&
      !(allowed.has(req.url) && req.method === 'POST')) return res.writeHead(404).end()
  Promise.resolve(routes.get(req.url)(req, res)).catch(() => res.writeHead(500).end())
})
server.listen(0, '127.0.0.1', () => {
  const port = server.address().port
  process.stdout.write(JSON.stringify({ port, cookie: sessionCookie('127.0.0.1:' + port) }) + '\n')
})
await lines.next()
server.closeAllConnections()
server.close()
const saved = readFileSync(state, 'utf8')
process.exit((member.invitation && saved.includes(member.invitation)) || saved.includes('/__gate/ticket') ? 1 : 0)
