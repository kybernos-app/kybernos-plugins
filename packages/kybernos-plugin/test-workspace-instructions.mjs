// Workspace instructions: private store, injection block, optional AGENTS.md section.   node packages/kybernos-plugin/test-workspace-instructions.mjs
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { hasEntry } from './lib-i18n-test.mjs'
import { BEGIN, END, MAX_CHARS, cleanText, createWorkspaceInstructions, renderBlock, withSection, workspaceOfSession } from './workspace-instructions.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

// ── pure parts ──────────────────────────────────────────────────────────────
assert.equal(cleanText('  a\r\nb\u0000  '), 'a\nb'); assert.equal(cleanText(42), null); assert.equal(cleanText(''), '')
ok('the text is cleaned: no NUL, LF line ends, trimmed; a non-string is refused')

{
  const a = withSection('# My rules\n\nBe kind.\n', 'Use tabs.')
  assert.ok(a.includes('Be kind.') && a.includes(BEGIN) && a.includes('Use tabs.') && a.endsWith(END + '\n'))
  const b = withSection(a, 'Use spaces.')
  assert.ok(b.includes('Use spaces.') && !b.includes('Use tabs.') && b.split(BEGIN).length === 2, 'a second write replaces, never duplicates')
  const c = withSection(b, '')
  assert.equal(c, '# My rules\n\nBe kind.\n', 'an empty text removes the section and leaves the rest as it was')
  assert.equal(withSection('', 'x'), BEGIN + '\n## Workspace instructions\n\nx\n' + END + '\n')
  assert.equal(withSection(withSection('', 'x'), ''), '', 'a file that only held our section ends empty')
  ok('the AGENTS.md section is inserted, replaced and removed without touching the rest')
}

{
  const b = renderBlock('proj "x"', 'Réponds en français. {{cwd}} and {{ name }}')
  assert.ok(b.includes('workspace "proj \'x\'"') && b.includes('Réponds en français.') && b.includes('more specific'))
  assert.ok(!/\{\{/.test(b), 'no interpolation group survives: an unresolved one fails the prompt assembly')
  ok('the block says it works alongside the account instructions and wins when more specific; {{ }} is broken')
}

assert.equal(workspaceOfSession({ w1: { sessionIds: ['s1', 's2'] }, w2: { sessionIds: ['s3'] } }, 's3'), 'w2')
assert.equal(workspaceOfSession({ w1: { sessionIds: ['s1'] } }, 'zzz'), null)
assert.equal(workspaceOfSession(null, 's1'), null); assert.equal(workspaceOfSession({}, ''), null)
ok('a session is found in its workspace by DSH\'s own table; unknown or malformed gives null')

// ── on a real directory ─────────────────────────────────────────────────────
const home = mkdtempSync(join(tmpdir(), 'kb-wsi-'))
const folder = join(home, 'project')
mkdirSync(folder, { recursive: true })
mkdirSync(join(home, 'storages'), { recursive: true })
const table = { tables: { workspaces: { 'w-1': { path: folder, title: 'Mon projet', sessionIds: ['session-a'] }, 'w-2': { path: join(home, 'gone'), title: 'Gone', sessionIds: ['session-b'] } } } }
writeFileSync(join(home, 'storages', 'workspace.json'), JSON.stringify(table))
let clock = 1000
const wi = createWorkspaceInstructions({ home, now: () => clock })

assert.deepEqual(wi.get('nope'), { ok: false, error: 'unknown-workspace' })
assert.equal(wi.get('w-1').text, ''); assert.equal(wi.get('w-1').title, 'Mon projet'); assert.equal(wi.get('w-1').max, MAX_CHARS)
assert.equal(wi.promptFor('session-a'), '')
ok('before anything is set: no text, no block')

let r = wi.set({ workspaceId: 'w-1', text: '  Toujours répondre en français.  ', alsoAgents: false })
assert.equal(r.ok, true); assert.equal(r.text, 'Toujours répondre en français.')
assert.equal(wi.get('w-1').text, 'Toujours répondre en français.')
assert.ok(wi.promptFor('session-a').includes('Toujours répondre en français.'))
assert.equal(wi.promptFor('session-zzz'), '', 'a session of no workspace gets nothing')
assert.equal(existsSync(join(folder, 'AGENTS.md')), false, 'private by default: nothing is written in the project')
assert.equal(statSync(join(home, 'kybernos', 'workspace-instructions.json')).mode & 0o777, 0o600, 'the private store is 0600')
ok('a text is stored privately (0600), read back, and injected for the sessions of that workspace only; nothing in the project folder')

r = wi.set({ workspaceId: 'w-1', text: 'Toujours répondre en français.', alsoAgents: true })
assert.equal(r.ok, true); assert.equal(r.alsoAgents, true)
const agents = readFileSync(join(folder, 'AGENTS.md'), 'utf8')
assert.ok(agents.includes(BEGIN) && agents.includes('Toujours répondre en français.'))
ok('with the option, the same text is also a marked section of the project\'s AGENTS.md')

writeFileSync(join(folder, 'AGENTS.md'), '# Existing\n\nKeep me.\n\n' + agents)
r = wi.set({ workspaceId: 'w-1', text: 'Nouveau texte.', alsoAgents: true })
const agents2 = readFileSync(join(folder, 'AGENTS.md'), 'utf8')
assert.ok(agents2.includes('Keep me.') && agents2.includes('Nouveau texte.') && !agents2.includes('Toujours répondre') && agents2.split(BEGIN).length === 2)
ok('an existing AGENTS.md keeps its own content; our section is replaced in place')

r = wi.set({ workspaceId: 'w-1', text: 'Nouveau texte.', alsoAgents: false })
assert.ok(!readFileSync(join(folder, 'AGENTS.md'), 'utf8').includes(BEGIN) && readFileSync(join(folder, 'AGENTS.md'), 'utf8').includes('Keep me.'))
assert.equal(wi.get('w-1').alsoAgents, false)
r = wi.set({ workspaceId: 'w-1', text: '', alsoAgents: true })
assert.equal(wi.get('w-1').text, ''); assert.equal(wi.promptFor('session-a'), '')
ok('turning the option off, or clearing the text, takes our section out and keeps the rest')

assert.deepEqual(wi.set({ workspaceId: 'nope', text: 'x' }), { ok: false, error: 'unknown-workspace' })
assert.equal(wi.set({ workspaceId: 'w-1', text: 'x'.repeat(MAX_CHARS + 1) }).error, 'too-long')
assert.equal(wi.set({ workspaceId: 'w-1', text: 12 }).error, 'bad-text')
assert.equal(wi.set({ workspaceId: 'w-1', text: 'x'.repeat(MAX_CHARS) }).ok, true)
ok('an unknown workspace, a text over the limit, and a non-string are refused with a code')

r = wi.set({ workspaceId: 'w-2', text: 'x', alsoAgents: true })
assert.equal(r.ok, false); assert.equal(r.error, 'folder-missing')
assert.equal(wi.get('w-2').text, '', 'when AGENTS.md cannot be written the private copy is not changed either: the screen never lies')
r = wi.set({ workspaceId: 'w-2', text: 'x', alsoAgents: false })
assert.equal(r.ok, true, 'without the option a missing folder is not a problem')
ok('a folder that is gone refuses only the AGENTS.md option, and then changes nothing')

// A replaced store with the same size and mtime is read again.
assert.equal(wi.set({ workspaceId: 'w-1', text: 'Alpha.', alsoAgents: false }).ok, true)
const sFile = join(home, 'kybernos', 'workspace-instructions.json')
assert.ok(wi.promptFor('session-a').includes('Alpha.'))
const sStat = statSync(sFile)
const sRaw = readFileSync(sFile, 'utf8')
const sNew = sRaw.replace('Alpha.', 'Bravo.')
assert.equal(sNew.length, sRaw.length)
writeFileSync(sFile, sNew)
utimesSync(sFile, sStat.atime, sStat.mtime)
assert.ok(wi.promptFor('session-a').includes('Bravo.') && !wi.promptFor('session-a').includes('Alpha.'), 'a replaced store with the same mtime is read again')
assert.equal(wi.get('w-1').text, 'Bravo.')
ok('a replaced instructions store with the same mtime refreshes the prompt and the view')

// A corrupt store after a valid cache read: no stale prompt, no overwrite, no AGENTS.md side effect.
const corrupt = '{"v":1,"items":{broken'
const agentsPath = join(folder, 'AGENTS.md')
const agentsBefore = readFileSync(agentsPath, 'utf8')
writeFileSync(sFile, corrupt)
assert.equal(wi.promptFor('session-a'), '', 'a corrupt store puts no instructions in the prompt')
assert.deepEqual(wi.get('w-1'), { ok: false, error: 'store-unreadable' })
assert.deepEqual(wi.set({ workspaceId: 'w-1', text: 'Would mirror', alsoAgents: true }), { ok: false, error: 'store-unreadable' })
assert.equal(readFileSync(sFile, 'utf8'), corrupt, 'a corrupt store cannot be silently overwritten')
assert.equal(readFileSync(agentsPath, 'utf8'), agentsBefore, 'a refused set does not touch the AGENTS.md mirror')
ok('a corrupt instructions store fails closed, is never overwritten and leaves AGENTS.md untouched')

writeFileSync(sFile, JSON.stringify({ v: 2, items: {} }))
assert.equal(wi.get('w-1').error, 'store-unreadable')
assert.equal(wi.set({ workspaceId: 'w-1', text: 'x' }).error, 'store-unreadable')
writeFileSync(sFile, JSON.stringify({ v: 1, items: [] }))
assert.equal(wi.get('w-1').error, 'store-unreadable')
ok('an unknown instructions store version or malformed items shape is refused as corrupt')

// A repaired store is read again; deleting it drops the cached instructions.
writeFileSync(sFile, JSON.stringify({ v: 1, items: { 'w-1': { text: 'Repaired.', alsoAgents: false, updatedAt: 1 } } }))
assert.ok(wi.promptFor('session-a').includes('Repaired.'))
rmSync(sFile, { force: true })
assert.equal(wi.promptFor('session-a'), '', 'a missing store serves no stale cached instructions')
assert.equal(wi.get('w-1').text, '')
ok('a repaired instructions store is read again and a missing store serves no stale cached instructions')

{
  const broken = mkdtempSync(join(tmpdir(), 'kb-wsi-b-'))
  const w2 = createWorkspaceInstructions({ home: broken })
  assert.equal(w2.promptFor('s'), ''); assert.equal(w2.get('x').ok, false)
  mkdirSync(join(broken, 'storages'), { recursive: true }); writeFileSync(join(broken, 'storages', 'workspace.json'), '{not json')
  assert.equal(w2.promptFor('s'), '')
  rmSync(broken, { recursive: true, force: true })
  ok('missing or broken files are « no instructions », never a throw in a turn')
}
rmSync(home, { recursive: true, force: true })

// ── version 3 host records, shared paths and fail-closed folders ────────────
{
  const home3 = mkdtempSync(join(tmpdir(), 'kb-wsi-v3-'))
  const shared = join(home3, 'shared'); const unique = join(home3, 'unique'); const old = join(home3, 'old')
  for (const d of [shared, unique, old]) mkdirSync(d)
  mkdirSync(join(home3, 'storages'), { recursive: true })
  const stamp = '2026-12-23T00:00:00.000Z'
  const env = (path) => ({ resources: [{ kind: 'dir', path }], createdAt: stamp, updatedAt: stamp })
  const record = (title, environmentId, sessionId) => ({ title, defaultEnvironmentId: environmentId, sessionIds: [sessionId], createdAt: stamp, updatedAt: stamp })
  writeFileSync(join(home3, 'storages', 'workspace.json'), JSON.stringify({
    unit: { name: 'workspace', version: 3 },
    global: { workspaceIds: ['w-a', 'w-b', 'w-c', 'w-bad', 'w-v2'] },
    tables: {
      workspaces: {
        'w-a': record('A', 'env-a', 's-a'),
        'w-b': record('B', 'env-b', 's-b'),
        'w-c': record('C', 'env-c', 's-c'),
        'w-bad': record('Bad', 'env-missing', 's-bad'),
        'w-v2': { title: 'Old', path: old, sessionIds: ['s-v2'], createdAt: stamp, updatedAt: stamp },
      },
      environments: {
        'env-a': env(shared),
        'env-b': env(shared),
        'env-c': env(unique),
      },
    },
  }))
  const wi3 = createWorkspaceInstructions({ home: home3 })
  assert.equal(wi3.get('w-a').folder, shared)
  assert.equal(wi3.get('w-b').folder, shared)
  assert.equal(wi3.get('w-c').folder, unique)
  assert.equal(wi3.get('w-bad').folder, '')
  assert.equal(wi3.get('w-v2').folder, old)

  assert.equal(wi3.set({ workspaceId: 'w-a', text: 'Instructions A', alsoAgents: false }).ok, true)
  assert.equal(wi3.set({ workspaceId: 'w-b', text: 'Instructions B', alsoAgents: false }).ok, true)
  assert.ok(wi3.promptFor('s-a').includes('Instructions A') && !wi3.promptFor('s-a').includes('Instructions B'))
  assert.ok(wi3.promptFor('s-b').includes('Instructions B') && !wi3.promptFor('s-b').includes('Instructions A'))
  assert.ok(wi3.promptFor('s-a').includes('workspace "A"') && wi3.promptFor('s-b').includes('workspace "B"'))
  ok('v3: two workspaces with one folder keep separate private instructions and prompt blocks, by identity')

  const before = readFileSync(join(home3, 'kybernos', 'workspace-instructions.json'), 'utf8')
  const refused = wi3.set({ workspaceId: 'w-a', text: 'Would mirror', alsoAgents: true })
  assert.deepEqual(refused, { ok: false, error: 'folder-shared' })
  assert.equal(existsSync(join(shared, 'AGENTS.md')), false, 'a shared folder gets no single-workspace mirror')
  assert.equal(readFileSync(join(home3, 'kybernos', 'workspace-instructions.json'), 'utf8'), before, 'the refused mirror changes nothing')
  ok('a shared folder refuses the AGENTS.md mirror without changing the private copy')
  const previous = `${BEGIN}\nOther project\n${END}\n`
  writeFileSync(join(shared, 'AGENTS.md'), previous)
  assert.equal(wi3.set({ workspaceId: 'w-b', text: 'Private only', alsoAgents: false }).ok, true)
  assert.equal(readFileSync(join(shared, 'AGENTS.md'), 'utf8'), previous, 'a private edit must not erase a shared mirror')

  const uniqueSet = wi3.set({ workspaceId: 'w-c', text: 'Unique C', alsoAgents: true })
  assert.equal(uniqueSet.ok, true)
  assert.ok(readFileSync(join(unique, 'AGENTS.md'), 'utf8').includes('Unique C'))
  assert.ok(wi3.promptFor('s-c').includes('Unique C') && wi3.promptFor('s-c').includes('workspace "C"'))
  assert.equal(wi3.set({ workspaceId: 'w-bad', text: 'No folder', alsoAgents: true }).ok, false)
  assert.equal(wi3.get('w-bad').text, '', 'a refused mirror does not store the private text')
  ok('a uniquely owned v3 folder still mirrors AGENTS.md; an unowned/missing environment refuses the mirror')

  writeFileSync(join(home3, 'storages', 'workspace.json'), '{not json')
  assert.equal(wi3.promptFor('s-a'), '', 'a corrupted workspace file drops the stale prompt instead of keeping it')
  assert.deepEqual(wi3.get('w-a'), { ok: false, error: 'unknown-workspace' })
  ok('a corrupted workspace file fails closed; the previous valid snapshot is not served')
  rmSync(home3, { recursive: true, force: true })
}

{
  const root = mkdtempSync(join(tmpdir(), 'kb-wsi-alias-'))
  try {
    const real = join(root, 'real')
    const alias = join(root, 'alias')
    mkdirSync(real)
    symlinkSync(real, alias)
    mkdirSync(join(root, 'storages'), { recursive: true })
    const stamp = '2026-12-23T00:00:00.000Z'
    const env = path => ({ resources: [{ kind: 'dir', path }], createdAt: stamp, updatedAt: stamp })
    const record = (title, environmentId, sessionId) => ({ title, defaultEnvironmentId: environmentId, sessionIds: [sessionId], createdAt: stamp, updatedAt: stamp })
    writeFileSync(join(root, 'storages', 'workspace.json'), JSON.stringify({
      unit: { name: 'workspace', version: 3 },
      global: { workspaceIds: ['w-real', 'w-alias'] },
      tables: {
        workspaces: {
          'w-real': record('Real', 'env-real', 's-real'),
          'w-alias': record('Alias', 'env-alias', 's-alias'),
        },
        environments: {
          'env-real': env(real + '/'),
          'env-alias': env(alias),
        },
      },
    }))
    const original = '# Existing\n'
    writeFileSync(join(real, 'AGENTS.md'), original)
    const wi = createWorkspaceInstructions({ home: root })
    assert.equal(wi.get('w-real').folder, real + '/')
    assert.equal(wi.get('w-alias').folder, alias)
    for (const id of ['w-real', 'w-alias']) {
      assert.deepEqual(wi.set({ workspaceId: id, text: 'Would mirror', alsoAgents: true }), { ok: false, error: 'folder-shared' })
      assert.equal(wi.get(id).text, '')
    }
    assert.equal(readFileSync(join(real, 'AGENTS.md'), 'utf8'), original)
    assert.equal(existsSync(join(root, 'kybernos', 'workspace-instructions.json')), false)
    ok('v3 symlink and trailing-slash aliases refuse AGENTS.md writes and keep private text empty')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

// ── the page and the host wiring (source level: browser module and host entry are not importable here) ─────────
{
  const client = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'client.js'), 'utf8')
  const index = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'index.js'), 'utf8')
  assert.ok(/kbt\('kbui\.details'\), kbt\('kbui\.instructions'\), memoryTab, kbt\('kbui\.documents'\)/.test(client), 'Instructions sits after Details, followed by Memory and Documents')
  assert.ok(/if \(tab === kbt\('kbui\.instructions'\)\) return h\(KbWsInstructions, \{ ws: ws \}\)/.test(client), 'and shows the editor')
  assert.ok(/'\/workspace-instructions'/.test(client) && /workspaceId: ws\.workspaceId, text: st\.text, alsoAgents: st\.also/.test(client), 'the page sends the workspace id, never a path')
  for (const k of ['kbui.instructions', 'kbwi.head', 'kbwi.lead', 'kbwi.order', 'kbwi.also', 'kbwi.also.sub', 'kbwi.save', 'kbwi.err.too-long', 'kbwi.err.folder-missing', 'kbwi.err.agents-write-failed', 'kbwi.err.generic']) {
    assert.ok(hasEntry(k), k + ' has both languages')
  }
  const instructionsRoute = index.split("path: '/kybernos/workspace-instructions'")[1].split('kybernos: route workspace-instructions')[0]
  assert.match(instructionsRoute, /sameOriginStrict\(req\)[\s\S]*writeRefused\(req, res\)\) return[\s\S]*req.method === 'GET'[\s\S]*wsInstructions\.get/, 'private reads require both origin and signed session')
  assert.ok(/name: 'kybernos:workspace-instructions',\s*order: 150,\s*interpolate: false,/.test(index), 'the block rides the system prompt, after memory (130), literal')
  assert.ok(!/engine|patch/i.test(index.slice(index.indexOf("createWorkspaceInstructions({ home"), index.indexOf("createWorkspaceInstructions({ home") + 200)), 'no engine patch')
  ok('the page (tab, editor, no path sent) and the host (guarded route, system prompt block) are wired')
}

console.log('\n' + pass + ' checks passed')
