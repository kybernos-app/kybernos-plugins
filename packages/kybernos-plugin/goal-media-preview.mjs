// Only the signed, loopback-only browser POST can call preview. There is no
// route from feed timers, the generic language model, or a tool to these bytes.
import { goalSpeechAvailable, transcribeGoalAudio } from './goal-local-speech.mjs'
import { goalSceneAvailable, describeGoalScene } from './goal-local-scene.mjs'

const fail = error => ({ ok: false, error })
const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k))
const decode = (s, limit) => {
  if (typeof s !== 'string' || !s.length || s.length > limit || s.length % 4) return null
  const bytes = Buffer.from(s, 'base64')
  return bytes.toString('base64') === s ? bytes : null
}

// Only small canvas JPEGs. Bound dimensions before any native image decode.
function smallJPEG (s) {
  const b = decode(s, 220000)
  if (!b || b.length < 20 || b.readUInt16BE() !== 0xffd8 || b.readUInt16BE(b.length - 2) !== 0xffd9) return false
  for (let i = 2; i + 4 <= b.length;) {
    if (b[i] !== 255) return false
    const marker = b[i + 1], size = b.readUInt16BE(i + 2)
    if (size < 2 || i + 2 + size > b.length) return false
    if (marker === 0xc0 || marker === 0xc2) {
      if (size < 11 || b[i + 4] !== 8) return false
      return [b.readUInt16BE(i + 5), b.readUInt16BE(i + 7)].every(n => n > 0 && n <= 512)
    }
    if (marker !== 0xdb && marker !== 0xc4 && !(marker >= 0xe0 && marker <= 0xef)) return false
    i += 2 + size
  }
  return false
}

const defaults = {
  sound: { available: goalSpeechAvailable, run: transcribeGoalAudio },
  vision: { available: goalSceneAvailable, run: describeGoalScene }
}
const ruleFor = sourceId => ['local-mic', 'local-audio'].includes(sourceId) ? 'sound' : 'vision'

export function createMediaPreview (observer, lifetime, engines = defaults) {
  let busy = false
  function available (sourceId) {
    try { return engines[ruleFor(sourceId)].available() === true } catch { return false }
  }
  async function preview (body, signal) {
    if (!exact(body, ['workspaceId', 'rev', 'id', 'sourceId', 'confirmed', 'sample', 'lang', 'action']) || body.action !== 'preview-media') return fail('invalid-request')
    if (body.confirmed !== true) return fail('confirmation-required')
    const { workspaceId, rev, id, sourceId, sample, lang } = body
    if (!['fr', 'en'].includes(lang) || typeof sourceId !== 'string') return fail('invalid-request')
    if (busy) return fail('busy')
    busy = true
    try {
      const cancel = AbortSignal.any([lifetime, AbortSignal.timeout(30000), ...(signal ? [signal] : [])])
      const check = () => observer.update({ workspaceId, rev, id, sourceId, action: 'prepare-media' })
      const scope = await check()
      if (!scope.ok) return fail(scope.error)
      if (cancel.aborted) return fail('unavailable')
      const rule = ruleFor(sourceId)
      const input = { lang, signal: cancel }
      if (rule === 'sound') {
        const pcm = exact(sample, ['pcm']) && decode(sample.pcm, 213336)
        if (!pcm || pcm.length > 160000 || pcm.length % 2) return fail('invalid-request')
        input.pcm = pcm
      } else {
        if (!exact(sample, ['frames']) || !Array.isArray(sample.frames) || sample.frames.length !== 2 || !sample.frames.every(smallJPEG)) return fail('invalid-request')
        input.frames = sample.frames
      }
      if (!available(sourceId)) return fail('model-unavailable')
      const result = await engines[rule].run(input)
      // Discard a completed result if the owner paused, relinked, changed
      // workspace, or cancelled during inference. Never persist a preview.
      if (cancel.aborted || !(await check()).ok || cancel.aborted) return fail('changed')
      if (!result?.ok || typeof result.text !== 'string') return fail(['no-scene', 'no-speech', 'model-unavailable'].includes(result?.error) ? result.error : 'analysis-unavailable')
      const text = result.text.replace(/[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ').trim()
      return text ? { ok: true, text: text.length > 1000 ? text.slice(0, 999) + '…' : text } : fail('analysis-unavailable')
    } catch { return fail('analysis-unavailable') } finally { busy = false }
  }
  return { available, preview }
}
