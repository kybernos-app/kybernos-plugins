// What the agents of one chat sent each other, read from the session logs the engine already writes. Read-only: no agent, no model call, no
// write. A child session names its parent in its first line; a message an agent received is a `user/message` whose source is `agent-message`.
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, extname, join, resolve, sep } from 'node:path'
import { BREAK_TOOL } from './break.mjs'
import { messageFault } from './manners.mjs'
import { isEmoji, REACT_TOOL } from './react.mjs'
import { zstdDecompressSync } from 'node:zlib'

const LOG = /^session(\.v\d+)?\.jsonl\.zstd$/
const MAX_AGENTS = 60
const cache = new Map() // file → { size, mtimeMs, rows }
export const bareId = (id) => String(id || '').replace(/^session-/, '')
const args = (d) => { try { return JSON.parse(d.arguments) || {} } catch { return {} } }
const lead = (s) => String(s || '').trim().split(/\n\s*\n/)[0] // the opening line of a brief; the rest is work detail
const plain = (s) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^#+\s*/gm, '').replace(/\*\*|`/g, '') // the tab shows plain text, not Markdown
// What a person opens: documents, sheets, slides, pages, pictures, films, sounds. Source code and settings are left out on purpose.
const KINDS = { image: ['.png', '.jpg', '.jpeg', '.gif', '.webp'], video: ['.mp4', '.webm', '.mov'], audio: ['.mp3', '.wav', '.m4a'], doc: ['.md', '.txt', '.pdf', '.docx', '.pptx', '.xlsx', '.csv', '.html'] }
const kindOf = (path) => Object.keys(KINDS).find((k) => KINDS[k].includes(extname(path).toLowerCase()))
/** The file an agent attached, or null: it must exist, be one of the kinds above and really sit inside the chat's folder. */
export function attachment (cwd, name) {
  try {
    const kind = kindOf(name)
    if (!cwd || !kind) return null
    const root = realpathSync(cwd)
    const path = realpathSync(resolve(root, name))
    if (!path.startsWith(root + sep) || kindOf(path) !== kind) return null
    const s = statSync(path)
    return s.isFile() ? { path, name: basename(path), kind, size: s.size, at: Math.round(s.mtimeMs) } : null
  } catch { return null }
}
const CLIP = /^\s*📎\s*(.+?)\s*$/u
const bare = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() // two quotes of the same words compare equal
const message = (s) => { const q = /^\s*(>[^\n]*)\n+([\s\S]+)$/.exec(s); return q ? cut(q[1], 200) + '\n' + cut(plain(q[2]), 600) : cut(plain(s), 600) }
const cut = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t }

// The engine appends one compressed frame per write, so only the new frames are read: a long chat is looked at every other second.
const USED = /"type":"(?:session|user\/message|assistant\/message|tool\/call|tool\/result|subagent\/catalog|team\/task|turn\/start)"/
function parse (chunk, first) {
  const rows = []
  for (const line of zstdDecompressSync(chunk).toString('utf8').split('\n')) if (line && ((first && rows.length === 0) || USED.test(line))) { try { rows.push(JSON.parse(line)) } catch { /* a line being written */ } }
  return rows
}
function read (file) {
  const { size, mtimeMs } = statSync(file)
  const old = cache.get(file)
  if (old && old.size === size && old.mtimeMs === mtimeMs) return old.rows
  const bytes = readFileSync(file)
  let rows = null
  if (old && bytes.length > old.size) { try { rows = [...old.rows, ...parse(bytes.subarray(old.size), false)] } catch { /* not a frame boundary: read it all again */ } }
  if (rows === null) {
    try { rows = parse(bytes, true) } catch (e) { if (old) return old.rows; throw e }
  }
  if (cache.size > 200) cache.clear()
  cache.set(file, { size: bytes.length, mtimeMs, rows })
  return rows
}

const logIn = (dir) => { try { const f = readdirSync(dir).filter((n) => LOG.test(n)).sort().at(-1); return f ? join(dir, f) : null } catch { return null } }
/** The logs of the chat and of its agents, at any depth. A parent's log names its children, and they all live in the folder of the chat's workspace: no other chat is opened. */
export function tree (root, chatId) {
  const want = bareId(chatId)
  if (!/^[\w-]{8,80}$/.test(want)) return []
  for (const ws of readdirSync(root, { withFileTypes: true })) {
    if (!ws.isDirectory()) continue
    const prefix = ['', 'session-'].find((p) => logIn(join(root, ws.name, p + want)))
    if (prefix === undefined) continue
    const keep = []
    const queue = [{ id: want, parent: null }]
    const seen = new Set([want])
    for (let i = 0; i < queue.length && keep.length < MAX_AGENTS; i += 1) {
      const { id, parent } = queue[i]
      if (!/^[\w-]{8,80}$/.test(id)) continue
      try {
        const file = logIn(join(root, ws.name, prefix + id)) || logIn(join(root, ws.name, (prefix ? '' : 'session-') + id))
        if (!file) continue
        const rows = read(file)
        keep.push({ id, parent, rows })
        for (const e of rows) if (e.type === 'subagent/catalog' && e.data?.childId) { const c = bareId(e.data.childId); if (!seen.has(c)) { seen.add(c); queue.push({ id: c, parent: id }) } }
      } catch { /* an unreadable log is left out */ }
    }
    return keep
  }
  return []
}

/** `{ agents: [{ id, name, job }], items: [{ id, at, from, to?, text } | { id, at, from, task, act }] }`, oldest first ; `recap`: the first paragraph of the lead's last answer. */
export function teamChat (logs) {
  const names = new Map()
  if (logs[0]) names.set(logs[0].id, { name: 'lead', job: '' })
  for (const l of logs) for (const e of l.rows) if (e.type === 'subagent/catalog') names.set(bareId(e.data.childId), { name: e.data.name || e.data.label || 'agent', job: e.data.label || '' })
  const who = (id) => names.get(bareId(id))?.name || 'agent'
  const items = []
  const tasks = new Map()
  const reactions = []
  const cwd = logs[0]?.rows[0]?.cwd
  // « 📎 path » lines are attachments: two at most, and a line that names no such file is simply dropped.
  const withFiles = (raw) => {
    const lines = raw.split('\n')
    const files = lines.map((x) => CLIP.exec(x)?.[1]).filter(Boolean).map((n) => attachment(cwd, n.replace(/^[`"«]\s*|\s*[`"»]$/g, ''))).filter(Boolean).slice(0, 2)
    // Some write the sign inside a sentence: « brouillon dans mail.md 📎 ».
    if (!files.length) { const m = /([^\s«"`]+\.\w{2,4})[»"`]?\s*📎|📎\s*[«"`]?([^\s«"`]+\.\w{2,4})/u.exec(raw); const f = m && attachment(cwd, m[1] || m[2]); if (f) files.push(f) }
    return { text: message(lines.filter((x) => !CLIP.test(x)).join('\n').replace(/\s*📎/gu, '').trim()), ...(files.length ? { files } : {}) }
  }
  let recap = null
  // A call the gate (or anything else) sent back did not reach anyone: it is not part of the chat.
  const failed = new Set(logs.flatMap((l) => l.rows.filter((e) => e.type === 'tool/result' && e.data?.message?.isError).map((e) => e.data.message.toolCallId)))
  for (const l of logs) {
    let brief = l.parent !== null && l !== logs[0] // the first message a child gets is its own brief, already shown from the call that started it
    for (const e of l.rows) {
      const d = e.data
      if (!d || (e.type === 'tool/call' && failed.has(d.callId))) continue
      const base = { id: l.id.slice(0, 8) + '-' + e.seq, at: e.time }
      if (e.type === 'user/message' && d.source?.kind === 'agent-message') {
        if (brief) { brief = false; continue }
        const text = d.content.slice(1).map((c) => c.text || '').join('\n').trim() // the first block is the engine's « Agent X sent a message: »
        if (text) items.push({ ...base, from: who(d.source.senderSessionId), to: who(l.id), ...withFiles(text) })
      } else if (e.type === 'user/message' && d.source?.kind === 'subagent-settled') {
        const i = d.content.findIndex((c) => /closing message:\s*$/.test(c.text || '')) // absent when the agent had already written to its lead
        const text = i < 0 ? '' : d.content.slice(i + 1).map((c) => c.text || '').join('\n').trim()
        // A closing message cannot be sent back to its author. When it is a report for the lead, it stays in the agent's own session.
        if (text && !messageFault(plain(lead(text)))) items.push({ ...base, from: who(d.source.senderSessionId), to: who(l.id), ...withFiles(text), text: cut(plain(lead(text.replace(/^\s*📎.*$/gmu, ''))), 220) })
      } else if (l === logs[0] && e.type === 'turn/start') recap = null // the lead is back at work: its last summary no longer closes the chat
      else if (l === logs[0] && e.type === 'assistant/message') {
        const parts = d.message?.content || []
        const text = parts.filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim()
        if (text && !parts.some((c) => c.type === 'tool-call')) recap = cut(plain(lead(text)), 450)
      } else if (e.type === 'tool/call' && d.name === 'subagent') {
        const a = args(d)
        items.push({ ...base, from: who(l.id), to: a.name || a.description, text: cut(lead(a.prompt), 220) })
      } else if (e.type === 'tool/call' && d.name === BREAK_TOOL) {
        const text = cut(plain(String(args(d).text || '').replace(/^\s*☕\s*/u, '')), 260)
        if (text) items.push({ ...base, from: who(l.id), pause: true, text })
      } else if (e.type === 'tool/call' && d.name === REACT_TOOL) {
        const a = args(d)
        if (isEmoji(a.emoji)) reactions.push({ at: e.time, by: who(l.id), author: a.author, quote: bare(a.quote), emoji: a.emoji })
      } else if (e.type === 'tool/call' && d.name === 'team_task_create') items.push({ ...base, from: who(l.id), act: 'add', task: cut(args(d).subject, 120) })
      else if (e.type === 'team/task' && d.task) {
        const was = tasks.get(d.task.id)
        tasks.set(d.task.id, d.task.status)
        const act = d.task.status === was ? null : { in_progress: 'take', completed: 'done' }[d.task.status]
        if (act && d.task.ownerId) items.push({ ...base, from: d.task.ownerName || who(d.task.ownerId), act, task: cut(d.task.subject, 120) })
      }
    }
  }
  items.sort((a, b) => a.at - b.at)
  // The same file attached again and again: one card for each person it is sent to, and it never moves.
  const cards = new Set()
  // « … corps.md » right above the card of corps.md says it twice.
  for (const m of items) for (const f of m.files || []) if (m.text.endsWith(' ' + f.name)) m.text = m.text.slice(0, -f.name.length).replace(/[\s:]+$/, '')
  for (const m of items) if (m.files) m.files = m.files.filter((f) => { const k = [f.path, m.from, m.to].join('\n'); if (cards.has(k)) return false; cards.add(k); return true })
  for (const m of items) if (m.files?.length === 0) delete m.files
  // The folder of the chat is noise in a sentence, and it holds the person's own name.
  if (cwd) for (const m of items) if (m.text) m.text = m.text.replaceAll(cwd + '/', '').replaceAll(cwd, '')
  // « @Camille Camille, … »: the name is already written in front of the message.
  const plainName = (n) => String(n || '').split('/').pop().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  for (const m of items) { const q = m.text && /^@?([\p{L}-]+)\s*[,:!]\s+(\S[\s\S]*)$/u.exec(m.text); if (q && plainName(q[1]) === plainName(m.to)) m.text = q[2][0].toUpperCase() + q[2].slice(1) }
  // « > some words » on the first line is a reply. It is drawn as one only when those words are really in an earlier message.
  const said = (quote, before, author) => (quote.length < 3 ? undefined : items.findLast((m) => m.text && m.at <= before.at && m !== before && (!author || m.from === author) && bare(m.text).includes(quote)))
  for (const m of items) {
    const q = m.text && /^>\s*(.+)\n+([\s\S]+)$/.exec(m.text)
    if (!q) continue
    const target = said(bare(q[1]), m)
    m.text = q[2].trim()
    if (target) m.reply = { from: target.from, text: cut(target.text, 90) }
  }
  for (const r of reactions) {
    const m = said(r.quote, r, r.author)
    if (!m || m.from === r.by) continue
    m.reactions ??= []
    const same = m.reactions.find((x) => x.emoji === r.emoji)
    if (!same) m.reactions.push({ emoji: r.emoji, by: [r.by] })
    else if (!same.by.includes(r.by)) same.by.push(r.by)
  }
  return { agents: [...names].map(([id, v]) => ({ id, ...v })), items: items.slice(-300), recap: items.length ? recap : null }
}
