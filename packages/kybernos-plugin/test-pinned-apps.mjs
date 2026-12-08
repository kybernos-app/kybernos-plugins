// Unit tests for sidebar app pinning, URL sanitization, HTTP routes, Kaby tools, and theme extras.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  sanitizeAppUrl,
  validatePinnedApp,
  readPinnedApps,
  addPinnedApp,
  removePinnedApp,
  updatePinnedApp,
  handlePinnedAppsRequest,
  pinnedAppsToolDefinitions,
  registerPinnedAppsTools,
  ensureBuiltinApps,
  BUILTIN_APPS,
  PINNED_APPS_CHUNK_NAME
} from './pinned-apps.mjs'
import { parseThemeExtras } from './theme-installer.mjs'

const makeTempFile = () => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-pinned-apps-'))
  return { dir, file: join(dir, 'pinned-apps.json') }
}

test('sanitizeAppUrl allows http, https, and safe relative paths, rejects XSS schemes', () => {
  assert.equal(sanitizeAppUrl('https://linear.app/team').ok, true)
  assert.equal(sanitizeAppUrl('http://localhost:3000/app').ok, true)
  assert.equal(sanitizeAppUrl('/kybernos/art-raw?path=app.html').ok, true)

  for (const bad of [
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'blob:https://example.com/123',
    '//evil.example.com/phish',
    '/\\evil.example.com',
    'https://example.com/\nheader',
    '',
    '   ',
    null,
    42
  ]) {
    assert.equal(sanitizeAppUrl(bad).ok, false, 'should reject: ' + String(bad))
  }
})

test('store persistence: add, read, dedupe, remove, and corrupt JSON recovery', () => {
  const { dir, file } = makeTempFile()
  try {
    assert.deepEqual(readPinnedApps(file), [])

    const added = addPinnedApp(file, { title: 'CRM', url: 'https://crm.kaby.app', source: 'cloud', icon: '📊' })
    assert.equal(added.ok, true)
    assert.equal(added.app.title, 'CRM')
    assert.equal(added.app.source, 'cloud')
    assert.equal(added.app.pinnedBy, 'user')

    // Deduplicate by URL
    const updated = addPinnedApp(file, { title: 'CRM v2', url: 'https://crm.kaby.app/', source: 'cloud' })
    assert.equal(updated.ok, true)
    assert.equal(updated.apps.length, 1)
    assert.equal(updated.apps[0].title, 'CRM v2')
    assert.equal(updated.apps[0].id, added.app.id)

    // Persisted on disk
    const reloaded = readPinnedApps(file)
    assert.equal(reloaded.length, 1)
    assert.equal(reloaded[0].title, 'CRM v2')

    // Remove
    const removed = removePinnedApp(file, added.app.id)
    assert.equal(removed.ok, true)
    assert.equal(readPinnedApps(file).length, 0)

    // Corrupt JSON recovers safely
    writeFileSync(file, '{not valid json', 'utf8')
    assert.deepEqual(readPinnedApps(file), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('HTTP route handler: GET, POST, DELETE and error codes', () => {
  const { dir, file } = makeTempFile()
  try {
    // The first read pins the built-in CRM (the only app a fresh install has); nothing else.
    const r1 = handlePinnedAppsRequest(file, 'GET', '/kybernos/pinned-apps', null)
    assert.equal(r1.status, 200)
    assert.deepEqual(r1.body.apps.map((a) => a.id), ['crm'])

    const rBad = handlePinnedAppsRequest(file, 'POST', '/kybernos/pinned-apps', { title: 'XSS', url: 'javascript:alert(1)' })
    assert.equal(rBad.status, 400)
    assert.equal(rBad.body.ok, false)

    const rPost = handlePinnedAppsRequest(file, 'POST', '/kybernos/pinned-apps', { title: 'Dashboard', url: '/kybernos/art-raw?path=dash.html', source: 'creation' })
    assert.equal(rPost.status, 200)
    assert.equal(rPost.body.ok, true)
    const id = rPost.body.app.id

    const rGet = handlePinnedAppsRequest(file, 'GET', '/kybernos/pinned-apps', null)
    assert.equal(rGet.status, 200)
    assert.equal(rGet.body.apps.length, 2)

    const rDel = handlePinnedAppsRequest(file, 'DELETE', '/kybernos/pinned-apps/' + id, null)
    assert.equal(rDel.status, 200)
    assert.deepEqual(rDel.body.apps.map((a) => a.id), ['crm'])

    const rDelMissing = handlePinnedAppsRequest(file, 'DELETE', '/kybernos/pinned-apps/' + id, null)
    assert.equal(rDelMissing.status, 404)

    const rMethod = handlePinnedAppsRequest(file, 'PUT', '/kybernos/pinned-apps', {})
    assert.equal(rMethod.status, 405)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('built-in apps: the CRM is pinned by default, once, and stays unpinned when the person removes it', () => {
  const { dir, file } = makeTempFile()
  try {
    assert.equal(existsSync(file), false)
    const first = ensureBuiltinApps(file)
    assert.deepEqual(first, { ok: true, added: ['crm'] })
    const apps = readPinnedApps(file)
    assert.equal(apps.length, 1)
    assert.equal(apps[0].id, 'crm')
    assert.equal(apps[0].title, 'CRM')
    assert.equal(apps[0].source, 'builtin')
    assert.equal(apps[0].url, '/kybernos/apps/crm')
    assert.equal(apps[0].pinnedBy, 'system')
    assert.equal(apps[0].url, BUILTIN_APPS[0].url)

    // Asking again changes nothing (no duplicate, no rewrite).
    const before = readFileSync(file, 'utf8')
    assert.deepEqual(ensureBuiltinApps(file), { ok: true, added: [] })
    assert.equal(readFileSync(file, 'utf8'), before)

    // The person removes it: it is not offered again, on a later read or after other changes to the list.
    assert.equal(handlePinnedAppsRequest(file, 'DELETE', '/kybernos/pinned-apps/crm', null).status, 200)
    assert.deepEqual(ensureBuiltinApps(file), { ok: true, added: [] })
    handlePinnedAppsRequest(file, 'POST', '/kybernos/pinned-apps', { title: 'Dash', url: '/kybernos/art-raw?path=dash.html', source: 'creation' })
    assert.deepEqual(handlePinnedAppsRequest(file, 'GET', '/kybernos/pinned-apps', null).body.apps.map((a) => a.title), ['Dash'])
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).seeded, ['crm'])

    // To get it back: pin its address again (what « Add app » and Kaby's pin_sidebar_app do).
    const back = handlePinnedAppsRequest(file, 'POST', '/kybernos/pinned-apps', { title: 'CRM', url: '/kybernos/apps/crm', source: 'builtin', icon: 'globe' })
    assert.equal(back.status, 200)
    assert.equal(readPinnedApps(file).some((a) => a.url === '/kybernos/apps/crm'), true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('built-in apps: an existing list keeps its order, a hand-pinned CRM is not doubled, an unreadable file is never overwritten', () => {
  const { dir, file } = makeTempFile()
  try {
    // A person who already has pins (an update of Kybernos): the CRM comes after them.
    addPinnedApp(file, { title: 'Mine', url: 'https://mine.kaby.app', source: 'cloud' })
    assert.deepEqual(ensureBuiltinApps(file).added, ['crm'])
    assert.deepEqual(readPinnedApps(file).map((a) => a.title), ['Mine', 'CRM'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  const other = makeTempFile()
  try {
    // The CRM pinned by hand before this version existed (same address): recognised, not doubled, and counted as offered.
    addPinnedApp(other.file, { title: 'My CRM', url: '/kybernos/apps/crm', source: 'builtin' })
    assert.deepEqual(ensureBuiltinApps(other.file), { ok: true, added: [] })
    assert.equal(readPinnedApps(other.file).length, 1)
    assert.equal(readPinnedApps(other.file)[0].title, 'My CRM')
    assert.deepEqual(JSON.parse(readFileSync(other.file, 'utf8')).seeded, ['crm'])
  } finally {
    rmSync(other.dir, { recursive: true, force: true })
  }
  const broken = makeTempFile()
  try {
    // A file that is there but cannot be parsed is a file a person may still want: an automatic step leaves it alone.
    writeFileSync(broken.file, '{not valid json', 'utf8')
    assert.deepEqual(ensureBuiltinApps(broken.file), { ok: false, added: [] })
    assert.equal(readFileSync(broken.file, 'utf8'), '{not valid json')
    // An empty path never throws.
    assert.deepEqual(ensureBuiltinApps(''), { ok: false, added: [] })
  } finally {
    rmSync(broken.dir, { recursive: true, force: true })
  }
})

test('built-in apps: the « builtin » label is for the plugin\'s own pages only', () => {
  assert.equal(validatePinnedApp({ title: 'X', url: '/kybernos/apps/crm', source: 'builtin' }).ok, true)
  for (const url of ['https://evil.example.com/app', '/kybernos/art-raw?path=x.html', '/other/apps/crm']) {
    const res = validatePinnedApp({ title: 'X', url, source: 'builtin' })
    assert.equal(res.ok, false)
    assert.equal(res.error, 'invalid_source')
  }
})

test('Kaby tools: pin_sidebar_app, list_sidebar_apps, unpin_sidebar_app & registration', async () => {
  const { dir, file } = makeTempFile()
  try {
    const defs = pinnedAppsToolDefinitions(file)
    const byName = Object.fromEntries(defs.map((d) => [d.name, d]))

    const pinRes = await byName.pin_sidebar_app.execute({ title: 'Invoice App', url: 'https://invoices.kaby.app', source: 'cloud' })
    assert.equal(pinRes.ok, true)
    assert.equal(pinRes.app.pinnedBy, 'kaby')
    assert.ok(byName.pin_sidebar_app.output.render({ title: "Invoice App" }, pinRes)[0].text.includes('Invoice App'))

    const listRes = await byName.list_sidebar_apps.execute({})
    assert.equal(listRes.ok, true)
    assert.equal(listRes.apps.length, 1)

    const unpinRes = await byName.unpin_sidebar_app.execute({ id: pinRes.app.id })
    assert.equal(unpinRes.ok, true)
    assert.equal(readPinnedApps(file).length, 0)

    // Registration wires both tools and systemPrompt.context
    const registeredTools = []
    const registeredPrompts = []
    const mockCtx = {
      inject (deps, fn) {
        if (deps.includes('tools')) fn({ tools: { register: (t) => registeredTools.push(t.name) } })
        if (deps.includes('systemPrompt')) fn({ systemPrompt: { context: (c) => registeredPrompts.push(c) } })
      }
    }
    registerPinnedAppsTools(mockCtx, file)
    assert.deepEqual(registeredTools, ['pin_sidebar_app', 'unpin_sidebar_app', 'list_sidebar_apps'])
    assert.equal(registeredPrompts.length, 1)
    assert.equal(registeredPrompts[0].name, PINNED_APPS_CHUNK_NAME)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('theme-installer parseThemeExtras reads sidebarApps & initPrompt safely', () => {
  // Missing extras -> empty defaults, never throws
  assert.deepEqual(parseThemeExtras({ id: 'kybernos/basic' }), { sidebarApps: [], initPrompt: null })
  assert.deepEqual(parseThemeExtras(null), { sidebarApps: [], initPrompt: null })

  // Valid + invalid mixed -> invalid entries filtered out
  const extras = parseThemeExtras({
    id: 'kybernos/sales',
    sidebarApps: [
      { title: 'Pipeline', url: 'https://pipeline.kaby.app', source: 'cloud', icon: '📈' },
      { title: 'Bad XSS', url: 'javascript:alert(1)' },
      { title: 'Report', url: '/kybernos/art-raw?path=report.html', source: 'creation' }
    ],
    initPrompt: '  Welcome! Start by asking for the team pipeline.  '
  })
  assert.equal(extras.sidebarApps.length, 2)
  assert.equal(extras.sidebarApps[0].pinnedBy, 'theme')
  assert.equal(extras.sidebarApps[1].title, 'Report')
  assert.equal(extras.initPrompt, 'Welcome! Start by asking for the team pipeline.')
})

test('updatePinnedApp renames and re-links in place, keeping id, icon, who pinned it and when', () => {
  const { dir, file } = makeTempFile()
  try {
    const added = addPinnedApp(file, { title: 'Notes', url: 'https://notes.example.com', source: 'external', icon: 'users', pinnedBy: 'kaby' })
    const before = added.app
    const res = updatePinnedApp(file, before.id, { title: '  My   notes ', url: 'https://notes.example.org/home' })
    assert.equal(res.ok, true)
    assert.equal(res.app.id, before.id)
    assert.equal(res.app.title, 'My notes')
    assert.equal(res.app.url, 'https://notes.example.org/home')
    assert.equal(res.app.icon, 'users')
    assert.equal(res.app.pinnedBy, 'kaby')
    assert.equal(res.app.pinnedAt, before.pinnedAt)
    assert.equal(readPinnedApps(file).length, 1)
    // A title alone leaves the link as it is.
    assert.equal(updatePinnedApp(file, before.id, { title: 'Notes 2' }).app.url, 'https://notes.example.org/home')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('updatePinnedApp refuses a bad title, an unsafe link, a link another app uses, an unknown id', () => {
  const { dir, file } = makeTempFile()
  try {
    const a = addPinnedApp(file, { title: 'A', url: 'https://a.example.com' }).app
    addPinnedApp(file, { title: 'B', url: 'https://b.example.com' })
    assert.equal(updatePinnedApp(file, a.id, { title: '   ' }).error, 'invalid_title')
    assert.equal(updatePinnedApp(file, a.id, { title: 'x'.repeat(81) }).error, 'invalid_title')
    assert.equal(updatePinnedApp(file, a.id, { url: 'javascript:alert(1)' }).error, 'invalid_url')
    assert.equal(updatePinnedApp(file, a.id, { url: 'https://b.example.com/' }).error, 'duplicate_url')
    assert.equal(updatePinnedApp(file, 'nope', { title: 'x' }).error, 'not_found')
    assert.equal(updatePinnedApp(file, 'bad id!', { title: 'x' }).error, 'invalid_id')
    assert.equal(updatePinnedApp(file, a.id, null).error, 'invalid_payload')
    assert.equal(readPinnedApps(file).find((x) => x.id === a.id).title, 'A')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('a built-in app pointed elsewhere becomes external; pointed at another built-in address it stays built-in', () => {
  const { dir, file } = makeTempFile()
  try {
    const crm = addPinnedApp(file, { ...BUILTIN_APPS[0] }).app
    assert.equal(updatePinnedApp(file, crm.id, { title: 'Sales CRM' }).app.source, 'builtin')
    assert.equal(updatePinnedApp(file, crm.id, { url: '/kybernos/apps/crm-2' }).app.source, 'builtin')
    assert.equal(updatePinnedApp(file, crm.id, { url: 'https://crm.example.com' }).app.source, 'external')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('PATCH /kybernos/pinned-apps/:id goes through the handler (200, 400, 404)', () => {
  const { dir, file } = makeTempFile()
  try {
    const a = addPinnedApp(file, { title: 'A', url: 'https://a.example.com' }).app
    const ok = handlePinnedAppsRequest(file, 'PATCH', '/kybernos/pinned-apps/' + a.id, { title: 'Renamed' })
    assert.equal(ok.status, 200)
    assert.equal(ok.body.apps[0].title, 'Renamed')
    assert.equal(handlePinnedAppsRequest(file, 'PATCH', '/kybernos/pinned-apps/' + a.id, { url: 'ftp://x' }).status, 400)
    assert.equal(handlePinnedAppsRequest(file, 'PATCH', '/kybernos/pinned-apps/missing', { title: 'x' }).status, 404)
    assert.equal(handlePinnedAppsRequest(file, 'PATCH', '/kybernos/pinned-apps/%E0%A4%A', { title: 'x' }).status, 400)
    assert.equal(handlePinnedAppsRequest(file, 'PUT', '/kybernos/pinned-apps/' + a.id, {}).status, 405)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('the client draws a pinned icon NAME as an icon (never the word), the menu glyphs exist, and the host reads a PATCH body', () => {
  const src = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
  assert.match(src, /h\('span', \{ 'aria-hidden': 'true', className: 'kb-pin-ico', style: kbPinnedColorOf\(app\)[^\n]*\}, kbPinnedIconOf\(app\)\)/)
  // The stylesheet is a file of its own, served by the host and linked by the client (client.js stays under its 4 MB cap).
  const css = readFileSync(new URL('./pinned-apps.css', import.meta.url), 'utf8')
  assert.match(css, /\.kb-pin-ico\{[^}]*width:15px;height:15px/)
  // The row is as wide as the menu, padding included: wider, its last button (Unpin) sat under the menu's clipped edge.
  assert.match(css, /\.kb-pin-row\{[^}]*box-sizing:border-box/)
  assert.match(src, /link\.href = '\/kybernos-technique\/pinned-apps\.css'/)
  assert.match(src, /method: 'PATCH'/)
  assert.match(src, /data-kb': 'pinned-app-edit'/)
  const table = src.slice(src.indexOf('const LUCIDE = {'), src.indexOf('const Icon = (name, size)'))
  for (const n of ['kbBolt', 'kbApps', 'kbSpark', 'kbTeam', 'kbCube', 'kbGlobe', 'kbDash', 'kbDoc', 'kbScreen', 'kbBot']) assert.match(table, new RegExp('^  ' + n + ': \\[', 'm'), n)
  const host = readFileSync(new URL('./index.js', import.meta.url), 'utf8')
  assert.match(host, /req\.method === 'POST' \|\| req\.method === 'PATCH'/)
  assert.match(host, /'\/kybernos-technique\/pinned-apps\.css': \['pinned-apps\.css', 'text\/css; charset=utf-8'\]/)
})

test('PATCH sets, keeps and resets the icon and its colour (« Reset icon and color »), and refuses a bad one', () => {
  const { dir, file } = makeTempFile()
  try {
    const a = addPinnedApp(file, { title: 'A', url: 'https://a.example.com', icon: 'users' }).app
    const set = updatePinnedApp(file, a.id, { icon: 'briefcase', color: '#3B82F6' })
    assert.equal(set.ok, true)
    assert.equal(set.app.icon, 'briefcase')
    assert.equal(set.app.color, '#3b82f6')
    // A rename alone keeps both.
    const renamed = updatePinnedApp(file, a.id, { title: 'B' })
    assert.equal(renamed.app.icon, 'briefcase')
    assert.equal(renamed.app.color, '#3b82f6')
    assert.equal(updatePinnedApp(file, a.id, { color: 'red' }).error, 'invalid_color')
    assert.equal(updatePinnedApp(file, a.id, { icon: 'x'.repeat(40) }).error, 'invalid_icon')
    assert.equal(readPinnedApps(file)[0].color, '#3b82f6', 'a refused patch changes nothing')
    const reset = updatePinnedApp(file, a.id, { icon: '', color: '' })
    assert.equal(reset.ok, true)
    assert.equal('icon' in reset.app, false)
    assert.equal('color' in reset.app, false)
    // A colour given when pinning is kept; a bad one is dropped.
    assert.equal(addPinnedApp(file, { title: 'C', url: 'https://c.example.com', color: '#ff0000' }).app.color, '#ff0000')
    assert.equal('color' in addPinnedApp(file, { title: 'D', url: 'https://d.example.com', color: 'javascript:x' }).app, false)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
