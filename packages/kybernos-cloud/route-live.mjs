// Whether DSH's live model route still lists the catalogue the plugin imported. Pure; read by index.js.

/** The model ids the LIVE route lists (same reading as `liveRouteSpace`), sorted; `undefined` when DSH cannot say. A cloud computer's start re-renders its own
 *  one-model route over the whole `llm-pi-ai` entry (services/computer-image/render-profile.sh, a later patch replaces the entry's config): the imported catalogue is
 *  then gone from the picker although the state still says it is there (recette 2026-12-07, one model left on the trial computer). */
export const routeIdsOf = (forms, providerId) => {
  const form = Array.isArray(forms) ? forms.filter((f) => f !== null && typeof f === 'object' && f.ns === 'llm-pi-ai')[0] : undefined
  const providers = form !== undefined && form.value !== null && typeof form.value === 'object' ? form.value.providers : undefined
  const provider = providers !== null && typeof providers === 'object' ? providers[providerId] : undefined
  if (provider === null || typeof provider !== 'object') return undefined
  return (Array.isArray(provider.models) ? provider.models : []).map((m) => (m !== null && typeof m === 'object' ? m.id : null)).filter((id) => typeof id === 'string').sort()
}
/** Whether the live route still lists what was imported: true when DSH cannot say (nothing to compare, nothing rewritten for nothing). */
export const routeHolds = (live, importedIds) => live === undefined || !Array.isArray(importedIds) || JSON.stringify(live) === JSON.stringify(importedIds.slice().sort())
