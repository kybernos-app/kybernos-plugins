// Sharing with Kybernos (lot 8, design 2): the pure half of the cloud host's /kybernos-cloud/sharing* routes.
// The server checks every share for prompt injection first (fixed rules, then the owner's judge model) and answers a check:
// `clean`, `doubtful` (a person reads the quoted passage), `refused` (not saved) or `unchecked` (no model, or it failed).
// What reaches the page is only what is here: one word per refusal, the check with its quotes clipped, never the server's text.

export const SHARE_KINDS = Object.freeze(['skill', 'automation', 'team'])
export const SHARE_VERDICTS = Object.freeze(['clean', 'doubtful', 'refused', 'unchecked'])
const SEVERITIES = ['low', 'medium', 'high', 'critical']
const MAX_FINDINGS = 12
const QUOTE_MAX = 400

const code = (body) => (body !== null && body !== undefined && typeof body === 'object' && typeof body.error === 'string' ? body.error : '')
const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '')
const num = (v) => (Number.isFinite(v) ? v : 0)
const isUuid = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
export const isShareId = isUuid

/** The server's check → what the page shows, or null when there is none (a share from before the check, or a member who is not its proposer). */
export const asShareCheck = (c) => {
  if (c === null || c === undefined || typeof c !== 'object') return null
  const verdict = SHARE_VERDICTS.indexOf(c.verdict) >= 0 ? c.verdict : 'unchecked'
  const findings = (Array.isArray(c.findings) ? c.findings : [])
    .filter((f) => f !== null && typeof f === 'object' && typeof f.quote === 'string' && f.quote !== '')
    .slice(0, MAX_FINDINGS)
    .map((f) => ({
      by: f.by === 'model' ? 'model' : 'rule',
      category: str(f.category, 40),
      severity: SEVERITIES.indexOf(f.severity) >= 0 ? f.severity : 'medium',
      file: str(f.file, 200),
      quote: str(f.quote, QUOTE_MAX),
      why: str(f.why, QUOTE_MAX),
    }))
  return {
    verdict,
    findings,
    model: typeof c.model === 'string' && c.model !== '' ? c.model.slice(0, 120) : null,
    reason: typeof c.reason === 'string' && c.reason !== '' ? c.reason.slice(0, 80) : null,
  }
}

/** What a failed call to /v1/sharing* means, or null for a success: `{ error, ...details }`, one word the page translates. */
export const sharingFailure = (status, body) => {
  const c = code(body)
  if (status >= 200 && status < 300) return null
  if (status === 0) return { error: 'network' }
  if (status === 401) return { error: 'reconnect_required' }
  if (status === 403) return { error: 'forbidden' }
  if (status === 404) return { error: c === 'not_found' ? 'share_not_found' : 'not_on_this_server' }
  if (status === 409) return { error: c === 'duplicate' ? 'duplicate' : c === 'not_pending' ? 'not_pending' : 'conflict' }
  if (status === 429) return { error: c === 'too_many_shares' ? 'too_many_shares' : 'rate_limited' }
  if (status === 400) {
    if (c === 'share_refused') return { error: 'share_refused', check: asShareCheck(body.check) }
    if (c === 'scan_rejected') return { error: 'scan_rejected', file: str(body.file) || undefined }
    if (c === 'invalid_share') return { error: 'invalid_share', reason: str(body.reason, 40) || undefined, file: str(body.file) || undefined }
    return { error: 'bad_request' }
  }
  return { error: 'refused_' + String(status) }
}

/** One of the person's shares. */
export const asSubmission = (r) => ({
  id: str(r.id, 36),
  kind: SHARE_KINDS.indexOf(r.kind) >= 0 ? r.kind : 'skill',
  name: str(r.name, 80),
  description: str(r.description, 500),
  status: ['pending', 'accepted', 'rejected', 'withdrawn'].indexOf(r.status) >= 0 ? r.status : 'pending',
  check: asShareCheck(r.check),
  filesCount: num(r.files_count),
  reviewNote: typeof r.review_note === 'string' ? r.review_note.slice(0, 500) : null,
  reviewedAt: typeof r.reviewed_at === 'string' ? r.reviewed_at : null,
  rewardUsd: typeof r.reward_usd === 'string' ? r.reward_usd : null,
  installs: num(r.installs),
  createdAt: typeof r.created_at === 'string' ? r.created_at : null,
})

/** The person's shares and standing as an author (the « Creator » badge). */
export const asSharingPage = (b) => {
  const body = b !== null && typeof b === 'object' ? b : {}
  return {
    submissions: (Array.isArray(body.submissions) ? body.submissions : []).filter((r) => r !== null && typeof r === 'object').map(asSubmission),
    creator: body.creator === true,
    accepted: num(body.accepted),
    pending: num(body.pending),
    installs: num(body.installs),
    rewardUsd: typeof body.reward_usd === 'string' ? body.reward_usd : '0.00',
  }
}

/** An item of the community catalogue (accepted by the platform owner). */
export const asCommunityItem = (r) => {
  const files = Array.isArray(r.files)
    ? r.files.filter((f) => f !== null && typeof f === 'object').map((f) => ({ path: String(f.path), content: String(f.content) }))
    : undefined
  return {
    id: str(r.id, 36),
    kind: SHARE_KINDS.indexOf(r.kind) >= 0 ? r.kind : 'skill',
    name: str(r.name, 80),
    description: str(r.description, 500),
    authorName: typeof r.author_name === 'string' ? r.author_name.slice(0, 120) : null,
    authorCreator: r.author_creator === true,
    installs: num(r.installs),
    filesCount: Number.isFinite(r.files_count) ? r.files_count : (files === undefined ? 0 : files.length),
    files,
  }
}

/**
 * What a share sends, checked here before any call (the server checks again): a kind, a name, a description, text files.
 * Returns `{ ok: true, value }` or `{ ok: false, error: 'bad_request' }`.
 */
export const shareBody = (b) => {
  const x = b !== null && typeof b === 'object' ? b : {}
  if (SHARE_KINDS.indexOf(x.kind) < 0) return { ok: false, error: 'bad_request' }
  if (typeof x.name !== 'string' || x.name.trim() === '' || x.name.length > 80) return { ok: false, error: 'bad_request' }
  const description = typeof x.description === 'string' ? x.description.slice(0, 500) : ''
  if (!Array.isArray(x.files) || x.files.length === 0 || x.files.length > 50) return { ok: false, error: 'bad_request' }
  const files = []
  for (const f of x.files) {
    if (f === null || typeof f !== 'object' || typeof f.path !== 'string' || typeof f.content !== 'string') return { ok: false, error: 'bad_request' }
    files.push({ path: f.path, content: f.content })
  }
  return { ok: true, value: { kind: x.kind, name: x.name.trim(), description, files } }
}

/** An automation as the files a share carries: its definition and its prompt, as the server's team check reads them. */
export const automationShareFiles = (a) => {
  const def = {
    name: str(a.name, 80),
    description: str(a.description, 500),
    schedule: a.schedule !== null && typeof a.schedule === 'object' ? a.schedule : null,
    needs: Array.isArray(a.needs) ? a.needs.filter((n) => typeof n === 'string') : [],
  }
  return [
    { path: 'automation.json', content: JSON.stringify(def, null, 2) + '\n' },
    { path: 'prompt.md', content: typeof a.prompt === 'string' ? a.prompt : '' },
  ]
}
