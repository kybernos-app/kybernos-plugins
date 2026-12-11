// « 100 % privé » for every plugin of this DSH, not only the chat: while the switch is on, a request from this process to an AI service outside
// the person's machines fails before it leaves. The chat's own model calls are held earlier (chat.mjs, `llm/stream`) with a sentence; this is the
// net under every other call a plugin makes with `fetch` (a picture, a voice, a transcription, a probe, a search that summarises…).
//
// What counts as an AI service: a host of the known list below, and any address whose path is an AI API's (`…/v1/chat/completions`, `/v1/images/…`,
// `/v1/audio/…`, also behind a prefix: `/v1/openai/chat/completions`). Not the whole host of a provider route: the Kybernos route's host is also the
// account's, whose other calls (the profile, a GPU task) must go on. The loopback is never touched, and an origin
// on the allow list (`globalThis[Symbol.for('kybernos.private.allow')]`, a Set: « Mon GPU » puts its gateway there for the task it opened) passes.
// Not covered: a program started outside this process (the call worker in Python), which has its own guard or none.
export const HOTES_IA = [
  'openai.com', 'anthropic.com', 'generativelanguage.googleapis.com', 'aiplatform.googleapis.com', 'fal.run', 'fal.ai', 'replicate.com',
  'elevenlabs.io', 'cartesia.ai', 'groq.com', 'deepgram.com', 'openrouter.ai', 'together.xyz', 'together.ai', 'mistral.ai', 'deepseek.com',
  'modal.run', 'x.ai', 'perplexity.ai', 'heygen.com', 'liveavatar.com', 'runwayml.com', 'lumalabs.ai', 'stability.ai', 'ideogram.ai',
  'voyageai.com', 'cohere.com', 'cohere.ai', 'minimax.io', 'minimaxi.com', 'moonshot.ai', 'moonshot.cn', 'dashscope.aliyuncs.com', 'z.ai',
  'bigmodel.cn', 'deepinfra.com', 'fireworks.ai', 'cerebras.ai', 'sambanova.ai', 'hyperbolic.xyz', 'novita.ai', 'anam.ai', 'tavus.io',
  'assemblyai.com', 'speechmatics.com', 'opencode.ai', 'kimi.com', 'huggingface.co', 'nebius.com', 'scaleway.ai', 'vercel.sh', 'ai-gateway.vercel.sh',
]
const CHEMIN_IA = /\/v1(?:beta\d*)?\/(?:[a-z_-]{1,40}\/){0,2}(?:chat\/completions|completions|responses|messages|embeddings|images|videos|audio|decisions)(?:[/?#]|$)/i
const BOUCLE = /^(?:127(?:\.\d{1,3}){3}|localhost|\[?::1\]?)$/i
const ALLOW = Symbol.for('kybernos.private.allow')
const MARQUE = Symbol.for('kybernos.private.fetch')

const hoteDe = (h) => String(h || '').toLowerCase().replace(/\.$/, '')
const dansListe = (hote, liste) => liste.some((d) => hote === d || hote.endsWith('.' + d))

/** Is this address an AI service outside the person's machines? */
export function estAppelIa (adresse, { autorises = null } = {}) {
  let u
  try { u = new URL(String(adresse)) } catch (e) { return false }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
  const hote = hoteDe(u.hostname)
  if (BOUCLE.test(hote)) return false
  if (autorises instanceof Set && autorises.has(u.origin)) return false
  return dansListe(hote, HOTES_IA) || CHEMIN_IA.test(u.pathname)
}

/** Wraps this process's `fetch` once. `actif()` says whether « 100 % privé » is on (read at every call).
 *  Returns the function that puts the original back. A refused call rejects like a network error, with a sentence that says why. */
export function installerGarde ({ actif, log = () => {} } = {}) {
  const cible = globalThis
  const avant = cible.fetch
  if (typeof avant !== 'function') return () => {}
  if (avant[MARQUE] === true) return () => {}
  const garde = function (entree, init) {
    let on = false
    try { on = actif() === true } catch (e) { on = true }   // a switch that cannot be read is taken as on: fail closed
    if (on) {
      const url = typeof entree === 'string' ? entree : (entree && typeof entree.url === 'string' ? entree.url : String(entree))
      const autorises = cible[ALLOW] instanceof Set ? cible[ALLOW] : null
      if (estAppelIa(url, { autorises })) {
        let hote = '?'
        try { hote = new URL(url).hostname } catch (e) { /* kept '?' */ }
        log('100 % private: a call to ' + hote + ' was held, nothing sent')
        return Promise.reject(new TypeError('100 % private: ' + hote + ' is an AI service outside your machines; nothing was sent.'))
      }
    }
    return avant.call(this, entree, init)
  }
  garde[MARQUE] = true
  cible.fetch = garde
  return () => { if (cible.fetch === garde) cible.fetch = avant }
}
