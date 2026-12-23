// Where the arrangement of the Applications page is kept: `<DSH home>/kybernos/launcher/`, on this computer, the same in every browser that opens
// it. One writer at a time: a save says which revision it started from, and an older one is refused with the current page (the browser takes it).
// The last twenty arrangements are kept beside it, so what Kaby moves can be taken back.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { dshHomeSync } from './dsh-home.mjs'
import { COLS, PAGES_MAX, ROWS, WALLS, add, appsOn, cleanLayout, intoFolder, place, remove, resize, toDock } from './launcher-layout.mjs'

export const LAUNCHER_ROUTE = '/kybernos/launcher'
export const PHOTO_ROUTE = '/kybernos/launcher/photo'
export const PHOTO_MAX = 3 * 1024 * 1024
const UNDO = 20
const NAMES = 400

const namesOf = (v) => Object.fromEntries(Object.entries(v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {})
  .filter(([id, n]) => /^[A-Za-z0-9][\w:.-]{0,99}$/.test(id) && typeof n === 'string' && n.trim() !== '').slice(0, NAMES).map(([id, n]) => [id, n.trim().slice(0, 80)]))

export function openLauncher ({ dir = () => join(dshHomeSync(), 'kybernos', 'launcher'), now = Date.now } = {}) {
  const file = () => join(dir(), 'layout.json')
  const photo = () => join(dir(), 'wallpaper.jpg')
  const blank = () => ({ rev: 0, layout: null, names: {}, by: 'person', back: [] })
  const read = () => {
    let raw
    try { raw = readFileSync(file(), 'utf8') } catch (e) { if (e.code === 'ENOENT') return blank(); throw e }
    try {
      const v = JSON.parse(raw)
      const layout = v.layout === null ? null : cleanLayout(v.layout)
      if (v.v === 1 && Number.isInteger(v.rev) && (v.layout === null || layout !== null)) {
        return { rev: v.rev, layout, names: namesOf(v.names), by: v.by === 'kaby' ? 'kaby' : 'person', back: (Array.isArray(v.back) ? v.back : []).map((b) => (b === null ? null : cleanLayout(b))).slice(-UNDO) }
      }
    } catch (e) { /* put aside below */ }
    renameSync(file(), file() + '.damaged-' + now()) // never written over: the person can get it back
    return blank()
  }
  const write = (s) => {
    mkdirSync(dir(), { recursive: true, mode: 0o700 })
    const tmp = file() + '.tmp-' + randomBytes(4).toString('hex')
    writeFileSync(tmp, JSON.stringify({ v: 1, ...s }) + '\n', { mode: 0o600 })
    renameSync(tmp, file())
  }
  const shown = (s) => ({ rev: s.rev, layout: s.layout, by: s.by, undo: s.back.length > 0 })
  const next = (s, layout, by, names) => {
    const after = { rev: s.rev + 1, layout, names: names ?? s.names, by, back: [...s.back, s.layout].slice(-UNDO) }
    write(after)
    return after
  }
  return {
    get: () => ({ ok: true, ...shown(read()) }),
    /** The page as the person left it. `rev` is the revision they started from; another one is there: refused, and the current page is given. */
    save ({ rev, layout, names, quiet }) {
      const s = read()
      const clean = cleanLayout(layout)
      if (clean === null) return { status: 400, ok: false, error: 'bad_layout' }
      if (rev !== s.rev) return { status: 409, ok: false, error: 'changed_elsewhere', ...shown(s) }
      if (quiet !== true) return { ok: true, ...shown(next(s, clean, 'person', namesOf(names))) }
      // The page tells what it shows (first visit, an app that has just arrived, the names Kaby uses): not a change of the person's, so nothing to undo.
      const after = { ...s, layout: clean, names: namesOf(names) }
      if (JSON.stringify(after) === JSON.stringify(s)) return { ok: true, ...shown(s) }
      if (JSON.stringify(clean) !== JSON.stringify(s.layout)) after.rev++
      write(after)
      return { ok: true, ...shown(after) }
    },
    /** Kaby's change: `change(layout, names)` gives the new layout. Refused while the person never opened the page: nothing is known of their apps. */
    change (change) {
      const s = read()
      if (s.layout === null) return { ok: false, error: 'never_opened' }
      const r = change(s.layout, s.names)
      if (r.ok !== true) return r
      const clean = cleanLayout(r.layout)
      if (clean === null) return { ok: false, error: 'bad_layout' }
      if (JSON.stringify(clean) === JSON.stringify(s.layout)) return { ...r, changed: false }
      next(s, clean, 'kaby')
      return { ...r, changed: true }
    },
    /** One step back, whoever made the last change. */
    undo () {
      const s = read()
      if (s.back.length === 0) return { ok: false, error: 'nothing_to_undo', ...shown(s) }
      const after = { ...s, rev: s.rev + 1, layout: s.back.at(-1), back: s.back.slice(0, -1), by: 'person' }
      write(after)
      return { ok: true, ...shown(after) }
    },
    now: read,
    photo: () => { try { return readFileSync(photo()) } catch (e) { return null } },
    /** A JPEG the page has already made smaller; `null` takes it away. */
    setPhoto (data) {
      if (data === null) { rmSync(photo(), { force: true }); return { ok: true } }
      const bytes = typeof data === 'string' ? Buffer.from(data, 'base64') : Buffer.alloc(0)
      if (bytes.length < 100 || bytes.length > PHOTO_MAX || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return { status: 400, ok: false, error: 'bad_photo' }
      mkdirSync(dir(), { recursive: true, mode: 0o700 })
      writeFileSync(photo() + '.tmp', bytes, { mode: 0o600 })
      renameSync(photo() + '.tmp', photo())
      return { ok: true }
    },
  }
}

/** The answer of the route: GET the page, POST `{ op: 'save' | 'undo' | 'photo' }`. The checks of the caller (origin, signed session) come before. */
export function handleLauncher (launcher, method, body) {
  if (method === 'GET') return { status: 200, body: launcher.get() }
  if (method !== 'POST') return { status: 405, body: { ok: false, error: 'method' } }
  const op = body?.op
  const r = op === 'save' ? launcher.save(body) : op === 'undo' ? launcher.undo() : op === 'photo' ? launcher.setPhoto(body.data) : { status: 400, ok: false, error: 'bad_request' }
  const { status = 200, ...rest } = r
  return { status, body: rest }
}

const plain = (v) => String(v ?? '').normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()
const TEXT = (t) => [{ type: 'text', text: t }]

/** The screen in words: what stands where, for the model. */
export function describe (layout, names) {
  const nm = (id) => names[id] ?? id
  const line = (i) => `${i.k === 'folder' ? 'folder « ' + (i.name || 'Folder') + ' » [' + i.apps.map(nm).join(', ') + ']' : (i.k === 'widget' ? 'widget ' : '') + nm(i.id)}${i.s ? ' (' + i.s + ')' : ''} at row ${i.r + 1}, column ${i.c + 1}`
  const scr = layout.wide
  const on = appsOn(scr); const ws = new Set(scr.items.filter((i) => i.k === 'widget').map((i) => i.id))
  const off = Object.keys(names).filter((id) => !on.has(id) && !ws.has(id)).map(nm)
  return [`Grid: ${COLS.wide} columns, ${ROWS} rows a page.`, ...scr.pages.map((p, n) => `Page ${n + 1}${p.name ? ' « ' + p.name + ' »' : ''}: ${scr.items.filter((i) => i.p === n).sort((a, b) => a.r - b.r || a.c - b.c).map(line).join('; ') || 'empty'}.`),
    `Bar at the bottom: ${scr.dock.map(nm).join(', ') || 'empty'}.`, `Not on the page: ${off.join(', ') || 'nothing'}.`].join('\n')
}

/** Applies the moves in order. The first one that cannot be done stops everything: a page is never left half arranged. */
export function applyMoves (layout, names, moves) {
  if (!Array.isArray(moves) || moves.length === 0 || moves.length > 60) return { ok: false, error: 'Give between 1 and 60 moves.' }
  let scr = layout.wide; let { wall } = layout
  const cols = COLS.wide
  const folderOf = (name) => scr.items.find((i) => i.k === 'folder' && plain(i.name) === plain(name))
  for (const [n, m] of moves.entries()) {
    const no = (why) => ({ ok: false, error: `Move ${n + 1}: ${why} Nothing was changed.` })
    if (m?.do === 'wallpaper') { if (!WALLS.includes(m.name) || m.name === 'photo') return no('the wallpapers are plain, mountain, night and dawn.'); wall = m.name; continue }
    const id = Object.hasOwn(names, m?.what) ? m.what : Object.keys(names).find((k) => plain(names[k]) === plain(m?.what))
    const folder = id === undefined ? folderOf(m?.what) : undefined
    if (id === undefined && folder === undefined) return no(`no app, widget or folder is called « ${String(m?.what ?? '').slice(0, 60)} ».`)
    const widget = id !== undefined && id.startsWith('w:')
    const here = scr.items.find((i) => i.id === (folder?.id ?? id))
    if (m.do === 'remove') { scr = remove(leave(scr, id), folder?.id ?? id); continue }
    if (m.do === 'bar') {
      if (widget || folder) return no('only an app goes in the bar.')
      const to = toDock(leave(scr, id), cols, id); if (!to.dock.includes(id)) return no('the bar is full.'); scr = to; continue
    }
    if (m.do === 'folder') {
      if (widget || folder) return no('only an app goes in a folder.')
      const name = String(m.name ?? '').trim().slice(0, 40); if (name === '') return no('a folder needs a name.')
      const f = folderOf(name)
      if (f?.apps.includes(id)) continue
      const bare = remove(leave(scr, id), id)
      if (f) scr = intoFolder(bare, id, f.id)
      else scr = add(bare, cols, { id: 'f-' + randomBytes(5).toString('hex'), k: 'folder', s: m.size === 'S' ? 'S' : 'G', name, apps: [id] }, (m.page ?? 1) - 1)
      continue
    }
    if (m.do !== 'place') return no('« do » is place, remove, folder, bar or wallpaper.')
    const s = m.size ?? here?.s ?? (widget ? 'M' : undefined)
    if (m.size !== undefined && !(widget ? ['S', 'M', 'L'] : folder ? ['S', 'G'] : []).includes(m.size)) return no('a widget is S, M or L, a folder S or G, an app has no size.')
    const it = here ? { ...here, ...(s && { s }) } : { id, k: widget ? 'widget' : 'app', ...(widget && { s }) }
    const at = (v, max) => Number.isInteger(v) && v >= 1 && v <= max
    if (m.row === undefined && m.column === undefined && m.page === undefined) { scr = here ? resize(scr, cols, here.id, s) : add(leave(scr, id), cols, it); continue }
    if (!at(m.page ?? 1, PAGES_MAX) || !at(m.row ?? 1, ROWS) || !at(m.column ?? 1, cols)) return no(`pages go from 1 to ${PAGES_MAX}, rows from 1 to ${ROWS}, columns from 1 to ${cols}.`)
    scr = place(leave(scr, id), cols, it, (m.page ?? 1) - 1, (m.column ?? 1) - 1, (m.row ?? 1) - 1)
  }
  return { ok: true, layout: { ...layout, wide: scr, wall } }
}
/** Takes an app out of the folder that holds it, without giving it a place yet. */
function leave (scr, id) {
  const f = scr.items.find((i) => i.k === 'folder' && i.apps.includes(id))
  if (f === undefined) return scr
  const apps = f.apps.filter((a) => a !== id)
  return { ...scr, items: scr.items.map((i) => (i !== f ? i : apps.length > 0 ? { ...f, apps } : null)).filter(Boolean) }
}

export const ARRANGE = 'arrange_applications'
export function arrangeTool (launcher) {
  return {
    name: ARRANGE,
    description: 'Shows or arranges the person\'s Applications page (icons, folders, widgets, bar at the bottom), only when they ask for it. Call it first with action "show". Then "apply" with the moves, all at once. They can take it back on the page; "undo" does it too. Removing an icon never deletes the app.',
    parameters: {
      type: 'object', additionalProperties: false, required: ['action'],
      properties: {
        action: { type: 'string', enum: ['show', 'apply', 'undo'] },
        moves: {
          type: 'array', description: 'For "apply", in order. An item in the way moves to the nearest free cell.',
          items: {
            type: 'object', required: ['do'],
            properties: {
              do: { type: 'string', enum: ['place', 'remove', 'folder', 'bar', 'wallpaper'], description: 'folder: puts the app in the folder called `name`, made if needed.' },
              what: { type: 'string', description: 'The app, widget or folder, by the name "show" gives.' },
              page: { type: 'integer' }, row: { type: 'integer' }, column: { type: 'integer' },
              size: { type: 'string', enum: ['S', 'M', 'L', 'G'], description: 'Widget: S 2x2, M 4x2, L 4x4 cells. Folder: S one cell, G 2x2.' },
              name: { type: 'string', description: 'The folder, or the wallpaper: plain, mountain, night, dawn.' },
            },
          },
        },
      },
    },
    execute: async (args) => {
      try {
        if (args?.action === 'undo') { const r = launcher.undo(); return r.ok ? { ok: true, text: 'The last change of the Applications page is taken back.' } : { ok: false, error: r.error, text: 'There is nothing to take back.' } }
        if (args?.action === 'apply') {
          const r = launcher.change((layout, names) => applyMoves(layout, names, args.moves))
          if (!r.ok) return { ok: false, error: r.error, text: r.error === 'never_opened' ? 'The person has not opened the Applications page yet: ask them to open it once.' : 'Not done. ' + r.error }
          const s = launcher.now()
          return { ok: true, text: (r.changed ? 'Done. ' : 'Nothing to change. ') + (s.layout.phone === null ? '' : 'The phone has its own arrangement, left as it is. ') + '\n' + describe(s.layout, s.names) }
        }
        const s = launcher.now()
        return s.layout === null ? { ok: false, error: 'never_opened', text: 'The person has not opened the Applications page yet: ask them to open it once.' } : { ok: true, text: describe(s.layout, s.names) }
      } catch (e) { return { ok: false, error: 'failed', text: 'The Applications page could not be read.' } }
    },
    // without its schema the engine refuses the whole tool
    output: { schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] }, render: (args, value) => TEXT(typeof value?.text === 'string' ? value.text : 'Done.') },
  }
}
