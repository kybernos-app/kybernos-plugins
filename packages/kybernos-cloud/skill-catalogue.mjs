// The Kybernos skill catalogue, the server half (kybernos-server src/modules/skill-catalogue): the skills the server found, had analysed and published.
// This bundle holds the account token, so it lists the catalogue and fetches a version's files; kybernos-skills writes them (it owns the skills folders)
// and the Skills page carries the files from one to the other, as for Team skills. The revocation list is public on the server and read here on a
// timer, page open or not, then handed to kybernos-skills through its seam (Symbol.for('kybernos.skill-catalogue')): a bundle never imports another.
//
//   GET  /kybernos-cloud/skill-catalogue?q=&limit=&offset=   → { ok, connected, skills[] }            (GET  /v1/skill-catalogue)
//   POST /kybernos-cloud/skill-catalogue/fetch {versionId, contentHash} → { ok, skill: { …, files } } (POST /v1/skill-catalogue/install)
//   revocations, every 6 hours (first after 2 minutes)                                                (GET  /v1/skill-catalogue/revocations)

export const CATALOGUE_SEAM = Symbol.for('kybernos.skill-catalogue')
export const CATALOGUE_TUNING = Object.freeze({ firstMs: 2 * 60 * 1000, tickMs: 6 * 60 * 60 * 1000 })
const HASH_RE = /^[0-9a-f]{64}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')
const strOrNull = (v, max) => (typeof v === 'string' ? v.slice(0, max) : null)

/** What the server said, as a code the page words: null when it was a success. `install` changes what a 404 means. */
export const catalogueFailure = (status, kind = 'list') => {
  if (status >= 200 && status < 300) return null
  if (status === 401) return { error: 'reconnect_required' }
  if (status === 0) return { error: 'network' }
  if (status === 404) return { error: kind === 'install' ? 'skill_not_found' : 'not_on_this_server' }
  if (status === 409) return { error: 'version_mismatch' }
  if (status === 429) return { error: 'rate_limited' }
  if (status === 403) return { error: 'forbidden' }
  return { error: 'server_error', http: status }
}

/** One published skill as the page reads it, or null when the server's entry is not one. */
export const asCatalogueSkill = (raw) => {
  if (raw === null || typeof raw !== 'object') return null
  const versionId = raw.version_id ?? raw.skill_version_id
  if (!UUID_RE.test(String(versionId)) || !HASH_RE.test(String(raw.content_hash)) || typeof raw.name !== 'string' || raw.name === '') return null
  return {
    skillId: UUID_RE.test(String(raw.skill_id)) ? raw.skill_id : null,
    versionId,
    name: str(raw.name, 64),
    description: str(raw.description, 1024),
    source: str(raw.source, 200),
    path: str(raw.path, 300),
    commit: str(raw.commit, 64),
    contentHash: raw.content_hash,
    license: strOrNull(raw.license, 100),
    publishedAt: strOrNull(raw.published_at, 40),
    lastAnalyzedAt: strOrNull(raw.last_analyzed_at, 40),
    upstreamUpdatedAt: strOrNull(raw.upstream_updated_at, 40)
  }
}

const intParam = (v, dflt, min, max) => { const n = Number.parseInt(String(v), 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt }

/**
 * `deps`: { apiCall(path, options) → { status, body }, readState(), isConnected(state), seam() → the kybernos-skills seam or undefined, log(m) }.
 */
export function createSkillCatalogue (deps) {
  const listRoute = async (req) => {
    const state = deps.readState()
    if (deps.isConnected(state) !== true) return { ok: false, connected: false, error: 'not_connected' }
    let params
    try { params = new URL(req.url, 'http://localhost').searchParams } catch (e) { params = new URLSearchParams('') }
    const q = String(params.get('q') ?? '').trim().slice(0, 100)
    const query = 'limit=' + intParam(params.get('limit'), 100, 1, 100) + '&offset=' + intParam(params.get('offset'), 0, 0, 100000) + (q === '' ? '' : '&q=' + encodeURIComponent(q))
    const res = await deps.apiCall('/v1/skill-catalogue?' + query, { token: state.token })
    const failure = catalogueFailure(res.status)
    if (failure !== null) return { ok: false, connected: true, ...failure }
    if (res.body === null || typeof res.body !== 'object' || !Array.isArray(res.body.skills)) return { ok: false, connected: true, error: 'invalid_response' }
    return { ok: true, connected: true, skills: res.body.skills.map(asCatalogueSkill).filter((s) => s !== null) }
  }

  const fetchRoute = async (req, body) => {
    const state = deps.readState()
    if (deps.isConnected(state) !== true) return { ok: false, connected: false, error: 'not_connected' }
    const b = body !== null && typeof body === 'object' ? body : {}
    if (!UUID_RE.test(String(b.versionId)) || !HASH_RE.test(String(b.contentHash))) return { ok: false, error: 'bad_request' }
    const res = await deps.apiCall('/v1/skill-catalogue/install', { method: 'POST', token: state.token, body: { skill_version_id: b.versionId, content_hash: b.contentHash } })
    const failure = catalogueFailure(res.status, 'install')
    if (failure !== null) return { ok: false, ...failure }
    const skill = asCatalogueSkill(res.body)
    const files = res.body !== null && typeof res.body === 'object' && Array.isArray(res.body.files)
      ? res.body.files.filter((f) => f !== null && typeof f === 'object' && typeof f.path === 'string' && typeof f.content === 'string').map((f) => ({ path: f.path, content: f.content }))
      : null
    if (skill === null || files === null || files.length === 0 || skill.contentHash !== b.contentHash) return { ok: false, error: 'invalid_response' }
    return { ok: true, skill: { ...skill, files } }
  }

  /** Reads the public revocation list and hands it to kybernos-skills. `{ ran, disabled? , why? }`; never throws. */
  const sweep = async () => {
    try {
      const seam = deps.seam()
      if (seam === undefined || seam === null || typeof seam.applyRevocations !== 'function') return { ran: false, why: 'no_skills_bundle' }
      const res = await deps.apiCall('/v1/skill-catalogue/revocations', {})
      if (res.status !== 200 || res.body === null || typeof res.body !== 'object' || !Array.isArray(res.body.revocations)) return { ran: false, why: 'server', http: res.status }
      const hashes = res.body.revocations.map((r) => (r !== null && typeof r === 'object' ? r.content_hash : null)).filter((h) => HASH_RE.test(String(h)))
      const done = await seam.applyRevocations(hashes)
      const disabled = done !== null && typeof done === 'object' && Array.isArray(done.disabled) ? done.disabled : []
      if (disabled.length > 0 && typeof deps.log === 'function') deps.log('skill catalogue: switched off ' + disabled.length + ' revoked skill(s): ' + disabled.map((d) => d.name).join(', '))
      return { ran: true, revoked: hashes.length, disabled }
    } catch (e) { return { ran: false, why: 'error' } }
  }

  return { listRoute, fetchRoute, sweep }
}
