// Capture request attribution at the last transport boundary, not from the active tab.
import { createWorkspaceAttribution } from './workspace-attribution.mjs'

export function mountWorkspaceRequestHeaders (ctx, { home, expectedBaseURL }) {
  const resolveOwner = sessionId => {
    const records = ctx.get('workspaceRegistry')?.list?.()
    if (!Array.isArray(records)) return null
    const owners = records.filter(record => Array.isArray(record?.sessionIds) && record.sessionIds.includes(sessionId))
    return owners.length === 1 ? owners[0].id : null
  }
  const store = createWorkspaceAttribution({ home, resolveOwner, expectedBaseURL })
  ctx.effect(() => ctx.on('llm-pi-ai/request-headers', (request, _headers, next) => {
    // Other contributors may refuse the request. Never swallow their errors or
    // record an association before they have selected the final billing account.
    const headers = next()
    try { return store.prepare(request, headers) } catch { return headers }
  }, { prepend: true }), 'kybernos-cloud: workspace request attribution')
  return store
}
