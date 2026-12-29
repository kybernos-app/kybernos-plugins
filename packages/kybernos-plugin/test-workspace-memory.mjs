// Workspace memory: per-workspace private store, add/list/search, switch, prompt block, isolation and fail-closed.
//   node packages/kybernos-plugin/test-workspace-memory.mjs
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAX_NOTE_CHARS, MAX_NOTES, MAX_PROMPT_CHARS, TAGS, cleanNote, cleanNoteText, cleanNotes, cleanTag, createWorkspaceMemory, renderMemoryBlock, searchNotes } from './workspace-memory.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

// ── pure parts ──────────────────────────────────────────────────────────────
assert.equal(cleanNoteText('  Keep\r\ncustomer data\tlocal  '), 'Keep customer data local')
assert.equal(cleanNoteText('a\u0000b'), 'ab')
assert.equal(cleanNoteText(42), null)
assert.equal(cleanNoteText('   '), '')
ok('note text is cleaned: no NUL, one line, trimmed; a non-string is refused')

assert.equal(cleanTag(undefined), ''); assert.equal(cleanTag(null), ''); assert.equal(cleanTag(''), '')
assert.equal(cleanTag('routing'), 'routing'); assert.equal(cleanTag('privacy'), 'privacy')
assert.equal(cleanTag('other'), null); assert.equal(cleanTag(7), null)
assert.deepEqual(TAGS, ['', 'routing', 'privacy'])
ok('a tag is none, routing or privacy; anything else is refused')

{
  const good = { id: 'abc-123', text: 'Prefer DeepSeek', tag: 'routing', at: 5 }
  assert.deepEqual(cleanNote(good), good)
  assert.equal(cleanNote({ id: 'x', text: 'x', tag: 'nope', at: 1 }), null)
  assert.equal(cleanNote({ id: 'bad id!', text: 'x', tag: '', at: 1 }), null)
  assert.equal(cleanNote({ id: 'x', text: 'x'.repeat(MAX_NOTE_CHARS + 1), tag: '', at: 1 }), null)
  assert.equal(cleanNote(null), null)
  assert.deepEqual(cleanNotes([good, null, { id: 'y', text: '', tag: '', at: 1 }, { id: 'z', text: 'ok', tag: '', at: 1 }]).map((n) => n.id), ['abc-123', 'z'])
  ok('a stored note is kept only when well formed; malformed entries are dropped')
}

{
  const notes = [
    { id: '1', text: 'Notify me when the price drops', tag: '' },
    { id: '2', text: 'Prefer DeepSeek for classification', tag: 'routing' },
    { id: '3', text: 'Keep customer data on this computer', tag: 'privacy' }
  ]
  assert.deepEqual(searchNotes(notes, 'deepseek', '').map((n) => n.id), ['2'])
  assert.deepEqual(searchNotes(notes, 'privacy', '').map((n) => n.id), ['3'], 'the tag name is searchable too')
  assert.deepEqual(searchNotes(notes, '', 'privacy').map((n) => n.id), ['3'])
  assert.deepEqual(searchNotes(notes, '', '').map((n) => n.id), ['1', '2', '3'])
  assert.deepEqual(searchNotes(notes, 'nothing', ''), [])
  assert.deepEqual(searchNotes(notes, '', 'other'), [], 'an unknown tag matches nothing')
  assert.deepEqual(searchNotes(null, '', ''), [])
  ok('notes filter by tag and a case-insensitive search over text and tag')
}

{
  const b = renderMemoryBlock('proj "x"', [
    { text: 'Réponds en français {{cwd}}', tag: '' },
    { text: 'Prefer DeepSeek', tag: 'routing' },
    { text: 'Keep data local', tag: 'privacy' }
  ])
  assert.ok(b.includes('workspace "proj \'x\'" only') && b.includes('never override'))
  assert.ok(b.includes('- Réponds en français') && b.includes('[#routing]') && b.includes('[#privacy]'))
  assert.ok(b.includes('#routing = a preference among eligible models') && b.includes('#privacy = restricts where data can be processed'))
  assert.ok(!/\{\{/.test(b), 'no interpolation group survives: an unresolved one fails the prompt assembly')
  assert.equal(renderMemoryBlock('x', []), '')
  const many = Array.from({ length: MAX_NOTES }, (_, i) => ({ text: 'note ' + String(i) + ' ' + 'x'.repeat(MAX_NOTE_CHARS), tag: '' }))
  const capped = renderMemoryBlock('x', many)
  assert.ok(capped.length <= MAX_PROMPT_CHARS && capped.includes('more notes not shown'), 'the block stays under the prompt cap and says how many notes were left out')
  ok('the block names the workspace, states the tag meaning and limits, breaks {{ }}, and caps its size')
}

// ── on a real temporary home ────────────────────────────────────────────────
const home = mkdtempSync(join(tmpdir(), 'kb-wsmem-'))
try {
  mkdirSync(join(home, 'storages'), { recursive: true })
  // decoys: files of the account memory that must never be read, mixed in or changed
  mkdirSync(join(home, 'kybernos'), { recursive: true })
  writeFileSync(join(home, 'kybernos', 'memory.json'), JSON.stringify({ notes: ['ACCOUNT-SECRET'] }))
  mkdirSync(join(home, 'memory'), { recursive: true })
  writeFileSync(join(home, 'memory', 'account.md'), 'ACCOUNT-SECRET')
  const table = {
    tables: {
      workspaces: {
        'w-1': { path: join(home, 'one'), title: 'Automations', sessionIds: ['session-a'] },
        'w-2': { path: join(home, 'two'), title: 'Other project', sessionIds: ['session-b'] }
      }
    }
  }
  writeFileSync(join(home, 'storages', 'workspace.json'), JSON.stringify(table))
  let clock = 1000
  const m = createWorkspaceMemory({ home, now: () => clock })
  const storeFile = join(home, 'kybernos', 'workspace-memory.json')

  assert.deepEqual(m.get('nope'), { ok: false, error: 'unknown-workspace' })
  assert.equal(m.add({ workspaceId: 'nope', text: 'x' }).error, 'unknown-workspace')
  assert.equal(m.setPrefs({ workspaceId: 'nope', useInChats: false }).error, 'unknown-workspace')
  assert.equal(m.add({ workspaceId: '', text: 'x' }).error, 'unknown-workspace')
  assert.equal(m.add({ workspaceId: null, text: 'x' }).error, 'unknown-workspace')
  ok('an unknown or missing workspace is refused on read and write')

  let g = m.get('w-1')
  assert.equal(g.ok, true); assert.equal(g.title, 'Automations'); assert.deepEqual(g.notes, []); assert.equal(g.count, 0); assert.equal(g.useInChats, true); assert.equal(g.max, MAX_NOTE_CHARS)
  assert.equal(m.promptFor('session-a'), '', 'no note: nothing added to the prompt')
  assert.equal(m.promptFor('session-zzz'), '', 'a session of no workspace gets nothing')
  assert.equal(existsSync(storeFile), false, 'reading creates no file')
  ok('a workspace with no note reads empty, uses memory by default, and adds nothing to the prompt')

  clock = 2000
  let r = m.add({ workspaceId: 'w-1', text: '  Prefer DeepSeek for classification.  ', tag: 'routing' })
  assert.equal(r.ok, true); assert.equal(r.note.text, 'Prefer DeepSeek for classification.'); assert.equal(r.note.tag, 'routing'); assert.equal(r.note.at, 2000); assert.equal(r.count, 1)
  const firstId = r.note.id
  assert.equal(statSync(storeFile).mode & 0o777, 0o600, 'the private store is 0600')
  g = m.get('w-1')
  assert.equal(g.notes.length, 1); assert.deepEqual(g.notes[0], r.note)
  const p = m.promptFor('session-a')
  assert.ok(p.includes('Prefer DeepSeek for classification.') && p.includes('[#routing]') && p.includes('workspace "Automations"'))
  assert.equal(m.promptFor('session-b'), '', 'a session of another workspace gets nothing')
  ok('a note is stored privately (0600), read back, and injected only for the sessions of that workspace')

  clock = 3000
  r = m.add({ workspaceId: 'w-1', text: 'Keep customer data on this computer.', tag: 'privacy' })
  assert.equal(r.ok, true)
  const secondId = r.note.id
  g = m.get('w-1')
  assert.deepEqual(g.notes.map((n) => n.text), ['Keep customer data on this computer.', 'Prefer DeepSeek for classification.'], 'newest first')
  const older = g.notes.filter((n) => n.id === firstId)[0]
  assert.deepEqual(older, { id: firstId, text: 'Prefer DeepSeek for classification.', tag: 'routing', at: 2000 }, 'an existing note is never changed by a later add')
  ok('notes are listed newest first and adding a note never changes an older one')

  r = m.add({ workspaceId: 'w-1', text: 'Plain context note', tag: '' })
  assert.equal(r.ok, true); assert.equal(r.note.tag, '')
  g = m.get('w-1')
  assert.equal(g.notes.length, 3); assert.equal(g.count, 3); assert.equal(g.total, 3)
  assert.deepEqual(g.notes.map((n) => n.text), ['Plain context note', 'Keep customer data on this computer.', 'Prefer DeepSeek for classification.'])
  ok('a note without a tag is stored with the empty tag')

  g = m.get('w-1', { query: 'DEEPSEEK', tag: '' })
  assert.equal(g.notes.length, 1); assert.equal(g.notes[0].id, firstId); assert.equal(g.count, 1); assert.equal(g.total, 3)
  g = m.get('w-1', { query: '', tag: 'privacy' })
  assert.deepEqual(g.notes.map((n) => n.text), ['Keep customer data on this computer.']); assert.equal(g.total, 3)
  g = m.get('w-1', { query: 'nothing', tag: '' })
  assert.deepEqual(g.notes, []); assert.equal(g.total, 3, 'filtering never drops the total of saved notes')
  assert.equal(m.get('w-1', { tag: 'other' }).error, 'bad-tag')
  assert.equal(m.get('w-1', { query: 42 }).notes.length, 3, 'a non-string query is ignored, not a filter')
  ok('list/search filter by tag and query without touching the stored notes, and refuse an unknown tag')

  {
    // changing and removing, in a home of its own: the counts below stay those of the notes added above
    const own = mkdtempSync(join(tmpdir(), 'kb-ws-memory-change-'))
    try {
      mkdirSync(join(own, 'storages'), { recursive: true }); writeFileSync(join(own, 'storages', 'workspace.json'), JSON.stringify(table))
      const c = createWorkspaceMemory({ home: own, now: () => 5 })
      c.add({ workspaceId: 'w-1', text: 'First', tag: '' }); c.add({ workspaceId: 'w-1', text: 'Second', tag: 'privacy' })
      const id = c.get('w-1').notes.find((n) => n.text === 'First').id
      assert.equal(c.change({ workspaceId: 'w-1', id, text: ' First,\nchanged ', tag: 'routing' }).ok, true)
      const now = c.get('w-1').notes
      assert.deepEqual(now.map((n) => [n.text, n.tag]).sort(), [['First, changed', 'routing'], ['Second', 'privacy']])
      assert.equal(now.find((n) => n.text === 'First, changed').id, id)
      assert.equal(c.change({ workspaceId: 'w-1', id, text: '  ' }).ok, false)
      assert.equal(c.change({ workspaceId: 'w-1', id, text: 'x', tag: 'other' }).ok, false)
      assert.equal(c.change({ workspaceId: 'w-2', id }, true).error, 'unknown-note', 'a note of another workspace is out of reach')
      assert.equal(c.change({ workspaceId: 'nope', id }, true).error, 'unknown-workspace')
      assert.equal(c.change({ workspaceId: 'w-1', id }, true).ok, true)
      assert.deepEqual(c.get('w-1').notes.map((n) => n.text), ['Second'])
      assert.equal(c.change({ workspaceId: 'w-1', id }, true).error, 'unknown-note')
      ok('a note is changed or removed by its id, in its own workspace only')
    } finally { rmSync(own, { recursive: true, force: true }) }
  }

  // isolation: another workspace's note never crosses over
  r = m.add({ workspaceId: 'w-2', text: 'OTHER-WORKSPACE-SECRET', tag: 'privacy' })
  assert.equal(r.ok, true)
  const g2 = m.get('w-2')
  assert.deepEqual(g2.notes.map((n) => n.text), ['OTHER-WORKSPACE-SECRET'])
  const g1 = m.get('w-1')
  assert.ok(!JSON.stringify(g1).includes('OTHER-WORKSPACE-SECRET'), 'w-1 never sees w-2 notes')
  const p1 = m.promptFor('session-a')
  const p2 = m.promptFor('session-b')
  assert.ok(!p1.includes('OTHER-WORKSPACE-SECRET') && p2.includes('OTHER-WORKSPACE-SECRET') && !p2.includes('DeepSeek'))
  assert.ok(!p1.includes('ACCOUNT-SECRET') && !p2.includes('ACCOUNT-SECRET'), 'account memory files are never mixed in')
  assert.equal(readFileSync(join(home, 'memory', 'account.md'), 'utf8'), 'ACCOUNT-SECRET', 'account memory files are untouched')
  const stored = JSON.parse(readFileSync(storeFile, 'utf8'))
  assert.deepEqual(Object.keys(stored.workspaces).sort(), ['w-1', 'w-2'])
  ok('workspaces never see each other\'s notes or the account memory; the store holds only known workspace ids')

  // switch « Use memory in chats »
  assert.equal(m.setPrefs({ workspaceId: 'w-1', useInChats: 'yes' }).error, 'bad-prefs')
  assert.equal(m.setPrefs({ workspaceId: 'w-1', useInChats: false }).ok, true)
  assert.equal(m.get('w-1').useInChats, false)
  assert.equal(m.get('w-1').notes.length, 3, 'turning the switch off keeps the notes')
  assert.equal(m.promptFor('session-a'), '', 'switch off: nothing reaches the prompt')
  assert.ok(m.promptFor('session-b').includes('OTHER-WORKSPACE-SECRET'), 'the other workspace keeps its own switch')
  assert.equal(m.setPrefs({ workspaceId: 'w-1', useInChats: true }).ok, true)
  assert.ok(m.promptFor('session-a').includes('Prefer DeepSeek for classification.'))
  ok('the switch turns prompt use on and off for one workspace only, without touching its notes')

  // validation
  assert.equal(m.add({ workspaceId: 'w-1', text: 12 }).error, 'bad-text')
  assert.equal(m.add({ workspaceId: 'w-1', text: '   ' }).error, 'empty-text')
  assert.equal(m.add({ workspaceId: 'w-1', text: 'x'.repeat(MAX_NOTE_CHARS + 1) }).error, 'too-long')
  assert.equal(m.add({ workspaceId: 'w-1', text: 'ok', tag: 'secret' }).error, 'bad-tag')
  assert.equal(m.add({ workspaceId: 'w-1', text: 'x'.repeat(MAX_NOTE_CHARS), tag: '' }).ok, true, 'a note at the limit is accepted')
  ok('empty, non-string, too long or badly tagged notes are refused with a code')

  // malformed entries in the store are dropped, never shown or injected
  const raw = JSON.parse(readFileSync(storeFile, 'utf8'))
  raw.workspaces['w-1'].notes.push({ id: 'bad', text: 'x', tag: 'secret', at: 1 }, { id: 'ok-id', text: 'Kept', tag: '', at: 1 }, null)
  writeFileSync(storeFile, JSON.stringify(raw))
  const cleaned = m.get('w-1')
  assert.ok(cleaned.notes.some((n) => n.id === 'ok-id') && !cleaned.notes.some((n) => n.id === 'bad'))
  assert.equal(m.add({ workspaceId: 'w-1', text: 'do not rewrite' }).error, 'store-unreadable')
  assert.equal(m.setPrefs({ workspaceId: 'w-1', useInChats: false }).error, 'store-unreadable')
  assert.equal(readFileSync(storeFile, 'utf8'), JSON.stringify(raw))
  ok('malformed entries are hidden on read and cannot be overwritten')

  // limit
  const full = { v: 1, workspaces: { 'w-1': { notes: Array.from({ length: MAX_NOTES }, (_, i) => ({ id: 'n' + i, text: 'note ' + i, tag: '', at: i })), useInChats: true } } }
  writeFileSync(storeFile, JSON.stringify(full))
  assert.equal(m.add({ workspaceId: 'w-1', text: 'one more' }).error, 'too-many')
  assert.equal(m.get('w-1').notes.length, MAX_NOTES)
  ok('a workspace stops at ' + MAX_NOTES + ' notes instead of growing without bound')

  // broken store: fail closed, never overwrite
  const before = '{"v":1,"workspaces":{broken'
  writeFileSync(storeFile, before)
  assert.equal(m.get('w-1').error, 'store-unreadable')
  assert.equal(m.add({ workspaceId: 'w-1', text: 'x' }).error, 'store-unreadable')
  assert.equal(m.setPrefs({ workspaceId: 'w-1', useInChats: false }).error, 'store-unreadable')
  assert.equal(m.promptFor('session-a'), '', 'a broken store puts nothing in the prompt')
  assert.equal(readFileSync(storeFile, 'utf8'), before, 'a broken store is never overwritten')
  writeFileSync(storeFile, JSON.stringify({ v: 2, workspaces: {} }))
  assert.equal(m.get('w-1').error, 'store-unreadable', 'an unknown store version is refused, not guessed')
  writeFileSync(storeFile, JSON.stringify([]))
  assert.equal(m.get('w-1').error, 'store-unreadable')
  ok('a corrupt or unknown store fails closed: reads refuse, writes do not overwrite, nothing reaches a prompt')
  rmSync(storeFile, { force: true })

  // a workspace entry in the store whose id is not in DSH's table is never served
  writeFileSync(storeFile, JSON.stringify({ v: 1, workspaces: { 'w-ghost': { notes: [{ id: 'g1', text: 'GHOST-SECRET', tag: '', at: 1 }], useInChats: true } } }))
  assert.equal(m.get('w-ghost').error, 'unknown-workspace')
  assert.equal(m.promptFor('session-a'), '')
  assert.ok(!JSON.stringify(m.get('w-1')).includes('GHOST-SECRET'))
  ok('an entry for an unknown workspace is never served or injected')

  // missing/broken workspace table
  writeFileSync(join(home, 'storages', 'workspace.json'), '{not json')
  const m2 = createWorkspaceMemory({ home })
  assert.equal(m2.get('w-1').error, 'unknown-workspace')
  assert.equal(m2.promptFor('session-a'), '')
  ok('a missing or broken workspace table means « no known workspace »: nothing is read or injected')
} finally { rmSync(home, { recursive: true, force: true }) }

{
  const empty = mkdtempSync(join(tmpdir(), 'kb-wsmem-empty-'))
  try {
    const m = createWorkspaceMemory({ home: empty })
    assert.equal(m.get('w-1').error, 'unknown-workspace')
    assert.equal(m.promptFor('s'), '')
  } finally { rmSync(empty, { recursive: true, force: true }) }
  ok('an empty home never throws in a turn')
}

// ── cache freshness, revoked notes and shared workspace-path membership ──────
{
  const root = mkdtempSync(join(tmpdir(), 'kb-wsmem-cache-'))
  try {
    const storages = join(root, 'storages')
    mkdirSync(storages, { recursive: true })
    const wsFile = join(storages, 'workspace.json')
    const one = join(root, 'one'); const two = join(root, 'two')
    const tableDoc = (sessionId) => ({
      tables: {
        workspaces: {
          'w-1': { path: one, title: 'One', sessionIds: [sessionId] },
          'w-2': { path: two, title: 'Two', sessionIds: ['session-b'] }
        }
      }
    })
    writeFileSync(wsFile, JSON.stringify(tableDoc('session-a')))
    const m = createWorkspaceMemory({ home: root, now: () => 100 })
    const store = join(root, 'kybernos', 'workspace-memory.json')

    assert.equal(m.add({ workspaceId: 'w-1', text: 'NOTE-ONE', tag: '' }).ok, true)
    assert.ok(m.promptFor('session-a').includes('NOTE-ONE'))
    // Warm the cache, then replace the store in place with the same size and mtime.
    const stStore = statSync(store)
    const rawStore = readFileSync(store, 'utf8')
    const swapped = rawStore.replace('NOTE-ONE', 'NOTE-TWO')
    assert.equal(swapped.length, rawStore.length)
    writeFileSync(store, swapped)
    utimesSync(store, stStore.atime, stStore.mtime)
    const fresh = m.promptFor('session-a')
    assert.ok(fresh.includes('NOTE-TWO') && !fresh.includes('NOTE-ONE'), 'a replaced store with the same mtime is read again')
    assert.deepEqual(m.get('w-1').notes.map((n) => n.text), ['NOTE-TWO'])
    ok('a memory store replaced in place with the same mtime refreshes the prompt: no stale note survives')

    // Revoking the note (new store, same mtime) stops injection at once.
    const revoked = JSON.stringify({ v: 1, workspaces: { 'w-1': { notes: [], useInChats: true, updatedAt: 100 } } }, null, 2) + '\n'
    writeFileSync(store, revoked)
    utimesSync(store, stStore.atime, stStore.mtime)
    assert.equal(m.promptFor('session-a'), '', 'a revoked note is no longer injected')
    assert.equal(m.add({ workspaceId: 'w-1', text: 'NOTE-KEEP', tag: '' }).ok, true)
    assert.ok(m.promptFor('session-a').includes('NOTE-KEEP'))
    ok('revoking a note removes it from the prompt even when the store keeps its mtime')

    // Revoking the session from its workspace (same size and mtime) stops injection.
    const stWs = statSync(wsFile)
    const rawWs = readFileSync(wsFile, 'utf8')
    const swappedWs = rawWs.replace('"session-a"', '"session-z"')
    assert.equal(swappedWs.length, rawWs.length)
    writeFileSync(wsFile, swappedWs)
    utimesSync(wsFile, stWs.atime, stWs.mtime)
    assert.equal(m.promptFor('session-a'), '', 'a revoked session is not served from a stale workspace cache')
    assert.ok(m.promptFor('session-z').includes('NOTE-KEEP'), 'the replaced workspace table is read again')
    ok('a workspace table replaced in place with the same mtime revokes the stale session membership')

    // Ambiguous membership: the same session in two workspaces fails closed.
    writeFileSync(wsFile, JSON.stringify({
      tables: {
        workspaces: {
          'w-1': { path: one, title: 'One', sessionIds: ['session-a'] },
          'w-2': { path: two, title: 'Two', sessionIds: ['session-a'] }
        }
      }
    }))
    assert.equal(m.promptFor('session-a'), '', 'ambiguous membership injects nothing')
    ok('an ambiguous session membership fails closed')

    // Membership comes from the shared workspace-path validation, not a raw table read.
    writeFileSync(wsFile, JSON.stringify({ global: { workspaceIds: ['w-1'] }, tables: tableDoc('session-a').tables }))
    assert.equal(m.get('w-1').error, 'unknown-workspace')
    assert.equal(m.promptFor('session-a'), '')
    ok('workspace membership uses the shared workspace-path validation; an invalid document resolves no workspace')

    // An unknown store shape stays fail-closed and cannot be overwritten.
    writeFileSync(wsFile, JSON.stringify(tableDoc('session-a')))
    const badShape = JSON.stringify({ v: 1, workspaces: [] })
    writeFileSync(store, badShape)
    assert.equal(m.get('w-1').error, 'store-unreadable')
    assert.equal(m.add({ workspaceId: 'w-1', text: 'x' }).error, 'store-unreadable')
    assert.equal(readFileSync(store, 'utf8'), badShape)
    ok('a malformed workspaces shape fails closed and is not overwritten')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

// ── the client fragment (source level: it is a piece concatenated into client.js, not a module) ─────────────
{
  const frag = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'sources', 'kybernos-plugin-client', '14a-workspace-memory.js'), 'utf8')
  assert.ok(frag.startsWith('    // ── Workspace memory panel\n'), 'the piece starts with its unique heading')
  assert.ok(frag.endsWith('\n'), 'and ends with a newline')
  assert.ok(frag.includes('const KbWorkspaceMemory = (p) => {'), 'exposes KbWorkspaceMemory({ ws }) in the client scope')
  assert.ok(/kbApiBase\(\) \+ '\/workspace-memory'/.test(frag), 'calls the workspace-memory route through kbApiBase')
  assert.ok(/workspaceId: ws\.workspaceId, op: 'prefs', useInChats: next/.test(frag) && /workspaceId: ws\.workspaceId, text: text, tag: draftTag/.test(frag), 'sends the workspace id, never a path, for prefs and add')
  assert.ok(!/ws\.path|ws\.workspaceId\s*=\s*|localStorage/.test(frag), 'no path and no local copy: the host store is the only source')
  assert.ok(!/memory\.json|memory\/|\/memory\b|memory_write|memory_search/.test(frag), 'never calls or names the account memory store or tools')
  assert.ok(!/auto-?learn|learnFrom|fromChats/i.test(frag), 'no auto-learn control')
  for (const hook of ['project-memory', 'project-memory-use', 'project-memory-manage', 'project-memory-retry', 'project-memory-notes', 'project-memory-back', 'project-memory-search', 'project-memory-note', 'project-memory-text', 'project-memory-tag-select', 'project-memory-add']) {
    assert.ok(frag.includes("'" + hook + "'"), hook + ' hook is present')
  }
  assert.ok(frag.includes("'project-memory-tag-' + (t === '' ? 'all' : t)") && frag.includes("['', 'routing', 'privacy'].map((t) =>"), 'the three tag filters (all, routing, privacy) are drawn from the same list as the host')
  assert.ok(!/role: 'switch'/.test(frag.replace(/role: 'switch', 'aria-checked': st\.useInChats/, '')), 'the only switch is the one that works (« Use memory in chats »)')
  assert.ok((frag.match(/role: 'switch'/g) || []).length === 1, 'exactly one functional switch')
  assert.ok(frag.includes("kbe('Use memory in chats'") && frag.includes("kbe('All tags'") && frag.includes("kbe('Manage'"), 'both languages through kbe, no i18n file change')
  ok('the fragment is self-contained in the client scope, calls the guarded route by workspace id, has one working switch and no auto-learn')
}

// ── the component itself, rendered with a tiny hook runner against the real host module (no browser, no screenshot) ──
{
  const frag = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'sources', 'kybernos-plugin-client', '14a-workspace-memory.js'), 'utf8')
  const mount = (mem, ws) => {
    const slots = []
    const effectSlots = []
    const fetches = []
    let cursor = 0
    let effects = []
    let tree = null
    let dirty = false
    const React = {
      useState (init) {
        const i = cursor++
        if (!(i in slots)) slots[i] = typeof init === 'function' ? init() : init
        return [slots[i], (v) => { slots[i] = typeof v === 'function' ? v(slots[i]) : v; dirty = true }]
      },
      useEffect (fn, deps) { const i = cursor++; effects.push({ i, fn, deps }) }
    }
    const h = (type, props, ...children) => {
      const p = Object.assign({}, props || {})
      if (children.length === 1) p.children = children[0]
      else if (children.length > 0) p.children = children
      return typeof type === 'function' ? type(p) : { type, props: p }
    }
    const fetchImpl = (url, init) => {
      fetches.push({ url: String(url), init: init || null })
      const u = new URL(String(url), 'http://local.test')
      if (u.pathname !== '/kybernos/workspace-memory') return Promise.resolve({ json: () => Promise.resolve({ ok: false }) })
      if (init !== undefined && init !== null && init.method === 'POST') {
        const b = JSON.parse(init.body)
        const res = b.op === 'prefs' ? mem.setPrefs({ workspaceId: b.workspaceId, useInChats: b.useInChats }) : mem.add({ workspaceId: b.workspaceId, text: b.text, tag: b.tag })
        return Promise.resolve({ json: () => Promise.resolve(res) })
      }
      return Promise.resolve({ json: () => Promise.resolve(mem.get(u.searchParams.get('workspaceId'), { query: u.searchParams.get('q') || '', tag: u.searchParams.get('tag') || '' })) })
    }
    const Ctor = new Function('React', 'h', 'kbe', 'kbApiBase', 'Icon', 'kbLocaleTag', 'fetch', frag + '\nreturn KbWorkspaceMemory')(
      React, h, (en) => en, () => '/kybernos', () => null, () => 'en', fetchImpl)
    const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
    const render = async () => {
      for (let n = 0; n < 30; n++) {
        cursor = 0; effects = []; dirty = false
        tree = Ctor({ ws })
        for (const e of effects) {
          const old = effectSlots[e.i]
          const changed = !old || !e.deps || !old.deps || e.deps.length !== old.deps.length || e.deps.some((d, k) => d !== old.deps[k])
          if (!changed) continue
          if (old !== undefined && typeof old.cleanup === 'function') old.cleanup()
          const cleanup = e.fn()
          effectSlots[e.i] = { deps: e.deps, cleanup }
        }
        await tick()
        if (dirty !== true) break
      }
      return tree
    }
    const walk = (node, hit) => {
      if (node === null || node === undefined || typeof node !== 'object') return null
      if (Array.isArray(node)) { for (const c of node) { const r = walk(c, hit); if (r !== null) return r } return null }
      if (node.props !== undefined && hit(node)) return node
      if (node.props !== undefined) return walk(node.props.children, hit)
      return null
    }
    const find = (hook) => walk(tree, (n) => n.props['data-kb'] === hook)
    const textOf = (node) => {
      if (node === null || node === undefined || typeof node === 'boolean') return ''
      if (typeof node === 'string' || typeof node === 'number') return String(node)
      if (Array.isArray(node)) return node.map(textOf).join(' ')
      if (node.props !== undefined) return textOf(node.props.children)
      return ''
    }
    const act = async (fn) => { fn(); return render() }
    return { render, find, text: () => textOf(tree), act, fetches }
  }

  const home = mkdtempSync(join(tmpdir(), 'kb-wsmem-ui-'))
  try {
    mkdirSync(join(home, 'storages'), { recursive: true })
    writeFileSync(join(home, 'storages', 'workspace.json'), JSON.stringify({ tables: { workspaces: {
      'w-1': { path: join(home, 'one'), title: 'Automations', sessionIds: ['session-a'] },
      'w-2': { path: join(home, 'two'), title: 'Other project', sessionIds: ['session-b'] }
    } } }))
    const mem = createWorkspaceMemory({ home })
    const m1 = mount(mem, { workspaceId: 'w-1', title: 'Automations' })
    await m1.render()
    assert.ok(m1.find('project-memory') !== null, 'the Memory tab opens on its settings view')
    assert.ok(m1.text().includes('0 notes'))
    assert.equal(m1.find('project-memory-use').props['aria-checked'], 'true')
    await m1.act(() => m1.find('project-memory-use').props.onClick())
    assert.equal(mem.get('w-1').useInChats, false)
    assert.equal(m1.find('project-memory-use').props['aria-checked'], 'false')
    assert.equal(mem.promptFor('session-a'), '', 'the switch saves to the host store and stops prompt use')
    await m1.act(() => m1.find('project-memory-use').props.onClick())
    assert.equal(mem.get('w-1').useInChats, true)
    ok('the settings view shows the note count, and its one switch persists through the route')

    await m1.act(() => m1.find('project-memory-manage').props.onClick())
    assert.ok(m1.find('project-memory-notes') !== null, 'Manage opens the notes view')
    await m1.act(() => m1.find('project-memory-text').props.onChange({ target: { value: 'Prefer DeepSeek for classification' } }))
    await m1.act(() => m1.find('project-memory-tag-select').props.onChange({ target: { value: 'routing' } }))
    await m1.act(() => m1.find('project-memory-form').props.onSubmit({ preventDefault () {} }))
    assert.deepEqual(mem.get('w-1').notes.map((n) => [n.text, n.tag]), [['Prefer DeepSeek for classification', 'routing']])
    assert.ok(m1.find('project-memory-note') !== null && m1.text().includes('Prefer DeepSeek for classification'))
    assert.ok(m1.text().includes('#routing'))
    ok('adding a note from the form stores it for this workspace and shows it, tag included')

    await m1.act(() => m1.find('project-memory-search').props.onChange({ target: { value: 'deepseek' } }))
    assert.ok(m1.find('project-memory-note') !== null)
    await m1.act(() => m1.find('project-memory-search').props.onChange({ target: { value: 'zzz' } }))
    assert.equal(m1.find('project-memory-note'), null)
    assert.ok(m1.text().includes('No note matches.'))
    await m1.act(() => m1.find('project-memory-search').props.onChange({ target: { value: '' } }))
    await m1.act(() => m1.find('project-memory-tag-privacy').props.onClick())
    assert.equal(m1.find('project-memory-note'), null, 'the #privacy filter hides a #routing note')
    await m1.act(() => m1.find('project-memory-tag-all').props.onClick())
    assert.ok(m1.find('project-memory-note') !== null)
    ok('the search box and the tag filters narrow the list without changing the store')

    await m1.act(() => m1.find('project-memory-text').props.onChange({ target: { value: 'Keep customer data local' } }))
    await m1.act(() => m1.find('project-memory-tag-select').props.onChange({ target: { value: 'privacy' } }))
    await m1.act(() => m1.find('project-memory-form').props.onSubmit({ preventDefault () {} }))
    assert.deepEqual(mem.get('w-1').notes.map((n) => n.text), ['Keep customer data local', 'Prefer DeepSeek for classification'])
    const opened = m1.find('project-memory-note')
    await m1.act(() => opened.props.onClick())
    assert.ok(m1.text().includes('#privacy · Restricts where data can be processed.'), 'a note explains what its tag means')
    ok('a second note is added with its tag, and opening a note explains the tag')

    const m2 = mount(mem, { workspaceId: 'w-2', title: 'Other project' })
    await m2.render()
    assert.ok(m2.text().includes('0 notes'))
    await m2.act(() => m2.find('project-memory-manage').props.onClick())
    assert.equal(m2.find('project-memory-note'), null, 'another workspace starts empty')
    assert.ok(!m2.text().includes('DeepSeek'), 'it never shows the first workspace\'s notes')
    const m1b = mount(mem, { workspaceId: 'w-1', title: 'Automations' })
    await m1b.render()
    assert.ok(m1b.text().includes('2 notes'))
    await m1b.act(() => m1b.find('project-memory-manage').props.onClick())
    assert.ok(m1b.text().includes('Keep customer data local'))
    ok('switching workspace shows that workspace\'s own notes only')

    const ghost = mount(mem, { workspaceId: 'ghost', title: 'Ghost' })
    await ghost.render()
    assert.ok(ghost.text().includes('could not be read'))
    assert.equal(ghost.find('project-memory-manage'), null, 'an unknown workspace offers no Manage button')
    assert.ok(ghost.find('project-memory-retry') !== null, 'it offers Try again instead of pretending')
    ok('an unknown or unreadable workspace shows the error state and no notes')

    const all = m1.fetches.concat(m2.fetches, ghost.fetches)
    assert.ok(all.length > 0 && all.every((f) => f.url.startsWith('/kybernos/workspace-memory?') || f.url === '/kybernos/workspace-memory'))
    assert.ok(all.every((f) => !f.url.includes('path=') && (f.init === null || !String(f.init.body || '').includes('path'))))
    assert.ok(all.every((f) => !String(f.url).includes('ghost') || f.url.includes('workspaceId=ghost')))
    ok('every request goes to the workspace-memory route with a workspace id, never a folder path')
  } finally { rmSync(home, { recursive: true, force: true }) }
}

console.log('\n' + pass + ' checks passed')
