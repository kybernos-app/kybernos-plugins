// kybernos-call: what the settings page asks of the host (read and change the call settings and secrets, test them,
// clone a recording). Pure orchestration over the store, the outside services and the call: all I/O injected.
//
// Rule of the file: a secret is never returned, and a recording never leaves the machine unless the user switched
// that on in the settings AND set the provider's key.

import { AGENT_MODES, KEY_SERVICES, PROVIDERS, SLOTS, configOf, isConfigured } from './providers.mjs'
import { createPhotoAvatar, deletePhotoAvatar } from './anam-avatar.mjs'
import { CHANNELS, MANAGED_SETUPS, channelsOf, costOf, modeOf } from './call-setups.mjs'
import { effectiveAgent } from './call-store.mjs'

const ID_RE = /^[A-Za-z0-9._-]{1,64}$/
const ROOT_RE = /^[A-Za-z0-9._:~@/+-]{1,200}$/
const text = (e) => (e && e.message ? String(e.message) : String(e))


export function createAdmin ({ store, services, call, health = null, installer = null, env = process.env, fetch: doFetch = (...a) => globalThis.fetch(...a) }) {
  const everything = async () => {
    const [settings, keys, clones] = await Promise.all([store.readSettings(), store.keysStatus(), store.readClones()])
    // The catalogue as the page needs it: each provider with whether it is set up, and its own settings with the defaults filled in.
    const signedIn = typeof call.agentSignedIn === 'function' && call.agentSignedIn() === true
    const providers = PROVIDERS.map((p) => {
      const configured = isConfigured(p, keys)
      // A Kybernos block has no key here: it is ready when the person is signed in to Kybernos.
      const ready = p.available === true && (p.source === 'none' || (p.source === 'server' ? signedIn : configured))
      return Object.assign({}, p, { configured, ready, config: configOf(p.id, settings.providers[p.id]) })
    })
    const readyOf = (id) => { const p = providers.find((x) => x.id === id); return p !== undefined && p.ready === true }
    return {
      ok: true,
      settings,
      keys,
      slots: SLOTS,
      // The two ways a call is made. The agent mode is ready when the person is signed in to Kybernos (its key is the server's, not theirs).
      agentModes: AGENT_MODES.map((m) => Object.assign({}, m, { ready: m.source === 'none' || signedIn })),
      providers,
      // Keys of no call block (Your keys only): the photo face's Anam key.
      keyServices: KEY_SERVICES.map((p) => Object.assign({}, p, { configured: isConfigured(p, keys) })),
      // The setups: Kybernos's (locked) then the person's own, each with what the plugin works out of its blocks: the way it calls,
      // the channels it can serve (and why not), and its estimate per minute (null for a Kybernos setup without a price).
      channels: CHANNELS,
      setups: MANAGED_SETUPS.concat(settings.setups).map((st) => Object.assign({}, st, {
        managed: st.managed === true,
        mode: modeOf(st),
        cost: costOf(st),
        channels: channelsOf(st, { ready: readyOf, signedIn, livekitHost: keys.LIVEKIT_URL !== undefined && typeof keys.LIVEKIT_URL.host === 'string' ? keys.LIVEKIT_URL.host : null })
      })),
      // What each agent the settings know really uses (its setup, mode, face, language): the agent pages show it as it is.
      effective: Object.fromEntries(Object.keys(settings.agents).map((id) => [id, effectiveAgent(settings, id)])),
      clones: Object.entries(clones).map(([id, c]) => ({ id, name: c.name, provider: c.provider, createdAt: c.createdAt })),
      // The calls started on this computer, day by day (counts only), for the page's small charts.
      usage: typeof store.readUsage === 'function' ? await store.readUsage() : { days: {} }
    }
  }

  /** The faces the face provider offers (names and ids). Needs the key for the account's own avatars. */
  const avatars = async () => {
    const keys = await store.readKeys()
    return services.listAvatars(keys.LIVEAVATAR_API_KEY ?? null)
  }

  /** The health check. `base` is this DSH's own address, taken from the request's socket by the route; `auth.cookie` is the page's own session cookie, handed on to the core routes the check asks. */
  const runHealth = async (base, auth = {}) => (health === null ? { ok: false, error: 'the health check is not available' } : health.run({ base, cookie: typeof auth.cookie === 'string' ? auth.cookie : '', setup: typeof auth.setup === 'string' ? auth.setup : null }))

  const patchSettings = async (patch) => {
    const out = await store.writeSettings(patch)
    return out.ok === true ? { ok: true, settings: out.settings } : out
  }

  const setKeys = async (patch) => store.writeKeys(patch)

  /** Tests what the user asked to test. A call out to the service, made on this click only. */
  const test = async (service) => {
    const keys = await store.readKeys()
    if (service === 'livekit') return call.testLiveKit()
    if (service === 'groq') return keys.GROQ_API_KEY ? services.testGroq(keys.GROQ_API_KEY) : { ok: false, service: 'Groq', error: 'no Groq key is set' }
    if (service === 'elevenlabs') return keys.ELEVENLABS_API_KEY ? services.testEleven(keys.ELEVENLABS_API_KEY) : { ok: false, service: 'ElevenLabs', error: 'no ElevenLabs key is set' }
    if (service === 'liveavatar') return keys.LIVEAVATAR_API_KEY ? services.testLiveAvatar(keys.LIVEAVATAR_API_KEY) : { ok: false, service: 'LiveAvatar', error: 'no LiveAvatar key is set' }
    return { ok: false, error: 'unknown service (livekit, groq, elevenlabs, liveavatar)' }
  }

  /**
   * Gives a recording a voice at the clone provider (once: asking again returns the same one).
   * `code` tells the panel which note to show when it cannot: 'upload-off', 'no-key', 'no-sample', 'provider'.
   */
  const cloneSample = async ({ rootId, voiceId, name }) => {
    if (typeof voiceId !== 'string' || !ID_RE.test(voiceId)) return { ok: false, code: 'no-sample', error: 'unknown recording' }
    const clones = await store.readClones()
    if (clones[voiceId] !== undefined) return { ok: true, remote: { provider: clones[voiceId].provider, id: clones[voiceId].remoteId }, already: true }
    const settings = await store.readSettings()
    if (settings.cloneUpload !== true) return { ok: false, code: 'upload-off', error: 'sending recordings to the clone provider is off (Settings › Audio & Video Calls)' }
    const keys = await store.readKeys()
    if (!keys.ELEVENLABS_API_KEY) return { ok: false, code: 'no-key', error: 'no ElevenLabs key is set (Settings › Audio & Video Calls › Service)' }
    if (typeof rootId !== 'string' || !ROOT_RE.test(rootId)) return { ok: false, code: 'no-sample', error: 'unknown project' }
    // The recording is the one the app kept on this machine for that voice.
    let sample = null
    try {
      // The route that serves it wants DSH's session (0.2.3-alpha.2 and later): the same loopback sign-in as the call's own turns (call-host.mjs).
      const auth = await call.sessionCookie()
      const base = auth === null ? 'http://127.0.0.1:' + String(env.DSH_WEB_PORT ?? '3080') : auth.base
      const res = await doFetch(base + '/kybernos/voice-sample-audio?rootId=' + encodeURIComponent(rootId) + '&voiceId=' + encodeURIComponent(voiceId), { headers: auth === null ? {} : { cookie: auth.cookie }, signal: AbortSignal.timeout(15000) })
      if (res.status !== 200) return { ok: false, code: 'no-sample', error: 'the recording is not on this machine (HTTP ' + String(res.status) + ')' }
      const bytes = Buffer.from(await res.arrayBuffer())
      if (bytes.length === 0 || bytes.length > 12 * 1024 * 1024) return { ok: false, code: 'no-sample', error: 'the recording is empty or too large' }
      const mime = String(res.headers.get('content-type') ?? 'audio/mpeg').split(';')[0]
      sample = { bytes, mime, filename: voiceId + '.' + (mime.split('/')[1] ?? 'mp3').replace(/[^a-z0-9]/gi, '') }
    } catch (e) { return { ok: false, code: 'no-sample', error: 'could not read the recording: ' + text(e) } }
    const cleanName = (typeof name === 'string' && name.trim() !== '' ? name.trim() : voiceId).replace(/[\u0000-\u001f]/g, ' ').slice(0, 60)
    const made = await services.cloneVoice({ key: keys.ELEVENLABS_API_KEY, name: 'Kybernos · ' + cleanName, sample })
    if (made.ok !== true) return { ok: false, code: 'provider', error: made.error }
    const entry = await store.setClone(voiceId, { remoteId: made.remoteId, name: cleanName })
    return { ok: true, remote: { provider: entry.provider, id: entry.remoteId }, requiresVerification: made.requiresVerification === true }
  }

  /** Removes the clone at the provider, then forgets it here. The user's recording itself is not touched. */
  const deleteClone = async (voiceId) => {
    if (typeof voiceId !== 'string' || !ID_RE.test(voiceId)) return { ok: false, error: 'unknown recording' }
    const clones = await store.readClones()
    const clone = clones[voiceId]
    if (clone === undefined) return { ok: true, already: true }
    const keys = await store.readKeys()
    if (!keys.ELEVENLABS_API_KEY) return { ok: false, error: 'no ElevenLabs key is set: the clone cannot be deleted at the provider' }
    const gone = await services.deleteVoice({ key: keys.ELEVENLABS_API_KEY, remoteId: clone.remoteId })
    if (gone.ok !== true) return { ok: false, error: gone.error }
    await store.deleteClone(voiceId)
    return { ok: true }
  }

  /**
   * An agent's photo face at Anam (anam-avatar.mjs): `status`, `create` (the person's explicit consent, then the portrait is sent once) or
   * `delete` (at Anam for good, then forgotten here). `code` tells the page which note to show: 'no-key', 'consent', 'exists', 'photo',
   * 'no-face', 'provider'. Nothing is sent to Anam before the key and the consent are both there; the photo is never kept here.
   */
  const photoFace = async ({ action, agent, consent, photo, name } = {}) => {
    if (typeof agent !== 'string' || !/^[A-Za-z0-9._:-]{1,64}$/.test(agent)) return { ok: false, error: 'unknown agent' }
    const keys = await store.readKeys()
    const hasKey = typeof keys.ANAM_API_KEY === 'string' && keys.ANAM_API_KEY !== ''
    const faces = await store.readFaces()
    const face = faces[agent] ?? null
    const price = KEY_SERVICES.find((p) => p.id === 'anam').price
    if (action === 'status' || action === undefined) return { ok: true, hasKey, face, price }
    if (action === 'create') {
      if (!hasKey) return { ok: false, code: 'no-key', error: 'no Anam key is set (Settings › AI Providers and Models › Your keys)' }
      if (consent !== true) return { ok: false, code: 'consent', error: 'the person has not agreed to send the portrait to Anam' }
      if (face !== null) return { ok: false, code: 'exists', error: 'this agent already has a photo face: delete it first' }
      const m = typeof photo === 'string' ? /^data:(image\/(?:png|jpeg|jpg));base64,([A-Za-z0-9+/=]+)$/.exec(photo) : null
      if (m === null) return { ok: false, code: 'photo', error: 'the portrait must be a JPEG or PNG picture' }
      const cleanName = (typeof name === 'string' && name.trim() !== '' ? name.trim() : agent).replace(/[\u0000-\u001f]/g, ' ').slice(0, 40)
      const made = await createPhotoAvatar({ apiKey: keys.ANAM_API_KEY, name: cleanName + ' · Kybernos', photoBuffer: Buffer.from(m[2], 'base64'), mimeType: m[1], userConsentConfirmed: true, fetchImpl: doFetch })
      if (made.ok !== true) return { ok: false, code: Array.isArray(made.errors) ? 'photo' : 'provider', error: made.error }
      return { ok: true, hasKey, face: await store.setFace(agent, { avatarId: made.avatarId, name: cleanName }), price }
    }
    if (action === 'delete') {
      if (face === null) return { ok: false, code: 'no-face', error: 'this agent has no photo face' }
      if (!hasKey) return { ok: false, code: 'no-key', error: 'no Anam key is set: the face cannot be deleted at Anam' }
      const gone = await deletePhotoAvatar({ apiKey: keys.ANAM_API_KEY, avatarId: face.avatarId, fetchImpl: doFetch })
      // Already gone at Anam (deleted on its site): forgotten here too.
      if (gone.ok !== true && gone.status !== 404) return { ok: false, code: 'provider', error: gone.error }
      await store.deleteFace(agent)
      return { ok: true, hasKey, face: null, price }
    }
    return { ok: false, error: 'unknown action (status, create, delete)' }
  }

  /** The call engine's installer: `status` (what is going on) or `install` (start it; asking again while it runs only reports). */
  const engine = async (action) => {
    if (installer === null) return { ok: false, error: 'the installer is not available' }
    if (action === 'status') return installer.status()
    if (action === 'install') return installer.start()
    return { ok: false, error: 'unknown action (status, install)' }
  }

  /** A call was started for `agentId`: count it under the setup that agent really uses. */
  const recordCall = async (agentId) => {
    if (typeof store.recordCall !== 'function') return false
    let setup = null
    try { setup = effectiveAgent(await store.readSettings(), typeof agentId === 'string' ? agentId : '').setup } catch (e) { setup = null }
    return store.recordCall(setup)
  }
  return { everything, recordCall, patchSettings, setKeys, test, cloneSample, deleteClone, photoFace, avatars, runHealth, engine }
}
