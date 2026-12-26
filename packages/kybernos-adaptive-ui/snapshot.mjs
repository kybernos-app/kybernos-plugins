// The widgets a person keeps, read and calculated on this computer, as words ready to draw: what a screen that cannot read the Tables itself shows (the Mac panel
// today). It holds only what the widget shows, never the other rows, and it carries the time it was read.
import { compute, objectsOf, findDb, shown, sized } from './src/trade.js'
import { STYLES, faceOf } from './src/styles.js'
import { faceCss, faceHtml } from './face-html.js'
import { hostOK } from './record-host.mjs'
import { writeGuard } from './session-guard.mjs'

export const SEAM = Symbol.for('kybernos.widgets')
const LOCALE = 'fr-FR' // the cards speak French, like the rest of this module
const word = (v) => (v !== null && typeof v === 'object' ? String(v.fr ?? v.en ?? '') : String(v ?? ''))

/** One widget from what `compute` found. */
export function draw (view, data, at) {
  const head = { id: view.id, title: word(view.name), size: view.size, at, status: data.status }
  if (data.status !== 'ready') return head
  const { metrics, chart, list, samples, unknown, rows, broken, partial } = sized(data, view.size)
  // A phone draws nothing but faces: a widget nobody chose a style for goes there in the one that says most of it. The screens of the Mac keep it in full.
  // The same for a chosen style that no longer suits what the Tables hold: another face rather than an empty place.
  // No size: it is the finger that gives the phone's widget its size, so the face holds what the largest one shows.
  const style = STYLES[view.style]?.fits(data) ? view.style : ['curve', 'ranking', 'agenda', 'list', 'board', 'number'].find((s) => STYLES[s].fits(data))
  const face = faceOf(data, { style, title: view.name })
  return {
    ...head,
    // Rows that may have come with a theme are never passed off as the person's own figures.
    examples: samples === rows ? 'all' : samples + unknown > 0 ? 'some' : null,
    incomplete: broken > 0 || partial === true,
    ...(face && { face }),
    ...(face && view.style === style && { html: faceHtml(faceOf(data, { style, title: view.name, size: view.size }), view.size), foot: face.foot }),
    metrics: metrics.map((m) => ({ label: word(m.label), text: shown(m.field, m.value, LOCALE) })),
    ...(chart && { chart: { title: word(chart.title), show: view.chart.show[0], points: chart.points.map((p) => ({ label: word(p.label), value: p.value, text: shown(chart.field, p.value, LOCALE) })) } }),
    ...(list && { list: { title: word(list.title), head: list.columns.map((c) => word(c.label)), rows: list.rows.map((r) => list.columns.map((c) => shown(c, r[c.key], LOCALE))), total: list.total } })
  }
}

/** `read` is the host side of kybernos-db: `state()` and `records({ db, object })`, as its routes answer them. A table is read again only when its database changed. */
export function openSnapshot ({ list, read = () => globalThis[Symbol.for('kybernos.db')]?.read, now = Date.now }) {
  const tables = new Map()
  return () => {
    const views = list().filter((v) => v.kept)
    if (views.length === 0) { tables.clear(); return [] }
    const at = now()
    const used = new Set()
    let door
    let state
    try { door = read(); state = door.state() } catch (e) { return views.map((v) => draw(v, { status: 'unread' }, at)) }
    const widgets = views.map((view) => {
      try {
        const db = findDb(state, view.db, view.base)
        const records = {}
        for (const object of objectsOf(view, db)) {
          const key = db.id + '/' + object
          used.add(key)
          if (!db.fingerprint || tables.get(key)?.fingerprint !== db.fingerprint) {
            const answer = door.records({ db: db.id, object })
            if (answer?.ok !== true) throw Error('read')
            tables.set(key, answer)
          }
          records[object] = tables.get(key)
        }
        return draw(view, compute(view, state, records), at)
      } catch (e) { return draw(view, { status: 'unread' }, at) }
    })
    for (const key of tables.keys()) if (!used.has(key)) tables.delete(key)
    return widgets
  }
}

/** Publishes `{ version: 1, snapshot, css }` (the sheet of the `html` of a widget) for the other modules of this computer's host; answers what takes it off again. */
export function publishWidgets (list) {
  const seam = Object.freeze({ version: 1, snapshot: openSnapshot({ list }), css: faceCss })
  globalThis[SEAM] = seam
  return () => { if (globalThis[SEAM] === seam) delete globalThis[SEAM] }
}

export const FACES_ROUTE = '/kybernos-adaptive-ui/faces'
const escaped = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

/**
 * GET: the widgets of the Applications page (kybernos-plugin, launcher/), drawn and ready to place: the ones the person keeps and the ones their theme offers.
 * `?ids=a,b` reads only these. No size in the face: it takes the one of the cells it is given.
 */
export const facesHandler = ({ kept, offered, guard = writeGuard, open = openSnapshot }) => {
  let wanted = null
  const start = () => open({ list: () => [...kept().filter((v) => v.kept), ...offered().map((v) => ({ ...v, kept: true }))].filter((v) => wanted === null || wanted.includes(v.id)) })
  const everything = start()
  // the tables a snapshot remembers are those of whoever read them first: somebody with fewer rights gets one of their own
  const read = (req) => (globalThis[Symbol.for('kybernos.db')]?.rights?.closed(req) === true ? start() : everything)()
  return (req, res) => {
    const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)) }
    try {
      if (!hostOK(req)) return send(403, { ok: false, error: 'refused' })
      if (req.method !== 'GET') return send(405, { ok: false, error: 'method' })
      const refusal = guard(req)
      if (refusal !== null) return send(refusal.status, { ok: false, error: 'refused' })
      const ids = new URL(req.url, 'http://localhost').searchParams.get('ids')
      wanted = ids === null ? null : ids.split(',').slice(0, 200)
      const widgets = read(req).map(({ id, title, status, examples, incomplete, face }) => ({
        id, title, status, examples: examples ?? null, incomplete: incomplete === true,
        ...(face && { html: faceHtml(face).replace('%FOOT%', () => escaped(face.foot)) }),
      }))
      return send(200, { ok: true, css: faceCss, widgets })
    } catch (e) { return send(500, { ok: false, error: 'error' }) }
  }
}
