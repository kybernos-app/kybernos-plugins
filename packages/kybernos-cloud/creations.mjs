// Which model makes a picture, a video or a sound: the « Creations » part of the composer's panel, on the host side. The person sets each kind on its own (Ask me, Auto among the models that
// carry the « A », Always one) in the shared settings.json (`routingCreations`, written by kybernos-auto); this file reads that choice, puts the account's cloud models and the models of
// its GPUs in one list, and answers the model a call uses or the sentence that says why there is none. Pure: the catalogue, the GPU offer and the ranking are given by the caller.
import { chooseModel, askModelPrompt, creationModels, topMediaChoices } from './kyby-image.mjs'
import { videoModels } from './kyby-video.mjs'
import { dataLine } from './kyby-identity.mjs'
import { GPU_ROUTE } from './gpu-route.mjs'

export const CLOUD_ROUTE = 'kybernos'
export const CREATION_KINDS = ['image', 'video', 'audio']
export const CREATION_MODES = ['ask', 'auto', 'one']
/** How many models of a kind carry the « A » while the person has set none (Miled, 2026-12-24: two models a kind). */
export const AUTO_DEFAULT = 2
/** What a server GPU model is for, by kind: a voice and a music are both a sound. */
const CAPABILITIES = { image: ['image'], video: ['video'], audio: ['audio', 'music'] }
const WORD = { image: 'picture', video: 'video', audio: 'audio' }
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu

const object = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {})
const text = (v, max = 120) => (typeof v === 'string' && v.trim() !== '' && v.length <= max ? v.trim() : '')

/** The settings key of a model: its route, then its id (`kybernos/flux-2-dev`, `kybernos-gpu/qwen-image-2512`). A GPU entry's id already carries its route. */
export const keyOf = (id) => (id.startsWith(GPU_ROUTE + '/') ? id : CLOUD_ROUTE + '/' + id)
export const idOfKey = (key) => (key.startsWith(CLOUD_ROUTE + '/') ? key.slice(CLOUD_ROUTE.length + 1) : key)

/** The person's choice for one kind: `{ mode, models, one }`; `models` is null while they never touched the « A » (the two best are then used). */
export const ruleOf = (settings, kind) => {
  const r = object(object(object(settings).routingCreations)[kind])
  const models = Array.isArray(r.models) ? [...new Set(r.models.filter((k) => text(k, 200) !== ''))] : null
  const one = text(r.one, 200)
  const mode = CREATION_MODES.includes(r.mode) ? r.mode : 'ask'
  return { mode: mode === 'one' && one === '' ? 'ask' : mode, models, one }
}

/** « Only models that are… » of Auto Mode, which holds for creations too. */
export const filtersOf = (settings) => {
  const s = object(settings)
  return { free: s.routingFreeOnly === true, local: s.routingLocalOnlyAuto === true || s.routingPrivateAll === true, zdr: s.routingZdrAll === true, europe: s.routingEuOnly === true }
}

/** Whether a model fits those filters. A GPU of the workspace counts as one of the person's machines, as for the chat models. */
export const fits = (m, f) => (f.free !== true || m.free === true) && (m.gpu === true || (f.local !== true && (f.zdr !== true || m.zdr === true) && (f.europe !== true || m.europe === true)))

/** The cloud models of one kind, with the facts the filters read. `speech` models are listed by the server, which has no route to run them yet: shown, never used. */
export const cloudCreations = (body, kind) => {
  if (body === null || typeof body !== 'object') return null
  const rows = Array.isArray(body.data) ? body.data : []
  const list = kind === 'image' ? creationModels(body, 'image', 'image') : (kind === 'video' ? videoModels(body) : creationModels(body, 'speech', 'thousand_characters'))
  return list.map((m) => {
    const row = rows.find((e) => object(e).id === m.id && e.kind === (kind === 'audio' ? 'speech' : kind)) || {}
    const reason = kind === 'audio' ? 'no_route' : (m.outsidePlan ? 'plan' : (m.blocked ? 'acceptance' : null))
    return { ...m, ...(kind === 'audio' ? { blocked: true, capability: 'audio' } : {}), free: m.usd !== null && Number(m.usd) === 0, zdr: row.zero_retention === true, europe: row.region === 'eu', ...(reason !== null ? { reason } : {}) }
  })
}

/** Why the Kybernos GPU, or a model on it, cannot take a task now. Null: it can. */
const gpuReason = (offer, model, own) => {
  if (offer.may_use === false) return 'gpu_team'
  if (Array.isArray(offer.allowed_models) && offer.allowed_models.length > 0 && !offer.allowed_models.includes(model.id)) return 'gpu_team'
  if (own) return null
  if (offer.kybernos_allowed === false) return 'gpu_team'
  if (offer.enabled !== true) return 'gpu_off'
  if (model.not_served === true || model.available === false) return 'gpu_not_served'
  return offer.start_blocked === true ? 'gpu_credit' : null
}

/** The models of one kind that run on a GPU (`GET /v1/gpu/offer`): on the Kybernos GPU, then on each GPU of the workspace that holds them. */
export const gpuCreations = (offer, kind) => {
  const o = object(offer)
  const models = (Array.isArray(o.models) ? o.models : []).filter((m) => text(object(m).id) !== '' && CAPABILITIES[kind].includes(m.capability))
  const entry = (m, more) => ({
    name: text(m.name, 80) || m.id, usd: null, gpu: true, model: m.id, capability: m.capability, free: false, zdr: true, europe: true,
    ...(text(m.licence, 200) !== '' ? { licence: m.licence } : {}), ...(Number.isFinite(m.start_seconds) ? { startSeconds: m.start_seconds } : {}), ...more
  })
  const out = models.map((m) => {
    const reason = gpuReason(o, m, false)
    return entry(m, { id: GPU_ROUTE + '/' + m.id, blocked: reason !== null, ...(reason !== null ? { reason } : {}), centsPerHour: Number.isFinite(m.from_cents_per_hour) ? m.from_cents_per_hour : null })
  })
  for (const i of Array.isArray(o.instances) ? o.instances : []) {
    if (!UUID.test(String(object(i).id)) || !Array.isArray(i.models)) continue
    for (const m of models.filter((x) => i.models.includes(x.id))) {
      const reason = i.state === 'paused' ? 'gpu_paused' : gpuReason(o, m, true)
      out.push(entry(m, { id: GPU_ROUTE + '/' + m.id + '@' + i.id, instance: i.id, instanceName: text(i.name, 80) || 'GPU', blocked: reason !== null, ...(reason !== null ? { reason } : {}), centsPerHour: null }))
    }
  }
  return out
}

const REASONS = {
  acceptance: 'the workspace has not accepted its provider',
  plan: 'it is outside the workspace plan (model_not_in_plan)',
  no_route: 'Kybernos Cloud lists it but cannot run it yet',
  gpu_team: 'the team\'s rules do not allow it',
  gpu_off: 'the Kybernos GPU is not available for now',
  gpu_not_served: 'no GPU runs it for now',
  gpu_credit: 'the GPU balance is too low to start a task: the person tops it up in My account',
  gpu_paused: 'its GPU is paused'
}
export const reasonText = (m) => REASONS[m.reason] || 'it cannot be used now'

/** The price of a GPU model in words: a GPU is billed by the time it works, so a task has no price in advance. */
export const gpuPrice = (m) => (m.instance !== undefined ? 'on the person\'s own GPU « ' + dataLine(m.instanceName, 60) + ' », billed by its provider by the second'
  : 'on the Kybernos GPU, billed by the second' + (m.centsPerHour !== null ? ' (from ' + (m.centsPerHour / 100).toFixed(2) + ' USD an hour)' : ''))
export const gpuLine = (m) => dataLine(m.id, 160) + (m.name !== m.model ? ' (' + dataLine(m.name, 40) + ')' : '') + ', ' + gpuPrice(m)

// [fr, en] rows.
const ON_GPU = {
  own: ['{x} avec {m}, sur ton GPU « {g} », facturé à la seconde par ton fournisseur.', '{x} with {m}, on your own GPU « {g} », billed by its provider by the second.'],
  kybernos: ['{x} avec {m}, sur le GPU Kybernos, facturé à la seconde.', '{x} with {m}, on the Kybernos GPU, billed by the second.'],
  from: ['{x} avec {m}, sur le GPU Kybernos, facturé à la seconde (à partir de {p} USD l’heure).', '{x} with {m}, on the Kybernos GPU, billed by the second (from {p} USD an hour).'],
}
const WHAT = {
  video: ['Une vidéo de {n} s', 'A {n} s video'],
  music: ['{n} s de musique', '{n} s of music'],
  voice: ['Une voix pour {n} caractères', 'A voice for {n} characters'],
}
/** What a paid task makes, in words: `[en, fr]`, for `gpuQuestion`. */
export const paidWhat = (kind, n) => [WHAT[kind][1], WHAT[kind][0]].map((x) => x.replace('{n}', () => String(n)))
/** The question asked before a paid task on a GPU, in both languages: `what` is said first (« 2 pictures », « 2 images »). */
export const gpuQuestion = (m, what, whatFr) => {
  const row = ON_GPU[m.instance !== undefined ? 'own' : m.centsPerHour !== null ? 'from' : 'kybernos']
  const price = m.centsPerHour !== null ? (m.centsPerHour / 100).toFixed(2) : ''
  const fill = (text, x, p) => text.replace('{x}', () => x).replace('{m}', () => dataLine(m.name, 60)).replace('{g}', () => dataLine(m.instanceName, 60)).replace('{p}', () => p)
  return [fill(row[1], what, price), fill(row[0], whatFr, price.replace('.', ','))]
}

const find = (list, asked) => {
  const low = asked.toLowerCase()
  const exact = list.find((m) => m.id.toLowerCase() === low)
  if (exact !== undefined) return exact
  // A GPU model said by its own name (« qwen-image-2512 »): the Kybernos GPU's when it can run it, else the workspace's GPU that can.
  const same = list.filter((m) => m.model !== undefined && m.model.toLowerCase() === low)
  return same.find((m) => !m.blocked) || same[0]
}

/**
 * The model a creation uses: `{ model, entry, note? }`, or `{ error }`, a sentence for Kaby.
 * `asked` is the model named in the request: it always wins over the settings. `cloud` is null when the catalogue could not be read. `rank({ among, extra, limit })` answers the ids AI Routing
 * ranks (best first, with `.why`), or null when AI Routing is not there. `capability` narrows the sounds to a voice (`audio`) or a music (`music`).
 */
export async function pickCreation ({ kind, asked = '', cloud, gpu = [], settings = {}, line, rank, capability }) {
  const word = WORD[kind]
  const said = (m) => (m.gpu ? gpuLine(m) : line(m))
  const doing = capability === 'music' ? 'music' : (capability === 'audio' ? 'voice' : word)
  const right = (m) => capability === undefined || m.capability === capability
  const all = (cloud || []).concat(gpu)
  const usable = all.filter((m) => !m.blocked && right(m))
  const refused = (m) => '"' + dataLine(m.id, 160) + '" ' + (right(m) ? 'cannot be used: ' + reasonText(m) : 'does not make ' + (capability === 'music' ? 'music' : 'voices')) + '. '
  const others = () => (usable.length === 0 ? 'No other ' + doing + ' model can be used now.' : 'Usable now: ' + usable.slice(0, 12).map(said).join('; ') + '.')
  const take = (m, note) => ({ model: m.id, entry: m, ...(note !== undefined ? { note } : {}) })

  if (asked !== '') {
    const plain = idOfKey(asked)
    const onGpu = asked.startsWith(CLOUD_ROUTE + '/') ? undefined : find(gpu, plain)
    const known = cloud !== null && (cloud.some((m) => m.id === plain) || cloud.some((m) => m.id.toLowerCase().split('/').pop() === plain.toLowerCase()))
    if (onGpu !== undefined && !known) return onGpu.blocked || !right(onGpu) ? { error: refused(onGpu) + others() } : take(onGpu)
    if (plain.startsWith(GPU_ROUTE + '/')) return { error: '"' + dataLine(plain, 160) + '" is not a ' + word + ' model of this workspace\'s GPUs. ' + others() }
    if (kind === 'audio') {
      const m = (cloud || []).find((x) => x.id === plain)
      return { error: (m !== undefined ? refused(m) : '"' + dataLine(plain, 60) + '" is not an audio model of this account. ') + others() }
    }
    const c = chooseModel(cloud, plain, word, line)
    return c.error !== undefined ? c : { ...c, entry: (cloud || []).find((m) => m.id === c.model) }
  }

  const rule = ruleOf(settings, kind)
  if (rule.mode === 'one') {
    const id = idOfKey(rule.one)
    const m = all.find((x) => x.id === id)
    // The catalogue did not answer: the server decides, as for a model named in the request.
    if (m === undefined && cloud === null && kind !== 'audio' && !id.startsWith(GPU_ROUTE + '/')) return { model: id }
    const setting = 'The person set « Always one » for ' + (kind === 'audio' ? 'audio' : word + 's') + ' in the model panel. '
    if (m === undefined) return { error: setting + '"' + dataLine(id, 160) + '" is not there any more. Nothing was made. Ask which model to use, or to change that setting. ' + others() }
    if (m.blocked || !right(m)) return { error: setting + refused(m) + 'Nothing was made. Ask which model to use this time. ' + others() }
    return take(m)
  }

  // A GPU model has no price for one picture or one second: AI Routing scores the ones its rankings know and leaves the others to the end.
  const extra = (list) => list.filter((m) => m.gpu).map((m) => ({ id: m.id, name: m.name, model: m.model }))
  const ranking = async (list, limit) => {
    if (typeof rank !== 'function' || list.length === 0) return null
    try { const r = await rank({ among: list.map((m) => keyOf(m.id)), extra: extra(list), limit }); return Array.isArray(r) ? r : null } catch (e) { return null }
  }

  if (rule.mode === 'auto') {
    const f = filtersOf(settings)
    const allowed = usable.filter((m) => fits(m, f))
    const marked = rule.models === null ? allowed : allowed.filter((m) => rule.models.includes(keyOf(m.id)))
    if (marked.length === 0) {
      const why = rule.models !== null && rule.models.length === 0 ? 'no ' + word + ' model carries the « A » in the model panel'
        : (cloud === null && gpu.length === 0 ? 'the ' + word + ' models could not be read right now' : (usable.length === 0 ? 'no ' + doing + ' model can be used now' : 'no ' + doing + ' model that Auto may use fits the person\'s settings'))
      return { error: 'Auto has nothing to pick from: ' + why + '. Nothing was made. ' + (usable.length === 0 ? 'Say so in one line and stop: do not look for another way.' : 'Ask which model to use this time, or to change it in the model panel (Advanced mode, Creations). ' + others()) }
    }
    const ranked = await ranking(marked, marked.length)
    const list = topMediaChoices(marked, ranked, rule.models === null ? AUTO_DEFAULT : marked.length)
    const best = list[0]
    const why = ranked !== null && object(ranked.why)[best.id] ? ': ' + dataLine(ranked.why[best.id], 160) : ''
    return take(best, 'Auto picked ' + dataLine(best.name, 60) + ' among ' + (rule.models === null ? marked.length : list.length) + why + '. Say why in one short line.')
  }

  // Ask me: the three best with the reason, then what a GPU could do. Without AI Routing the account's first cloud model stays the default.
  const fromGpu = usable.filter((m) => m.gpu)
  const ranked = await ranking(usable.filter((m) => !m.gpu), 3)
  if (kind !== 'audio' && (fromGpu.length === 0 || (ranked === null && usable.some((m) => !m.gpu)))) {
    const c = chooseModel(cloud, '', word, line, ranked)
    return c.error !== undefined ? c : { ...c, entry: (cloud || []).find((m) => m.id === c.model) }
  }
  if (usable.length === 0) return { error: 'No ' + doing + ' model can be used now. ' + all.filter(right).slice(0, 6).map(refused).join('') + 'Say so in one line and stop: do not look for another way.' }
  if (usable.length === 1) return take(usable[0])
  const top = topMediaChoices(usable, ranked, 3)
  const more = fromGpu.filter((m) => !top.includes(m)).slice(0, 4)
  const intro = ranked === null ? 'No ' + doing + ' model was specified by the user. Nothing was generated and nothing was charged. Ask the user which one to use (nothing ranks them yet), then call this tool again with the chosen "model" id:\n' +
    top.map((m, i) => (i + 1) + '. ' + said(m)).join('\n') : askModelPrompt(top, word, said, ranked.why)
  return { error: intro + (more.length > 0 ? '\nThese also run on a GPU: ' + more.map(said).join('; ') + '.' : '') }
}

/** What the panel shows of a kind: every model, usable or not, with its reason. No secret, no address. */
export const creationsView = ({ cloud, offer }) => {
  const out = {}
  for (const kind of CREATION_KINDS) {
    out[kind] = (cloudCreations(cloud, kind) || []).concat(gpuCreations(offer, kind)).map((m) => ({
      key: keyOf(m.id), id: m.id, name: m.name, gpu: m.gpu === true, usd: m.usd, unit: { image: 'image', video: 'second', audio: 'thousand_characters' }[kind],
      ...(m.gpu ? { centsPerHour: m.centsPerHour, ...(m.instance !== undefined ? { where: m.instanceName } : {}), ...(m.licence !== undefined ? { licence: m.licence } : {}) } : {}),
      ...(m.capability === 'music' ? { music: true } : {}),
      free: m.free === true, local: m.gpu === true, zdr: m.zdr === true, europe: m.europe === true, ...(m.blocked ? { off: m.reason || 'unavailable' } : {})
    }))
  }
  return out
}

/** The models that carry the « A » when a person first lets Auto pick a kind: the two best of those they can use now, as AI Routing ranks them (the catalogue's order where nothing ranks
 *  them, as for a sound). `recommend(kind, prompt, options)` is AI Routing's seam, or undefined. Never throws. */
export const bestOf = async (view, settings, recommend) => {
  const f = filtersOf(settings)
  const out = {}
  for (const kind of CREATION_KINDS) {
    const usable = view[kind].filter((m) => m.off === undefined && fits(m, f)).map((m) => ({ ...m, blocked: false }))
    let ranked = null
    if (kind !== 'audio' && typeof recommend === 'function' && usable.length > AUTO_DEFAULT) {
      const extra = usable.filter((m) => m.gpu).map((m) => ({ id: m.id, name: m.name, model: m.id.slice(GPU_ROUTE.length + 1).split('@')[0] }))
      try { ranked = await recommend(kind, '', { among: usable.map((m) => m.key), extra, limit: AUTO_DEFAULT }) } catch (e) { ranked = null }
    }
    out[kind] = topMediaChoices(usable, ranked, AUTO_DEFAULT).map((m) => m.key)
  }
  return out
}
