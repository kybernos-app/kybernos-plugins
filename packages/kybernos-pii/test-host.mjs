// The host half mounted on fakes: the hook, the seam, the two routes (the installation needs the person's signed session), and a DSH with
// nothing in it, which must still start. Nothing is installed here.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, createNames, language, mountRoutes, MASK_SEAM, MODEL } from './index.js'
import { EngineError } from './ollama-engine.mjs'
import { sessionSource } from './session-guard.mjs'
import { OTHER_SECRET, SESSION_SECRET, browserHeaders, sessionCookie } from './lib-session-test.mjs'

let bad = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : ' — ' + JSON.stringify(detail))); if (!cond) bad++ }
sessionSource.secret = () => SESSION_SECRET
const MODELS = Symbol.for('kybernos.localModels')

{
  const hooks = {}; const offs = []; const routes = []
  const ctx = {
    get: (k) => (k === 'webServer' ? { register: (r) => { routes.push(r.path); return () => {} } } : undefined),
    on: (e, f, o) => { hooks[e] = { f, o }; return () => { delete hooks[e] } },
    effect: (f) => { const off = f(); if (off) offs.push(off) },
    inject: (_n, f) => f(ctx)
  }
  apply(ctx)
  ok('it listens to the model calls, inside the plugins that judge the real words (no prepend)', typeof hooks['llm/stream'].f === 'function' && hooks['llm/stream'].o === undefined)
  ok('it offers its seam and its routes', typeof globalThis[MASK_SEAM] === 'function' && routes.join() === '/kybernos-pii/state,/kybernos-pii/masked,/kybernos-pii/picture,/kybernos-pii/picture/open,/kybernos-pii/install')
  offs.forEach((f) => f())
  ok('switched off, nothing of it stays', globalThis[MASK_SEAM] === undefined && hooks['llm/stream'] === undefined)
  const say = console.error; console.error = () => {}
  let threw = false; try { apply({}); apply({ effect () { throw new Error('x') }, on () {} }) } catch (e) { threw = true }
  console.error = say
  ok('a DSH without these services starts all the same', !threw)
}

const routes = {}
const asked = []
let state = 'MODEL_ABSENT'
const ANA = { value: 'Ana Ruiz', kind: 'person', tag: 'PERSON_1' }
const HIDDEN = { all: [ANA, { value: 'sk-live-123456', kind: 'secret', tag: 'SECRET_1' }], partial: false, model: 'cloud/m', messages: { m1: { items: [ANA], partial: false, model: 'cloud/m' } } }
const names = createNames({ locate: () => '/x', model: async () => { if (state !== 'READY') throw new EngineError(state, 'x'); return '/m' }, engine: { stop () {} } })
mountRoutes({ register: (r) => { routes[r.path] = r.handler } }, { names, protection: { stats: () => ({ calls: 0 }), chat: () => ({ masked: { person: 1 }, partial: false }), hidden: (id) => (id === 'c' ? HIDDEN : null) } })
const hit = async (path, method = 'GET', headers = {}, host = '127.0.0.1:3080') => {
  const out = {}
  await routes[path.split('?')[0]]({ method, url: path, headers: { host, ...headers }, socket: { localPort: 3080 } }, { writeHead (s) { out.status = s }, end (b) { out.body = JSON.parse(b) } })
  return out
}
delete globalThis[MODELS]
let r = await hit('/kybernos-pii/state?chat=c')
ok('without the model: rules only, the reason, and no installation when « Local models » is off', r.body.mode === 'rules' && r.body.reason === 'MODEL_ABSENT' && r.body.canInstall === false && r.body.chat.masked.person === 1, r.body)
ok('asking for it says so', (await hit('/kybernos-pii/install', 'POST', browserHeaders())).body.error === 'local-models-off')
globalThis[MODELS] = { install: async (x) => { asked.push(x); return { ok: true } }, job: () => ({ target: MODEL, running: true, percent: 12 }) }
const P = '/kybernos-pii/install'
ok('no Origin: 403; a foreign one: 403; no session: 401; a forged one: 401; GET: 405; nothing asked', (await hit(P, 'POST')).status === 403 && (await hit(P, 'POST', { ...browserHeaders(), origin: 'http://evil.example' })).status === 403 &&
  (await hit(P, 'POST', { origin: 'http://127.0.0.1:3080' })).status === 401 && (await hit(P, 'POST', { origin: 'http://127.0.0.1:3080', cookie: sessionCookie(undefined, { secret: OTHER_SECRET }) })).status === 401 && (await hit(P)).status === 405 && asked.length === 0)
ok('a page under another name is turned away', (await hit('/kybernos-pii/state', 'GET', {}, 'evil.example:3080')).status === 403)
r = await hit(P, 'POST', browserHeaders())
ok('the person’s click asks « Local models » for this model, nothing else', r.status === 200 && JSON.stringify(asked) === JSON.stringify([{ model: MODEL, by: 'kybernos-pii' }]), asked)
ok('the progress is the one of « Local models »', (await hit('/kybernos-pii/state')).body.job.percent === 12)
const M = '/kybernos-pii/masked?chat=c'
ok('what was hidden: no session 401, a forged one 401, another name 403, POST 405', (await hit(M)).status === 401 && (await hit(M + '&values=1', 'GET', { cookie: sessionCookie(undefined, { secret: OTHER_SECRET }) })).status === 401 && (await hit(M, 'GET', browserHeaders(), 'evil.example:3080')).status === 403 && (await hit(M, 'POST', browserHeaders())).status === 405)
r = await hit(M, 'GET', browserHeaders())
ok('it counts, and gives no value unless asked', r.body.total === 2 && r.body.messages.m1.items === 1 && !/Ruiz|sk-/.test(JSON.stringify(r.body)), r.body)
r = await hit(M + '&values=1', 'GET', browserHeaders())
ok('asked, the person reads their values, and four letters of a key', r.body.messages.m1.items[0].value === 'Ana Ruiz' && r.body.all[1].value === 'sk-l…', r.body)
ok('a chat nothing is known of says so', (await hit('/kybernos-pii/masked?chat=x', 'GET', browserHeaders())).body.total === null)
{
  const seen = []; const pr = {}
  const pictures = { admit: async (data, type) => { seen.push([data.length, type]); return { attachmentId: 'sha256:a' } }, choose: (...a) => seen.push(a) }
  const protection = { preview: async (chat, ref) => ({ state: 'read', boxes: [{ key: 'k', box: [0, 0, 1, 1], kind: 'person', sure: true, open: false }], chat, ref: ref.attachmentId }), hidden: () => ({ all: [], partial: false, model: 'c/m', messages: { a: { items: [], pictures: [{ state: 'unread', boxes: [] }] }, b: { items: [], pictures: [{ state: 'read', boxes: [] }] } } }) }
  mountRoutes({ register: (x) => { pr[x.path] = x.handler } }, { names, protection, pictures, stays: async (p) => p === 'ollama' })
  const post = async (path, body, headers, method = 'POST') => {
    const out = {}
    await pr[path.split('?')[0]]({ method, url: path, headers: { host: '127.0.0.1:3080', ...headers }, socket: { localPort: 3080 }, async * [Symbol.asyncIterator] () { yield Buffer.from(body) } }, { writeHead (s) { out.status = s }, end (b) { out.body = JSON.parse(b) } })
    return out
  }
  const PIC = '/kybernos-pii/picture?chat=c&provider=cloud&model=m'
  const png = { ...browserHeaders(), 'content-type': 'image/png' }
  ok('a picture: no session 401, another type 400, no chat 400, GET 405; nothing is kept', (await post(PIC, 'x', { origin: 'http://127.0.0.1:3080', 'content-type': 'image/png' })).status === 401 && (await post(PIC, 'x', { ...browserHeaders(), 'content-type': 'text/html' })).status === 400 && (await post('/kybernos-pii/picture', 'x', png)).status === 400 && (await post(PIC, '', png, 'GET')).status === 405 && seen.length === 0)
  const p = await post(PIC, 'abc', png)
  ok('it answers the boxes it would leave with', p.status === 200 && p.body.id === 'sha256:a' && p.body.state === 'read' && p.body.boxes.length === 1 && JSON.stringify(seen) === '[[3,"image/png"]]', p.body)
  ok('for a model of this computer it is not even read', (await post('/kybernos-pii/picture?chat=c&provider=ollama&model=m', 'abc', png)).body.state === 'local' && seen.length === 1)
  const OPEN = '/kybernos-pii/picture/open'
  ok('a box taken off: 401 without a session, 400 for anything odd', (await post(OPEN, '{}', { origin: 'http://127.0.0.1:3080' })).status === 401 && (await post(OPEN, 'no', browserHeaders())).status === 400 && (await post(OPEN, '{"chat":"c","id":"a","keys":[1]}', browserHeaders())).status === 400 && seen.length === 1)
  ok('else it is remembered for this chat', (await post(OPEN, '{"chat":"c","id":"a","keys":["k"]}', browserHeaders())).status === 200 && JSON.stringify(seen[1]) === '["c","a",["k"]]')
  ok('the pictures that left unread are counted', (await post('/kybernos-pii/masked?chat=c', '', browserHeaders(), 'GET')).body.unread === 1)
}
state = 'READY'
ok('with the model: names and rules', (await hit('/kybernos-pii/state')).body.mode === 'names')
delete globalThis[MODELS]
{
  const home = mkdtempSync(join(tmpdir(), 'kb-pii-'))
  mkdirSync(join(home, 'profiles', 'web'), { recursive: true })
  const said = (text) => { writeFileSync(join(home, 'profiles', 'web', 'cordis.patch.yml'), text); return language(home) }
  const row = (p) => `- id: ui-locale\n  name: '@deepseek-ai/dsh-client-locale'\n  config:\n    preference: ${p}\n- id: other\n  config:\n    preference: fr\n`
  ok('the tags follow the language of the app', language(join(home, 'none')) === 'en' && said(row('fr-FR')) === 'fr' && said(row('kybernos')) === 'fr' && said(row('en')) === 'en' && said('- id: other\n') === 'en')
  rmSync(home, { recursive: true, force: true })
}
console.log(bad === 0 ? 'all green' : bad + ' failed'); process.exit(bad === 0 ? 0 : 1)
