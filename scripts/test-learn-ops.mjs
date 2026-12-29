// A gesture shown once and done again (packages/kybernos-vault/hands-ops-learn.mjs), on a real Chrome and a small site of our own (scripts/lib-learn-site.mjs).
//   node scripts/test-learn-ops.mjs
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHandsServer, LONG_OPS, PROFILES } from '../packages/kybernos-vault/hands-server.mjs'
import { LEARN_OPS, storeFile } from '../packages/kybernos-vault/hands-ops-learn.mjs'
import { fileKeyStore } from '../packages/kybernos-vault/key-store.mjs'
import { findChrome } from '../packages/kybernos-vault/browser-chrome.mjs'
import { startLumen } from './lib-learn-site.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail)?.slice(0, 900))); if (!cond) failed += 1 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
ok('the owner channel only, beside the others', LEARN_OPS.every((o) => PROFILES.owner.has(o) && !PROFILES.agent.has(o) && LONG_OPS.includes(o)))
if (findChrome() === null) { console.log('SKIPPED: no Chrome installed on this machine: the real-browser part of test-learn-ops.mjs did not run'); process.exit(failed === 0 ? 0 : 1) }

const site = await startLumen()
const root = mkdtempSync(join(tmpdir(), 'kbl-'))
const dir = join(root, 'vault')
let relay = null
const handle = createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')), browser: { proxy: { allow: [site.host, site.other] }, supervisor: { extra: process.getuid?.() === 0 ? ['--no-sandbox'] : [] }, expose: (s) => { relay = s.relay } } })
const ask = async (op, params = {}) => { const r = await handle({ id: 1, op, params }); if (r.ok !== true) throw Object.assign(new Error(r.error.message), { code: r.error.code }); return r.result }
const refused = async (op, params) => { try { await ask(op, params); return null } catch (e) { return e.code } }
const size = { width: 800, height: 600, scale: 1 }
let view
const until = async (pred, ms = 6000) => { const end = Date.now() + ms; let after = 0; let r; while (Date.now() < end) { r = await ask('viewFrame', { id: view, after, waitMs: 300 }); if (r.gone) return r; after = r.seq; if (pred(r)) return r } return { ...r, data: undefined, timedOut: true } }
const click = async (y) => { const a = { do: 'mouse', x: 100 / 800, y: (y + 15) / 600 }; return ask('viewAct', { id: view, acts: [{ ...a, type: 'down' }, { ...a, type: 'up' }] }) }
const type = (t) => ask('viewAct', { id: view, acts: [{ do: 'text', text: t }] })
const state = async (pred, ms = 5000) => { const end = Date.now() + ms; let s; do { s = await ask('learnState'); if (pred(s)) return s; await sleep(80) } while (Date.now() < end); return { ...s, timedOut: true } }
const go = async (path, title) => { await ask('viewAct', { id: view, acts: [{ do: 'open', url: site.base + path }] }); return until((r) => r.title.startsWith(title)) }

try {
  console.log('what the site says')
  const look = await ask('learnLook', { url: site.base + '/' })
  ok('its name, its terms, and the sentence that forbids it', look.title === 'Comptoir Lumen' && look.terms.found && look.terms.forbids && /robot/.test(look.terms.quote) && look.api === null, look)

  console.log('a lesson: signing in')
  ok('the right to use the account is asked first', await refused('learnStart', { url: site.base + '/', ...size }) === 'right_needed')
  const l = await ask('learnStart', { url: site.base + '/', right: 'risk', name: 'Comptoir Lumen', ...size })
  view = l.view
  await until((r) => r.title.startsWith('Connexion'))
  const entry = await ask('add', { kind: 'login', name: 'Atelier', origins: [site.base], secret: { username: 'atelier@test.fr', password: 'Tr3s-Secret!' } })
  await ask('learnFill', { entryId: entry.id })
  const inn = await until((r) => r.title === 'n3'); ok('the vault signs in', inn.title === 'n3', [inn, site.hits])
  ok('nothing is noted before the recording', (await ask('learnState')).steps.length === 0)

  console.log('a list')
  await ask('learnRecord', { on: true, goal: 'Lire mes commandes du mois' })
  ok('« done » with nothing shown', await refused('learnDone') === 'nothing_seen')
  await click(20)
  await ask('viewAct', { id: view, acts: [{ do: 'choose', index: 1 }] })
  await until((r) => r.title === 'n2')
  const noted = await state((s) => s.steps.length > 0)
  ok('the step, in the words of the page', noted.steps.length === 1 && noted.steps[0].label === 'Mois' && noted.steps[0].value === 'Décembre', noted.steps)
  let d = await ask('learnDone'); if (process.env.DBG) console.log(JSON.stringify(d), site.hits)
  ok('the request that is the gesture', d.draft.out.kind === 'json' && d.draft.write === false && d.draft.fields.length === 1 && d.draft.fields[0].label === 'Mois' && d.draft.fields[0].free, d.draft)
  ok('the e-mail of the answer is off, the session is told as hidden', d.draft.out.columns.find((c) => c.key === 'contact.email')?.on === false && d.draft.masked.includes('session'), d.draft)
  ok('what the model is told holds no value', !/2026|Décembre|LU-11|lumen\.test|tick-|s3cr3t/.test(JSON.stringify(d.model)), d.model)
  ok('it is tried before it is kept', await refused('learnKeep') === 'not_tried')
  const field = d.draft.fields[0].id
  const tried = await ask('learnTry', { values: { [field]: '2026-11' } })
  ok('tried with another value', tried.result.rows.length === 1 && tried.result.rows[0].Ref === 'LU-1171' && tried.result.rows[0]['Total ht'] === 352 && !JSON.stringify(tried.result).includes('@'), tried.result)
  await ask('learnEdit', { columns: [{ key: 'month', on: false }], description: 'La liste du mois.' })
  const kept = await ask('learnKeep')
  const app = kept.kept.app
  const list = kept.kept.action
  ok('kept: the app and its action', kept.app.name === 'Comptoir Lumen' && kept.app.right.kind === 'risk' && kept.app.actions[0].slug === 'lire_mes_commandes_du_mois' && kept.app.actions[0].args[0].name === 'mois', kept.app)
  ok('on disk: no session, no ticket, no value in clear, for this user only', !/s3cr3t|tick-|2026-12|lumen\.test/.test(readFileSync(storeFile(dir), 'utf8')) && (statSync(storeFile(dir)).mode & 0o777) === 0o600)

  console.log('a use')
  const t0 = Date.now()
  const r1 = await ask('learnedRun', { app, action: list, args: { mois: '2026-12' }, by: 'chat' })
  const t1 = Date.now()
  const r2 = await ask('learnedRun', { app, action: list, args: { mois: '2026-11' }, by: 'chat' })
  ok('it answers, cut to what was chosen', r1.rows.length === 2 && r2.rows.length === 1 && !('Month' in r1.rows[0]), r1)
  console.log('    first use ' + (t1 - t0) + ' ms, next ' + (Date.now() - t1) + ' ms')
  ok('a missing value', await refused('learnedRun', { app, action: list, args: {} }) === 'missing_value')

  console.log('an order: nothing leaves while it is shown')
  await go('/new', 'Nouvelle')
  await ask('learnRecord', { on: true })
  await click(20); await type('AMP-E27'); await click(70); await type('12'); await click(120)
  const held = await state((s) => s.held !== null)
  ok('it is held', held.held?.method === 'POST' && site.orders.filter((o) => o !== 'stats').length === 0, held)
  ok('« done » asks for an answer first', await refused('learnDone') === 'held')
  await ask('learnHeld', { keep: true })
  await until((r) => r.title === 'refused')
  d = await ask('learnDone')
  ok('two fields to choose, the address hidden', d.draft.write && d.draft.fields.filter((f) => f.free).map((f) => f.label).join() === 'Article,Quantité' && d.draft.masked.includes('Address') && !JSON.stringify(d.draft).includes('rue des Lampes'), d.draft)
  ok('its try sends nothing', (await ask('learnTry')).result.dry === true && site.orders.filter((o) => o !== 'stats').length === 0)
  await ask('learnEdit', { name: 'Passer une commande', fields: [{ id: d.draft.fields.find((f) => f.label === 'Quantité').id, max: 50 }] })
  const order = (await ask('learnKeep')).kept.action
  ok('a dry run of the kept action sends nothing', (await ask('learnedRun', { app, action: order, args: { article: 'X', quantite: 1 }, dry: true })).dry === true && site.orders.filter((o) => o !== 'stats').length === 0)
  ok('a change needs a use id', await refused('learnedRun', { app, action: order, args: { article: 'AMP-E27', quantite: 6 } }) === 'bad_request')
  ok('over the limit: refused, nothing sent', await refused('learnedRun', { app, action: order, useId: 'use-000001', args: { article: 'AMP-E27', quantite: 51 } }) === 'over_limit' && site.orders.filter((o) => o !== 'stats').length === 0)
  const done = await ask('learnedRun', { app, action: order, useId: 'use-000002', args: { article: 'CAB-10', quantite: 6 }, by: 'chat' })
  const sent = site.orders.filter((o) => o !== 'stats')
  ok('a use sends it once, with the new values and the hidden address', sent.length === 1 && JSON.stringify(sent[0]) === '{"lines":[{"ref":"CAB-10","qty":6}],"address":"3 rue des Lampes"}', sent)
  ok('its answer, without what is private', JSON.stringify(done).includes('LU-1190') && !JSON.stringify(done).includes('@'), done)
  ok('the same use is never sent twice', await refused('learnedRun', { app, action: order, useId: 'use-000002', args: { article: 'CAB-10', quantite: 6 } }) === 'already_used' && site.orders.filter((o) => o !== 'stats').length === 1)

  console.log('a form of the page, that answers in a new tab')
  await go('/form', 'Formulaire')
  await ask('learnRecord', { on: true })
  await click(20); await type('SUS-VF'); await click(70)
  ok('it is held too', (await state((s) => s.held !== null)).held?.method === 'POST' && site.orders.filter((o) => o !== 'stats').length === 1, site.orders)
  await ask('learnHeld', { keep: true })
  d = await ask('learnDone')
  ok('its ticket is hidden, its field is free', d.draft.write && d.draft.fields.filter((f) => f.free).map((f) => f.label).join() === 'Référence' && !JSON.stringify(d).includes('one-time'), d.draft)
  await ask('learnTry')
  await ask('learnEdit', { name: 'Demander un devis' })
  const quote = (await ask('learnKeep')).kept.action
  await ask('learnedRun', { app, action: quote, useId: 'use-form-01', args: { reference: 'A&B' } })
  ok('the ticket of the day is read in the page', site.orders.at(-1) === 'form:ref=A%26B&authenticity_token=one-time-' + site.tickets && site.tickets > 1, site.orders)
  site.orders.pop()
  await ask('learnedRemove', { app, action: quote })

  console.log('a frame of another site')
  await go('/framed', 'Cadre')
  await ask('learnRecord', { on: true })
  await sleep(500)
  await click(25)
  await sleep(900)
  ok('what it sends is held as well', (await ask('learnState')).held !== null && site.orders.filter((o) => o !== 'stats').length === 1, [await ask('learnState'), site.orders])
  await ask('learnHeld', { keep: true }); await ask('learnRecord', { on: false })

  console.log('a search sent as a POST')
  await go('/new', 'Nouvelle')
  await ask('learnRecord', { on: true })
  await click(20); await type('ampoule'); await click(170)
  await state((s) => s.held !== null)
  await ask('learnHeld', { keep: false })
  await until((r) => r.title === 'ok')
  await sleep(200)
  d = await ask('learnDone')
  ok('it goes on when the person says it only searches', d.draft.write === false && d.draft.fields.some((f) => f.free && f.label === 'Article'), d.draft)

  console.log('a file, and a page made by the server')
  await go('/orders', 'n3')
  await ask('learnRecord', { on: true })
  await click(70)
  await sleep(700)
  d = await ask('learnDone')
  ok('the file is the gesture, its number is free', d.draft.out.kind === 'file' && d.draft.fields.some((f) => f.free && f.value === 'LU-1184'), d)
  ok('tried', (await ask('learnTry')).result.file?.name === 'facture-LU-1184.pdf')
  await ask('learnEdit', { name: 'Télécharger une facture' })
  const bill = (await ask('learnKeep')).app.actions.find((a) => a.name === 'Télécharger une facture')
  const f1 = await ask('learnedRun', { app, action: bill.id, args: { [bill.args[0].name]: 'LU-1187' } })
  const f2 = await ask('learnedRun', { app, action: bill.id, args: { [bill.args[0].name]: 'LU-1187' } })
  ok('the file is kept in a folder of its own, never over another', existsSync(f1.file.path) && readFileSync(f1.file.path, 'utf8') === '%PDF-1.4 LU-1187' && f2.file.name === 'facture-LU-1187 (2).pdf' && f1.file.path.includes('app-files'), [f1, f2])
  // The download leaves the existing orders page at n3. A second open can
  // match that stale title and record the next page's initial JSON request.
  const formPage = await go('/form', 'Formulaire')
  if (formPage.gone || formPage.timedOut) throw new Error('Expected the intermediate form before recording history')
  const ordersPage = await go('/orders', 'n3')
  if (ordersPage.gone || ordersPage.timedOut) throw new Error('Orders did not finish loading before recording history')
  await ask('learnRecord', { on: true })
  await click(120)
  await until((r) => r.title.startsWith('Historique'))
  await sleep(300)
  d = await ask('learnDone')
  ok('a table of a page', d.draft.out.kind === 'table' && d.draft.out.columns.map((c) => c.on).join() === 'true,true,false', d.draft)
  ok('tried', (await ask('learnTry')).result.rows?.length === 3)

  console.log('the assistant knows nothing of these pages')
  ok('they are not in its list', (await ask('viewList')).pages.length === 0, await ask('viewList'))
  await ask('learnStop')
  ok('the lesson ends with its page', (await ask('learnState')).lesson === null && (await ask('viewFrame', { id: view })).gone === true)

  console.log('the app changes')
  await sleep(100)
  site.version = 2
  ok('it stops', await refused('learnedRun', { app, action: list, args: { mois: '2026-12' } }) === 'changed')
  ok('and says so', (await ask('learnedList')).apps[0].actions.find((a) => a.id === list).state === 'changed')
  const fix = await ask('learnedRepair', { app, action: list })
  ok('found again, compared', fix.draft.compare.same.includes('Ref') && fix.draft.compare.added.includes('Discount') && fix.draft.compare.lost.length === 0 && fix.draft.fields.some((f) => f.free && f.label === 'Mois'), fix.draft)
  const again = await ask('learnTry', { values: { [fix.draft.fields.find((f) => f.free).id]: '2026-12' } })
  ok('tried', again.result.rows.length === 2, again.result)
  const v2 = (await ask('learnKeep')).app.actions.find((a) => a.id === list)
  ok('the new version is kept, with the one before', v2.version === 2 && v2.state === 'ok' && v2.hasPrevious && v2.slug === 'lire_mes_commandes_du_mois', v2)
  ok('it answers again', (await ask('learnedRun', { app, action: list, args: { mois: '2026-12' } })).rows.length === 2)
  ok('a change of data is never repaired alone', await refused('learnedRepair', { app, action: order }) === 'not_found')

  console.log('the session ends')
  site.signedIn = false
  ok('it is told apart from a change', await refused('learnedRun', { app, action: list, args: { mois: '2026-12' } }) === 'needs_signin')
  ok('and an order is not sent', await refused('learnedRun', { app, action: order, useId: 'use-000003', args: { article: 'A', quantite: 1 } }) === 'needs_signin' && site.orders.filter((o) => o !== 'stats').length === 1)

  console.log('the owner\'s settings')
  await ask('learnedSet', { app, action: list, on: false })
  ok('off', await refused('learnedRun', { app, action: list, args: {} }) === 'switched_off')
  ok('a limit is changed', (await ask('learnedSet', { app, action: order, limits: { quantite: 5 } })).app.actions.find((a) => a.id === order).args.find((a) => a.name === 'quantite').max === 5)
  ok('the uses, without any value', (await ask('learnedUses', { app })).uses.length > 5 && !/2026-|CAB-10/.test(JSON.stringify(await ask('learnedUses', { app }))))
  await ask('learnedRemove', { app })
  ok('removed', (await ask('learnedList')).apps.length === 0)
  writeFileSync(storeFile(dir), '{broken')
  ok('a damaged list is never written over', await refused('learnedSet', { app, name: 'x' }) === 'damaged' && readFileSync(storeFile(dir), 'utf8') === '{broken')
} catch (e) { ok('no error', false, { m: e.message, c: e.code, s: e.stack?.split('\n').slice(1, 4) }) } finally {
  await ask('browserStop').catch(() => {})
  site.close()
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
