// Kaby makes a short video: `create_video` asks one of the account's video models (the creation models of kind `video` in the server's catalogue, priced by the second) through
// `POST /v1/videos/generations`, writes the clip in the working folder and says what it cost. The twin of kyby-image.mjs: the server owns the price, the budget, the wait on the provider and
// the refusals; this file owns what a computer may ask (a bounded prompt, 1 to 10 seconds, three shapes), where the bytes may land (inside the working folder) and what Kaby is told back.
// Pure: the network, the folder and the disk are given by `deps`, so the tool is tested without DSH and without a server.
import { basename, isAbsolute, join, relative, resolve } from 'node:path'
import { dataLine } from './kyby-identity.mjs'
import { chooseModel, costOf, creationModels, modelsSentence, sayRefusal as sayImageRefusal, slugOf } from './kyby-image.mjs'

export const TOOL = 'create_video'
export const MAX_PROMPT = 4000
export const MAX_SECONDS = 10
export const DEFAULT_SECONDS = 5
export const RATIOS = ['16:9', '9:16', '1:1']
export const DEFAULT_FOLDER = 'videos'
/** A clip larger than this is not written (a few seconds of video are a few megabytes). */
export const MAX_BYTES = 200 * 1024 * 1024

export const DESCRIPTION = 'Makes a short video clip (1 to ' + MAX_SECONDS + ' seconds) with the account\'s own video models and saves it as a video file in the working folder: a product teaser, a '
  + 'background loop, a social clip. Use it for EVERY request for a video instead of looking for another generator or writing code. Describe the shot in "prompt" (subject, action, camera, light, style; '
  + 'English works best; no text to be written in the picture unless asked). "seconds" is 1 to ' + MAX_SECONDS + ' (default ' + DEFAULT_SECONDS + '), each second is paid. "aspect_ratio" is 16:9 '
  + '(landscape), 9:16 (vertical, for TikTok or Reels) or 1:1. Leave "model" out to use the account\'s default video model. A video takes one to a few minutes to make. The answer gives the file path '
  + 'and the price; say both in one line, and hand the file over with deliver_files. If the answer says the budget is used up or no video model exists, say so in one line and stop: do not look for another way. '
  + 'For a finished film or a multi-shot edit when studio_film is available, start there and generate only its authorized shots here. Do not deliver the intermediate clips.'

export const PARAMETERS = {
  studio_shot: { type: 'string', description: 'Only for a film in Studio: pass the one-use reference from studio_film unchanged, along with its exact shot arguments. Never retry a failed shot.' },
  prompt: { type: 'string', description: 'What the video shows. Up to ' + MAX_PROMPT + ' characters.' },
  seconds: { type: 'integer', description: 'Length in seconds, 1 to ' + MAX_SECONDS + ' (default ' + DEFAULT_SECONDS + '). Each second is paid.' },
  aspect_ratio: { type: 'string', description: '16:9, 9:16 or 1:1. Default: the model\'s own.' },
  model: { type: 'string', description: 'A video model\'s id. Leave it out for the account\'s default.' },
  name: { type: 'string', description: 'A short name for the file (letters and digits). Default: the first words of the prompt.' },
  folder: { type: 'string', description: 'A folder of the working folder to put the file in (default "' + DEFAULT_FOLDER + '"). Relative only.' }
}

const out = () => ({
  schema: { type: 'object', additionalProperties: true, properties: { ok: { type: 'boolean' }, text: { type: 'string' } }, required: ['ok', 'text'] },
  render: (args, v) => [{ type: 'text', text: String(v.text) }]
})

const fail = (text) => ({ ok: false, text })

/** The kind of video a run of bytes is, by its first bytes: `{ ext, mime }` or null. */
export const videoKind = (b) => {
  if (b.length >= 12 && b.toString('latin1', 4, 8) === 'ftyp') return b.toString('latin1', 8, 10) === 'qt' ? { ext: 'mov', mime: 'video/quicktime' } : { ext: 'mp4', mime: 'video/mp4' }
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { ext: 'webm', mime: 'video/webm' }
  return null
}

/** The video models of a `GET /v1/models` answer, the server's own order first: `[{ id, name, usd, blocked }]` (usd a second). */
export const videoModels = (body) => creationModels(body, 'video', 'second')

const priceLine = (m) => dataLine(m.id, 60) + (m.name !== m.id ? ' (' + dataLine(m.name, 40) + ')' : '') + (m.usd !== null ? ', ' + m.usd + ' USD a second' : '')

/** What the server said, in a sentence for Kaby: the picture sentences, said of a video. */
export const sayRefusal = (res) => {
  const status = res !== null && res !== undefined && Number.isFinite(res.status) ? res.status : 0
  if (status === 504) return 'The video took too long to make, so nothing was charged. Say so in one line; the person may try once more later.'
  return sayImageRefusal(res).replace(/pictures?/gu, (w) => (w === 'pictures' ? 'videos' : 'video'))
}

/**
 * The tool. deps: `models()` and `generate(body, exec)` → `{ status, body }` (never throws), `download(url)` → a Buffer or null (a clip the provider hands back by address),
 * `workingFolder(exec)`, `io` `{ mkdir, writeFile }`, `now()` (optional), `keep(file, exec)` → `{ link }` or null (optional).
 */
export function videoTool (deps) {
  const now = typeof deps.now === 'function' ? deps.now : () => new Date()
  return {
    name: TOOL,
    description: DESCRIPTION,
    parameters: { type: 'object', additionalProperties: false, properties: PARAMETERS, required: ['prompt'] },
    output: out(),
    async execute (args, exec) {
      const a = args !== null && typeof args === 'object' ? args : {}
      const prompt = typeof a.prompt === 'string' ? a.prompt.trim() : ''
      if (prompt === '') return fail('Say what the video shows: "prompt" is empty.')
      if (prompt.length > MAX_PROMPT) return fail('The prompt is longer than ' + MAX_PROMPT + ' characters: shorten it.')
      const seconds = a.seconds === undefined || a.seconds === null ? DEFAULT_SECONDS : a.seconds
      if (!Number.isInteger(seconds) || seconds < 1 || seconds > MAX_SECONDS) return fail('"seconds" is a whole number from 1 to ' + MAX_SECONDS + '.')
      const ratio = typeof a.aspect_ratio === 'string' ? a.aspect_ratio.trim() : ''
      if (ratio !== '' && !RATIOS.includes(ratio)) return fail('"aspect_ratio" is one of ' + RATIOS.join(', ') + '.')
      const folderGiven = typeof a.folder === 'string' && a.folder.trim() !== '' ? a.folder.trim() : DEFAULT_FOLDER
      const cwd = await Promise.resolve(deps.workingFolder(exec)).catch(() => '')
      if (typeof cwd !== 'string' || cwd === '') return fail('There is no working folder to put the video in.')
      const dir = resolve(cwd, folderGiven)
      const rel = relative(cwd, dir)
      if (isAbsolute(folderGiven) || rel.startsWith('..') || isAbsolute(rel)) return fail('The video goes inside the working folder: give a relative folder, or none.')

      let catalogue = null
      try { catalogue = await deps.models() } catch (e) { catalogue = null }
      const available = catalogue !== null && catalogue !== undefined && catalogue.status === 200 ? videoModels(catalogue.body) : null
      const asked = typeof a.model === 'string' ? a.model.trim() : ''
      let rankedIds = null
      if (asked === '') {
        const recFn = typeof deps.recommend === 'function' ? deps.recommend : (typeof globalThis !== 'undefined' && typeof globalThis[Symbol.for('kybernos.recommendMedia')] === 'function' ? globalThis[Symbol.for('kybernos.recommendMedia')] : null)
        if (recFn !== null) { try { rankedIds = await recFn('video', prompt) } catch (e) { rankedIds = null } }
      }
      const chosen = chooseModel(available, asked, 'video', priceLine, rankedIds)
      if (chosen.error !== undefined) return fail(chosen.error)
      const model = chosen.model

      const body = { model, prompt, duration: seconds, ...(ratio !== '' ? { aspect_ratio: ratio } : {}) }
      let finishShot
      if (a.studio_shot !== undefined || /^studio-film-/i.test(rel)) {
        try {
          const unit = available?.find(m => m.id === model && !m.blocked)?.usd
          finishShot = await globalThis[Symbol.for('kybernos.filmShot')](exec, a.studio_shot, { ...body, unit, cwd, folder: folderGiven, name: a.name })
          if (typeof finishShot !== 'function' || exec?.signal?.aborted) throw new Error()
        } catch { return fail('Studio could not verify this shot, its approval, or its price. No generation started. Stop and check studio_film status.') }
      }
      let res
      try { res = await deps.generate(body, exec) } catch (e) { res = { status: 0, body: null } }
      if (res === null || res === undefined || res.status !== 200) {
        const said = sayRefusal(res)
        return fail(available !== null && /provider of this model/u.test(said) ? said + ' ' + modelsSentence(available.filter((m) => m.id !== model), priceLine) : said)
      }
      const billed = res.body !== null && typeof res.body === 'object' && Number.isInteger(res.body.seconds) ? res.body.seconds : seconds
      const item = res.body !== null && typeof res.body === 'object' && Array.isArray(res.body.data) ? res.body.data[0] : undefined
      let bytes = null
      if (item !== null && typeof item === 'object') {
        if (typeof item.b64_json === 'string' && item.b64_json !== '') bytes = Buffer.from(item.b64_json, 'base64')
        else if (typeof item.url === 'string' && /^https:\/\//u.test(item.url)) { try { bytes = await deps.download(item.url) } catch (e) { bytes = null } }
      }
      const kind = Buffer.isBuffer(bytes) && bytes.length <= MAX_BYTES ? videoKind(bytes) : null
      if (kind === null) return fail('The video was made (and paid) but the file that came back could not be read. Say so in one line.')

      const stem = slugOf(a.name) !== '' ? slugOf(a.name) : (slugOf(prompt.split(/\s+/u).slice(0, 5).join(' ')) || 'video')
      const stamp = now().toISOString().replace(/[-:]/gu, '').replace(/\.\d+Z$/u, '').replace('T', '-')
      const file = join(dir, stem + '-' + stamp + '.' + kind.ext)
      try {
        if (finishShot) {
          finishShot.checkFolder()
          await deps.io.writeFile(file, bytes, true)
        } else {
          await deps.io.mkdir(dir)
          await deps.io.writeFile(file, bytes)
        }
      } catch (e) {
        return fail('The video was made (and paid) but could not be written in the working folder. Say so in one line.')
      }

      const picked = available !== null ? available.find((m) => m.id === model) : undefined
      const price = picked !== undefined && picked.usd !== null ? costOf(picked.usd, billed) : null
      if (finishShot) {
        try {
          await finishShot(relative(cwd, file), bytes, billed)
          return { ok: true, text: `Studio recorded ${relative(cwd, file)} (${price} USD). Continue with studio_film status; deliver the finished film, not this intermediate file.` }
        } catch { return fail('A paid clip was written but its Studio receipt is uncertain. Stop; do not generate again.') }
      }
      let link = null
      if (typeof deps.keep === 'function') { try { link = await deps.keep({ name: basename(file), mime: kind.mime, bytes, title: dataLine(prompt, 80) }, exec) } catch (e) { link = null } }
      const lines = [
        'Made a ' + billed + '-second video with ' + dataLine(model, 60) + (ratio !== '' ? ' (' + ratio + ')' : '') + (price !== null ? ', ' + price + ' USD' : '') + ':',
        '- ' + relative(cwd, file) + (link !== null && link !== undefined && typeof link.link === 'string' ? ' — private link for the person, valid one hour: ' + link.link : ''),
        'Hand the file over with deliver_files.'
      ]
      return { ok: true, text: lines.join('\n') }
    }
  }
}

/** What a person reads when a gate asks about this tool: the video, never the arguments. */
export const videoShown = (args) => {
  const a = args !== null && typeof args === 'object' ? args : {}
  return 'Make a ' + (Number.isInteger(a.seconds) ? a.seconds : DEFAULT_SECONDS) + '-second video: ' + dataLine(a.prompt, 120)
}
