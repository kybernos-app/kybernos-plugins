// Unit tests for sidebar app pinning, URL sanitization, HTTP routes, Kaby tools, and theme extras.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  sanitizeAppUrl,
  validatePinnedApp,
  readPinnedApps,
  addPinnedApp,
  removePinnedApp,
  handlePinnedAppsRequest,
  pinnedAppsToolDefinitions,
  registerPinnedAppsTools,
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
    const r1 = handlePinnedAppsRequest(file, 'GET', '/kybernos/pinned-apps', null)
    assert.equal(r1.status, 200)
    assert.deepEqual(r1.body.apps, [])

    const rBad = handlePinnedAppsRequest(file, 'POST', '/kybernos/pinned-apps', { title: 'XSS', url: 'javascript:alert(1)' })
    assert.equal(rBad.status, 400)
    assert.equal(rBad.body.ok, false)

    const rPost = handlePinnedAppsRequest(file, 'POST', '/kybernos/pinned-apps', { title: 'Dashboard', url: '/kybernos/art-raw?path=dash.html', source: 'creation' })
    assert.equal(rPost.status, 200)
    assert.equal(rPost.body.ok, true)
    const id = rPost.body.app.id

    const rGet = handlePinnedAppsRequest(file, 'GET', '/kybernos/pinned-apps', null)
    assert.equal(rGet.status, 200)
    assert.equal(rGet.body.apps.length, 1)

    const rDel = handlePinnedAppsRequest(file, 'DELETE', '/kybernos/pinned-apps/' + id, null)
    assert.equal(rDel.status, 200)
    assert.equal(rDel.body.apps.length, 0)

    const rDelMissing = handlePinnedAppsRequest(file, 'DELETE', '/kybernos/pinned-apps/' + id, null)
    assert.equal(rDelMissing.status, 404)

    const rMethod = handlePinnedAppsRequest(file, 'PUT', '/kybernos/pinned-apps', {})
    assert.equal(rMethod.status, 405)
  } finally {
    rmSync(dir, { recursive: true, force: true })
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
    assert.ok(byName.pin_sidebar_app.output.render(pinRes)[0].text.includes('Invoice App'))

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
