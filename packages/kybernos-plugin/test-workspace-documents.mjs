// Workspace documents store: CRUD, strict validation, 5 MiB / 100 files limits,
// private atomic storage, concurrency and symlink-escape refusals.
//   node packages/kybernos-plugin/test-workspace-documents.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import {
  CONTEXT_EXTENSIONS,
  DOCUMENT_ID_PREFIX,
  MAX_CONTEXT_CHARS,
  MAX_CONTEXT_FILES,
  MAX_DOCUMENTS,
  MAX_FILE_BYTES,
  MAX_NAME_CHARS,
  WorkspaceDocumentsError,
  addDocument,
  listDocuments,
  readDocumentContext,
  readDocument,
  removeDocument,
  setDocumentContext,
} from './workspace-documents.mjs'

const MODULE_URL = new URL('./workspace-documents.mjs', import.meta.url).href
const DOC_FILE_RE = /^wd-[0-9a-f]{32}\.wd$/

const b64 = (value) => Buffer.from(value).toString('base64')
const addText = (home, workspaceId, name, text) => addDocument(home, workspaceId, { name, base64: b64(text) })

function workspaceDirectory (home, workspaceId) {
  const hash = createHash('sha256').update(workspaceId, 'utf8').digest('hex')
  return join(home, 'kybernos', 'workspace-documents', hash)
}

async function withRoot (fn) {
  const root = await mkdtemp(join(tmpdir(), 'kbn-ws-docs-'))
  try {
    return await fn(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

async function rejectsCode (fn, code) {
  await assert.rejects(fn, (error) => {
    assert.ok(error instanceof WorkspaceDocumentsError, `expected WorkspaceDocumentsError, got ${error && error.stack}`)
    assert.equal(error.code, code, `expected code ${code}, got ${error.code}: ${error.message}`)
    assert.equal(typeof error.status, 'number', 'error carries an HTTP status hint')
    return true
  })
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function legacyFile (id, name, bytes, { at = Date.now(), context, canUseContext } = {}) {
  const header = { v: 1, id, name, size: bytes.length, ext: extname(name).slice(1).toLowerCase(), at }
  if (context !== undefined) header.context = context
  if (canUseContext !== undefined) header.canUseContext = canUseContext
  return Buffer.concat([Buffer.from(JSON.stringify(header) + '\n', 'utf8'), bytes])
}

async function writeRawDocument (home, workspaceId, id, name, bytes, options = {}) {
  const dir = workspaceDirectory(home, workspaceId)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, id + '.wd'), legacyFile(id, name, bytes, options))
  return join(dir, id + '.wd')
}

async function tamperPayloadSameLength (home, workspaceId, id, payload) {
  const file = join(workspaceDirectory(home, workspaceId), id + '.wd')
  const raw = await readFile(file)
  const newline = raw.indexOf(0x0a)
  const header = raw.subarray(0, newline + 1)
  const oldLength = raw.length - newline - 1
  assert.equal(payload.length, oldLength, 'tamper helper keeps the declared size')
  await writeFile(file, Buffer.concat([header, payload]))
}

async function headerOf (home, workspaceId, id) {
  const raw = await readFile(join(workspaceDirectory(home, workspaceId), id + '.wd'))
  const newline = raw.indexOf(0x0a)
  assert.ok(newline > 0)
  return JSON.parse(raw.subarray(0, newline).toString('utf8'))
}

// ── lifecycle ───────────────────────────────────────────────────────────────

test('list / add / read / remove round-trip, metadata shape and binary bytes', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'dsh-home')
    const ws = 'workspace-life'
    assert.deepEqual(await listDocuments(home, ws), [])
    await assert.rejects(stat(home), { code: 'ENOENT' }, 'a read-only list does not create the DSH home')
    assert.equal(await removeDocument(home, ws, 'wd-does-not-exist'), false)
    await rejectsCode(() => readDocument(home, ws, 'wd-does-not-exist'), 'not-found')

    const before = Date.now()
    const meta = await addText(home, ws, '  Rapport final.PDF  ', 'bonjour')
    assert.deepEqual(Object.keys(meta).sort(), ['at', 'canUseContext', 'context', 'ext', 'id', 'name', 'size'])
    assert.equal(meta.context, false)
    assert.equal(meta.canUseContext, false, 'a .pdf document is not eligible for automatic context')
    assert.ok(meta.id.startsWith(DOCUMENT_ID_PREFIX))
    assert.match(meta.id, /^wd-[0-9a-f]{32}$/)
    assert.equal(meta.name, 'Rapport final.PDF')
    assert.equal(meta.size, 7)
    assert.equal(meta.ext, 'pdf')
    assert.ok(Number.isSafeInteger(meta.at) && meta.at >= before && meta.at <= Date.now())

    assert.deepEqual(await listDocuments(home, ws), [meta])
    const read = await readDocument(home, ws, meta.id)
    assert.deepEqual(Object.keys(read).sort(), ['bytes', 'document'])
    assert.deepEqual(read.document, meta)
    assert.ok(Buffer.isBuffer(read.bytes))
    assert.equal(read.bytes.toString('utf8'), 'bonjour')

    // Every byte value survives, including NUL and non-UTF-8 sequences.
    const binary = Buffer.from(Array.from({ length: 256 }, (_, i) => i))
    const binMeta = await addDocument(home, ws, { name: 'donnees.bin', base64: binary.toString('base64') })
    assert.equal(binMeta.size, 256)
    assert.equal(binMeta.ext, 'bin')
    const binRead = await readDocument(home, ws, binMeta.id)
    assert.deepEqual(binRead.document, binMeta)
    assert.ok(binRead.bytes.equals(binary))

    assert.equal(await removeDocument(home, ws, meta.id), true)
    assert.equal(await removeDocument(home, ws, meta.id), false)
    assert.deepEqual((await listDocuments(home, ws)).map((d) => d.id), [binMeta.id])
    await rejectsCode(() => readDocument(home, ws, meta.id), 'not-found')
    assert.equal(await removeDocument(home, ws, binMeta.id), true)
    assert.deepEqual(await listDocuments(home, ws), [])
  })
})

test('extension, trimming, Unicode names and newest-first ordering', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    const ws = 'names'
    const cases = [
      ['README', ''],
      ['.env', ''],
      ['photo.JPEG', 'jpeg'],
      ['archive.tar.GZ', 'gz'],
      ['file.', ''],
      ['Compte rendu — été 2026.docx', 'docx'],
      ['  espaces internes  ', ''],
    ]
    const records = []
    for (const [name, ext] of cases) {
      const meta = await addText(home, ws, name, 'x')
      assert.equal(meta.name, name.trim())
      assert.equal(meta.ext, ext)
      assert.equal(meta.size, 1)
      records.push(meta)
    }
    const listed = await listDocuments(home, ws)
    assert.equal(listed.length, cases.length)
    assert.deepEqual(new Set(listed.map((d) => d.id)), new Set(records.map((d) => d.id)))
    for (let i = 1; i < listed.length; i++) {
      assert.ok(listed[i - 1].at >= listed[i].at, 'list is ordered by at descending')
    }
    const docx = records.find((r) => r.ext === 'docx')
    assert.equal((await readDocument(home, ws, docx.id)).bytes.toString('utf8'), 'x')
  })
})

// ── validation ──────────────────────────────────────────────────────────────

test('workspace ids and homes are validated on every operation', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    await mkdir(home)
    const badIds = ['', '.', '..', '../escape', 'a/b', 'a\\b', 'a..b', ' w1', 'w1 ', 'a\nb', 'a\u0000b', 'x'.repeat(201), null, 42]
    for (const bad of badIds) {
      await rejectsCode(() => listDocuments(home, bad), 'invalid-workspace')
      await rejectsCode(() => addText(home, bad, 'a.txt', 'a'), 'invalid-workspace')
      await rejectsCode(() => readDocument(home, bad, 'wd-abc'), 'invalid-workspace')
      await rejectsCode(() => removeDocument(home, bad, 'wd-abc'), 'invalid-workspace')
    }
    for (const badHome of ['', 'relative/home', './home', 'home\u0000x', null, 42]) {
      await rejectsCode(() => listDocuments(badHome, 'w1'), 'invalid-home')
      await rejectsCode(() => addText(badHome, 'w1', 'a.txt', 'a'), 'invalid-home')
      await rejectsCode(() => readDocument(badHome, 'w1', 'wd-abc'), 'invalid-home')
      await rejectsCode(() => removeDocument(badHome, 'w1', 'wd-abc'), 'invalid-home')
    }
  })
})

test('invalid homes and invalid document names / payloads are refused without side effects', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    await mkdir(home)
    const ws = 'validation'
    const valid = b64('hello')

    for (const badHome of ['', 'relative/home', './home', 'home\u0000x', null, 42]) {
      await rejectsCode(() => listDocuments(badHome, ws), 'invalid-home')
      await rejectsCode(() => addText(badHome, ws, 'a.txt', 'a'), 'invalid-home')
    }
    const fileHome = join(root, 'not-a-directory')
    await writeFile(fileHome, 'plain file')
    await rejectsCode(() => listDocuments(fileHome, ws), 'invalid-home')
    await rejectsCode(() => addText(fileHome, ws, 'a.txt', 'a'), 'invalid-home')

    const badNames = [undefined, null, 42, '', '   ', '.', '..', 'a/b.txt', 'a\\b.txt', 'a\u0000b', 'a\nb', 'a\tb', 'x'.repeat(MAX_NAME_CHARS + 1)]
    for (const badName of badNames) {
      await rejectsCode(() => addDocument(home, ws, { name: badName, base64: valid }), 'invalid-name')
    }

    for (const badInput of [null, [], 'text', 42, undefined]) {
      await rejectsCode(() => addDocument(home, ws, badInput), 'invalid-input')
    }
    await rejectsCode(() => addDocument(home, ws, { name: 'a.txt', base64: '' }), 'invalid-input')
    await rejectsCode(() => addDocument(home, ws, { name: 'a.txt', base64: null }), 'invalid-base64')
    await rejectsCode(() => addDocument(home, ws, { name: 'a.txt' }), 'invalid-base64')
    for (const badBase64 of ['not base64!', 'aGk', '====', 'A===', 'AA=A', 'AB==', ' aGk=', 'aGk=\n', 'aGk= ', 'data:text/plain;base64,aGk=', 'aG-_']) {
      await rejectsCode(() => addDocument(home, ws, { name: 'a.txt', base64: badBase64 }), 'invalid-base64')
    }

    assert.deepEqual(await listDocuments(home, ws), [], 'no rejected add left a document behind')
    await assert.rejects(stat(home + '/kybernos'), { code: 'ENOENT' }, 'no storage directory is created by rejected input')

    // Validated ids on read/remove; a well-formed but unknown id is a clean miss.
    for (const badId of [undefined, null, 42, '', 'wd-', 'nope', '../etc/passwd', 'wd-abc/def', 'wd-abc\\def', 'wd-' + 'a'.repeat(65)]) {
      await rejectsCode(() => readDocument(home, ws, badId), 'invalid-id')
      await rejectsCode(() => removeDocument(home, ws, badId), 'invalid-id')
    }
    await rejectsCode(() => readDocument(home, ws, 'wd-does-not-exist'), 'not-found')
    assert.equal(await removeDocument(home, ws, 'wd-does-not-exist'), false)
  })
})

test('exact 5 MiB is accepted and one byte more is refused', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    const ws = 'size-limit'
    const exact = Buffer.alloc(MAX_FILE_BYTES, 0x5a)
    exact[0] = 0x00
    exact[MAX_FILE_BYTES - 1] = 0xff
    const meta = await addDocument(home, ws, { name: 'maximum.bin', base64: exact.toString('base64') })
    assert.equal(meta.size, MAX_FILE_BYTES)
    const read = await readDocument(home, ws, meta.id)
    assert.equal(read.document.size, MAX_FILE_BYTES)
    assert.ok(read.bytes.equals(exact))

    const oneTooMany = Buffer.alloc(MAX_FILE_BYTES + 1, 0x01)
    await rejectsCode(() => addDocument(home, ws, { name: 'trop.bin', base64: oneTooMany.toString('base64') }), 'too-large')
    // A gigantic string is refused before decoding it.
    const gigantic = 'A'.repeat(MAX_FILE_BYTES * 2)
    await rejectsCode(() => addDocument(home, ws, { name: 'geant.bin', base64: gigantic }), 'too-large')
    const listed = await listDocuments(home, ws)
    assert.equal(listed.length, 1)
    assert.equal(listed[0].id, meta.id)
  })
})

// ── isolation, quota and concurrency ────────────────────────────────────────

test('documents are isolated per workspace and identical names get distinct ids', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    const a = await addText(home, 'ws-a', 'notes.txt', 'alpha')
    const b = await addText(home, 'ws-b', 'notes.txt', 'beta')
    assert.notEqual(a.id, b.id)
    const a2 = await addText(home, 'ws-a', 'notes.txt', 'alpha-bis')
    assert.notEqual(a2.id, a.id)
    assert.deepEqual(new Set((await listDocuments(home, 'ws-a')).map((d) => d.id)), new Set([a.id, a2.id]))
    assert.deepEqual((await listDocuments(home, 'ws-b')).map((d) => d.id), [b.id])
    assert.equal((await readDocument(home, 'ws-a', a.id)).bytes.toString(), 'alpha')
    assert.equal((await readDocument(home, 'ws-b', b.id)).bytes.toString(), 'beta')
    assert.equal(await removeDocument(home, 'ws-a', a.id), true)
    assert.equal((await readDocument(home, 'ws-b', b.id)).bytes.toString(), 'beta')
    assert.equal((await listDocuments(home, 'ws-b')).length, 1)
    await rejectsCode(() => readDocument(home, 'ws-a', b.id), 'not-found')
    // Workspace ids with harmless punctuation are hashed to their own space.
    const special = await addText(home, 'ws:équipe.2026', 'x.txt', 'special')
    assert.equal((await readDocument(home, 'ws:équipe.2026', special.id)).bytes.toString(), 'special')
    assert.equal((await listDocuments(home, 'ws-a')).length, 1)
  })
})

test('concurrent adds enforce the 100-document quota without lost updates or partial reads', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    const ws = 'quota'
    const attempts = 115
    const results = await Promise.allSettled(Array.from({ length: attempts }, (_, i) =>
      addDocument(home, ws, { name: `doc-${i}.txt`, base64: b64(`content-${i}`) })))
    const fulfilled = results.filter((r) => r.status === 'fulfilled').map((r) => r.value)
    const rejected = results.filter((r) => r.status === 'rejected').map((r) => r.reason)
    assert.equal(fulfilled.length, MAX_DOCUMENTS)
    assert.equal(rejected.length, attempts - MAX_DOCUMENTS)
    for (const reason of rejected) {
      assert.ok(reason instanceof WorkspaceDocumentsError)
      assert.equal(reason.code, 'too-many')
      assert.equal(reason.status, 409)
    }
    assert.equal(new Set(fulfilled.map((d) => d.id)).size, MAX_DOCUMENTS)
    const listed = await listDocuments(home, ws)
    assert.equal(listed.length, MAX_DOCUMENTS)
    assert.deepEqual(new Set(listed.map((d) => d.id)), new Set(fulfilled.map((d) => d.id)))
    for (const meta of fulfilled) {
      const index = Number(/^doc-(\d+)\.txt$/.exec(meta.name)[1])
      const read = await readDocument(home, ws, meta.id)
      assert.deepEqual(read.document, meta)
      assert.equal(read.bytes.toString('utf8'), `content-${index}`)
    }
    assert.equal(await removeDocument(home, ws, fulfilled[0].id), true)
    await addText(home, ws, 'after-remove.txt', 'ok')
    await rejectsCode(() => addText(home, ws, 'one-too-many.txt', 'no'), 'too-many')
    assert.equal((await listDocuments(home, ws)).length, MAX_DOCUMENTS)
  })
})

test('concurrent removals have one winner; lists never fail while documents are written', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    const ws = 'races'
    const doc = await addText(home, ws, 'one.txt', 'one')
    const removals = await Promise.all(Array.from({ length: 8 }, () => removeDocument(home, ws, doc.id)))
    assert.equal(removals.filter(Boolean).length, 1)
    assert.equal(removals.filter((value) => value === false).length, 7)
    assert.deepEqual(await listDocuments(home, ws), [])

    const adding = Promise.all(Array.from({ length: 30 }, (_, i) => addText(home, ws, `c-${i}.txt`, `v${i}`)))
    const listing = Promise.all(Array.from({ length: 20 }, () => listDocuments(home, ws)))
    const [, snapshots] = await Promise.all([adding, listing])
    for (const snapshot of snapshots) {
      for (const meta of snapshot) {
        assert.deepEqual(Object.keys(meta).sort(), ['at', 'canUseContext', 'context', 'ext', 'id', 'name', 'size'])
        assert.equal(meta.ext, 'txt')
        assert.equal(meta.context, false, 'a new document is never opted in implicitly')
        assert.equal(meta.canUseContext, true)
      }
    }
    const final = await listDocuments(home, ws)
    assert.equal(final.length, 30)
    for (const meta of final) {
      const index = Number(/^c-(\d+)\.txt$/.exec(meta.name)[1])
      const read = await readDocument(home, ws, meta.id)
      assert.equal(read.bytes.toString('utf8'), `v${index}`)
    }
  })
})

test('separate processes adding at once stay within the quota and produce readable files', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    await mkdir(home)
    const ws = 'multi-process'
    const perProcess = 28
    const script = `
      import { addDocument } from ${JSON.stringify(MODULE_URL)};
      const { WS_HOME: home, WS_ID: ws, WS_COUNT: count, WS_TAG: tag } = process.env;
      let ok = 0, tooMany = 0; const other = [];
      for (let i = 0; i < Number(count); i++) {
        try {
          await addDocument(home, ws, {
            name: tag + '-' + i + '.txt',
            base64: Buffer.from(tag + ':' + i).toString('base64'),
          });
          ok++;
        } catch (e) {
          if (e && e.code === 'too-many') tooMany++;
          else other.push(String((e && e.stack) || e));
        }
      }
      process.stdout.write(JSON.stringify({ ok, tooMany, other }) + '\\n');
    `
    const runChild = (tag) => new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
        env: { ...process.env, WS_HOME: home, WS_ID: ws, WS_COUNT: String(perProcess), WS_TAG: tag },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (chunk) => { stdout += chunk })
      child.stderr.on('data', (chunk) => { stderr += chunk })
      child.on('error', reject)
      child.on('close', (code) => {
        if (code !== 0) return reject(new Error(`child ${tag} exited ${code}: ${stderr}`))
        try {
          resolve(JSON.parse(stdout.trim().split('\n').pop()))
        } catch (e) {
          reject(new Error(`child ${tag} gave unreadable output: ${stdout} / ${stderr}`))
        }
      })
    })
    const results = await Promise.all(['p1', 'p2', 'p3', 'p4'].map(runChild))
    assert.deepEqual(results.flatMap((r) => r.other), [])
    const totalOk = results.reduce((sum, r) => sum + r.ok, 0)
    const totalTooMany = results.reduce((sum, r) => sum + r.tooMany, 0)
    assert.equal(totalOk, MAX_DOCUMENTS)
    assert.equal(totalTooMany, perProcess * 4 - MAX_DOCUMENTS)

    const listed = await listDocuments(home, ws)
    assert.equal(listed.length, MAX_DOCUMENTS)
    assert.equal(new Set(listed.map((d) => d.id)).size, MAX_DOCUMENTS)
    for (const meta of listed) {
      const match = /^(p\d)-(\d+)\.txt$/.exec(meta.name)
      assert.ok(match, `unexpected document name ${meta.name}`)
      const read = await readDocument(home, ws, meta.id)
      assert.equal(read.bytes.toString('utf8'), `${match[1]}:${match[2]}`)
    }
    const leftover = (await readdir(workspaceDirectory(home, ws))).filter((name) => !DOC_FILE_RE.test(name))
    assert.deepEqual(leftover, [], 'no lock or temporary file remains after the writers finish')
  })
})

test('a lock left by a dead process is reclaimed', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    await mkdir(home)
    const ws = 'dead-owner'
    await addText(home, ws, 'first.txt', 'one')
    const dir = workspaceDirectory(home, ws)
    const dead = spawnSync(process.execPath, ['-e', 'process.exit(0)'])
    assert.equal(dead.status, 0)
    await writeFile(join(dir, '.lock'), `${dead.pid}\n`, { mode: 0o600 })
    const second = await addText(home, ws, 'second.txt', 'two')
    assert.match(second.id, /^wd-[0-9a-f]{32}$/)
    assert.equal((await listDocuments(home, ws)).length, 2)
    const leftover = (await readdir(dir)).filter((name) => name.startsWith('.'))
    assert.deepEqual(leftover, [], 'the dead lock and its reclamation guard are gone')
  })
})

// ── private atomic storage and integrity ────────────────────────────────────

test('storage is private, hidden under home, and leaves no temporary files', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    await mkdir(home)
    const ws = 'private'
    const doc = await addText(home, ws, 'secret.txt', 'confidential payload')
    const docsRoot = join(home, 'kybernos', 'workspace-documents')
    const dir = workspaceDirectory(home, ws)
    assert.equal((await stat(home)).isDirectory(), true)
    assert.equal((await stat(docsRoot)).mode & 0o077, 0, 'workspace-documents directory is private')
    assert.equal((await stat(dir)).mode & 0o077, 0, 'workspace directory is private')
    assert.deepEqual(await readdir(dir), [doc.id + '.wd'], 'only the complete document file is present')
    const filePath = join(dir, doc.id + '.wd')
    const fileStat = await stat(filePath)
    assert.equal(fileStat.mode & 0o077, 0, 'document file is private')
    assert.ok(fileStat.size > doc.size, 'file carries its JSON header before the payload')
    assert.ok(filePath.startsWith(home + '/kybernos/'), 'documents live under DSH home, not a project folder')

    await rejectsCode(() => addDocument(home, ws, { name: 'bad.txt', base64: '!!!!' }), 'invalid-base64')
    await rejectsCode(() => addDocument(home, ws, { name: 'empty.txt', base64: '' }), 'invalid-input')
    assert.deepEqual(await readdir(dir), [doc.id + '.wd'], 'failed adds leave no temporary file')

    // Internal-looking leftovers are ignored by list and by the quota count.
    await writeFile(join(dir, '.tmp-leftover'), 'partial')
    await writeFile(join(dir, 'notes.tmp'), 'junk')
    assert.deepEqual((await listDocuments(home, ws)).map((d) => d.id), [doc.id])
    assert.equal((await readDocument(home, ws, doc.id)).bytes.toString('utf8'), 'confidential payload')
  })
})

test('truncated, missing-header and tampered files are reported as corrupt; deleted files are a clean miss', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    await mkdir(home)
    const ws = 'integrity'
    const doc = await addText(home, ws, 'note.txt', 'hello world')
    const dir = workspaceDirectory(home, ws)
    const file = join(dir, doc.id + '.wd')
    const raw = await readFile(file)

    await writeFile(file, raw.subarray(0, raw.length - 1))
    await rejectsCode(() => readDocument(home, ws, doc.id), 'corrupt')
    await rejectsCode(() => listDocuments(home, ws), 'corrupt')

    await writeFile(file, Buffer.from('no newline here'))
    await rejectsCode(() => readDocument(home, ws, doc.id), 'corrupt')

    const newline = raw.indexOf(0x0a)
    const header = JSON.parse(raw.subarray(0, newline).toString('utf8'))
    header.id = 'wd-tampered'
    await writeFile(file, Buffer.concat([Buffer.from(JSON.stringify(header) + '\n'), raw.subarray(newline + 1)]))
    await rejectsCode(() => readDocument(home, ws, doc.id), 'corrupt')

    await unlink(file)
    assert.deepEqual(await listDocuments(home, ws), [])
    await rejectsCode(() => readDocument(home, ws, doc.id), 'not-found')
    assert.equal(await removeDocument(home, ws, doc.id), false)
  })
})

// ── symlink escapes ─────────────────────────────────────────────────────────

test('symlinks in the private chain, at a document or at the lock are refused, never followed', async () => {
  await withRoot(async (root) => {
    // 1. <home>/kybernos is a symlink to an outside directory.
    const homeA = join(root, 'homeA')
    await mkdir(homeA)
    const outsideA = join(root, 'outsideA')
    await mkdir(outsideA)
    await symlink(outsideA, join(homeA, 'kybernos'), 'dir')
    await rejectsCode(() => listDocuments(homeA, 'w'), 'unsafe-path')
    await rejectsCode(() => addText(homeA, 'w', 'a.txt', 'a'), 'unsafe-path')
    await rejectsCode(() => readDocument(homeA, 'w', 'wd-abc'), 'unsafe-path')
    await rejectsCode(() => removeDocument(homeA, 'w', 'wd-abc'), 'unsafe-path')
    assert.deepEqual(await readdir(outsideA), [], 'nothing was written outside home')

    // 2. workspace-documents is a symlink to an outside directory.
    const homeB = join(root, 'homeB')
    await mkdir(join(homeB, 'kybernos'), { recursive: true })
    const outsideB = join(root, 'outsideB')
    await mkdir(outsideB)
    await symlink(outsideB, join(homeB, 'kybernos', 'workspace-documents'), 'dir')
    await rejectsCode(() => addText(homeB, 'w', 'b.txt', 'b'), 'unsafe-path')
    await rejectsCode(() => listDocuments(homeB, 'w'), 'unsafe-path')
    await rejectsCode(() => readDocument(homeB, 'w', 'wd-abc'), 'unsafe-path')
    await rejectsCode(() => removeDocument(homeB, 'w', 'wd-abc'), 'unsafe-path')
    assert.deepEqual(await readdir(outsideB), [], 'nothing was written outside home')

    // 3. the per-workspace directory is a symlink to an outside directory.
    const homeC = join(root, 'homeC')
    await mkdir(join(homeC, 'kybernos', 'workspace-documents'), { recursive: true })
    const outsideC = join(root, 'outsideC')
    await mkdir(outsideC)
    await symlink(outsideC, workspaceDirectory(homeC, 'w'), 'dir')
    await rejectsCode(() => addText(homeC, 'w', 'c.txt', 'c'), 'unsafe-path')
    await rejectsCode(() => listDocuments(homeC, 'w'), 'unsafe-path')
    await rejectsCode(() => removeDocument(homeC, 'w', 'wd-abc'), 'unsafe-path')
    assert.deepEqual(await readdir(outsideC), [], 'nothing was written outside home')

    // 4. a stored document file is replaced by a symlink to a secret outside.
    const homeD = join(root, 'homeD')
    await mkdir(homeD)
    const doc = await addText(homeD, 'w-doc', 'inside.txt', 'inside only')
    const dirD = workspaceDirectory(homeD, 'w-doc')
    const secret = join(root, 'secret.txt')
    await writeFile(secret, 'TOP SECRET')
    const docPath = join(dirD, doc.id + '.wd')
    await unlink(docPath)
    await symlink(secret, docPath)
    await rejectsCode(() => readDocument(homeD, 'w-doc', doc.id), 'unsafe-path')
    await rejectsCode(() => listDocuments(homeD, 'w-doc'), 'unsafe-path')
    await rejectsCode(() => removeDocument(homeD, 'w-doc', doc.id), 'unsafe-path')
    assert.equal(await readFile(secret, 'utf8'), 'TOP SECRET', 'the outside target is untouched')

    // 5. the lock path is a symlink to a file outside; add must not follow it.
    const homeE = join(root, 'homeE')
    await mkdir(homeE)
    await addText(homeE, 'w-lock', 'first.txt', 'first')
    const dirE = workspaceDirectory(homeE, 'w-lock')
    const victim = join(root, 'victim.txt')
    await writeFile(victim, 'victim untouched')
    await symlink(victim, join(dirE, '.lock'))
    await rejectsCode(() => addText(homeE, 'w-lock', 'second.txt', 'second'), 'unsafe-path')
    assert.equal(await readFile(victim, 'utf8'), 'victim untouched')
    assert.equal((await listDocuments(homeE, 'w-lock')).length, 1)

    // 6. A home that is itself a symlink to a real directory is a valid anchor.
    const realHome = join(root, 'real-home')
    await mkdir(realHome)
    const linkedHome = join(root, 'linked-home')
    await symlink(realHome, linkedHome, 'dir')
    const viaLink = await addText(linkedHome, 'w-linked', 'ok.txt', 'ok')
    assert.equal((await readDocument(linkedHome, 'w-linked', viaLink.id)).bytes.toString(), 'ok')
    assert.equal((await readDocument(realHome, 'w-linked', viaLink.id)).bytes.toString(), 'ok')
  })
})

// ── automatic context: explicit per-document opt-in ─────────────────────────

test('context opt-in defaults off; eligibility is strict UTF-8 text only and persisted at upload', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    await mkdir(home)
    const ws = 'ctx-defaults'
    const txt = await addText(home, ws, 'notes.txt', 'bonjour')
    const md = await addText(home, ws, 'guide.MD', '# Titre\n\nété 😀')
    const markdown = await addText(home, ws, 'README.markdown', 'documentation')
    const text = await addText(home, ws, 'plain.text', 'plain')
    const pdf = await addDocument(home, ws, { name: 'piece.pdf', base64: b64('%PDF-1.7 binary') })
    const json = await addText(home, ws, 'data.json', '{"a":1}')
    const invalid = await addDocument(home, ws, { name: 'bad.txt', base64: Buffer.from([0x68, 0x69, 0xff, 0xfe]).toString('base64') })
    const nul = await addDocument(home, ws, { name: 'nul.txt', base64: Buffer.from([0x68, 0x69, 0x00, 0x62]).toString('base64') })
    const control = await addDocument(home, ws, { name: 'ctrl.md', base64: Buffer.from('ok\x01bad', 'latin1').toString('base64') })
    const blank = await addText(home, ws, 'blank.txt', '  \n\t ')

    for (const eligible of [txt, md, markdown, text]) {
      assert.equal(eligible.context, false, `${eligible.name} is opted out by default`)
      assert.equal(eligible.canUseContext, true, `${eligible.name} is eligible`)
      const header = await headerOf(home, ws, eligible.id)
      assert.equal(header.context, false)
      assert.equal(header.canUseContext, true, 'eligibility is computed and persisted at upload')
    }
    for (const ineligible of [pdf, json, invalid, nul, control, blank]) {
      assert.equal(ineligible.context, false)
      assert.equal(ineligible.canUseContext, false, ineligible.name)
      const header = await headerOf(home, ws, ineligible.id)
      assert.equal(header.context, false)
      assert.equal(header.canUseContext, false)
    }
    for (const extension of ['txt', 'md', 'markdown', 'text']) {
      assert.ok(CONTEXT_EXTENSIONS.includes(extension))
    }

    const listed = await listDocuments(home, ws)
    const byId = new Map(listed.map((d) => [d.id, d]))
    for (const meta of [txt, md, markdown, text, pdf, json, invalid, nul, control, blank]) {
      assert.deepEqual(byId.get(meta.id), meta)
    }
    for (const meta of [txt, md]) {
      const read = await readDocument(home, ws, meta.id)
      assert.deepEqual(read.document, meta)
      assert.equal(read.document.context, false)
      assert.equal(read.document.canUseContext, true)
    }
    const direct = readDocumentContext(home, ws)
    assert.ok(Array.isArray(direct), 'readDocumentContext is synchronous and returns an array')
    assert.equal(typeof direct.then, 'undefined')
    assert.deepEqual(direct, [], 'no document is used automatically before an explicit opt-in')
    assert.deepEqual(await readDocumentContext(home, ws), [])
  })
})

test('setDocumentContext grants explicitly, revokes immediately without cache, and preserves bytes', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    await mkdir(home)
    const ws = 'grant-revoke'
    const content = 'Contenu approuvé\nligne 2 😀'
    const doc = await addText(home, ws, 'notes.txt', content)
    assert.deepEqual(readDocumentContext(home, ws), [])

    const granted = await setDocumentContext(home, ws, doc.id, true)
    assert.deepEqual(granted, { ...doc, context: true })
    assert.deepEqual((await listDocuments(home, ws))[0], granted)
    const readGranted = await readDocument(home, ws, doc.id)
    assert.deepEqual(readGranted.document, granted)
    assert.equal(readGranted.bytes.toString('utf8'), content, 'granting preserves the exact bytes')

    const direct = readDocumentContext(home, ws)
    assert.ok(Array.isArray(direct))
    assert.equal(typeof direct.then, 'undefined', 'readDocumentContext is not a Promise')
    assert.deepEqual(direct, [{ id: doc.id, name: 'notes.txt', text: content }])
    assert.deepEqual(Object.keys(direct[0]), ['id', 'name', 'text'])
    assert.deepEqual(await readDocumentContext(home, ws), direct, 'await on the synchronous result works')
    assert.deepEqual(await setDocumentContext(home, ws, doc.id, true), granted, 'granting is idempotent')

    const revoked = await setDocumentContext(home, ws, doc.id, false)
    assert.equal(revoked.context, false)
    assert.equal(revoked.canUseContext, true)
    assert.deepEqual(readDocumentContext(home, ws), [], 'revocation is visible immediately (no cache)')
    assert.equal((await listDocuments(home, ws))[0].context, false)
    assert.equal((await readDocument(home, ws, doc.id)).bytes.toString('utf8'), content, 'revoking preserves bytes')

    const again = await setDocumentContext(home, ws, doc.id, true)
    assert.equal(again.context, true)
    const md = await addText(home, ws, 'memo.md', '# Memo\n- point un')
    await setDocumentContext(home, ws, md.id, true)
    const markdown = await addText(home, ws, 'guide.markdown', 'guide')
    await setDocumentContext(home, ws, markdown.id, true)
    const plain = await addText(home, ws, 'plain.text', 'plain')
    await setDocumentContext(home, ws, plain.id, true)
    const all = readDocumentContext(home, ws)
    assert.equal(all.length, 4)
    assert.deepEqual(new Set(all.map((e) => e.id)), new Set([doc.id, md.id, markdown.id, plain.id]))
    for (const excerpt of all) {
      const stored = await readDocument(home, ws, excerpt.id)
      assert.equal(excerpt.text, stored.bytes.toString('utf8'))
    }

    // Deleting a granted document and uploading the same name never inherits consent.
    assert.equal(await removeDocument(home, ws, md.id), true)
    assert.equal(readDocumentContext(home, ws).length, 3)
    const replacement = await addText(home, ws, 'memo.md', '# Memo\n- point un')
    assert.notEqual(replacement.id, md.id)
    assert.equal(replacement.context, false)
    assert.equal(replacement.canUseContext, true)
    assert.equal(readDocumentContext(home, ws).length, 3)
  })
})

test('setDocumentContext refuses invalid input, missing documents and ineligible content', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    await mkdir(home)
    const ws = 'grant-validation'
    const txt = await addText(home, ws, 'ok.txt', 'valid text')
    const pdf = await addDocument(home, ws, { name: 'piece.pdf', base64: b64('%PDF-1.7') })
    const json = await addText(home, ws, 'data.json', '{"a":1}')
    const invalid = await addDocument(home, ws, { name: 'bad.txt', base64: Buffer.from([0x68, 0x69, 0xff, 0xfe]).toString('base64') })
    const nul = await addDocument(home, ws, { name: 'nul.txt', base64: Buffer.from([0x68, 0x69, 0x00, 0x62]).toString('base64') })
    const control = await addDocument(home, ws, { name: 'ctrl.md', base64: Buffer.from('ok\x01bad', 'latin1').toString('base64') })
    const blank = await addText(home, ws, 'blank.txt', '  \n\t ')

    for (const badEnabled of [1, 0, 'true', null, undefined, {}, []]) {
      await rejectsCode(() => setDocumentContext(home, ws, txt.id, badEnabled), 'invalid-input')
    }
    await rejectsCode(() => setDocumentContext(home, ws, 'wd-does-not-exist', true), 'not-found')
    await rejectsCode(() => setDocumentContext(home, ws, 'wd-does-not-exist', false), 'not-found')
    await rejectsCode(() => setDocumentContext(home, ws, '../escape', true), 'invalid-id')
    await rejectsCode(() => setDocumentContext(home, ws, 'wd-abc/def', true), 'invalid-id')

    const ineligible = [pdf, json, invalid, nul, control, blank]
    for (const meta of ineligible) {
      await rejectsCode(() => setDocumentContext(home, ws, meta.id, true), 'not-eligible')
      const listed = (await listDocuments(home, ws)).find((d) => d.id === meta.id)
      assert.equal(listed.context, false)
      assert.equal(listed.canUseContext, false)
    }
    // Revoking is always possible on an existing ineligible document and persists the recheck.
    const revoked = await setDocumentContext(home, ws, pdf.id, false)
    assert.equal(revoked.id, pdf.id)
    assert.equal(revoked.context, false)
    assert.equal(revoked.canUseContext, false)
    assert.equal((await headerOf(home, ws, pdf.id)).canUseContext, false)

    const invalidUtf8 = [
      [0x80],
      [0xc0, 0xaf],
      [0xe2, 0x82],
      [0xed, 0xa0, 0x80],
      [0xff],
      [0xf4, 0x90, 0x80, 0x80],
    ]
    for (let i = 0; i < invalidUtf8.length; i++) {
      const meta = await addDocument(home, ws, { name: `invalid-${i}.txt`, base64: Buffer.from(invalidUtf8[i]).toString('base64') })
      assert.equal(meta.canUseContext, false, 'invalid UTF-8 is never eligible')
      await rejectsCode(() => setDocumentContext(home, ws, meta.id, true), 'not-eligible')
    }
    const validMultibyte = await addText(home, ws, 'euro.txt', 'a€😀')
    assert.equal(validMultibyte.canUseContext, true)
    await setDocumentContext(home, ws, validMultibyte.id, true)
    assert.deepEqual(readDocumentContext(home, ws), [{ id: validMultibyte.id, name: 'euro.txt', text: 'a€😀' }])
  })
})

test('legacy headers default off, list uses bounded checks, and grant rechecks full UTF-8', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    await mkdir(home)
    const ws = 'legacy'
    const idA = 'wd-' + '1'.repeat(32)
    await writeRawDocument(home, ws, idA, 'ancien.txt', Buffer.from('ancien document'), { at: 100 })
    const [recA] = await listDocuments(home, ws)
    assert.equal(recA.id, idA)
    assert.equal(recA.context, false)
    assert.equal(recA.canUseContext, true)
    assert.equal((await readDocument(home, ws, idA)).document.context, false)
    assert.deepEqual(readDocumentContext(home, ws), [])

    const granted = await setDocumentContext(home, ws, idA, true)
    assert.equal(granted.context, true)
    assert.equal(granted.canUseContext, true)
    assert.deepEqual(readDocumentContext(home, ws), [{ id: idA, name: 'ancien.txt', text: 'ancien document' }])
    const headerA = await headerOf(home, ws, idA)
    assert.equal(headerA.context, true)
    assert.equal(headerA.canUseContext, true)

    // Legacy binary document: not eligible, cannot be granted.
    const idB = 'wd-' + '2'.repeat(32)
    await writeRawDocument(home, ws, idB, 'binaire.txt', Buffer.from([0xff, 0xfe, 0x41]))
    const recB = (await listDocuments(home, ws)).find((d) => d.id === idB)
    assert.equal(recB.context, false)
    assert.equal(recB.canUseContext, false)
    await rejectsCode(() => setDocumentContext(home, ws, idB, true), 'not-eligible')

    // Legacy large file: the bounded list check only sees the valid prefix,
    // while enabling rechecks the whole file and refuses the invalid byte.
    const idC = 'wd-' + '3'.repeat(32)
    const payloadC = Buffer.concat([Buffer.from('a'.repeat(30000)), Buffer.from([0xff]), Buffer.from('tail')])
    await writeRawDocument(home, ws, idC, 'long.txt', payloadC)
    const recC = (await listDocuments(home, ws)).find((d) => d.id === idC)
    assert.equal(recC.context, false)
    assert.equal(recC.canUseContext, true, 'legacy eligibility is a bounded prefix check')
    await rejectsCode(() => setDocumentContext(home, ws, idC, true), 'not-eligible')

    // A bare hand-edited `context: true` without persisted eligibility is not honoured.
    const idD = 'wd-' + '4'.repeat(32)
    await writeRawDocument(home, ws, idD, 'stale.txt', Buffer.from('stale approval'), { context: true })
    assert.deepEqual(readDocumentContext(home, ws).map((e) => e.id), [idA], 'stale grants never expose content')
  })
})

test('context excerpts are isolated per workspace and deleted or revoked grants never resurface', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    await mkdir(home)
    const a = await addText(home, 'space-alpha', 'notes.txt', 'secret alpha')
    const b = await addText(home, 'space-beta', 'notes.txt', 'secret beta')
    await setDocumentContext(home, 'space-alpha', a.id, true)
    assert.deepEqual(readDocumentContext(home, 'space-alpha'), [{ id: a.id, name: 'notes.txt', text: 'secret alpha' }])
    assert.deepEqual(readDocumentContext(home, 'space-beta'), [])

    await setDocumentContext(home, 'space-beta', b.id, true)
    const alphaExcerpts = readDocumentContext(home, 'space-alpha')
    const betaExcerpts = readDocumentContext(home, 'space-beta')
    assert.equal(alphaExcerpts.length, 1)
    assert.equal(betaExcerpts.length, 1)
    assert.equal(alphaExcerpts[0].text, 'secret alpha')
    assert.equal(betaExcerpts[0].text, 'secret beta')
    assert.equal(JSON.stringify(alphaExcerpts).includes('secret beta'), false)
    assert.equal(JSON.stringify(betaExcerpts).includes('secret alpha'), false)

    assert.equal(await removeDocument(home, 'space-alpha', a.id), true)
    assert.deepEqual(readDocumentContext(home, 'space-alpha'), [])
    assert.deepEqual(await listDocuments(home, 'space-alpha'), [])
    assert.equal(await removeDocument(home, 'space-alpha', a.id), false)
    assert.deepEqual(readDocumentContext(home, 'space-beta'), [{ id: b.id, name: 'notes.txt', text: 'secret beta' }])

    // Re-uploading the same name in alpha starts opted out, never with a stale grant.
    const replacement = await addText(home, 'space-alpha', 'notes.txt', 'new alpha copy')
    assert.equal(replacement.context, false)
    assert.deepEqual(readDocumentContext(home, 'space-alpha'), [])

    await setDocumentContext(home, 'space-beta', b.id, false)
    assert.deepEqual(readDocumentContext(home, 'space-beta'), [])
  })
})

test('at most 5 active context grants: the 6th fails 409 under lock and revoking frees a slot', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    await mkdir(home)
    const ws = 'five-grants'
    const docs = []
    for (let i = 0; i < 8; i++) docs.push(await addText(home, ws, `d${i}.txt`, `contenu ${i}`))
    for (let i = 0; i < MAX_CONTEXT_FILES; i++) {
      const granted = await setDocumentContext(home, ws, docs[i].id, true)
      assert.equal(granted.context, true)
    }
    const sixth = await setDocumentContext(home, ws, docs[5].id, true).then(() => null, (error) => error)
    assert.ok(sixth instanceof WorkspaceDocumentsError)
    assert.equal(sixth.code, 'too-many-context')
    assert.equal(sixth.status, 409)
    let listed = await listDocuments(home, ws)
    assert.equal(listed.filter((d) => d.context).length, 5)
    assert.equal(listed.find((d) => d.id === docs[5].id).context, false)
    assert.equal(readDocumentContext(home, ws).length, 5)

    // Idempotent enable on an already granted document is still accepted at the cap.
    assert.equal((await setDocumentContext(home, ws, docs[0].id, true)).context, true)
    // Revoking an ungranted document never frees an extra slot.
    assert.equal((await setDocumentContext(home, ws, docs[6].id, false)).context, false)
    assert.equal(await setDocumentContext(home, ws, docs[6].id, true).then(() => null, (error) => error.code), 'too-many-context')

    // Revoking one active grant frees exactly one slot.
    assert.equal((await setDocumentContext(home, ws, docs[1].id, false)).context, false)
    assert.equal((await setDocumentContext(home, ws, docs[5].id, true)).context, true)
    const seventh = await setDocumentContext(home, ws, docs[6].id, true).then(() => null, (error) => error)
    assert.ok(seventh instanceof WorkspaceDocumentsError)
    assert.equal(seventh.code, 'too-many-context')
    assert.equal(seventh.status, 409)
    listed = await listDocuments(home, ws)
    const activeIds = new Set(listed.filter((d) => d.context).map((d) => d.id))
    assert.equal(activeIds.size, 5)
    assert.equal(activeIds.has(docs[1].id), false)
    assert.equal(activeIds.has(docs[5].id), true)
    const excerpts = readDocumentContext(home, ws)
    assert.equal(excerpts.length, 5)
    assert.equal(excerpts.some((e) => e.id === docs[1].id), false)

    // Concurrent enables serialize under the per-workspace lock: exactly five win.
    const raceWs = 'five-grants-race'
    const raceDocs = []
    for (let i = 0; i < 8; i++) raceDocs.push(await addText(home, raceWs, `r${i}.txt`, `race ${i}`))
    const results = await Promise.allSettled(raceDocs.map((d) => setDocumentContext(home, raceWs, d.id, true)))
    const winners = results.filter((r) => r.status === 'fulfilled')
    const losers = results.filter((r) => r.status === 'rejected')
    assert.equal(winners.length, 5)
    assert.equal(losers.length, 3)
    for (const loser of losers) {
      assert.ok(loser.reason instanceof WorkspaceDocumentsError)
      assert.equal(loser.reason.code, 'too-many-context')
      assert.equal(loser.reason.status, 409)
    }
    const raceListed = await listDocuments(home, raceWs)
    assert.equal(raceListed.filter((d) => d.context).length, 5)
    assert.equal(readDocumentContext(home, raceWs).length, 5)
    const rejectedId = raceDocs[results.findIndex((r) => r.status === 'rejected')].id
    await setDocumentContext(home, raceWs, winners[0].value.id, false)
    const retried = await setDocumentContext(home, raceWs, rejectedId, true)
    assert.equal(retried.context, true)
    assert.equal(readDocumentContext(home, raceWs).some((e) => e.id === rejectedId), true)
    assert.equal(readDocumentContext(home, raceWs).length, 5)
  })
})

test('readDocumentContext returns at most 5 excerpts and at most 6000 characters overall', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    await mkdir(home)

    // 7 stored grants (legacy-style headers) are capped to the 5 newest on read.
    const ws = 'excerpt-cap'
    const rawIds = []
    for (let i = 0; i < 7; i++) {
      const id = 'wd-' + (i + 1).toString(16).padStart(32, '0')
      const text = `doc-${i}-` + 'x'.repeat(200)
      await writeRawDocument(home, ws, id, `d${i}.txt`, Buffer.from(text), { at: 1000 + i, context: true, canUseContext: true })
      rawIds.push({ id, text })
    }
    const capped = readDocumentContext(home, ws)
    assert.equal(capped.length, MAX_CONTEXT_FILES)
    assert.deepEqual(capped.map((e) => e.id), rawIds.slice(2).reverse().map((x) => x.id), 'newest-first, five files')
    assert.ok(capped.reduce((n, e) => n + e.text.length, 0) <= MAX_CONTEXT_CHARS)
    for (const excerpt of capped) {
      assert.deepEqual(Object.keys(excerpt), ['id', 'name', 'text'])
      assert.equal(excerpt.text, rawIds.find((x) => x.id === excerpt.id).text)
    }

    // One huge document is truncated to exactly 6000 characters.
    const singleWs = 'excerpt-single'
    const big = '0123456789'.repeat(1000)
    const bigDoc = await addText(home, singleWs, 'gros.txt', big)
    await setDocumentContext(home, singleWs, bigDoc.id, true)
    const single = readDocumentContext(home, singleWs)
    assert.equal(single.length, 1)
    assert.equal(single[0].text.length, MAX_CONTEXT_CHARS)
    assert.equal(single[0].text, big.slice(0, MAX_CONTEXT_CHARS))

    // Short documents leave more room for the others; the total stays 6000.
    const multiWs = 'excerpt-multi'
    const aText = 'a'.repeat(5000)
    const bText = 'b'.repeat(100)
    const cText = 'c'.repeat(10000)
    const a = await addText(home, multiWs, 'a.txt', aText)
    await sleep(3)
    const b = await addText(home, multiWs, 'b.txt', bText)
    await sleep(3)
    const c = await addText(home, multiWs, 'c.txt', cText)
    for (const doc of [a, b, c]) await setDocumentContext(home, multiWs, doc.id, true)
    const multi = readDocumentContext(home, multiWs)
    assert.deepEqual(multi.map((e) => e.id), [c.id, b.id, a.id])
    assert.deepEqual(multi.map((e) => e.text.length), [2000, 100, 3900])
    assert.equal(multi.reduce((n, e) => n + e.text.length, 0), 6000)
    assert.equal(multi[0].text, cText.slice(0, 2000))
    assert.equal(multi[1].text, bText)
    assert.equal(multi[2].text, aText.slice(0, 3900))

    // A truncation boundary inside a surrogate pair never leaves half an emoji.
    const unicodeWs = 'excerpt-unicode'
    const uText = 'a'.repeat(5999) + '😀' + 'z'.repeat(100)
    const u = await addText(home, unicodeWs, 'unicode.txt', uText)
    await setDocumentContext(home, unicodeWs, u.id, true)
    const [unicodeExcerpt] = readDocumentContext(home, unicodeWs)
    assert.equal(unicodeExcerpt.text.length, 5999)
    assert.equal(unicodeExcerpt.text, 'a'.repeat(5999))
    assert.equal(/[\ud800-\udfff]/.test(unicodeExcerpt.text), false)

    // Multi-byte UTF-8 content is decoded and bounded (no broken character at the limit).
    const utfWs = 'excerpt-utf8'
    const mText = 'é😀'.repeat(4000)
    const m = await addText(home, utfWs, 'multibyte.md', mText)
    await setDocumentContext(home, utfWs, m.id, true)
    const [utfExcerpt] = readDocumentContext(home, utfWs)
    assert.ok(utfExcerpt.text.length <= MAX_CONTEXT_CHARS)
    assert.equal(utfExcerpt.text.length, MAX_CONTEXT_CHARS)
    assert.equal(utfExcerpt.text, mText.slice(0, MAX_CONTEXT_CHARS))

    // The fixed 24000-byte read may end inside a multi-byte character: the
    // incomplete tail is withheld, never decoded as an error or replacement.
    const edgeWs = 'excerpt-edge'
    const edgeText = 'a'.repeat(23999) + 'é' + 'z'.repeat(100)
    const edge = await addText(home, edgeWs, 'edge.txt', edgeText)
    await setDocumentContext(home, edgeWs, edge.id, true)
    const [edgeExcerpt] = readDocumentContext(home, edgeWs)
    assert.equal(edgeExcerpt.text.length, MAX_CONTEXT_CHARS)
    assert.equal(edgeExcerpt.text, 'a'.repeat(MAX_CONTEXT_CHARS))
    assert.equal(edgeExcerpt.text.includes('\ufffd'), false)
  })
})

test('context fails closed on tampered, corrupt, symlinked or malformed documents', async () => {
  await withRoot(async (root) => {
    const home = join(root, 'home')
    await mkdir(home)

    // Tampered payload after grant: excluded, while the healthy granted document is served.
    const ws1 = 'closed-tamper'
    const a = await addText(home, ws1, 'a.txt', 'hello world')
    const b = await addText(home, ws1, 'b.txt', 'safe other')
    await setDocumentContext(home, ws1, a.id, true)
    await setDocumentContext(home, ws1, b.id, true)
    assert.equal(readDocumentContext(home, ws1).length, 2)
    await tamperPayloadSameLength(home, ws1, a.id, Buffer.alloc(11, 0xff))
    const afterTamper = readDocumentContext(home, ws1)
    assert.deepEqual(afterTamper.map((e) => e.id), [b.id])
    assert.equal(JSON.stringify(afterTamper).includes('hello'), false)
    const readA = await readDocument(home, ws1, a.id)
    assert.equal(readA.document.context, false)
    assert.equal(readA.document.canUseContext, false)
    await rejectsCode(() => setDocumentContext(home, ws1, a.id, true), 'not-eligible')
    const cleared = await setDocumentContext(home, ws1, a.id, false)
    assert.equal(cleared.context, false)
    assert.equal(cleared.canUseContext, false)
    assert.equal((await headerOf(home, ws1, a.id)).context, false)
    assert.equal((await headerOf(home, ws1, a.id)).canUseContext, false)
    // Binary NUL inside an otherwise valid UTF-8 payload: excluded too.
    await tamperPayloadSameLength(home, ws1, b.id, Buffer.from('safe\x00other'))
    assert.deepEqual(readDocumentContext(home, ws1), [])

    // A truncated granted file is skipped; the healthy grant stays available.
    const ws2 = 'closed-corrupt'
    const c = await addText(home, ws2, 'c.txt', 'healthy content')
    const d = await addText(home, ws2, 'd.txt', 'will be truncated')
    await setDocumentContext(home, ws2, c.id, true)
    await setDocumentContext(home, ws2, d.id, true)
    const dPath = join(workspaceDirectory(home, ws2), d.id + '.wd')
    const dRaw = await readFile(dPath)
    await writeFile(dPath, dRaw.subarray(0, dRaw.length - 1))
    assert.deepEqual(readDocumentContext(home, ws2).map((e) => e.id), [c.id])
    await rejectsCode(() => listDocuments(home, ws2), 'corrupt')

    // A granted document replaced by a symlink to an outside text file leaks nothing.
    const ws3 = 'closed-symlink'
    const e = await addText(home, ws3, 'e.txt', 'inside text')
    await setDocumentContext(home, ws3, e.id, true)
    const secret = join(root, 'secret-context.txt')
    await writeFile(secret, 'OUTSIDE SECRET')
    const ePath = join(workspaceDirectory(home, ws3), e.id + '.wd')
    await unlink(ePath)
    await symlink(secret, ePath)
    assert.deepEqual(readDocumentContext(home, ws3), [])
    assert.equal(JSON.stringify(readDocumentContext(home, ws3)).includes('OUTSIDE'), false)
    assert.equal(await readFile(secret, 'utf8'), 'OUTSIDE SECRET')
    await rejectsCode(() => listDocuments(home, ws3), 'unsafe-path')

    // A hand-edited grant on a non-text document is never used.
    const ws4 = 'closed-pdf'
    const idPdf = 'wd-' + 'a'.repeat(32)
    await writeRawDocument(home, ws4, idPdf, 'fake.pdf', Buffer.from('hello'), { context: true, canUseContext: true })
    const listedPdf = await listDocuments(home, ws4)
    assert.equal(listedPdf[0].context, false)
    assert.equal(listedPdf[0].canUseContext, false)
    assert.deepEqual(readDocumentContext(home, ws4), [])

    // A malformed header flag is corruption and contributes nothing.
    const ws5 = 'closed-malformed'
    const idBad = 'wd-' + 'b'.repeat(32)
    await writeRawDocument(home, ws5, idBad, 'bad.txt', Buffer.from('hello'), { context: 'yes', canUseContext: true })
    assert.deepEqual(readDocumentContext(home, ws5), [])
    await rejectsCode(() => listDocuments(home, ws5), 'corrupt')
    await rejectsCode(() => readDocument(home, ws5, idBad), 'corrupt')

    // Bare context:true without persisted eligibility (stale/hand-edited) is ignored.
    const ws6 = 'closed-stale'
    const idStale = 'wd-' + 'c'.repeat(32)
    await writeRawDocument(home, ws6, idStale, 'stale.txt', Buffer.from('should not be used'), { context: true })
    assert.deepEqual(readDocumentContext(home, ws6), [])

    // Missing home/workspace are safe empty results; invalid arguments throw synchronously.
    assert.deepEqual(readDocumentContext(join(root, 'missing-home'), 'w'), [])
    assert.deepEqual(readDocumentContext(home, 'missing-space'), [])
    assert.throws(() => readDocumentContext('relative/home', 'w'), (error) => error instanceof WorkspaceDocumentsError && error.code === 'invalid-home')
    assert.throws(() => readDocumentContext(home, '../escape'), (error) => error instanceof WorkspaceDocumentsError && error.code === 'invalid-workspace')
    const homeSym = join(root, 'home-sym')
    await mkdir(homeSym)
    const outside = join(root, 'outside')
    await mkdir(outside)
    await symlink(outside, join(homeSym, 'kybernos'), 'dir')
    assert.throws(() => readDocumentContext(homeSym, 'w'), (error) => error instanceof WorkspaceDocumentsError && error.code === 'unsafe-path')
    assert.deepEqual(await readdir(outside), [])
  })
})
