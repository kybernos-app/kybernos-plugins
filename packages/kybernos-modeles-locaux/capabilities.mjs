// « What can this computer do by itself? »: the other plugins ask for a capability (`pii.detect`, `classify.language`, `ocr`…), not for a model. The best provider
// that is ready answers; a model installed tomorrow takes over with no change in the plugin that asks.
const NAME = /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)?$/

export function createCapabilities () {
  const providers = [] // { capability, id, engine, rank, ready, run }
  const isReady = async (p) => { try { return await p.ready() === true } catch (e) { return false } }
  const of = (capability) => providers.filter((p) => p.capability === capability).sort((a, b) => b.rank - a.rank)
  const ready = async (capability) => { for (const p of of(capability)) if (await isReady(p)) return p; return null }
  return {
    /** Adds a provider; returns the function that takes it away. The highest `rank` that is ready wins. */
    provide ({ capability, id, engine = 'plugin', rank = 0, ready: can = () => true, run }) {
      if (typeof capability !== 'string' || !NAME.test(capability) || typeof id !== 'string' || id === '' || typeof run !== 'function') throw new TypeError('a provider needs a capability, an id and run()')
      const p = { capability, id, engine, rank, ready: can, run }
      providers.push(p)
      return () => { const i = providers.indexOf(p); if (i >= 0) providers.splice(i, 1) }
    },
    /** Everything on offer: [{ capability, id, engine, ready }], the best first in each capability. */
    list: () => Promise.all([...new Set(providers.map((p) => p.capability))].sort().flatMap((c) => of(c)).map(async (p) => ({ capability: p.capability, id: p.id, engine: p.engine, ready: await isReady(p) }))),
    /** Who would answer now: { id, engine }, or null. */
    async best (capability) { const p = await ready(capability); return p === null ? null : { id: p.id, engine: p.engine } },
    /** { ok: true, by, result }, or { ok: false, error }: 'none' when nothing installed can do it. Nothing is ever sent to a provider that is not on this computer. */
    async run (capability, input, { signal } = {}) {
      const p = await ready(capability)
      if (p === null) return { ok: false, error: 'none' }
      try { return { ok: true, by: p.id, result: await p.run(input, { signal }) } } catch (e) { return { ok: false, by: p.id, error: e !== null && typeof e === 'object' && typeof e.code === 'string' ? e.code : 'FAILED' } }
    }
  }
}
