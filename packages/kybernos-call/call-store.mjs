// kybernos-call: what a call remembers, on disk, under $DSH_HOME.
//
//   kybernos/livekit.env                          the secrets (chmod 600): LiveKit, Groq, the face provider, the clone provider
//   kybernos/kybernos-call/settings.json          the user's call settings
//   kybernos/kybernos-call/clones.json            recordings that were cloned at a provider (ids only, never a key)
//   kybernos/kybernos-call/faces.json             photo faces made at Anam, one per agent (the face's id, never the photo or a key)
//
// A secret goes IN through `writeKeys` and never comes back out: `keysStatus` says "set" or "missing". No DSH here.
import { KEEPS } from './temporary.mjs'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { dshHomeSync } from './dsh-home.mjs'
import { AGENT_MODE_IDS, DEFAULT_AGENT_MODE, availableIds, checkProviderConfig, configOf, providerById } from './providers.mjs'
import { CHANNELS, MAX_SETUPS, SETUP_ID_RE, applySetup, checkSetup, legacyDefault, legacySetup, managedSetup, resolveSetup } from './call-setups.mjs'

export const ENV_REL = 'kybernos/livekit.env'
const SETTINGS_REL = 'kybernos/kybernos-call/settings.json'
const CLONES_REL = 'kybernos/kybernos-call/clones.json'
const FACES_REL = 'kybernos/kybernos-call/faces.json'
const FACE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// How many calls were started, day by day (local dates), and with which setup: only counts, kept 30 days, for the page's small charts.
const USAGE_REL = 'kybernos/kybernos-call/usage.json'
export const USAGE_DAYS = 30
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const localDay = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')

const str = (v) => (typeof v === 'string' ? v : null)
const LANG_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/
const ENGINE_RE = /^[a-z0-9_-]{1,32}$/
const VOICE_RE = /^[\p{L}\p{M}\p{N}._:() -]{1,100}$/u // letters of any language: the app's own French voice is "Amélie"

export const DEFAULT_SETTINGS = Object.freeze({
  language: 'auto',      // 'auto' follows what the user speaks, or a language code
  mode: 'voice',         // what a call without a member starts as: 'voice' or 'video'
  silenceMinutes: 5,     // hang up after this many minutes without the user speaking
  maxMinutes: 60,        // and never stay longer than this
  history: 'all',        // what a full-agent call leaves behind: 'all' (its requests are turns of the chat), 'actions' (the Journal only, no text) or 'nothing' (temporary.mjs)
  faceWaitSeconds: 25,   // « full agent » call with the Kybernos face: how long the call waits for the face before it goes on as voice only (the face still joins if it comes later)
  defaultVoice: null,    // { engine, voice, lang } on the app's voice engine, for a call without a member; null = the app's default
  cloneUpload: false,    // allow sending a recording to the clone provider (it leaves the machine): off until the user says so
  use: Object.freeze({ listen: 'groq', face: 'kybernos', agent: DEFAULT_AGENT_MODE }), // which provider fills a slot (what speaks is `defaultVoice`; think and line have one choice); `agent` is the way a call is made: 'stages' (the chain) or 'cartesia' (one agent), providers.mjs AGENT_MODES
  providers: Object.freeze({}), // each provider's own settings (a model, …), see providers.mjs
  setups: Object.freeze([]), // the person's own setups (call-setups.mjs); the Kybernos ones are not stored, they come from the catalogue
  defaultSetup: null,    // the setup a call uses when its agent is linked to none: a Kybernos setup's id or one of `setups`; null = worked out from the settings before setups
  agents: Object.freeze({}) // what ONE agent sets for its own calls (Kaby, a team's role, the spokesperson): { language?, callMode?, face?, faceQuality? }; a field it leaves out follows the app default above (`language`, `use.agent`, `use.face`, the Kybernos face's quality)
})

/** Who an agent is, as its settings are filed: `kaby`, `spokesperson`, or `role:<team>:<role>`. */
export const AGENT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_./-]{0,127}$/
const MAX_AGENTS = 64
export const FACE_QUALITIES = Object.freeze(['smooth', 'high'])
const CHANNEL_IDS = CHANNELS.map((c) => c.id)
const isSetupId = (v) => typeof v === 'string' && (managedSetup(v) !== null || SETUP_ID_RE.test(v))

/**
 * What an agent's call really uses: its own value, else the app default. Pure: `settings` is what `readSettings` returns.
 * An unknown agent (or none) follows the app default throughout.
 */
const ownOf = (settings, agentId) => (settings.agents !== undefined && settings.agents !== null && typeof agentId === 'string' && Object.prototype.hasOwnProperty.call(settings.agents, agentId)) ? settings.agents[agentId] : {}
/** The setup an agent's calls use: the one it is linked to, else the app's default (null when neither can be found). */
export const setupOfAgent = (settings, agentId) => resolveSetup(settings, ownOf(settings, agentId).setup) ?? resolveSetup(settings, settings.defaultSetup)
/** The setup a call made in the app uses for an agent: the one set for its « live » channel, else its own setup. */
const liveSetupId = (own) => (own.channels !== null && own.channels !== undefined && typeof own.channels.live === 'string') ? own.channels.live : own.setup
export const effectiveAgent = (settings, agentId) => {
  const own = ownOf(settings, agentId)
  // An agent linked to a setup takes that setup's way of calling and face; what it set for itself still wins.
  const linked = resolveSetup(settings, liveSetupId(own))
  const base = linked !== null ? applySetup(settings, linked) : settings
  const appQuality = configOf('kybernos', settings.providers !== undefined ? settings.providers.kybernos : null).quality === 'high' ? 'high' : 'smooth'
  const setup = linked ?? resolveSetup(settings, settings.defaultSetup)
  return {
    setup: setup !== null ? setup.id : null,
    language: own.language ?? base.language,
    callMode: own.callMode ?? base.use.agent,
    face: own.face ?? base.use.face,
    faceQuality: own.faceQuality ?? appQuality
  }
}

/**
 * The settings a call for `agentId` runs with: the app's (its default setup already laid over them by `readSettings`), then the
 * setup the agent is linked to, then the agent's own language, way of calling, face and face quality. Pure.
 */
export const settingsForAgent = (settings, agentId) => {
  if (settings === null || typeof agentId !== 'string' || !AGENT_ID_RE.test(agentId)) return settings
  const linked = resolveSetup(settings, liveSetupId(ownOf(settings, agentId)))
  const base = linked !== null ? applySetup(settings, linked) : settings
  const eff = effectiveAgent(settings, agentId)
  return Object.assign({}, base, {
    language: eff.language,
    use: Object.assign({}, base.use, { agent: eff.callMode, face: eff.face }),
    providers: Object.assign({}, base.providers, { kybernos: Object.assign({}, base.providers.kybernos ?? {}, { quality: eff.faceQuality }) })
  })
}

/** The secrets a call knows, each with what it must look like. A value that does not match is refused, never stored. */
export const KEY_SPECS = Object.freeze({
  LIVEKIT_URL: { re: /^(wss?|https?):\/\/[^\s/]+[^\s]*$/, what: 'a ws://, wss://, http:// or https:// address' },
  LIVEKIT_API_KEY: { re: /^[A-Za-z0-9._-]{3,128}$/, what: 'letters, digits, dots, dashes (3 to 128)' },
  LIVEKIT_API_SECRET: { re: /^\S{20,200}$/, what: 'at least 20 characters, no spaces' },
  GROQ_API_KEY: { re: /^\S{8,300}$/, what: 'no spaces' },
  LIVEAVATAR_API_KEY: { re: /^\S{8,300}$/, what: 'no spaces' },
  LIVEAVATAR_AVATAR_ID: { re: /^[A-Za-z0-9._-]{1,128}$/, what: 'letters, digits, dots, dashes' },
  LIVEAVATAR_SANDBOX: { re: /^[01]$/, what: '0 or 1' },
  ELEVENLABS_API_KEY: { re: /^\S{8,300}$/, what: 'no spaces' },
  // The photo face (anam-avatar.mjs): kept with the other call keys so it shows in Settings › AI Providers and Models › Your keys.
  ANAM_API_KEY: { re: /^\S{8,300}$/, what: 'no spaces' }
})

const voiceOf = (v) => {
  if (v === null || typeof v !== 'object') return null
  const engine = str(v.engine)
  const voice = str(v.voice)
  if (engine === null || !ENGINE_RE.test(engine) || voice === null || !VOICE_RE.test(voice)) return null
  const lang = str(v.lang)
  return { engine, voice, lang: (lang !== null && /^[A-Za-z]{2}/.test(lang)) ? lang.slice(0, 2).toLowerCase() : '' }
}

export function createStore (deps = {}) {
  const env = deps.env ?? process.env
  const dshHome = deps.dshHome ?? (async () => dshHomeSync(env))
  const now = deps.now ?? (() => new Date().toISOString())

  const pathOf = async (rel) => {
    const home = await dshHome()
    if (typeof home !== 'string' || home.length === 0) throw new Error('DSH home not found')
    return join(home, rel)
  }
  const readJson = async (rel, fallback) => {
    try { return JSON.parse(readFileSync(await pathOf(rel), 'utf8')) } catch (e) { return fallback }
  }
  const writeAtomic = async (rel, text, mode) => {
    const file = await pathOf(rel)
    mkdirSync(dirname(file), { recursive: true })
    const tmp = file + '.tmp-' + process.pid + '-' + Math.random().toString(36).slice(2, 8)
    writeFileSync(tmp, text, { mode })
    try { chmodSync(tmp, mode) } catch (e) { /* a filesystem without modes */ }
    renameSync(tmp, file)
  }

  // ── settings ─────────────────────────────────────────────────────────────
  /** Checks a patch of settings against the rules; returns what is kept and what was refused (with why). */
  const checkSettings = (patch) => {
    const kept = {}
    const refused = {}
    const p = (patch !== null && typeof patch === 'object' && !Array.isArray(patch)) ? patch : {}
    for (const [k, v] of Object.entries(p)) {
      if (k === 'language') { if (v === 'auto' || (str(v) !== null && LANG_RE.test(v))) kept.language = v; else refused.language = 'a language code like "fr", or "auto"' }
      else if (k === 'mode') { if (v === 'voice' || v === 'video') kept.mode = v; else refused.mode = '"voice" or "video"' }
      else if (k === 'silenceMinutes') { if (Number.isInteger(v) && v >= 1 && v <= 60) kept.silenceMinutes = v; else refused.silenceMinutes = 'a whole number of minutes, 1 to 60' }
      else if (k === 'maxMinutes') { if (Number.isInteger(v) && v >= 5 && v <= 240) kept.maxMinutes = v; else refused.maxMinutes = 'a whole number of minutes, 5 to 240' }
      else if (k === 'faceWaitSeconds') { if (Number.isInteger(v) && v >= 5 && v <= 240) kept.faceWaitSeconds = v; else refused.faceWaitSeconds = 'a whole number of seconds, 5 to 240' }
      else if (k === 'history') { if (KEEPS.includes(v)) kept.history = v; else refused.history = '"all", "actions" or "nothing"' }
      else if (k === 'defaultVoice') {
        if (v === null) kept.defaultVoice = null
        else { const ok = voiceOf(v); if (ok !== null) kept.defaultVoice = ok; else refused.defaultVoice = 'an engine voice ({ engine, voice, lang }) or null' }
      } else if (k === 'cloneUpload') { if (typeof v === 'boolean') kept.cloneUpload = v; else refused.cloneUpload = 'true or false' }
      else if (k === 'use') {
        if (v === null || typeof v !== 'object' || Array.isArray(v)) { refused.use = 'an object like { listen, face }'; continue }
        const use = {}
        for (const [slot, id] of Object.entries(v)) {
          if (slot !== 'listen' && slot !== 'face' && slot !== 'agent') { refused['use.' + slot] = 'a slot with a choice (listen, face, agent)'; continue }
          // The Kybernos agent's own ear is not a provider of the chain of stages: only a setup uses it.
          const choices = slot === 'agent' ? AGENT_MODE_IDS : slot === 'listen' ? availableIds(slot).filter((x) => providerById(x).chain !== 'agent') : availableIds(slot)
          if (typeof id === 'string' && choices.includes(id)) use[slot] = id
          else refused['use.' + slot] = 'one of: ' + choices.join(', ')
        }
        kept.use = use
      } else if (k === 'providers') {
        const out = checkProviderConfig(v)
        Object.assign(refused, out.refused)
        kept.providers = out.kept
      } else if (k === 'setups') {
        // The whole list of the person's own setups, as the page has it: one bad setup and the list is refused.
        if (!Array.isArray(v) || v.length > MAX_SETUPS) { refused.setups = 'a list of at most ' + MAX_SETUPS + ' setups'; continue }
        const list = []
        let bad = false
        for (const [i, raw] of v.entries()) {
          const out = checkSetup(raw, voiceOf)
          if (out.why !== undefined) { refused['setups.' + i] = out.why; bad = true; continue }
          if (list.some((x) => x.id === out.setup.id)) { refused['setups.' + i] = 'an id no other setup has'; bad = true; continue }
          list.push(out.setup)
        }
        if (!bad) kept.setups = list
      } else if (k === 'defaultSetup') {
        if (v === null || isSetupId(v)) kept.defaultSetup = v; else refused.defaultSetup = 'a setup id, or null'
      } else if (k === 'agents') {
        // { <agent id>: { language, callMode, face, faceQuality } | null }: a field set to null goes back to the app default, an agent set to null forgets all of it.
        if (v === null || typeof v !== 'object' || Array.isArray(v)) { refused.agents = 'an object like { "kaby": { "language": "fr" } }'; continue }
        const agents = {}
        for (const [id, own] of Object.entries(v)) {
          if (!AGENT_ID_RE.test(id)) { refused['agents.' + id] = 'an agent id like kaby, spokesperson or role:<team>:<role>'; continue }
          if (own === null) { agents[id] = null; continue }
          if (typeof own !== 'object' || Array.isArray(own)) { refused['agents.' + id] = 'an object like { language, callMode, face, faceQuality, setup }, or null'; continue }
          const one = {}
          for (const [f, x] of Object.entries(own)) {
            if (f === 'language') { if (x === null || x === 'auto' || (str(x) !== null && LANG_RE.test(x))) one.language = x; else refused['agents.' + id + '.language'] = 'a language code like "fr", "auto", or null' }
            else if (f === 'callMode') { if (x === null || AGENT_MODE_IDS.includes(x)) one.callMode = x; else refused['agents.' + id + '.callMode'] = 'one of: ' + AGENT_MODE_IDS.join(', ') + ', or null' }
            else if (f === 'face') { if (x === null || availableIds('face').includes(x)) one.face = x; else refused['agents.' + id + '.face'] = 'one of: ' + availableIds('face').join(', ') + ', or null' }
            else if (f === 'faceQuality') { if (x === null || FACE_QUALITIES.includes(x)) one.faceQuality = x; else refused['agents.' + id + '.faceQuality'] = 'smooth, high, or null' }
            else if (f === 'setup') { if (x === null || isSetupId(x)) one.setup = x; else refused['agents.' + id + '.setup'] = 'a setup id, or null' }
            // The agent sheet's Calls page (mockup v9, 2026-12-06): a setup per channel, the channels turned off, the languages it also
            // understands and, for a team, the member whose voice it speaks with. Only `channels.live` changes a call made here
            // (`settingsForAgent`); the others are kept for the server's routing of phone and WhatsApp calls, which does not read them yet.
            else if (f === 'channels') {
              if (x === null) { one.channels = null; continue }
              if (typeof x !== 'object' || Array.isArray(x)) { refused['agents.' + id + '.channels'] = 'an object like { live: "kybernos-video", phone: null }, or null'; continue }
              const ch = {}
              let bad = false
              for (const [c, sid] of Object.entries(x)) {
                if (!CHANNEL_IDS.includes(c) || (sid !== null && !isSetupId(sid))) { refused['agents.' + id + '.channels.' + c] = 'a channel of ' + CHANNEL_IDS.join(', ') + ' set to a setup id or null'; bad = true; continue }
                if (sid !== null) ch[c] = sid
              }
              if (!bad) one.channels = Object.keys(ch).length > 0 ? ch : null
            }
            else if (f === 'off') { if (x === null || (Array.isArray(x) && x.length <= CHANNEL_IDS.length && x.every((c) => CHANNEL_IDS.includes(c)))) one.off = (x === null || x.length === 0) ? null : Array.from(new Set(x)); else refused['agents.' + id + '.off'] = 'a list of channels among ' + CHANNEL_IDS.join(', ') + ', or null' }
            else if (f === 'understands') { if (x === null || (Array.isArray(x) && x.length <= 12 && x.every((l) => str(l) !== null && LANG_RE.test(l)))) one.understands = (x === null || x.length === 0) ? null : Array.from(new Set(x)); else refused['agents.' + id + '.understands'] = 'a list of language codes like ["en", "es"], or null' }
            else if (f === 'speaker') { if (x === null || (str(x) !== null && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(x))) one.speaker = x; else refused['agents.' + id + '.speaker'] = 'a role id of the team, or null' }
            else refused['agents.' + id + '.' + f] = 'not a call setting of an agent'
          }
          agents[id] = one
        }
        kept.agents = agents
      } else refused[k] = 'not a call setting'
    }
    return { kept, refused }
  }
  /** The defaults under what was kept; `use` and `providers` are merged one level down, not replaced. */
  const compose = (base, kept) => {
    const next = Object.assign({}, base, kept)
    next.use = Object.assign({}, base.use, kept.use ?? {})
    const providers = {}
    for (const [id, values] of Object.entries(base.providers ?? {})) providers[id] = Object.assign({}, values)
    for (const [id, values] of Object.entries(kept.providers ?? {})) providers[id] = Object.assign({}, providers[id] ?? {}, values)
    next.providers = providers
    // The agents, merged one level down: a field set to null is dropped (it follows the app default again), an agent set to null is forgotten.
    const agents = {}
    for (const [id, own] of Object.entries(base.agents ?? {})) agents[id] = Object.assign({}, own)
    for (const [id, own] of Object.entries(kept.agents ?? {})) {
      if (own === null) { delete agents[id]; continue }
      const merged = Object.assign({}, agents[id] ?? {}, own)
      for (const f of Object.keys(merged)) if (merged[f] === null) delete merged[f]
      if (Object.keys(merged).length === 0) delete agents[id]
      else agents[id] = merged
    }
    next.agents = agents
    return next
  }
  /** Has a default setup been saved? Until then the fields a call reads (`use`, `defaultVoice`) are the ones on disk, as before setups. */
  const setupsSaved = (saved) => saved !== null && typeof saved === 'object' && typeof saved.defaultSetup === 'string'
  const readSettings = async () => {
    const saved = await readJson(SETTINGS_REL, {})
    // What is on disk is read through the same rules: a hand-edited file cannot slip a bad value in.
    const next = compose(DEFAULT_SETTINGS, checkSettings(saved).kept)
    // Settings from before setups: the chain they held is shown as the first setup of the person's own, and the way they called
    // as the default one. Nothing changes for a call; the first time the person saves a setup, both are kept.
    if (saved === null || typeof saved !== 'object' || !Array.isArray(saved.setups)) next.setups = [legacySetup(next)]
    const chosen = resolveSetup(next, next.defaultSetup)
    if (chosen === null) next.defaultSetup = legacyDefault(next, next.setups)
    // A saved default setup decides what a call without a setup of its own uses: laid over the fields the call reads.
    return setupsSaved(saved) && chosen !== null ? applySetup(next, chosen) : next
  }
  /** Serialize read-modify-write mutations per store file so concurrent writers never lose an update (lane-realtime-02, lane-realtime-03). */
  const makeQueue = () => {
    let tail = Promise.resolve()
    return (fn) => {
      const run = tail.then(fn, fn)
      tail = run.then(() => {}, () => {})
      return run
    }
  }
  const settingsQ = makeQueue()
  const keysQ = makeQueue()
  const clonesQ = makeQueue()
  const facesQ = makeQueue()
  const usageQ = makeQueue()

  const writeSettings = (patch) => settingsQ(async () => {
    const { kept, refused } = checkSettings(patch)
    if (Object.keys(refused).length > 0) return { ok: false, error: 'invalid settings', refused: refused }
    const saved = await readJson(SETTINGS_REL, {})
    const touchesSetups = Object.prototype.hasOwnProperty.call(kept, 'setups') || Object.prototype.hasOwnProperty.call(kept, 'defaultSetup')
    // Once a default setup is saved, it is what decides these: a write of them would be undone on the next read, so it is refused, not ignored.
    if (setupsSaved(saved) || touchesSetups) {
      const ruled = {}
      if (kept.defaultVoice !== undefined) ruled.defaultVoice = 'set by the default setup (Settings › Audio & Video Calls)'
      for (const slot of Object.keys(kept.use ?? {})) ruled['use.' + slot] = 'set by the default setup (Settings › Audio & Video Calls)'
      if (Object.keys(ruled).length > 0) return { ok: false, error: 'invalid settings', refused: ruled }
    }
    const next = compose(await readSettings(), kept)
    // Before setups are saved, the list and the default shown are worked out from the settings: they are not written until the person saves one.
    if (!setupsSaved(saved) && !touchesSetups) { delete next.setups; delete next.defaultSetup }
    if (Object.keys(next.agents).length > MAX_AGENTS) return { ok: false, error: 'invalid settings', refused: { agents: 'at most ' + MAX_AGENTS + ' agents' } }
    await writeAtomic(SETTINGS_REL, JSON.stringify(next, null, 2) + '\n', 0o600)
    // Read back: a default setup that was just deleted falls back, and the default setup is laid over what the call reads.
    return { ok: true, settings: await readSettings() }
  })

  // ── secrets ──────────────────────────────────────────────────────────────
  const readEnvLines = async () => {
    try { return readFileSync(await pathOf(ENV_REL), 'utf8').split(/\r?\n/) } catch (e) { return [] }
  }
  const parseValue = (raw) => raw.trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1')
  const readKeys = async () => {
    const out = {}
    for (const line of await readEnvLines()) {
      const m = /^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/.exec(line)
      if (m !== null && Object.prototype.hasOwnProperty.call(KEY_SPECS, m[1])) out[m[1]] = parseValue(m[2])
    }
    return out
  }
  /** What is set, never what it is. The LiveKit address is not a secret: its host is shown so the user can recognise it. */
  const keysStatus = async () => {
    const keys = await readKeys()
    const status = {}
    for (const name of Object.keys(KEY_SPECS)) status[name] = { set: typeof keys[name] === 'string' && keys[name] !== '' }
    if (status.LIVEKIT_URL.set) { try { status.LIVEKIT_URL.host = new URL(keys.LIVEKIT_URL.replace(/^ws/, 'http')).host } catch (e) { /* not a URL */ } }
    if (status.LIVEAVATAR_SANDBOX.set) status.LIVEAVATAR_SANDBOX.value = keys.LIVEAVATAR_SANDBOX
    if (status.LIVEAVATAR_AVATAR_ID.set) status.LIVEAVATAR_AVATAR_ID.value = keys.LIVEAVATAR_AVATAR_ID
    if (status.LIVEKIT_URL.set) status.LIVEKIT_URL.value = keys.LIVEKIT_URL // an address, not a secret: shown so the user can check it
    return status
  }
  /**
   * Sets, replaces or (with '' or null) removes secrets. Every other line of the file (the worker's own KYBER_*
   * options, comments) is left exactly as it was. All-or-nothing: one bad value and nothing is written.
   */
  const writeKeys = (patch) => keysQ(async () => {
    const p = (patch !== null && typeof patch === 'object' && !Array.isArray(patch)) ? patch : {}
    const refused = {}
    const changes = {}
    for (const [name, value] of Object.entries(p)) {
      if (!Object.prototype.hasOwnProperty.call(KEY_SPECS, name)) { refused[name] = 'not a call secret'; continue }
      if (value === null || value === '') { changes[name] = null; continue }
      if (typeof value !== 'string' || !KEY_SPECS[name].re.test(value.trim())) { refused[name] = 'expected ' + KEY_SPECS[name].what; continue }
      changes[name] = value.trim()
    }
    if (Object.keys(refused).length > 0) return { ok: false, error: 'invalid secrets', refused: refused }
    const lines = await readEnvLines()
    while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
    const seen = new Set()
    const out = []
    for (const line of lines) {
      const m = /^\s*([A-Z][A-Z0-9_]*)\s*=/.exec(line)
      if (m !== null && Object.prototype.hasOwnProperty.call(changes, m[1])) {
        seen.add(m[1])
        if (changes[m[1]] !== null) out.push(m[1] + '=' + changes[m[1]])
      } else out.push(line)
    }
    for (const [name, value] of Object.entries(changes)) if (value !== null && !seen.has(name)) out.push(name + '=' + value)
    await writeAtomic(ENV_REL, out.join('\n') + '\n', 0o600)
    return { ok: true, status: await keysStatus() }
  })

  // ── clones ───────────────────────────────────────────────────────────────
  const readClones = async () => {
    const saved = await readJson(CLONES_REL, {})
    const out = {}
    for (const [id, e] of Object.entries((saved !== null && typeof saved === 'object') ? saved : {})) {
      if (/^[A-Za-z0-9._-]{1,64}$/.test(id) && e !== null && typeof e === 'object' && e.provider === 'elevenlabs' && str(e.remoteId) !== null && /^[A-Za-z0-9]{6,64}$/.test(e.remoteId)) {
        out[id] = { provider: 'elevenlabs', remoteId: e.remoteId, name: str(e.name) ?? '', createdAt: str(e.createdAt) ?? '' }
      }
    }
    return out
  }
  const writeClones = async (clones) => writeAtomic(CLONES_REL, JSON.stringify(clones, null, 2) + '\n', 0o600)
  const setClone = (localId, entry) => clonesQ(async () => {
    const clones = await readClones()
    clones[localId] = { provider: 'elevenlabs', remoteId: entry.remoteId, name: entry.name ?? '', createdAt: now() }
    await writeClones(clones)
    return clones[localId]
  })
  const deleteClone = (localId) => clonesQ(async () => {
    const clones = await readClones()
    const had = clones[localId]
    delete clones[localId]
    await writeClones(clones)
    return had ?? null
  })

  // ── photo faces (Anam), one per agent ─────────────────────────────────────
  const readFaces = async () => {
    const saved = await readJson(FACES_REL, {})
    const out = {}
    for (const [agent, e] of Object.entries((saved !== null && typeof saved === 'object') ? saved : {})) {
      if (/^[A-Za-z0-9._:-]{1,64}$/.test(agent) && e !== null && typeof e === 'object' && e.provider === 'anam' && str(e.avatarId) !== null && FACE_ID_RE.test(e.avatarId)) {
        out[agent] = { provider: 'anam', avatarId: e.avatarId, name: str(e.name) ?? '', createdAt: str(e.createdAt) ?? '' }
      }
    }
    return out
  }
  const setFace = (agent, entry) => facesQ(async () => {
    const faces = await readFaces()
    faces[agent] = { provider: 'anam', avatarId: entry.avatarId, name: entry.name ?? '', createdAt: now() }
    await writeAtomic(FACES_REL, JSON.stringify(faces, null, 2) + '\n', 0o600)
    return faces[agent]
  })
  const deleteFace = (agent) => facesQ(async () => {
    const faces = await readFaces()
    const had = faces[agent]
    delete faces[agent]
    await writeAtomic(FACES_REL, JSON.stringify(faces, null, 2) + '\n', 0o600)
    return had ?? null
  })

  // ── usage ────────────────────────────────────────────────────────────────
  const today = deps.today ?? (() => new Date())
  /** `{ days: { 'YYYY-MM-DD': { calls, setups: { <setup id>: n } } } }`, the last USAGE_DAYS days only; anything malformed is dropped. */
  const readUsage = async () => {
    const saved = await readJson(USAGE_REL, {})
    const days = {}
    const first = new Date(today().getTime() - (USAGE_DAYS - 1) * 86400000)
    const from = localDay(first)
    for (const [day, e] of Object.entries(saved !== null && typeof saved === 'object' && saved.days !== null && typeof saved.days === 'object' ? saved.days : {})) {
      if (!DAY_RE.test(day) || day < from || e === null || typeof e !== 'object' || !Number.isInteger(e.calls) || e.calls < 0) continue
      const setups = {}
      for (const [id, n] of Object.entries(e.setups !== null && typeof e.setups === 'object' ? e.setups : {})) if (/^[a-z0-9-]{2,32}$/.test(id) && Number.isInteger(n) && n > 0) setups[id] = n
      days[day] = { calls: e.calls, setups }
    }
    return { days }
  }
  /** One call started, with `setup` (an id, or null when none is known). Never throws: a count is not worth failing a call for. */
  const recordCall = (setup) => usageQ(async () => {
    try {
      const u = await readUsage()
      const day = localDay(today())
      const e = u.days[day] ?? { calls: 0, setups: {} }
      e.calls += 1
      if (typeof setup === 'string' && /^[a-z0-9-]{2,32}$/.test(setup)) e.setups[setup] = (e.setups[setup] ?? 0) + 1
      u.days[day] = e
      await writeAtomic(USAGE_REL, JSON.stringify(u) + '\n', 0o600)
      return true
    } catch (e) { return false }
  })

  return { checkSettings, readSettings, writeSettings, readKeys, keysStatus, writeKeys, readClones, setClone, deleteClone, readFaces, setFace, deleteFace, readUsage, recordCall, envPath: () => pathOf(ENV_REL), exists: async () => existsSync(await pathOf(ENV_REL)) }
}
