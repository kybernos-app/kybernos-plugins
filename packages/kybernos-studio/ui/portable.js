      const PORTABLE_FORMAT = 'studio.portable'
      const PORTABLE_VERSION = 1
      const PORTABLE_MAX_JSON = 40 * 1024 * 1024
      const PORTABLE_MAX_EDITOR_BODY = 900 * 1024
      const PORTABLE_META_KEYS = ['captions', 'grade', 'aspect']
      const PORTABLE_MIME = {
        video: ['video/mp4', 'video/webm', 'video/quicktime'],
        audio: ['audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/ogg'],
        image: ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
      }
      const PORTABLE_B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

      const portableFail = code => {
        const error = new Error(code)
        error.code = code
        return error
      }
      const portablePlain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
      const portableOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key)
      const portableCheckAbort = signal => {
        if (!signal || !signal.aborted) return
        let error
        try { error = new DOMException('Aborted', 'AbortError') } catch { error = new Error('Aborted'); error.name = 'AbortError' }
        throw error
      }
      const portableAttachProject = (error, projectId) => {
        if (error && typeof error === 'object') {
          try { error.projectId = projectId } catch { /* frozen error */ }
        }
        return error
      }

      function portableCopyJson (value, depth, seen, code) {
        if (depth > 32) throw portableFail(code)
        if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
        if (typeof value === 'number') {
          if (!Number.isFinite(value)) throw portableFail(code)
          return value
        }
        if (typeof value !== 'object' || seen.has(value)) throw portableFail(code)
        seen.add(value)
        try {
          if (Array.isArray(value)) {
            const copy = []
            for (let i = 0; i < value.length; i++) {
              if (!portableOwn(value, i)) throw portableFail(code)
              copy.push(portableCopyJson(value[i], depth + 1, seen, code))
            }
            return copy
          }
          if (!portablePlain(value)) throw portableFail(code)
          const copy = {}
          for (const key of Object.keys(value)) {
            Object.defineProperty(copy, key, {
              value: portableCopyJson(value[key], depth + 1, seen, code),
              enumerable: true, configurable: true, writable: true
            })
          }
          return copy
        } finally {
          seen.delete(value)
        }
      }

      function portableMeta (project, code) {
        if (!portablePlain(project)) throw portableFail(code)
        if (!portableOwn(project, 'meta') || project.meta === undefined) return null
        if (!portablePlain(project.meta)) throw portableFail(code)
        const meta = {}
        let any = false
        for (const key of PORTABLE_META_KEYS) {
          if (!portableOwn(project.meta, key) || project.meta[key] === undefined) continue
          Object.defineProperty(meta, key, {
            value: portableCopyJson(project.meta[key], 0, new Set(), code),
            enumerable: true, configurable: true, writable: true
          })
          any = true
        }
        return any ? meta : null
      }

      function portableExact (value, keys, code) {
        if (!portablePlain(value)) throw portableFail(code)
        const own = Object.keys(value)
        if (own.length !== keys.length || !keys.every(key => portableOwn(value, key))) throw portableFail(code)
      }

      function portableCore (project, strict, code) {
        if (!portablePlain(project)) throw portableFail(code)
        if (strict) {
          const allowed = new Set(['version', 'id', 'title', 'fps', 'assets', 'tracks', 'clips', 'meta'])
          if (!Object.keys(project).every(key => allowed.has(key))) throw portableFail(code)
        }
        if (!portablePlain(project.fps)) throw portableFail(code)
        if (strict) portableExact(project.fps, ['num', 'den'], code)
        const fps = { num: project.fps.num, den: project.fps.den }
        const copyList = (rows, keys, make) => {
          if (!Array.isArray(rows)) throw portableFail(code)
          return rows.map(row => {
            if (!portablePlain(row)) throw portableFail(code)
            if (strict) portableExact(row, keys, code)
            return make(row)
          })
        }
        return {
          version: project.version,
          id: project.id,
          title: project.title,
          fps,
          assets: copyList(project.assets, ['id', 'kind', 'duration'], row => ({
            id: row.id, kind: row.kind, duration: row.duration
          })),
          tracks: copyList(project.tracks, ['id', 'kind', 'locked', 'gain', 'muted'], row => ({
            id: row.id, kind: row.kind, locked: row.locked, gain: row.gain, muted: row.muted
          })),
          clips: copyList(project.clips, ['id', 'trackId', 'assetId', 'start', 'offset', 'duration', 'linkedId', 'gain', 'fadeIn', 'fadeOut'], row => ({
            id: row.id, trackId: row.trackId, assetId: row.assetId, start: row.start,
            offset: row.offset, duration: row.duration, linkedId: row.linkedId,
            gain: row.gain, fadeIn: row.fadeIn, fadeOut: row.fadeOut
          }))
        }
      }

      function portableValidate (snapshot, code) {
        if (typeof studioValidate !== 'function') throw portableFail(code)
        try {
          const result = studioValidate(snapshot)
          if (result && typeof result.then === 'function') throw portableFail(code)
        } catch {
          throw portableFail(code)
        }
      }

      function portableSnapshot (project, strict, code) {
        const core = portableCore(project, strict, code)
        const meta = portableMeta(project, code)
        const snapshot = meta === null ? core : { ...core, meta }
        portableValidate(snapshot, code)
        return snapshot
      }

      function portableUnderlyingId (assetId) {
        if (typeof assetId !== 'string') return null
        if (assetId.startsWith('sound_') && assetId.slice(6).startsWith('me_')) return assetId.slice(6)
        return assetId.startsWith('me_') ? assetId : null
      }

      function portableMediaName (name) {
        return typeof name === 'string' && name.length > 0 && name.length <= 255 &&
          name.trim() === name && name !== '.' && name !== '..' &&
          !/[\x00-\x1f\x7f-\x9f/\\]/.test(name)
      }

      function portableMediaMeta (value, code) {
        if (!portablePlain(value)) throw portableFail(code)
        if (typeof value.id !== 'string' || !/^me_[A-Za-z0-9_-]{1,93}$/.test(value.id)) throw portableFail(code)
        if (!portableMediaName(value.name)) throw portableFail(code)
        if (!Number.isSafeInteger(value.size) || value.size <= 0) throw portableFail(code)
        if (value.size > 512 * 1024 * 1024) throw portableFail(code === 'invalid_backup' ? code : 'media_too_large')
        if (typeof value.kind !== 'string' || !portableOwn(PORTABLE_MIME, value.kind)) throw portableFail(code)
        if (!PORTABLE_MIME[value.kind].includes(value.mime)) throw portableFail(code)
        if (typeof fileError === 'function') {
          const problem = fileError({ name: value.name, size: value.size })
          if (problem) throw portableFail(code === 'invalid_backup' ? code : problem)
        }
      }

      function portableCheckAsset (asset, item, code) {
        if (asset.id.startsWith('sound_')) {
          if (asset.kind !== 'audio' || item.kind !== 'video') throw portableFail(code)
        } else if (asset.kind !== item.kind) {
          throw portableFail(code)
        }
      }

      function portableUtf8Length (text) {
        return new TextEncoder().encode(text).length
      }

      function portableEncodeB64 (bytes) {
        if (!(bytes instanceof Uint8Array)) throw portableFail('portable_corrupt')
        const chunks = []
        const step = 3 * 8192
        for (let start = 0; start < bytes.length; start += step) {
          const end = Math.min(bytes.length, start + step)
          let part = ''
          let at = start
          for (; at + 2 < end; at += 3) {
            const n = (bytes[at] << 16) | (bytes[at + 1] << 8) | bytes[at + 2]
            part += PORTABLE_B64[(n >> 18) & 63] + PORTABLE_B64[(n >> 12) & 63] +
              PORTABLE_B64[(n >> 6) & 63] + PORTABLE_B64[n & 63]
          }
          if (at < end) {
            const rest = end - at
            const n = (bytes[at] << 16) | (rest === 2 ? bytes[at + 1] << 8 : 0)
            part += PORTABLE_B64[(n >> 18) & 63] + PORTABLE_B64[(n >> 12) & 63] +
              (rest === 2 ? PORTABLE_B64[(n >> 6) & 63] : '=') + '='
          }
          chunks.push(part)
        }
        return chunks.join('')
      }

      function portableDecodeB64 (text, expectedSize) {
        const expectedLength = Math.ceil(expectedSize / 3) * 4
        if (typeof text !== 'string' || text.length !== expectedLength || text.length === 0 || text.length % 4 !== 0) {
          throw portableFail('portable_corrupt')
        }
        const pad = expectedSize % 3 === 0 ? 0 : 3 - (expectedSize % 3)
        const body = text.length - pad
        if (pad > 0 && text.slice(body) !== (pad === 1 ? '=' : '==')) throw portableFail('portable_corrupt')
        const digit = code => {
          if (code >= 65 && code <= 90) return code - 65
          if (code >= 97 && code <= 122) return code - 71
          if (code >= 48 && code <= 57) return code + 4
          if (code === 43) return 62
          if (code === 47) return 63
          throw portableFail('portable_corrupt')
        }
        const bytes = new Uint8Array(expectedSize)
        let out = 0
        for (let i = 0; i < text.length; i += 4) {
          const available = Math.min(4, body - i)
          const a = digit(text.charCodeAt(i))
          const b = available >= 2 ? digit(text.charCodeAt(i + 1)) : 0
          const c = available >= 3 ? digit(text.charCodeAt(i + 2)) : 0
          const d = available >= 4 ? digit(text.charCodeAt(i + 3)) : 0
          if (available === 2 && (b & 15) !== 0) throw portableFail('portable_corrupt')
          if (available === 3 && (c & 3) !== 0) throw portableFail('portable_corrupt')
          const n = (a << 18) | (b << 12) | (c << 6) | d
          if (out < expectedSize) bytes[out++] = (n >> 16) & 255
          if (out < expectedSize) bytes[out++] = (n >> 8) & 255
          if (out < expectedSize) bytes[out++] = n & 255
        }
        if (out !== expectedSize) throw portableFail('portable_corrupt')
        return bytes
      }

      async function portableSha256 (bytes) {
        const subtle = globalThis.crypto && globalThis.crypto.subtle
        if (!subtle || typeof subtle.digest !== 'function') throw portableFail('hash_unavailable')
        let digest
        try { digest = await subtle.digest('SHA-256', bytes) } catch { throw portableFail('hash_unavailable') }
        return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
      }

      async function portableFetchBytes (url, signal, maxBytes) {
        portableCheckAbort(signal)
        const response = await fetch(url, {
          method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal
        })
        if (!response.ok) {
          let code = response.status === 401 ? 'unauthorized' : 'media_unavailable'
          try {
            const value = await response.json()
            if (value && value.error === 'workspace_changed') code = 'workspace_changed'
          } catch { /* no structured error body */ }
          throw portableFail(code)
        }
        const lengthHeader = response.headers && typeof response.headers.get === 'function'
          ? Number(response.headers.get('content-length')) : NaN
        if (Number.isFinite(lengthHeader) && lengthHeader > maxBytes) {
          try { await response.body?.cancel?.() } catch { /* already consumed */ }
          throw portableFail('portable_too_large')
        }
        if (response.body && typeof response.body.getReader === 'function') {
          const reader = response.body.getReader()
          const chunks = []
          let total = 0
          try {
            for (;;) {
              portableCheckAbort(signal)
              const { done, value } = await reader.read()
              if (done) break
              const chunk = value instanceof Uint8Array ? value : new Uint8Array(value)
              total += chunk.length
              if (total > maxBytes) {
                try { await reader.cancel() } catch { /* stream closed */ }
                throw portableFail('portable_too_large')
              }
              chunks.push(chunk)
            }
          } finally {
            try { reader.releaseLock?.() } catch { /* released */ }
          }
          const bytes = new Uint8Array(total)
          let offset = 0
          for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
          return bytes
        }
        const buffer = await response.arrayBuffer()
        if (buffer.byteLength > maxBytes) throw portableFail('portable_too_large')
        return new Uint8Array(buffer)
      }

      async function studioBackup (project, items, scope, signal) {
        portableCheckAbort(signal)
        if (typeof scope !== 'string' || scope === '') throw portableFail('workspace_changed')
        const snapshot = portableSnapshot(project, false, 'invalid_project')
        const clipAssetIds = new Set(snapshot.clips.map(clip => clip.assetId))
        const exported = { ...snapshot, assets: snapshot.assets.filter(asset => clipAssetIds.has(asset.id)) }
        const list = Array.isArray(items) ? items : items && Array.isArray(items.items) ? items.items : null
        if (list === null) throw portableFail('missing_media')
        const byId = new Map()
        for (const item of list) {
          if (!portablePlain(item) || typeof item.id !== 'string') continue
          if (byId.has(item.id)) throw portableFail('invalid_project')
          byId.set(item.id, item)
        }
        const used = []
        const usedIds = new Set()
        for (const asset of exported.assets) {
          const underlying = portableUnderlyingId(asset.id)
          if (!underlying) throw portableFail('missing_media')
          const item = byId.get(underlying)
          if (!item) throw portableFail('missing_media')
          portableMediaMeta(item, 'invalid_project')
          portableCheckAsset(asset, item, 'invalid_project')
          if (usedIds.has(underlying)) continue
          used.push({ underlying, item })
          usedIds.add(underlying)
        }
        const envelope = { format: PORTABLE_FORMAT, version: PORTABLE_VERSION, project: exported, media: [] }
        const baseBytes = portableUtf8Length(JSON.stringify(envelope))
        let mediaBytes = 0
        let mediaCount = 0
        for (const { item } of used) {
          portableCheckAbort(signal)
          const base64Length = Math.ceil(item.size / 3) * 4
          const separator = mediaCount > 0 ? 1 : 0
          const worstEntry = baseBytes + mediaBytes + separator + base64Length + 4096
          const maxRaw = Math.floor(Math.max(0, PORTABLE_MAX_JSON - (baseBytes + mediaBytes + separator + 4096)) / 4) * 3
          if (item.size > maxRaw || worstEntry > PORTABLE_MAX_JSON) throw portableFail('portable_too_large')
          let bytes
          try {
            bytes = await portableFetchBytes(mediaUrl(project.id, scope, item.id), signal, maxRaw)
          } catch (error) {
            if (error && error.name === 'AbortError') throw error
            if (error && error.code) throw error
            throw portableFail('media_unavailable')
          }
          portableCheckAbort(signal)
          if (bytes.length !== item.size) throw portableFail('media_changed')
          const sha256 = await portableSha256(bytes)
          if (/^me_[0-9a-f]{32}$/.test(item.id) && item.id !== 'me_' + sha256.slice(0, 32)) {
            throw portableFail('media_changed')
          }
          const data = portableEncodeB64(bytes)
          const entry = { id: item.id, name: item.name, kind: item.kind, mime: item.mime, size: item.size, sha256, data }
          const prefix = JSON.stringify({ ...entry, data: '' })
          const entryBytes = portableUtf8Length(prefix) + data.length
          mediaBytes += separator + entryBytes
          mediaCount++
          if (baseBytes + mediaBytes > PORTABLE_MAX_JSON) throw portableFail('portable_too_large')
          envelope.media.push(entry)
        }
        portableCheckAbort(signal)
        const json = JSON.stringify(envelope)
        const blob = new Blob([json], { type: 'application/json' })
        if (blob.size > PORTABLE_MAX_JSON) throw portableFail('portable_too_large')
        return blob
      }

      function portableRequestId (prefix) {
        const cryptoApi = globalThis.crypto
        let tail
        if (cryptoApi && typeof cryptoApi.randomUUID === 'function') tail = cryptoApi.randomUUID()
        else if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
          const bytes = cryptoApi.getRandomValues(new Uint8Array(16))
          tail = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
        } else {
          tail = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
        }
        return prefix + '-' + tail
      }

      function portableEditPayloadSize (snapshot, requestId) {
        // The server creates st_ + 32 hex project ids and me_ + 32 hex media ids.
        const placeholderId = 'x'.repeat(35)
        const mapped = new Map()
        const assets = snapshot.assets.map(asset => {
          const nextId = asset.id.startsWith('sound_') ? 'sound_' + placeholderId : placeholderId
          mapped.set(asset.id, nextId)
          return { ...asset, id: nextId }
        })
        const project = {
          ...snapshot,
          id: placeholderId,
          assets,
          clips: snapshot.clips.map(clip => ({ ...clip, assetId: mapped.get(clip.assetId) }))
        }
        const payload = {
          action: 'edit',
          requestId,
          base: 0,
          commands: [{ type: 'project.restore', id: placeholderId, project }]
        }
        return portableUtf8Length(JSON.stringify(payload))
      }

      async function studioRestore (file, scope, signal) {
        portableCheckAbort(signal)
        if (typeof scope !== 'string' || scope === '') throw portableFail('workspace_changed')
        if (!file || typeof file !== 'object' || !Number.isFinite(file.size) || typeof file.text !== 'function') {
          throw portableFail('invalid_backup')
        }
        if (file.size <= 0) throw portableFail('invalid_backup')
        if (file.size > PORTABLE_MAX_JSON) throw portableFail('portable_too_large')
        let text
        try { text = await file.text() } catch { throw portableFail('invalid_backup') }
        if (typeof text !== 'string' || text.length === 0) throw portableFail('invalid_backup')
        if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
        if (text.length > PORTABLE_MAX_JSON) throw portableFail('portable_too_large')
        let data
        try { data = JSON.parse(text) } catch { throw portableFail('invalid_backup') }
        if (!portablePlain(data)) throw portableFail('invalid_backup')
        const topKeys = ['format', 'version', 'project', 'media']
        if (Object.keys(data).length !== topKeys.length || !topKeys.every(key => portableOwn(data, key))) {
          throw portableFail('invalid_backup')
        }
        if (data.format !== PORTABLE_FORMAT || data.version !== PORTABLE_VERSION) throw portableFail('unsupported_backup')
        const snapshot = portableSnapshot(data.project, true, 'invalid_backup')
        const clipAssetIds = new Set(snapshot.clips.map(clip => clip.assetId))
        if (!snapshot.assets.every(asset => clipAssetIds.has(asset.id))) throw portableFail('invalid_backup')
        if (!Array.isArray(data.media)) throw portableFail('invalid_backup')
        const entries = new Map()
        for (const entry of data.media) {
          if (!portablePlain(entry) || Object.keys(entry).length !== 7 ||
              !['id', 'name', 'kind', 'mime', 'size', 'sha256', 'data'].every(key => portableOwn(entry, key))) {
            throw portableFail('invalid_backup')
          }
          portableMediaMeta(entry, 'invalid_backup')
          if (typeof entry.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(entry.sha256)) throw portableFail('invalid_backup')
          if (typeof entry.data !== 'string') throw portableFail('invalid_backup')
          if (entries.has(entry.id)) throw portableFail('invalid_backup')
          entries.set(entry.id, entry)
        }
        const used = new Set()
        for (const asset of snapshot.assets) {
          const underlying = portableUnderlyingId(asset.id)
          if (!underlying) throw portableFail('missing_media')
          if (!entries.has(underlying)) throw portableFail('missing_media')
          portableCheckAsset(asset, entries.get(underlying), 'invalid_backup')
          used.add(underlying)
        }
        for (const id of entries.keys()) if (!used.has(id)) throw portableFail('invalid_backup')
        for (const entry of entries.values()) {
          portableCheckAbort(signal)
          const bytes = portableDecodeB64(entry.data, entry.size)
          const sha256 = await portableSha256(bytes)
          if (sha256 !== entry.sha256) throw portableFail('portable_corrupt')
        }
        portableCheckAbort(signal)

        const requestId = portableRequestId('restore')
        const editRequestId = portableRequestId('restore-edit')
        if (portableEditPayloadSize(snapshot, editRequestId) > PORTABLE_MAX_EDITOR_BODY) {
          throw portableFail('request_too_large')
        }
        let created
        try {
          created = await request({ action: 'create', title: snapshot.title, fps: snapshot.fps, requestId }, signal, scope)
        } catch (error) {
          if (error && error.name === 'AbortError') throw error
          throw error
        }
        if (!created || typeof created.id !== 'string' || !created.id) throw portableFail('invalid_response')
        const createdId = created.id
        try {
          const mediaMap = new Map()
          for (const entry of entries.values()) {
            portableCheckAbort(signal)
            const bytes = portableDecodeB64(entry.data, entry.size)
            const uploaded = await mediaRequest(createdId, scope, signal, new File([bytes], entry.name, { type: entry.mime }))
            if (!uploaded || !uploaded.item || typeof uploaded.item.id !== 'string' || !uploaded.item.id) {
              throw portableFail('invalid_response')
            }
            const current = portableUnderlyingId(uploaded.item.id)
            if (!current || uploaded.item.id.startsWith('sound_')) throw portableFail('invalid_response')
            mediaMap.set(entry.id, uploaded.item.id)
          }
          const assetMap = new Map()
          const assets = snapshot.assets.map(asset => {
            const underlying = portableUnderlyingId(asset.id)
            const mapped = mediaMap.get(underlying)
            if (!mapped) throw portableFail('missing_media')
            const nextId = asset.id.startsWith('sound_') ? 'sound_' + mapped : mapped
            assetMap.set(asset.id, nextId)
            return { ...asset, id: nextId }
          })
          const clips = snapshot.clips.map(clip => {
            const mapped = assetMap.get(clip.assetId)
            if (!mapped) throw portableFail('missing_media')
            return { ...clip, assetId: mapped }
          })
          const restoredCore = {
            version: snapshot.version,
            id: createdId,
            title: snapshot.title,
            fps: { num: snapshot.fps.num, den: snapshot.fps.den },
            assets,
            tracks: snapshot.tracks.map(track => ({ ...track })),
            clips
          }
          const restored = snapshot.meta === undefined ? restoredCore : { ...restoredCore, meta: snapshot.meta }
          portableValidate(restored, 'invalid_backup')
          if (typeof editorCall !== 'function') throw portableFail('editor_unavailable')
          const base = Number.isSafeInteger(created.rev) ? created.rev : 0
          const payload = {
            action: 'edit',
            requestId: editRequestId,
            base,
            commands: [{ type: 'project.restore', id: createdId, project: restored }]
          }
          if (portableUtf8Length(JSON.stringify(payload)) > PORTABLE_MAX_EDITOR_BODY) throw portableFail('request_too_large')
          const result = await editorCall(createdId, scope, payload, signal)
          if (result && result.ok === false) throw portableFail(result.error || 'restore_failed')
          const rev = Number.isSafeInteger(result?.rev) ? result.rev : base
          const updatedAt = result?.updatedAt !== undefined ? result.updatedAt : created.updatedAt
          let duration = 0
          for (const clip of restoredCore.clips) duration = Math.max(duration, clip.start + clip.duration)
          return {
            id: createdId,
            title: restoredCore.title,
            fps: { num: restoredCore.fps.num, den: restoredCore.fps.den },
            rev,
            clips: restoredCore.clips.length,
            duration,
            updatedAt
          }
        } catch (error) {
          if (error && error.name === 'AbortError') throw error
          throw portableAttachProject(error, createdId)
        }
      }
