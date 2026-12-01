// kybernos-call: Anam custom photo avatar adapter (zero external npm deps).
//
// Written from the public documentation (docs/api-reference/avatars/create-avatar.md and delete-avatar.md on anam.ai) and tested
// against a fake fetch only: it has NEVER run against the real service, so providers.mjs keeps Anam unavailable.
//
// Responsibilities:
//   - Validate a user-provided portrait photo before upload (explicit userConsentConfirmed === true, JPEG/PNG read from its
//     bytes, at most 4.5 MB as documented, and square or near-square at 1152 px or more, which is our own rule).
//   - Create and delete custom photo avatars via the Anam API with injectable fetchImpl.
//   - Resolve the effective avatar for a call, falling back cleanly to voice-only ('none')
//     when budget is low or when no avatarId / API key is configured.

export const ANAM_API_BASE = 'https://api.anam.ai/v1'
export const MIN_PHOTO_DIMENSION = 1152
export const MAX_ASPECT_RATIO = 1.1
export const MAX_PHOTO_BYTES = 4_500_000 // "4.5 MB" in the documentation, read the strict way
const NAME_LENGTH = { min: 3, max: 50 } // displayName, as documented
const DEFAULT_NAME = 'Custom Avatar'

const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png'])
const SAFE_ID_RE = /^(?!\.+$)[A-Za-z0-9._-]{1,128}$/ // never dots only: an id ends up in a URL path
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i // what the avatar endpoints give and take
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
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

/** The type and pixel size of a JPEG or PNG, read from its bytes; `null` for anything else. */
export function readImage (bytes) {
  if (!(bytes instanceof Uint8Array)) return null
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const sized = (mimeType, width, height) => (width > 0 && height > 0 ? { mimeType, width, height } : null)
  if (b.length >= 24 && b.subarray(0, 8).equals(PNG_SIGNATURE) && b.toString('latin1', 12, 16) === 'IHDR') return sized('image/png', b.readUInt32BE(16), b.readUInt32BE(20))
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null
  // A JPEG is a chain of segments; the size is in the frame header (SOF0 to SOF15, DHT, JPG and DAC aside).
  let i = 2
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null
    const marker = b[i + 1]
    if (marker === 0xff) { i += 1; continue } // a fill byte
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue } // markers without a length
    if (marker === 0xd9 || marker === 0xda) return null // the picture data starts before any frame header
    const length = b.readUInt16BE(i + 2)
    if (length < 2) return null
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return i + 9 <= b.length ? sized('image/jpeg', b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)) : null
    }
    i += 2 + length
  }
  return null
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
 * Requires explicit `userConsentConfirmed === true`, a valid `apiKey`, and a JPEG/PNG photo that passes `validateAvatarPhoto`
 * with the size read from its bytes. `name` is the displayName (3 to 50 characters; a default when none is given).
 * Returns `{ ok: true, avatarId, provider: 'anam' }` on success or `{ ok: false, error, status? }`.
 */
export async function createPhotoAvatar ({
  apiKey,
  name,
  photoBuffer,
  mimeType,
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
  const image = readImage(bytes)
  if (image === null) return { ok: false, error: 'photoBuffer is not a JPEG or PNG image' }
  if (image.mimeType !== mime) return { ok: false, error: `the photo is ${image.mimeType}, not the declared ${mime}` }
  const check = validateAvatarPhoto({ width: image.width, height: image.height, mimeType: mime, bytes: bytes.length, userConsentConfirmed })
  if (!check.ok) return { ok: false, error: check.errors.join('; '), errors: check.errors }

  const displayName = (typeof name === 'string' ? name.replace(CONTROL_RE, ' ').trim() : '') || DEFAULT_NAME
  const nameLength = [...displayName].length
  if (nameLength < NAME_LENGTH.min || nameLength > NAME_LENGTH.max) {
    return { ok: false, error: `the avatar name must be ${NAME_LENGTH.min} to ${NAME_LENGTH.max} characters` }
  }
  const ext = mime === 'image/png' ? 'png' : 'jpg'
  const form = new FormData()
  form.append('displayName', displayName)
  form.append('imageFile', new Blob([bytes], { type: mime }), `avatar.${ext}`)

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
    const avatarId = data && typeof data === 'object' ? data.id : null
    if (typeof avatarId !== 'string' || !UUID_RE.test(avatarId)) {
      return { ok: false, status: res.status, error: 'Anam API did not return a valid avatarId' }
    }
    return { ok: true, avatarId, provider: 'anam' }
  } catch (err) {
    return { ok: false, error: safeErrorText(err, key) }
  }
}

/**
 * Deletes a custom photo avatar on Anam in one action. `hard` (the default) deletes it for good, source photo included; without
 * it Anam keeps the files. Anam refuses a hard delete (409) while a persona still uses the avatar.
 * Returns `{ ok: true, deleted: true, avatarId, provider: 'anam' }` on success or `{ ok: false, error, status? }`.
 */
export async function deletePhotoAvatar ({
  apiKey,
  avatarId,
  hard = true,
  fetchImpl = (...args) => globalThis.fetch(...args),
  apiBase = ANAM_API_BASE
} = {}) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : ''
  if (key.length === 0) return { ok: false, error: 'ANAM_API_KEY is required' }

  const id = typeof avatarId === 'string' ? avatarId.trim() : ''
  if (!UUID_RE.test(id)) return { ok: false, error: 'invalid avatarId' }

  try {
    const res = await fetchImpl(`${String(apiBase).replace(/\/+$/, '')}/avatars/${id}${hard === false ? '' : '?hard=true'}`, {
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
