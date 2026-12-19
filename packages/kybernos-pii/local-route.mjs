// Does a call stay on this computer? Same reading as AI Routing (kybernos-auto/modeles.mjs): a route whose address is a loopback one (« My GPU »
// goes through this app's own), or Ollama's. A model Ollama hosts in its cloud (`name:cloud`) leaves. Unknown leaves: it is masked.
const LOOP = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\]|::1)$/i
const CLOUD = /(?:^|[:-])cloud$/i

export const staysHere = (options, providers) => {
  const p = providers !== null && typeof providers === 'object' ? providers[options.provider] : undefined
  if (p === null || typeof p !== 'object' || CLOUD.test(String(options.model))) return false
  try { return LOOP.test(new URL(String(p.baseURL)).hostname) } catch (e) { return false }
}

/** The provider profiles of the engine, 15 s at most old; {} when they cannot be read. */
export const providerReader = (settings, now = Date.now) => {
  let cache = {}
  let at = -Infinity
  return async () => {
    if (now() - at < 15000) return cache
    try {
      const s = settings()
      let list = await s.describe()
      if (list && !Array.isArray(list) && list.value && Array.isArray(list.value.namespaces)) list = list.value.namespaces
      const ns = Array.isArray(list) ? list.find((x) => x !== null && typeof x === 'object' && x.ns === 'llm-pi-ai') : undefined
      cache = ns && ns.value && ns.value.providers && typeof ns.value.providers === 'object' ? ns.value.providers : {}
    } catch (e) { cache = {} }
    at = now()
    return cache
  }
}
