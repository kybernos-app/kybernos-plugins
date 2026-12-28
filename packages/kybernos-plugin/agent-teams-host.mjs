// The AI Agent Teams, as another bundle of this DSH may read them on the HOST: `globalThis[Symbol.for('kybernos.agentTeams')]` (the browser half publishes the same symbol for the
// pages, client.js). Kybernos Connect asks it who a bot or a number was given to, and what that agent is told. Read-only, and the same shapes as the browser's seam:
//
//   list()        [{ id, name, icon, color, members, roles }]   (`roles`: their ids)
//   resolve(id)   { id, name, mission, topology, skills, file, coordinator, roles: [{ id, kind, provider, model, fallback, reasoningEffort, fallbackReasoningEffort, prompt }], stages: [{ id, roles, gate }] } or null
//
// A team is a folder with a `kyber.yml` under one of `roots()` (the first root that has an id wins, as on the Agent Teams page). `kaby` and `default` are never teams.
// The files are read again at most every REREAD_MS; a file that cannot be read is a team that is not there. Nothing here throws.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { listTeams } from './agent-teams-prompt.mjs'
import { readRolePromptBlock } from './kyber-role-prompt.mjs'

export const TEAMS_SEAM = Symbol.for('kybernos.agentTeams')
const REREAD_MS = 2000

const readOf = (file) => { try { return readFileSync(file, 'utf8') } catch (e) { return null } }
const looksOf = (root) => {
  try { const j = JSON.parse(readFileSync(join(root, '.kyber-ui.json'), 'utf8')); return j !== null && typeof j === 'object' && !Array.isArray(j) ? j : {} } catch (e) { return {} }
}
const word = (v, max) => (typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : null)

/** `parse` is the core plugin's reader of a `kyber.yml`; `roots()` the folders that hold the teams, in order. */
export function createTeamsSeam ({ roots, parse, now = Date.now }) {
  let at = -Infinity
  let teams = []
  const read = () => {
    const t = now()
    if (t - at < REREAD_MS) return teams
    at = t
    const out = []
    const seen = new Set(['kaby', 'default'])
    let folders = []
    try { folders = roots() } catch (e) { folders = [] }
    for (const root of new Set(folders.filter((r) => typeof r === 'string' && r !== ''))) {
      const looks = looksOf(root)
      for (const id of listTeams(root)) {
        if (seen.has(id)) continue
        let file = join(root, id, 'kyber.yml')
        let text = readOf(file)
        if (text === null) { file = join(root, id, 'kyber.yaml'); text = readOf(file) }
        if (text === null) continue
        let doc
        try { doc = parse(text) } catch (e) { continue }
        seen.add(id)
        const look = looks[id] !== null && typeof looks[id] === 'object' ? looks[id] : {}
        out.push({ id, file, text, doc, name: word(look.name, 80) ?? id, icon: word(look.icon, 40), color: word(look.color, 20), coordinator: word(look.coordinator, 64) })
      }
    }
    teams = out
    return teams
  }
  // The page's reader keeps a role's prompt short; what the agent is told is the whole block.
  const promptOf = (team, role) => {
    try { const full = readRolePromptBlock(team.text, role.id); if (typeof full === 'string' && full.trim() !== '') return full.trim() } catch (e) { /* the short one */ }
    return typeof role.prompt === 'string' ? role.prompt : ''
  }
  const rolesOf = (team) => (Array.isArray(team.doc.roles) ? team.doc.roles : []).filter((r) => r !== null && typeof r === 'object' && typeof r.id === 'string' && r.id !== '')
  return Object.freeze({
    version: 1,
    list: () => read().map((k) => ({ id: k.id, name: k.name, icon: k.icon, color: k.color, members: rolesOf(k).length, roles: rolesOf(k).map((r) => r.id) })),
    resolve: (id) => {
      const k = read().find((x) => x.id === id)
      if (k === undefined) return null
      return {
        id: k.id,
        name: k.name,
        mission: typeof k.doc.mission === 'string' ? k.doc.mission : '',
        topology: word(k.doc.topology, 40),
        skills: Array.isArray(k.doc.skills) ? k.doc.skills.slice(0, 40) : [],
        file: k.file,
        coordinator: k.coordinator,
        roles: rolesOf(k).map((r) => ({ id: r.id, kind: word(r.kind, 64), provider: word(r.provider, 100), model: word(r.model, 200), fallback: word(r.fallback, 200), reasoningEffort: word(r.reasoningEffort, 32), fallbackReasoningEffort: word(r.fallbackReasoningEffort, 32), prompt: promptOf(k, r) })),
        stages: (Array.isArray(k.doc.stages) ? k.doc.stages : []).filter((s) => typeof s.id === 'string' && s.id !== '').map((s) => ({ id: s.id, roles: Array.isArray(s.roles) ? s.roles : [], gate: s.gate === true })),
      }
    },
  })
}

/** Publishes the seam; returns what takes it back. */
export function publishTeamsSeam (options) {
  const seam = createTeamsSeam(options)
  try { globalThis[TEAMS_SEAM] = seam } catch (e) { /* read-only global */ }
  return () => { try { if (globalThis[TEAMS_SEAM] === seam) delete globalThis[TEAMS_SEAM] } catch (e) { /* gone */ } }
}
