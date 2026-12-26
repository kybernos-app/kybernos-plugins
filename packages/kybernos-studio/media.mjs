// Local media storage for Studio projects. Blob bytes and project metadata stay
// on this computer, inside the already-scoped workspace directory. Nothing here
// decodes media, calls a network service, or trusts a client-supplied path.
import { createHash, randomBytes } from 'node:crypto'
import {
  constants, copyFileSync, createWriteStream, closeSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync,
  readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync
} from 'node:fs'
import { join, resolve, sep } from 'node:path'

export const MEDIA_MAX_FILE = 512 * 1024 * 1024
export const MEDIA_QUOTA = 2 * 1024 * 1024 * 1024

export const PREFIX_MAX = 8192
const PROJECT = /^st_[0-9a-f]{32}$/
const ITEM = /^me_[0-9a-f]{32}$/
const SHA = /^[0-9a-f]{64}$/
const TMP = /^[0-9a-f]{32}\.part$/
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const KINDS = {
  video: new Set(['video/mp4', 'video/webm', 'video/quicktime']),
  audio: new Set(['audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/ogg']),
  image: new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
}
const VIDEO_BRANDS = new Set([
  'isom', 'iso2', 'iso3', 'iso4', 'iso5', 'iso6', 'avc1', 'mp41', 'mp42',
  'mp71', 'M4V ', 'M4VH', 'M4VP', 'dash', 'msdh', 'msix', 'f4v '
])
const AUDIO_BRANDS = new Set(['M4A ', 'M4B ', 'M4P '])
const MOV_BRAND = 'qt  '

const fail = (code) => { throw Object.assign(new Error(code), { code }) }
const plain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype

/** Validates an already decoded display name; it is never used in a path. */
export function validMediaName (name) {
  if (typeof name !== 'string' || name.length === 0 || name.length > 255) fail('invalid_name')
  if (name.trim() !== name) fail('invalid_name')
  if (/[\u0000-\u001f\u007f-\u009f/\\]/.test(name)) fail('invalid_name')
  if (name === '.' || name === '..') fail('invalid_name')
  return name
}

/** Decodes the ASCII X-Studio-Name header, then validates the resulting name. */
export function parseMediaName (header) {
  if (typeof header !== 'string' || header.length === 0 || header.length > 2048) fail('invalid_name')
  let decoded
  try { decoded = decodeURIComponent(header) } catch { fail('invalid_name') }
  return validMediaName(decoded)
}

/** Removes a server-created upload temporary, never an arbitrary path. */
export function discardTempFile (tempPath) {
  if (typeof tempPath !== 'string' || !TMP.test(tempPath.split(/[\\/]/).pop() || '')) return
  try { rmSync(tempPath, { force: true }) } catch { /* already gone or still closing */ }
}

function isoBmff (buf) {
  if (buf.length < 16 || buf.toString('latin1', 4, 8) !== 'ftyp') return null
  const size = buf.readUInt32BE(0)
  if (size < 16 || size > buf.length) return null
  const major = buf.toString('latin1', 8, 12)
  const brands = [major]
  for (let at = 16; at + 4 <= size; at += 4) brands.push(buf.toString('latin1', at, at + 4))
  if (major === MOV_BRAND) return { kind: 'video', mime: 'video/quicktime' }
  if (AUDIO_BRANDS.has(major) || (VIDEO_BRANDS.has(major) && brands.some(brand => AUDIO_BRANDS.has(brand)))) {
    return { kind: 'audio', mime: 'audio/mp4' }
  }
  if (VIDEO_BRANDS.has(major)) return { kind: 'video', mime: 'video/mp4' }
  return null
}

function readVint (buf, offset, keepMarker = false) {
  if (offset < 0 || offset >= buf.length) return null
  const first = buf[offset]
  if (first === 0) return null
  let length = 1
  while (length <= 8 && (first & (0x80 >> (length - 1))) === 0) length++
  if (length > 8 || offset + length > buf.length) return null
  if (keepMarker) {
    let value = first
    for (let i = 1; i < length; i++) value = value * 256 + buf[offset + i]
    return { value, length, unknown: false }
  }
  const dataMask = 0xff >> length
  const firstData = first & dataMask
  let restAllOnes = true
  let value = firstData
  for (let i = 1; i < length; i++) {
    if (buf[offset + i] !== 0xff) restAllOnes = false
    value = value * 256 + buf[offset + i]
  }
  return { value, length, unknown: firstData === dataMask && restAllOnes }
}

function webm (buf) {
  if (buf.length < 8 || buf[0] !== 0x1a || buf[1] !== 0x45 || buf[2] !== 0xdf || buf[3] !== 0xa3) return null
  const headerSize = readVint(buf, 4)
  if (headerSize === null || headerSize.unknown) return null
  const start = 4 + headerSize.length
  const end = start + headerSize.value
  if (!Number.isSafeInteger(end) || headerSize.value > PREFIX_MAX || end > buf.length) return null
  let pos = start
  let docType = null
  while (pos < end) {
    const id = readVint(buf, pos, true)
    if (id === null || id.length > 4) return null
    const size = readVint(buf, pos + id.length)
    if (size === null || size.unknown) return null
    const dataStart = pos + id.length + size.length
    const dataEnd = dataStart + size.value
    if (!Number.isSafeInteger(dataEnd) || dataEnd > end) return null
    if (id.value === 0x4282) {
      if (size.value < 1 || size.value > 4) return null
      docType = buf.toString('latin1', dataStart, dataEnd)
    }
    pos = dataEnd
  }
  return pos === end && docType === 'webm' ? { kind: 'video', mime: 'video/webm' } : null
}

function mp3 (buf) {
  if (buf.length >= 10 && buf.toString('latin1', 0, 3) === 'ID3') {
    if (buf[3] < 2 || buf[3] > 4 || buf[4] > 4 || (buf[5] & 0x0f) !== 0) return false
    for (let i = 6; i < 10; i++) if (buf[i] & 0x80) return false
    return true
  }
  if (buf.length < 4 || buf[0] !== 0xff || (buf[1] & 0xe0) !== 0xe0) return false
  if (((buf[1] >> 3) & 3) === 1) return false // reserved version
  if (((buf[1] >> 1) & 3) === 0) return false // reserved layer
  const bitrate = (buf[2] >> 4) & 0x0f
  if (bitrate === 0 || bitrate === 0x0f) return false
  if (((buf[2] >> 2) & 3) === 3) return false // reserved sample rate
  return true
}

/** Detect an allowed media type from the first bytes and total byte count. */
export function detectMedia (prefix, totalSize) {
  if (!Buffer.isBuffer(prefix) || prefix.length === 0) return null
  if (prefix.length > 0 && prefix[0] === 0xff && prefix[1] === 0xd8 && prefix[2] === 0xff) return { kind: 'image', mime: 'image/jpeg' }
  if (prefix.length >= PNG.length && prefix.subarray(0, PNG.length).equals(PNG)) return { kind: 'image', mime: 'image/png' }
  if (prefix.length >= 6) {
    const gif = prefix.toString('latin1', 0, 6)
    if (gif === 'GIF87a' || gif === 'GIF89a') return { kind: 'image', mime: 'image/gif' }
  }
  const iso = isoBmff(prefix)
  if (iso !== null) return iso
  const ebml = webm(prefix)
  if (ebml !== null) return ebml
  if (prefix.length >= 12 && prefix.toString('latin1', 0, 4) === 'RIFF') {
    const form = prefix.toString('latin1', 8, 12)
    if (form === 'WAVE') return { kind: 'audio', mime: 'audio/wav' }
    if (form === 'WEBP') return { kind: 'image', mime: 'image/webp' }
  }
  if (prefix.length >= 5 && prefix.toString('latin1', 0, 4) === 'OggS' && prefix[4] === 0) return { kind: 'audio', mime: 'audio/ogg' }
  if (mp3(prefix, totalSize)) return { kind: 'audio', mime: 'audio/mpeg' }
  return null
}

/** Parse one Range header against a non-empty file. Throws invalid_range. */
export function parseByteRange (header, size) {
  if (!Number.isSafeInteger(size) || size <= 0 || typeof header !== 'string') fail('invalid_range')
  const match = /^bytes=([^,]*)$/i.exec(header.trim())
  if (match === null) fail('invalid_range')
  const parts = /^(\d*)-(\d*)$/.exec(match[1].trim())
  if (parts === null) fail('invalid_range')
  const [, left, right] = parts
  if (left === '' && right === '') fail('invalid_range')
  if (left === '') {
    if (!/^\d+$/.test(right)) fail('invalid_range')
    const suffix = Number(right)
    if (!Number.isSafeInteger(suffix) || suffix <= 0) fail('invalid_range')
    return { start: Math.max(0, size - suffix), end: size - 1 }
  }
  if (!/^\d+$/.test(left)) fail('invalid_range')
  const start = Number(left)
  if (!Number.isSafeInteger(start) || start < 0 || start >= size) fail('invalid_range')
  let end = size - 1
  if (right !== '') {
    if (!/^\d+$/.test(right)) fail('invalid_range')
    end = Number(right)
    if (!Number.isSafeInteger(end) || end < start) fail('invalid_range')
    if (end >= size) end = size - 1
  }
  return { start, end }
}

/**
 * Stream one request body into a server-created temporary file, bounded by
 * maxBytes. The temporary is removed on every failure path. Resolves with
 * { size, sha256, prefix }; the caller commits or discards the file.
 */
export function receiveMedia (req, tempPath, maxBytes = MEDIA_MAX_FILE) {
  return new Promise((resolvePromise, rejectPromise) => {
    if (req === null || typeof req !== 'object' || typeof req.on !== 'function' || typeof req.off !== 'function') {
      rejectPromise(Object.assign(new Error('invalid_request'), { code: 'invalid_request' }))
      return
    }
    if (typeof tempPath !== 'string' || tempPath === '') {
      rejectPromise(Object.assign(new Error('storage_unavailable'), { code: 'storage_unavailable' }))
      return
    }
    let ws
    try { ws = createWriteStream(tempPath, { flags: 'wx', mode: 0o600 }) } catch {
      rejectPromise(Object.assign(new Error('storage_unavailable'), { code: 'storage_unavailable' }))
      return
    }
    let settled = false
    let ended = false
    let finished = false
    let failure = null
    let size = 0
    const hash = createHash('sha256')
    let prefix = Buffer.alloc(0)
    const errorOf = (code) => Object.assign(new Error(code), { code })

    const detach = () => {
      req.off('data', onData)
      req.off('end', onEnd)
      req.off('aborted', onAborted)
      req.off('error', onRequestError)
      req.off('close', onRequestClose)
      ws.off('drain', onDrain)
      ws.off('finish', onFinish)
      ws.off('close', onWsClose)
    }
    const settle = (fn, value) => {
      if (settled) return
      settled = true
      detach()
      fn(value)
    }
    const drainRequest = () => { try { if (typeof req.resume === 'function') req.resume() } catch { /* closed */ } }
    req.on('data', onData)
    function onData (chunk) {
      if (settled || failure !== null) return
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      size += buf.length
      if (size > maxBytes) {
        failure = errorOf('media_too_large')
        try { if (typeof req.pause === 'function') req.pause() } catch { /* closed */ }
        ws.destroy()
        return
      }
      if (prefix.length < PREFIX_MAX) {
        const take = Math.min(PREFIX_MAX - prefix.length, buf.length)
        prefix = Buffer.concat([prefix, buf.subarray(0, take)])
      }
      hash.update(buf)
      if (!ws.write(buf)) {
        try { if (typeof req.pause === 'function') req.pause() } catch { /* closed */ }
        ws.once('drain', onDrain)
      }
    }
    function onDrain () {
      if (!settled && failure === null) drainRequest()
    }
    function onFinish () { finished = true }
    function onEnd () {
      if (settled || failure !== null || ended) return
      ended = true
      try { ws.end() } catch {
        if (failure === null) failure = errorOf('storage_unavailable')
        ws.destroy()
      }
    }
    function abortUpload (code) {
      if (settled || failure !== null) return
      failure = errorOf(code)
      ws.destroy()
    }
    function onAborted () { abortUpload('upload_interrupted') }
    function onRequestError () { abortUpload('invalid_request') }
    function onRequestClose () {
      if (!settled && failure === null && !ended) abortUpload('upload_interrupted')
    }
    function onWsError () {
      if (failure === null) failure = errorOf('storage_unavailable')
      if (!ws.destroyed) ws.destroy()
    }
    function onWsClose () {
      if (settled) return
      if (failure !== null) {
        discardTempFile(tempPath)
        drainRequest()
        settle(rejectPromise, failure)
        return
      }
      if (!ended || !finished) {
        discardTempFile(tempPath)
        settle(rejectPromise, errorOf('storage_unavailable'))
        return
      }
      let sha256
      try { sha256 = hash.digest('hex') } catch {
        discardTempFile(tempPath)
        settle(rejectPromise, errorOf('storage_unavailable'))
        return
      }
      settle(resolvePromise, { size, sha256, prefix })
    }

    req.on('end', onEnd)
    req.on('aborted', onAborted)
    req.on('error', onRequestError)
    req.on('close', onRequestClose)
    ws.on('finish', onFinish)
    ws.on('error', onWsError)
    ws.on('close', onWsClose)
  })
}

function publicItem (item) {
  return { id: item.id, name: item.name, kind: item.kind, mime: item.mime, size: item.size, createdAt: item.createdAt }
}

function validManifestItem (item) {
  if (!plain(item) || Object.keys(item).length !== 8) return false
  const keys = ['id', 'sha256', 'name', 'kind', 'mime', 'size', 'createdAt', 'seq']
  if (!keys.every(key => Object.hasOwn(item, key))) return false
  if (typeof item.id !== 'string' || !ITEM.test(item.id)) return false
  if (typeof item.sha256 !== 'string' || !SHA.test(item.sha256)) return false
  if (item.id !== 'me_' + item.sha256.slice(0, 32)) return false
  try { validMediaName(item.name) } catch { return false }
  if (!Object.hasOwn(KINDS, item.kind) || !KINDS[item.kind].has(item.mime)) return false
  if (!Number.isSafeInteger(item.size) || item.size <= 0 || item.size > MEDIA_MAX_FILE) return false
  if (!Number.isSafeInteger(item.createdAt) || item.createdAt < 0) return false
  if (!Number.isSafeInteger(item.seq) || item.seq < 0) return false
  return true
}

/** Create the per-workspace media directory. Caller supplies the scoped dir. */
export function createMediaLibrary ({ dir, quota = MEDIA_QUOTA, now = Date.now } = {}) {
  if (typeof dir !== 'string' || dir === '') fail('storage_unavailable')
  const root = resolve(dir)
  const tmpRoot = join(root, '.tmp')
  const limit = Number.isSafeInteger(quota) && quota > 0 ? quota : MEDIA_QUOTA
  try {
    mkdirSync(tmpRoot, { recursive: true, mode: 0o700 })
    // Only touch Studio's own interrupted uploads, never directories or unrelated files.
    if (!lstatSync(tmpRoot).isDirectory()) fail('storage_unavailable')
    for (const name of readdirSync(tmpRoot)) {
      if (TMP.test(name)) discardTempFile(join(tmpRoot, name))
    }
  } catch { fail('storage_unavailable') }

  const checkProject = (projectId) => {
    if (typeof projectId !== 'string' || !PROJECT.test(projectId)) fail('invalid_id')
    return projectId
  }
  const projectDir = (projectId) => join(root, checkProject(projectId))
  const blobsDir = (projectId) => join(projectDir(projectId), 'blobs')
  const manifestPath = (projectId) => join(projectDir(projectId), 'manifest.json')

  function isTempPath (tempPath) {
    if (typeof tempPath !== 'string') return false
    const resolved = resolve(tempPath)
    const base = resolve(tmpRoot) + sep
    if (!resolved.startsWith(base)) return false
    return TMP.test(resolved.slice(base.length))
  }

  function readManifest (projectId) {
    let raw
    try { raw = readFileSync(manifestPath(projectId), 'utf8') } catch (error) {
      if (error?.code === 'ENOENT') return { version: 1, projectId, items: [] }
      fail('storage_unavailable')
    }
    let data
    try { data = JSON.parse(raw) } catch { fail('storage_unavailable') }
    if (!plain(data) || data.version !== 1 || data.projectId !== projectId || !Array.isArray(data.items)) fail('storage_unavailable')
    const ids = new Set()
    const hashes = new Set()
    for (const item of data.items) {
      if (!validManifestItem(item) || ids.has(item.id) || hashes.has(item.sha256)) fail('storage_unavailable')
      ids.add(item.id)
      hashes.add(item.sha256)
    }
    return data
  }

  function writeManifest (projectId, manifest) {
    const dirPath = projectDir(projectId)
    const target = manifestPath(projectId)
    const tmp = join(dirPath, `manifest.${randomBytes(12).toString('hex')}.tmp`)
    let fd
    try {
      mkdirSync(dirPath, { recursive: true, mode: 0o700 })
      const raw = JSON.stringify(manifest)
      fd = openSync(tmp, 'wx', 0o600)
      writeFileSync(fd, raw)
      fsyncSync(fd)
      closeSync(fd)
      fd = undefined
      renameSync(tmp, target)
    } catch {
      if (fd !== undefined) { try { closeSync(fd) } catch { /* closed */ } }
      try { rmSync(tmp, { force: true }) } catch { /* gone */ }
      fail('storage_unavailable')
    }
  }

  function list (projectId) {
    checkProject(projectId)
    const manifest = readManifest(projectId)
    return manifest.items.slice().sort((a, b) => b.seq - a.seq).map(publicItem)
  }

  function usage () {
    let total = 0
    // A media shared by two projects is one file on disk, counted once.
    const counted = new Set()
    let entries
    try { entries = readdirSync(root, { withFileTypes: true }) } catch (error) {
      if (error?.code === 'ENOENT') return 0
      fail('storage_unavailable')
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || !PROJECT.test(entry.name)) continue
      let blobs
      try { blobs = readdirSync(join(root, entry.name, 'blobs'), { withFileTypes: true }) } catch (error) {
        if (error?.code === 'ENOENT') continue
        fail('storage_unavailable')
      }
      for (const blob of blobs) {
        if (!SHA.test(blob.name)) continue
        try {
          const stat = lstatSync(join(root, entry.name, 'blobs', blob.name))
          if (!stat.isFile()) continue
          if (stat.nlink > 1) {
            const file = stat.dev + ':' + stat.ino
            if (counted.has(file)) continue
            counted.add(file)
          }
          total += stat.size
        } catch (error) { if (error?.code !== 'ENOENT') fail('storage_unavailable') }
      }
    }
    return total
  }

  function open (projectId, itemId) {
    checkProject(projectId)
    if (typeof itemId !== 'string' || !ITEM.test(itemId)) fail('invalid_id')
    const manifest = readManifest(projectId)
    const item = manifest.items.find(row => row.id === itemId)
    if (item === undefined) fail('media_not_found')
    const file = join(blobsDir(projectId), item.sha256)
    let stat
    try { stat = lstatSync(file) } catch { fail('storage_unavailable') }
    if (!stat.isFile() || stat.size !== item.size) fail('storage_unavailable')
    return { item: publicItem(item), path: file, size: item.size }
  }

  function createTempPath () {
    try {
      mkdirSync(tmpRoot, { recursive: true, mode: 0o700 })
      return join(tmpRoot, randomBytes(16).toString('hex') + '.part')
    } catch { fail('storage_unavailable') }
  }

  function discardTemp (tempPath) {
    if (isTempPath(tempPath)) discardTempFile(tempPath)
  }

  function commit (projectId, upload) {
    checkProject(projectId)
    if (!plain(upload)) fail('invalid_request')
    const { tempPath, name, size, sha256, prefix } = upload
    if (!isTempPath(tempPath)) fail('invalid_request')
    if (!Number.isSafeInteger(size) || size <= 0) fail('invalid_media')
    if (size > MEDIA_MAX_FILE) fail('media_too_large')
    if (typeof sha256 !== 'string' || !SHA.test(sha256)) fail('invalid_media')
    const cleanName = validMediaName(name)
    const detected = detectMedia(prefix, size)
    if (detected === null) fail('invalid_media')
    const temp = resolve(tempPath)
    let tempStat
    try { tempStat = lstatSync(temp) } catch { fail('storage_unavailable') }
    if (!tempStat.isFile() || tempStat.size !== size) fail('invalid_media')

    const manifest = readManifest(projectId)
    const existing = manifest.items.find(item => item.sha256 === sha256)
    const blobDir = blobsDir(projectId)
    const blobPath = join(blobDir, sha256)
    let blobHealthy = false
    try {
      const stat = lstatSync(blobPath)
      blobHealthy = stat.isFile() && stat.size === size
    } catch (error) { if (error?.code !== 'ENOENT') fail('storage_unavailable') }

    if (existing !== undefined) {
      if (!blobHealthy) {
        try {
          mkdirSync(blobDir, { recursive: true, mode: 0o700 })
          try { rmSync(blobPath, { force: true }) } catch { /* absent */ }
          renameSync(temp, blobPath)
        } catch { fail('storage_unavailable') }
      } else {
        discardTempFile(temp)
      }
      return { item: publicItem(existing), duplicate: true }
    }

    let placed = false
    if (!blobHealthy) {
      if (usage() + size > limit) fail('media_quota')
      try {
        mkdirSync(blobDir, { recursive: true, mode: 0o700 })
        try { rmSync(blobPath, { force: true }) } catch { /* absent */ }
        renameSync(temp, blobPath)
        placed = true
      } catch { fail('storage_unavailable') }
    } else {
      discardTempFile(temp)
    }

    return addItem(projectId, manifest, { sha256, name: cleanName, kind: detected.kind, mime: detected.mime, size }, placed ? blobPath : null)
  }

  /** Write one new media in a project's manifest; `placed` is the file to take back when that fails. */
  function addItem (projectId, manifest, { sha256, name, kind, mime, size }, placed) {
    const maxSeq = manifest.items.reduce((max, item) => Math.max(max, item.seq), 0)
    const createdAt = Math.max(0, Math.trunc(Number(now())))
    const item = {
      id: 'me_' + sha256.slice(0, 32),
      sha256,
      name,
      kind,
      mime,
      size,
      createdAt: Number.isSafeInteger(createdAt) ? createdAt : 0,
      seq: maxSeq + 1
    }
    manifest.items.push(item)
    try {
      writeManifest(projectId, manifest)
    } catch (error) {
      if (placed !== null) { try { unlinkSync(placed) } catch { /* rollback best effort */ } }
      throw error
    }
    return { item: publicItem(item), duplicate: false }
  }

  /** Give a project a media of another one. Both share one file (a hard link), or get a copy where the disk has no links. */
  function share (fromId, itemId, toId) {
    const source = open(fromId, itemId)
    const { sha256, name, kind, mime, size } = readManifest(fromId).items.find(row => row.id === itemId)
    const manifest = readManifest(toId)
    const existing = manifest.items.find(row => row.sha256 === sha256)
    if (existing !== undefined) {
      open(toId, existing.id)
      return { item: publicItem(existing), duplicate: true }
    }
    const target = join(blobsDir(toId), sha256)
    try {
      mkdirSync(blobsDir(toId), { recursive: true, mode: 0o700 })
      rmSync(target, { force: true })
    } catch { fail('storage_unavailable') }
    try { linkSync(source.path, target) } catch {
      if (usage() + size > limit) fail('media_quota')
      try { copyFileSync(source.path, target, constants.COPYFILE_EXCL) } catch { fail('storage_unavailable') }
    }
    return addItem(toId, manifest, { sha256, name, kind, mime, size }, target)
  }

  return { list, usage, open, createTempPath, discardTemp, commit, share, isTempPath }
}
