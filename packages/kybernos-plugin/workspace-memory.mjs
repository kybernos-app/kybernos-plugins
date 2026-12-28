// Workspace memory: short notes the person saves for ONE workspace, and the switch that lets its chats use them.
//
//  - Stored PRIVATELY on this machine: <DSH home>/kybernos/workspace-memory.json (0600), keyed by the workspace id.
//  - A workspace is known from DSH's own workspace table (<DSH home>/storages/workspace.json), never from the request:
//    an unknown id is refused and a session that belongs to no workspace gets nothing.
//  - Never reads the account memory or another workspace's notes. A broken store fails CLOSED: reads answer
//    « unreadable », writes are refused (never overwrite what could not be read) and no block reaches a prompt.
//  - Injected through the `systemPrompt.context` seam (no engine patch), like the workspace instructions and context,
//    and only when the workspace's « Use memory in chats » switch is on (on by default, like the approved V2 screen).
//  - No learning from chats: notes are only added, changed and removed by the person.
//
// Everything is synchronous and guarded: a missing or broken file is « no memory », never an error in a turn.
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { workspaceOfSession } from './workspace-instructions.mjs'

export const MAX_NOTE_CHARS = 240
export const MAX_NOTES = 200
export const MAX_PROMPT_CHARS = 6000
export const TAGS = Object.freeze(['', 'routing', 'privacy'])

/** A note's text as it is stored: no NUL, one line, trimmed. `null` when it is not a string. */
export function cleanNoteText (v) {
  if (typeof v !== 'string') return null
  return v.replace(/\u0000/g, '').replace(/\s+/g, ' ').trim()
}

/** A tag as it is stored: '' (no tag), 'routing' or 'privacy'. `null` for anything else. */
export function cleanTag (v) {
  if (v === undefined || v === null || v === '') return ''
  return typeof v === 'string' && TAGS.indexOf(v) >= 0 ? v : null
}

/** One stored note, kept only when it is well formed. `null` otherwise. */
export function cleanNote (raw) {
  if (raw === null || typeof raw !== 'object') return null
  if (typeof raw.id !== 'string' || /^[A-Za-z0-9_-]{1,40}$/.test(raw.id) !== true) return null
  const text = cleanNoteText(raw.text)
  const tag = cleanTag(raw.tag)
  if (text === null || text === '' || text.length > MAX_NOTE_CHARS || tag === null) return null
  const at = typeof raw.at === 'number' && Number.isFinite(raw.at) ? raw.at : 0
  return { id: raw.id, text, tag, at }
}

/** The notes of a workspace, newest first, malformed entries dropped, at most MAX_NOTES. */
export function cleanNotes (raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  for (const n of raw) {
    const c = cleanNote(n)
    if (c !== null && out.length < MAX_NOTES) out.push(c)
  }
  return out
}

/** Filters notes by tag ('' = every tag) and a case-insensitive search over the text and the tag. Pure. */
export function searchNotes (notes, query, tag) {
  const list = Array.isArray(notes) ? notes : []
  const wantTag = tag === undefined || tag === null || tag === '' ? '' : tag
  if (wantTag !== '' && TAGS.indexOf(wantTag) < 0) return []
  const q = typeof query === 'string' ? query.trim().toLowerCase() : ''
  return list.filter((n) => {
    if (n === null || typeof n !== 'object' || typeof n.text !== 'string') return false
    const t = typeof n.tag === 'string' ? n.tag : ''
    if (wantTag !== '' && t !== wantTag) return false
    if (q === '') return true
    return (n.text + ' #' + t).toLowerCase().indexOf(q) >= 0
  })
}

/** The block the model reads. `{{` is broken with a zero-width space: the system prompt interpolates `{{name}}`. */
export function renderMemoryBlock (title, notes) {
  const safe = (s) => String(s).replace(/\{\{/g, '{​{')
  const rawTitle = String(title)
  const head = [
    'Workspace memory, saved by the person for the workspace "' + safe((rawTitle.length > 120 ? rawTitle.slice(0, 119) + '…' : rawTitle).replace(/"/g, "'")) + '" only. Use these notes when they help in this workspace\'s chats; they never override the account instructions, privacy rules or the person\'s current request.',
    'Tags: #routing = a preference among eligible models, not permission to bypass privacy rules; #privacy = restricts where data can be processed; no tag = workspace context only, not a routing rule.'
  ].join('\n')
  const lines = []
  let used = head.length
  let left = 0
  for (const n of notes) {
    const line = '- ' + safe(n.text) + (n.tag !== '' ? ' [#' + n.tag + ']' : '')
    if (used + line.length + 1 > MAX_PROMPT_CHARS) { left += 1; continue }
    lines.push(line)
    used += line.length + 1
  }
  if (lines.length === 0) return ''
  return head + '\n\n' + lines.join('\n') + (left > 0 ? '\n(' + String(left) + ' more notes not shown)' : '')
}

export function createWorkspaceMemory ({ home, now = () => Date.now() }) {
  const wsFile = join(home, 'storages', 'workspace.json')
  const storeFile = join(home, 'kybernos', 'workspace-memory.json')
  let wsCache = { mtime: -1, table: {} }
  let storeCache = { mtime: -1, data: null }

  const workspaces = () => {
    try {
      const m = statSync(wsFile).mtimeMs
      if (m === wsCache.mtime) return wsCache.table
      const j = JSON.parse(readFileSync(wsFile, 'utf8'))
      const t = j !== null && typeof j === 'object' && j.tables !== null && typeof j.tables === 'object' && j.tables.workspaces !== null && typeof j.tables.workspaces === 'object' ? j.tables.workspaces : {}
      wsCache = { mtime: m, table: t }
      return t
    } catch (e) { wsCache = { mtime: -1, table: {} }; return {} }
  }
  const known = (id) => {
    const table = workspaces()
    if (typeof id !== 'string' || ['__proto__', 'constructor', 'prototype'].includes(id) || !Object.hasOwn(table, id)) return null
    return table[id] && typeof table[id] === 'object' && !Array.isArray(table[id]) ? table[id] : null
  }

  /** { ok: true, data: { workspaces: {} } } or { ok: false } when the file exists but cannot be trusted. A missing file is empty, not broken. */
  const readStore = () => {
    try {
      const m = statSync(storeFile).mtimeMs
      if (m === storeCache.mtime && storeCache.data !== null) return storeCache.data
      const j = JSON.parse(readFileSync(storeFile, 'utf8'))
      const ok = j !== null && typeof j === 'object' && j.v === 1 && j.workspaces !== null && typeof j.workspaces === 'object' && Array.isArray(j.workspaces) !== true
      const data = ok ? { ok: true, data: { workspaces: j.workspaces } } : { ok: false }
      storeCache = { mtime: m, data }
      return data
    } catch (e) {
      if (e !== null && e !== undefined && e.code === 'ENOENT') return { ok: true, data: { workspaces: {} } }
      return { ok: false }
    }
  }
  const write = (all) => {
    mkdirSync(dirname(storeFile), { recursive: true })
    const tmp = storeFile + '.tmp-' + process.pid + '-' + randomUUID().slice(0, 8)
    writeFileSync(tmp, JSON.stringify({ v: 1, workspaces: all }, null, 2) + '\n', { mode: 0o600 })
    renameSync(tmp, storeFile)
    storeCache = { mtime: -1, data: null }
  }
  /** The entry of ONE known workspace: notes and the switch. Another workspace's entry is never returned. */
  const entryOf = (all, id) => {
    const raw = all[id]
    if (raw === null || typeof raw !== 'object') return { notes: [], useInChats: true }
    return { notes: cleanNotes(raw.notes), useInChats: raw.useInChats !== false }
  }
  const view = (id, w, entry) => ({
    ok: true, workspaceId: id, title: typeof w.title === 'string' ? w.title : '',
    notes: entry.notes, count: entry.notes.length, useInChats: entry.useInChats,
    max: MAX_NOTE_CHARS, maxNotes: MAX_NOTES
  })

  return {
    /** The workspace's notes (newest first), optionally filtered by `query` and `tag`. Unknown id → unknown-workspace. */
    get (workspaceId, opts) {
      const w = known(workspaceId)
      if (w === null) return { ok: false, error: 'unknown-workspace' }
      const o = opts !== null && typeof opts === 'object' ? opts : {}
      const tag = cleanTag(o.tag)
      if (tag === null) return { ok: false, error: 'bad-tag' }
      const query = typeof o.query === 'string' ? o.query.slice(0, 200) : ''
      const st = readStore()
      if (st.ok !== true) return { ok: false, error: 'store-unreadable' }
      const entry = entryOf(st.data.workspaces, workspaceId)
      const all = entry.notes
      const notes = query !== '' || tag !== '' ? searchNotes(all, query, tag) : all
      return Object.assign(view(workspaceId, w, entry), { notes, count: notes.length, total: all.length })
    },
    /** Adds one note to one workspace. The tag is '' (none), 'routing' or 'privacy'. Existing notes are never changed. */
    add ({ workspaceId, text, tag }) {
      const w = known(workspaceId)
      if (w === null) return { ok: false, error: 'unknown-workspace' }
      const t = cleanNoteText(text)
      if (t === null) return { ok: false, error: 'bad-text' }
      if (t === '') return { ok: false, error: 'empty-text' }
      if (t.length > MAX_NOTE_CHARS) return { ok: false, error: 'too-long', max: MAX_NOTE_CHARS }
      const g = cleanTag(tag)
      if (g === null) return { ok: false, error: 'bad-tag' }
      const st = readStore()
      if (st.ok !== true) return { ok: false, error: 'store-unreadable' }
      const all = { ...st.data.workspaces }
      const cur = entryOf(all, workspaceId)
      if (Object.hasOwn(all, workspaceId) && cur.notes.length !== all[workspaceId]?.notes?.length) return { ok: false, error: 'store-unreadable' }
      if (cur.notes.length >= MAX_NOTES) return { ok: false, error: 'too-many', max: MAX_NOTES }
      const note = { id: randomUUID(), text: t, tag: g, at: now() }
      const next = [note].concat(cur.notes).slice(0, MAX_NOTES)
      all[workspaceId] = { notes: next, useInChats: cur.useInChats, updatedAt: now() }
      try { write(all) } catch (e) { return { ok: false, error: 'store-write-failed' } }
      return { ok: true, workspaceId, note, count: next.length }
    },
    /** Changes the text or the tag of one note (what is not given stays), or removes it. The order and the date of the others do not move. */
    change ({ workspaceId, id, text, tag }, remove = false) {
      const w = known(workspaceId)
      if (w === null) return { ok: false, error: 'unknown-workspace' }
      const t = text === undefined ? undefined : cleanNoteText(text)
      const g = tag === undefined ? undefined : cleanTag(tag)
      if (remove !== true) {
        if (t === undefined && g === undefined) return { ok: false, error: 'bad-text' }
        if (t === null) return { ok: false, error: 'bad-text' }
        if (t === '') return { ok: false, error: 'empty-text' }
        if (t !== undefined && t.length > MAX_NOTE_CHARS) return { ok: false, error: 'too-long', max: MAX_NOTE_CHARS }
        if (g === null) return { ok: false, error: 'bad-tag' }
      }
      const st = readStore()
      if (st.ok !== true) return { ok: false, error: 'store-unreadable' }
      const all = { ...st.data.workspaces }
      const cur = entryOf(all, workspaceId)
      if (Object.hasOwn(all, workspaceId) && cur.notes.length !== all[workspaceId]?.notes?.length) return { ok: false, error: 'store-unreadable' }
      const was = cur.notes.find((n) => n.id === id)
      if (was === undefined) return { ok: false, error: 'unknown-note' }
      const note = remove === true ? was : { ...was, text: t === undefined ? was.text : t, tag: g === undefined ? was.tag : g }
      const next = remove === true ? cur.notes.filter((n) => n.id !== id) : cur.notes.map((n) => (n.id === id ? note : n))
      all[workspaceId] = { notes: next, useInChats: cur.useInChats, updatedAt: now() }
      try { write(all) } catch (e) { return { ok: false, error: 'store-write-failed' } }
      return { ok: true, workspaceId, note, count: next.length }
    },
    /** Turns « Use memory in chats » on or off for one workspace. */
    setPrefs ({ workspaceId, useInChats }) {
      const w = known(workspaceId)
      if (w === null) return { ok: false, error: 'unknown-workspace' }
      if (typeof useInChats !== 'boolean') return { ok: false, error: 'bad-prefs' }
      const st = readStore()
      if (st.ok !== true) return { ok: false, error: 'store-unreadable' }
      const all = { ...st.data.workspaces }
      const cur = entryOf(all, workspaceId)
      if (Object.hasOwn(all, workspaceId) && cur.notes.length !== all[workspaceId]?.notes?.length) return { ok: false, error: 'store-unreadable' }
      all[workspaceId] = { notes: cur.notes, useInChats, updatedAt: now() }
      try { write(all) } catch (e) { return { ok: false, error: 'store-write-failed' } }
      return { ok: true, workspaceId, useInChats }
    },
    /** The block for a session's prompt: '' when the session is in no workspace, the switch is off, or there is no note. Synchronous. */
    promptFor (sessionId) {
      try {
        const table = workspaces()
        const id = workspaceOfSession(table, sessionId)
        if (id === null || !known(id) || Object.values(table).filter(w => Array.isArray(w?.sessionIds) && w.sessionIds.includes(sessionId)).length !== 1) return ''
        const st = readStore()
        if (st.ok !== true) return ''
        const entry = entryOf(st.data.workspaces, id)
        if (entry.useInChats !== true || entry.notes.length === 0) return ''
        const w = workspaces()[id]
        return renderMemoryBlock(typeof w.title === 'string' && w.title !== '' ? w.title : id, entry.notes)
      } catch (e) { return '' }
    }
  }
}
