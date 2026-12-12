// kybernos-dashboards, host logic: the dashboards on disk, their revisions, and the agent's tool. No `ctx`, no DSH import:
// every effect is injected, so the whole thing runs in a test against a temp folder.
//
// A dashboard is a file in `<dsh home>/kybernos/dashboards/files/<id>.miniapp.json`, the shared creation format, so the
// Creations page, the chat card and the popup can open a copy of it too:
//
//   { "kind": "dashboard", "renderer": "dashboard", "title": "...",
//     "meta": { "version": 1, "rev": 7, "history": [ { "r": 7, "by": "agent", "at": "...", "what": "..." } ] },
//     "data": [ <dashboard> ] }
//
// Dashboards are global (not tied to a project), so they live in the plugin's own store. Which one opens first, and what is
// hidden or archived, is in `index.json` next to them. The agent never writes a path: it names a dashboard by its id.
import { createHash, randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { KIND, LIMITS, VERSION, describeCatalogue, inspectDashboard, shapeOf, slug, sourcesOf, validateDashboard } from './model.mjs'
import { PRESETS } from './presets.mjs'
import { overviewOf, rowLabel } from './template-presets.mjs'

export const EXT = '.miniapp.json'
export const TOOL = 'kybernos_dashboard'
export const KEEP = { revisions: 20, history: 30, files: 200 }
/** How many dashboards Kaby may have suggested and waiting at once: the person answers some before there are more. */
export const SUGGESTED_MAX = 8

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const hashOf = (s) => createHash('sha1').update(String(s)).digest('hex').slice(0, 16)
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** The file a dashboard lives in, around a validated dashboard. */
export function makeDoc (dashboard, meta) {
  return { kind: KIND, renderer: KIND, title: dashboard.name, meta, data: [dashboard] }
}
/** The dashboard inside a parsed file (accepts the `payload` wrapper the shared contract allows). */
export function dashboardOfDoc (doc) {
  if (!isObj(doc) || doc.kind !== KIND) return null
  const first = Array.isArray(doc.data) ? doc.data[0] : null
  if (!isObj(first)) return null
  return isObj(first.payload) ? first.payload : first
}

/**
 * Operations on a dashboard that was already validated: the agent changes one widget without rewriting the whole file.
 *   { op: 'add', widget, after? }   { op: 'update', id, set }   { op: 'remove', id }   { op: 'move', id, after? | to? }
 *   { op: 'meta', name?, desc? }
 * Returns { dashboard, errors }; the result is a raw dashboard that still goes through validateDashboard.
 */
export function applyOps (current, ops) {
  const errors = []
  const d = { name: current.name, desc: current.desc, widgets: current.widgets.map((w) => JSON.parse(JSON.stringify(w))) }
  const find = (id) => d.widgets.findIndex((w) => w.id === id)
  ops.forEach((op, k) => {
    const at = 'ops[' + k + ']'
    if (!isObj(op)) { errors.push(at + ': not an object'); return }
    if (op.op === 'meta') {
      if (typeof op.name === 'string' && op.name.trim() !== '') d.name = op.name
      if (typeof op.desc === 'string') d.desc = op.desc
    } else if (op.op === 'add') {
      if (!isObj(op.widget)) { errors.push(at + ': add needs a widget'); return }
      const w = JSON.parse(JSON.stringify(op.widget))
      const pos = typeof op.after === 'string' ? find(op.after) : -1
      if (pos >= 0) d.widgets.splice(pos + 1, 0, w); else d.widgets.push(w)
    } else if (op.op === 'update') {
      const i = find(String(op.id))
      if (i < 0) { errors.push(at + ': no widget "' + String(op.id) + '"'); return }
      if (!isObj(op.set)) { errors.push(at + ': update needs set'); return }
      const next = Object.assign({}, d.widgets[i])
      for (const key of Object.keys(op.set)) { if (key === 'id') continue; if (op.set[key] === null) delete next[key]; else next[key] = op.set[key] }
      d.widgets[i] = next
    } else if (op.op === 'remove') {
      const i = find(String(op.id))
      if (i < 0) { errors.push(at + ': no widget "' + String(op.id) + '"'); return }
      d.widgets.splice(i, 1)
    } else if (op.op === 'move') {
      const i = find(String(op.id))
      if (i < 0) { errors.push(at + ': no widget "' + String(op.id) + '"'); return }
      const [w] = d.widgets.splice(i, 1)
      const after = typeof op.after === 'string' ? find(op.after) : -1
      if (after >= 0) d.widgets.splice(after + 1, 0, w)
      else if (typeof op.to === 'number') d.widgets.splice(Math.max(0, Math.min(d.widgets.length, Math.round(op.to))), 0, w)
      else d.widgets.unshift(w)
    } else errors.push(at + ': unknown op "' + String(op.op).slice(0, 20) + '" (known: add, update, remove, move, meta)')
  })
  return { dashboard: d, errors }
}

/**
 * `presets(taken)` answers the presets the installed templates ship (see template-presets.mjs), asked at each use: a template can be installed while DSH runs. `taken`
 * are the ids of the built-in presets. A host with no such port has the built-in ones only.
 */
export function createHost ({ fs, home, now = () => Date.now(), log = () => {}, presets = () => [] }) {
  const root = join(home, 'kybernos', 'dashboards')
  const filesDir = join(root, 'files')
  const historyDir = (id) => join(root, 'history', hashOf(id))
  const indexFile = join(root, 'index.json')
  const fileOf = (id) => join(filesDir, id + EXT)

  async function exists (p) { try { await fs.stat(p); return true } catch { return false } }
  async function writeAtomic (path, text) {
    await fs.mkdir(join(path, '..'), { recursive: true })
    // A random name, not the clock: two writes in the same millisecond shared one temporary file and the second rename threw ENOENT (bug hunt 2026-12-09, data-04).
    const tmp = `${path}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
    try { await fs.writeFile(tmp, text, 'utf8'); await fs.rename(tmp, path) } catch (e) { try { await fs.rm(tmp, { force: true }) } catch { /* nothing to clean */ } throw e }
  }

  // ── the index: default, hidden, archived, suggested ────────────────────────
  // `suggested`: Kaby made it and it waits for the person's Add (it is not in « My dashboards », never the default, and the pane does not open on it).
  const flagsOf = (f) => {
    if (!isObj(f)) return { hidden: false, archived: false }
    const out = { hidden: f.hidden === true, archived: f.archived === true }
    if (f.suggested === true) { out.suggested = true; out.proof = typeof f.proof === 'string' ? f.proof.slice(0, 160) : '' }
    if (typeof f.preset === 'string' && ID_RE.test(f.preset)) out.preset = f.preset // the preset this dashboard was made from: the « Overview » row finds its copy by it
    return out
  }
  async function readIndex () {
    let raw = null
    try {
      raw = await fs.readFile(indexFile, 'utf8')
    } catch { return { version: 1, default: null, flags: {} } }
    try {
      const j = JSON.parse(raw)
      if (!isObj(j)) throw new Error('invalid-shape')
      const flags = {}
      if (isObj(j.flags)) for (const id of Object.keys(j.flags)) if (ID_RE.test(id) && isObj(j.flags[id])) flags[id] = flagsOf(j.flags[id])
      return { version: 1, default: typeof j.default === 'string' && ID_RE.test(j.default) ? j.default : null, flags }
    } catch {
      // Preserve a damaged index as a .corrupt backup before returning a safe empty state (lane-data-06).
      const backup = `${indexFile}.corrupt-${Date.now()}`
      try { await fs.writeFile(backup, raw, 'utf8') } catch { /* best effort */ }
      return { version: 1, default: null, flags: {} }
    }
  }
  async function writeIndex (idx) { await writeAtomic(indexFile, JSON.stringify(idx, null, 2)) }

  // ── reading ────────────────────────────────────────────────────────────────
  // A refusal carries a stable `code` beside its message: the page words the reason in the person's language from the code (list() → `unreadable`).
  async function readDoc (id) {
    if (typeof id !== 'string' || !ID_RE.test(id)) return { ok: false, code: 'unknown', message: 'Unknown dashboard.' }
    let text
    try {
      const st = await fs.stat(fileOf(id))
      if (st.size > LIMITS.doc) return { ok: false, code: 'too-large', message: 'The dashboard file is too large.' }
      text = await fs.readFile(fileOf(id), 'utf8')
    } catch { return { ok: false, code: 'unknown', message: 'Unknown dashboard.' } }
    let doc
    try { doc = JSON.parse(text) } catch { return { ok: false, code: 'invalid-json', message: 'The dashboard file is not valid JSON.' } }
    const raw = dashboardOfDoc(doc)
    if (raw === null) return { ok: false, code: 'not-dashboard', message: 'This file is not a dashboard (kind must be "dashboard").' }
    const v = validateDashboard(raw)
    const meta = isObj(doc.meta) ? doc.meta : {}
    return { ok: true, id, doc, dashboard: v.dashboard, errors: v.errors, rev: Number(meta.rev) || 0, history: Array.isArray(meta.history) ? meta.history : [] }
  }

  async function list () {
    let names = []
    try { names = (await fs.readdir(filesDir)).filter((n) => n.endsWith(EXT)).slice(0, KEEP.files) } catch { names = [] }
    const idx = await readIndex()
    const out = []
    // A file the host cannot read is reported, not dropped: a truncated dashboard used to vanish from the page without a word.
    const unreadable = []
    for (const n of names) {
      const id = n.slice(0, -EXT.length)
      if (!ID_RE.test(id)) continue
      const r = await readDoc(id)
      if (!r.ok) {
        // The file is listed in its folder, so « unknown » here means it could not be read (permissions, a read cut short), not that it does not exist.
        unreadable.push(r.code === 'unknown' ? { id, code: 'unreadable', message: 'The dashboard file cannot be read.' } : { id, code: r.code, message: r.message })
        continue
      }
      let mtimeMs = 0
      try { mtimeMs = (await fs.stat(fileOf(id))).mtimeMs } catch { /* keep 0 */ }
      const last = r.history.length ? r.history[r.history.length - 1] : null
      const f = idx.flags[id] || { hidden: false, archived: false }
      out.push({
        id, name: r.dashboard.name, desc: r.dashboard.desc, widgets: r.dashboard.widgets.length,
        sources: sourcesOf(r.dashboard).map((s) => s.provider), rev: r.rev, by: last ? last.by : 'user', updatedAt: mtimeMs,
        hidden: f.hidden, archived: f.archived, isDefault: idx.default === id, suggested: f.suggested === true, proof: f.suggested === true ? f.proof : '', preset: f.preset === undefined ? null : f.preset,
        shape: r.dashboard.widgets.map((w) => shapeOf(w)),
      })
    }
    out.sort((a, b) => b.updatedAt - a.updatedAt)
    unreadable.sort((a, b) => (a.id < b.id ? -1 : 1))
    return { dashboards: out, default: idx.default, unreadable }
  }

  // ── writing ────────────────────────────────────────────────────────────────
  async function snapshot (id, doc) {
    try {
      const dir = historyDir(id)
      await fs.mkdir(dir, { recursive: true })
      await fs.writeFile(join(dir, `${String(doc.meta.rev).padStart(6, '0')}.json`), JSON.stringify(doc), 'utf8')
      const files = (await fs.readdir(dir)).filter((f) => /^\d{6}\.json$/.test(f)).sort()
      for (const f of files.slice(0, Math.max(0, files.length - KEEP.revisions))) await fs.rm(join(dir, f), { force: true })
    } catch (e) { log(`history not kept: ${e && e.message}`) }
  }

  // Writes of one dashboard run one after the other (bug hunt 2026-12-09, data-04): save is a read-modify-write, and two overlapping saves (the page and the agent's
  // tool) both read revision N, both answered N+1 and one edit was lost. Chained, the second one reads the first one's revision (and its expectRev conflict path applies).
  const chains = new Map()
  function save (args) {
    const key = args !== null && typeof args === 'object' && typeof args.id === 'string' ? args.id : ''
    const prior = chains.get(key) || Promise.resolve()
    const run = prior.then(() => saveNow(args))
    const tail = run.catch(() => null)
    chains.set(key, tail)
    tail.then(() => { if (chains.get(key) === tail) chains.delete(key) })
    return run
  }

  /** Write a dashboard under an id. `by` is 'agent' | 'user' | 'preset'. A refused write changes nothing. */
  async function saveNow ({ id, raw, by, what, expectRev }) {
    if (typeof id !== 'string' || !ID_RE.test(id)) return { ok: false, message: 'Invalid dashboard id.' }
    const v = validateDashboard(raw)
    if (!v.ok) return { ok: false, message: 'The dashboard must be an object.', errors: v.errors }
    const prev = (await exists(fileOf(id))) ? await readDoc(id) : null
    const prevRev = prev !== null && prev.ok ? prev.rev : 0
    if (typeof expectRev === 'number' && prev !== null && prev.ok && expectRev !== prevRev) {
      return { ok: false, conflict: true, rev: prevRev, message: 'The dashboard changed while you were editing (revision ' + prevRev + '). Reload it first.' }
    }
    const history = prev !== null && prev.ok ? prev.history : []
    const rev = prevRev + 1
    const meta = { version: VERSION, rev, history: history.concat([{ r: rev, by: by === 'user' ? 'user' : (by === 'preset' ? 'preset' : 'agent'), at: new Date(now()).toISOString(), what: String(what || '').slice(0, 160) }]).slice(-KEEP.history) }
    const doc = makeDoc(v.dashboard, meta)
    const text = JSON.stringify(doc, null, 2)
    if (text.length > LIMITS.doc) return { ok: false, message: 'The dashboard is too large to save.' }
    // L2-08: a file that is there but cannot be read (cut short, not JSON) is about to be replaced: what it held is kept beside it, under a name list() does not
    // read, so a repair never costs the person the damaged original (no confirmation to ask for, nothing refused).
    let damagedCopy
    if (prev !== null && prev.ok !== true) {
      damagedCopy = id + EXT + '.damaged-' + now()
      try { await fs.copyFile(fileOf(id), join(filesDir, damagedCopy)) } catch (e) { damagedCopy = undefined; log(`damaged file not kept: ${e && e.message}`) }
    }
    await writeAtomic(fileOf(id), text)
    await snapshot(id, doc)
    return damagedCopy === undefined ? { ok: true, id, rev, dashboard: v.dashboard, errors: v.errors } : { ok: true, id, rev, dashboard: v.dashboard, errors: v.errors, damagedCopy }
  }

  /** A fresh id from a name: the slug, then -2, -3 ... until it is free. */
  async function freshId (name) {
    const base = slug(name, 'dashboard')
    let id = base
    for (let n = 2; (await exists(fileOf(id))) && n < 1000; n++) id = (base + '-' + n).slice(0, LIMITS.name + 4)
    return id
  }
  /** A display name nobody uses yet: "Usage and tokens", then "Usage and tokens 2", 3 ... (two cards must not read the same). */
  async function uniqueName (base) {
    const taken = new Set((await list()).dashboards.map((d) => d.name.toLowerCase()))
    let out = base
    for (let n = 2; taken.has(out.toLowerCase()) && n < 1000; n++) out = base + ' ' + n
    return out
  }
  /** `idBase` names the file when the display name should not (a preset keeps its own id: "usage-tokens", not "usage-and-tokens"). */
  async function create ({ name, raw, by, what, idBase }) {
    const wanted = (name !== undefined && name !== '' ? name : (isObj(raw) && typeof raw.name === 'string' && raw.name.trim() !== '' ? raw.name : 'Dashboard'))
    const shown = await uniqueName(String(wanted).trim().slice(0, LIMITS.title))
    const id = await freshId(idBase !== undefined ? idBase : shown)
    return save({ id, raw: Object.assign({}, raw, { name: shown }), by, what: what || 'Created' })
  }
  /** The built-in presets, then the installed templates' (each template preset carries `template: { id, name }`). */
  const allPresets = () => {
    let extra = []
    try { extra = presets(PRESETS.map((p) => p.id)) } catch (e) { extra = [] }
    return PRESETS.concat(Array.isArray(extra) ? extra : [])
  }
  const templateOnes = () => allPresets().filter((p) => p.template !== undefined)
  /** Remembers which preset a dashboard was made from (the small index, next to its flags). */
  async function rememberPreset (id, presetId) {
    try {
      const idx = await readIndex()
      const f = idx.flags[id] || { hidden: false, archived: false }
      f.preset = presetId
      idx.flags[id] = f
      await writeIndex(idx)
    } catch (e) { log(`preset origin not kept: ${e && e.message}`) }
  }
  const presetRaw = (p) => JSON.parse(JSON.stringify({ name: p.name, desc: p.desc, widgets: p.widgets, ...(Array.isArray(p.filters) ? { filters: p.filters } : {}), ...(p.sample === true ? { sample: true } : {}) }))
  /** A copy nobody changed (every revision is the preset's) follows the preset when it is improved: same id, same name, a new revision. One the person or the agent edited is theirs and stays as it is. */
  async function followPreset (id, p) {
    const r = await readDoc(id)
    if (!r.ok || !Array.isArray(r.history) || r.history.some((e) => e.by !== 'preset')) return
    const want = validateDashboard(presetRaw(p)).dashboard
    const strip = (d) => JSON.stringify({ desc: d.desc, widgets: d.widgets, filters: d.filters || [], sample: d.sample === true })
    if (strip(want) === strip(r.dashboard)) return
    await save({ id, raw: { ...presetRaw(p), name: r.dashboard.name }, by: 'preset', what: 'Updated from the preset "' + p.name + '"' })
  }
  async function fromPreset (presetId, name) {
    const p = allPresets().find((x) => x.id === presetId)
    if (p === undefined) return { ok: false, message: 'Unknown preset.' }
    const own = typeof name === 'string' && name.trim() !== ''
    const made = await create({ name: own ? name.trim() : p.name, idBase: own ? undefined : p.id, raw: presetRaw(p), by: 'preset', what: 'From the preset "' + p.name + '"' })
    if (made.ok) await rememberPreset(made.id, p.id)
    return made
  }
  /** Brings any unedited copy of a preset up to it (opening one is enough): the person may hold several copies, made from the page. Never throws. */
  async function followCopy (id) {
    try {
      const f = (await readIndex()).flags[id]
      const p = f && typeof f.preset === 'string' ? allPresets().find((x) => x.id === f.preset) : undefined
      if (p !== undefined) await followPreset(id, p)
    } catch (e) { log(`preset copy not refreshed: ${e && e.message}`) }
  }
  /** The person's live copy of a preset (not archived, its file still there): the id, or null. */
  async function copyOf (presetId) {
    const idx = await readIndex()
    for (const id of Object.keys(idx.flags).sort()) {
      const f = idx.flags[id]
      if (f.preset === presetId && f.archived !== true && f.suggested !== true && await exists(fileOf(id))) return id
    }
    return null
  }
  /** The « Overview » row, read-only: which dashboard it opens, in which words, and whether the person already has the copy. `null` when no installed template ships one. */
  async function overviewInfo () {
    const p = overviewOf(templateOnes())
    if (p === null) return null
    return { preset: p.id, name: p.name, label: rowLabel(p), template: p.template, dashboardId: await copyOf(p.id) }
  }
  const copyPending = new Map()
  /** The person's own copy of a preset, made the first time (and again if they archived theirs). One at a time per preset: two pages asking together make one copy. */
  function ensureCopy (presetId) {
    const key = String(presetId)
    if (copyPending.has(key)) return copyPending.get(key)
    const run = (async () => {
      if (allPresets().find((x) => x.id === key) === undefined) return { ok: false, code: 'unknown-preset', message: 'Unknown preset.' }
      const have = await copyOf(key)
      if (have !== null) {
        try { await followPreset(have, allPresets().find((x) => x.id === key)) } catch (e) { log(`preset copy not refreshed: ${e && e.message}`) }
        return { ok: true, id: have, created: false, preset: key }
      }
      const made = await fromPreset(key)
      return made.ok ? { ok: true, id: made.id, created: true, preset: key } : made
    })().finally(() => { copyPending.delete(key) })
    copyPending.set(key, run)
    return run
  }
  /** The copy the « Overview » row opens: the one of the installed template's overview preset. */
  async function ensureOverview () {
    const p = overviewOf(templateOnes())
    if (p === null) return { ok: false, code: 'no-overview', message: 'No installed template ships an overview dashboard.' }
    return ensureCopy(p.id)
  }
  async function clone (id) {
    const r = await readDoc(id)
    if (!r.ok) return r
    return create({ name: r.dashboard.name + ' copy', raw: r.dashboard, by: 'user', what: 'Cloned from "' + r.dashboard.name + '"' })
  }
  /** Hide, archive, make default. Archiving the default dashboard clears the default. `suggested: false` is Add (the only way a suggestion becomes one of the person's). */
  async function setFlags (id, patch) {
    if (typeof id !== 'string' || !ID_RE.test(id) || !(await exists(fileOf(id)))) return { ok: false, message: 'Unknown dashboard.' }
    const idx = await readIndex()
    const f = idx.flags[id] || { hidden: false, archived: false }
    if (f.suggested === true && patch.suggested !== false) return { ok: false, message: 'Add it first: it is only a suggestion.' }
    if (patch.suggested === false) { delete f.suggested; delete f.proof }
    if (typeof patch.hidden === 'boolean') f.hidden = patch.hidden
    if (typeof patch.archived === 'boolean') f.archived = patch.archived
    idx.flags[id] = f
    if (patch.default === true) idx.default = id
    if (patch.default === false && idx.default === id) idx.default = null
    if (f.archived && idx.default === id) idx.default = null
    await writeIndex(idx)
    return { ok: true, id, hidden: f.hidden, archived: f.archived, isDefault: idx.default === id }
  }

  /** How many suggestions wait, and a new dashboard turned into one (the tool calls this right after it wrote it). */
  async function suggestedCount () { const idx = await readIndex(); return Object.keys(idx.flags).filter((id) => idx.flags[id].suggested === true).length }
  async function markSuggested (id, proof) {
    if (typeof id !== 'string' || !ID_RE.test(id) || !(await exists(fileOf(id)))) return { ok: false, message: 'Unknown dashboard.' }
    const idx = await readIndex()
    idx.flags[id] = { hidden: false, archived: false, suggested: true, proof: typeof proof === 'string' ? proof.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 160) : '' }
    if (idx.default === id) idx.default = null
    await writeIndex(idx)
    return { ok: true, id }
  }
  /** Discard: removes a SUGGESTED dashboard (its file, its history, its flag). Anything the person owns is refused: a dashboard of theirs is archived, never deleted here. */
  async function discardSuggested (id) {
    if (typeof id !== 'string' || !ID_RE.test(id)) return { ok: false, message: 'Unknown dashboard.' }
    const idx = await readIndex()
    if (idx.flags[id] === undefined || idx.flags[id].suggested !== true) return { ok: false, message: 'Only a suggestion can be discarded.' }
    try { await fs.rm(fileOf(id), { force: true }) } catch (e) { return { ok: false, message: 'The file could not be removed.' } }
    try { await fs.rm(historyDir(id), { recursive: true, force: true }) } catch { /* the history of a removed suggestion is not worth an error */ }
    delete idx.flags[id]
    await writeIndex(idx)
    return { ok: true, id }
  }

  async function revisions (id) {
    try {
      const dir = historyDir(id)
      const files = (await fs.readdir(dir)).filter((f) => /^\d{6}\.json$/.test(f)).sort().reverse()
      const out = []
      for (const f of files) {
        try {
          const d = JSON.parse(await fs.readFile(join(dir, f), 'utf8'))
          const h = (d.meta.history || []).find((e) => e.r === d.meta.rev) || {}
          out.push({ r: d.meta.rev, by: h.by || 'agent', at: h.at || null, what: h.what || '' })
        } catch { /* a damaged snapshot is skipped */ }
      }
      return out
    } catch { return [] }
  }
  async function restore (id, rev) {
    const f = join(historyDir(id), `${String(Number(rev) | 0).padStart(6, '0')}.json`)
    let snap
    try { snap = JSON.parse(await fs.readFile(f, 'utf8')) } catch { return { ok: false, message: 'That revision is no longer available.' } }
    const raw = dashboardOfDoc(snap)
    if (raw === null) return { ok: false, message: 'That revision is damaged.' }
    return save({ id, raw, by: 'user', what: `Restored r${rev}` })
  }

  /** What the person changed since the agent last wrote this dashboard (the agent reads it back). */
  function userEditsSince (history) {
    let lastAgent = 0
    for (const e of history) if (e.by === 'agent') lastAgent = Math.max(lastAgent, e.r)
    return history.filter((e) => e.by === 'user' && e.r > lastAgent).map((e) => ({ r: e.r, at: e.at, what: e.what }))
  }

  // ── per-session state: which dashboard the pane shows ──────────────────────
  const current = new Map()
  let lastSession = null
  /** Point a chat's pane at a dashboard. `at` is the time of the AGENT's own write in that chat, and the pane opens by itself on a new one: so only
   *  `by === 'agent'` moves it. The person opening or editing a dashboard on the page (the Creations page, a reload of it) moves the pointer and leaves
   *  `at` alone, or the panel popped open in whatever chat was on screen each time (person, 2026-11-02). */
  function setCurrent (sessionId, id, name, by) {
    const before = current.get(sessionId)
    current.set(sessionId, { id, name, at: by === 'agent' ? now() : (before ? before.at : 0) })
    lastSession = sessionId
  }
  function getCurrent (sessionId, strict) {
    if (typeof sessionId === 'string' && current.has(sessionId)) return current.get(sessionId)
    if (strict === true) return null
    return lastSession !== null ? current.get(lastSession) || null : null
  }

  /**
   * Kaby's journal (kybernos-cloud kyby-journal.mjs writes it: one JSON line per answered request, one file per UTC day, kept 30 days), read back for the
   * `kaby.journal` source: the entries of the last `hours` (1..168), oldest first, at most 2000. Only the fields a dashboard shows; a missing folder is an empty list.
   */
  async function kabyJournal (hours) {
    const h = Math.min(168, Math.max(1, Math.round(Number(hours)) || 24))
    const dir = join(home, 'kybernos', 'kaby-journal')
    const since = now() - h * 3600000
    let names = []
    try { names = (await fs.readdir(dir)).filter((n) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n) && n.slice(0, 10) >= new Date(since - 86400000).toISOString().slice(0, 10)).sort() } catch { return [] }
    const out = []
    for (const n of names) {
      let text = ''
      try { text = await fs.readFile(join(dir, n), 'utf8') } catch { continue }
      for (const line of text.split('\n')) {
        if (line === '') continue
        let e
        try { e = JSON.parse(line) } catch { continue }
        if (e === null || typeof e !== 'object' || typeof e.at !== 'string') continue
        const t = Date.parse(e.at)
        if (!Number.isFinite(t) || t < since) continue
        out.push({ at: e.at, channel: typeof e.channel === 'string' ? e.channel.slice(0, 20) : 'other', body: typeof e.body === 'string' ? e.body.slice(0, 20) : '', asked: typeof e.asked === 'string' ? e.asked.slice(0, 120) : '', tools: e.tools !== null && typeof e.tools === 'object' ? e.tools : {}, refused: Number.isInteger(e.refused) ? e.refused : 0 })
      }
    }
    return out.slice(-2000)
  }

  /** Which chat is Kaby's own on this computer (kybernos-cloud's pointer file), without the `session-` prefix the activity journal leaves out; null when there is none. */
  async function kabySession () {
    try {
      const j = JSON.parse(await fs.readFile(join(home, 'kybernos-kyby.json'), 'utf8'))
      const id = j !== null && typeof j === 'object' && typeof j.sessionId === 'string' ? j.sessionId.replace(/^session-/, '') : ''
      return /^[A-Za-z0-9_-]{1,80}$/.test(id) ? id : null
    } catch { return null }
  }

  return { kabyJournal, kabySession, followCopy, root, filesDir, readDoc, list, save, create, fromPreset, ensureCopy, allPresets, overviewInfo, ensureOverview, clone, setFlags, suggestedCount, markSuggested, discardSuggested, readIndex, revisions, restore, userEditsSince, setCurrent, getCurrent }
}

// ── the agent's tool ───────────────────────────────────────────────────────────

const WIDGET_SHAPE = 'A dashboard is {name, desc, widgets:[...]}. A widget is {id?, type, title, w (1..12 columns), h (1..8 rows), source?:{provider, params?}, ...type fields}. '
  + 'The page is a 12-column grid; a card is 3x2, a chart 6x4 or 8x4, a calendar 8x5, a list 4x5, a carousel 12x3.'

export function toolOptions (host) {
  const c = describeCatalogue()
  return {
    name: TOOL,
    description:
      'Builds and edits the user\'s dashboards (the Dashboards page, and the "Dashboard" tab of the right sidebar, which opens by itself). '
      + 'A dashboard shows the user\'s own data: usage, automations, Agent Teams, skills, sessions, deliverables. It is data, never code. '
      + 'Call with `catalogue: true` to see the sources and widgets; with nothing to list the dashboards; with `id` alone to READ one back '
      + '(with the warnings found in it and what the user changed since your last write). '
      + 'Write a new one with `dashboard` (and no id), replace one with `id` + `dashboard`, change one widget with `id` + `ops`, or start from a preset with `preset`. '
      + 'Choose the widget that fits the data: a number -> card; a series over time -> chart columns/stacked/line/area; a ranking or a share -> chart bars/donut; dates -> calendar; '
      + 'rows with a state -> list; states to scan -> kanban; a few files or items to browse -> carousel; flow of steps -> flow; where a quantity goes -> sankey. '
      + 'Name fields exactly as the source\'s columns: the result lists every field that is not a column. Never invent a source: only the ones below exist.\n'
      + WIDGET_SHAPE + '\nSources (provider ids):\n' + c.providers + '\nWidget types:\n' + c.widgets,
    parameters: {
      id: { type: 'string', description: 'Dashboard id (a short lower-case word). Omit to create a new one from `dashboard` or `preset`.' },
      dashboard: { type: 'object', additionalProperties: true, description: 'The whole dashboard to write: {name, desc, widgets:[...]}.' },
      ops: { type: 'array', items: { type: 'object', additionalProperties: true }, description: 'Edits: {op:"add",widget,after?} | {op:"update",id,set:{...}} (null removes a key) | {op:"remove",id} | {op:"move",id,after?|to?} | {op:"meta",name?,desc?}.' },
      preset: { type: 'string', description: 'Create from a shipped preset: ' + PRESETS.map((p) => p.id).join(', ') + '.' },
      name: { type: 'string', description: 'Name for a new dashboard made from a preset.' },
      catalogue: { type: 'boolean', description: 'Return the sources (with their columns) and the widget types.' },
      note: { type: 'string', description: 'One line saying what changed (kept in the dashboard history).' },
      suggested: { type: 'boolean', description: 'true = PROPOSE this new dashboard instead of creating it: it waits for the person\'s Add on the Dashboards page (and is not opened beside the chat). Only with `dashboard` or `preset`, never with `id`.' },
      proof: { type: 'string', description: 'With `suggested`: what you saw that makes it useful, in one short sentence, no names or amounts (160 characters).' },
    },
    render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
    execute: async (raw, exec) => {
      const a = isObj(raw) ? raw : {}
      const sessionId = exec && exec.agent && typeof exec.agent.id === 'string' ? exec.agent.id : null
      if (sessionId === null) return { ok: false, message: 'Cannot identify the current session.' }
      return lossless(await runTool(host, sessionId, a))
    },
  }
}

/**
 * What the engine accepts from a tool is JSON that survives a round trip: a key set to `undefined` (a listing with nothing to say has no `message`, a widget may have no
 * `title`) made the call end with « tool returned invalid output: value is not lossless JSON ». Dropping those keys changes nothing a reader sees.
 */
export const lossless = (value) => JSON.parse(JSON.stringify(value))

const brief = (r) => ({ id: r.id, name: r.dashboard.name, rev: r.rev, widgets: r.dashboard.widgets.map((w) => ({ id: w.id, type: w.type, title: w.title, w: w.w, h: w.h, source: w.source ? w.source.provider : null })) })

export async function runTool (host, sessionId, a) {
  if (a.catalogue === true) {
    const c = describeCatalogue()
    return { ok: true, providers: c.providers, widgets: c.widgets, presets: host.allPresets().map((p) => ({ id: p.id, name: p.name, desc: p.desc })) }
  }
  const wantsSuggestion = a.suggested === true && !(typeof a.id === 'string' && a.id.trim() !== '')
  if (wantsSuggestion && await host.suggestedCount() >= SUGGESTED_MAX) return { ok: false, message: 'Eight suggestions already wait: the person has to answer some first.' }
  const finish = async (saved, verbOk) => {
    if (!saved.ok) return { ok: false, message: saved.message, conflict: saved.conflict === true, errors: saved.errors }
    if (wantsSuggestion) {
      // Suggested: flagged right away, and the pane is NOT pointed at it: nothing opens beside the chat for something the person did not ask for.
      await host.markSuggested(saved.id, a.proof)
      return { ok: true, id: saved.id, name: saved.dashboard.name, suggested: true, widgets: saved.dashboard.widgets.map((w) => ({ id: w.id, type: w.type, title: w.title })), dropped: saved.errors.slice(0, 15),
        message: 'Suggested: “' + saved.dashboard.name + '” waits for the person\'s Add on the Dashboards page. It is not opened for them.' }
    }
    host.setCurrent(sessionId, saved.id, saved.dashboard.name, 'agent')
    const warnings = inspectDashboard(saved.dashboard)
    return {
      ok: true, id: saved.id, name: saved.dashboard.name, rev: saved.rev, widgets: saved.dashboard.widgets.map((w) => ({ id: w.id, type: w.type, title: w.title })),
      dropped: saved.errors.slice(0, 15), warnings: warnings.slice(0, 12),
      message: verbOk + ' The user sees it on the Dashboards page and in the "Dashboard" tab on the right.'
        + (saved.errors.length ? ' ' + saved.errors.length + ' thing(s) were ignored (see dropped).' : '')
        + (warnings.length ? ' ' + warnings.length + ' warning(s): fix them and call again.' : ' No warning.'),
    }
  }
  const note = typeof a.note === 'string' ? a.note : ''
  const hasId = typeof a.id === 'string' && a.id.trim() !== ''
  const id = hasId ? slug(a.id) : null

  if (typeof a.preset === 'string' && a.preset !== '') {
    return finish(await host.fromPreset(a.preset, a.name), 'Created from the preset.')
  }
  if (!hasId) {
    if (isObj(a.dashboard)) return finish(await host.create({ name: typeof a.name === 'string' ? a.name : undefined, raw: a.dashboard, by: 'agent', what: note || 'Created' }), 'Created.')
    const l = await host.list()
    const cur = host.getCurrent(sessionId, true)
    // Say it to the agent too: writing one of these ids replaces the damaged file, so it should tell the person first.
    const damaged = l.unreadable.length > 0 ? l.unreadable.map((u) => ({ id: u.id, message: u.message })) : undefined
    const notes = []
    if (l.dashboards.length === 0) notes.push('No dashboard yet: write one with `dashboard`, or use a `preset`.')
    if (damaged !== undefined) notes.push(damaged.length + ' dashboard file(s) cannot be read (see `unreadable`): tell the person before writing over one of those ids.')
    return {
      ok: true, dashboards: l.dashboards.filter((d) => !d.archived).map((d) => Object.assign({ id: d.id, name: d.name, widgets: d.widgets, rev: d.rev }, d.suggested ? { suggested: true } : {})), current: cur ? cur.id : null,
      message: notes.length > 0 ? notes.join(' ') : undefined, unreadable: damaged,
    }
  }
  const r = await host.readDoc(id)
  if (isObj(a.dashboard)) {
    return finish(await host.save({ id, raw: a.dashboard, by: 'agent', what: note || (r.ok ? 'Rewritten' : 'Created') }), r.ok ? 'Replaced.' : 'Created.')
  }
  if (!r.ok) return { ok: false, message: 'There is no dashboard "' + id + '". Write one with `dashboard`.' }
  if (Array.isArray(a.ops) && a.ops.length > 0) {
    const o = applyOps(r.dashboard, a.ops.slice(0, 40))
    const saved = await host.save({ id, raw: o.dashboard, by: 'agent', what: note || ('Edited: ' + a.ops.slice(0, 3).map((x) => (isObj(x) ? x.op : '?')).join(', ')) })
    if (saved.ok) saved.errors = o.errors.concat(saved.errors)
    return finish(saved, 'Saved.')
  }
  host.setCurrent(sessionId, id, r.dashboard.name, 'agent')
  return {
    ok: true, read: true, ...brief(r), dashboard: r.dashboard, warnings: inspectDashboard(r.dashboard), dropped: r.errors.slice(0, 15),
    changes_by_user: host.userEditsSince(r.history),
  }
}

