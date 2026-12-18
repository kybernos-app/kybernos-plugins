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

/** `llm/stream`, outermost: only the two Kybernos routes are looked at, and only their failed end is touched. */
export const cleanCloudStream = (options, next, log = () => {}) => {
  if (options === null || typeof options !== 'object' || (options.provider !== 'kybernos' && options.provider !== GPU)) return next()
  const reword = options.provider === GPU ? rewordGpuFailure : rewordFailure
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
