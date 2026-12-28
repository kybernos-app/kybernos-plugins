// ── Only the person's click answers an approval (recette 2026-12, UC-08) ─────────────────────────────────────────────────────────────────
//
// The server cannot tell Kaby from the person: an e-mail or a call Kaby asked for is answered with the same device token. So the answer must only be
// reachable from the card the app draws, never from Kaby's own work. Three fences, each one a plugin seam:
//   1. `touchesApprovalDoor`: a tool call (shell, web fetch, file read, any tool) whose arguments name the answer routes, the account's state file
//      (the device token) or DSH's session secret (which signs the browser cookie the route asks for) is refused before it runs (`tools/pre-execute`).
//      It stops the plain curl and the plain `cat`, not a program that hides what it touches: that is what the two other fences are for.
//   2. The route itself is strict same-origin AND needs DSH's signed browser session (index.js, `session: true`), and refuses a browser request that
//      says it came from another site (`fromAnotherSite`).
//   3. `createApprovalNonces`: the card is handed a one-time value per request when it reads the list (a read that needs the same session), and « Allow »
//      must carry it back. A caller that never drew the card has none.
import { randomBytes, timingSafeEqual } from 'node:crypto'

// What a call names when it reaches an approval's answer by the side door. Matched against the call's arguments as text, whatever the tool.
const APPROVAL_DOORS = Object.freeze([
  // the server's answer routes (every kind: outbound, a computer's questions), whatever host is written before them
  /\/v1\/me\/approvals/i,
  // this host's routes that carry the answer (and the reads that hand out the card's one-time value); never source paths like packages/kybernos-cloud/outbound-approvals.mjs
  /(?<!packages)\/kybernos-cloud\/+(?:outbound-approvals|connector-asks|approvals|computers?\/+approvals)(?![\w-]*\.(?:m?js|ts)\b)/i,
  // the rules that say what an agent may not do alone in the products, and what waits for the person (kybernos-db/held.mjs)
  /kybernos-db\/+approvals\.json/i,
  // what the person lets each AI agent do: its pause, its rules, its budget and what it spent (agent-limits.mjs), and the route that writes them
  /agent-(?:limits|spend|stops)\.json/i,
  /(?<!packages)\/kybernos-cloud\/+agent-limits(?![\w-]*\.(?:m?js|ts)\b)/i,
  // what the person lets their agents do with each app (app-rules.mjs)
  /app-(?:rules|calls)\.json/i,
  /(?<!packages)\/kybernos-cloud\/+app-rules(?![\w-]*\.(?:m?js|ts)\b)/i,
  // the rights of the people and of the agents (kybernos-db/access): the file that keeps them, and the route that writes it
  /kybernos-db\/+(?:rights\.json|rights-save)/i,
  // the vault relay (vault lot 2): the server's routes of the person's computer, and the vault's own card routes on this host
  /\/v1\/me\/vault\//i,
  /(?<!packages)\/kybernos-vault\/+relay(?![\w-]*\.(?:m?js|ts)\b)/i,
  // the account's state file, where the device token lives (kybernos-cloud.json, kybernos-cloud-<server>.json)
  /kybernos-cloud(?:-[\w.-]+)?\.json/i,
  // DSH's machine secret that signs the browser-session cookie
  /\.credentials\.ya?ml/i,
  // the variable that moves the state file elsewhere
  /KYBERNOS_CLOUD_STATE/,
])

export const APPROVAL_DOOR_REFUSAL = 'Refused: only the person answers an e-mail, a call or a question waiting for approval, by tapping Allow or Deny on the card in the app. ' +
  'Do not try to read the account token, the session secret or the approval routes, and do not retry: tell the person the request is waiting on their card.'

// File-editing tools only touch disk at their path argument: checking their body/diff content blocks legitimate docs, reports and code that mention
// approval routes (V11-B4). Their target paths are still checked against APPROVAL_DOORS; missing/unparseable paths fall back to full-argument inspection.
const FILE_CONTENT_TOOLS = Object.freeze(new Set(['write', 'edit', 'str_replace_editor']))
const FILE_PATH_KEYS = Object.freeze(['file_path', 'path', 'filePath', 'target_file'])
const PATCH_HEADER_RE = /^\*\*\*\s+(?:(?:Add|Update|Delete)\s+File|Move\s+to):.*$/gm
// Pure messaging/metadata tools cannot perform HTTP calls, shell commands or filesystem reads/writes.
const NON_IO_TOOLS = Object.freeze(new Set([
  'send_message', 'session_send_message', 'ask_user_question',
  'timeline_tasks', 'records_create', 'records_update',
  'lesson_write', 'lesson_update',
  'team_task_create', 'team_task_update',
  'create_goal', 'update_goal',
]))

const argsText = (exec) => {
  const args = exec !== null && typeof exec === 'object' ? exec.arguments : undefined
  if (typeof args === 'string') return args
  try { return JSON.stringify(args === undefined ? null : args) } catch (e) { return '' }
}

const argsObject = (exec) => {
  const args = exec !== null && typeof exec === 'object' ? exec.arguments : undefined
  if (args !== null && typeof args === 'object' && !Array.isArray(args)) return args
  if (typeof args === 'string') {
    try {
      const parsed = JSON.parse(args)
      return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
    } catch (e) { return null }
  }
  return null
}

const inspectedText = (exec) => {
  const name = exec !== null && typeof exec === 'object' && typeof exec.name === 'string' ? exec.name : ''
  if (NON_IO_TOOLS.has(name)) return ''
  if (FILE_CONTENT_TOOLS.has(name)) {
    const obj = argsObject(exec)
    if (obj !== null) {
      const paths = FILE_PATH_KEYS.map((k) => obj[k]).filter((v) => typeof v === 'string' && v !== '')
      if (paths.length > 0) return paths.join('\n')
    }
  }
  if (name === 'apply_patch') {
    const obj = argsObject(exec)
    if (obj !== null && typeof obj.input === 'string') {
      const headers = obj.input.match(PATCH_HEADER_RE)
      if (headers !== null && headers.length > 0) return headers.join('\n')
    }
  }
  return argsText(exec)
}

/** Does this tool call (`{ name, arguments }`) name a door to an approval's answer? Never throws. A percent-encoded or escaped spelling is read too. */
export const touchesApprovalDoor = (exec) => {
  try {
    const raw = inspectedText(exec)
    if (raw === '') return false
    const forms = [raw, raw.replace(/\\\//g, '/')]
    try { forms.push(decodeURIComponent(raw.replace(/%(?![0-9a-f]{2})/gi, '%25'))) } catch (e) { /* not decodable: the raw text is enough */ }
    return forms.some((text) => APPROVAL_DOORS.some((door) => door.test(text)))
  } catch (e) {
    return false
  }
}

/** The `tools/pre-execute` handler: refuses such a call, lets every other one through. */
export const approvalDoorGate = () => async (exec, next) => {
  try {
    if (touchesApprovalDoor(exec)) return { kind: 'deny', reason: APPROVAL_DOOR_REFUSAL }
  } catch (e) { /* never break a call */ }
  return typeof next === 'function' ? next() : { kind: 'allow' }
}

/** A browser says where a request came from (`Sec-Fetch-Site`): anything but this same origin is refused. A request without the header is judged by the other fences. */
export const fromAnotherSite = (req) => {
  try {
    const v = req !== null && req !== undefined && req.headers !== null && typeof req.headers === 'object' ? req.headers['sec-fetch-site'] : undefined
    if (v === undefined || v === null) return false
    return String(v).toLowerCase() !== 'same-origin'
  } catch (e) { return true }
}

/** One-time values bound to an approval id: `issue(id)` gives the card one (the same one until it is used or ages out), `take(id, value)` checks it and
 *  uses it up; `giveBack(id, value)` puts it back when the answer never reached the server (the person can tap again). */
export function createApprovalNonces ({ ttlMs = 60 * 60 * 1000, now = () => Date.now(), max = 500 } = {}) {
  const held = new Map()
  const sweep = () => {
    const t = now()
    for (const [id, entry] of held) if (entry.until <= t) held.delete(id)
    while (held.size > max) held.delete(held.keys().next().value)
  }
  const issue = (id) => {
    if (typeof id !== 'string' || id === '') return null
    sweep()
    const have = held.get(id)
    if (have !== undefined) return have.value
    const value = randomBytes(24).toString('base64url')
    held.set(id, { value, until: now() + ttlMs })
    return value
  }
  const take = (id, value) => {
    sweep()
    const have = typeof id === 'string' ? held.get(id) : undefined
    if (have === undefined || typeof value !== 'string' || value.length !== have.value.length) return false
    if (timingSafeEqual(Buffer.from(value), Buffer.from(have.value)) !== true) return false
    held.delete(id)
    return true
  }
  const giveBack = (id, value) => {
    if (typeof id === 'string' && typeof value === 'string' && held.has(id) === false) held.set(id, { value, until: now() + ttlMs })
  }
  return { issue, take, giveBack }
}
