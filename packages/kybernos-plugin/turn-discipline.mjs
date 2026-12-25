import { randomUUID } from 'node:crypto'
import { agentHasTool } from './tool-profiles.mjs'

const fold = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const direct = m => m?.source?.kind === 'user' && !/^kb-(task|door|tg)-/.test(m.source.rpcId || '')
const notice = text => ({ id: randomUUID(), role: 'user', content: [{ type: 'text', text }],
  source: { kind: 'kybernos-turn-discipline', form: 'notice', summary: 'Turn coordination' } })

// Observe real calls, never start another turn, spawn a worker, or lift a restriction.
export function mountTurnDiscipline(ctx, { isChild, guidance }) {
  const active = new WeakMap()
  ctx.on('session/event', (session, event) => {
    const state = active.get(session)
    if (!state) return
    if (event.type === 'turn/end') { active.delete(session); return }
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
        state = { turn,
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
        active.delete(session)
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
