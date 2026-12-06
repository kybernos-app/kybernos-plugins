// kybernos-call: setups, a whole call chain with a name (2026-12-06).
//
// A setup is five blocks: Listen, Think, Speak, Face (optional) and a Line of one or more transports. Each block is a provider of
// providers.mjs. Two kinds of setups:
//   managed   made and kept by Kybernos (MANAGED_SETUPS below): every block is the Kybernos agent's, billed by Kybernos. Locked: the
//             person duplicates one to change it. A price is shown only when this catalogue gives one (`price`), never made up.
//   the person's own   kept in settings.json (`setups`), made from scratch or from a duplicate.
// One setup is the app's default (`defaultSetup`); an agent may be linked to another one (`agents.<id>.setup`).
//
// A setup does not add a new way of calling: it is laid over the settings the call already reads (`applySetup`), so the call
// engine, the call panel and the health check keep reading `use`, `defaultVoice` and the agent's own fields as before.
//
// The channels a setup can serve (the app's live call, a website, the widget, a phone number, WhatsApp, Telegram) are worked
// out here from its blocks (`channelsOf`), never set by hand. Pure: no I/O.

import { PROVIDERS, providerById } from './providers.mjs'

const t = (fr, en) => ({ fr, en })

export const BLOCKS = Object.freeze(['listen', 'think', 'speak', 'face'])
export const SETUP_ID_RE = /^s-[a-z0-9]{2,24}$/
export const MAX_SETUPS = 24
const NAME_MAX = 60

/**
 * The setups Kybernos makes. `price` is the price per minute in dollars, billed by Kybernos: null until the Kybernos server gives
 * one (the page then says it is billed by Kybernos, with no number).
 */
export const MANAGED_SETUPS = Object.freeze([
  Object.freeze({
    id: 'kybernos-voice', managed: true, price: null,
    name: t('Kybernos Voix', 'Kybernos Voice'),
    desc: t('Géré par Kybernos : l’agent Kybernos sur le web et sur ton numéro de téléphone, aucune clé à coller.', 'Managed by Kybernos: the Kybernos agent on the web and on your phone number, no key to paste.'),
    blocks: Object.freeze({ listen: 'kybernos-listen', think: 'kybernos-agent', speak: 'kybernos-voice', face: 'none' }),
    line: Object.freeze(['kybernos-web', 'kybernos-phone']), voice: null
  }),
  Object.freeze({
    id: 'kybernos-video', managed: true, price: null,
    name: t('Kybernos Vidéo', 'Kybernos Video'),
    desc: t('Le même, avec le visage de l’agent dans les appels en direct.', 'The same, with the agent’s face in live calls.'),
    blocks: Object.freeze({ listen: 'kybernos-listen', think: 'kybernos-agent', speak: 'kybernos-voice', face: 'kybernos' }),
    line: Object.freeze(['kybernos-web', 'kybernos-phone']), voice: null
  })
])
const managedById = new Map(MANAGED_SETUPS.map((s) => [s.id, s]))
export const managedSetup = (id) => managedById.get(id) ?? null

/** The id of the setup made from the settings that were there before setups (the migration): the person's own working chain. */
export const LEGACY_SETUP_ID = 's-mine'

const str = (v) => (typeof v === 'string' ? v : null)
const isBlockOf = (slot, id) => { const p = providerById(id); return p !== null && p.slot === slot && p.available === true && p.clone !== true }
/** The providers a block of `slot` may take (the clone provider is not a block: it speaks cloned voices of a chain whose block is another). */
export const blockChoices = (slot) => PROVIDERS.filter((p) => p.slot === slot && p.available === true && p.clone !== true).map((p) => p.id)

/**
 * Which way a setup calls: 'agent' when Listen, Think and Speak are the Kybernos agent's, 'stages' when none of them is, 'mixed'
 * otherwise (it cannot call: the page says why).
 */
export const modeOf = (setup) => {
  const chains = ['listen', 'think', 'speak'].map((k) => { const p = providerById(setup.blocks[k]); return p === null ? 'stages' : p.chain })
  if (chains.every((c) => c === 'agent')) return 'agent'
  if (chains.every((c) => c !== 'agent')) return 'stages'
  return 'mixed'
}

/**
 * Checks one setup of the person's own, as the page sends it. Returns { setup } (cleaned) or { why }.
 * `voice` is { engine, voice, lang } on the Speak block's engine, or null (the engine's default).
 */
export const checkSetup = (raw, voiceOf) => {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { why: 'an object like { id, name, blocks, line, voice }' }
  const id = str(raw.id)
  if (id === null || !SETUP_ID_RE.test(id)) return { why: 'an id like "s-abc123"' }
  const name = str(raw.name) === null ? '' : raw.name.replace(/[\u0000-\u001f]/g, ' ').trim()
  if (name.length === 0 || name.length > NAME_MAX) return { why: 'a name of 1 to ' + NAME_MAX + ' characters' }
  const b = (raw.blocks !== null && typeof raw.blocks === 'object' && !Array.isArray(raw.blocks)) ? raw.blocks : null
  if (b === null) return { why: 'blocks: { listen, think, speak, face }' }
  const blocks = {}
  for (const slot of BLOCKS) {
    if (!isBlockOf(slot, b[slot])) return { why: 'blocks.' + slot + ': one of ' + blockChoices(slot).join(', ') }
    blocks[slot] = b[slot]
  }
  if (!Array.isArray(raw.line) || raw.line.length === 0) return { why: 'line: a list of one or more of ' + blockChoices('line').join(', ') }
  const line = []
  for (const x of raw.line) {
    if (!isBlockOf('line', x)) return { why: 'line: one or more of ' + blockChoices('line').join(', ') }
    if (!line.includes(x)) line.push(x)
  }
  let voice = null
  if (raw.voice !== null && raw.voice !== undefined) {
    voice = voiceOf(raw.voice)
    if (voice === null) return { why: 'voice: { engine, voice, lang } or null' }
  }
  const from = str(raw.from)
  return { setup: Object.assign({ id, name, blocks, line, voice }, from !== null && managedById.has(from) ? { from } : {}) }
}

/** The setup that holds the chain the settings had before setups: what a call by stages used. Its name is the person's to change. */
export const legacySetup = (settings) => {
  const dv = settings.defaultVoice
  const speak = dv === null ? 'app' : (isBlockOf('speak', dv.engine) ? dv.engine : (blockChoices('speak').find((id) => providerById(id).engine === dv.engine) ?? 'app'))
  const listen = isBlockOf('listen', settings.use.listen) && providerById(settings.use.listen).chain !== 'agent' ? settings.use.listen : 'groq'
  // The chain of stages draws one face (LiveAvatar); the Kybernos face is the agent's, so a chain set to it was a voice call.
  const face = settings.use.face === 'liveavatar' ? 'liveavatar' : 'none'
  return { id: LEGACY_SETUP_ID, name: t('Ma chaîne', 'My chain').fr, blocks: { listen, think: 'session', speak, face }, line: ['livekit'], voice: speak === 'app' ? null : dv }
}

/** The setup the settings had as their way of calling before setups: the Kybernos agent (with or without its face), or the chain. */
export const legacyDefault = (settings, setups) => {
  if (settings.use.agent === 'cartesia') return settings.use.face === 'kybernos' ? 'kybernos-video' : 'kybernos-voice'
  return setups.length > 0 ? setups[0].id : 'kybernos-voice'
}

/** A setup by id: a Kybernos one, else one of the person's own; null when there is none. */
export const resolveSetup = (settings, id) => {
  if (typeof id !== 'string') return null
  const m = managedSetup(id)
  if (m !== null) return m
  return (Array.isArray(settings.setups) ? settings.setups : []).find((s) => s.id === id) ?? null
}

/**
 * The settings a call reads, with a setup laid over them: the way of calling, the face, and for a chain of stages the listening
 * provider and the voice. What the setup does not decide (language, limits, provider options) is left as it is. Pure.
 */
export const applySetup = (settings, setup) => {
  if (setup === null || setup === undefined) return settings
  const mode = modeOf(setup)
  const use = Object.assign({}, settings.use, { face: setup.blocks.face, agent: mode === 'agent' ? 'cartesia' : 'stages' })
  const next = Object.assign({}, settings, { use })
  if (mode !== 'agent') {
    const listen = providerById(setup.blocks.listen)
    if (listen !== null && listen.chain !== 'agent') use.listen = listen.id
    const speak = providerById(setup.blocks.speak)
    if (speak !== null && speak.chain !== 'agent') {
      const engine = typeof speak.engine === 'string' ? speak.engine : null
      next.defaultVoice = engine === null ? null : (setup.voice !== null && setup.voice !== undefined && setup.voice.engine === engine ? setup.voice : null)
    }
  }
  return next
}

/**
 * What a minute of a setup costs, as an estimate in cents, or null for a Kybernos setup without a price (billed by Kybernos).
 * Same assumptions as the catalogue's `cost` (the assistant speaks half the time, no free tier).
 */
export const costOf = (setup) => {
  if (setup.managed === true) return typeof setup.price === 'number' ? Math.round(setup.price * 10000) / 100 : null
  const ids = BLOCKS.map((k) => setup.blocks[k]).concat(setup.line)
  return Math.round(ids.reduce((a, id) => { const p = providerById(id); return a + (p !== null && typeof p.cost === 'number' ? p.cost : 0) }, 0) * 100) / 100
}

export const CHANNELS = Object.freeze([
  { id: 'live', icon: 'face', name: t('Appel dans l’app', 'Call in the app') },
  { id: 'web', icon: 'globe', name: t('Site web', 'Website') },
  { id: 'widget', icon: 'radio', name: t('Widget', 'Widget') },
  { id: 'phone', icon: 'phone', name: t('Téléphone', 'Phone') },
  { id: 'whatsapp', icon: 'msg', name: t('WhatsApp', 'WhatsApp') },
  { id: 'telegram', icon: 'msg', name: t('Telegram', 'Telegram') }
])

/**
 * The channels a setup can serve, each { state: 'ok' | 'warn' | 'no', text: { fr, en }, fix? } where `fix` names a transport to
 * add to its Line. `ready(id)` says whether a provider has what it needs (its keys); `signedIn` whether the person is signed in to
 * Kybernos (every Kybernos block needs it); `livekitHost` the LiveKit address's host when one is set.
 */
export const channelsOf = (setup, { ready = () => true, signedIn = true, livekitHost = null } = {}) => {
  const mode = modeOf(setup)
  const has = (id) => setup.line.includes(id)
  const face = setup.blocks.face
  const used = BLOCKS.map((k) => setup.blocks[k]).filter((id) => id !== 'none').concat(setup.line).map(providerById).filter((p) => p !== null)
  const server = used.some((p) => p.source === 'server')
  const missing = used.filter((p) => p.source === 'key' && !ready(p.id)).map((p) => p.name.en)
  const lacking = missing.length > 0 ? t('Clé manquante : ' + missing.join(', '), 'Key missing: ' + missing.join(', '))
    : (server && !signedIn ? t('Connecte-toi à Kybernos : ses blocs n’ont pas de clé à coller, le serveur la garde.', 'Sign in to Kybernos: its blocks have no key to paste, the server holds it.') : null)
  const onMac = used.filter((p) => p.local === true).map((p) => p.name.en)
  // A chain of stages runs on this computer (the call engine is here): a caller from outside only gets an answer while it is on.
  const macNote = mode === 'stages' ? t('La chaîne tourne sur cet ordinateur' + (onMac.length > 0 ? ' (' + onMac.join(', ') + ')' : '') + ' : elle ne répond que s’il est allumé.', 'The chain runs on this computer' + (onMac.length > 0 ? ' (' + onMac.join(', ') + ')' : '') + ': it only answers while it is on.') : null
  const mixed = t('Écoute, Cerveau et Voix doivent être tous les trois ceux de l’agent Kybernos, ou aucun des trois.', 'Listen, Think and Speak must all three be the Kybernos agent’s, or none of them.')
  const webLine = mode === 'agent' ? 'kybernos-web' : 'livekit'
  const noWeb = mode === 'mixed' ? { state: 'no', text: mixed }
    : { state: 'no', text: mode === 'agent' ? t('La Ligne n’a pas le web Kybernos.', 'The Line has no Kybernos web.') : t('La Ligne n’a pas LiveKit.', 'The Line has no LiveKit.'), fix: webLine }
  const web = mode !== 'mixed' && has(webLine)
  const r = {}

  if (!web) r.live = noWeb
  else if (lacking !== null) r.live = { state: 'warn', text: lacking }
  else if (face === 'none') r.live = { state: 'ok', text: t('Voix seule. Ajoute un Visage pour la vidéo.', 'Voice only. Add a Face for video.') }
  else if (face === 'kybernos' && mode !== 'agent') r.live = { state: 'warn', text: t('Le visage Kybernos va avec l’agent Kybernos : cette chaîne appelle en voix seule.', 'The Kybernos face goes with the Kybernos agent: this chain calls voice only.') }
  else if (face === 'liveavatar' && mode === 'agent') r.live = { state: 'warn', text: t('LiveAvatar va avec une chaîne par étages : l’agent Kybernos appelle en voix seule.', 'LiveAvatar goes with a chain of stages: the Kybernos agent calls voice only.') }
  else if (face === 'liveavatar' && livekitHost !== null && !/\.livekit\.cloud$/i.test(livekitHost)) r.live = { state: 'warn', text: t('LiveAvatar demande LiveKit Cloud, pas un serveur LiveKit à toi.', 'LiveAvatar needs LiveKit Cloud, not a LiveKit server of your own.') }
  else r.live = { state: 'ok', text: t('Voix et vidéo, avec le visage.', 'Voice and video, with the face.') }

  for (const [id, what] of [['web', t('Appel vocal depuis une page de ton site.', 'A voice call from a page of your site.')], ['widget', t('Sur n’importe quel site, avec le widget.', 'On any site, with the widget.')]]) {
    if (!web) r[id] = noWeb
    else if (lacking !== null) r[id] = { state: 'warn', text: lacking }
    else if (macNote !== null) r[id] = { state: 'warn', text: macNote }
    else r[id] = { state: 'ok', text: what }
  }

  const phoneNeedsAgent = { state: 'no', text: t('Le téléphone passe par l’agent Kybernos : Écoute, Cerveau et Voix doivent être les siens.', 'The phone goes through the Kybernos agent: Listen, Think and Speak must be its own.') }
  const noPhone = mode === 'agent' ? { state: 'no', text: t('La Ligne n’a pas le téléphone Kybernos.', 'The Line has no Kybernos phone.'), fix: 'kybernos-phone' } : phoneNeedsAgent
  const phoneOk = (what) => (lacking !== null ? { state: 'warn', text: lacking } : { state: 'ok', text: what })
  const faceIgnored = face !== 'none' ? t(' Le visage n’y est pas montré.', ' The face is not shown there.') : t('', '')
  r.phone = !has('kybernos-phone') ? noPhone : mode !== 'agent' ? phoneNeedsAgent
    : phoneOk(t('Sur ton numéro Kybernos (commandé dans Kybernos Connect).' + faceIgnored.fr, 'On your Kybernos number (ordered in Kybernos Connect).' + faceIgnored.en))
  r.whatsapp = !has('kybernos-phone') ? noPhone : mode !== 'agent' ? phoneNeedsAgent
    : phoneOk(t('Les appels WhatsApp sur le même numéro, quand ils y sont activés.', 'WhatsApp calls to the same number, when they are turned on there.'))
  r.telegram = { state: 'no', text: t('Les appels Telegram ne sont pas encore pris en charge.', 'Telegram calls are not supported yet.') }
  return r
}
