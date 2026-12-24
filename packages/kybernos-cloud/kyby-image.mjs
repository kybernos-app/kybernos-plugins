// Kaby makes a picture: `create_image` asks one of the account's picture models (the creation models of the server's catalogue, ADR 0003 § 11) through `POST /v1/images/generations`, writes the
// pictures as files in the working folder and says what it cost. Before this, nothing could: the server had no generation call and Kaby had no tool, so « make me an image » ended on a
// brief (measured through the MCP door, 2026-11-20). The server owns the price, the budget and the refusals; this file owns what a computer may ask (a bounded prompt, a size the
// providers take), where the bytes may land (inside the working folder, never elsewhere) and what Kaby is told back, in plain sentences. Pure: the network, the folder and the disk are
// given by `deps`, so the tool is tested without DSH and without a server.
import { basename, isAbsolute, join, relative, resolve } from 'node:path'
import { dataLine } from './kyby-identity.mjs'
import { cloudCreations, gpuCreations, gpuQuestion, pickCreation } from './creations.mjs'
import { sayGpuRefusal } from './gpu-media.mjs'

export const TOOL = 'create_image'
/** The most pictures one call may ask for (the server holds the budget for all of them before it starts, so it bounds the same). */
export const MAX_N = 4
export const MAX_PROMPT = 4000
/** One price covers at most this many pixels (the server refuses a larger picture: a provider charges by the megapixel). */
export const MAX_PIXELS = 1_600_000
export const DEFAULT_SIZE = '1024x1024'
export const DEFAULT_FOLDER = 'images'
const TIMEOUT_MS = 120_000

export const DESCRIPTION = 'Makes pictures with the account\'s own picture models and saves them as image files in the working folder: an illustration, a photo-like scene, a poster background, a logo sketch, '
  + 'a product shot. Use it for EVERY request for a picture instead of looking for another generator, writing code or drawing an SVG by hand. Describe the scene in "prompt" (subject, place, light, style; '
  + 'English works best; leave out any text to be written in the picture unless the person asked for it: models misspell). "n" asks 1 to ' + MAX_N + ' variants, each one is paid. "size" is WIDTHxHEIGHT '
  + '(default ' + DEFAULT_SIZE + ', each side 256 to 2048 and a multiple of 64, at most 1536x1024 in all). Leave "model" out: the person\'s own settings say whether to ask them, to let Auto Mode pick, or to always use one; give an id only when the person '
  + 'names a model, or asks for a cheaper or a better one (the answer to a wrong id lists the models). A model whose id starts with « kybernos-gpu/ » runs on a GPU, which may take a few minutes to start. The answer gives the file paths and the price; say both in one line, and hand the files over with deliver_files. '
  + 'If the answer says the budget is used up or no picture model exists, say so in one line and stop: do not look for another way.'

export const PARAMETERS = {
  prompt: { type: 'string', description: 'What the picture shows. Up to ' + MAX_PROMPT + ' characters.' },
  n: { type: 'integer', description: 'How many variants, 1 to ' + MAX_N + ' (default 1). Each one is paid.' },
  size: { type: 'string', description: 'WIDTHxHEIGHT, e.g. 1024x1024, 1536x1024 (landscape) or 1024x1536 (portrait). Default ' + DEFAULT_SIZE + '.' },
  model: { type: 'string', description: 'A picture model\'s id. Leave it out for the account\'s default.' },
  name: { type: 'string', description: 'A short name for the files (letters and digits). Default: the first words of the prompt.' },
  folder: { type: 'string', description: 'A folder of the working folder to put the files in (default "' + DEFAULT_FOLDER + '"). Relative only.' }
}

const out = () => ({
  schema: { type: 'object', additionalProperties: true, properties: { ok: { type: 'boolean' }, text: { type: 'string' } }, required: ['ok', 'text'] },
  render: (args, v) => [{ type: 'text', text: String(v.text) }]
})

const fail = (text) => ({ ok: false, text })

/** A label for a file name: letters and digits, lower case, hyphens between words. */
export const slugOf = (raw, max = 40) => String(raw ?? '')
  .normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase()
  .replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '').slice(0, max).replace(/-+$/u, '')

/** The kind of picture a run of bytes is, by its first bytes: `{ ext, mime }` or null (the file would be something else). */
export const imageKind = (b) => {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: 'png', mime: 'image/png' }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' }
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' }
  return null
}

/** `0.03` × 3 as the price of three pictures, written `0.09`: decimal strings in, decimal string out, no floating point. null when the price does not read. */
export const costOf = (usd, n) => {
  if (typeof usd !== 'string' || !/^\d{1,6}(?:\.\d{1,9})?$/u.test(usd)) return null
  const [whole, frac = ''] = usd.split('.')
  const nano = BigInt(whole + frac.padEnd(9, '0')) * BigInt(n)
  const text = nano.toString().padStart(10, '0')
  const intPart = text.slice(0, -9)
  const decimals = text.slice(-9).replace(/0+$/u, '').padEnd(2, '0')
  return intPart + '.' + decimals
}

/** How many creation models one catalogue read keeps for selection: the server's unpaged `GET /v1/models` answers up to 1000. Display lists keep their own smaller bounds. */
export const MAX_MODELS = 1000

/**
 * Whether an image or video model's provider(s) still need this workspace's acceptance, conservatively: the summary reports the worst provider, while the explicit provider list can show another
 * provider that is `accepted` or `not_required`. The server filters individual targets, so a mixed model with such a provider works; without that evidence, a required summary stays blocked.
 */
export const waitsForMediaAcceptance = (e) => {
  const pv = e !== null && typeof e === 'object' && e.provider !== null && typeof e.provider === 'object' ? e.provider : null
  if (pv === null) return false
  const providers = Array.isArray(pv.providers) ? pv.providers.filter((p) => typeof p?.id === 'string' && p.id.trim() !== '') : []
  const pending = new Set(providers.filter((p) => p.acceptance === 'required').map((p) => p.id))
  const alternative = pending.size > 0 && providers.some((p) => !pending.has(p.id) && (p.acceptance === 'accepted' || p.acceptance === 'not_required'))
  return (pv.acceptance === 'required' || pending.size > 0) && !alternative
}

/**
 * The creation models of one kind in a `GET /v1/models` answer, the server's own order first: `[{ id, name, usd, blocked }]`. `usd` is the price of one `unit` (image, second).
 * `blocked` is true when the model is outside the workspace plan (`available: false`) or its provider(s) wait for an acceptance with no explicit eligible provider.
 */
export const creationModels = (body, kind, unit) => {
  const rows = body !== null && typeof body === 'object' && Array.isArray(body.data) ? body.data : []
  const found = []
  for (const e of rows) {
    if (e === null || typeof e !== 'object' || e.kind !== kind || typeof e.id !== 'string' || e.id === '' || e.id.length > 120) continue
    const up = e.unit_pricing !== null && typeof e.unit_pricing === 'object' ? e.unit_pricing : null
    const blocked = e.available === false || waitsForMediaAcceptance(e)
    found.push({ id: e.id, name: typeof e.display_name === 'string' && e.display_name.trim() !== '' ? e.display_name.trim() : e.id, usd: up !== null && up.unit === unit && typeof up.usd === 'string' ? up.usd : null, blocked })
    if (e.available === false) found[found.length - 1].outsidePlan = true
    if (found.length >= MAX_MODELS) break
  }
  return found
}

/** The picture models of a `GET /v1/models` answer. */
export const pictureModels = (body) => creationModels(body, 'image', 'image')

/** What to tell Kaby about a provider the workspace has not accepted: who can lift it and where. Kaby itself never can. */
export const ACCEPTANCE_HELP = 'The person accepts that provider once for the workspace, in Settings › AI Providers and Models (the banner at the top, « Accept »); you cannot do it for them.'

/**
 * The list of models as Kaby reads it: the usable ones with their price, then the ids of those waiting for an acceptance. `line` writes one usable model; `max` bounds each part.
 */
export const modelsSentence = (models, line, max = 30) => {
  const usable = models.filter((m) => !m.blocked)
  const waiting = models.filter((m) => m.blocked && !m.outsidePlan)
  const parts = []
  parts.push('Usable now: ' + (usable.length === 0 ? 'none' : usable.slice(0, max).map(line).join('; ') + (usable.length > max ? '; and ' + (usable.length - max) + ' more' : '')) + '.')
  if (waiting.length > 0) parts.push('Waiting for the workspace to accept their provider: ' + waiting.slice(0, max).map((m) => dataLine(m.id, 60)).join(', ') + (waiting.length > max ? ' and ' + (waiting.length - max) + ' more' : '') + '. ' + ACCEPTANCE_HELP)
  if (models.some((m) => m.outsidePlan)) parts.push('Some models are outside the workspace plan.')
  return parts.join(' ')
}

export const topMediaChoices = (available, rankedIds, limit = 3) => {
  if (!Array.isArray(available)) return []
  const usable = available.filter((m) => !m.blocked)
  const out = []
  const seen = new Set()
  if (Array.isArray(rankedIds)) {
    for (const rid of rankedIds) {
      const m = usable.find((x) => x.id === rid)
      if (m && !seen.has(m.id)) { seen.add(m.id); out.push(m); if (out.length >= limit) return out }
    }
  }
  for (const m of usable) {
    if (!seen.has(m.id)) { seen.add(m.id); out.push(m); if (out.length >= limit) break }
  }
  return out
}

export const askModelPrompt = (choices, kindWord, line, why) => {
  const w = why !== null && typeof why === 'object' ? why : {}
  const said = choices.some((m) => typeof w[m.id] === 'string' && w[m.id] !== '')
  return 'No ' + kindWord + ' model was specified by the user. Nothing was generated and nothing was charged. ' +
    'Ask the user which model they want to use from these top ' + choices.length + ' AI Routing recommendations (put #1 as recommended), then call this tool again with the chosen "model" id' +
    (said ? '. After each model, say in a few words, in the user\'s language, why AI Routing ranks it there (the reason given after « why: »)' : '') + ':\n' +
    choices.map((m, i) => (i + 1) + '. ' + line(m) + (typeof w[m.id] === 'string' && w[m.id] !== '' ? ' — why: ' + dataLine(w[m.id], 160) : '')).join('\n')
}

/**
 * The model a call uses, and why not when there is none: `{ model }` or `{ error }`. `kindWord` is "picture" or "video". The one asked for if the catalogue has it and nothing blocks it;
 * with none asked for, if multiple usable models exist and `rankedIds` is provided (AI Routing), asks the user to pick among the top 3; otherwise uses the single/first usable model.
 */
export const chooseModel = (available, asked, kindWord, line, rankedIds) => {
  if (asked === '') {
    if (available === null) return { error: 'The ' + kindWord + ' models could not be read right now. Say so in one line.' }
    if (available.length === 0) return { error: 'This account has no ' + kindWord + ' model yet, so a ' + kindWord + ' cannot be made. Say so in one line and stop: do not look for another way.' }
    const usable = available.filter((m) => !m.blocked)
    if (usable.length === 0 && available.some((m) => m.outsidePlan)) return { error: 'No eligible ' + kindWord + ' model. ' + modelsSentence(available, line) }
    if (usable.length === 0) return { error: 'Every ' + kindWord + ' model of this account waits for the workspace to accept its provider. ' + ACCEPTANCE_HELP + ' Say so in one line and stop.' }
    if (Array.isArray(rankedIds) && usable.length > 1) {
      const top = topMediaChoices(available, rankedIds, 3)
      if (top.length > 1) return { error: askModelPrompt(top, kindWord, line, rankedIds.why) }
    }
    return { model: usable[0].id }
  }
  if (available === null) return { model: asked }
  // The exact id, else the one model whose id ends with what was asked (« minimax-h3 » for « minimax/minimax-h3 »), case aside.
  const low = asked.toLowerCase()
  const tails = available.filter((m) => m.id.toLowerCase().split('/').pop() === low)
  const found = available.find((m) => m.id === asked) || (tails.length === 1 ? tails[0] : undefined)
  if (found === undefined) return { error: '"' + dataLine(asked, 60) + '" is not a ' + kindWord + ' model of this account. ' + (available.length === 0 ? 'There is none yet.' : modelsSentence(available, line)) }
  if (found.outsidePlan) return { error: 'The requested ' + kindWord + ' model is not included in the workspace plan (model_not_in_plan). ' + modelsSentence(available, line) }
  if (found.blocked) return { error: '"' + dataLine(asked, 60) + '" cannot be used yet: the workspace has not accepted its provider. ' + modelsSentence(available, line) + ' Offer a usable model, or wait for the acceptance.' }
  return { model: found.id }
}

const priceLine = (m) => dataLine(m.id, 60) + (m.name !== m.id ? ' (' + dataLine(m.name, 40) + ')' : '') + (m.usd !== null ? ', ' + m.usd + ' USD a picture' : '')

/** The size, checked the way the server checks it: a sentence when it is wrong, null when it is fine. */
export const sizeProblem = (size) => {
  const m = /^(\d{3,4})x(\d{3,4})$/u.exec(size)
  if (m === null) return 'The size is WIDTHxHEIGHT, for example 1024x1024.'
  const w = Number(m[1])
  const h = Number(m[2])
  if (![w, h].every((v) => v >= 256 && v <= 2048 && v % 64 === 0)) return 'Each side of the size is 256 to 2048 and a multiple of 64 (1024x1024, 1536x1024).'
  if (w * h > MAX_PIXELS) return 'That size is larger than one price covers: 1536x1024 at most.'
  return null
}

/** What the server said, in a sentence for Kaby. `res` is `{ status, body }`; the server's own codes come first. */
export const sayRefusal = (res) => {
  const status = res !== null && res !== undefined && Number.isFinite(res.status) ? res.status : 0
  const err = res !== null && res !== undefined && res.body !== null && typeof res.body === 'object' && res.body.error !== null && typeof res.body.error === 'object' ? res.body.error : {}
  const code = typeof err.code === 'string' ? err.code : (res !== null && res !== undefined && res.body !== null && typeof res.body === 'object' && typeof res.body.error === 'string' ? res.body.error : '')
  const message = typeof err.message === 'string' ? dataLine(err.message, 200) : ''
  if (code === 'budget_not_configured') return 'The workspace budget is not configured (budget_not_configured). Ask the owner to check billing. Stop.'
  if (code === 'payment_past_due') return 'Payment is overdue (payment_past_due). Check billing before trying again. Stop.'
  if (code === 'extra_cap_exhausted') return 'The extra spending limit was reached (extra_cap_exhausted). Stop.'
  if (code === 'computer_budget_exhausted') return 'The cloud computer has reached its monthly model budget (computer_budget_exhausted). Stop.'
  if (code === 'model_not_in_plan') return 'This model is not included in the workspace plan (model_not_in_plan). Stop.'
  if (code === 'provider_not_allowed') return 'The workspace provider policy excludes this model (provider_not_allowed). Stop.'
  if (code === 'workspace_not_found') return 'The selected workspace is unavailable (workspace_not_found). Check the active workspace.'
  if (code === 'budget_held' || code === 'computer_budget_held') return 'Running requests have reserved the remaining budget (' + code + '). Wait for them to finish.'
  if (code === 'model_unavailable') return 'No deployment is available for this model (model_unavailable). Stop.'
  if (code === 'insufficient_quota' || status === 402) return 'The budget of this account is used up for now, so no picture was made and nothing was charged. Say so in one line and stop.'
  if (code === 'model_not_found' || status === 404) return 'That picture model does not exist on this account.'
  if (code === 'model_kind') return 'That model is not a picture model.'
  if (status === 400) return 'The server refused the request' + (message !== '' ? ': ' + message : '') + '. Nothing was charged.'
  if (code === 'provider_not_accepted') return 'The workspace has not accepted the provider of this model yet' + (message !== '' ? ' (' + message + ')' : '') + '. Nothing was charged. ' + ACCEPTANCE_HELP
  if (status === 401 || status === 403 || code === 'computer_route_not_allowed') return 'This account cannot make pictures from here (' + (code !== '' ? code : 'refused') + '). Say so in one line.'
  if (status === 429) return 'The picture service is busy right now: nothing was charged. Try once more in a minute.'
  if (status === 0) {
    // l6-robust-07: an unreadable 2xx or a client timeout may have already been billed by the server — never claim "nothing was charged" unless the request never got a reply.
    const transportErr = res !== null && res !== undefined && typeof res.error === 'string' ? res.error : ''
    if (transportErr === 'invalid_response' || /timeout|abort/i.test(transportErr)) {
      return 'The server answer could not be confirmed (' + transportErr + '). Check Usage before asking again — do not assume nothing was charged.'
    }
    return 'The server did not answer, so no picture was made and nothing was charged. Say so in one line.'
  }
  return 'The picture could not be made (' + (code !== '' ? code : 'http ' + status) + '). Nothing was charged. Say so in one line; do not look for another way.'
}

/** The GPU models of one kind, when the host can reach a GPU; an offer that cannot be read only leaves them out. */
export const gpuModels = async (deps, kind) => {
  if (typeof deps.gpuOffer !== 'function' || typeof deps.gpuRun !== 'function') return []
  try { const r = await deps.gpuOffer(); return r?.status === 200 ? gpuCreations(r.body, kind) : [] } catch (e) { return [] }
}

/** AI Routing's ranking for one request: kybernos-auto publishes it on a seam; undefined when it is not there. */
export const rankerOf = (deps, kind, prompt) => {
  const fn = typeof deps.recommend === 'function' ? deps.recommend : globalThis[Symbol.for('kybernos.recommendMedia')]
  return typeof fn === 'function' ? (options) => fn(kind, prompt, options) : undefined
}

/**
 * The tool. deps: `models()` and `generate(body, exec)` → `{ status, body }` (the host picks the account or the cloud computer's own token and never throws), `workingFolder(exec)` → the folder
 * a relative path starts from, or '' when it cannot be told, `io` `{ mkdir, writeFile }`, `now()` (optional), `keep(file, exec)` → `{ link }` or null (optional: puts a picture among the
 * person's own files and returns a private link to it; a failure never fails the tool). `settings()` (the shared settings.json), `gpuOffer()` and `gpuRun(task, signal)` (optional)
 * bring the person's choice for pictures (creations.mjs) and the GPUs.
 */
export function imageTool (deps) {
  const now = typeof deps.now === 'function' ? deps.now : () => new Date()
  return {
    name: TOOL,
    description: DESCRIPTION,
    parameters: { type: 'object', additionalProperties: false, properties: PARAMETERS, required: ['prompt'] },
    output: out(),
    async execute (args, exec) {
      const a = args !== null && typeof args === 'object' ? args : {}
      const prompt = typeof a.prompt === 'string' ? a.prompt.trim() : ''
      if (prompt === '') return fail('Say what the picture shows: "prompt" is empty.')
      if (prompt.length > MAX_PROMPT) return fail('The prompt is longer than ' + MAX_PROMPT + ' characters: shorten it.')
      const n = a.n === undefined || a.n === null ? 1 : a.n
      if (!Number.isInteger(n) || n < 1 || n > MAX_N) return fail('"n" is a whole number from 1 to ' + MAX_N + '.')
      const size = typeof a.size === 'string' && a.size.trim() !== '' ? a.size.trim().toLowerCase() : DEFAULT_SIZE
      const bad = sizeProblem(size)
      if (bad !== null) return fail(bad)
      const folderGiven = typeof a.folder === 'string' && a.folder.trim() !== '' ? a.folder.trim() : DEFAULT_FOLDER
      const cwd = await Promise.resolve(deps.workingFolder(exec)).catch(() => '')
      if (typeof cwd !== 'string' || cwd === '') return fail('There is no working folder to put the pictures in.')
      const dir = resolve(cwd, folderGiven)
      const rel = relative(cwd, dir)
      if (isAbsolute(folderGiven) || rel.startsWith('..') || isAbsolute(rel)) return fail('The pictures go inside the working folder: give a relative folder, or none.')

      // The model: if not specified by the user, ask AI Routing for the top 3 picture models so the agent asks the user which one to use.
      let catalogue = null
      const gpuListed = gpuModels(deps, 'image')
      try { catalogue = await deps.models() } catch (e) { catalogue = null }
      const available = catalogue !== null && catalogue !== undefined && catalogue.status === 200 ? cloudCreations(catalogue.body, 'image') || [] : null
      const asked = typeof a.model === 'string' ? a.model.trim() : ''
      const chosen = await pickCreation({ kind: 'image', asked, cloud: available, gpu: await gpuListed, settings: deps.settings?.(), line: priceLine, rank: rankerOf(deps, 'image', prompt) })
      if (chosen.error !== undefined) return fail(chosen.error)
      const model = chosen.model
      const onGpu = chosen.entry?.gpu === true ? chosen.entry : null

      const listed = available !== null ? available.find((m) => m.id === model) : undefined
      if (typeof deps.confirmPaid === 'function' && !(listed !== undefined && listed.usd !== null && Number(listed.usd) === 0)) {
        const quote = listed !== undefined && listed.usd !== null ? costOf(listed.usd, n) : null
        const name = dataLine(model, 60)
        const many = [n + (n > 1 ? ' pictures' : ' picture'), n + (n > 1 ? ' images' : ' image')]
        let yes = false
        try { yes = onGpu !== null ? await deps.confirmPaid(exec, 'create_image', ...gpuQuestion(onGpu, ...many)) : await deps.confirmPaid(exec, 'create_image', n + (n > 1 ? ' pictures' : ' picture') + ' with ' + name + (quote !== null ? ', ' + quote + ' USD.' : ', price not known.'), n + (n > 1 ? ' images' : ' image') + ' avec ' + name + (quote !== null ? ', ' + quote.replace('.', ',') + ' USD.' : ', prix inconnu.')) } catch (e) { yes = false }
        if (yes !== true || (exec && exec.signal && exec.signal.aborted)) return fail('The person did not allow this picture. Nothing was sent and nothing was charged. Do not retry.')
      }

      let res
      let gpuSeconds = null
      if (onGpu !== null) {
        const made = await deps.gpuRun({ capability: 'image', model: onGpu.model, ...(onGpu.instance !== undefined ? { instance: onGpu.instance } : {}), body: { prompt, size, n } }, exec?.signal)
        if (made.ok !== true) return fail(sayGpuRefusal(made))
        gpuSeconds = made.seconds
        try { res = { status: 200, body: JSON.parse(made.bytes.toString('utf8')) } } catch (e) { res = { status: 200, body: null } }
      } else { try { res = await deps.generate({ model, prompt, n, size }, exec) } catch (e) { res = { status: 0, body: null } } }
      if (res === null || res === undefined || res.status !== 200) {
        const said = sayRefusal(res)
        return fail(available !== null && /provider of this model/u.test(said) ? said + ' ' + modelsSentence(available.filter((m) => m.id !== model), priceLine) : said)
      }
      const data = res.body !== null && typeof res.body === 'object' && Array.isArray(res.body.data) ? res.body.data : []
      const pictures = []
      for (const item of data.slice(0, n)) {
        const b64 = item !== null && typeof item === 'object' && typeof item.b64_json === 'string' ? item.b64_json : ''
        const bytes = b64 === '' ? null : Buffer.from(b64, 'base64')
        const kind = bytes === null ? null : imageKind(bytes)
        if (bytes !== null && kind !== null) pictures.push({ bytes, kind })
      }
      if (pictures.length === 0) return fail('The server answered, but with no picture that could be read. Say so in one line.')

      const stem = slugOf(a.name) !== '' ? slugOf(a.name) : (slugOf(prompt.split(/\s+/u).slice(0, 5).join(' ')) || 'image')
      const stamp = now().toISOString().replace(/[-:]/gu, '').replace(/\.\d+Z$/u, '').replace('T', '-')
      const saved = []
      try {
        await deps.io.mkdir(dir)
        let i = 0
        for (const p of pictures) {
          i += 1
          const file = join(dir, stem + '-' + stamp + (pictures.length > 1 ? '-' + i : '') + '.' + p.kind.ext)
          await deps.io.writeFile(file, p.bytes)
          saved.push({ file, rel: relative(cwd, file), kind: p.kind, bytes: p.bytes })
        }
      } catch (e) {
        return fail('The pictures were made (and paid) but could not be written in the working folder. Say so in one line.')
      }

      const picked = available !== null ? available.find((m) => m.id === model) : undefined
      const price = picked !== undefined && picked.usd !== null ? costOf(picked.usd, pictures.length) : null
      const lines = ['Made ' + pictures.length + ' picture' + (pictures.length > 1 ? 's' : '') + ' with ' + dataLine(model, 160) + ' (' + size + ')' + (price !== null ? ', ' + price + ' USD' : (gpuSeconds !== null ? ', ' + gpuSeconds + ' s of GPU' : '')) + ':']
      for (const s of saved) {
        let link = null
        if (typeof deps.keep === 'function') { try { link = await deps.keep({ name: basename(s.file), mime: s.kind.mime, bytes: s.bytes, title: dataLine(prompt, 80) }, exec) } catch (e) { link = null } }
        lines.push('- ' + s.rel + (link !== null && link !== undefined && typeof link.link === 'string' ? ' — private link for the person, valid one hour: ' + link.link : ''))
      }
      if (chosen.note !== undefined) lines.push(chosen.note)
      lines.push('Hand the files over with deliver_files.')
      return { ok: true, text: lines.join('\n') }
    }
  }
}

/** What a person reads when a gate asks about this tool: the picture, never the bytes. */
export const imageShown = (args) => {
  const a = args !== null && typeof args === 'object' ? args : {}
  return 'Make ' + (Number.isInteger(a.n) && a.n > 1 ? a.n + ' pictures' : 'a picture') + ': ' + dataLine(a.prompt, 120)
}
