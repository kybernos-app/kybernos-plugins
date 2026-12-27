#!/usr/bin/env node
/** « Share this file » when the server sees a secret in it (recette SH-06).
 *
 *  The server reads a file before it makes its public link: a key or a token is `409 share_has_secrets` with the `kinds` found (never the values),
 *  and no link, unless the request says `acknowledge_secrets: true`; an e-mail address alone only warns (`warnings` of the answer). The sheet:
 *    - says what was found in plain words, BEFORE any link exists, and makes no link of this computer in its place (that would publish it silently);
 *    - offers « Share anyway », which sends the same request with `acknowledge_secrets: true`, and « Keep private », which makes nothing;
 *    - keeps saying what the public page shows once it is made (an e-mail address, or what the person acknowledged).
 *
 *  The dialog is cut out of client.js and rendered on a small React (lib-lite-react-test.mjs) with a fake host behind `fetch`.
 *
 *  Usage: node packages/kybernos-plugin/test-share-secrets.mjs   (exit 0 = all pass) */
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

const text = (key, lang) => { assert.ok(hasEntry(key), key + ' is in the dictionary, in both languages'); return entry(key)[lang === 'fr' ? 'kybernos' : 'en'] }
const NEW_WORDS = ['kbsd.secrets.title', 'kbsd.secrets.body', 'kbsd.secrets.anyway', 'kbsd.secrets.cancel', 'kbsd.secrets.warned',
  'kbsd.secret.kind.email_address', 'kbsd.secret.kind.openai_key', 'kbsd.secret.kind.anthropic_key', 'kbsd.secret.kind.github_pat', 'kbsd.secret.kind.private_key_block', 'kbsd.secret.kind.other']

// ── 1. the words ──
{
  assert.equal(text('kbsd.secrets.anyway', 'en'), 'Share anyway')
  assert.equal(text('kbsd.secrets.anyway', 'fr'), 'Partager quand même')
  for (const key of NEW_WORDS) {
    assert.ok(text(key, 'en').length > 5 && text(key, 'fr').length > 5, key)
    for (const lang of ['ar', 'es']) {
      const pack = JSON.parse(readFileSync(join(here, 'i18n', 'ready', lang + '.pack.json'), 'utf8'))
      assert.ok(typeof pack.kb[key] === 'string' && pack.kb[key].length > 3, key + ' in ' + lang)
      if (key === 'kbsd.secrets.body' || key === 'kbsd.secrets.warned') assert.ok(pack.kb[key].includes('{list}'), key + ' in ' + lang + ' keeps {list}')
    }
  }
  ok('the warning, its two buttons and the kinds are written in English, French, Arabic and Spanish')
}

// ── the dialog, cut out and rendered ──
const lite = createLite()
const { React } = lite
const h = React.createElement
const a = src.indexOf('const kbSpJson = ')
const b = src.indexOf('\n\n\n    // The page a team\'s sheet opens at')
assert.ok(a > 0 && b > a, 'found the share dialog')

const SLUG = 's'.repeat(22)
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
    if (url === '/kybernos/share' && method === 'POST') return json({ ok: true, partage: { token: 'a'.repeat(24) } })
    if (url === '/kybernos-cloud/status') return json({ connected: true, state: { user: { id: 'u-me', name: 'Ada' }, workspaces: [{ id: 'w0', name: 'Personal' }], active_workspace_id: 'w0', web_url: 'https://app.example.test' } })
    if (String(url).startsWith('/kybernos-cloud/shares?')) return json({ ok: true, share: null })
    if (String(url).startsWith('/kybernos-cloud/artifacts?')) return json({ ok: true, artifacts: [] })
    if (url === '/kybernos-cloud/artifacts/push') return json({ ok: true, artifact: { id: 'art-1' } })
    if (url === '/kybernos-cloud/shares/set') return json(world.set(body))
    if (url === '/kybernos-cloud/shares/revoke') return json({ ok: true, count: 1 })
    return json({ ok: false, error: 'not stubbed: ' + url }, 404)
  } finally { world.inflight -= 1 }
}
const withKeys = (body) => body.acknowledge_secrets === true
  ? { ok: true, status: 200, share: { slug: SLUG, audience: 'link' }, warnings: ['openai_key', 'github_pat', 'email_address'] }
  : { ok: false, status: 409, error: 'share_has_secrets', kinds: ['openai_key', 'github_pat', 'email_address'] }
const scope = {
  React, h, fetch: fakeFetch, Icon: (n) => h('i', { 'data-icon': n }), kbPortalDe: (el) => el, kbAncreDe: () => null,
  kbt: (key) => text(key, world.lang), kbe: (s) => s,
  host: { call: async (name) => (name === 'kybers/art-read' ? { ok: true, text: '# Notes' } : { ok: false }) },
  timerSvc: { timeout: () => {} }, kbServer: { web: 'https://app.example.test' },
  window: { innerWidth: 1200, innerHeight: 800, location: { origin: 'http://127.0.0.1:3080' }, addEventListener () {}, removeEventListener () {}, dispatchEvent () {}, open: () => null },
  document: undefined,
}
const Share = new Function(...Object.keys(scope), src.slice(a, b) + '\nreturn KbShareDialog')(...Object.values(scope))
const q = (root, mark) => lite.find(root.tree, (n) => n.props['data-kb'] === mark)
const one = (root, mark) => { const l = q(root, mark); assert.equal(l.length, 1, mark + ' appears once (found ' + l.length + ')'); return l[0] }
const settle = (root) => root.settle(() => world.inflight > 0)
const item = { kind: 'deliverable', id: 'd1', titre: 'notes.md', path: '/tmp/notes.md', anchor: null }
const fresh = async (over = {}) => {
  Object.assign(world, { calls: [], inflight: 0, lang: 'en', set: withKeys }, over)
  const root = lite.mount(h(Share, { item, onClose () {} }))
  await settle(root)
  return root
}
const press = async (root, mark) => { one(root, mark).props.onClick({}); await settle(root) }
const sets = () => world.calls.filter((c) => c.url === '/kybernos-cloud/shares/set')
const localPublic = () => world.calls.filter((c) => c.url === '/kybernos/share' && c.method === 'POST')

// ── 2. the warning comes before any link ──
{
  const root = await fresh()
  await press(root, 'share-level-public')
  const box = one(root, 'share-secrets')
  const said = lite.textOf(box)
  for (const kind of ['openai_key', 'github_pat', 'email_address']) assert.ok(said.includes(text('kbsd.secret.kind.' + kind, 'en')), kind + ' said in plain words: ' + said)
  assert.ok(said.includes(text('kbsd.secrets.title', 'en')))
  assert.equal(said.includes('openai_key'), false, 'never the raw kind name')
  assert.equal(q(root, 'share-link').length, 0, 'no link is shown')
  assert.deepEqual(localPublic(), [], 'no link of this computer is made in its place')
  assert.equal(sets().length, 1)
  assert.equal(sets()[0].body.acknowledge_secrets, undefined, 'nothing acknowledged for the person')
  assert.equal(one(root, 'share-level-public').props['aria-pressed'], 'false', 'the file stays private')
  ok('a key or a token: the sheet says what it found, in words, and nothing is public')
}

// ── 3. « Share anyway » ──
{
  const root = await fresh()
  await press(root, 'share-level-public')
  await press(root, 'share-secrets-anyway')
  assert.equal(sets().length, 2)
  assert.equal(sets()[1].body.acknowledge_secrets, true, 'the second request says the person knows')
  assert.equal(q(root, 'share-secrets').length, 0, 'the warning is gone')
  assert.equal(lite.textOf(one(root, 'share-link')), 'https://app.example.test/s/' + SLUG)
  const warned = lite.textOf(one(root, 'share-warned'))
  assert.ok(warned.includes(text('kbsd.secret.kind.github_pat', 'en')), warned)
  assert.deepEqual(localPublic(), [])
  ok('« Share anyway » sends acknowledge_secrets: true, shows the link, and keeps saying what the page shows')
}

// ── 4. « Keep private » ──
{
  const root = await fresh()
  await press(root, 'share-level-public')
  await press(root, 'share-secrets-cancel')
  assert.equal(q(root, 'share-secrets').length, 0)
  assert.equal(sets().length, 1, 'nothing more is sent')
  assert.equal(q(root, 'share-link').length, 0)
  assert.deepEqual(localPublic(), [])
  ok('« Keep private » closes the warning and makes nothing')
}

// ── 5. an e-mail address alone ──
{
  const root = await fresh({ set: () => ({ ok: true, status: 200, share: { slug: SLUG, audience: 'link' }, warnings: ['email_address'] }) })
  await press(root, 'share-level-public')
  assert.equal(q(root, 'share-secrets').length, 0, 'no stop for an address')
  assert.equal(lite.textOf(one(root, 'share-link')), 'https://app.example.test/s/' + SLUG)
  assert.ok(lite.textOf(one(root, 'share-warned')).includes(text('kbsd.secret.kind.email_address', 'en')))
  ok('an e-mail address alone: the link is made, and the sheet says the page shows an address')
}

// ── 6. French, and a kind the sheet has no word for ──
{
  const root = await fresh({ lang: 'fr', set: () => ({ ok: false, status: 409, error: 'share_has_secrets', kinds: ['aws_access_key'] }) })
  await press(root, 'share-level-public')
  const said = lite.textOf(one(root, 'share-secrets'))
  assert.ok(said.includes(text('kbsd.secret.kind.other', 'fr')), said)
  assert.equal(lite.textOf(one(root, 'share-secrets-anyway')), 'Partager quand même')
  ok('in French, and a kind with no word of its own reads as « a key or a token »')
}

console.log('\n' + pass + ' checks passed')
