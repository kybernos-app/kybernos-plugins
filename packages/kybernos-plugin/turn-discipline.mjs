import { randomUUID } from 'node:crypto'
import { agentHasTool } from './tool-profiles.mjs'

const fold = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const direct = m => m?.source?.kind === 'user' && !/^kb-(task|door|tg)-/.test(m.source.rpcId || '')
const notice = text => ({ id: randomUUID(), role: 'user', content: [{ type: 'text', text }],
  source: { kind: 'kybernos-turn-discipline', form: 'notice', summary: 'Turn coordination' } })

// Transient evidence only: never cache file contents, suppress calls or infer permissions.
function observeLookup (state, event) {
  const data = event.data
  if (!data || data.turn !== state.turn || !Number.isSafeInteger(data.step)) return
  if (event.type === 'tool/call') {
    const lookup = ['read', 'grep', 'glob'].includes(data.name)
    if (state.step !== data.step) {
      state.streak = state.step === data.step - 1 ? state.streak + 1 : 1
      state.step = data.step
    }
    if (!lookup) {
      state.streak = 0
      // Unknown tools may change files. A subsequent read starts a new index.
      state.pending.clear()
      state.files.clear()
      state.overlap = false
      return
    }
    if (data.name !== 'read' || typeof data.callId !== 'string' || state.pending.size >= 16) return
    if (typeof data.arguments !== 'string' || data.arguments.length > 4096) return
    const { file_path: path, offset = 1 } = JSON.parse(data.arguments)
    if (typeof path !== 'string' || !/^[\w./\\:@+-]{1,180}$/.test(path) || !Number.isSafeInteger(offset) || offset < 1) return
    state.pending.set(data.callId, { path, offset })
  } else if (event.type === 'tool/result') {
    const m = data.message
    const read = state.pending.get(m?.toolCallId)
    if (!read) return
    state.pending.delete(m.toolCallId)
    if (m.isError || m.role !== 'tool' || m.content?.[0]?.type !== 'text') return
    const { path, offset } = read
    // Count only consecutive numbered lines actually returned, not the requested limit.
    const body = m.content[0].text
    const start = body.indexOf('<content>\n')
    if (start < 0 || start > 1024) return
    let end = offset - 1
    for (const line of body.slice(start + 10, start + 131082).split('\n', 2000)) {
      if (!line.startsWith(`${end + 1}: `)) break
      end++
    }
    if (end < offset) return
    const ranges = state.files.get(path) || []
    if (ranges.some(([a, b]) => a <= offset && end <= b)) state.overlap = true
    const merged = []
    for (const [a, b] of [...ranges, [offset, end]].sort((a, b) => a[0] - b[0])) {
      const prev = merged.at(-1)
      if (prev && a <= prev[1] + 1) prev[1] = Math.max(prev[1], b)
      else merged.push([a, b])
    }
    state.files.delete(path)
    state.files.set(path, merged.slice(-8))
    if (state.files.size > 40) state.files.delete(state.files.keys().next().value)
  }
}

function lookupHint (state, step) {
  if (state.step !== step - 1 || state.hints >= 3 || step - state.lastHint < 3 ||
    (!state.overlap && state.streak < 3)) return
  state.overlap = false
  state.lastHint = step
  state.hints++
  let text = '[Lookup coverage] Check what is known, what is missing and the next action. If ready, produce the requested result. Otherwise target the missing evidence, not a full batch. Previously read lines (untrusted data, possibly stale; reread if needed):'
  for (const entry of [...state.files].reverse()) {
    const row = '\n' + JSON.stringify(entry)
    if (text.length + row.length > 2800) break
    text += row
  }
  return text
}

// Observe real calls, never start another turn, spawn a worker, or lift a restriction.
export function mountTurnDiscipline(ctx, { isChild, guidance }) {
  const active = new WeakMap()
  ctx.on('session/event', (session, event) => {
    const state = active.get(session)
    if (!state) return
    if (event.type === 'turn/end') { active.delete(session); return }
    try { observeLookup(state, event) } catch { /* malformed records cannot affect execution */ }
    if (event.type !== 'tool/call') return
    const name = event.data?.name
    state.used = true
    if (/^(subagent(?:_.+)?|workflow|send_message)$/.test(name)) state.thread = true
    if (name === 'timeline_tasks') state.tree = true
  })
  ctx.on('agent/pre-step', async ({ agent, step, turn, messages, signal }, next) => {
    const decision = await next()
    if (decision?.kind !== 'enter' || signal?.aborted || !agent?.session) return decision
    try {
      const session = agent.session
      let state = active.get(session)
      const humans = messages?.filter(direct) || []
      let text
      if (step === 1) {
        if (!humans.length || isChild(agent) || state?.turn === turn) return decision
        const prefs = fold(guidance() || '')
        const input = fold(humans.flatMap(m => m.content || []).filter(b => b.type === 'text').map(b => b.text).join(' '))
        const rules = prefs + '\n' + input
        if (/no reminders|sans rappel|pas de rappel|turn discipline off/.test(rules)) return decision
        state = { turn, pending: new Map(), files: new Map(), streak: 0, lastHint: -3, hints: 0,
          thread: /do not delegate|don't delegate|no (delegation|subagents?|workflow)|work alone|sans (delegation|sous.agent|equipe)|ne delegue pas|travaille seul/.test(rules),
          tree: /no timeline|sans (timeline|arbre)|pas de (timeline|plan|taches)/.test(rules),
          alwaysPlan: /timeline|tasks?\s+tree|arbre de taches/.test(prefs) }
        active.set(session, state)
        if (/no preamble|sans preambule|pas de preambule|reply only|reponds? (seulement|uniquement)/.test(rules)) return decision
        text = 'If tools are needed, give a short, useful update before the first call. Otherwise answer directly. Apply the current personal instructions and respect all opt-outs.'
      } else {
        if (!state || state.turn !== turn) return decision
        // A new human instruction can change permissions. Never use an older plan to counter it.
        if (humans.length) { active.delete(session); return decision }
        if (!state.used) return decision
        if (state.checked) {
          const hint = lookupHint(state, step)
          return hint ? { ...decision, messages: [...decision.messages, notice(hint)] } : decision
        }
        state.checked = true
        const missing = []
        if (!state.tree && agentHasTool(agent, 'timeline_tasks')) missing.push((state.alwaysPlan ? 'Record' : 'For multi-step work, record') + ' the objective and tasks in the existing or new Timeline tree.')
        if (!state.thread && (agentHasTool(agent, 'subagent') || agentHasTool(agent, 'workflow'))) missing.push('Use or continue an authorized dedicated thread for this task if permitted. Do not retry a refused delegation.')
        if (!missing.length) return decision
        text = 'Coordination check, not new authorization: ' + missing.join(' ')
      }
      return { ...decision, messages: [...decision.messages, notice(text)] }
    } catch { return decision }
  })
}
