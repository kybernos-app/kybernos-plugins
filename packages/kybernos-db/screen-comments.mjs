// Comments on the screens of an app: the person clicks a row, a cell, a column or a screen and asks Kaby for a change; the comment goes to one chat, Kaby changes things with her ordinary
// tools, answers with `app_comment_reply`, and the person can take the whole of it back.
//
//   where a comment is   `{ object, record?, field? }`, ids of the database and never a place on the page: it stays on its row whatever the sort, the filter or the view.
//   a pass               the comments sent in one message. It remembers where the journal and the views stood when Kaby began and when she last answered, so what the agents of that chat
//                        changed in between is known, whatever she says she did. `undo` takes back a pass, never half of it by surprise: what could not go back is listed.
//                        Or `{ screen }` and `{ file }`, for what is on no record: a page being drawn, a skill, a web page. Two short names, nothing the host opens.
//   the chat             one per app (`app`, the name of its screens): made the first time it is opened, reopened ever after, shown in the window of Kaby (screens/kaby.js). A comment sent
//                        without the name of an app goes to the chat the person chose, else to the last chat whose agent changed this database, else to a new one.
//
// Kept in one small file (`comments.json`), written then renamed. No value of a row is kept or sent, only its title when that field is not protected. Nothing here is for an app published
// on the web: its rows are written there.

import { KEPT_ROWS } from './access/guard.mjs'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { isPlain, sameJson } from './core/index.mjs'
import { MOVE, VARIANT, adjustStock } from './modules/stock.mjs'
import { makeKeptChats } from './modules/kept-chat.mjs'
import { changeRow, removeRow, restoreRow } from './modules/appointments.mjs'
import { SALE } from './modules/orders.mjs'

export const REPLY_TOOL = 'app_comment_reply'
export const REPLIES = Object.freeze(['applied', 'question', 'declined'])
export const TEXT_MAX = 2000
export const COMMENTS_MAX = 300
const SEND_MAX = 40
const CHATS_SHOWN = 12
const PASS_RE = /^\[\[kb-app-comments [^\]]*\bpass="(p\d+)"/
const TEXT = (text) => [{ type: 'text', text }]

// what can hide words from the person who reads the chat
const HIDDEN = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad]/g
const clean = (v) => (typeof v === 'string' ? v.replace(HIDDEN, '').trim() : '')
const oneLine = (v, max = 120) => clean(String(v ?? '')).replace(/\s+/g, ' ').slice(0, max).replace(/["[\]«»]/g, ' ').trim()
const no = (error, message) => ({ ok: false, error, message })
const isId = (v) => typeof v === 'string' && v !== '' && v.length <= 200

/** What a comment is on, as ids that exist, or null. */
export function placeOf (db, at) {
  if (!isPlain(at)) return null
  if (at.object === undefined) {
    const kind = ['screen', 'file'].find((k) => at[k] !== undefined)
    const name = kind === undefined || typeof at[kind] !== 'string' ? '' : oneLine(at[kind])
    return name === '' ? null : { [kind]: name }
  }
  const obj = db.objects().find((o) => o.key === at.object)
  if (obj === undefined) return null
  const out = { object: obj.key }
  if (at.record !== undefined) { if (!isId(at.record) || db.get(obj.key, at.record) === null) return null; out.record = at.record }
  if (at.field !== undefined) { if (!obj.fields.some((f) => f.key === at.field)) return null; out.field = at.field }
  return out
}

/** A comment on a record that its maker keeps (a private note), for somebody who cannot see this record: what was said about it is not shown either. */
const keptAway = (db, at) => at.record !== undefined && Object.hasOwn(KEPT_ROWS, at.object) && db.get(at.object, at.record) === null

/** The words for a place, read from the app each time: `{ object, record, field, gone }`. */
export function nameOf (db, at) {
  if (at.object === undefined) return { object: at.screen ?? at.file, record: null, field: null, gone: false }
  const obj = db.objects().find((o) => o.key === at.object)
  if (obj === undefined) return { object: at.object, record: null, field: null, gone: true }
  const rec = at.record === undefined ? null : db.get(obj.key, at.record)
  const title = obj.fields.find((f) => f.key === obj.title)
  const said = rec !== null && title !== undefined && title.protection === 'normal' ? oneLine(rec.values[title.key]) : ''
  return {
    object: obj.label,
    record: at.record === undefined ? null : said,
    field: at.field === undefined ? null : obj.fields.find((f) => f.key === at.field)?.label ?? at.field,
    gone: at.record !== undefined && (rec === null || rec.deleted !== null),
  }
}

/** The message Kaby receives. The first line is for the chat, which draws a card of it (client.js). */
export function compose ({ db, id, pass, comments, skill }) {
  const where = (at) => {
    if (at.object === undefined) return (at.file === undefined ? 'the screen « ' : 'the file « ') + oneLine(at.screen ?? at.file) + ' »'
    const n = nameOf(db, at)
    const parts = [at.record === undefined ? (at.field === undefined ? 'the whole screen' : 'column « ' + oneLine(n.field) + ' » (field ' + at.field + ')') : 'row ' + (n.record === '' ? '' : '« ' + n.record + ' » ') + '(id ' + at.record + ')']
    if (at.record !== undefined && at.field !== undefined) parts.push('field « ' + oneLine(n.field) + ' » (' + at.field + ')')
    return 'table « ' + oneLine(n.object) + ' » (' + at.object + '), ' + parts.join(', ')
  }
  const name = oneLine(db.info().name)
  return [
    '[[kb-app-comments db="' + id + '" pass="' + pass + '" ids="' + comments.map((c) => c.id).join(',') + '"]]',
    'Comments from the user on the screens of the app « ' + name + ' » (database ' + id + '):',
    ...comments.flatMap((c, i) => [
      (i + 1) + '. [' + c.id + '] ' + where(c.at),
      ...c.messages.slice(0, -1).slice(-4).map((m) => '   ' + (m.who === 'kaby' ? 'You answered' : 'The user wrote') + ': « ' + oneLine(m.text, 600) + ' »'),
      '   ' + c.messages.at(-1).text.replace(/\r?\n/g, '\n   '),
    ]),
    ...(skill === undefined ? [] : ['Load the skill « ' + skill + ' » first and follow it.']),
    'Make the changes with your usual database tools, one comment after the other, then CALL ' + REPLY_TOOL + ' once per comment, after its changes (comment id, status, one short sentence in the user\'s language). If a comment is unclear, answer with status question and change nothing for it. If a tool says a change waits for the person, say so in your answer.',
  ].join('\n')
}

const viewsNow = (db) => Object.fromEntries(db.objects().map((o) => [o.key, { stamps: db.viewStamps(o.key), views: Object.fromEntries(db.listViews(o.key).map((v) => [v.id, v])), labels: Object.fromEntries(o.fields.map((f) => [f.key, f.label])) }]))
const seqNow = (db) => db.journal({ newest: true, limit: 1 })[0]?.seq ?? 0

/** The views and the column names the agents changed between two moments. A view the person touched last is theirs. */
function shapeDiff (before, after) {
  const out = []
  for (const [object, b] of Object.entries(after)) {
    const a = before[object]
    if (a === undefined) { out.push({ object, kind: 'table' }); continue }
    for (const [id, view] of Object.entries(b.views)) {
      if (b.stamps[id]?.by === 'agent' && !sameJson(a.views[id] ?? null, view)) out.push({ object, kind: 'view', id, was: a.views[id] ?? null, now: view })
    }
    for (const [key, label] of Object.entries(b.labels)) {
      if (a.labels[key] === undefined) out.push({ object, kind: 'column', key })
      else if (a.labels[key] !== label) out.push({ object, kind: 'label', key, was: a.labels[key], now: label })
    }
  }
  return out
}

/** What the agents of the pass's chat wrote, oldest first: from the first word of the message to the last answer, plus what waited for the person and was approved since. */
function opsOf (db, pass) {
  const mine = []
  for (let after = pass.from; ;) {
    const page = db.journal({ after, limit: 1000 })
    for (const op of page) {
      if (op.by !== 'agent' || op.sign?.chat !== pass.chat) continue
      if (pass.to !== null && op.seq <= pass.to ? true : (pass.approvals || []).includes(op.sign.approval)) mine.push(op)
    }
    if (page.length < 1000) return mine
    after = page.at(-1).seq
  }
}

/**
 * Takes a pass back in one transaction, each row to where it was when the pass began: `{ back, kept: [{ object, name, why }] }`. A field somebody changed since keeps what they wrote. A stock
 * is put right by an opposite movement, since a movement never goes away.
 */
export function undoPass (db, pass, sign, layouts) {
  let back = 0
  const kept = []
  const keep = (object, record, why) => kept.push({ ...nameOf(db, { object, ...(record === undefined ? {} : { record }) }), why })
  const ops = opsOf(db, pass)
  const moves = new Map()
  const rows = new Map()
  for (const op of ops) {
    // what an order took comes back with the order
    if (op.object === MOVE && op.set.kind === SALE) continue
    if (op.object === MOVE && op.kind === 'create') { moves.set(op.set.variant, (moves.get(op.set.variant) ?? 0) + op.set.quantity); continue }
    if (!rows.has(op.record)) rows.set(op.record, [])
    rows.get(op.record).push(op)
  }
  db.together(() => {
    const made = new Set([...rows.values()].filter((list) => list[0].kind === 'create').map((list) => list[0].record))
    for (const [variant, quantity] of moves) {
      // a variant made by the pass leaves with its movements
      if (made.has(variant) || quantity === 0) continue
      const r = adjustStock(db, { variant, quantity: -quantity, reason: sign.reason }, 'person', sign)
      if (r.ok) back += 1; else keep(VARIANT, variant, 'refused')
    }
    for (const [record, list] of [...rows].reverse()) {
      const { object } = list[0]
      const obj = db.objects().find((o) => o.key === object)
      const rec = obj === undefined ? null : db.get(object, record)
      if (rec === null) { kept.push({ object, record: '', field: null, gone: true, why: 'gone' }); continue }
      const known = new Set(ops.map((op) => op.id))
      const later = db.journal({ object, record, after: list.at(-1).seq, limit: 1000 }).filter((op) => !known.has(op.id))
      const s = { ...sign, undoes: list.at(-1).id }
      if (obj.log === true) { keep(object, record, 'log'); continue }
      if (made.has(record)) {
        if (rec.deleted !== null) continue
        if (later.length > 0) { keep(object, record, 'changed'); continue }
        const r = removeRow(db, object, record, 'person', s)
        if (r.ok) back += 1; else keep(object, record, 'refused')
        continue
      }
      const was = {}
      const now = {}
      for (const op of list) if (op.kind === 'update') for (const k of Object.keys(op.set)) { if (!(k in was)) was[k] = op.prev?.[k] ?? null; now[k] = op.set[k] ?? null }
      const turns = list.filter((op) => op.kind === 'delete' || op.kind === 'restore')
      let done = false
      let refused = false
      const goneBefore = turns.length > 0 && turns[0].kind === 'restore'
      const flip = turns.length > 0 && (rec.deleted !== null) !== goneBefore
      if (flip && !goneBefore) { const r = restoreRow(db, object, record, 'person', s); if (r.ok) done = true; else refused = true }
      const values = {}
      let changed = false
      if (!refused) {
        for (const k of Object.keys(was)) {
          if (!obj.fields.some((f) => f.key === k)) { changed = true; continue }
          if (sameJson(rec.values[k] ?? null, was[k])) continue
          if (sameJson(rec.values[k] ?? null, now[k])) values[k] = was[k]; else changed = true
        }
        if (Object.keys(values).length > 0) { const r = changeRow(db, object, record, values, 'person', s); if (r.ok) done = true; else refused = true }
        if (flip && goneBefore) { const r = removeRow(db, object, record, 'person', s); if (r.ok) done = true; else refused = true }
      }
      if (done) back += 1
      if (refused || changed) keep(object, record, refused ? 'refused' : 'changed')
    }
    for (const c of pass.shape || []) {
      if (c.kind === 'layout') { if (layouts !== undefined && layouts.back(pass.db, c.object, c.now, c.was)) back += 1; else keep(c.object, undefined, 'changed'); continue }
      const views = db.objects().some((o) => o.key === c.object)
      if (c.kind === 'table' || c.kind === 'column' || !views) { keep(c.object, undefined, c.kind === 'column' ? 'column' : 'table'); continue }
      if (c.kind === 'view') {
        const cur = db.getView(c.object, c.id)
        if (cur === null) continue
        if (!sameJson(cur, c.now)) { keep(c.object, undefined, 'changed'); continue }
        const r = c.was === null ? db.removeView(c.object, c.id) : db.saveView(c.object, c.was, 'person')
        if (r.ok) back += 1; else keep(c.object, undefined, 'refused')
        continue
      }
      const field = db.objects().find((o) => o.key === c.object).fields.find((f) => f.key === c.key)
      if (field === undefined || field.label !== c.now) { keep(c.object, undefined, 'changed'); continue }
      const r = db.updateField(c.object, c.key, { label: c.was }, 'person')
      if (r.ok) back += 1; else keep(c.object, undefined, 'refused')
    }
    return { ok: true }
  })
  return { back, kept }
}

const APP_RE = /^[a-z][a-z0-9-]{0,40}$/
const SKILL_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const appOf = (v) => (typeof v === 'string' && APP_RE.test(v) ? v : null)
const slotOf = (db, app) => db + '#' + app

const chatTitle = (row) => { const v = row?.projections?.values; const t = [v?.title, row?.title].find((x) => typeof x === 'string' && x.trim() !== ''); return t === undefined ? '' : oneLine(t, 80) }
const isChat = (row) => isPlain(row) && isId(row.sessionId) && row.origin !== 'subagent' && !row.parentSessionId && !row.subagent

/** What Kaby is told in the chat of an app: which app the person is looking at. */
export const appText = (db, app, name) => [
  'This conversation is the chat of the app « ' + oneLine(name) + ' » (' + app + '), shown in a window over its screens. The person sees the app while they write here.',
  'Its data is in the database `' + db.info().id + '`. When the person says « this list » or « these records » without naming a table, they mean this app: read the tables with your database tools before you answer.',
  'What you change shows at once on the screens. Before you create or change many records, say what you will write and wait for the person.',
].join('\n')

/** The apps that hold no database, by the name of their screens: they have a chat, and no comment is kept for them. What Kaby is told in it. */
export const ALONE = Object.freeze({
  computers: () => [
    'This chat accompanies Cloud & Computers. You cannot see the machine list, task output or readings from this screen. It has no database.',
    'Explain the controls and help interpret information the person chooses to share. Never ask for credentials.',
    'Do not run commands, approve requests, change resources or spend money on behalf of the person. Those actions require their own controls and confirmation.',
  ].join('\n'),
  skills: (name) => [
    'This conversation is the chat of the app « ' + oneLine(name) + ' », shown in a window over its screens: the skills the person has on this computer. The person sees the app while they write here. It has no database.',
    'A new skill: ask at most two short questions if something essential is missing, look whether a skill they have already does it (then offer to change that one), and call skill_propose. Offer to show what it gives on an invented example.',
    'A change to a skill: skill_change, with the skill alone to read it, then with the smallest edits.',
    'A skill from GitHub: skill_find with the repository, or with a few English words when they only say what they need. Show what you found in a few lines with the security checks, let them choose, then skill_install for each one.',
    'A rule on what may be installed: rule_draft, app `skills`.',
    'Never write in a skills folder with your file or shell tools: these calls keep the versions, the checks and the rules of the person. What you ask for waits for their yes in the app, under « To approve »: say so, and never that it is done.',
  ].join('\n'),
  approvals: (name) => [
    'This conversation is the chat of the page « ' + oneLine(name) + ' », shown in a window over it: the requests of every agent that wait for the answer of the person. The person sees the page while they write here. It has no database, and you do not see what it lists.',
    'You can never approve, refuse or stop a request, nor change the rules that say what must be asked: only the person does, with their own click on the page. Do not try, and never say that it is done.',
    'When they ask about a request, ask them to paste its words, then help them decide: what would happen, what could go wrong, what to check first.',
  ].join('\n'),
  spaces: (name) => [
    'This conversation is the chat of the page « ' + oneLine(name) + ' », shown in a window over it: the workspaces of the person, each with its chats, instructions, notes, folders, creations, skills, apps and environments. The person sees the page while they write here. It has no database, and you do not see what it lists.',
    'You can help them say what a workspace is for, write its instructions, or choose how to split their work. Give the text ready to paste: the person writes it on the page, you do not change a workspace from here, so never say that it is done.',
  ].join('\n'),
  made: (name) => [
    'This conversation is the chat of the page « ' + oneLine(name) + ' », shown in a window over it: the creations of the person (pages, slides, tables, images made with an AI), their dashboards and their own documents. The person sees the page while they write here. It has no database, and you do not see what it lists.',
    'A new creation: ask at most two short questions, then make the file in the workspace of this chat, or in the folder they name. A dashboard: use the dashboard tools. Their documents: search and read them with the documents tools, and cite the document you used.',
    'You can never put a page on the Internet, share it, or empty the trash: only the person does, with their own click on the page. Do not try, and never say that it is done.',
  ].join('\n'),
  models: (name) => [
    'This conversation is the chat of the page « ' + oneLine(name) + ' », shown in a window over it: the AI providers and the models of the person, the default model of a new chat, the models of this computer and what all of it costs. The person sees the page while they write here. It has no database, and you do not see what it lists.',
    'You can help them choose a model for a kind of work, compare prices, understand a provider or a word of the page, or find where to make a key. Look up a price or a date before you give it.',
    'Never ask for a key or a password in this chat: they type it on the page. You can never save a key, turn a provider or a model on or off, change the rules of Auto Mode, set a budget or spend anything: only the person does, with their own click on the page. Do not try, and never say that it is done.',
  ].join('\n'),
  apps: (name) => [
    'This conversation is the chat of the page « ' + oneLine(name) + ' », shown in a window over it: the apps, the tools (MCP servers, APIs, web search) and the sources of the person. The person sees the page while they write here. It has no database, and you do not see what it lists.',
    'When they want to connect something: look first whether an app of the catalogue does it (connections_connect), then an MCP server or an API with an OpenAPI description. Say what it will be able to do and wait for their yes. Never ask for a password or a key in this chat: they type it on the page.',
    'You can never change who may use an app, nor what an action may do (allowed, ask me first, off): only the person does, with their own click on the page. Do not try, and never say that it is done.',
  ].join('\n'),
  agents: (name) => [
    'This conversation is the chat of the page « ' + oneLine(name) + ' », shown in a window over it: the AI agents and the teams of the person. The person sees the page while they write here. It has no database, and you do not see what it lists.',
    'A new agent or a new team: use the skill ai-team-creator. Ask what is missing, show what you would make, and make it only after the person said yes. It starts paused: the person starts it on this page.',
    'You can never start, pause or free an agent, nor change its manager, its rules or its budget: only the person does, with their own click on the page. Do not try, and never say that it is done.',
  ].join('\n'),
})

/** `controller()` is the engine's `sessionController`; `archived()` the ids of the chats put away; `folder` where the chats of the apps start; `waiting()` the requests that wait for the person (held.mjs). */
export function makeScreenComments ({ service, file, controller = () => null, archived = () => [], folder = null, waiting = () => [], now = Date.now, layouts = undefined, recall = () => '' }) {
  const appChats = makeKeptChats({ controller, archived, folder })
  // what the screens of the app show (screen-layouts.mjs) goes back with the rest; only what an agent wrote is part of a pass
  const screensNow = (id) => (layouts === undefined ? {} : layouts.stamped(id))
  const screenDiff = (pass) => Object.entries(screensNow(pass.db)).filter(([k, e]) => e.by === 'agent' && !sameJson(pass.screens?.[k]?.value ?? null, e.value)).map(([k, e]) => ({ object: k, kind: 'layout', was: pass.screens?.[k]?.value ?? null, now: e.value }))
  let kept = null
  const load = () => {
    if (kept !== null) return kept
    let raw = {}
    try { raw = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { raw = {} }
    kept = { next: Number.isInteger(raw?.next) ? raw.next : 1, chats: isPlain(raw?.chats) ? raw.chats : {}, apps: isPlain(raw?.apps) ? raw.apps : {}, comments: Array.isArray(raw?.comments) ? raw.comments.filter((c) => isPlain(c) && isPlain(c.at) && Array.isArray(c.messages)) : [], passes: Array.isArray(raw?.passes) ? raw.passes.filter(isPlain) : [] }
    return kept
  }
  const save = (next) => {
    // a pass no comment names any more has nothing left to take back from
    const passes = next.passes.filter((p) => next.comments.some((c) => c.pass === p.id))
    kept = { ...next, passes }
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    const tmp = file + '.' + randomUUID().slice(0, 8) + '.tmp'
    writeFileSync(tmp, JSON.stringify({ version: 1, ...kept }), { mode: 0o600 })
    renameSync(tmp, file)
  }
  const patch = (id, change) => { const s = load(); save({ ...s, comments: s.comments.map((c) => (c.id === id ? { ...c, ...change, updatedAt: now() } : c)) }) }
  const passPatch = (id, change) => { const s = load(); save({ ...s, passes: s.passes.map((p) => (p.id === id ? { ...p, ...change } : p)) }) }

  /** The pass goes up to now. Asked again at each answer, it only grows. */
  const close = (db, pass) => passPatch(pass.id, { to: seqNow(db), shape: [...shapeDiff(pass.before, viewsNow(db)), ...screenDiff(pass)], approvals: [...new Set([...(pass.approvals || []), ...waiting().filter((i) => i.session === pass.chat && i.at >= pass.at).map((i) => i.id)])] })

  const open = (id) => {
    const t = service.byId(String(id))
    if (!t.ok) return { err: no(t.code, t.message) }
    return t.db.published === true ? { err: no('published', 'this app is published: its rows are written on the web') } : { db: t.db }
  }

  /** The chats of this computer, newest first; null when they cannot be read. */
  const chats = async () => {
    try { const r = await controller().list({}); return (r?.items ?? r?.value?.items).filter(isChat).sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0)) } catch (e) { return null }
  }
  /** The chat a comment on this app goes to: `null` is a new one. */
  const chatOf = (dbId, db, rows) => {
    const there = (id) => rows.some((r) => r.sessionId === id)
    const chosen = load().chats[dbId]
    if (chosen !== undefined && there(chosen)) return chosen
    return db.journal({ newest: true, limit: 500 }).find((op) => op.sign?.via === 'chat' && op.by === 'agent' && there(op.sign.chat))?.sign.chat ?? null
  }

  const canUndo = (db, pass) => pass.to !== null && pass.undone !== true && ((pass.shape || []).length > 0 || opsOf(db, pass).length > 0)
  const shown = (db, c, undoable) => {
    const pass = load().passes.find((p) => p.id === c.pass)
    return { id: c.id, at: c.at, name: nameOf(db, c.at), status: c.status, messages: c.messages, updatedAt: c.updatedAt, undo: undoable.has(c.pass) ? { pass: pass.id, comments: load().comments.filter((x) => x.pass === pass.id).length } : null, undone: pass?.undone === true }
  }

  async function read ({ db: id } = {}) {
    const t = open(id)
    if (t.err) return t.err
    const rows = await chats()
    const chat = rows === null ? null : chatOf(id, t.db, rows)
    const undoable = new Set(load().passes.filter((p) => p.db === id && canUndo(t.db, p)).map((p) => p.id))
    return {
      ok: true, comments: load().comments.filter((c) => c.db === id && !keptAway(t.db, c.at)).map((c) => shown(t.db, c, undoable)),
      reachable: rows !== null, chat,
      chats: (rows ?? []).filter((r, i) => i < CHATS_SHOWN || r.sessionId === chat).map((r) => ({ id: r.sessionId, title: chatTitle(r) })),
    }
  }

  const textOf = (v) => { const s = clean(v); return s === '' || s.length > TEXT_MAX ? null : s }
  const said = (text) => ({ who: 'me', text, at: now() })

  let line = Promise.resolve()
  /** One send at a time: two clicks never make two chats, nor send a comment twice. */
  const inLine = (run) => { const next = line.then(run, run); line = next.catch(() => {}); return next }

  /** The chat of an app, made when it has none or when the one it had is gone: `{ ok, session, made }`. Opening it runs no model. */
  const openChat = async (id, app, name) => {
    if (typeof controller()?.create !== 'function') return no('no_chat', 'the chats cannot be reached right now')
    const slot = slotOf(id, app)
    const had = load().apps[slot]
    if (isPlain(had)) {
      const state = await appChats.stateOf(had.chat)
      if (state === null) return no('no_chat', 'the chats cannot be reached right now')
      if (state === 'there') return { ok: true, session: had.chat, made: false }
    }
    const session = await appChats.create()
    if (session === null) return no('no_chat', 'a new chat could not be opened')
    const title = oneLine(name, 60) || app
    const s = load()
    save({ ...s, apps: { ...s.apps, [slot]: { chat: session, name: title } } })
    await appChats.name(session, 'Kaby · ' + title)
    return { ok: true, session, made: true }
  }

  const deliver = async (id, db, picked, wanted, skill) => {
    const sc = controller()
    if (typeof sc?.prompt !== 'function') return no('no_chat', 'the chats cannot be reached right now')
    // the chat of an app was looked for a moment ago, and a list of chats may leave out one that is still empty
    const rows = isPlain(wanted) ? [{ sessionId: wanted.session }] : await chats()
    if (rows === null) return no('no_chat', 'the chats cannot be reached right now')
    let chat = isPlain(wanted) ? wanted.session : wanted === 'new' ? null : isId(wanted) ? wanted : chatOf(id, db, rows)
    if (chat !== null && !rows.some((r) => r.sessionId === chat)) return no('chat_gone', 'this chat is not there any more')
    try {
      if (chat === null) {
        const made = await sc.create({})
        chat = made?.ok === false ? null : (made?.value ?? made)?.sessionId ?? null
        if (!isId(chat)) return no('no_chat', 'a new chat could not be opened')
      }
    } catch (e) { return no('no_chat', 'a new chat could not be opened') }
    const s = load()
    const pass = { id: 'p' + s.next, db: id, chat, from: seqNow(db), to: null, before: viewsNow(db), screens: screensNow(id), at: now() }
    const ids = picked.map((c) => c.id)
    const was = new Map(picked.map((c) => [c.id, c]))
    // kept before it leaves: an answer that comes at once finds its comment
    save({ ...s, next: s.next + 1, chats: isPlain(wanted) ? s.chats : { ...s.chats, [id]: chat }, passes: [...s.passes, pass], comments: s.comments.map((c) => (ids.includes(c.id) ? { ...c, ...was.get(c.id), status: 'sent', pass: pass.id, updatedAt: now() } : c)) })
    let refused = false
    try {
      const ack = await sc.prompt({ requestId: 'kb-app-' + randomUUID(), sessionId: chat, mode: 'queue', content: TEXT(compose({ db, id, pass: pass.id, comments: picked, skill })) }, AbortSignal.timeout(15000))
      refused = ack?.ok === false
    } catch (e) { refused = true }
    if (!refused) return { ok: true, chat }
    const cur = load()
    const before = new Map(s.comments.map((c) => [c.id, c]))
    save({ ...cur, passes: [...cur.passes.filter((p) => p.id !== pass.id)], comments: cur.comments.map((c) => (ids.includes(c.id) ? before.get(c.id) : c)) })
    return no('no_chat', 'the chat refused the comments')
  }

  /** What the person does: `{ db, op, … }`. `person` signs what is taken back. */
  function act (body, person) {
    const b = isPlain(body) ? body : {}
    if (!isId(b.db) && b.op === 'open') return Object.hasOwn(ALONE, String(b.app)) ? inLine(() => openChat('', b.app, b.name)) : no('invalid', 'this app has no chat')
    const t = open(b.db)
    if (t.err) return t.err
    const find = () => load().comments.find((c) => c.id === b.id && c.db === b.db)
    const missing = no('missing', 'this comment is not there any more')
    const app = appOf(b.app)
    /** Where a message goes: the chat of the app when the screens name it, else what `b.chat` asks. */
    const target = async () => { if (app === null) return { to: b.chat }; const r = await openChat(b.db, app, b.name); return r.ok ? { to: { session: r.session } } : { err: r } }
    const ops = {
      open: () => (app === null ? no('invalid', 'app is the name of the screens') : inLine(() => openChat(b.db, app, b.name))),
      add () {
        const at = placeOf(t.db, b.at)
        const text = textOf(b.text)
        if (at === null || text === null) return no('invalid', 'a comment is on something of the app and has 1 to ' + TEXT_MAX + ' characters')
        const s = load()
        if (s.comments.filter((c) => c.db === b.db).length >= COMMENTS_MAX) return no('too_many', 'at most ' + COMMENTS_MAX + ' comments on one app: delete some first')
        const c = { id: 'c' + s.next, db: b.db, at, status: 'draft', messages: [said(text)], updatedAt: now() }
        save({ ...s, next: s.next + 1, comments: [...s.comments, c] })
        return { ok: true, id: c.id }
      },
      send: () => inLine(async () => {
        const want = Array.isArray(b.ids) ? b.ids : null
        const picked = load().comments.filter((c) => c.db === b.db && c.status === 'draft' && (want === null || want.includes(c.id))).slice(0, SEND_MAX)
        if (picked.length === 0) return no('nothing', 'no comment waits to be sent')
        const go = await target()
        return go.err ?? deliver(b.db, t.db, picked, go.to, typeof b.skill === 'string' && SKILL_RE.test(b.skill) ? b.skill : undefined)
      }),
      reply: () => inLine(async () => {
        const c = find()
        const text = textOf(b.text)
        if (c === undefined) return missing
        if (text === null) return no('invalid', 'an answer has 1 to ' + TEXT_MAX + ' characters')
        if (c.status === 'sent') return no('busy', 'Kaby is reading this comment')
        // a note nobody was told of: the words are only added to it
        if (c.status === 'draft') { patch(b.id, { messages: [...c.messages, said(text)] }); return { ok: true } }
        const next = { ...c, messages: [...c.messages, said(text)] }
        const go = await target()
        return go.err ?? deliver(b.db, t.db, [next], app === null ? undefined : go.to)
      }),
      // done with it, answered or not: what was changed for it can still be taken back
      resolve () {
        const c = find()
        if (c === undefined) return missing
        const pass = load().passes.find((p) => p.id === c.pass)
        if (pass !== undefined && pass.to === null) close(t.db, pass)
        patch(b.id, { status: 'resolved' })
        return { ok: true }
      },
      edit () {
        const c = find()
        const text = textOf(b.text)
        if (c === undefined) return missing
        if (c.status !== 'draft' || text === null) return no('invalid', 'only a comment not sent yet can be changed')
        patch(b.id, { messages: [said(text), ...c.messages.slice(1)] })
        return { ok: true }
      },
      reopen () { const c = find(); if (c === undefined) return missing; if (c.status === 'resolved') patch(b.id, { status: c.pass === undefined ? 'draft' : 'question' }); return { ok: true } },
      delete () { if (find() === undefined) return missing; const s = load(); save({ ...s, comments: s.comments.filter((c) => c.id !== b.id) }); return { ok: true } },
      undo () {
        const c = find()
        const pass = c === undefined ? undefined : load().passes.find((p) => p.id === c.pass)
        if (pass === undefined || pass.to === null) return missing
        if (pass.undone === true) return no('undone', 'this has already been taken back')
        const r = undoPass(t.db, pass, { via: 'page', person, reason: 'Comment ' + c.id + ' taken back' }, layouts)
        passPatch(pass.id, { undone: true })
        return { ok: true, ...r }
      },
    }
    return Object.hasOwn(ops, b.op) ? ops[b.op]() : no('invalid', 'unknown op')
  }

  /** Kaby's answer. `chat` is the conversation the call comes from, as the engine says it. */
  function answer (chat, { comment, status, text } = {}) {
    const c = load().comments.find((x) => x.id === comment)
    const pass = c === undefined ? undefined : load().passes.find((p) => p.id === c.pass)
    if (pass === undefined || !isId(chat) || pass.chat !== chat) return no('unknown_comment', 'no comment with this id was sent to this chat')
    const words = textOf(text)
    if (!REPLIES.includes(status) || words === null) return no('invalid', 'status is ' + REPLIES.join(', ') + '; text is one short sentence')
    const t = open(c.db)
    if (t.err) return t.err
    if (pass.undone !== true) close(t.db, pass)
    patch(c.id, { status: c.status === 'resolved' ? 'resolved' : status, messages: [...c.messages, { who: 'kaby', text: words, at: now() }] })
    return { ok: true, comment: c.id, status }
  }

  /** The message has reached its turn: what the chat did before that is not part of it. */
  function heard (sessionId, event) {
    if (event?.type !== 'user/message') return
    const content = event.data?.content ?? event.data?.message?.content
    const text = Array.isArray(content) ? content.find((x) => x?.type === 'text')?.text : content
    const id = typeof text === 'string' ? PASS_RE.exec(text)?.[1] : undefined
    const pass = id === undefined ? undefined : load().passes.find((p) => p.id === id && p.chat === String(sessionId) && p.to === null)
    const t = pass === undefined ? undefined : open(pass.db)
    if (t !== undefined && !t.err) passPatch(pass.id, { from: seqNow(t.db), before: viewsNow(t.db), screens: screensNow(pass.db) })
  }

  // Only an actual app session selects a smaller schema, never an app name from a message.
  const appSlot = session => session ? Object.entries(load().apps).find(([, x]) => x?.chat === session) : undefined
  function productsDbFor (session) {
    const key = appSlot(session)?.[0]
    return key?.endsWith('#products') ? key.slice(0, -'#products'.length) : undefined
  }
  /** What the agent of this session is told: '' in every chat that is not the one of an app. */
  function textFor (session, run = (fn) => fn()) {
    const at = appSlot(session)
    if (at === undefined) return ''
    const cut = at[0].lastIndexOf('#')
    if (cut === 0) return Object.hasOwn(ALONE, at[0].slice(1)) ? ALONE[at[0].slice(1)](at[1].name) : ''
    const [id, app] = [at[0].slice(0, cut), at[0].slice(cut + 1)]
    return run(() => { const t = service.byId(id); return t.ok ? [appText(t.db, app, at[1].name), recall(id, app)].filter(Boolean).join('\n\n') : '' }) || ''
  }

  const tool = (signer) => ({
    name: REPLY_TOOL,
    description: 'Answers a comment the user left on the screen of an app, after its changes are made. Only for the comments sent to this chat (« [c12] » in the message).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        comment: { type: 'string', description: 'The id of the comment, such as "c12".' },
        status: { type: 'string', enum: [...REPLIES], description: 'applied: the change is made, or waits for the person\'s approval; question: you need an answer first; declined: it cannot be done here.' },
        text: { type: 'string', description: 'One short sentence for the user, in their language: what changed, the question, or why not.' },
      },
      required: ['comment', 'status', 'text'],
    },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
      render: (args, v) => TEXT(v.ok === true ? 'Answered: ' + v.comment + ' (' + v.status + ')' : 'Not answered: ' + String(v.error) + ' (' + String(v.message) + ')'),
    },
    async execute (args, exec) { return answer(signer(exec)?.chat, isPlain(args) ? args : {}) },
  })

  return { read, act, answer, heard, textFor, productsDbFor, tool }
}
