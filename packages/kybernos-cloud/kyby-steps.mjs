// What a task run for an outside assistant shows of its own work (2026-11-20). The door used to answer « pending » for minutes and then give Kaby's own account of what it did. The gate
// of the computer (`turnGate`) sees every tool call of the task, the calls of the agents of its team included, and writes one short line for each: who made it, which tool, and a label that
// is a name and never a content: the file a call writes, the skill it opens, the description a team member was given, the model of a picture, the first word of a command.
// A team member is « Agent n » (n = the order in which the agents make their first call): the engine does not say which description a session was made for, and a name guessed from the order
// was measured wrong on a real task (the Designer's picture was shown as the Strategist's). The names the team was given are not lost: the `subagent` line of the task carries each description.
// A patch that touches several files makes one line for each.
// What a line never carries: a command beyond its first word, a file's text, a search query, an address, a prompt, a message. The lines go to the platform as events of the task (the runner
// posts them), where only the person who made the task reads the labels.
//
// Pure: `createStepLog()` holds one task's lines; the host decides when to note one.

import { patchOps } from './patch-files.mjs'

/** The most lines kept for one task; the next ones are counted, not kept. */
export const MAX_STEPS = 150
/** Coordination calls that say nothing about the work: they are not lines. */
const QUIET = new Set(['todo_write', 'wait_agent', 'list_agents', 'list_subagent_models', 'team_task_get', 'ask_user_question', 'send_message', 'interrupt_agent'])
const TOOL = /^[a-z0-9_.:-]{1,40}$/

/** One line of text with no control characters, at most `n` characters. */
export const clean = (v, n) => {
  if (typeof v !== 'string') return ''
  let out = ''
  for (const ch of v) {
    const k = ch.codePointAt(0)
    out += k < 32 || (k >= 127 && k <= 159) || k === 8232 || k === 8233 ? ' ' : ch
    if (out.length > n * 2) break
  }
  return out.replace(/\s+/gu, ' ').trim().slice(0, n)
}
const baseName = (p) => {
  const s = clean(p, 400)
  const i = s.lastIndexOf('/')
  return clean(i >= 0 ? s.slice(i + 1) : s, 80)
}
const firstWord = (command) => {
  const w = clean(command, 200).split(' ')[0] || ''
  return baseName(w).replace(/^[(&|]+|[;&|)(]+$/gu, '').slice(0, 24)
}
const arg = (args, ...names) => {
  if (args === null || typeof args !== 'object') return undefined
  for (const n of names) if (typeof args[n] === 'string' && args[n].trim() !== '') return args[n]
  return undefined
}

/** The files an `apply_patch` call touches: a moved one is the one at its new name, a deleted one is not written. */
const patchFiles = (args) => patchOps(arg(args, 'input', 'patch')).map((op) => ({ path: op.to ?? op.path, written: op.kind !== 'delete' }))
const patchLine = (file) => ({ tool: 'apply_patch', label: baseName(file.path), ...(file.written ? { path: clean(file.path, 200) } : {}) })

/** The lines a call becomes: one, or one for each file of an `apply_patch`. */
const describeLines = (name, args) => {
  const files = clean(String(name || ''), 60).toLowerCase() === 'apply_patch' ? patchFiles(args) : []
  return files.length === 0 ? [describeCall(name, args)] : files.map(patchLine)
}

/**
 * The line a call becomes: `{ tool, label, path? }`. `tool` is a closed code (the tool's own name); `label` is a name, at most 80 characters, or empty; `path` is only given for a call that
 * writes a file, the file's own path, so that the door can say which files the task made.
 */
export function describeCall (name, args) {
  const raw = clean(String(name || ''), 60).toLowerCase()
  const tool = TOOL.test(raw) ? raw : 'tool'
  let label = ''
  let path
  switch (tool) {
    case 'apply_patch': {
      const [file] = patchFiles(args)
      if (file !== undefined) return patchLine(file)
      break
    }
    case 'write':
    case 'edit':
    case 'multi_edit': {
      const p = arg(args, 'file_path', 'path', 'filePath')
      label = p === undefined ? '' : baseName(p)
      if (p !== undefined) path = clean(p, 200)
      break
    }
    case 'read':
    case 'read_image':
    case 'notebook_edit':
      label = baseName(arg(args, 'file_path', 'path', 'filePath') || '')
      break
    case 'skill':
      label = clean(arg(args, 'name', 'skill') || '', 60)
      break
    case 'subagent':
    case 'subagent_fork':
      label = clean(arg(args, 'description') || '', 60)
      break
    case 'team_task_create':
      label = clean(arg(args, 'title', 'subject', 'description') || '', 60)
      break
    case 'create_image': {
      const model = clean(arg(args, 'model') || '', 40)
      const size = clean(arg(args, 'size') || '', 12)
      label = [model, size].filter((x) => x !== '').join(' ')
      break
    }
    case 'create_video': {
      const model = clean(arg(args, 'model') || '', 40)
      const seconds = Number.isInteger(args && args.seconds) ? args.seconds + ' s' : ''
      label = [model, seconds].filter((x) => x !== '').join(' ')
      break
    }
    case 'create_audio': {
      const model = clean(arg(args, 'model') || '', 40)
      label = [args && args.kind === 'music' ? 'music' : 'voice', model].filter((x) => x !== '').join(' ')
      break
    }
    case 'bash':
      label = firstWord(arg(args, 'command') || '')
      break
    case 'connections_execute':
      label = clean(arg(args, 'tool_slug') || '', 60)
      break
    default:
      label = ''
  }
  return { tool, label, ...(path === undefined ? {} : { path }) }
}

/** The lines of one task. `note` is called by the gate for each call; `since` is what the runner posts. */
export function createStepLog () {
  const steps = []
  let dropped = 0
  const agents = new Map()
  const used = new Map()
  let made = 0
  return {
    /**
     * One call. `agentId` is the session that made it, `rootId` the task's own session (the one that was asked): a call of another session is a team member's, « Agent n » in the order the agents
     * make their first call (never a name taken from a description: which description a session was made for is not known here).
     * Gives back the first line it kept, or null.
     */
    note (agentId, rootId, name, args, memberName) {
      const lines = describeLines(name, args)
      if (QUIET.has(lines[0].tool)) return null
      let agent = 0
      let who = 'Kaby'
      if (typeof agentId === 'string' && agentId !== rootId) {
        let known = agents.get(agentId)
        // A member of an AI Agent Team the lead named after its role (step 4, the subagent tool's `name`): the role is shown instead of « Agent n ».
        const named = clean(memberName, 40)
        if (known === undefined) {
          const n = (made += 1)
          known = { n, who: named !== '' ? named : `Agent ${n}` }
          agents.set(agentId, known)
          if (agents.size > 40) agents.delete(agents.keys().next().value)
        }
        agent = known.n
        who = known.who
      }
      let first = null
      for (const line of lines) {
        if (steps.length >= MAX_STEPS) { dropped += 1; continue }
        const step = { agent, who, tool: line.tool, ...(line.label === '' ? {} : { label: line.label }), ...(line.path === undefined ? {} : { path: line.path }) }
        steps.push(step)
        if (first === null) first = step
      }
      return first
    },
    /** What a session of the task used (step 4): its model and its tokens, summed from its `assistant/message` usage; the lead's own is « Kaby ». */
    usage (agentId, rootId, fact) {
      if (fact === null || typeof fact !== 'object') return
      const key = typeof agentId === 'string' && agentId !== rootId ? agentId : '#root'
      let u = used.get(key)
      if (u === undefined) { u = { model: '', tokens: 0 }; used.set(key, u); if (used.size > 60) used.delete(used.keys().next().value) }
      const model = clean(fact.model, 60)
      if (model !== '') u.model = model
      if (Number.isFinite(fact.tokens) && fact.tokens > 0) u.tokens += Math.round(fact.tokens)
    },
    /** Each named member's model and tokens, then the lead's: `[{ who, model, tokens }]`. */
    roles () {
      const out = []
      for (const [key, u] of used) {
        const who = key === '#root' ? 'Kaby' : (agents.get(key) || { who: '' }).who
        if (who !== '' && (u.model !== '' || u.tokens > 0)) out.push({ who, model: u.model, tokens: u.tokens })
      }
      return out
    },
    /** The lines from number `from` on, and how many there are. */
    since (from) {
      const n = Number.isInteger(from) && from > 0 ? from : 0
      return { steps: steps.slice(n), total: steps.length, dropped }
    }
  }
}
