// Kaby's journal of a cloud computer, sent to the platform and read back on the laptop (kyby-journal-sync.mjs). Pure: the folder, the clock and the platform are given.
// Run: node test-kyby-journal-sync.mjs
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendEntry, turnEntry } from './kyby-journal.mjs'
import { createCloudJournalReader, createJournalSync, lineKey, SYNC_PATH } from './kyby-journal-sync.mjs'

let fail = 0
const ok = (name, cond, detail) => { if (cond) console.log('  ✓ ' + name); else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 300))) } }

const home = mkdtempSync(join(tmpdir(), 'kyby-sync-'))
try {
  const dir = join(home, 'kaby-journal')
  const stateFile = join(home, 'sync.json')
  const t0 = new Date('2026-12-11T10:00:00.000Z')
  const write = (min, channel, asked) => appendEntry(dir, turnEntry({ asked, tools: { web_search: 1 }, channel, body: 'cloud', refused: 0, now: new Date(t0.getTime() + min * 60_000) }))
  write(0, 'phone', 'Book a table')
  write(5, 'whatsapp', 'Send the invoice')
  const sent = []
  let answer = 200
  const post = async (path, body) => { sent.push({ path, body }); return { status: answer, json: { kept: body.lines.length, skipped: 0 } } }
  let computer = true
  const sync = createJournalSync({ dir: () => dir, stateFile: () => stateFile, isComputer: () => computer, post, now: () => new Date(t0.getTime() + 10 * 60_000) })

  const first = await sync.push()
  ok('the lines go to the computer’s own route, as they are', first.ok && first.sent === 2 && sent[0].path === SYNC_PATH && sent[0].body.lines.map((l) => l.channel).join() === 'phone,whatsapp' && sent[0].body.lines[0].asked === 'Book a table')
  ok('each line has a stable key the platform dedupes on', sent[0].body.lines.every((l) => /^k[0-9a-f]{40}$/.test(l.key)) && sent[0].body.lines[0].key !== sent[0].body.lines[1].key)
  ok('only the journal’s fields cross', Object.keys(sent[0].body.lines[0]).sort().join() === 'asked,at,channel,key,refused,tools')

  sent.length = 0
  write(8, 'telegram', 'Remind me')
  await sync.push()
  ok('the next push sends what is new (and the last line again, kept once by its key)', sent[0].body.lines.map((l) => l.channel).join() === 'whatsapp,telegram')

  sent.length = 0
  answer = 503
  write(9, 'phone', 'Call back')
  const failed = await sync.push()
  ok('a platform away: the push says so, never throws', failed.ok === false && failed.status === 503)
  answer = 200
  sent.length = 0
  await sync.push()
  ok('the next push sends again what was not taken', sent[0].body.lines.some((l) => l.asked === 'Call back'))

  sent.length = 0
  const both = await Promise.all([sync.push(), sync.push()])
  ok('one push at a time', both[0] === both[1])

  computer = false
  sent.length = 0
  const off = await sync.push()
  ok('off a cloud computer nothing is sent', off.skipped === 'not_a_computer' && sent.length === 0)

  const same = { at: '2026-12-11T10:00:00.000Z', channel: 'phone', asked: 'x', tools: {}, refused: 0 }
  ok('the key is the line’s own', lineKey(same) === lineKey({ ...same }) && lineKey(same) !== lineKey({ ...same, asked: 'y' }))

  // ── the laptop's side ──
  const calls = []
  let platform = { status: 200, body: { lines: [{ computer_id: 'c', at: '2026-12-11T10:00:00.000Z', channel: 'whatsapp', asked: 'Send the invoice', tools: { a: 2 }, refused: 1 }, { at: 'nonsense' }] } }
  let clock = 1_000_000
  const reader = createCloudJournalReader({
    readState: () => ({ token: 'tok' }),
    isConnected: () => true,
    apiCall: async (path, opts) => { calls.push({ path, opts }); return platform },
    isComputer: () => false,
    now: () => clock,
  })
  const q = (h) => new URLSearchParams('hours=' + h)
  const got = await reader.read(q(24))
  ok('the laptop reads the platform’s lines as journal entries from the cloud', got.ok && got.entries.length === 1 && got.entries[0].body === 'cloud' && got.entries[0].channel === 'whatsapp' && got.entries[0].refused === 1, got)
  ok('with the account’s token, a GET, the period asked', calls[0].opts.method === 'GET' && calls[0].opts.token === 'tok' && calls[0].path.startsWith('/v1/me/kaby-journal?limit=2000&since='))
  await reader.read(q(24))
  ok('a page of several widgets asks the platform once', calls.length === 1)
  clock += 31_000
  platform = { status: 404, body: { error: 'not_found' } }
  const old = await reader.read(q(24))
  ok('a platform without the route: no cloud lines, no error', old.ok && old.entries.length === 0 && old.source === 'unsupported')
  const onComputer = createCloudJournalReader({ readState: () => ({}), isConnected: () => true, apiCall: async () => { throw new Error('no call') }, isComputer: () => true })
  ok('on a cloud computer its own journal is local: nothing asked', (await onComputer.read(q(24))).source === 'local')
  const signedOut = createCloudJournalReader({ readState: () => ({}), isConnected: () => false, apiCall: async () => { throw new Error('no call') }, isComputer: () => false })
  ok('signed out: nothing asked', (await signedOut.read(q(24))).source === 'not_connected')
} finally { rmSync(home, { recursive: true, force: true }) }

console.log(fail === 0 ? '\nall good' : `\n${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
