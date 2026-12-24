// Kaby makes a short video: `create_video` asks one of the account's video models (the creation models of kind `video` in the server's catalogue, priced by the second) through
// `POST /v1/videos/generations`, writes the clip in the working folder and says what it cost. The twin of kyby-image.mjs: the server owns the price, the budget, the wait on the provider and
// the refusals; this file owns the duration and local reference checks and where the clip may land.
// Pure: the network, the folder and the disk are given by `deps`, so the tool is tested without DSH and without a server.
import { basename, isAbsolute, join, relative, resolve } from 'node:path'
import { dataLine } from './kyby-identity.mjs'
import { costOf, creationModels, gpuModels, imageKind, modelsSentence, rankerOf, sayRefusal as sayImageRefusal, slugOf } from './kyby-image.mjs'
import { cloudCreations, gpuQuestion, pickCreation } from './creations.mjs'
import { sayGpuRefusal } from './gpu-media.mjs'
import { constants } from 'node:fs'
import { createHash } from 'node:crypto'

export const TOOL = 'create_video'
export const MAX_PROMPT = 4000
export const MAX_SECONDS = 10
const HEYGEN_MAX = 15
const MAX_PICTURES = 9
const MAX_REFERENCE_BYTES = 204 * 1024
export const DEFAULT_SECONDS = 5
export const RATIOS = ['16:9', '9:16', '1:1']
export const DEFAULT_FOLDER = 'videos'
/** A clip larger than this is not written (a few seconds of video are a few megabytes). */
export const MAX_BYTES = 200 * 1024 * 1024

export const DESCRIPTION = 'Makes a short video clip with the account\'s own video models and saves it as a video file in the working folder: a product teaser, a '
  + 'background loop, a social clip. Use it for EVERY request for a video instead of looking for another generator or writing code. Describe the shot in "prompt" (subject, action, camera, light, style; '
  + 'English works best; no text to be written in the picture unless asked). Each second is paid. Never omit requested references or shorten a clip on refusal. "aspect_ratio" is 16:9 '
  + '(landscape), 9:16 (vertical, for TikTok or Reels) or 1:1. Leave "model" out unless the person named one: their own settings say whether to ask them, to let Auto Mode pick, or to always use one. A model whose id starts with « kybernos-gpu/ » runs on a GPU. A video takes one to a few minutes to make. The answer gives the file path '
  + 'and the price; say both in one line, and hand the file over with deliver_files. If the answer says the budget is used up or no video model exists, say so in one line and stop: do not look for another way. '
  + 'For a finished film or a multi-shot edit when studio_film is available, start there and generate only its authorized shots here. Do not deliver the intermediate clips.'

export const PARAMETERS = {
  studio_shot: { type: 'string', description: 'Only for a film in Studio: pass the one-use reference from studio_film unchanged, along with its exact shot arguments. Never retry a failed shot.' },
  prompt: { type: 'string', description: 'What the video shows. Up to ' + MAX_PROMPT + ' characters.' },
  seconds: { type: 'integer', description: 'Whole seconds (default 5): 5–15 for heygen-video-1, 1–10 otherwise.' },
  reference_images: { type: 'array', items: { type: 'string' }, description: 'HeyGen Video 1 only: 1–9 ordered local JPEG/PNG paths relative to this chat (204 KiB total). Sent to the provider after approval. Use <Picture 1>, <Picture 2> etc. in the prompt.' },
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

// Read the exact, bounded bytes we ask to send. Reject hidden files, links and special files.
export async function videoPictures (fs, cwd, paths) {
  if (!Array.isArray(paths) || !paths.length || paths.length > MAX_PICTURES || !cwd) throw Error('references')
  const root = await fs.realpath(cwd)
  const result = []
  let room = MAX_REFERENCE_BYTES
  for (const name of paths) {
    if (typeof name !== 'string' || name.length > 200 || !/^[\p{L}\p{N} _./-]+\.(?:png|jpe?g)$/iu.test(name) || name.split('/').some(part => !part || part.startsWith('.'))) throw Error('path')
    const file = resolve(root, name)
    if (isAbsolute(name) || isAbsolute(relative(root, file)) || relative(root, file).startsWith('..') || await fs.realpath(file) !== file) throw Error('path')
    const fd = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const st = await fd.stat()
      if (!st.isFile() || st.nlink !== 1 || st.size < 8 || st.size > room || await fs.realpath(file) !== file) throw Error('file')
      const verified = await fs.stat(file)
      if (verified.dev !== st.dev || verified.ino !== st.ino) throw Error('changed')
      const bytes = Buffer.alloc(st.size)
      if ((await fd.read(bytes, 0, st.size, 0)).bytesRead !== st.size) throw Error('read')
      const ext = imageKind(bytes)?.ext
      if (ext !== (/\.png$/iu.test(name) ? 'png' : 'jpg') || (ext === 'png' && bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')) throw Error('format')
      result.push(bytes.toString('base64'))
      room -= bytes.length
    } finally { await fd.close() }
  }
  return result
}

// Studio can bind consent to the same bytes and order as the provider request
// without having to duplicate the file checks or retain any base64 payloads.
export const pictureHashes = pictures => pictures.map(b64 => createHash('sha256').update(b64, 'base64').digest('hex'))

/** The kind of video a run of bytes is, by its first bytes: `{ ext, mime }` or null. */
export const videoKind = (b) => {
  if (b.length >= 12 && b.toString('latin1', 4, 8) === 'ftyp') return b.toString('latin1', 8, 10) === 'qt' ? { ext: 'mov', mime: 'video/quicktime' } : { ext: 'mp4', mime: 'video/mp4' }
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { ext: 'webm', mime: 'video/webm' }
  return null
}

const heygenModel = id => id === 'heygen-video-1' || id === 'heygen/heygen-video-1'

// Only the server knows the actual billed rates. Never reconstruct them from a
// provider list or treat a missing reference rate as the text-only rate.
export function videoRates (row) {
  if (!heygenModel(row?.id) || row.kind !== 'video') return {}
  const ref = row.video_reference_pricing
  if (row.video_references !== 'heygen-v2' || row.video_resolution !== '768p' ||
    row.unit_pricing?.unit !== 'second' || !costOf(row.unit_pricing.usd, 1) ||
    ref?.unit !== 'second' || !costOf(ref.usd, 1)) return {}
  return { resolution: row.video_resolution, referenceUsd: ref.usd }
}

export const videoModels = body => creationModels(body, 'video', 'second').map(m => {
  if (!heygenModel(m.id)) return m
  const rows = body.data.filter(row => row?.kind === 'video' && row.id === m.id)
  const rates = rows.length === 1 ? videoRates(rows[0]) : {}
  return rates.resolution ? { ...m, ...rates } : { ...m, usd: null }
})

const priceLine = (m) => dataLine(m.id, 60) + (m.name !== m.id ? ' (' + dataLine(m.name, 40) + ')' : '') + (m.usd !== null ? ', ' + m.usd + ' USD a second' : '') +
  (m.referenceUsd ? ` for text, ${m.referenceUsd} USD a second with references (${m.resolution})` : '')

/** What the server said, in a sentence for Kaby: the picture sentences, said of a video. */
export const sayRefusal = (res) => {
  const status = res !== null && res !== undefined && Number.isFinite(res.status) ? res.status : 0
  if (status === 409 && res.body?.error?.code === 'unit_price_changed') return 'The video quote changed. No generation started. Stop and request a new quote.'
  if (status === 504) return 'The video took too long to make, so nothing was charged. Say so in one line; the person may try once more later.'
  return sayImageRefusal(res).replace(/pictures?/gu, (w) => (w === 'pictures' ? 'videos' : 'video'))
}

/**
 * The tool. deps: `models()` and `generate(body, exec)` → `{ status, body }` (never throws), `download(url)` → a Buffer or null (a clip the provider hands back by address),
 * `workingFolder(exec)`, `io` `{ mkdir, writeFile }`, `now()` (optional), `keep(file, exec)` → `{ link }` or null (optional).
 */
export function videoTool (deps) {
  const now = typeof deps.now === 'function' ? deps.now : () => new Date()
  const fileOf = (a, prompt, dir, kind) => {
    const stem = slugOf(a.name) !== '' ? slugOf(a.name) : (slugOf(prompt.split(/\s+/u).slice(0, 5).join(' ')) || 'video')
    const stamp = now().toISOString().replace(/[-:]/gu, '').replace(/\.\d+Z$/u, '').replace('T', '-')
    return join(dir, stem + '-' + stamp + '.' + kind.ext)
  }
  /** A clip on a GPU: billed by the time the GPU works, so there is no quote. Studio's shots and reference images need one, and are never made here. */
  const onGpu = async (chosen, { a, exec, prompt, seconds, ratio, refs, cwd, dir, rel }) => {
    const m = chosen.entry
    if (refs !== undefined) return fail('A GPU model takes no reference images here. Nothing was sent.')
    if (a.studio_shot !== undefined || /^studio-film-/i.test(rel)) return fail('A Studio shot needs a model with a price per second. No generation started. Stop and check studio_film status.')
    if (seconds > MAX_SECONDS) return fail('A GPU model makes clips of 1 to ' + MAX_SECONDS + ' seconds here.')
    let yes = false
    try { yes = await deps.confirmPaid(exec, TOOL, ...gpuQuestion(m, 'A ' + seconds + ' s video', 'Une vidéo de ' + seconds + ' s')) } catch { /* No approval channel: stop. */ }
    if (yes !== true || exec?.signal?.aborted) return fail('The person did not allow this video. Nothing was sent and nothing was charged. Do not retry.')
    const made = await deps.gpuRun({ capability: 'video', model: m.model, ...(m.instance !== undefined ? { instance: m.instance } : {}), body: { prompt, seconds, ...(ratio !== '' ? { aspect_ratio: ratio } : {}) } }, exec?.signal)
    if (made.ok !== true) return fail(sayGpuRefusal(made))
    const kind = videoKind(made.bytes)
    if (kind === null) return fail('The GPU answered, but with no video that could be read. Its time may be billed. Say so in one line.')
    const file = fileOf(a, prompt, dir, kind)
    try { await deps.io.mkdir(dir); await deps.io.writeFile(file, made.bytes) } catch { return fail('The video was made (and paid) but could not be written in the working folder. Say so in one line.') }
    let link = null
    if (typeof deps.keep === 'function') { try { link = await deps.keep({ name: basename(file), mime: kind.mime, bytes: made.bytes, title: dataLine(prompt, 80) }, exec) } catch { link = null } }
    return { ok: true, text: [
      'Made a ' + seconds + '-second video with ' + dataLine(m.id, 160) + (ratio !== '' ? ' (' + ratio + ')' : '') + (made.seconds !== null ? ', ' + made.seconds + ' s of GPU' : '') + ':',
      '- ' + relative(cwd, file) + (typeof link?.link === 'string' ? ' — private link for the person, valid one hour: ' + link.link : ''),
      ...(chosen.note !== undefined ? [chosen.note] : []),
      'Hand the file over with deliver_files.'
    ].join('\n') }
  }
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
      if (!Number.isInteger(seconds) || seconds < 1 || seconds > HEYGEN_MAX) return fail('Use whole seconds, up to 15 for HeyGen or 10 otherwise.')
      const refs = a.reference_images
      if (refs !== undefined && (!Array.isArray(refs) || !refs.length || refs.length > MAX_PICTURES)) return fail('Give 1–9 local reference images.')
      const ratio = typeof a.aspect_ratio === 'string' ? a.aspect_ratio.trim() : ''
      if (ratio !== '' && !RATIOS.includes(ratio)) return fail('"aspect_ratio" is one of ' + RATIOS.join(', ') + '.')
      const folderGiven = typeof a.folder === 'string' && a.folder.trim() !== '' ? a.folder.trim() : DEFAULT_FOLDER
      const cwd = await Promise.resolve(deps.workingFolder(exec)).catch(() => '')
      if (typeof cwd !== 'string' || cwd === '') return fail('There is no working folder to put the video in.')
      const dir = resolve(cwd, folderGiven)
      const rel = relative(cwd, dir)
      if (isAbsolute(folderGiven) || rel.startsWith('..') || isAbsolute(rel)) return fail('The video goes inside the working folder: give a relative folder, or none.')

      let catalogue = null
      const gpuListed = gpuModels(deps, 'video')
      try { catalogue = await deps.models() } catch (e) { catalogue = null }
      const available = catalogue !== null && catalogue !== undefined && catalogue.status === 200 ? cloudCreations(catalogue.body, 'video') || [] : null
      const asked = typeof a.model === 'string' ? a.model.trim() : ''
      if (refs && !asked) return fail('Specify model "heygen-video-1" for a reference video. No files were sent.')
      const chosen = await pickCreation({ kind: 'video', asked, cloud: available, gpu: await gpuListed, settings: deps.settings?.(), line: priceLine, rank: rankerOf(deps, 'video', prompt) })
      if (chosen.error !== undefined) return fail(chosen.error)
      const model = chosen.model
      if (chosen.entry?.gpu === true) return await onGpu(chosen, { a, exec, prompt, seconds, ratio, refs, cwd, dir, rel })
      const heygen = heygenModel(model)
      if (heygen ? seconds < 5 : seconds > MAX_SECONDS) return fail(heygen ? 'HeyGen accepts 5–15 seconds.' : 'Only HeyGen Video 1 supports more than 10 seconds here.')
      const body = { model, prompt, duration: seconds, ...(ratio !== '' ? { aspect_ratio: ratio } : {}) }
      const picked = available?.find(m => m.id === model && !m.blocked)
      const unit = refs ? picked?.referenceUsd : picked?.usd
      const quote = costOf(unit, seconds)
      if (!quote || (heygen && !picked?.resolution)) return fail('No confirmed price for this video mode. Nothing was sent. Do not retry or change the request.')
      if (picked.resolution) body.expected_unit_usd = unit
      const inStudio = a.studio_shot !== undefined || /^studio-film-/i.test(rel)
      const claimArgs = () => {
        const { reference_images: pictures, ...request } = body
        return [exec, a.studio_shot, {
          ...request, unit, cwd, folder: folderGiven, name: a.name, resolution: picked.resolution,
          ...(pictures ? { referencePaths: refs, referenceHashes: pictureHashes(pictures) } : {})
        }]
      }
      const studioError = 'Studio could not verify this shot, its approval, or its price. No generation started. Stop and check studio_film status.'
      if (refs !== undefined || seconds > MAX_SECONDS) {
        if (refs) {
          try { body.reference_images = await videoPictures(deps.referenceFs, cwd, refs) } catch { return fail('Use regular JPEG/PNG files inside the working folder, no links and at most 204 KiB combined. Nothing was sent.') }
        }
        if (inStudio) {
          try { await globalThis[Symbol.for('kybernos.filmShot')].preflight(...claimArgs()) } catch { return fail(studioError) }
        }
        const detail = refs
          ? { fr: 'Envoyer au fournisseur : ', en: 'Send to provider: ' }
          : { fr: 'Texte seul.', en: 'Text only.' }
        const files = refs ? refs.join(', ') : ''
        const reason = `HeyGen Video 1 · ${picked.resolution} · ${seconds}s · ${quote} USD. ${detail.en}${files}`
        const reasonFr = `HeyGen Video 1 · ${picked.resolution} · ${seconds} s · ${quote.replace('.', ',')} USD. ${detail.fr}${files}`
        let allowed = false
        try { allowed = await deps.confirmVideo(exec, reason, reasonFr) } catch { /* No approval channel: stop. */ }
        if (allowed !== true || exec?.signal?.aborted) return fail('No approval for this clip. Nothing was sent. Do not retry.')
        // A card may sit for minutes. Recheck the supported request and unit price before sending the approved bytes.
        let current
        try {
          const fresh = await deps.models()
          if (fresh.status === 200) current = videoModels(fresh.body).find(m => m.id === model && !m.blocked)
        } catch { /* No fresh quote: stop. */ }
        if (exec?.signal?.aborted || current?.resolution !== picked.resolution || (refs ? current.referenceUsd : current.usd) !== unit) return fail('The supported model or price could not be reconfirmed. Nothing was sent.')
      }
      // The longer or referenced clips asked above; every other paid clip asks when « Ask before a paid image or video » is on.
      else if (!inStudio && Number(unit) !== 0 && typeof deps.confirmPaid === 'function') {
        const name = dataLine(model, 60)
        let yes = false
        try { yes = await deps.confirmPaid(exec, 'create_video', name + ' · ' + seconds + ' s · ' + quote + ' USD.', name + ' · ' + seconds + ' s · ' + quote.replace('.', ',') + ' USD.') } catch { /* No approval channel: stop. */ }
        if (yes !== true || exec?.signal?.aborted) return fail('The person did not allow this video. Nothing was sent and nothing was charged. Do not retry.')
      }
      let finishShot
      if (inStudio) {
        try {
          finishShot = await globalThis[Symbol.for('kybernos.filmShot')](...claimArgs())
          if (typeof finishShot !== 'function' || exec?.signal?.aborted) throw new Error()
        } catch { return fail(studioError) }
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

      const file = fileOf(a, prompt, dir, kind)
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

      const price = costOf(unit, billed)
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
        ...(chosen.note !== undefined ? [chosen.note] : []),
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
