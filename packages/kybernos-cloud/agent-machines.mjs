// Machine limits of an AI agent (`kyber.yml` `machine: { size, gpu }`), applied before a tool uses a machine or a graphics card.
//
// This is a guard only: it never creates, resizes, starts or pays for a machine, and it makes no network call. It reads:
//   · the agent's own kyber.yml, from the local installed kybers root;
//   · the chosen remote server (remote-computers.json), whose cpu / memoryGb / gpu are already local settings;
//   · the cloud computer the page already listed (passed in by index.js, from its in-memory list — never fetched here).
//
// Existing permissions of kybernos-cloud/agent-limits.mjs (rules.machine, monthly budget, pause) stay the first gate: this one only adds a size cap and a GPU refusal on top of what those allow.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const MACHINE_SIZES = Object.freeze({
  small: Object.freeze({ cpu: 1, memoryGb: 2 }),
  medium: Object.freeze({ cpu: 2, memoryGb: 4 }),
  large: Object.freeze({ cpu: 4, memoryGb: 8 }),
})
export const MACHINE_SIZE_NAMES = Object.freeze(['any', 'small', 'medium', 'large'])
export const MACHINE_GPUS = Object.freeze(['any', 'no'])
export const DEFAULT_MACHINE_POLICY = Object.freeze({ size: 'any', gpu: 'any' })

const MACHINE = /^(?:cloud_computer|computer|gpu)_/
const READ_ONLY = /_(?:list|status|read|look|get)$/
/** Stopping or pausing a machine is always allowed, even after a limit was lowered. */
const NO_USE = /_(?:stop|pause|kill|cancel|end|leave)$/
const REMOTE_USE = /^computer_(?:exec|write|start|run|task)$/
const CLOUD_USE = /^cloud_computer_/

/** Same grammar as kybernos-plugin/agent-machine-policy.mjs: one `machine:` block with two-space keys. */
export function parseMachinePolicy (text) {
  const out = { size: 'any', gpu: 'any', invalid: false }
  const lines = String(text ?? '').replace(/\r/g, '').split('\n')
  let inBlock = false
  for (const raw of lines) {
    if (!inBlock) {
      if (/^machine:\s*(?:#.*)?$/.test(raw)) { inBlock = true; continue }
      if (/^machine:\s*\S/.test(raw)) out.invalid = true
      continue
    }
    if (raw.trim() === '' || /^\s*#/.test(raw)) continue
    if (!/^\s/.test(raw)) break
    if (!/^ {2}[A-Za-z_][A-Za-z0-9_-]*:/.test(raw)) { out.invalid = true; continue }
    const m = /^ {2}([A-Za-z_][A-Za-z0-9_-]*):\s*(.*)$/.exec(raw)
    if (m === null) { out.invalid = true; continue }
    if (m[1] !== 'size' && m[1] !== 'gpu') continue
    const v = m[2].replace(/\s+#.*$/, '').trim().replace(/^["']|["']$/g, '')
    if (m[1] === 'size') {
      if (MACHINE_SIZE_NAMES.includes(v)) out.size = v
      else out.invalid = true
    } else if (MACHINE_GPUS.includes(v)) out.gpu = v
    else out.invalid = true
  }
  return out
}

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const deny = (reason) => ({ kind: 'deny', reason: 'NOT DONE. ' + reason + ' Do not try another way and do not try again: go on without it, and say so in your answer.' })
const isUse = (name) => MACHINE.test(name) && !READ_ONLY.test(name) && !NO_USE.test(name)
const saysSize = (cap) => cap.cpu + ' CPU and ' + cap.memoryGb + ' GB of memory'

/**
 * `io`: `home()` the DSH home, `agentsOf(sessionId)` the agent ids a session works for (the existing limits' answer),
 * `chatOf(exec)` the chat root a call belongs to, `cloudComputerOf(chatRoot)` the already-known cloud computer or null.
 * `readFileSync` / `existsSync` can be replaced by tests.
 */
export function createAgentMachines ({ home, agentsOf, chatOf, teamFile = () => null, cloudComputerOf = () => null, onStop = () => {}, readFileSync: read = readFileSync, existsSync: exists = existsSync } = {}) {
  const stopped = (id, refusal) => {
    try { onStop(id) } catch { /* a journal failure never grants permission */ }
    return refusal
  }
  const homeDir = () => (typeof home === 'function' ? home() : home)
  const readText = (file) => {
    try {
      if (!exists(file)) return null
      return read(file, 'utf8')
    } catch (e) { return null }
  }

  /** `{ size, gpu, invalid, missing }` for one agent. A missing record reads as the defaults; a broken one is invalid. */
  const policyOf = (id) => {
    const base = homeDir()
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(id) || typeof base !== 'string' || base === '') return { ...DEFAULT_MACHINE_POLICY, invalid: false, missing: true }
    // The host resolves the same team as Connect, including workspace teams. Never use a path from tool arguments.
    const installed = join(base, 'kybers', id, 'kyber.yml')
    const path = teamFile(id) || (exists(installed) ? installed : join(base, 'kybers', id, 'kyber.yaml'))
    const text = readText(path)
    if (text === null) return { ...DEFAULT_MACHINE_POLICY, invalid: exists(path), missing: true }
    return { ...parseMachinePolicy(text), missing: false }
  }

  /** The remote server chosen for this chat, from its local settings only. Null when none is chosen or the file cannot be read. */
  const remoteServerOf = (chat) => {
    const base = homeDir()
    if (typeof chat !== 'string' || chat === '' || typeof base !== 'string' || base === '') return null
    const text = readText(join(base, 'kybernos', 'remote-computers.json'))
    if (text === null) return null
    let data
    try { data = JSON.parse(text) } catch (e) { return null }
    const chosen = plain(data?.chosenBySession) ? data.chosenBySession[chat] : null
    if (typeof chosen !== 'string') return null
    return (Array.isArray(data?.servers) ? data.servers : []).find((s) => plain(s) && s.id === chosen) ?? null
  }

  const remote = (size, gpu, server) => {
    if (server === null) return size === 'any' && gpu === 'any' ? null : deny('The chosen remote computer cannot be checked against this agent’s limits.')
    if (gpu === 'no' && !Number.isFinite(server.gpu)) return deny('The chosen computer does not declare its graphics cards.')
    if (gpu === 'no' && Number(server.gpu) > 0) return deny('This agent may not use graphics cards, and its chosen remote computer has one.')
    if (size === 'any') return null
    const cap = MACHINE_SIZES[size]
    if (cap === undefined) return deny('Its machine size limit cannot be read.')
    const cpu = Number(server.cpu)
    const mem = Number(server.memoryGb)
    if (!(Number.isFinite(cpu) && cpu > 0 && Number.isFinite(mem) && mem > 0)) return deny('Its machine size limit needs the chosen remote computer to declare its CPU and memory.')
    if (cpu > cap.cpu || mem > cap.memoryGb) return deny('The chosen remote computer (' + cpu + ' CPU, ' + mem + ' GB) is bigger than ' + size + ' (' + saysSize(cap) + ').')
    return null
  }

  const cloud = (size, computer) => {
    if (size === 'any') return null
    const cap = MACHINE_SIZES[size]
    if (cap === undefined) return deny('Its machine size limit cannot be read.')
    if (computer === null || computer === undefined) return deny('Its machine size limit cannot be checked on this cloud computer: no size is known here.')
    const mb = Number(computer.memoryMb)
    if (!(Number.isFinite(mb) && mb > 0)) return deny('Its machine size limit cannot be checked on this cloud computer: its size is not known.')
    if (mb > cap.memoryGb * 1024) return deny('The chosen cloud computer (' + Math.round(mb / 1024) + ' GB) is bigger than ' + size + ' (' + cap.memoryGb + ' GB).')
    return null
  }

  /** Null when the call may go on, else the refusal the engine shows. */
  const check = (exec) => {
    if (!plain(exec) || typeof exec.name !== 'string' || !isUse(exec.name)) return null
    const sessionId = exec.agent?.id
    if (typeof sessionId !== 'string') return null
    let ids = []
    try { ids = typeof agentsOf === 'function' ? agentsOf(sessionId) : [] } catch { return deny('The agent could not be identified.') }
    const team = exec.arguments?.team
    if (/^(?:cloud_)?computer_task$/.test(exec.name) && typeof team === 'string') ids = [...new Set([...ids, team.trim().toLowerCase()])]
    if (!Array.isArray(ids) || ids.length === 0) return null
    let chat = sessionId
    try { if (typeof chatOf === 'function') chat = chatOf(exec) || sessionId } catch (e) { chat = sessionId }
    const gpuUse = /^gpu_/.test(exec.name)
    const remoteUse = REMOTE_USE.test(exec.name)
    const cloudUse = CLOUD_USE.test(exec.name)
    for (const id of ids) {
      const p = policyOf(id)
      if (p.invalid) return stopped(id, deny('The machine settings of this agent cannot be read, so no machine or graphics card is used.'))
      if (p.size === 'any' && p.gpu === 'any') continue
      if (gpuUse && p.gpu === 'no') return stopped(id, deny('This agent may not use graphics cards.'))
      if (remoteUse) {
        const refused = remote(p.size, p.gpu, remoteServerOf(chat))
        if (refused !== null) return stopped(id, refused)
      }
      if (cloudUse) {
        let computer = null
        try { if (typeof cloudComputerOf === 'function') computer = cloudComputerOf(chat) } catch (e) { computer = null }
        const refused = cloud(p.size, computer)
        if (refused !== null) return stopped(id, refused)
        if (p.gpu === 'no' && computer?.gpu !== 0) return stopped(id, deny('A computer without graphics cards is required.'))
      }
    }
    return null
  }

  const gate = (exec, next) => {
    let refused = null
    try { refused = check(exec) } catch { if (isUse(exec?.name)) refused = deny('The machine limits could not be checked.') }
    return refused === null ? next() : refused
  }

  /** Refusal for a model call on a GPU provider (`kybernos-gpu`), null when allowed. Reads the same policies as the tool gate. */
  const modelRefusal = (sessionId) => {
    if (typeof sessionId !== 'string') return null
    let ids = []
    try { ids = typeof agentsOf === 'function' ? agentsOf(sessionId) : [] } catch (e) { ids = [] }
    if (!Array.isArray(ids) || ids.length === 0) return null
    for (const id of ids) {
      const p = policyOf(id)
      if (p.invalid) return stopped(id, 'NOT DONE. The machine settings of this agent cannot be read, so no graphics card is used.')
      if (p.gpu === 'no') return stopped(id, 'NOT DONE. This agent may not use graphics cards.')
    }
    return null
  }

  return { gate, check, modelRefusal, policyOf, remoteServerOf }
}
