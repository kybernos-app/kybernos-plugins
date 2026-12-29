// Only direct uploads are covered here. Chat history, project files and automatic
// context have distinct owners and are never granted by a document viewer role.
import { createDocumentViewers } from './workspace-document-viewers.mjs'
import { pageSeat } from './workspace-page-seat.mjs'

export function createDocumentAccess ({ home, directory = () => globalThis[Symbol.for('kybernos.workspaceMembers')] }) {
  const store = createDocumentViewers({ home })
  const members = async () => {
    try {
      const port = directory()
      if (port?.version !== 1) return null
      const result = await port.read()
      if (typeof result?.teamId !== 'string' || !result.teamId || !Array.isArray(result.members)) return null
      return { teamId: result.teamId, members: result.members.map(({ id, name }) => ({ id, name })) }
    } catch { return null }
  }
  const owner = req => pageSeat(req)?.kind === 'owner'
  // A name is a display label, never authority. Do not let the owner pick
  // between indistinguishable labels or grant a selection after directory drift.
  const ambiguous = team => {
    const labels = team.members.map(m => m.name.normalize('NFKC').trim().toLowerCase())
    return labels.includes('') || new Set(labels).size !== labels.length
  }
  const denied = { ok: false, error: 'owner-only' }
  return {
    owner,
    // GET without choose=1 is local only, including polling of the Access tab.
    async describe (req, workspaceId, choose) {
      if (!owner(req)) return denied
      const team = choose ? await members() : null
      if (!owner(req)) return denied
      const policy = store.get(workspaceId)
      if (!policy.ok) return policy
      const summary = { ok: true, rev: policy.rev, count: policy.viewerIds.length }
      if (!choose) return summary
      if (!team || (policy.teamId && policy.teamId !== team.teamId)) {
        return { ...summary, unavailable: team ? 'different-team' : 'no-team' }
      }
      if (ambiguous(team)) return { ...summary, unavailable: 'ambiguous' }
      const granted = new Set(policy.viewerIds)
      return { ...summary, teamId: team.teamId, members: team.members.map(({ id, name }) => ({ id, name, on: granted.has(id) })) }
    },
    async change (req, body) {
      if (!owner(req)) return denied
      if (!Array.isArray(body?.viewerIds)) return { ok: false, error: 'bad-request' }
      const team = body.viewerIds.length ? await members() : null
      if (!owner(req)) return denied
      if (body.viewerIds.length && (!team || team.teamId !== body.teamId)) return { ok: false, error: 'team-changed' }
      if (team && (ambiguous(team) || body.viewerIds.some(id => !team.members.some(m => m.id === id)))) return { ok: false, error: 'team-changed' }
      const result = store.set({ workspaceId: body.workspaceId, rev: body.rev, teamId: body.viewerIds.length ? body.teamId : null, viewerIds: body.viewerIds }, team)
      return result.ok ? { ok: true, rev: result.rev, count: result.viewerIds.length } : result
    },
    // Return a second check for the point immediately before sending the bytes.
    async authorize (req, workspaceId) {
      const seat = pageSeat(req)
      if (seat?.kind === 'owner') return { owner: true, valid: () => owner(req) }
      if (seat?.kind !== 'person' || req.method !== 'GET') return null
      const policy = store.get(workspaceId)
      if (!policy.ok || !policy.viewerIds.includes(seat.id)) return null
      const team = await members()
      const valid = () => {
        const fresh = pageSeat(req)
        return fresh?.kind === 'person' && fresh.id === seat.id && store.allows(workspaceId, fresh.id, team)
      }
      return valid() ? { owner: false, valid } : null
    }
  }
}
