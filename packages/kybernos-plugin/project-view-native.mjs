// Server-side only. Translate a proposal for a NEW view, never inherit an open demo view or accept a save command.
import { parseView, proposeView, projectStateLabels } from './project-view.mjs'

const columns = { nom: ['title'], statut: ['status', 'health'], budget: ['budget', 'currency'], progress: ['progress'] }
const axes = { on_track: 'health', at_risk: 'health', blocked: 'health', in_progress: 'status', done: 'status' }
const states = new Map(Object.entries(axes).map(([v, k]) => [projectStateLabels[v], [k, v]]))

export function projectViewSpec (raw) {
  const p = parseView(raw, 'Projets')
  if (!p?.name || ![0, 5].includes(p.mode ?? 0) || p.group || p.favs || p.logic === 'or') return null
  const cols = p.cols ?? Object.keys(columns)
  if (cols.some(k => !Object.hasOwn(columns, k))) return null
  const sorts = [], items = []
  for (const [key, direction] of p.sort ?? []) {
    if (!['nom', 'budget', 'progress'].includes(key) || sorts.length === 3) return null
    sorts.push({ k: columns[key][0], dir: direction === 1 ? 'asc' : 'desc' })
  }
  for (const [key, op, value] of p.filters ?? []) {
    // Text folding differs between engines. No deadline, favourite or combined status sort exists here.
    if (op !== '=' || !['statut', 'progress', 'budget'].includes(key)) return null
    if (key === 'statut') {
      if (!states.has(value)) return null
      const [k, v] = states.get(value)
      items.push({ k, op: 'is', v })
    } else items.push({ k: key, op: 'eq', v: Number(value) })
  }
  const visible = new Set(cols.flatMap(k => columns[k]))
  if ([...items, ...sorts].some(x => x.k === 'budget')) { visible.add('budget'); visible.add('currency') }
  return { name: p.name.trim(), kind: p.mode === 5 ? 'cards' : 'table', columns: [...visible], filter: { conj: 'and', items }, sorts }
}

export async function proposeProjectView ({ text, llm, selectModel, signal }) {
  const result = await proposeView({ input: { table: 'Projets', text }, llm, selectModel, signal })
  if (!result.ok) return result
  const view = projectViewSpec(JSON.stringify(result.patch))
  return view ? { ok: true, view } : { ok: false, error: 'unsupported' }
}
