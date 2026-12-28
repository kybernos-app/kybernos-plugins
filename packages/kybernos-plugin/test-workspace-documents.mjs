// Workspace documents store: CRUD, strict validation, 5 MiB / 100 files limits,
// private atomic storage, concurrency and symlink-escape refusals.
//   node packages/kybernos-plugin/test-workspace-documents.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  DOCUMENT_ID_PREFIX,
  MAX_DOCUMENTS,
  MAX_FILE_BYTES,
  MAX_NAME_CHARS,
  WorkspaceDocumentsError,
  addDocument,
  listDocuments,
  readDocument,
  removeDocument,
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
    assert.deepEqual(Object.keys(meta).sort(), ['at', 'ext', 'id', 'name', 'size'])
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
        assert.deepEqual(Object.keys(meta).sort(), ['at', 'ext', 'id', 'name', 'size'])
        assert.equal(meta.ext, 'txt')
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
