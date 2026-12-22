// What a chat reads when the supplier BEHIND Kybernos Cloud turns a call away.
//
// Owner, 2026-12-18: his chat showed « 400: {"message":"Team budget exceeded… (https://vercel.com/…)","code":"upstream_rejected"} ».
// That refusal is about the platform's own supplier account, never about the person: no supplier name, no JSON, no admin address may reach
// the page. The engine prints the message of the failed stream as it is, so the failure is reworded here, on `llm/stream`, before the engine
// records it. The raw text goes to the log. A refusal about the person's OWN budget (402, budget_held) keeps its words.
// Pure: no ctx, no file, no clock.

/** The failure code the page's card (« Kybernos Cloud is temporarily unavailable ») and Auto Mode know. */
export const CLOUD_UNAVAILABLE = 'CLOUD_UNAVAILABLE'
/** English, like the engine's own « This turn failed » beside it; the card above the box says it in the person's language. */
export const CLOUD_UNAVAILABLE_TEXT = 'Kybernos Cloud is temporarily unavailable.'
/** The supplier's own budget (`upstream_account_refused`: the code a later server may give it), or any text that names the supplier. */
const SUPPLIER = /upstream_account_refused|team budget exceeded|budgets? & spend|vercel|ai[ -]gateway/i

/** The failure to show in place of this one, or null when it can be shown as it is. */
export const rewordFailure = (failure) => {
  if (failure === null || typeof failure !== 'object' || typeof failure.message !== 'string' || !SUPPLIER.test(failure.message)) return null
  return { ...failure, code: CLOUD_UNAVAILABLE, message: CLOUD_UNAVAILABLE_TEXT }
}

/** The route of « My GPU » (gpu-route.mjs), served by this DSH itself: its refusals are already worded for the person, inside a JSON body. */
const GPU = 'kybernos-gpu'
/** A « My GPU » failure with its sentence alone: no JSON, no internal code in brackets. Null when it can be shown as it is. */
export const rewordGpuFailure = (failure) => {
  if (failure === null || typeof failure !== 'object' || typeof failure.message !== 'string') return null
  const at = failure.message.indexOf('{')
  if (at < 0) return null
  let said = null
  try { const body = JSON.parse(failure.message.slice(at)); said = body !== null && typeof body === 'object' ? (body.message ?? (body.error && body.error.message)) : null } catch (e) { return null }
  if (typeof said !== 'string' || said === '') return null
  return { ...failure, message: said.replace(/ \([a-z0-9_]+, \d{3}\)(?=\.?$)/, '') }
}

/** Another provider's own quota (recette 2026-12-22, R22-51): under the engine's code the chat explained it with the Kybernos allowance (« 92% of your 5 hours… »). */
export const PROVIDER_QUOTA = 'PROVIDER_QUOTA'
/** A model the provider no longer serves (R22-50): the chat showed « 404: {"message": …} » and nothing to do about it. */
export const MODEL_GONE = 'MODEL_GONE'
const GONE = /\bmodel\b[^{}]{0,120}\b(not found|does not exist|no longer available|(?:has been|was) (?:deprecated|retired|removed))/i
/** The failure of a model that is gone, or of another provider's quota, in words. Null when it can be shown as it is. */
export const rewordProviderFailure = (failure, provider) => {
  if (failure === null || typeof failure !== 'object' || typeof failure.message !== 'string') return null
  if (failure.status === 404 && GONE.test(failure.message)) return { ...failure, code: MODEL_GONE, message: 'This model is no longer available from its provider.' }
  if (failure.code === 'QUOTA' && provider !== 'kybernos' && provider !== GPU) return { ...failure, code: PROVIDER_QUOTA, message: 'The quota of this provider (' + provider + ') is used up.' }
  return null
}

/** `llm/stream`, outermost: only a failed end is touched. */
export const cleanCloudStream = (options, next, log = () => {}) => {
  if (options === null || typeof options !== 'object' || typeof options.provider !== 'string') return next()
  const own = options.provider === GPU ? rewordGpuFailure : (options.provider === 'kybernos' ? rewordFailure : () => null)
  const reword = (failure) => own(failure) ?? rewordProviderFailure(failure, options.provider)
  return (async function * () {
    for await (const chunk of next()) {
      const reason = chunk !== null && typeof chunk === 'object' && chunk.type === 'finish' ? chunk.reason : null
      const clean = reason !== null && typeof reason === 'object' && reason.kind === 'error' ? reword(reason.failure) : null
      if (clean === null) { yield chunk; continue }
      log('[kybernos-cloud] ' + options.provider + '/' + options.model + ' was turned away: ' + reason.failure.message.slice(0, 400))
      yield { ...chunk, reason: { ...reason, failure: clean } }
    }
  })()
}
