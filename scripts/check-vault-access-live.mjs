#!/usr/bin/env node
// « Allowed for » of the Vault on a REAL GUI (docs/vault.md, « Who may use an item »): the form shows the owner's chats, the teams and the workspaces of this
// computer, saves the choice, and the item's page says it back. Three API keys are made for a public echo site with made-up values, then removed at the end.
//
//   KB_HOST=127.0.0.1:<sandbox port> DSH_HOME=<sandbox>/home/.dsh node scripts/check-vault-access-live.mjs [--shots <dir>] [--keep]
//
// It REFUSES to run against the real DSH (127.0.0.1:3080) or without an isolated DSH_HOME, and needs at least one team (kybers/<id>/kyber.yml) in that home.
// --keep leaves the three items in place (for the chat checks that follow it). The pictures are for the report: never commit them (AGENTS.md rule 4).
// Exit code: 0 all green, 1 a check failed, 3 inconclusive.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openLivePage, openSettings, goToSettingsPage, waitFor } from './live-page.mjs'

const args = process.argv.slice(2)
const shotsDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null
const keep = args.includes('--keep')
const HOST = process.env.KB_HOST || '127.0.0.1:3080'
const DSH_HOME = process.env.DSH_HOME || ''
if (HOST === '127.0.0.1:3080') { console.error('○ inconclusive: this check writes to the DSH it talks to; use an isolated instance, never :3080.'); process.exit(3) }
if (!DSH_HOME.includes('.kybernos-sandbox')) { console.error('○ inconclusive: DSH_HOME is not an isolated instance (' + (DSH_HOME || 'unset') + ')'); process.exit(3) }
if (shotsDir !== null) mkdirSync(shotsDir, { recursive: true })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 260))) }
}

const live = await openLivePage({ width: 1400, height: 1000 }).catch((e) => { console.error('○ inconclusive: ' + e.message); process.exit(3) })
const { page } = live
const val = async (e, ms) => (await page.evalJs(e, ms)).val
const shot = async (name) => { if (shotsDir !== null) await page.shot(join(shotsDir, name + '.png')) }
const q = (sel) => JSON.stringify(sel)
const click = async (sel) => {
  const r = await val(`(() => { const e = document.querySelector(${q(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
  if (!r) return false
  for (const t of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type: t, x: r.x, y: r.y, button: 'left', clickCount: 1 })
  await sleep(250)
  return true
}
const typeInto = async (sel, text) => {
  await click(sel)
  await val(`(() => { const e = document.querySelector(${q(sel)}); e.focus(); e.select && e.select() })()`)
  await page.send('Input.insertText', { text })
  await sleep(120)
}
const pressed = (g) => val(`(document.querySelector('[data-kb="vault-access"] [data-act="grant"][data-v=${JSON.stringify(g)}]') || {}).getAttribute ? document.querySelector('[data-kb="vault-access"] [data-act="grant"][data-v=${JSON.stringify(g)}]').getAttribute('aria-pressed') : null`)
const marker = `!!document.querySelector('[data-kb="vault-page"]') && !document.querySelector('[data-kb="vault-loading"]')`
const getJson = (path) => val(`fetch(${q(path)}).then((r) => r.text())`, 8000).then((s) => JSON.parse(s))

const RUN = Math.random().toString(36).slice(2, 6)
const made = []
try {
  await sleep(1500)
  if (!(await openSettings(page)) || !(await goToSettingsPage(page, /^(Vault|Coffre)$/, { marker, markerMs: 15000 }))) { console.error('○ inconclusive: the Vault page did not open'); await live.close(); process.exit(3) }
  const scopes = await getJson('/kybernos-vault/scopes')
  check('the host lists the teams and workspaces of this computer', scopes.ok === true && scopes.teams.length > 0, scopes)
  if (scopes.teams.length === 0) throw new Error('no team in this home')
  const team = scopes.teams[0]
  const space = scopes.workspaces[0] || null

  // Three API keys: chats only (the default), one team only, and chats + team limited to one workspace.
  const plans = [
    { name: 'Chats key ' + RUN, grants: ['chats'] },
    { name: 'Team key ' + RUN, grants: ['team:' + team.id] },
    { name: 'Everywhere key ' + RUN, grants: ['chats', 'team:' + team.id].concat(space ? ['workspace:' + space.id] : []) }
  ]
  for (const [i, p] of plans.entries()) {
    console.log('add « ' + p.name + ' »')
    await click('[data-act="menu"]')
    await click('[data-act="new"][data-v="apikey"]')
    await waitFor(page, `!!document.querySelector('[data-kb="vault-access"]')`, 6000)
    // « Allowed for » is one line (lot 2): « Edit » opens the whole list; every group is unfolded so that each box can be clicked where it is drawn
    check('« Allowed for » is one summary line with « Edit »', /(My chats|Mes conversations)/.test(String(await val(`(document.querySelector('[data-kb="vault-access-summary"]') || {}).innerText`))))
    await click('[data-kb="vault-access"] [data-act="grant-edit"]')
    await waitFor(page, `!!document.querySelector('[data-kb="vault-access-box"]')`, 4000)
    await val(`document.querySelectorAll('[data-kb="vault-access-box"] details').forEach((d) => { d.open = true })`)
    check('the form has the « Allowed for » card, with « My chats » on by default', (await pressed('chats')) === 'true')
    check('and a chip for the team « ' + team.name + ' »' + (space ? ' and one for the workspace' : ''), (await pressed('team:' + team.id)) === 'false' && (space === null || (await pressed('workspace:' + space.id)) === 'false'))
    await typeInto('[data-kb="vault-in-name"]', p.name)
    await typeInto('[data-kb="vault-in-origin0"]', 'https://httpbin.org')
    await typeInto('[data-kb="vault-in-value"]', 'made-up-' + RUN + '-' + i)
    for (const g of ['chats', 'team:' + team.id].concat(space ? ['workspace:' + space.id] : [])) {
      if (((await pressed(g)) === 'true') !== p.grants.includes(g)) await click(`[data-kb="vault-access"] [data-act="grant"][data-v=${JSON.stringify(g)}]`)
    }
    if (i === 0) {
      // nothing ticked at all is refused in the form, in words
      await click(`[data-kb="vault-access"] [data-act="grant"][data-v="chats"]`)
      await click('[data-act="save"]')
      await sleep(600)
      check('saving with nobody allowed is refused, next to the card', (await val(`!!document.querySelector('[data-kb="vault-access"] .kbvlt-err')`)) === true)
      await shot('access-00-nobody-refused')
      await click(`[data-kb="vault-access"] [data-act="grant"][data-v="chats"]`)
    }
    await shot('access-0' + (i + 1) + '-form')
    await click('[data-act="save"]')
    const ok = await waitFor(page, `[...document.querySelectorAll('[data-kb="vault-item"]')].some((e) => e.innerText.includes(${q(p.name)}))`, 10000)
    check('it is in the list', ok !== null)
    const list = await getJson('/kybernos-vault/list')
    const row = (list.entries || []).find((e) => e.name === p.name)
    if (row) made.push(row.id)
    check('the host stored « Allowed for » as chosen', row !== undefined && JSON.stringify([...row.access].sort()) === JSON.stringify([...p.grants].sort()), row && row.access)
  }

  console.log('the item page says it back')
  await click(`[data-kb="vault-item"]`)
  await sleep(300)
  const items = await val(`[...document.querySelectorAll('[data-kb="vault-item"]')].map((e) => e.innerText.split('\\n')[0])`)
  for (const p of plans) {
    await val(`(() => { const e = [...document.querySelectorAll('[data-kb="vault-item"]')].find((x) => x.innerText.includes(${q(p.name)})); if (e) e.setAttribute('data-e2e', '1') })()`)
    await click('[data-kb="vault-item"][data-e2e="1"]')
    await val(`document.querySelectorAll('[data-e2e]').forEach((e) => e.removeAttribute('data-e2e'))`)
    await sleep(500)
    const grant = await val(`[...document.querySelectorAll('[data-kb="vault-grant"]')].map((e) => e.innerText).join('\\n')`)
    const want = p.grants.includes('chats') ? /(My chats|Mes conversations)/ : new RegExp(team.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    check('« ' + p.name + ' »: the page shows who it is allowed for', want.test(grant) && grant.split('\n').filter((l) => l.trim() !== '').length === p.grants.length, grant)
    await shot('access-detail-' + p.name.split(' ')[0].toLowerCase())
  }
  if (!Array.isArray(items)) check('the list was readable', false)

  console.log('a team that no longer exists is refused by the host')
  const bad = await val(`fetch('/kybernos-vault/update', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: ${q(made[0] || '')}, access: ['team:../x'] }) }).then((r) => r.status)`)
  check('a malformed grant is answered 400', bad === 400, bad)
} catch (e) {
  check('the run finished', false, e.message)
} finally {
  if (!keep) {
    for (const id of made) await val(`fetch('/kybernos-vault/remove', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: ${q('')} + ${JSON.stringify(id)} }) }).then((r) => r.status)`)
    if (made.length) console.log('  · cleanup: the ' + made.length + ' items made by this check were removed')
  } else console.log('  · kept: ' + made.length + ' items (run suffix ' + RUN + ')')
  await live.close()
}
console.log('\n' + pass + ' ✓  ' + fail + ' ✗')
process.exit(fail === 0 ? 0 : 1)
