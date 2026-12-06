// kybernos-call: the health check. One call asks every slot of the pipeline whether it works, and says what to do when it does not.
//
// The microphone is the page's to check (it is the browser that hears it); everything else is checked here: the key of the
// listening provider, a real sentence through the voice engine, the face provider's account, the LiveKit line, and the call
// engine on this computer. Each check is independent and bounded: one that hangs or throws never hides the others.
//
// A result is { id, status: 'ok' | 'warn' | 'bad', code, detail?, provider?, ms }. The page turns `code` into a sentence in the
// user's language; `detail` is the provider's own words, shown as is.
import { configOf } from './providers.mjs'
import { applySetup, modeOf, resolveSetup } from './call-setups.mjs'
const text = (e) => (e && e.message ? String(e.message) : String(e))
const refusal = (error) => /refus/i.test(String(error ?? ''))

export function createHealth ({ store, services, call, fetch: doFetch = (...a) => globalThis.fetch(...a), budgetMs = 30000 }) {
  const guarded = async (id, fn) => {
    const t0 = Date.now()
    let timer = null
    try {
      const out = await Promise.race([fn(), new Promise((resolve) => { timer = setTimeout(() => resolve({ status: 'bad', code: 'timeout' }), budgetMs) })])
      return Object.assign({ id, ms: Date.now() - t0 }, out)
    } catch (e) { return { id, ms: Date.now() - t0, status: 'bad', code: 'failed', detail: text(e).slice(0, 200) } } finally { if (timer !== null) clearTimeout(timer) }
  }

  // The core's voice routes want DSH's signed session (or the call worker's secret): the health check is the page's, so it hands on the cookie the page sent.
  const asPage = (base, cookie) => Object.assign({ 'content-type': 'application/json', origin: base }, typeof cookie === 'string' && cookie !== '' ? { cookie: cookie } : {})

  const listen = async (settings, keys, base, cookie) => {
    if (settings.use.listen === 'models-asr') {
      const chosen = configOf('models-asr', settings.providers['models-asr']).model
      if (chosen === '') return { status: 'bad', code: 'no-model', provider: 'models-asr' }
      const sep = chosen.indexOf(':')
      const res = await doFetch(base + '/kybernos/models/audio/probe', { method: 'POST', headers: asPage(base, cookie), body: JSON.stringify({ provider: chosen.slice(0, sep), model: chosen.slice(sep + 1) }), signal: AbortSignal.timeout(28000) })
      let out = null
      try { out = await res.json() } catch (e) { out = null }
      if (out !== null && out.ok === true) return { status: 'ok', code: 'ok', provider: 'models-asr', detail: chosen }
      const code = out !== null && typeof out.code === 'string' ? out.code : 'failed'
      return { status: 'bad', code: code === 'no-key' || code === 'no-address' || code === 'unknown-model' ? code : 'failed', provider: 'models-asr', detail: out !== null && out.error ? String(out.error).slice(0, 200) : 'none of the known ways of listening works with ' + chosen }
    }
    if (settings.use.listen === 'app-dictation') {
      const res = await doFetch(base + '/kybernos/voice/config', { headers: asPage(base, cookie), signal: AbortSignal.timeout(10000) })
      let out = null
      try { out = await res.json() } catch (e) { out = null }
      if (out !== null && out.ok === true && out.asr && out.asr.ready === true) return { status: 'ok', code: 'ok', provider: 'app-dictation' }
      return { status: 'bad', code: 'failed', provider: 'app-dictation', detail: out !== null && out.asr && out.asr.reason ? String(out.asr.reason).slice(0, 200) : 'the app’s dictation is not ready' }
    }
    if (settings.use.listen !== 'groq') return { status: 'warn', code: 'not-wired', provider: settings.use.listen }
    if (!keys.GROQ_API_KEY) return { status: 'bad', code: 'no-key', provider: 'groq' }
    const r = await services.testGroq(keys.GROQ_API_KEY)
    return r.ok === true ? { status: 'ok', code: 'ok', provider: 'groq' } : { status: 'bad', code: refusal(r.error) ? 'refused' : 'failed', provider: 'groq', detail: r.error }
  }

  const speak = async (settings, base, cookie) => {
    const voice = settings.defaultVoice
    const body = { text: 'Test.', lang: voice !== null && voice.lang !== '' ? voice.lang : 'en' }
    if (voice !== null) { body.engine = voice.engine; body.voice = voice.voice }
    const res = await doFetch(base + '/kybernos/tts/speak', { method: 'POST', headers: asPage(base, cookie), body: JSON.stringify(body), signal: AbortSignal.timeout(25000) })
    let out = null
    try { out = await res.json() } catch (e) { out = null }
    if (out === null || out.ok !== true) return { status: 'bad', code: 'failed', provider: voice === null ? 'app' : voice.engine, detail: out !== null && out.error ? String(out.error).slice(0, 200) : 'HTTP ' + String(res.status) }
    if (voice !== null && out.engine !== voice.engine) {
      const why = Array.isArray(out.attempts) && out.attempts[0] && out.attempts[0].error ? String(out.attempts[0].error).slice(0, 200) : ''
      return { status: 'warn', code: 'fell-back', provider: voice.engine, detail: why, usedEngine: out.engine }
    }
    return { status: 'ok', code: 'ok', provider: voice === null ? 'app' : voice.engine, renderMs: typeof out.ms === 'number' ? out.ms : null }
  }

  const face = async (settings, keys) => {
    if (settings.use.face === 'none') return { status: 'ok', code: 'voice-only' }
    // The Kybernos face is the server's: nothing to check on this computer (asking would wake a card that costs money). Whether the server offers it is known when a call asks.
    if (settings.use.face === 'kybernos') return { status: 'ok', code: 'server-face', provider: 'kybernos' }
    if (!keys.LIVEAVATAR_API_KEY) return { status: 'warn', code: 'no-key', provider: 'liveavatar' }
    const r = await services.testLiveAvatar(keys.LIVEAVATAR_API_KEY)
    return r.ok === true ? { status: 'ok', code: 'ok', provider: 'liveavatar', detail: r.detail } : { status: 'bad', code: refusal(r.error) ? 'refused' : 'failed', provider: 'liveavatar', detail: r.error }
  }

  const line = async () => {
    const r = await call.testLiveKit()
    if (r.ok === true) return { status: 'ok', code: 'ok', provider: 'livekit' }
    return { status: 'bad', code: /not all set/.test(String(r.error)) ? 'no-key' : (refusal(r.error) ? 'refused' : 'failed'), provider: 'livekit', detail: r.error }
  }

  const engine = async () => {
    const r = await call.engineCheck()
    if (r.ok === true) return { status: 'ok', code: r.code }
    return { status: 'bad', code: r.code, detail: r.detail }
  }

  /** `base` is this DSH's own address (http://127.0.0.1:<port>): the voice engine is asked through it, as a call does. `cookie` is the page's own session cookie. */
  // A setup run by the Kybernos agent has nothing on this computer to check but the sign-in: its blocks are the server's.
  const account = async () => {
    const signed = typeof call.agentSignedIn === 'function' && call.agentSignedIn() === true
    return signed ? { status: 'ok', code: 'ok', provider: 'kybernos' } : { status: 'bad', code: 'not-signed-in', provider: 'kybernos' }
  }

  /**
   * `setup` (an id): check that setup's blocks, laid over the settings as a call would, following its way of calling: the Kybernos agent
   * → the account; by stages → listen, speak, face (when it has one), line, engine. Without it: the chain of the settings as they are, every slot.
   */
  const run = async ({ base, cookie = '', setup = null }) => {
    const [saved, keys] = await Promise.all([store.readSettings(), store.readKeys()])
    const chosen = typeof setup === 'string' ? resolveSetup(saved, setup) : null
    if (typeof setup === 'string' && chosen === null) return { ok: false, error: 'unknown setup' }
    const settings = chosen !== null ? applySetup(saved, chosen) : saved
    const mode = chosen !== null ? modeOf(chosen) : 'stages'
    const jobs = mode === 'agent' ? [['account', () => account()]]
      : mode === 'mixed' ? []
        : [['listen', () => listen(settings, keys, base, cookie)], ['speak', () => speak(settings, base, cookie)]]
          .concat(chosen !== null && settings.use.face === 'none' ? [] : [['face', () => face(settings, keys)]])
          .concat([['line', () => line()], ['engine', () => engine()]])
    const checks = await Promise.all(jobs.map(([id, fn]) => guarded(id, fn)))
    return { ok: true, at: new Date().toISOString(), setup: chosen !== null ? chosen.id : null, mode, checks }
  }

  return { run }
}
