// kybernos-call: who the full agent is on THIS call (its system prompt and its first sentence), built on this computer.
//
// In the full-agent mode the speech agent is Kybernos's server-side one: left alone it speaks with the prompt of the phone line it was made for (appointments). Its service accepts, in the
// `start` event of a call, a per-call `agent.system_prompt` and `agent.introduction` that apply to that call only (https://docs.cartesia.ai/api-reference/agents/websocket). The host builds
// them here, from the same sources the by-stages mode lets the session use, and hands them to the page next to the session; the server is not involved.
//
//   a team member   <DSH home>/kybers/<kyberId>/kyber.yml: the role's `prompt` (and its `role` / `name`), the team's `mission`
//   Kaby            no role: the person's own « custom instructions », the marked section of <DSH home>/AGENTS.md (Kaby › Instructions)
//   always          the name, the language, how a spoken answer sounds, and what this call cannot do
//
// Rules: capped (MAX_CHARS), control characters stripped, nothing that looks like a key or a token passes (replaced by « [hidden] »), and only ids of the plain shape reach a path.
// NOT inherited, and said so to the agent and to the person: the Kybernos tools, files, memory and apps of the session, and the speech agent's own tools (the phone line's appointments)
// stay attached to every call for now: a prompt cannot detach them.
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

export const MAX_CHARS = 6000
const MAX_FILE_BYTES = 262144
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const LANG_RE = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/
const CUSTOM_OPEN = '<!-- kybernos:custom-instructions v1 -->'
const CUSTOM_CLOSE = '<!-- /kybernos:custom-instructions -->'
// The parts of the prompt, longest first to be cut: what the person wrote is cut, what Kybernos says is never.
const LIMITS = Object.freeze({ mission: 600, role: 120, prompt: 3200, custom: 1400 })

const LANGUAGES = Object.freeze({ en: 'English', fr: 'French', es: 'Spanish', de: 'German', it: 'Italian', pt: 'Portuguese', nl: 'Dutch', ar: 'Arabic', pl: 'Polish', tr: 'Turkish', ja: 'Japanese', zh: 'Chinese', ko: 'Korean', ru: 'Russian', hi: 'Hindi' })
const GREETINGS = Object.freeze({
  en: 'Hello, this is {name}. How can I help?',
  fr: 'Bonjour, ici {name}. Comment puis-je t’aider ?',
  es: 'Hola, soy {name}. ¿En qué puedo ayudarte?',
  de: 'Hallo, hier ist {name}. Wie kann ich helfen?',
  it: 'Ciao, sono {name}. Come posso aiutarti?',
  pt: 'Olá, aqui é {name}. Como posso ajudar?',
  nl: 'Hallo, met {name}. Waarmee kan ik helpen?'
})

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f\u2028\u2029]/g

/** Things that look like a key, a token or a password are never sent to the speech service, whoever wrote them. */
export const scrubSecrets = (text) => String(text)
  .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[hidden]')
  .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g, '[hidden]')
  .replace(/\b(?:sk|pk|rk|key)[-_][A-Za-z0-9_-]{16,}/gi, '[hidden]')
  .replace(/\bgh[pousr]_[A-Za-z0-9]{20,}/g, '[hidden]')
  .replace(/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, '[hidden]')
  .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[hidden]')
  .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi, 'Bearer [hidden]')
  .replace(/\b(api[_-]?key|secret|token|password|passwd|access[_-]?key)(\s*[:=]\s*)(?:"[^"\n]{6,}"|'[^'\n]{6,}'|[^\s"',;]{6,})/gi, '$1$2[hidden]')
  .replace(/\b[A-Fa-f0-9]{40,}\b/g, '[hidden]')
  .replace(/\b[A-Za-z0-9_-]{40,}\b/g, (m) => (/\d/.test(m) && /[A-Za-z]/.test(m) ? '[hidden]' : m))

/** Control characters out (line breaks stay), runs of blank lines folded, then cut to `limit` at a word, with a mark when something was left out. */
export const clean = (value, limit) => {
  if (typeof value !== 'string') return ''
  let t = scrubSecrets(value.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(CONTROL, '')).replace(/[ ]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  if (t.length > limit) {
    const cut = t.slice(0, limit)
    const at = cut.lastIndexOf(' ')
    t = (at > limit * 0.8 ? cut.slice(0, at) : cut).trimEnd() + ' […]'
  }
  return t
}

// ── a small reader for the few keys of a kyber.yml and of its roles ──
const indentOf = (l) => l.length - l.replace(/^ +/, '').length
const unquote = (raw) => {
  const v = raw.trim()
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) { try { return JSON.parse(v) } catch (e) { return v.slice(1, -1) } }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'")
  return v.replace(/\s+#.*$/, '')
}
/** The value of `key:` at line `i` (its indent `keyIndent`): an inline scalar, a literal `|` block or a folded `>` block. */
const valueAt = (lines, i, keyIndent, rest) => {
  const m = /^([|>])([-+]?)\s*$/.exec(rest.trim())
  if (m === null) return unquote(rest)
  const body = []
  let bodyIndent = -1
  for (let j = i + 1; j < lines.length; j += 1) {
    const l = lines[j]
    if (l.trim() === '') { body.push(''); continue }
    if (indentOf(l) <= keyIndent) break
    if (bodyIndent < 0) bodyIndent = indentOf(l)
    body.push(l.slice(Math.min(bodyIndent, indentOf(l))))
  }
  while (body.length > 0 && body[body.length - 1] === '') body.pop()
  if (m[1] === '|') return body.join('\n')
  const paras = []
  let cur = []
  for (const l of body) { if (l === '') { paras.push(cur.join(' ')); cur = [] } else cur.push(l.trim()) }
  paras.push(cur.join(' '))
  return paras.join('\n')
}
const keyOf = (line) => { const m = /^(\s*)([A-Za-z_][\w-]*):\s?(.*)$/.exec(line); return m === null ? null : { indent: m[1].length, key: m[2], rest: m[3] } }

/** `{ mission }` of a kyber.yml. */
export const readMission = (text) => {
  const lines = String(text).replace(/\r/g, '').split('\n')
  for (let i = 0; i < lines.length; i += 1) { const k = keyOf(lines[i]); if (k !== null && k.indent === 0 && k.key === 'mission') return valueAt(lines, i, 0, k.rest) }
  return ''
}

/** `{ name, role, prompt }` of the role `roleId` in a kyber.yml, or null when it is not there. Only these three keys are read. */
export const readRole = (text, roleId) => {
  const lines = String(text).replace(/\r/g, '').split('\n')
  let rolesAt = -1
  for (let i = 0; i < lines.length; i += 1) { if (/^roles:\s*$/.test(lines[i])) { rolesAt = i; break } }
  if (rolesAt < 0) return null
  let end = lines.length
  for (let i = rolesAt + 1; i < lines.length; i += 1) { if (lines[i].trim() !== '' && indentOf(lines[i]) === 0) { end = i; break } }
  let at = -1
  let entryIndent = 0
  for (let i = rolesAt + 1; i < end; i += 1) {
    const m = /^(\s*)-\s*id:\s*(.*)$/.exec(lines[i])
    if (m !== null && unquote(m[2]) === String(roleId)) { at = i; entryIndent = indentOf(lines[i]); break }
  }
  if (at < 0) return null
  const out = { name: '', role: '', prompt: '' }
  for (let i = at + 1; i < end; i += 1) {
    if (lines[i].trim() !== '' && indentOf(lines[i]) <= entryIndent) break
    const k = keyOf(lines[i])
    if (k === null || k.indent <= entryIndent) continue
    if (k.key === 'name' || k.key === 'role' || k.key === 'prompt') out[k.key] = valueAt(lines, i, k.indent, k.rest)
  }
  return out
}

/** The person's custom instructions: the text between the two markers of AGENTS.md, or ''. */
export const readCustom = (text) => {
  const raw = String(text)
  const a = raw.indexOf(CUSTOM_OPEN)
  const b = raw.indexOf(CUSTOM_CLOSE)
  if (a < 0 || b < a) return ''
  return raw.slice(a + CUSTOM_OPEN.length, b).replace(/^\s*##[^\n]*\n/, '').trim()
}

const languageName = (code) => (code === 'auto' ? null : (LANGUAGES[code.split('-')[0]] ?? null))

/**
 * The prompt and the first sentence, from what the sources said. Pure. `facts`: { name, language ('auto' or a code), uiLanguage, role: { name, role, prompt } | null, mission, custom }.
 * `facts.tools: true` when the agent has the `ask_agent` client tool. Returns `{ systemPrompt, introduction }`; the prompt is at most MAX_CHARS.
 */
export const buildBrief = (facts) => {
  const f = facts ?? {}
  const role = f.role ?? null
  const asRole = role !== null ? clean(role.role !== '' ? role.role : (role.name ?? ''), LIMITS.role) : ''
  const name = clean(typeof f.name === 'string' ? f.name : '', 60).replace(/\n/g, ' ') || (role !== null && role.name !== '' ? clean(role.name, 60).replace(/\n/g, ' ') : '') || 'Kaby'
  const lang = (typeof f.language === 'string' && (f.language === 'auto' || LANG_RE.test(f.language))) ? f.language : 'auto'
  const spoken = languageName(lang)
  const ui = (typeof f.uiLanguage === 'string' && LANG_RE.test(f.uiLanguage)) ? f.uiLanguage.split('-')[0] : 'en'
  const mission = clean(f.mission, LIMITS.mission)
  const prompt = role !== null ? clean(role.prompt, LIMITS.prompt) : ''
  const custom = clean(f.custom, LIMITS.custom)
  const parts = [
    'You are ' + name + (asRole !== '' ? ' (' + asRole + ')' : '') + ', an assistant of the person you are talking to, in Kybernos. This is a LIVE VOICE CALL: everything you say is spoken aloud.',
    spoken === null ? 'Speak the language the person speaks, and follow them if they change.' : 'Speak ' + spoken + ' unless the person speaks another language.',
    'Answer what was asked in one to three short spoken sentences. Plain speech: no lists, tables, headings, code, emoji or links; never read out an address, an id or a code. Do not end with « anything else? ».',
    'This is NOT a business phone line: do not offer to book an appointment, take a message or transfer the call, unless your instructions below are about that. ' + (f.tools === true ? TOOL_LINE : NO_TOOL_LINE)
  ]
  if (mission !== '') parts.push('Your team\'s mission: ' + mission)
  if (prompt !== '') parts.push('Your instructions (written by the person who set you up):\n' + prompt)
  if (custom !== '') parts.push('The person\'s own instructions for every assistant:\n' + custom)
  let systemPrompt = parts.join('\n\n')
  if (systemPrompt.length > MAX_CHARS) systemPrompt = systemPrompt.slice(0, MAX_CHARS - 4).trimEnd() + ' […]'
  const greet = GREETINGS[(lang !== 'auto' ? lang.split('-')[0] : ui)]
  return { systemPrompt, introduction: greet === undefined ? null : greet.replace('{name}', () => name) }
}

// What the agent is told about acting. With the `ask_agent` client tool (a call that has a session, on an agent that has the tool) it asks the person's own assistant; without it, it says it cannot.
const NO_TOOL_LINE = 'Kybernos\'s tools, files, memory and apps are not connected to this call yet: if the person asks for something that needs them, say so in one sentence and offer to do it in the chat afterwards. Never invent that you did something.'
const TOOL_LINE = 'You have ONE tool, ask_agent(request): it reaches the person\'s own assistant, which has their tools, files, skills and memory. Use it for anything that needs more than you know: a lookup, a file, a skill, an action, anything about their work. Before calling it, say one short sentence out loud, only that you are looking into it or getting it ready: the answer can take up to a minute. Never say that you are sending, booking, buying, deleting or publishing something, nor that it is done, before the tool has answered that it IS done: until then nothing has left. Then say the answer in one to three short sentences. When it answers that it is STILL WORKING, say so in a few words and call it again with the request "continue", as many times as it takes; never invent a result meanwhile. When it answers that something is NOT DONE and needs the person\'s yes, do exactly what it says: read out everything it gives you, ask, wait for the person. Their yes is theirs alone: never say or assume it for them. If they want to stop the work, call ask_agent("stop"). If it fails, say so plainly. You have no other way to act: never claim you did something you did not ask it to do.'

const safeId = (v) => (typeof v === 'string' && ID_RE.test(v) && v !== '.' && v !== '..' ? v : null)

/**
 * deps: `dshHome()` → the DSH folder (async), `readText(path)` → the text of a file or '' (default: a bounded read of a real file).
 * `brief(asked, { tools })` (`tools: true`: the agent has the `ask_agent` client tool) never throws: a missing, damaged or oversized source is just a source that said nothing.
 */
export function createPersona (deps = {}) {
  const dshHome = deps.dshHome
  const readText = deps.readText ?? (async (path) => {
    try { if ((await stat(path)).size > MAX_FILE_BYTES) return ''; return await readFile(path, 'utf8') } catch (e) { return '' }
  })
  /** asked: { roleId?, kyberId?, name?, language?, uiLanguage? } as the page sent it (every id is checked here). */
  const brief = async (asked, options) => {
    try {
      const a = (asked !== null && typeof asked === 'object') ? asked : {}
      const kyberId = safeId(a.kyberId)
      const roleId = safeId(a.roleId)
      let role = null
      let mission = ''
      let custom = ''
      const home = (typeof dshHome === 'function') ? await dshHome() : null
      if (home !== null && typeof home === 'string') {
        if (kyberId !== null && roleId !== null) {
          let text = await readText(join(home, 'kybers', kyberId, 'kyber.yml'))
          if (text === '') text = await readText(join(home, 'kybers', kyberId, 'kyber.yaml'))
          if (text !== '') { role = readRole(text, roleId); mission = readMission(text) }
        }
        // A team member follows the role's own instructions; Kaby (no role) follows the person's custom instructions.
        if (role === null || role.prompt === '') custom = readCustom(await readText(join(home, 'AGENTS.md')))
      }
      return buildBrief({ name: a.name, language: a.language, uiLanguage: a.uiLanguage, role, mission, custom, tools: options !== null && options !== undefined && options.tools === true })
    } catch (e) { return buildBrief({}) }
  }
  return { brief }
}
