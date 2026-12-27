// What of an app is published, kept apart from its records: `site.json` holds, for each database, the site (its name, its colour, the fields hidden from visitors), the COPY of each record that is
// shown (what a person changes afterwards stays at home until they publish again), what waits for its hour, and when the files were last prepared for Kaby.
//
// Two places, never mixed up. « On this computer » is a trial: the pages are drawn here, for the person who is signed in, and nobody else reaches them. « Online » is Kaby putting the folder of
// files made by `export` at an address, with the tool that already exists (`site_publish`), after the person's own approval: this file sends nothing anywhere.
//
//   read({ db })                              the site, and the state of every record it can show: off, sched, live or changed
//   act({ db, op, ... }, sign)                publish { object, id? }, schedule { id, at }, unschedule { id }, unpublish { object, id? }, site { name, line, color, lang }, field { object, field }, export
//   view({ db, path } | { db, object, id, edit? })   one page, whole: as visitors would see it, or a record as it is now
//   visit({ db, form, answers } | { db, book } | { db, slots, date } | { db, cart } | { db, cart, order })   what a visitor of the trial does
//   tick()                                    what was planned for this hour goes live, in every database whose site was read once

import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { changeRow, createRow, freeSlots, nowHere } from '../modules/appointments.mjs'
import { minutesOf, timeOf } from '../modules/hours.mjs'
import { isSample } from '../modules/rule-check.mjs'
import { seatsLeft } from '../modules/meet-rows.mjs'
import { PRODUCT } from '../modules/stock.mjs'
import { choicesOf, feeOf, leftOf, order, priceOf, quote, shopCopy } from './shop.mjs'
import { COLORS, WEB, pathOf, siteOf, slugOf } from './site.mjs'
import { EDIT, VISIT } from './bridge.mjs'

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const no = (error, message) => ({ ok: false, error, message })
const text = (v, max) => (typeof v === 'string' ? v.replace(/\u0000/g, '').trim().slice(0, max) : '')
const AT = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/
const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/
/** The most bytes of pictures one page carries when it is drawn here. */
const PICTURES = 6 * 1024 * 1024
/** What the host of static pages takes (docs/dev/site-publish-contract.md). */
export const FILES_MAX = 50
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }

const liveOf = (object) => WEB[object].live ?? 'live'
/** What an event asks somebody who registers: a name and an address for the ticket, then its own questions, one per line (a star at the end: an answer is needed). */
const askedAt = (text0, lang) => [
  { title: lang === 'en' ? 'Your name' : 'Ton nom', kind: 'short', must: true, choices: [], answer: '' },
  { title: lang === 'en' ? 'Your e-mail' : 'Ton e-mail', kind: 'email', must: true, choices: [], answer: '' },
  ...String(text0 ?? '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 20).map((l) => ({ title: l.replace(/\s*\*$/, ''), kind: 'short', must: l.endsWith('*'), choices: [], answer: '' })),
]

export function makeSite ({ service, owner = service, file, folder, now = () => nowHere(), stamp = Date.now }) {
  let kept = null
  const all = () => { if (kept === null) { try { const raw = JSON.parse(readFileSync(file, 'utf8')); kept = plain(raw?.dbs) ? raw.dbs : {} } catch (e) { kept = {} } } return kept }
  const mine = (id) => { const s = all()[id]; return { site: { name: '', line: '', color: 'blue', lang: 'fr', fields: {}, ...s?.site }, shown: { ...s?.shown }, sched: { ...s?.sched }, sent: s?.sent ?? null } }
  const save = (id, next) => {
    const dbs = { ...all(), [id]: next }
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    const tmp = file + '.' + randomUUID().slice(0, 8) + '.tmp'
    writeFileSync(tmp, JSON.stringify({ version: 1, dbs }), { mode: 0o600 })
    renameSync(tmp, file)
    kept = dbs
  }
  const open = (q, from = service) => {
    const t = from.byId(typeof q?.db === 'string' ? q.db : '')
    if (!t.ok) return { err: no(t.code, t.message) }
    const shape = (db) => { const objects = db.objects(); return { id: q.db, db, has: (k) => objects.some((o) => o.key === k && (WEB[k]?.with === undefined || o.fields.some((f) => f.key === WEB[k].with))), field: (k, f) => objects.find((o) => o.key === k)?.fields.find((x) => x.key === f) } }
    const own = shape(t.db)
    // what is published is the whole record, also when somebody who does not see all of it publishes it
    return { ...own, whole: t.db.limited === true ? shape(owner.byId(q.db).db) : own }
  }
  const nameOf = (m, id) => m.site.name || service.list().find((d) => d.id === id)?.name || 'Site'
  const live = (t, object, id) => { const r = t.has(object) && typeof id === 'string' ? t.db.get(object, id) : null; return r !== null && r.deleted === null ? r : null }

  const questionsOf = (t, id) => (t.has('form_question') ? t.db.list('form_question') : []).filter((q) => q.values.form === id)
    .sort((a, b) => (a.values.order ?? 1e9) - (b.values.order ?? 1e9) || String(a.created.at).localeCompare(String(b.created.at)))
    .map(({ values: v }) => ({ title: v.title, kind: v.kind || 'short', must: v.must === true, choices: String(v.choices ?? '').split('\n').map((c) => c.trim()).filter(Boolean).slice(0, 50), answer: v.answer ?? '' }))
  /** What a visitor may be shown of a record, now. A field that became personal is out, whatever the list says. */
  const copyOf = (t, object, rec) => ({
    ...Object.fromEntries(WEB[object].fields.filter((k) => t.field(object, k)?.protection === 'normal').map((k) => [k, rec.values[k] ?? null])),
    ...(object === 'form' ? { questions: questionsOf(t, rec.id) } : {}),
    ...(object === 'event' ? { questions: askedAt(rec.values.questions, mine(t.id).site.lang) } : {}),
    ...(object === PRODUCT ? shopCopy(t, rec) : {}),
  })
  const offered = (object, rec) => { return [WEB[object].whole, WEB[object].also].every((x) => x === undefined || rec.values[x[0]] === x[1]) }
  const stateOf = (t, m, object, rec) => {
    if (m.shown[rec.id] !== undefined) return JSON.stringify(m.shown[rec.id].values) === JSON.stringify(copyOf(t.whole, object, t.whole.db.get(object, rec.id))) ? 'live' : 'changed'
    return m.sched[rec.id] !== undefined ? 'sched' : 'off'
  }
  /** The address of a record: kept once it is published, so that a link somebody has keeps working when the title changes. */
  const pathAt = (m, object, id) => (object === 'site_page' ? m.shown[id].slug : '/' + WEB[object].route + (WEB[object].whole && object !== PRODUCT ? '' : '/' + m.shown[id].slug))
  const slugFor = (m, object, rec) => {
    if (object === 'site_page') return pathOf(rec.values.path, rec.values.title)
    if (m.shown[rec.id]?.slug) return m.shown[rec.id].slug
    const taken = new Set(Object.entries(m.shown).filter(([id, x]) => x.object === object && id !== rec.id).map(([, x]) => x.slug))
    const base = slugOf(rec.values.title)
    if (object === PRODUCT) taken.add('panier') // the address of the cart
    for (let i = 1; ; i++) { const s = i === 1 ? base : base + '-' + i; if (!taken.has(s)) return s }
  }
  const put = (t, m, object, rec, values = copyOf(t.whole, object, t.whole.db.get(object, rec.id))) => { m.shown[rec.id] = { object, slug: slugFor(m, object, { ...rec, values: { ...rec.values, ...values } }), at: stamp(), values }; delete m.sched[rec.id] }
  const RESERVED = new Set(['/rdv', '/equipe', '/blog', '/f', '/boutique', '/evenements'])
  /** Why a page cannot take the address it asks for. */
  const clash = (m, object, rec) => {
    if (object !== 'site_page') return null
    const at = slugFor(m, object, rec)
    if (RESERVED.has(at) || /^\/(blog|f|boutique|evenements)\//.test(at)) return no('address', 'the address ' + at + ' belongs to another module: choose another one')
    return Object.entries(m.shown).some(([id, x]) => id !== rec.id && x.object === 'site_page' && x.slug === at) ? no('address', 'another page is already at ' + at) : null
  }
  /** Why a record cannot be shown, or null. */
  const refusal = (t, m, object, rec) => clash(m, object, rec) ?? (object === 'form' && questionsOf(t, rec.id).length === 0 ? no('no_question', 'a form needs a question before it is published') : null)
  /** The status of the record follows; its refusal (a right, a business rule) stops the gesture. */
  const mark = (t, object, rec, status, sign, by) => (WEB[object].whole || rec.values.status === status ? { ok: true } : changeRow(t.db, object, rec.id, { status }, by, sign))
  const refused = (r) => ({ ok: false, error: r.code ?? 'failed', message: r.message, ...(r.rule === undefined ? {} : { rule: r.rule }) })

  /**
   * The site of one database, brought up to date: what was planned for this hour goes live, and the register follows the status of the records, whoever wrote it. An article Kaby sets to
   * « Scheduled » waits for its date at 8:00; a page put back to draft, a form closed, an employee who left or a record deleted are taken off.
   */
  const due = (id) => {
    const m = mine(id), was = JSON.stringify(m), t = open({ db: id }, owner)
    if (t.err) return m
    const n = now(), at = n.date + 'T' + timeOf(n.minutes)
    for (const object of Object.keys(WEB).filter(t.has)) {
      const rows = new Map(t.db.list(object).map((r) => [r.id, r]))
      for (const [rid, x] of [...Object.entries(m.shown), ...Object.entries(m.sched)]) if (x.object === object && !rows.has(rid)) { delete m.shown[rid]; delete m.sched[rid] }
      if (WEB[object].whole) { for (const [rid, r] of rows) if (m.shown[rid] && !offered(object, r)) delete m.shown[rid]; continue }
      for (const [rid, rec] of rows) {
        const status = rec.values.status
        if (object === 'blog_post' && status === 'sched') {
          if (!m.sched[rid] && rec.values.date) m.sched[rid] = { object, at: rec.values.date + 'T08:00', values: copyOf(t, object, rec) }
          const x = m.sched[rid]
          if (!x || x.at > at) continue
          delete m.sched[rid]
          if (mark(t, object, rec, 'live', undefined, 'person').ok) put(t, m, object, rec, x.values); else mark(t, object, rec, 'review', undefined, 'person')
          continue
        }
        delete m.sched[rid]
        if (status !== liveOf(object)) { if (!WEB[object].stays?.includes(status)) delete m.shown[rid] } else if (!m.shown[rid] && refusal(t, m, object, rec) === null) put(t, m, object, rec)
      }
    }
    if (JSON.stringify(m) !== was || all()[id] === undefined) save(id, m)
    return m
  }

  const pictureHere = (t) => {
    let left = PICTURES
    return (object, id, k, value) => {
      const f = Array.isArray(value) ? value.find((x) => EXT[x?.type]) : undefined
      const bytes = f === undefined ? null : t.db.blobs.get(f.hash)
      if (bytes === null || bytes.length > left) return ''
      left -= bytes.length
      return `data:${f.type};base64,${Buffer.from(bytes).toString('base64')}`
    }
  }
  const listOf = (m) => Object.entries(m.shown).map(([id, x]) => ({ id, ...x }))
  /** What the pages of the shop ask: the price of the day and what is left. The stock is read once a page, when a product asks. */
  const shopNow = (id) => { let left; const { date } = now(); return { price: (v, variant) => priceOf(v, variant, date), left: (product, variant) => (left ??= leftOf(owner.byId(id).db, date))(product, variant) } }
  /** What an event page asks, read when it is drawn: the seats that are left, and whether the registration is open (a page not published yet is drawn as it will be). */
  const doorNow = (id) => { const at = (rid) => { const { db } = owner.byId(id); const e = db.get('event', rid); return e === null || e.deleted !== null ? null : { db, e } }; return { left: (rid) => { const x = at(rid); return x === null ? null : seatsLeft(x.db, x.e) }, open: (rid) => { const x = at(rid); return x === null || x.e.values.status === 'open' } } }
  const siteNow = (id, m, picture, shown = listOf(m), still = false) => siteOf({ site: { ...m.site, name: nameOf(m, id) }, shown, picture, still, shop: shopNow(id), door: doorNow(id) })
  const EMPTY = { fr: { boutique: 'Boutique', evenements: 'Évènements', 'rendez-vous': 'Rendez-vous', equipe: 'Équipe', blog: 'Blog', formulaire: 'Formulaires' }, en: { boutique: 'Online shop', evenements: 'Events', 'rendez-vous': 'Appointments', equipe: 'People', blog: 'Blog', formulaire: 'Forms' } }

  /** The files of the site, for a host that only serves files: what needs a computer to answer is left out, and said. */
  const filesOf = (t, id, m) => {
    const files = new Map()
    const picture = (object, rid, k, value) => {
      const f = Array.isArray(value) ? value.find((x) => EXT[x?.type]) : undefined
      const bytes = f === undefined ? null : t.db.blobs.get(f.hash)
      if (bytes === null) return ''
      const name = 'img-' + f.hash.slice(0, 16) + '.' + EXT[f.type]
      files.set(name, Buffer.from(bytes))
      return name
    }
    // a sample is seen on this computer, never online
    const shown = listOf(m).filter((x) => !isSample(t.db.get(x.object, x.id)?.created.by))
    const left = shown.filter((x) => WEB[x.object].needs)
    const s = siteNow(id, m, picture, shown.filter((x) => !WEB[x.object].needs), true)
    const nameAt = (p) => (p === '/' ? 'index.html' : p.slice(1).replace(/\//g, '-') + '.html')
    const known = new Set(s.paths)
    for (const p of s.paths) files.set(nameAt(p), Buffer.from(s.page(p).replace(/href="(\/[^"#?]*)([^"]*)"/g, (all0, a, more) => (known.has(a) ? `href="${nameAt(a)}${more}"` : all0))))
    return { files, pages: s.paths, left: [...new Set(left.map((x) => x.object))] }
  }

  const OPS = {
    publish (t, m, b, sign) {
      if (b.id === undefined) {
        if (!WEB[b.object].whole) return no('invalid', 'say which record to publish')
        if (t.db.limited === true) return no('forbidden', 'only an administrator publishes a whole table')
        const l = t.db.list(b.object).filter((r) => offered(b.object, r))
        if (l.length === 0) return no('empty', 'there is nothing to publish yet')
        const kept = new Set(l.map((r) => r.id)) // a record that stays keeps its address
        for (const [id, x] of Object.entries(m.shown)) if (x.object === b.object && !kept.has(id)) delete m.shown[id]
        for (const r of l) put(t, m, b.object, r)
        return null
      }
      const rec = live(t, b.object, b.id)
      if (rec === null || WEB[b.object].whole) return no('missing', 'no such record to publish')
      const bad = refusal(t.whole, m, b.object, rec)
      if (bad !== null) return bad
      const r = mark(t, b.object, rec, liveOf(b.object), sign, 'person')
      if (!r.ok) return refused(r)
      put(t, m, b.object, live(t, b.object, b.id))
      return null
    },
    unpublish (t, m, b, sign) {
      if (b.id === undefined && WEB[b.object].whole) {
        if (t.db.limited === true) return no('forbidden', 'only an administrator takes a whole table off')
        for (const [id, x] of Object.entries(m.shown)) if (x.object === b.object) delete m.shown[id]
        return null
      }
      const rec = live(t, b.object, b.id)
      if (rec !== null) { const r = mark(t, b.object, rec, b.object === 'form' ? 'closed' : 'draft', sign, 'person'); if (!r.ok) return refused(r) }
      delete m.shown[b.id]; delete m.sched[b.id]
      return null
    },
    schedule (t, m, b, sign) {
      const rec = live(t, 'blog_post', b.id)
      if (rec === null) return no('missing', 'only an article is planned')
      const n = now()
      if (!AT.test(String(b.at)) || Number.isNaN(Date.parse(b.at)) || b.at <= n.date + 'T' + timeOf(n.minutes)) return no('time', 'choose a day and an hour to come')
      const r = changeRow(t.db, 'blog_post', rec.id, { status: 'sched', date: b.at.slice(0, 10) }, 'person', sign)
      if (!r.ok) return refused(r)
      m.sched[rec.id] = { object: 'blog_post', at: b.at, values: copyOf(t.whole, 'blog_post', live(t.whole, 'blog_post', rec.id)) }
      return null
    },
    unschedule (t, m, b, sign) {
      const rec = live(t, 'blog_post', b.id)
      if (rec !== null) { const r = mark(t, 'blog_post', rec, m.shown[b.id] ? 'live' : 'draft', sign, 'person'); if (!r.ok) return refused(r) }
      delete m.sched[b.id]
      return null
    },
    site (t, m, b) {
      if (t.db.limited === true) return no('forbidden', 'only an administrator changes the site')
      m.site = { ...m.site, ...(b.name === undefined ? {} : { name: text(b.name, 80) }), ...(b.line === undefined ? {} : { line: text(b.line, 200) }), ...(Object.hasOwn(COLORS, String(b.color)) ? { color: b.color } : {}), ...(['fr', 'en'].includes(b.lang) ? { lang: b.lang } : {}) }
      return null
    },
    /** A public field hidden, or shown again. */
    field (t, m, b) {
      if (t.db.limited === true) return no('forbidden', 'only an administrator changes the site')
      if (!WEB[b.object].may?.includes(b.field)) return no('invalid', 'this field cannot be hidden')
      const l = m.site.fields[b.object] ?? []
      m.site = { ...m.site, fields: { ...m.site.fields, [b.object]: l.includes(b.field) ? l.filter((k) => k !== b.field) : [...l, b.field] } }
      return null
    },
    export (t, m, b) {
      if (t.db.limited === true) return no('forbidden', 'only an administrator prepares the site')
      const { files, pages, left } = filesOf(t.whole, t.id, m)
      if (pages.length === 0) return no('empty', left.length > 0 ? 'only pages that need an answer are published: they cannot be put online yet' : 'nothing is published yet')
      if (files.size > FILES_MAX) return no('too-many', files.size + ' files: the host takes ' + FILES_MAX + ' at most')
      const dir = join(folder, 'site-' + t.id.toLowerCase())
      rmSync(dir, { recursive: true, force: true })
      mkdirSync(dir, { recursive: true, mode: 0o700 })
      for (const [name, bytes] of files) writeFileSync(join(dir, name), bytes, { mode: 0o600 })
      m.sent = { at: stamp() }
      return { ok: true, dir, slug: slugOf(nameOf(m, t.id)).slice(0, 32), pages, left }
    },
  }

  const read = (q) => {
    const t = open(q)
    if (t.err) return t.err
    const m = due(t.id)
    const s = siteNow(t.id, m)
    const records = {}
    for (const object of Object.keys(WEB).filter(t.has)) {
      for (const rec of t.db.list(object)) {
        const state = stateOf(t, m, object, rec)
        if (state !== 'off') records[rec.id] = { object, state, ...(m.sched[rec.id] ? { on: m.sched[rec.id].at } : {}), ...(m.shown[rec.id] ? { at: m.shown[rec.id].at, path: pathAt(m, object, rec.id) } : {}) }
        else if (WEB[object].whole ? offered(object, rec) : rec.values.status === liveOf(object)) records[rec.id] = { object, state, ...(WEB[object].whole ? {} : { why: refusal(t.whole, m, object, rec)?.error }) }
      }
    }
    return { ok: true, site: { ...m.site, name: nameOf(m, t.id) }, has: Object.keys(WEB).filter(t.has), records, paths: s.paths, sent: m.sent }
  }
  const act = (b, sign) => {
    const t = open(b)
    if (t.err) return t.err
    if (['publish', 'unpublish', 'schedule', 'unschedule'].includes(b.op) && t.db.limited === true && t.db.may('update', b.object ?? 'blog_post', b.id, {}) !== 'allow') return no('forbidden', 'your rights do not allow it')
    if (t.db.published === true) return no('published', 'this app lives on a cloud computer: publish from there')
    if (!Object.hasOwn(OPS, String(b.op))) return no('invalid', 'unknown gesture')
    if (['publish', 'unpublish', 'field'].includes(b.op) && (!Object.hasOwn(WEB, String(b.object)) || !t.has(b.object))) return no('unknown_object', 'this table has no page')
    const m = due(t.id)
    const r = OPS[b.op](t, m, b, sign)
    if (r !== null && r.ok !== true) return r
    save(t.id, m)
    return { ...read(b), ...(r ?? {}) }
  }

  /** `{ ok, html }`: the page is served in a frame without origin (routes.mjs), so its scripts reach nothing. */
  const view = (q) => {
    const t = open(q)
    if (t.err) return t.err
    const m = due(t.id)
    const s = siteNow(t.id, m, pictureHere(t.whole))
    if (q.object === undefined) { const p = String(q.path ?? '/'); return { ok: true, html: (s.page(p, VISIT) ?? s.lost().replace('</body>', () => VISIT + '</body>')) } }
    const rec = ['site_page', 'blog_post', 'form', 'event'].includes(q.object) ? live(t, q.object, q.id) : null
    if (rec === null) return no('missing', 'no such page')
    const tongue = m.site.lang === 'en' ? 'en' : 'fr', said = EMPTY[tongue]
    const hint = (type) => `<div class="sec"><p class="said">${said[type] ? said[type] + { en: ': nothing published in this module, visitors see nothing here.', fr: ' : rien de publié dans ce module, le visiteur ne voit rien ici.' }[tongue] : { en: 'Unknown block', fr: 'Bloc inconnu' }[tongue]}</p></div>`
    return { ok: true, html: s.draft(q.object, copyOf(t, q.object, rec), { more: q.edit ? EDIT : '', hint, questions: q.object === 'event' ? askedAt(rec.values.questions, m.site.lang) : questionsOf(t, rec.id) }) }
  }

  const visit = (b, sign) => {
    const t = open(b)
    if (t.err) return t.err
    const m = due(t.id)
    if (t.db.published === true) return no('published', 'this app lives on a cloud computer')
    const today = now()
    if (typeof b.form === 'string') {
      const x = m.shown[b.form]
      if (x?.object === 'event' ? live(t, 'event', b.form) === null : x?.object !== 'form' || !t.has('form_answer') || live(t, 'form', b.form) === null) return no('missing', 'this form is not published')
      const given = plain(b.answers) ? b.answers : {}
      const lines = []
      let who = '', email = '', right = 0, marked = 0
      for (const [i, q] of x.values.questions.entries()) {
        let v = [].concat(given['q' + i] ?? []).slice(0, 50).map((y) => text(String(y), 5000)).filter(Boolean)
        if (q.kind === 'one' || q.kind === 'many') v = v.filter((y) => q.choices.includes(y))
        if (q.must && v.length === 0) return no('required', q.title)
        if (q.kind === 'email' && v.length > 0) { if (!EMAIL.test(v[0])) return no('email', q.title); email ||= v[0] }
        if (who === '' && q.kind === 'short' && /\b(nom|prénom|prenom|name)\b/i.test(q.title)) who = v[0] ?? ''
        if (x.values.kind === 'quiz' && q.answer !== '') { marked++; if (v.join(', ').toLowerCase() === q.answer.trim().toLowerCase()) right++ }
        lines.push(q.title + ' : ' + v.join(', '))
      }
      if (lines.every((l) => l.endsWith(' : '))) return no('required', x.values.questions[0].title)
      if (x.object === 'event') {
        const say = (fr, en) => (m.site.lang === 'en' ? en : fr)
        if (live(t, 'event', b.form).values.status !== 'open') return no('closed', say('Les inscriptions sont fermées.', 'The registration is closed.'))
        const r = createRow(t.db, 'attendee', { title: text([].concat(given.q0)[0], 120), event: b.form, email, answers: lines.slice(2).filter((l) => !l.endsWith(' : ')).join('\n') }, 'person', sign)
        if (!r.ok) return r.code === 'already' ? no('already', say('Cette adresse est déjà inscrite.', 'This address is already registered.')) : refused(r)
        const { status, code } = r.record.values
        const shown = code.replace(/(.{5})/, '$1-')
        return { ok: true, code, said: status === 'wait' ? say('C’est complet : tu es sur la liste d’attente.', 'It is full: you are on the waiting list.')
          : status === 'unpaid' ? say('Ta place est gardée jusqu’au paiement. Ton billet : ', 'Your seat is kept until it is paid. Your ticket: ') + shown : say('Tu es inscrit. Ton billet, à montrer à l’entrée : ', 'You are registered. Your ticket, to show at the door: ') + shown }
      }
      return t.db.together(() => {
        let contact
        if (live(t, 'form', b.form).values.after === 'contact' && t.has('contact') && (who || email)) {
          const same = email === '' ? undefined : t.db.list('contact').find((c) => String(c.values.email ?? '').toLowerCase() === email.toLowerCase())
          const c = same === undefined ? createRow(t.db, 'contact', { name: who || email, ...(email ? { email } : {}) }, 'person', sign) : { ok: true, record: same }
          if (!c.ok) return refused(c)
          contact = c.record.id
        }
        const r = createRow(t.db, 'form_answer', { title: who || email || (m.site.lang === 'en' ? 'Visitor' : 'Visiteur'), form: b.form, status: 'new', date: today.date, ...(email ? { email } : {}), ...(contact ? { contact } : {}), ...(marked > 0 ? { score: right + ' / ' + marked } : {}), answers: lines.join('\n') }, 'person', sign)
        return r.ok ? { ok: true, said: x.values.thanks || '' } : refused(r)
      })
    }
    if (b.cart !== undefined) {
      if (!t.has(PRODUCT)) return no('missing', 'the shop is not published')
      // whoever is signed in tries the site as a visitor: what is left is counted on all the orders, also those they may not see
      const cart = quote({ db: t.whole.db, shown: m.shown, asked: b.cart, day: today.date })
      const choices = choicesOf(t.whole.db, m.site.lang).map((c) => ({ ...c, fee: feeOf(c, cart.sum) }))
      if (b.order === undefined) return { ok: true, ...cart, choices }
      if (cart.lines.length === 0) return no('empty_cart', 'the cart is empty')
      if (cart.gone) return { ...no('stock', 'some of it is no longer for sale'), ...cart, choices }
      const o = plain(b.order) ? b.order : {}
      const choice = choices.find((c) => c.id === o.choice)
      const who = { name: text(o.name, 120), email: text(o.email, 200), phone: text(o.phone, 40), address: text(o.address, 500), note: text(o.note, 1000) }
      if (choice === undefined) return no('required', 'choice')
      if (who.name === '') return no('required', 'name')
      if (!EMAIL.test(who.email)) return no('email', 'email')
      if (choice.delivery && who.address === '') return no('required', 'address')
      if (!choice.delivery) who.address = ''
      if (who.note) who.note = (m.site.lang === 'en' ? 'From the customer: ' : 'Mot du client : ') + who.note
      const r = order({ db: t.db, cart, choice, who, day: today.date, sign })
      return r.ok ? { ok: true, title: r.title, info: choice.info } : refused(r)
    }
    const service1 = b.book?.service ?? b.slots
    if (typeof service1 !== 'string' || m.shown[service1]?.object !== 'service') return no('missing', 'this service is not published')
    const date = b.book?.date ?? b.date
    const free = freeSlots(t.db, { service: service1, from: date, days: 1 }, today)
    if (!free.ok) return no(free.code, free.message)
    const times = free.days[0].date === date ? free.days[0].times : []
    if (b.book === undefined) return { ok: true, times: times.map((x) => x.time) }
    const { name, email, phone, time } = b.book
    if (text(name, 120) === '') return no('required', 'name')
    if (!EMAIL.test(String(email))) return no('email', 'email')
    // the free times are read again at this moment: the page may be an hour old
    const at = times.find((x) => minutesOf(x.time) === minutesOf(time))
    if (at === undefined) return no('taken', 'this time has just been taken')
    const r = createRow(t.db, 'appointment', { title: text(name, 120), service: service1, staff: at.staff[0], date, time: at.time, status: 'pending', source: 'online', email: String(email), ...(text(phone, 40) ? { phone: text(phone, 40) } : {}) }, 'person', sign)
    return r.ok ? { ok: true } : refused(r)
  }

  return { read, act, view, visit, tick: () => { for (const id of Object.keys(all())) due(id) } }
}
