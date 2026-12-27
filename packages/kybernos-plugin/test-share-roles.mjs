#!/usr/bin/env node
/** « Share this project » on a team: the members are read here and managed on the website.
 *
 *  The server refuses a device token on a team's members (`403 managed_on_web`: inviting, adding, removing someone else, changing a role), so that a stolen
 *  device cannot change a team. The dialog therefore shows the list and each person's role as words, and ONE button that opens the members page of the
 *  website, signed in, through the Cloud plugin's `console/link` route. No form, no role selector, no remove button, and nothing written from here.
 *  It works with a server that does not refuse yet. (Before, the selectors said « Member » / « Administrator »: recette L2-17. The words stay.)
 *
 *  The dialog is cut out of client.js and rendered on a small React (lib-lite-react-test.mjs) with a fake server behind `fetch`.
 *
 *  Usage: node packages/kybernos-plugin/test-share-roles.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createLite } from './lib-lite-react-test.mjs'
import { entry, hasEntry } from './lib-i18n-test.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(join(here, 'client.js'), 'utf8')
let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

// ── the dictionary, as the page has it (i18n/*.json) ──
const text = (key, lang) => { assert.ok(hasEntry(key), key + ' is in the dictionary, in both languages'); return entry(key)[lang === 'fr' ? 'kybernos' : 'en'] }
const NEW_WORDS = ['kbsd.members.web', 'kbsd.members.web.opened', 'kbsd.members.web.failed', 'kbsd.members.adminonly', 'kbsd.members.unavail']

// ── 1. the words ──
{
  assert.equal(text('kbsd.members.web', 'en'), 'Manage members on the website')
  assert.equal(text('kbsd.members.web', 'fr'), 'Gérer les membres sur le site')
  for (const key of NEW_WORDS) {
    assert.ok(text(key, 'en').length > 10 && text(key, 'fr').length > 10, key)
    // The ready-made languages carry them too.
    for (const lang of ['ar', 'es']) {
      const pack = JSON.parse(readFileSync(join(here, 'i18n', 'ready', lang + '.pack.json'), 'utf8'))
      assert.ok(typeof pack.kb[key] === 'string' && pack.kb[key].length > 5, key + ' in ' + lang)
    }
  }
  assert.equal(text('kbsd.role.member', 'en'), 'Member')
  assert.equal(text('kbsd.role.admin', 'en'), 'Administrator')
  assert.equal(text('kbsd.role.member', 'fr'), 'Membre')
  assert.equal(text('kbsd.role.admin', 'fr'), 'Administrateur')
  for (const gone of ['kbsd.invite', 'kbsd.invite.adminonly', 'kbsd.email.ph', 'kbsd.remove', 'kbsd.admin.confirm', 'kbsd.err.invite', 'kbsd.ok.role']) {
    assert.equal(hasEntry(gone), false, gone + ' went with the form')
  }
  ok('the button, its two outcomes and the two hints are written in English, French, Arabic and Spanish; the form’s words are gone')
}

// ── the dialog, cut out and rendered ──
const lite = createLite()
const { React } = lite
const h = React.createElement
const a = src.indexOf('const kbSpJson = ')
const b = src.indexOf('\n\n\n    // The page a team\'s sheet opens at')
assert.ok(a > 0 && b > a, 'found the share dialog')

const world = {}
const json = (body, status = 200) => ({ status, json: async () => JSON.parse(JSON.stringify(body)) })
const fakeFetch = async (url, opts) => {
  world.inflight += 1
  try {
    await new Promise((r) => setTimeout(r, 1))
    const method = opts && opts.method ? opts.method : 'GET'
    const body = opts && opts.body ? JSON.parse(opts.body) : null
    world.calls.push({ method, url: String(url), body })
    if (url === '/kybernos/share' && method === 'GET') return json({ ok: true, shares: {} })
    if (url === '/kybernos-cloud/status') return json({ connected: true, state: { user: { id: 'u-me', name: 'Ada Lovelace', email: 'ada@example.test' }, workspaces: [{ id: 'w0', name: 'Personal' }, { id: 'w1', name: 'Atelier' }], active_workspace_id: world.space, web_url: 'https://app.example.test' } })
    if (url === '/kybernos-cloud/members') return world.list === null ? json({ ok: false, error: 'indisponible' }) : json({ ok: true, workspace_id: 'w1-listed', members: world.list })
    if (url === '/kybernos-cloud/console/link' && method === 'POST') return world.link()
    return json({ ok: false, error: 'not stubbed: ' + url }, 404)
  } finally { world.inflight -= 1 }
}
const scope = {
  React, h, fetch: fakeFetch, Icon: (n) => h('i', { 'data-icon': n }), kbPortalDe: (el) => el, kbAncreDe: () => null,
  kbt: (key) => text(key, world.lang), kbe: (s) => s,
  host: { call: async () => ({ ok: false }) }, timerSvc: { timeout: (f, ms) => setTimeout(f, ms) }, kbServer: { web: 'https://app.example.test' },
  window: { innerWidth: 1200, innerHeight: 800, addEventListener () {}, removeEventListener () {}, dispatchEvent () {}, open: (url) => { world.tabs.push(url); return world.blocked ? null : {} } },
  document: undefined,
}
const Share = new Function(...Object.keys(scope), src.slice(a, b) + '\nreturn KbShareDialog')(...Object.values(scope))
const q = (root, mark) => lite.find(root.tree, (n) => n.props['data-kb'] === mark)
const one = (root, mark) => { const l = q(root, mark); assert.equal(l.length, 1, mark + ' appears once (found ' + l.length + ')'); return l[0] }
const opts = (sel) => lite.find(sel, (n) => n.tag === 'option').map((o) => [o.props.value, lite.textOf(o)])
const settle = (root) => root.settle(() => world.inflight > 0)
const members = () => [
  { user_id: 'u-2', role: 'member', name: 'Bob Martin', email: 'bob@example.test' },
  { user_id: 'u-o', role: 'owner', name: 'Olga Owner' },
  { user_id: 'u-me', role: 'admin', name: 'Ada Lovelace', email: 'ada@example.test' },
]
const item = { kind: 'workspace', id: 'p1', titre: 'My project', anchor: null }
const fresh = async (over = {}) => {
  Object.assign(world, { calls: [], tabs: [], inflight: 0, lang: 'en', space: 'w1', list: members(), blocked: false, link: () => json({ ok: true, opened: true }) }, over)
  const root = lite.mount(h(Share, { item, onClose () {} }))
  await settle(root)
  return root
}
const press = async (root, mark) => { one(root, mark).props.onClick({}); await settle(root) }
const posts = () => world.calls.filter((c) => c.method === 'POST')

// ── 2. the list, read only ──
{
  const root = await fresh()
  const rows = q(root, 'share-member')
  assert.deepEqual(rows.map((r) => lite.textOf(one({ tree: r }, 'share-member-role'))), ['Owner', 'Member', 'Administrator'], 'the owner first, each role as a word')
  assert.ok(lite.textOf(rows[2]).includes('Ada Lovelace') && lite.textOf(rows[2]).includes('You'))
  const list = one(root, 'share-members')
  assert.deepEqual(lite.find(list, (n) => ['select', 'input', 'button'].includes(n.tag)), [], 'nothing to type, pick or press in the list')
  assert.deepEqual(lite.find(root.tree, (n) => n.tag === 'input'), [], 'no invitation form')
  assert.deepEqual(q(root, 'share-invite').concat(q(root, 'share-member-remove'), q(root, 'share-invite-btn')), [])
  assert.equal(q(root, 'share-members-reason').length, 0, 'an administrator needs no hint')
  assert.equal(lite.textOf(one(root, 'share-members-web')), 'Manage members on the website ↗')
  assert.deepEqual(posts(), [], 'opening the dialog writes nothing')
  ok('the members are listed with their role as a word: no form, no selector, no remove button, one button to the website')
}

// ── 3. the button ──
{
  const root = await fresh()
  await press(root, 'share-members-web')
  assert.deepEqual(posts(), [{ method: 'POST', url: '/kybernos-cloud/console/link', body: { section: 'members', open: true, workspace_id: 'w1-listed' } }], 'the members page of the space that was listed')
  assert.deepEqual(world.tabs, [], 'the host opened the browser: the page opens no second tab')
  assert.equal(lite.textOf(one(root, 'share-note')), text('kbsd.members.web.opened', 'en'))
  ok('the button asks the host for the members page of that space, and says it opened')
}
{
  const root = await fresh({ link: () => json({ ok: true, opened: false, url: 'https://app.example.test/account#members' }) })
  await press(root, 'share-members-web')
  assert.deepEqual(world.tabs, ['https://app.example.test/account#members'], 'a host with no browser hands the address it checked: opened from the page')
  assert.equal(lite.textOf(one(root, 'share-note')), text('kbsd.members.web.opened', 'en'))
  ok('when the host cannot open a browser, the page opens the address it hands back')
}
for (const [why, over] of [
  ['the host refuses', { link: () => json({ ok: false, error: 'refuse', status: 403 }) }],
  ['no browser and a blocked tab', { blocked: true, link: () => json({ ok: true, opened: false, url: 'https://app.example.test/account#members' }) }],
  ['no Cloud route', { link: () => ({ status: 404, json: async () => { throw new Error('not json') } }) }],
]) {
  const root = await fresh(over)
  await press(root, 'share-members-web')
  assert.equal(lite.textOf(one(root, 'share-note')), text('kbsd.members.web.failed', 'en'), why)
  assert.equal(one(root, 'share-members-web').props.disabled, false, why + ': it can be tried again')
}
ok('a refusal, a blocked tab or a missing route is said, and the button can be pressed again')

// ── 4. a member who is not an administrator, and a server that lists nobody ──
{
  const list = members().map((m) => (m.user_id === 'u-me' ? Object.assign({}, m, { role: 'member' }) : m))
  const root = await fresh({ list })
  assert.equal(lite.textOf(one(root, 'share-members-reason')), text('kbsd.members.adminonly', 'en'))
  assert.equal(q(root, 'share-members-web').length, 1)
  ok('a simple member reads who may change the members, and can still open the page')
}
{
  const root = await fresh({ list: null })
  assert.equal(q(root, 'share-members').length, 0)
  assert.equal(lite.textOf(one(root, 'share-members-reason')), text('kbsd.members.unavail', 'en'))
  await press(root, 'share-members-web')
  assert.equal(posts()[0].body.workspace_id, 'w1', 'with no list, the active space')
  ok('with no list from the server, it is said, and the website is still reachable')
}

// ── 5. the personal space, and the project's own access for the team (local) ──
{
  const root = await fresh({ space: 'w0' })
  assert.equal(q(root, 'share-personal').length, 1)
  assert.deepEqual(q(root, 'share-members').concat(q(root, 'share-members-web'), q(root, 'share-members-reason')), [])
  assert.deepEqual(world.calls.filter((c) => c.url === '/kybernos-cloud/members'), [], 'nothing is asked about a personal space')
  ok('a personal space has no list and no button, only its sentence')
}
{
  const root = await fresh()
  assert.deepEqual(opts(one(root, 'share-team-select')), [['off', 'Off'], ['view', 'Can view'], ['edit', 'Can edit']], 'the « Team » access to this project (saved on this device, badge Local) keeps its own words')
  ok('the local « Team » access of the project keeps Off / Can view / Can edit (it is not a server role)')
}

// ── 6. French, and nothing writes members from the page ──
{
  const root = await fresh()
  world.lang = 'fr'
  root.update(h(Share, { item, onClose () {} }))
  await settle(root)
  assert.equal(lite.textOf(one(root, 'share-members-web')), 'Gérer les membres sur le site ↗')
  assert.deepEqual(q(root, 'share-member-role').map((n) => lite.textOf(n)), ['Propriétaire', 'Membre', 'Administrateur'])
  assert.equal(/members\/(invite|remove)/.test(src), false, 'the page calls no route that changes members')
  ok('the same in French, and no members-changing route is called anywhere in the page')
}

console.log('\n' + pass + ' checks passed')
