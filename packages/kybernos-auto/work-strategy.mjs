// A work profile is advice for this request, not a DSH preset or a tool grant.
// Only constants enter the prompt, never request text, model output or tool descriptions.
const profiles = {
  development: ['Inspect the project, make focused changes and test the result.', ['read', 'grep', 'apply_patch', 'bash']],
  creator: ['Check the installed extension contract and verify the resulting feature.', ['skill', 'read', 'apply_patch', 'bash']],
  automation: ['Check triggers, access and side effects before scheduling anything.', ['automation_home', 'automation_suggest', 'connections_list']],
  office: ['Check sources and figures, then verify the deliverable before handing it over.', ['read', 'skill', 'connections_list', 'present']],
  media: ['Check the brief, rights and cost before rendering; verify the result.', ['skill', 'read_image', 'create_image', 'create_video']],
  general: ['Check the relevant sources and verify the outcome.', ['skill', 'connections_list', 'web_search']]
}

export function workProfile (sig, text) {
  const t = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  if (/^(what (is|are)|how (does|do)|why|c'est quoi|qu'est.ce|comment fonctionne|pourquoi)\b/.test(t) && t.length < 120) return null
  if (sig.style === 'direct' && !/\b(ajoute|add|automatise|automate|surveille|analyse|analyze|build|developpe)\b/.test(t)) return null
  if (/\b(automatis\w*|automat\w*|chaque (jour|matin|semaine|lundi)|every (day|week|monday)|cron)\b/.test(t)) return 'automation'
  if (/\b(kybernos|dsh|cordis)\b/.test(t) && /\b(plugin|extension|module|feature|fonctionnalite|bundle)\b/.test(t)) return 'creator'
  if (['image', 'video'].includes(sig.field)) return 'media'
  if (sig.field === 'coding' || /\b(applications?|app|crm|website|site web)\b/.test(t)) return 'development'
  if (['writing', 'legal', 'medical', 'finance'].includes(sig.field) || /\b(excel|xlsx|pdf|docx|powerpoint|tableur)\b/.test(t)) return 'office'
  return 'general'
}

function render (agent, plan) {
  if (!plan) return ''
  const [instruction, candidates] = profiles[plan.profile]
  let names = new Set()
  try {
    const tools = agent.ctx.get('tools')
    names = new Set((tools.getAll || tools.schemas).call(tools, agent).map(tool => tool.name))
  } catch { /* No verified tool names. */ }
  const available = [...new Set([...candidates, 'skill'])].filter(name => names.has(name))
  const lines = [`[Kaby work profile: ${plan.profile}] Advisory only. ${instruction}`]
  if (available.length) lines.push(`Relevant tools: ${available.join(', ')}. Check matching skills and connected accounts when needed.`)
  lines.push('Keep the chosen execution location, model, privacy and approval limits. This grants no spending or access.')
  if (plan.complex) {
    if (['timeline_tree', 'timeline_tasks'].every(name => names.has(name))) lines.push('For multi-step deliverables, reuse or create a Timeline and update it at milestones.')
    if (names.has('get_goal')) lines.push('Check the existing Goal for ongoing work; never arm one from this hint.')
    if (names.has('subagent') || names.has('workflow')) lines.push('Consider authorized specialists or a team for independent tasks. Follow model preferences and task policy; verify their output.')
    lines.push('When useful, briefly report confirmed coordination and delegation choices in the normal progress update. Distinguish plans from actions. No internal reasoning.')
  }
  return lines.join(' ')
}

export function workStrategies () {
  const states = new WeakMap()
  // DSH assembles sections BEFORE pre-step but refreshes registered contexts after it.
  // Only an agent that actually assembled this context needs an additional local read.
  const context = {
    name: 'kybernos:work-strategy', order: 9650, interpolate: false,
    text ({ scope, agent }) {
      if (!agent || agent !== scope || typeof agent !== 'object') return ''
      if (!states.has(agent)) states.set(agent, {})
      return render(agent, states.get(agent).plan)
    }
  }
  const begin = (agent, messages, text) => {
    const state = states.get(agent)
    if (!state) return null
    if (!text) {
      state.plan = null
      state.key = null
      return null
    }
    const key = messages.every(m => m.id) ? JSON.stringify(messages.map(m => m.id)) : messages[0]
    if (state.key === key) return { duplicate: true, ready: state.ready }
    state.key = key
    state.plan = null
    state.ready = null
    return {
      publish (sig) {
        if (state.key !== key) return
        const profile = workProfile(sig, text)
        if (profile) state.plan = { profile, complex: sig.level === 'expert' || ['development', 'creator', 'automation'].includes(profile) || text.length > 200 }
      },
      wait (promise) { state.ready = promise }
    }
  }
  return { context, begin }
}
