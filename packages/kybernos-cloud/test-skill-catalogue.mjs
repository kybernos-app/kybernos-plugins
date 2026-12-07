#!/usr/bin/env node
// The Kybernos skill catalogue, server half (skill-catalogue.mjs): the list and the fetch speak the server's contract and refuse what is not it,
// and the revocation sweep hands the revoked hashes to kybernos-skills' seam. No network: the server is a function.
// Usage: node packages/kybernos-cloud/test-skill-catalogue.mjs   (exit 0 = all pass)
import assert from 'node:assert/strict'
import { asCatalogueSkill, catalogueFailure, createSkillCatalogue, CATALOGUE_SEAM } from './skill-catalogue.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const H = 'a'.repeat(64)
const V = '11111111-2222-4333-8444-555555555555'
const S = '66666666-7777-4888-9999-000000000000'
const entry = { skill_id: S, version_id: V, name: 'pdf-tidy', description: 'Tidies PDFs', source: 'acme/skills', path: 'skills/pdf-tidy', commit: 'abc', tree_hash: 't', content_hash: H, capability_class: 'instruction_only', license: 'MIT', published_at: '2026-12-01T00:00:00Z', last_analyzed_at: null, upstream_updated_at: '2026-11-30T00:00:00Z' }

const made = (server, state = { token: 'tok' }, seam) => {
  const calls = []
  const cat = createSkillCatalogue({
    apiCall: async (path, options) => { calls.push({ path, options }); return server(path, options) },
    readState: () => state,
    isConnected: (s) => s !== null && typeof s.token === 'string',
    seam: () => seam
  })
  return { cat, calls }
}
const req = (q = '') => ({ url: '/kybernos-cloud/skill-catalogue' + q })

{
  assert.equal(asCatalogueSkill(entry).name, 'pdf-tidy')
  assert.equal(asCatalogueSkill(entry).contentHash, H)
  assert.equal(asCatalogueSkill({ ...entry, content_hash: 'x' }), null)
  assert.equal(asCatalogueSkill({ ...entry, version_id: 'nope' }), null)
  assert.equal(asCatalogueSkill({ ...entry, name: '' }), null)
  assert.equal(asCatalogueSkill({ ...entry, version_id: undefined, skill_version_id: V }).versionId, V, 'the install answer names it skill_version_id')
  ok('a published skill keeps its ids, hash and texts; one without a real version id, hash or name is dropped')
  assert.deepEqual([catalogueFailure(200), catalogueFailure(401).error, catalogueFailure(0).error, catalogueFailure(404).error, catalogueFailure(404, 'install').error, catalogueFailure(409).error, catalogueFailure(500).error],
    [null, 'reconnect_required', 'network', 'not_on_this_server', 'skill_not_found', 'version_mismatch', 'server_error'])
  ok('the server\'s answers become codes the page words (404 on the list = a server without the catalogue)')
}

{
  const { cat, calls } = made(async () => ({ status: 200, body: { skills: [entry, { junk: true }] } }))
  const r = await cat.listRoute(req('?q=pdf%20tidy&limit=500'))
  assert.equal(r.ok, true)
  assert.deepEqual(r.skills.map((s) => s.name), ['pdf-tidy'])
  assert.equal(calls[0].path, '/v1/skill-catalogue?limit=100&offset=0&q=pdf%20tidy')
  assert.equal(calls[0].options.token, 'tok')
  const off = await made(async () => ({ status: 200, body: {} }), null).cat.listRoute(req())
  assert.deepEqual([off.ok, off.connected], [false, false])
  assert.equal((await made(async () => ({ status: 200, body: { nope: 1 } })).cat.listRoute(req())).error, 'invalid_response')
  ok('the list asks the server with the account token (limit capped at 100), keeps only real entries, and says when the person is signed out')
}

{
  const files = [{ path: 'SKILL.md', content: '---\nname: pdf-tidy\n---\n' }, { path: 7, content: 'x' }]
  const { cat, calls } = made(async () => ({ status: 200, body: { ...entry, version_id: undefined, skill_version_id: V, files } }))
  const r = await cat.fetchRoute({}, { versionId: V, contentHash: H })
  assert.equal(r.ok, true)
  assert.deepEqual(r.skill.files, [files[0]])
  assert.deepEqual(calls[0].options.body, { skill_version_id: V, content_hash: H })
  assert.equal(calls[0].options.method, 'POST')
  assert.equal((await cat.fetchRoute({}, { versionId: 'x', contentHash: H })).error, 'bad_request')
  const other = made(async () => ({ status: 200, body: { ...entry, content_hash: 'b'.repeat(64), files } }))
  assert.equal((await other.cat.fetchRoute({}, { versionId: V, contentHash: H })).error, 'invalid_response', 'files of another version are never handed over')
  assert.equal((await made(async () => ({ status: 409, body: {} })).cat.fetchRoute({}, { versionId: V, contentHash: H })).error, 'version_mismatch')
  ok('the fetch sends the version and hash, hands over only the files of that very hash, and refuses a malformed ask before any call')
}

{
  let got = null
  const seam = { applyRevocations: (h) => { got = h; return { ok: true, disabled: [{ name: 'pdf-tidy' }] } } }
  const { cat, calls } = made(async () => ({ status: 200, body: { revocations: [{ content_hash: H, revoked_at: 'x' }, { content_hash: 'bad' }] } }), null, seam)
  const r = await cat.sweep()
  assert.deepEqual([r.ran, r.revoked, r.disabled.length], [true, 1, 1])
  assert.deepEqual(got, [H])
  assert.equal(calls[0].options.token, undefined, 'the revocation list is read without the account token (it is public)')
  assert.equal((await made(async () => ({ status: 200, body: {} })).cat.sweep()).why, 'no_skills_bundle')
  assert.equal((await made(async () => ({ status: 500, body: null }), null, seam).cat.sweep()).ran, false)
  assert.equal((await made(async () => { throw new Error('boom') }, null, seam).cat.sweep()).ran, false, 'a sweep never throws')
  assert.equal(CATALOGUE_SEAM, Symbol.for('kybernos.skill-catalogue'))
  ok('the sweep reads the public revocation list, signed in or not, and hands the hashes to kybernos-skills; without that bundle it does nothing')
}
console.log(pass + ' verifications OK')
