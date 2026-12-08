// AI Routing for the Agent Teams at run time: who a teammate is (its name, `<team>-<role>`, given by the Team Lead) and what its
// role asks (the role's prompt in the team's kyber.yml). Read-only; any doubt answers null, and the teammate keeps the Lead's model.
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { TEAM_ID } from './chat.mjs'

const indent = (l) => l.length - l.replace(/^ +/, '').length
const nu = (v) => String(v).trim().replace(/^["']|["']$/g, '')

/** The roles of a kyber.yml: ids in order, and for each its prompt (a `prompt: |` block or a one-line `prompt:`) and its
 *  `needs.modality`. A small reader for this one shape, as the team page writes it; anything else is skipped. */
export const lireRoles = (texte) => {
  const lines = String(texte || '').replace(/\r/g, '').split('\n')
  const out = { ids: [], roles: {} }
  let i = lines.findIndex((l) => /^roles:\s*$/.test(l))
  if (i < 0) return out
  let end = lines.length
  for (let k = i + 1; k < lines.length; k += 1) { if (lines[k].trim() !== '' && indent(lines[k]) === 0) { end = k; break } }
  let cur = null
  let base = 0
  for (i = i + 1; i < end; i += 1) {
    const l = lines[i]
    const m = /^(\s*)-\s*id:\s*(.+)$/.exec(l)
    if (m !== null) { cur = { prompt: '', modality: null }; base = m[1].length; const id = nu(m[2]); if (id !== '' && out.roles[id] === undefined) { out.ids.push(id); out.roles[id] = cur } else cur = null; continue }
    if (cur === null || l.trim() === '') continue
    const bloc = /^(\s*)prompt:\s*[|>][-+]?\s*$/.exec(l)
    if (bloc !== null && indent(l) > base) {
      const cle = bloc[1].length
      const corps = []
      let bi = -1
      let j = i + 1
      for (; j < end; j += 1) {
        const x = lines[j]
        if (x.trim() === '') { corps.push(''); continue }
        if (indent(x) <= cle) break
        if (bi < 0) bi = indent(x)
        corps.push(x.slice(Math.min(bi, indent(x))))
      }
      while (corps.length > 0 && corps[corps.length - 1] === '') corps.pop()
      cur.prompt = corps.join('\n')
      i = j - 1
      continue
    }
    const ligne = /^\s*prompt:\s*(.+)$/.exec(l)
    if (ligne !== null && indent(l) > base) { cur.prompt = nu(ligne[1]); continue }
    const mod = /^\s*modality:\s*(.+)$/.exec(l)
    if (mod !== null && indent(l) > base) cur.modality = nu(mod[1])
  }
  return out
}

/** `(team, role)` → `{ ids, prompt, modality }` for the teams of `<home>/kybers`; `role` null → the ids alone. Read again when the file changes. */
export const lecteurEquipes = (home) => {
  const vu = new Map()
  return (team, role) => {
    if (!TEAM_ID.test(String(team || ''))) return null
    for (const nom of ['kyber.yml', 'kyber.yaml']) {
      const f = join(home, 'kybers', team, nom)
      let st = null
      try { st = statSync(f) } catch (e) { continue }
      let e = vu.get(f)
      if (e === undefined || e.mtime !== st.mtimeMs) {
        try { e = { mtime: st.mtimeMs, r: lireRoles(readFileSync(f, 'utf8')) } } catch (x) { return null }
        vu.set(f, e)
      }
      if (role === null || role === undefined) return { ids: e.r.ids, prompt: '', modality: null }
      const r = e.r.roles[role]
      return r === undefined ? null : { ids: e.r.ids, prompt: r.prompt, modality: r.modality }
    }
    return null
  }
}

/** The name the parent gave a teammate: the parent's `subagent/catalog` entry for it (written as the child starts, so it is waited
 *  for a little), else the child's own label. */
export const nomDuMembre = async (agent, { essais = 10, pause = 50 } = {}) => {
  const id = agent.id
  let parentId = null
  try { parentId = agent.session.header.parentSession } catch (e) { parentId = null }
  for (let k = 0; k < essais && typeof parentId === 'string'; k += 1) {
    try {
      const p = agent.ctx && agent.ctx.agents && typeof agent.ctx.agents.get === 'function' ? agent.ctx.agents.get(parentId) : null
      const ev = p && p.session && typeof p.session.ownEvents === 'function' ? p.session.ownEvents() : []
      for (let i = ev.length - 1; i >= 0; i -= 1) {
        const e = ev[i]
        if (e && e.type === 'subagent/catalog' && e.data && e.data.childId === id && typeof e.data.name === 'string') return e.data.name
      }
    } catch (e) { break }
    await new Promise((r) => setTimeout(r, pause))
  }
  try {
    const d = agent.session.ownEvents().find((e) => e && e.type === 'subagent/descriptor')
    return d && d.data && typeof d.data.label === 'string' ? d.data.label : null
  } catch (e) { return null }
}
