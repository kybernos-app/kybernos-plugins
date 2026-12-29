import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openEvidence } from './esign/index.mjs'
import { fixturePdf } from './lib-esign-test.mjs'

// Store only: no dispatcher, delivery service or real document.
const pdf = await fixturePdf()
const replacement = await fixturePdf({ pages: 2 })
for (const mode of ['unchanged', 'identical', 'timestamp', 'replacement', 'same-size', 'truncated', 'without-approval']) {
  test(`MET-06: original integrity at send after reopen: ${mode}`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'quote-check-'))
    let store = openEvidence({ dir })
    try {
      const { id } = store.createRequest({ document: pdf, title: 'Sample quote' }).request
      assert.ok(store.addSigner(id, { name: 'Sample', email: 'sample@example.invalid' }).ok)
      const { digest: approve } = store.ownerRequest(id)
      assert.ok(approve)
      const audit = store.listAudit(id), events = store.pendingEvents(), path = store.originalPath(id)
      store.close()
      const changed = Buffer.from(pdf)
      changed[changed.length - 1] ^= 1
      if (mode === 'timestamp') utimesSync(path, 100, 100)
      if (mode === 'identical') writeFileSync(path, pdf)
      if (mode === 'replacement') writeFileSync(path, replacement)
      if (mode === 'truncated') writeFileSync(path, '')
      if (mode === 'same-size' || mode === 'without-approval') writeFileSync(path, changed)
      store = openEvidence({ dir })
      const intact = ['unchanged', 'identical', 'timestamp'].includes(mode)
      assert.equal(store.original(id).ok, intact)
      const result = store.send(id, mode === 'without-approval' ? {} : { approve })
      store.close()
      store = openEvidence({ dir })
      assert.equal(store.ownerRequests().length, 1)
      assert.equal(store.getRequest(id).status, intact ? 'sent' : 'draft')
      if (intact) {
        assert.ok(result.ok)
        assert.equal(store.pendingEvents().filter(e => e.type === 'signature.sent').length, 1)
        assert.equal(store.listAudit(id).at(-1).type, 'sent')
      } else {
        assert.equal(result.code, 'evidence')
        assert.ok(!('tokens' in result))
        assert.deepEqual(store.listAudit(id), audit)
        assert.deepEqual(store.pendingEvents(), events)
        const db = new DatabaseSync(store.file, { readOnly: true })
        try {
          assert.equal(db.prepare('SELECT count(*) AS n FROM signers WHERE token_sha256 IS NOT NULL OR expires_at IS NOT NULL').get().n, 0)
        } finally { db.close() }
      }
    } finally { store.close() }
  })
}
