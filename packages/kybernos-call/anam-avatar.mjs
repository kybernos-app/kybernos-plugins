// kybernos-call: Anam custom photo avatar adapter (zero external npm deps).
//
// Responsibilities:
//   - Validate a user-provided portrait photo before upload (square / near-square,
//     >= 1152x1152 px, JPEG/PNG, size cap, and explicit userConsentConfirmed === true).
//   - Create and delete custom photo avatars via the Anam API with injectable fetchImpl.
//   - Resolve the effective avatar for a call, falling back cleanly to voice-only ('none')
//     when budget is low or when no avatarId / API key is configured.

export const ANAM_API_BASE = 'https://api.anam.ai/v1'
export const MIN_PHOTO_DIMENSION = 1152
export const MAX_ASPECT_RATIO = 1.1
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024 // 10 MB

const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png'])
const SAFE_ID_RE = /^[A-Za-z0-9._-]{1,128}$/
const CONTROL_RE = /[\u0000-\u001f\u007f]/g

const normalizeMime = (mimeType) => {
  if (typeof mimeType !== 'string') return ''
  const raw = mimeType.split(';')[0].trim().toLowerCase()
  return raw === 'image/jpg' ? 'image/jpeg' : raw
}

const safeErrorText = (err, apiKey) => {
  let msg = err && typeof err.message === 'string' ? err.message : String(err ?? 'unknown error')
  if (typeof apiKey === 'string' && apiKey.length > 0) msg = msg.split(apiKey).join('[redacted]')
  return msg.slice(0, 200)
}

const byteLengthOf = (bytes) => {
  if (typeof bytes === 'number') return bytes
  if (bytes instanceof Uint8Array) return bytes.byteLength
  if (Buffer.isBuffer(bytes)) return bytes.length
  return NaN
}

/**
 * Validates photo metadata and explicit identity consent before creating a custom photo avatar.
 * Returns `{ ok: true }` or `{ ok: false, errors: string[] }`.
 */
export function validateAvatarPhoto (input) {
  const errors = []
  if (input === null || input === undefined || typeof input !== 'object') {
    return { ok: false, errors: ['photo metadata object is required'] }
  }
  const { width, height, mimeType, bytes, userConsentConfirmed } = input

  if (userConsentConfirmed !== true) {
    errors.push('explicit user consent is required (userConsentConfirmed must be true)')
  }

  const mime = normalizeMime(mimeType)
  if (!ALLOWED_MIME.has(mime)) {
    errors.push('unsupported MIME type: expected image/jpeg or image/png')
  }

  const size = byteLengthOf(bytes)
  if (!Number.isFinite(size) || size <= 0) {
    errors.push('photo bytes must be non-empty')
  } else if (size > MAX_PHOTO_BYTES) {
    errors.push(`photo exceeds size cap of ${MAX_PHOTO_BYTES} bytes`)
  }

  const w = Number(width)
  const h = Number(height)
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    errors.push('photo width and height must be positive numbers')
  } else {
    if (w < MIN_PHOTO_DIMENSION || h < MIN_PHOTO_DIMENSION) {
      errors.push(`photo must be at least ${MIN_PHOTO_DIMENSION}x${MIN_PHOTO_DIMENSION} px`)
    }
    const ratio = Math.max(w, h) / Math.min(w, h)
    if (ratio > MAX_ASPECT_RATIO) {
      errors.push(`photo must be square or near-square (aspect ratio <= ${MAX_ASPECT_RATIO})`)
    }
  }

  return errors.length === 0 ? { ok: true } : { ok: false, errors }
}

/**
 * Creates a custom photo avatar on Anam.
 * Requires explicit `userConsentConfirmed === true`, a valid `apiKey`, and JPEG/PNG photo bytes.
 * Returns `{ ok: true, avatarId, provider: 'anam' }` on success or `{ ok: false, error, status? }`.
 */
export async function createPhotoAvatar ({
  apiKey,
  name,
  photoBuffer,
  mimeType,
  width,
  height,
  userConsentConfirmed,
  fetchImpl = (...args) => globalThis.fetch(...args),
  apiBase = ANAM_API_BASE
} = {}) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : ''
  if (key.length === 0) return { ok: false, error: 'ANAM_API_KEY is required' }
  if (userConsentConfirmed !== true) {
    return { ok: false, error: 'explicit user consent is required (userConsentConfirmed must be true)' }
  }

  const mime = normalizeMime(mimeType)
  if (!ALLOWED_MIME.has(mime)) {
    return { ok: false, error: 'unsupported MIME type: expected image/jpeg or image/png' }
  }

  const bytes = Buffer.isBuffer(photoBuffer)
    ? photoBuffer
    : (photoBuffer instanceof Uint8Array ? Buffer.from(photoBuffer) : null)
  if (bytes === null || bytes.length === 0) {
    return { ok: false, error: 'photoBuffer must be a non-empty Buffer or Uint8Array' }
  }
  if (bytes.length > MAX_PHOTO_BYTES) {
    return { ok: false, error: `photo exceeds size cap of ${MAX_PHOTO_BYTES} bytes` }
  }

  if (width !== undefined || height !== undefined) {
    const check = validateAvatarPhoto({ width, height, mimeType: mime, bytes: bytes.length, userConsentConfirmed })
    if (!check.ok) return { ok: false, error: check.errors.join('; '), errors: check.errors }
  }

  const cleanName = (typeof name === 'string' && name.trim().length > 0 ? name.trim() : 'Custom Avatar')
    .replace(CONTROL_RE, ' ')
    .slice(0, 80)
  const ext = mime === 'image/png' ? 'png' : 'jpg'
  const form = new FormData()
  form.append('displayName', cleanName)
  form.append('avatarImage', new Blob([bytes], { type: mime }), `avatar.${ext}`)

  try {
    const res = await fetchImpl(`${String(apiBase).replace(/\/+$/, '')}/avatars`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}` },
      body: form,
      signal: AbortSignal.timeout(30000)
    })
    const raw = await res.text()
    let data = null
    try { data = raw ? JSON.parse(raw) : null } catch (e) { data = null }
    if (res.status < 200 || res.status >= 300) {
      const detail = data && typeof data.message === 'string' ? data.message : (raw || `HTTP ${res.status}`)
      return { ok: false, status: res.status, error: safeErrorText(detail, key) }
    }
    const avatarId = data && typeof data === 'object'
      ? (data.id ?? data.avatarId ?? data.avatar_id ?? null)
      : null
    if (typeof avatarId !== 'string' || !SAFE_ID_RE.test(avatarId)) {
      return { ok: false, status: res.status, error: 'Anam API did not return a valid avatarId' }
    }
    return { ok: true, avatarId, provider: 'anam' }
  } catch (err) {
    return { ok: false, error: safeErrorText(err, key) }
  }
}

/**
 * Deletes a custom photo avatar on Anam in one action.
 * Returns `{ ok: true, deleted: true, avatarId, provider: 'anam' }` on success or `{ ok: false, error, status? }`.
 */
export async function deletePhotoAvatar ({
  apiKey,
  avatarId,
  fetchImpl = (...args) => globalThis.fetch(...args),
  apiBase = ANAM_API_BASE
} = {}) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : ''
  if (key.length === 0) return { ok: false, error: 'ANAM_API_KEY is required' }

  const id = typeof avatarId === 'string' ? avatarId.trim() : ''
  if (!SAFE_ID_RE.test(id)) return { ok: false, error: 'invalid avatarId' }

  try {
    const res = await fetchImpl(`${String(apiBase).replace(/\/+$/, '')}/avatars/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15000)
    })
    if (res.status >= 200 && res.status < 300) {
      return { ok: true, deleted: true, avatarId: id, provider: 'anam' }
    }
    const raw = await res.text()
    let data = null
    try { data = raw ? JSON.parse(raw) : null } catch (e) { data = null }
    const detail = data && typeof data.message === 'string' ? data.message : (raw || `HTTP ${res.status}`)
    return { ok: false, status: res.status, error: safeErrorText(detail, key) }
  } catch (err) {
    return { ok: false, error: safeErrorText(err, key) }
  }
}

/**
 * Resolves the avatar provider and avatarId for a call.
 * Always falls back cleanly to voice-only (`provider: 'none'`, `mode: 'voice'`) when:
 *   - `budgetLow === true`
 *   - `preferredProvider` is `'none'` or unsupported
 *   - no `avatarId` or provider API key is configured.
 */
export function resolveCallAvatar ({
  preferredProvider = 'none',
  avatarId = null,
  apiKey,
  hasKey,
  budgetLow = false,
  env = null
} = {}) {
  const fallback = (reason) => ({ provider: 'none', avatarId: null, mode: 'voice', reason })

  if (budgetLow === true) return fallback('budget-low')

  const provider = typeof preferredProvider === 'string' ? preferredProvider.trim().toLowerCase() : 'none'
  if (provider === '' || provider === 'none') return fallback('voice-only')
  if (provider !== 'anam' && provider !== 'liveavatar') return fallback('unsupported-provider')

  const envMap = env !== null && typeof env === 'object' ? env : {}
  const keyEnv = provider === 'anam' ? envMap.ANAM_API_KEY : envMap.LIVEAVATAR_API_KEY
  const idEnv = provider === 'anam' ? envMap.ANAM_AVATAR_ID : envMap.LIVEAVATAR_AVATAR_ID

  const keyReady = apiKey !== undefined
    ? (typeof apiKey === 'string' && apiKey.trim().length > 0)
    : (hasKey !== undefined ? hasKey === true : (typeof keyEnv === 'string' && keyEnv.trim().length > 0))
  if (!keyReady) return fallback('no-key')

  const resolvedId = typeof avatarId === 'string' && avatarId.trim().length > 0
    ? avatarId.trim()
    : (typeof idEnv === 'string' ? idEnv.trim() : '')
  if (!SAFE_ID_RE.test(resolvedId)) return fallback('no-avatar')

  return { provider, avatarId: resolvedId, mode: 'video', reason: 'configured' }
}
