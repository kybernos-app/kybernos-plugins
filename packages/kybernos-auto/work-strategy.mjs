// A work profile is advice for this request, not a DSH preset or a tool grant.
// Only constants enter the prompt, never request text, model output or tool descriptions.
const profiles = {
  development: ['Inspect the project, make focused changes and test the result.', ['read', 'grep', 'apply_patch', 'bash']],
  creator: ['Check the installed extension contract and verify the resulting feature.', ['skill', 'read', 'apply_patch', 'bash']],
  automation: ['Check triggers, access and side effects before scheduling anything.', ['automation_home', 'automation_suggest', 'connections_list']],
  office: ['Check sources and figures, then verify the deliverable before handing it over.', ['read', 'skill', 'connections_list', 'present']],
  media: ['Check the brief, rights and cost before rendering; verify the result.', ['skill', 'read_image', 'create_image', 'create_video', 'create_audio']],
  general: ['Check the relevant sources and verify the outcome.', ['skill', 'connections_list', 'web_search']]
}

// Match formats rather than incidental words such as a requested word count.
const excludedFormatPrefix = /\b(?:instead of|rather than|not|without|no|au lieu (?:de|du|des)|plutot que|pas|sans|ni)\s+(?:(?:a|an|the|un|une|le|la|de|du|des)\s+)?/
const officeFormats = [
  ['xlsx', /\b(excel|xlsx|tableurs?|spreadsheets?)\b/],
  ['docx', /\b(docx|(?:microsoft|ms|documents?|fichiers?|format|in|en) word|word (?:documents?|files?|format))\b/],
  ['pdf', /\bpdf\b/],
  ['office', /\b(powerpoint|pptx)\b/]
].map(([name, pattern]) => [name, pattern, new RegExp(excludedFormatPrefix.source + pattern.source)])

export function workProfile (sig, text) {
  const t = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  if (/^(what (is|are)|how (does|do)|why|c'est quoi|qu'est.ce|quelle est la definition|comment fonctionne|pourquoi)\b/.test(t) && t.length < 120) return null
  const conversion = /^(?:convert|convertis|convertir)\b/.test(t) && officeFormats.filter(([, pattern]) => pattern.test(t)).length >= 2
  if (sig.style === 'direct' && !conversion && !/\b(ajoute|add|automatise|automate|surveille|analyse|analyze|build|developpe)\b/.test(t)) return null
  if (/\b(automatis\w*|automat\w*|chaque (jour|matin|semaine|lundi)|every (day|week|monday)|cron)\b/.test(t)) return 'automation'
  if (/\b(kybernos|dsh|cordis)\b/.test(t) && /\b(plugin|extension|module|feature|fonctionnalite|bundle)\b/.test(t)) return 'creator'
  if (['image', 'video'].includes(sig.field)) return 'media'
  if (sig.field === 'coding' || /\b(applications?|app|crm|website|site web)\b/.test(t)) return 'development'
  if (['writing', 'legal', 'medical', 'finance'].includes(sig.field) || officeFormats.some(([, pattern]) => pattern.test(t))) return 'office'
  return 'general'
}

// Hard vetoes require an explicit prohibition, not incidental words like "solo game".
function forbidsDelegation (t) {
  return /\b(?:ne delegue (?:surtout )?(?:pas|rien|jamais)|ne pas deleguer|(?:do not|don['’]t|never) delegate)\b/.test(t) ||
    /\b(?:(?:do not|don['’]t|never) (?:use|spawn|launch)|without (?:using|spawning|launching)) (?:(?:any|a|the) )?sub[- ]?agents?\b/.test(t) ||
    /\b(?:(?:n['’]utilise|ne lance) (?:pas|jamais)|sans (?:utiliser|lancer)) (?:(?:de|des|les?|un) )?sous[- ]?agents?\b/.test(t) ||
    /\b(?:no|avoid|without|sans|evite|pas de|aucun)\s+(?:(?:any|a|an|les?|la|un|une|aucune?)\s+)?(?:delegation|delegating|deleguer|sub[- ]?agents?|sous[- ]?agents?)\b/.test(t)
}

// A cloud computer runs another agent, so solo requests exclude both handoffs.
function soloRequest (t) {
  return forbidsDelegation(t) || /\b(?:solo|alone|seul(?:e|s|es)?|toi[- ]meme|yourself|on your own)\b/.test(t) ||
    /\b(?:no|avoid|without|don['’]t|sans|evite|pas de)\s+(?:(?:any|a|an|les?|la|un|une|aucune?)\s+)?(?:delegat\w*|delegu\w*|sub[- ]?agents?|sous[- ]?agents?|agents?|teams?|equipes?)\b/.test(t)
}

// Home as a fallback is not a veto on the user's separate Run on selection.
function explicitlyHome (text) {
  return /\b(?:no remote computers?|without (?:a )?remote computer|home only|local(?:ly)? only|no cloud|sans cloud|sans ordinateur distant|aucun ordinateur distant|uniquement en local|en local uniquement|sur (?:mon|ce) (?:mac|pc) uniquement)\b/.test(text.toLowerCase().replace(/\s+/g, ' '))
}

// Match a direct planning command, not the deliverable inside its objective.
function planningCommand (t) {
  const command = /^(?:please |merci de )?(create|start|cree|creer|edit|update|modify|modifie|modifier|actualise|mets a jour|mettre a jour) (?:(?:a|an|the|my|un|une|le|la|mon|ma) |l['’])?(goal|objectif|timeline)(?=$|\s*[:.,!]| (?:to|for|and|then|pour|afin de|et|puis|avec) )/.exec(t)
  if (!command) return null
  const create = ['create', 'start', 'cree', 'creer'].includes(command[1])
  if (command[2] === 'timeline') return create ? 'create_timeline' : 'update_timeline'
  return create ? 'create_goal' : 'update_goal'
}

// A second explicit verb overrides the first: creating a Goal can update an existing tree.
function linkedTimeline (instruction, command) {
  if (!command.endsWith('_goal')) return null
  for (const clause of instruction.split(/\b(?:and|then|et|puis) /).slice(1)) {
    const action = planningCommand(clause)
    if (action?.endsWith('_timeline')) return action
  }
  if (/\b(?:goal|objectif) (?:and|et) (?:(?:a|the|my|une|la|ma) )?timeline(?=$|[.,!:]| (?:for|pour|to|avec) )/.test(instruction)) {
    return command === 'create_goal' ? 'create_timeline' : 'update_timeline'
  }
  return null
}

// A ceiling, never a tool grant. A long prompt or an expert label alone is not a heavy job.
export function placement (text, sig) {
  const t = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
  if (planningCommand(t) || soloRequest(t) || explicitlyHome(t)) return 'local'
  if (/\b(?:not|never|avoid|without|pas|jamais|evite|aucun|aucune|ni|interdit|key|cle|credentials|bearer|auth|ssh|identifiants?|attachments?|pieces? jointes?)\b|https?:|[a-z]:\\|[\w-]{32,}/.test(t)) return 'local'
  if (sig.sensible || ['medical', 'finance', 'legal'].includes(sig.field) || /\b(local\w*|home|offline|hors ligne|sur (?:mon|ce) (?:mac|pc)|private|prive\w*|confidenti\w*|secret\w*|password|token|api[_ -]?key|sans cloud|no cloud|do not|don't|ne pas|fichiers?|files?|repo|depot|workspace|localhost)\b|(?:^|\s)(?:@|~?\/|\.\.?\/)|\.env\b/.test(t)) return 'local'
  if (!/^(?:please |merci de )?(?:build|create|generate|render|simulate|compute|compile|cree|creer|genere|generer|produis|simule|calcule|developpe)\b/.test(t)) return 'local'
  if (!/\b(app|application|website|site web|simulation|benchmark|rapport|report|prototype|dataset|animation|video|tableau de bord|dashboard|script)\b/.test(t)) return 'local'
  return /\b(?:monte carlo|[1-9]\d{5,} (?:iterations|simulations|samples)|rendu 4k|4k render)\b/.test(t) ? 'heavy' : 'remote'
}

// The chat works in a workspace environment that holds repositories: the person named the code and the computer, so ordinary words of a code request (repo, file, fix, not, a link)
// no longer keep it Home. What stays Home: planning, solo work, an explicit Home, sensitive fields, credentials, private matter, a path of this machine, and a refusal to send.
export function codePlacement (text, sig) {
  const t = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
  if (planningCommand(t) || soloRequest(t) || explicitlyHome(t)) return 'local'
  if (sig.sensible || ['medical', 'finance', 'legal'].includes(sig.field)) return 'local'
  if (/\b(offline|hors ligne|on (?:my|this) (?:mac|pc|computer|machine)|sur (?:mon|ce) (?:mac|pc|ordinateur)|private|prive\w*|confidenti\w*|secret\w*|password\w*|mots? de passe|token\w*|api[_ -]?keys?|credentials?|identifiants?|bearer|ssh|localhost)\b|(?:^|\s)(?:~\/|\/(?:users|home|volumes|private|var|etc|tmp)\/)|\b[a-z]:\\|\.env\b|[\w-]{32,}/.test(t)) return 'local'
  if (/\b(?:not|never|don['’]t|without|avoid|pas|jamais|sans|evite)\b.{0,40}\b(?:cloud|remote\w*|distant\w*|send|upload\w*|envo\w*|partag\w*|share)\b/.test(t)) return 'local'
  return 'heavy'
}

// Match only known names. Neither catalog prose nor arbitrary names enter the context.
function requestedSkills (profile, text) {
  const t = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const picks = []
  if (profile === 'creator') picks.push('feature-plugin-dsh', 'dsh-doc')
  if (profile === 'office') {
    for (const [name, pattern, excluded] of officeFormats) if (pattern.test(t) && !excluded.test(t)) picks.push(name)
  }
  if (profile === 'development' && /\b(playwright|webapp testing)\b/.test(t)) picks.push('webapp-testing')
  return picks
}

// The inner DSH listener publishes only model-invocable skills. Unchanged catalogs
// stay on the admitted surface. Never discover providers again or read removed nodes.
function matchCatalog (agent, messages, wanted) {
  if (!wanted.length || !Array.isArray(messages)) return []
  let source = messages.findLast(m => m.source?.kind === 'skill-catalog')?.source
  if (!source) {
    const nodes = agent.session?.surface?.nodes || []
    for (let i = nodes.length - 1; i >= 0; i--) {
      const event = agent.session.eventAt(nodes[i])
      if (event?.type === 'user/message' && event.data.source?.kind === 'skill-catalog') { source = event.data.source; break }
    }
  }
  if (!Array.isArray(source?.entries)) return []
  return wanted.filter(name => source.entries.some(entry => entry.name === name) &&
    !messages.some(m => m.source?.kind === 'skill-invocation' && m.source.name === name))
}

// A named review is a separate assignment, not permission to change the lead,
// override an earlier solo instruction or assume the named subscription exists.
function subscriptionReview (instruction) {
  return /^delegue (?:une|la) revue complexe du code a opus 5\.6 claude max[.!]?$/.test(instruction) ||
    /^delegue a opus 5\.6 claude max (?:une|la) revue complexe du code[.!]?$/.test(instruction) ||
    /^(?:please )?delegate (?:a|the) complex code review to opus 5\.6 claude max[.!]?$/.test(instruction)
}

// A preference selects an executor, not whether to delegate. Require a direct
// mandate and a bounded scope; never override a named team or another model.
function complexReview (instruction) {
  return /^delegue (?:une|la) revue complexe (?:du code|du frontend|du backend|des tests|de l['’]api)[.!]?$/.test(instruction) ||
    /^(?:please )?delegate (?:a|the) complex code review(?: of the (?:frontend|backend|tests|api))?[.!]?$/.test(instruction)
}

// Infer a split only for two distinct review surfaces. Keep the grammar closed:
// additional instructions, named teams and questions must not pin a reviewer.
function pairedReview (instruction) {
  const pair = /^(?:please )?review (?:the )?(front-?end|back-?end) and (?:the )?(front-?end|back-?end)[.!]?$/.exec(instruction) ||
    /^(?:fais|realise|effectue) (?:une|la) revue du (front-?end|back-?end) et du (front-?end|back-?end)[.!]?$/.exec(instruction)
  return !!pair && pair[1].replace('-', '') !== pair[2].replace('-', '')
}

function independentWork (text) {
  const t = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  if (soloRequest(t)) return false
  // Only an explicit review mandate with a closed list of limits may bypass the
  // blanket negation veto. Never strip qualifiers from arbitrary instructions.
  if (/^(?:please delegate|delegate|delegue)\b/.test(t.trimStart())) {
    const [mandate, ...limits] = t.trim().replace(/\s+/g, ' ').replace(/[.!]$/, '').split(/[.,;] *| (?=sans |without )/)
    const review = /^(?:please )?delegate an independent (?:code )?review(?: of the (?:code|tests|frontend|backend|api))?$/.test(mandate) ||
      /^delegue une revue independante(?: du (?:code|frontend|backend)| des tests)?$/.test(mandate)
    if (review && limits.length && limits.every(c => /^(?:no edits|no remote computers|without editing files|sans modifier les fichiers|sans ordinateur distant)$/.test(c))) return true
  }
  if (/\b(no|not|never|without|seul\w*|sans|pas|jamais|aucun\w*|don['’]t|ne|rien)\b/.test(t)) return false
  return /\b(in parallel|en parallele|independent|independant\w*)\b/.test(t) ||
    (/\b(frontend|front-end|interface)\b/.test(t) && /\b(backend|back-end|api)\b/.test(t))
}

function availableNames (agent, declared) {
  try {
    const tools = agent.ctx.get('tools')
    const live = (tools.getAll || tools.schemas).call(tools, agent)
    return new Set(live.filter(tool => !declared || declared.has(tool)).map(tool => tool.name))
  } catch { return new Set() }
}

const exactReviewer = route => route?.provider === 'claude-local' && route?.model === 'claude-opus-5-6'

// For a pinned subscription require an explicit child route, not just inherited
// parent access. Never mutate the policy or cache it between planning and dispatch.
function reviewAllowed (agent, names) {
  if (!names.has('subagent') || !names.has('list_subagent_models')) return false
  try {
    const routes = agent.ctx.get('subagentModelSelection')?.allowedRoutes()
    return Array.isArray(routes) && routes.some(exactReviewer)
  } catch { return false }
}

function render (agent, plan, mode, declared) {
  const [instruction, candidates] = plan.reviewOnly
    ? ['Read-only review. Inspect the requested scope and report findings with evidence. Do not edit files.', ['read', 'grep']]
    : profiles[plan.profile]
  const names = availableNames(agent, declared)
  const available = [...new Set([...candidates, 'skill'])].filter(name => names.has(name))
  const lines = [`[Kaby work profile: ${plan.profile}] Advisory only. ${instruction}`]
  if (plan.command) lines.push('Handle the planning request here. Do not execute the described deliverable unless separately requested. Report missing permissions rather than claiming a saved change.')
  if (mode === 'local' || !names.has('cloud_computer_task')) lines.push('Execution: Home. Keep this request on this machine; do not delegate to a remote computer.')
  else if (mode === 'hybrid') lines.push('Execution: Hybrid. Orchestrate here. Only a self-contained heavy computation may go to cloud_computer_task.')
  else if (mode === 'cloud') lines.push('Execution: Cloud. Use cloud_computer_task only for the authorized self-contained deliverable.')
  if (mode !== 'local' && names.has('cloud_computer_task')) lines.push('Only the complete original request as mission, verbatim, without extra context, files or teams. If not standalone, stay Home. Report the actual location only after confirmation.')
  if (!plan.command && available.length) lines.push(`Relevant tools: ${available.join(', ')}. Check matching skills and connected accounts when needed.`)
  if (names.has('skill') && plan.matches?.length) lines.push(`Matching catalog skills: ${plan.matches.join(', ')}. Follow the catalog and consent rules; never reload an invoked skill.`)
  if (plan.noDelegation) lines.push('Work alone. Do not start or message agents, run workflows or hand off this task. Respect the selected model, location, privacy and approval limits. This grants no spending or access.')
  else lines.push('Keep the chosen team, worker, execution location, model, privacy and approval limits. This grants no spending or access.')
  if (plan.complex) {
    const updateOnly = plan.command === 'update_timeline' || plan.linked === 'update_timeline'
    const goalOnly = plan.command?.endsWith('_goal') && !plan.linked
    if (updateOnly && !(names.has('timeline_read') && names.has('timeline_tasks'))) {
      lines.push('Report that the existing Timeline cannot be safely read and updated. Do not start a replacement.')
    } else if (plan.linked === 'create_timeline' && !['timeline_read', 'timeline_tree', 'timeline_tasks'].every(name => names.has(name))) {
      lines.push('Report that the linked Timeline cannot be safely created and verified. Do not claim that tasks were saved.')
    } else if (!goalOnly && (updateOnly || (names.has('timeline_tree') && names.has('timeline_tasks')))) {
      if (updateOnly) lines.push('Update the existing Timeline only. If missing or ambiguous, ask which tree to use. Never create a replacement. Pass the verified tree ID to timeline_tasks, retain stable task IDs and include a change note.')
      else {
        lines.push('For multi-step work, reuse the relevant Timeline or start one if none exists.')
        lines.push(plan.noDelegation || plan.command ? 'Save stable task IDs before starting work.' : 'Save stable task IDs before delegation; include tree and task IDs in each assignment.')
      }
      lines.push('Record the actual executor and applicable worktree, then patch the same tasks with verified revisions, evidence or blockers. Preserve completed work.')
      if (names.has('timeline_read')) lines.push('Use timeline_read to check the tree before changes and verify saved results.')
      if (updateOnly && names.has('get_goal')) lines.push('After interruption, compare the saved Goal ID and revision with the linked tasks. Re-read the target tree by ID before writing; verify task IDs, executors and worktrees. Leave unrelated tasks and completed evidence intact. If the requested edit already succeeded, apply only the missing Timeline change when authorized; never repeat the Goal edit. Stop on conflicting references.')
      if (names.has('timeline_pull')) lines.push('Use timeline_pull before closing; continue eligible work and respect pauses.')
    }
    if (names.has('get_goal')) {
      lines.push('Check the existing Goal for ongoing work; never arm one from this hint.')
      if (plan.command === 'create_goal' && names.has('create_goal')) lines.push('Only for an explicit authorized request and no existing Goal, use create_goal and verify with get_goal.')
      if (plan.command === 'update_goal' && names.has('update_goal')) lines.push('Only for an explicit authorized edit, use update_goal with the current Goal ID and revision. Verify with get_goal. Never resume implicitly.')
    }
    if (plan.linked) lines.push('Record the verified Goal ID and revision on the matching tasks only after reading back the requested Goal change. If either operation fails, report what was saved and what remains; do not claim both succeeded.')
    if (plan.reviewBlocked) {
      lines.push('Do not dispatch. Current review restrictions prevent delegation. Do not substitute another worker or API.')
    } else if (plan.subscriptionReview && !reviewAllowed(agent, names)) {
      lines.push('Do not dispatch. Report that the requested reviewer route cannot be verified or used. Do not substitute another worker or API.')
      if (plan.splitReview) lines.push('Review both scopes here if permitted; distinguish this from independent verification.')
    } else if (mode === 'local' && plan.parallel && names.has('subagent')) {
      if (plan.subscriptionReview) lines.push('Before dispatch, verify the requested subscription separately from model availability. Only claude-local / claude-opus-5-6 is eligible. If either the subscription or the exact authorized route is unconfirmed, stop and report it. Never fall back to another worker, model or API.')
      lines.push('Orchestrator: coordinate here. Only if authorized and no team or worker is assigned, use subagent for independent work after confirming shared dependencies. Give each executor a goal, exclusive scope and acceptance test. Require evidence or blockers, no further delegation or relocation. Verify results before integrating.')
      if (plan.splitReview) lines.push('Keep the frontend review here. If independently authorized and separable, assign only the read-only backend review to one reviewer. If the scopes are coupled, review both here instead. Compare the interface contract and reconcile evidence before reporting.')
      if (names.has('timeline_read') && names.has('timeline_tasks')) lines.push('For tracked work, include the verified worktree and any linked Goal ID and revision in the assignment. After a successful start, record the returned agent name on the same active task with a note. Verify the update; activation is not completion. If saving fails, report the gap without starting a second worker.')
      if (names.has('list_subagent_models')) lines.push('For complex delegated work with a user-approved model preference, use list_subagent_models to check providers then models. Pass the exact authorized provider and model to subagent only for the matching child. Never infer a subscription from a model name. If a required route is unavailable, report it; do not substitute a paid API. Keep the default route for routine work and leave the lead unchanged.')
    }
    if (!plan.noDelegation) lines.push('When useful, briefly report confirmed coordination and delegation choices in the normal progress update.')
    lines.push('Distinguish plans from actions. No internal reasoning.')
  }
  // A plan, not evidence of a dispatch. Never serialize the plan or the prompt.
  return { text: lines.join(' '), location: names.has('cloud_computer_task') ? mode : 'local' }
}

export function workStrategies (restricted = () => false, prefersMax = () => false) {
  const preferenceSet = () => {
    try { return prefersMax() === true } catch { return false }
  }
  const reviewRestricted = () => {
    try { return !!restricted('') } catch { return true }
  }
  const states = new WeakMap()
  // Read at each decision: an environment taken away takes its permission with it.
  const inEnvironment = (agent) => { try { return agent.ctx.bail(agent.ctx, 'kybernos/computer-environment')?.(agent) === true } catch { return false } }
  const candidate = (agent, plan, mode) => {
    const kind = plan?.kind
    if (plan?.environment === true && !inEnvironment(agent)) return 'local'
    if (!kind || kind === 'local' || !['hybrid', 'cloud'].includes(mode) || restricted(plan.mission)) return 'local'
    return mode === 'hybrid' && kind !== 'heavy' ? 'local' : mode
  }
  // DSH assembles sections BEFORE pre-step but refreshes registered contexts after it.
  // Only an agent that actually assembled this context needs an additional local read.
  const context = {
    name: 'kybernos:work-strategy', order: 9650, interpolate: false,
    text ({ scope, agent, toolStep }) {
      if (!agent || agent !== scope || typeof agent !== 'object') return ''
      if (!states.has(agent)) states.set(agent, {})
      const state = states.get(agent)
      if (toolStep) state.declared = new WeakSet(toolStep.agent === agent ? toolStep.declarations : [])
      const plan = state.plan
      if (!plan) return ''
      let mode = 'local'
      try { mode = candidate(agent, plan, agent.ctx.bail(agent.ctx, 'kybernos/computer-mode')?.(agent)) } catch { /* No verified choice. */ }
      const blocked = plan.subscriptionReview && reviewRestricted()
      const result = render(agent, blocked ? { ...plan, reviewBlocked: true } : plan, mode, state.declared)
      if (state.pending) {
        const delegated = plan.delegatedTurn === state.pending && result.location === 'local'
        state.summary = { turn: state.pending, profile: plan.profile, location: result.location, state: delegated ? 'delegated' : 'planned' }
        state.pending = null
      }
      return result.text
    }
  }
  const begin = (agent, messages, text, userText = '', turn) => {
    const state = states.get(agent)
    if (!state) return null
    const prior = state.limits?.turn === turn ? state.limits : null
    if (!text && !prior) {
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
        const instruction = userText.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ')
        // Only a direct, affirmative instruction can lift an admitted same-turn limit.
        const direct = messages.length === 1 && messages[0].source?.kind === 'user'
        const allowRemote = direct && /^(?:(?:please |you may )?use the (?:selected )?remote computer|(?:tu peux utiliser|utilise) l['’]ordinateur distant|(?:build|create|run|render|compute) (?:a|an|the|this) \w+ on the (?:selected )?remote computer)[.!]?$/.test(instruction)
        const allowDelegation = direct && (/^(?:you may delegate|tu peux deleguer)[.!]?$/.test(instruction) ||
          (/^(?:please delegate|delegate|delegue)\b/.test(instruction) && independentWork(instruction)))
        const homeOnly = explicitlyHome(instruction) || (prior?.homeOnly === true && !allowRemote)
        const noDelegation = forbidsDelegation(instruction) || (prior?.noDelegation === true && !allowDelegation)
        const command = direct ? planningCommand(instruction) : null
        if (command) {
          const linked = linkedTimeline(instruction, command)
          state.plan = { command, linked, profile: 'general', kind: 'local', parallel: false, homeOnly, noDelegation, wanted: [], complex: true }
          return
        }
        const paired = direct && pairedReview(instruction)
        const mandate = direct && complexReview(instruction)
        const preferredReview = !noDelegation && (paired || mandate) && preferenceSet()
        const namedReview = preferredReview || (direct && !noDelegation && subscriptionReview(instruction))
        const reviewOnly = paired || mandate || namedReview
        const profile = reviewOnly ? 'development' : workProfile(sig, text) || (homeOnly || noDelegation || prior ? 'general' : null)
        if (!profile) return
        const parts = messages[0]?.content
        const textOnly = typeof parts === 'string' || (Array.isArray(parts) && parts.every(p => p.type === 'text'))
        const standalone = textOnly && messages.length === 1 && messages[0].source?.kind === 'user' && !restricted(text)
        const movable = standalone && !homeOnly && !noDelegation && !reviewOnly
        const usual = movable ? placement(text, sig) : 'local'
        const environment = movable && profile === 'development' && inEnvironment(agent) && codePlacement(text, sig) !== 'local'
        const kind = environment ? 'heavy' : usual
        const parallel = standalone && !noDelegation && !sig.sensible && !['medical', 'finance', 'legal'].includes(sig.field) && (paired ? preferredReview : namedReview || independentWork(text))
        state.plan = { profile, kind, parallel, subscriptionReview: parallel && namedReview, homeOnly, noDelegation, wanted: requestedSkills(profile, text), mission: kind === 'local' ? undefined : text.trim(), complex: parallel || sig.level === 'expert' || ['development', 'creator', 'automation'].includes(profile) || text.length > 200 }
        if (environment) state.plan.environment = true
        // A restriction removes permission to launch, never the user's route constraint.
        if (namedReview && !parallel) state.plan.reviewBlocked = true
        if (parallel && preferredReview) state.plan.preferredReview = true
        if (reviewOnly) state.plan.reviewOnly = true
        if (parallel && paired) state.plan.splitReview = true
      },
      wait (promise) { state.ready = promise }
    }
  }
  const admitted = (agent, decision, turn, signal) => {
    const state = states.get(agent)
    const plan = state?.plan
    if (!plan) return
    plan.matches = []
    if (decision?.kind !== 'enter' || signal?.aborted) {
      // Do not let a subsequent tool-only step replay a rejected permission change.
      if (state.limits && state.limits.turn === turn) {
        state.key = null
        state.plan = { ...state.limits, profile: 'general', kind: 'local', parallel: false, wanted: [], matches: [] }
      }
      return
    }
    if (Number.isSafeInteger(turn) && turn > 0) {
      // Tool results and same-turn clarifications cannot silently remove a route constraint.
      const reviewBlocked = plan.reviewBlocked || (state.limits?.turn === turn && state.limits.reviewBlocked)
      if (reviewBlocked) plan.reviewBlocked = true
      const pinnedReview = reviewBlocked || plan.subscriptionReview || (state.limits?.turn === turn && state.limits.pinnedReview)
      const preferredReview = plan.preferredReview || (state.limits?.turn === turn && state.limits.preferredReview)
      state.limits = plan.homeOnly || plan.noDelegation || pinnedReview ? { turn, homeOnly: plan.homeOnly, noDelegation: plan.noDelegation, pinnedReview, preferredReview, reviewBlocked } : null
      state.pending = turn
      state.signal = signal
    }
    if (!decision.messages?.length) return
    try { plan.matches = matchCatalog(agent, decision.messages, plan.wanted) } catch { /* No verified catalog. */ }
    plan.wanted = [] // No repeat scan or load hint on tool-result steps.
  }
  const clearStatus = agent => {
    const state = states.get(agent)
    if (state) state.summary = state.pending = state.signal = null
  }
  // A delegated turn can outlive its parent. Copy only the veto, never a tool grant.
  const inheritedHome = new WeakMap()
  const inheritHome = (child, parent, turn) => {
    if (!Number.isSafeInteger(turn) || turn < 1) return
    if (inheritedHome.get(child) === turn) return
    inheritedHome.delete(child)
    if (parent && (inheritedHome.has(parent) || states.get(parent)?.limits?.homeOnly)) inheritedHome.set(child, turn)
  }
  const finish = (agent, turn) => {
    if (inheritedHome.get(agent) === turn) inheritedHome.delete(agent)
    const state = states.get(agent)
    // A model switch rejects its first step and resends it. Only retire an admitted plan.
    if (state && Number.isSafeInteger(turn) && (state.summary?.turn ?? state.pending ?? state.limits?.turn) === turn) states.delete(agent)
  }
  const status = agent => {
    const state = states.get(agent)
    return state?.summary && !state.signal?.aborted && agent.status === 'running' ? { ...state.summary } : null
  }
  // Correlate by the native execution object, not a model-supplied call ID.
  // Keep no prompt, worker name or result. A start is not a completion.
  const starts = new WeakMap()
  const watchStart = exec => {
    const state = states.get(exec.agent)
    if (state?.plan?.parallel && state.summary?.location === 'local' && !state.signal?.aborted) starts.set(exec, state.summary)
  }
  const confirmStart = (exec, result, decision) => {
    const summary = starts.get(exec)
    starts.delete(exec)
    const state = states.get(exec.agent)
    if (!summary || state?.summary !== summary || !state.plan?.parallel || state.signal?.aborted || exec.signal?.aborted ||
      decision?.kind !== 'accept' || Object.hasOwn(decision, 'value') || Object.hasOwn(decision, 'content') ||
      result?.isError !== false || result.value?.kind !== 'activation' || typeof result.value.name !== 'string' || !result.value.name.trim()) return
    state.plan.delegatedTurn = summary.turn
    summary.state = 'delegated'
  }
  // Dispatch may narrow the admitted route, never replace it between steps.
  // `own`: what the person wrote in the environment that goes with the mission. The privacy rules read it too.
  const location = (agent, mode, mission, own = '') => {
    const state = states.get(agent)
    const plan = state?.plan
    if (!mission || mission !== plan?.mission || status(agent)?.location !== mode) return 'local'
    if (!availableNames(agent, state.declared).has('cloud_computer_task')) return 'local'
    if (own && restricted(own)) return 'local'
    return candidate(agent, plan, mode)
  }
  const reviewRefusal = 'Current review restrictions prevent delegation. Do not dispatch.'
  const checkMax = async (agent, state, limits, args, signal) => {
    const unavailable = 'The Max subscription could not be verified. Do not dispatch or substitute another route.'
    try {
      const probe = agent.ctx.bail(agent.ctx, 'kybernos/max-reviewer')
      if (typeof probe !== 'function' || await probe() !== true) return unavailable
    } catch { return unavailable }
    if (reviewRestricted()) return reviewRefusal
    if (limits.preferredReview && !preferenceSet()) return 'The reviewer preference changed. Do not dispatch.'
    if (signal?.aborted || state.signal?.aborted || states.get(agent) !== state || state.limits !== limits ||
        !exactReviewer(args) || !reviewAllowed(agent, availableNames(agent, state.declared))) return 'The review authorization changed. Do not dispatch.'
  }
  const workDenial = (agent, name, args, signal) => {
    // Admission changes authority. A hidden summary or an unaccepted plan cannot lift a veto.
    const state = states.get(agent)
    const limits = state?.limits
    if (['computer_exec', 'computer_read', 'computer_write', 'cloud_computer_task'].includes(name) && (inheritedHome.has(agent) || limits?.homeOnly)) return 'The user requested Home only. Do not retry remotely.'
    // send_message starts a new turn on an idle agent. Keep interrupt, wait and listing available.
    if (typeof name !== 'string' || !(name.startsWith('subagent_') || ['subagent', 'workflow', 'cloud_computer_task', 'send_message'].includes(name))) return
    if (limits?.noDelegation) return 'The user prohibited delegation. Continue without a subagent.'
    if (limits?.pinnedReview) {
      if (limits.reviewBlocked || reviewRestricted()) return reviewRefusal
      // A matching request still goes through native child authorization. Never grant a route here.
      if (name !== 'subagent' || !exactReviewer(args)) return 'The requested review requires the exact subscription route. Do not substitute a worker or API.'
      if (!reviewAllowed(agent, availableNames(agent, state.declared))) return 'The requested reviewer route cannot be verified. Do not dispatch.'
      if (limits.preferredReview && !preferenceSet()) return 'The reviewer preference changed. Do not dispatch.'
      return checkMax(agent, state, limits, args, signal)
    }
  }
  return { context, begin, location, admitted, clearStatus, finish, status, workDenial, inheritHome, watchStart, confirmStart }
}
