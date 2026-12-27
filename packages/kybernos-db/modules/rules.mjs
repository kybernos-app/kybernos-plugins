// The business rules on the host: put in the business base, read from a sentence, tried on the records that are there, switched on by a person, and carried out.
//
//   block  asked by the store before each write (rule-check.mjs, store/db.mjs)
//   ask    asked of an agent's writes by held.mjs, which keeps the change until a person answers in « To approve »
//   guide  read by the agents with the list of the tables (`guide`)
//   act    done here, AFTER the write, from the journal: whoever wrote, whatever the way in, a rule plays once per record, and only for what is written after it was switched on.
//          A call or a follow-up of the CRM becomes a planned task there; anything else a line « to do » in `rule_run`. NOTHING goes out from here: a message is only ever prepared, and sent
//          by a person, or by Kaby through « To approve ».
//
// What was brought in by a synchronisation, or more than BULK changes made by one call (a file imported), makes no rule act.
//
// The deals live in the CRM's own file (kybernos-plugin/crm-store.mjs): the two meet on `globalThis`, `kybernos.crm` for what the CRM offers, `kybernos.db`.rules for what is asked here. The skills
// are files that kybernos-skills reads: the same way, `kybernos.skills` lists them and `kybernos.db`.rules.skills is asked before one is installed.

import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { moduleActions } from './module-actions.mjs'
import { APP_SUBJECTS, FIELD_NAMES, KINDS, PHRASE_MAX, SUBJECTS, amountOf, checkSpec, consentQualifier, holdsNow, isDaily, knotOf, meets, missingOf, nameRule, nearly, parseSpec, passing, readRule, sayRule, whenOf } from '../core/business-rules.mjs'
import { isPlain, sameJson } from '../core/index.mjs'
import { WORK, isWork, workContact, workDays, workRow, workTimes } from '../core/rule-subjects.mjs'
import { readAnswer, rulePrompt } from '../core/rule-model.mjs'
import { findObject } from '../store/catalog.mjs'
import { activeIn, almManifest } from './alm.mjs'
import { installModule, languageOfDb, readBusiness } from './engine.mjs'
import { upgradeModule } from './module-upgrade.mjs'
import { RULE, RUN, TICKET, companyRow, contactRow, dealRow, hostWriter, isSample, productRow, ruled, stopped, stopping, ticketRow, waitsOf } from './rule-check.mjs'
import { validateModule } from './spec.mjs'

/** One text said in the language asked for. */
const inLang = (fr, en, lang) => (lang === 'fr' ? fr : en)

export const RULES_MODULE = 'rules'
export const RULES_BY = 'rules'
/** The four settings of « To approve » that were there before the rules (held.mjs), as sentences. */
export const FOUR = Object.freeze({
  price: { fr: 'Si Kaby baisse un prix de {n} % ou plus, demander mon accord.', en: 'If Kaby lowers a price by {n}% or more, ask for my approval.', name: { fr: 'Grosse baisse de prix', en: 'Big price drop' }, cond: (n) => ({ k: 'drop', op: '>=', v: n }) },
  stock: { fr: 'Si Kaby corrige le stock de {n} pièces ou plus, demander mon accord.', en: 'If Kaby corrects the stock by {n} units or more, ask for my approval.', name: { fr: 'Gros écart de stock', en: 'Big stock gap' }, cond: (n) => ({ k: 'gap', op: '>=', v: n }) },
  sale: { fr: 'Avant que Kaby mette un produit en vente, demander mon accord.', en: 'Before Kaby puts a product on sale, ask for my approval.', name: { fr: 'Mise en vente', en: 'Put on sale' }, cond: () => ({ f: 'sell' }) },
  remove: { fr: 'Avant que Kaby retire ou supprime un produit, demander mon accord.', en: 'Before Kaby takes off or deletes a product, ask for my approval.', name: { fr: 'Retrait d’un produit', en: 'Product taken off' }, cond: () => ({ f: 'gone' }) },
})
/**
 * What the HelpDesk starts with. On at once: what the store or « To approve » really enforces, the two tickets handed to a person, and one instruction, which is read and not enforced. The two that
 * write to a customer or call one start as drafts.
 */
export const HELPDESK_START = Object.freeze({
  refund: { fr: 'Avant que Kaby rembourse un client, demander mon accord.', en: 'Before Kaby refunds a customer, ask for my approval.', name: { fr: 'Remboursement', en: 'Refund' }, on: true },
  source: { fr: 'Empêcher Kaby de répondre à un client sans source.', en: 'Block an answer from Kaby to a customer without a source.', name: { fr: 'Réponse sans source', en: 'Answer without a source' }, on: true },
  security: { fr: 'Si un ticket signale un problème de sécurité, le confier à une personne.', en: 'If a ticket reports a security problem, hand it over to a person.', name: { fr: 'Signalement de sécurité', en: 'Security report' }, on: true },
  angry: { fr: 'Si un client est en colère, confier son ticket à une personne.', en: 'If a customer is angry, hand the ticket over to a person.', name: { fr: 'Client en colère', en: 'Angry customer' }, on: true },
  identity: { fr: 'Au téléphone, toujours vérifier l’identité du client avant de parler de son dossier.', en: 'On the phone, always check who the customer is before talking about their file.', name: { fr: 'Identité au téléphone', en: 'Identity on the phone' }, on: true },
  followup: { fr: 'Si un client n’a pas répondu depuis au moins 3 jours, préparer une relance.', en: 'If a customer has not answered for at least 3 days, prepare a follow-up.', name: { fr: 'Relance sans réponse', en: 'Follow up without an answer' }, on: false },
  callback: { fr: 'Si un client attend une réponse depuis au moins 1 jour, le rappeler.', en: 'If a customer has been waiting for an answer for at least 1 day, call them back.', name: { fr: 'Rappel du client', en: 'Call the customer back' }, on: false },
})
/** One of the starting rules as this page's language says it, while nobody wrote it again: they are put in once, in the language of the base. What it does (`act`) follows too. */
const startSaid = ({ origin, title, phrase }, n, lang) => {
  const key = String(origin ?? '')
  const t = Object.hasOwn(FOUR, key) ? FOUR[key] : key.startsWith('helpdesk-') && Object.hasOwn(HELPDESK_START, key.slice(9)) ? HELPDESK_START[key.slice(9)] : undefined
  if (t === undefined) return { title, phrase }
  const say = (l) => t[l].replace('{n}', String(n))
  const own = ![say('en'), say('fr')].includes(phrase)
  const act = own || say(lang) === phrase ? '' : readRule(say(lang), { app: Object.hasOwn(FOUR, key) ? 'products' : 'helpdesk' }).spec.act
  return { title: Object.values(t.name).includes(title) ? t.name[lang] : title, phrase: own ? phrase : say(lang), ...(act ? { act } : {}) }
}
/** The modules whose app has a page « Rules ». */
const RULED = Object.freeze(['products', 'crm', 'helpdesk', 'sales', 'properties', 'alm', 'knowledge', 'creative'])
const BULK = 50
const PAGE = 1000
const DAY = 86400000
const RUNS_SHOWN = 200
const STAGES = { fr: { Lead: 'Prospect', Qualified: 'Qualifiée', Proposal: 'Proposition', Won: 'Gagnée', Lost: 'Perdue' }, en: { Lead: 'Lead', Qualified: 'Qualified', Proposal: 'Proposal', Won: 'Won', Lost: 'Lost' } }

const no = (error, message, extra) => ({ ok: false, error, message, ...extra })
const one = (v) => (Array.isArray(v) ? v[0] : v) || null
const langOf = (v) => (v === 'fr' ? 'fr' : 'en')
const crmSeam = () => { try { const s = globalThis[Symbol.for('kybernos.crm')]; return s?.version === 1 ? s : null } catch (e) { return null } }

const skillSeam = () => { try { const s = globalThis[Symbol.for('kybernos.skills')]; return s?.version === 1 ? s : null } catch (e) { return null } }
/** Where a skill comes from, in words (the origins of kybernos-skills, skill-app.mjs). */
const ORIGINS = { fr: { learned: 'Appris', mine: 'À toi', team: 'Équipe', verified: 'Vérifié par Kybernos', public: 'Public', shipped: 'Kybernos' }, en: { learned: 'Learned', mine: 'Yours', team: 'Team', verified: 'Checked by Kybernos', public: 'Public', shipped: 'Kybernos' } }

/**
 * `{ service, paths, file, access?, four?, crm?, ask?, now?, log? }`: `ask(prompt) → Promise<string|null>` is the model that reads a new sentence (`tell`); `file` keeps how far the journal was read; `four()` the settings kept before there were rules; `crm()` what the CRM offers:
 * `{ deals() → [{ id, title, amount, odds, stage, contactId, companyId, touched }], plan({ kind, title, body, contactId, companyId, contact, company }) → { ok } }`.
 */
export function makeRules ({ service, paths, file, access = null, four = () => null, crm = crmSeam, skills: skillsOf = skillSeam, ask = null, now = () => Date.now(), log = () => {} }) {
  /** The business base while its rules are on, else null. Never makes one. */
  const base = () => {
    const known = readBusiness(paths.business)
    const r = typeof known.db === 'string' ? service.byId(known.db) : { ok: false }
    if (!r.ok || r.db.info().archived !== null) return null
    return { db: r.db, id: known.db }
  }
  const on = () => { const b = base(); return b !== null && findObject(b.db.objects(), RULE) !== undefined && findObject(b.db.objects(), RUN) !== undefined ? b : null }
  const mayWrite = (person) => access === null || access.isAdmin(person)
  const queue = moduleActions({ base, mayWrite, file: file + '.actions' })
  const currencyOf = (db) => findObject(db.objects(), 'product')?.fields.find((f) => f.key === 'price')?.currency ?? 'EUR'

  // ── putting them in ─────────────────────────────────────────────────────────────────────────────────────
  const rowOf = (spec, phrase, more) => ({ title: more.title, status: more.status, effect: spec.eff, subject: spec.on, who: spec.who, phrase, spec: JSON.stringify(spec), pending: null, since: more.since ?? null, ...(more.origin === undefined ? {} : { origin: more.origin }) })
  const fourRow = (key, value, lang) => {
    const t = FOUR[key]
    const spec = checkSpec({ on: 'product', eff: 'ask', conds: [t.cond(value)] })
    return rowOf(spec, t[lang].replace('{n}', String(value)), { title: t.name[lang], status: 'active', since: new Date(now()).toISOString(), origin: key })
  }
  const DEFAULTS = { price: 20, stock: 10 }
  /** The four, as rows: one that asked nothing is there, paused, so that it can be put back. */
  const seed = (db, by) => {
    const had = four() ?? { price: 20, stock: 10, sale: true, remove: true }
    const lang = langOf(languageOfDb(db))
    for (const key of Object.keys(FOUR)) {
      if (db.list(RULE, { deleted: 'all' }).some((r) => r.values.origin === key)) continue
      const off = had[key] === null || had[key] === false
      const r = db.create(RULE, { ...fourRow(key, typeof had[key] === 'number' ? had[key] : DEFAULTS[key], lang), ...(off ? { status: 'paused' } : {}) }, by)
      if (!r.ok) return r
    }
    return { ok: true }
  }
  /** The rules the HelpDesk starts with, each put once: one that was changed, paused or taken away is left as it is. */
  const seedHelpdesk = (db, by) => {
    const lang = langOf(languageOfDb(db))
    for (const [key, t] of Object.entries(HELPDESK_START)) {
      const origin = 'helpdesk-' + key
      if (db.list(RULE, { deleted: 'all' }).some((r) => r.values.origin === origin)) continue
      const r = db.create(RULE, rowOf(checkSpec(readRule(t[lang], { app: 'helpdesk' }).spec), t[lang], { title: t.name[lang], origin, ...(t.on ? { status: 'active', since: new Date(now()).toISOString() } : { status: 'draft' }) }), by)
      if (!r.ok) return r
    }
    return { ok: true }
  }
  /** Rules put in a base before there was a new subject get it among their choices. */
  const fitSubjects = (db, by) => {
    for (const { key, fields } of validateModule(almManifest(RULES_MODULE), [], { lang: languageOfDb(db) }).resolved.objects) {
      const want = fields.find((f) => f.key === 'subject').options
      const has = findObject(db.objects(), key)?.fields.find((f) => f.key === 'subject')?.options ?? want
      const more = want.filter((o) => !has.some((x) => x.key === o.key))
      if (more.length > 0) { const r = db.updateField(key, 'subject', { options: [...has, ...more] }, by); if (!r.ok) return r }
    }
    return { ok: true }
  }
  /**
   * Puts the module in the business base when it has an app with rules (`RULED`): `{ ok, db, installed }`, or null when there is nothing to put it in. One turned off by a person stays off.
   * `asked`: the page of the skills is open, an app that has no module of its own.
   */
  function ensure (by = 'kybernos', asked = false) {
    const b = base()
    if (b === null || b.db.published === true) return null
    const { db } = b
    if (!asked && !RULED.some((id) => activeIn(db, id))) return null
    const known = db.modules().find((m) => m.id === RULES_MODULE)
    if (known !== undefined && known.state !== 'active') return no('off', 'the rules are turned off')
    let installed = false
    if (known === undefined) {
      const v = validateModule(almManifest(RULES_MODULE), db.objects({ all: true }), { lang: languageOfDb(db) })
      if (!v.ok) return no('invalid', String(v.errors[0] || 'the rules do not fit this base'))
      const r = installModule({ db, module: v.resolved, source: 'shipped', by, snapshots: paths.snapshots(b.id) })
      if (!r.ok) return no(r.code || 'failed', r.message)
      installed = true
    }
    const fit = db.together(() => fitSubjects(db, by))
    if (!fit.ok) return no(fit.code, fit.message)
    if (activeIn(db, 'products')) { const s = db.together(() => seed(db, by)); if (!s.ok) return no(s.code, s.message) }
    if (activeIn(db, 'helpdesk')) {
      // the fields these rules look at first (a copy of the base is made before): without them a rule would seem to protect and would not
      const u = upgradeModule({ db, manifest: almManifest('helpdesk'), snapshots: paths.snapshots(b.id), by })
      if (!u.ok) log('the HelpDesk has no starting rules: ' + u.message)
      else { const s = db.together(() => seedHelpdesk(db, by)); if (!s.ok) return no(s.code, s.message) }
    }
    if (installed) log('the business rules are in the business base')
    listen(db)
    return { ok: true, db: b.id, installed }
  }

  // ── the list of the times they applied ──────────────────────────────────────────────────────────────────
  const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t }
  const note = (db, { rule, on: subject, record, name, outcome, text, kind }) => db.create(RUN, { title: clip(name, 120) || '-', rule, outcome, note: clip(text, 200), kind: kind ?? '', subject, record: record ?? null, at: new Date(now()).toISOString() }, RULES_BY)
  let heard = null
  let last = { key: '', at: 0 }
  /** Each refusal of the store is noted once: a file of a thousand bad lines is one line here, not a thousand. */
  function listen (db) {
    if (heard === db) return
    heard = db
    db.onRule((r) => {
      const key = r.id + '/' + r.record
      if (last.key === key && now() - last.at < 60000) return
      last = { key, at: now() }
      const by = r.by === 'agent' || r.by === 'kaby' ? 'Kaby' : ''
      note(db, { rule: r.id, on: r.on, record: r.record, name: r.name, outcome: 'blocked', text: by })
    })
  }
  /** An agent's change waits because of a rule (held.mjs). */
  const waiting = (item) => {
    const b = on()
    if (b === null || item.db !== b.id) return
    for (const c of item.changes) if (c.ruleId !== undefined) note(b.db, { rule: c.ruleId, on: b.db.get(RULE, c.ruleId)?.values.subject ?? 'product', record: c.record ?? c.id, name: c.name, outcome: 'asked', text: (c.facts ?? []).slice(0, 1).map((f) => [f.was?.fr ?? '', f.now?.fr ?? ''].filter(Boolean).join(' → ')).join('') })
  }

  // ── what a rule looks at ────────────────────────────────────────────────────────────────────────────────
  const dealsNow = () => { try { return crm()?.deals?.() ?? [] } catch (e) { return [] } }
  const skillsNow = () => { try { return skillsOf()?.rows?.() ?? [] } catch (e) { return [] } }
  /** The facts of a skill, as kybernos-skills knows them: one it does not know is absent, and no condition holds on it. */
  const skillRow = (s) => ({ origin: s.origin ?? '', github: s.github === true, runs: s.runs === true, auditfail: s.audit === 'fail', auditwarn: s.audit === 'fail' || s.audit === 'warn', installs: typeof s.installs === 'number' ? s.installs : undefined })
  const quiet = (d) => { const t = Date.parse(d.touched ?? ''); return ['Won', 'Lost'].includes(d.stage) || !Number.isFinite(t) ? undefined : Math.floor((now() - t) / DAY) }
  const viewDeal = (d) => dealRow({ ...d, silent: quiet(d) })
  /** Every record a subject has now: `[{ id, title, row }]`. */
  function recordsOf (db, subject) {
    if (subject === 'deal') return dealsNow().map((d) => ({ id: d.id, title: d.title, row: viewDeal(d), since: { silent: Date.parse(d.touched ?? '') }, contactId: d.contactId, companyId: d.companyId }))
    if (subject === 'skill') return skillsNow().map((s) => ({ id: s.name, title: s.title, since: { unused: s.since }, row: { ...skillRow(s), ...(s.active && Number.isFinite(s.since) ? { unused: Math.floor((now() - s.since) / DAY) } : {}) } }))
    if (subject === 'product') return findObject(db.objects(), 'product') === undefined ? [] : db.list('product').filter((r) => r.values.status !== 'archived').map((r) => ({ id: r.id, title: r.values.title, row: productRow(r.values) }))
    if (subject === TICKET) {
      if (findObject(db.objects(), TICKET) === undefined) return []
      const talks = new Map()
      for (const { values: a } of findObject(db.objects(), 'activity') === undefined ? [] : db.list('activity')) if (a.ticket) talks.set(a.ticket, [...(talks.get(a.ticket) ?? []), a])
      return db.list(TICKET).map((r) => {
        const since = waitsOf(r.values, talks.get(r.id) ?? [], Date.parse(r.created.at))
        return { id: r.id, title: r.values.title, since, contact: one(r.values.contact), row: { ...ticketRow(r.values, talks.get(r.id)), ...Object.fromEntries(Object.entries(since).map(([k, t]) => [k, Math.floor((now() - t) / DAY)])) } }
      })
    }
    if (isWork(subject)) return findObject(db.objects(), subject) === undefined ? [] : db.list(subject).map((r) => { const since = workTimes(subject, r); return { id: r.id, title: r.values.title, since, contact: workContact(subject, r.values), row: { ...workRow(subject, r.values, db.get, (key) => db.list(key).filter((x) => x.id !== r.id).map((x) => x.values)), ...workDays(subject, since, now()) } } })
    if (findObject(db.objects(), 'contact') === undefined) return []
    const all = db.list('contact')
    const at = (r) => (Array.isArray(r.values.company) ? r.values.company[0] : r.values.company)
    const people = new Map()
    for (const r of all) if (r.values.kind !== 'company' && at(r)) people.set(at(r), (people.get(at(r)) ?? 0) + 1)
    if (subject === 'company') return all.filter((r) => r.values.kind === 'company').map((r) => ({ id: r.id, title: r.values.name, row: companyRow(r.values, people.get(r.id) ?? 0) }))
    const by = new Map(all.map((r) => [r.id, r]))
    return all.filter((r) => r.values.kind !== 'company').map((r) => ({ id: r.id, title: r.values.name, row: contactRow(r.values, by.get(at(r))?.values) }))
  }
  /** The choices the sentences may name, in the words of the base. */
  function wordsOf (db, lang) {
    const options = (object, field) => findObject(db.objects(), object)?.fields.find((f) => f.key === field)?.options?.map((o) => ({ key: o.key, label: o.label })) ?? []
    const stage = Object.entries(STAGES[lang]).flatMap(([key, label]) => [{ key, label }, ...(label === key ? [] : [{ key, label: key }])])
    const work = Object.fromEntries(Object.entries(WORK).map(([on, S]) => [on, Object.fromEntries(S.n.map((n) => [n, options(on, n)]))]))
    return { ...work, skill: { origin: Object.entries(ORIGINS[lang]).map(([key, label]) => ({ key, label })) }, product: { category: options('product', 'category').filter((o) => o.key !== 'other') }, deal: { stage }, contact: { stage: options('contact', 'crm_stage') },
      support_ticket: { ...Object.fromEntries(['priority', 'status', 'request_type', 'acting'].map((k) => [k, options(TICKET, k).flatMap((o) => (o.key === 'urgent' && lang === 'fr' ? [{ key: o.key, label: 'Urgent' }, o] : [o]))])), channel: options('activity', 'type').filter((o) => ['call', 'email', 'chat'].includes(o.key)) } }
  }

  // ── a card of what was understood ───────────────────────────────────────────────────────────────────────
  /** What the agents cannot do anyway: a rule that asks before it would never serve. */
  const uselessAsk = (spec) => spec.eff === 'ask' && ['deal', 'skill'].includes(spec.on)
  function card (db, read, lang, self) {
    const currency = currencyOf(db)
    const { spec } = read
    const missing = [...missingOf(read), ...(uselessAsk(spec) ? ['ask'] : [])]
    const said = checkSpec(spec)
    const S = SUBJECTS[spec.on]
    const near = said === null ? undefined : db.list(RULE).find((r) => r.id !== self && r.values.status !== 'paused' && parseSpec(r.values.spec) !== null && nearly(said, parseSpec(r.values.spec)))
    return {
      phrase: read.phrase, spec, unread: read.unread ?? [], guessed: read.guessed === true, search: read.search === true, missing, knot: knotOf(read.unread ?? []),
      name: nameRule(spec, read.phrase, lang, currency), when: whenOf(spec, lang), whens: passing(spec).length > 0 || isDaily(spec) || spec.on === 'skill' ? null : { save: whenOf({ ...spec, ev: 'save' }, lang), create: whenOf({ ...spec, ev: 'create' }, lang) },
      lines: spec.conds.map((c, i) => {
        if (c.k !== undefined) { const m = S.m.find((x) => x.k === c.k); return { i, label: m.label[lang], op: c.op, v: c.v, unit: m.unit, moves: m.moves === true, text: amountOf(spec.on, c, lang, currency) } }
        if (c.f !== undefined) { const f = S.f.find((x) => x.k === c.f); return { i, label: f.label[lang].replace(/^./, (x) => x.toUpperCase()), does: f.does === true } }
        return { i, label: FIELD_NAMES[c.n][lang].replace(/^./, (x) => x.toUpperCase()), value: c.l ?? c.v }
      }),
      near: near === undefined ? null : { id: near.id, title: startSaid(near.values, 0, lang).title },
      trial: said === null || missing.length > 0 || said.eff === 'guide' ? null : trial(db, said, lang, currency),
    }
  }
  /** What it would have met: the records it holds for today, or for a gesture what the journal says of the last 30 days. */
  function trial (db, spec, lang, currency) {
    // nobody can say what an install would have been: the skills that are there are looked at, by the other conditions
    if (passing(spec).length === 0 || spec.on === 'skill') {
      const does = passing(spec)
      spec = { ...spec, conds: spec.conds.filter((c) => !does.includes(c)) }
      const all = recordsOf(db, spec.on)
      const me = spec.conds.find((c) => c.k !== undefined)
      const hits = spec.conds.length === 0 ? [] : all.filter((r) => holdsNow(spec, r.row))
      return { past: false, of: all.length, n: hits.length, records: hits.slice(0, 5).map((r) => ({ id: r.id, on: spec.on, title: r.title, text: me === undefined ? '' : SUBJECTS[spec.on].m.find((m) => m.k === me.k).label[lang] + inLang(' : ', ': ', lang) + amountOf(spec.on, { k: me.k, v: Math.round(r.row[me.k] * 100) / 100 }, lang, currency) })) }
    }
    const since = now() - 30 * DAY
    const hits = []
    let of = 0
    for (const op of db.journal({ newest: true, limit: 5000 })) {
      if (Date.parse(op.at) < since) break
      if (!ruled(op.object) || op.object === 'contact' || (spec.who === 'agents' && op.by !== 'agent')) continue
      for (const v of viewsAt(db, op)) {
        if (v.on !== spec.on || (v.did.length === 0 && !Object.values(v.moved).some((x) => x > 0))) continue
        of += 1
        if (meets({ ...spec, eff: 'act' }, v)) hits.push({ id: v.id, on: spec.on, title: v.title, text: saidOf(v, lang, currency), at: op.at, by: op.by === 'agent' ? 'kaby' : 'person' })
      }
    }
    return { past: true, of, n: hits.length, records: hits.slice(0, 5) }
  }
  const saidOf = (v, lang, currency) => {
    const cash = (n) => amountOf('product', { k: 'price', v: n }, lang, currency)
    if (v.moved.refunded > 0) return amountOf(TICKET, { k: 'refunded', v: v.moved.refunded }, lang, currency)
    if (v.moved.lowered > 0) return amountOf(v.on, { k: 'lowered', v: Math.round(v.moved.lowered * 10) / 10 }, lang, currency)
    if (isWork(v.on)) return WORK[v.on].f.filter((f) => v.did.includes(f.k)).map((f) => f.label[lang].replace(/^./, (c) => c.toUpperCase())).join(', ')
    if (v.did.includes('nosource')) return inLang('Réponse sans source', 'Answer without a source', lang)
    if (v.moved.drop > 0) return lang === 'fr' ? cash(v.was.price) + ' à ' + cash(v.row.price) : cash(v.was.price) + ' to ' + cash(v.row.price)
    if (v.moved.gap > 0) return amountOf('product', { k: 'gap', v: v.moved.gap }, lang, currency)
    return v.did.includes('sell') ? inLang('Mis en vente', 'Put on sale', lang) : inLang('Retiré', 'Taken off', lang)
  }
  /** One line of the journal as the rules see it: the row of then for the fields it wrote, of today for the others. */
  const viewsAt = (db, op) => {
    const obj = findObject(db.objects(), op.object)
    const rec = obj === undefined ? null : db.get(op.object, op.record)
    if (rec === null) return []
    // what was written on a ticket later was not there when it was opened: a refund counts once
    const after = { ...rec, deleted: op.kind === 'delete' ? {} : null, values: op.kind === 'create' && (op.object === TICKET || isWork(op.object)) ? op.set : { ...rec.values, ...op.set } }
    const before = op.kind === 'create' ? null : { ...rec, deleted: op.kind === 'restore' ? {} : null, values: { ...rec.values, ...op.set, ...op.prev } }
    return db.ruleViews(op.object, op.kind, before, op.kind === 'delete' ? { ...rec, deleted: {} } : after, true)
  }

  // ── what the page asks ──────────────────────────────────────────────────────────────────────────────────
  const shape = (db, r, lang) => {
    const spec = parseSpec(r.values.spec) ?? emptySpec(r.values)
    const said = startSaid(r.values, spec.conds[0]?.v, lang)
    const read = { phrase: said.phrase ?? '', spec: said.act === undefined ? spec : { ...spec, act: said.act }, unread: [] }
    let pending = null
    try { pending = r.values.pending ? JSON.parse(r.values.pending) : null } catch (e) { pending = null }
    return { id: r.id, title: said.title, status: r.values.status, origin: r.values.origin || null, card: card(db, { ...read, ...draftOf(r) }, lang, r.id), pending: pending === null ? null : card(db, pending, lang, r.id) }
  }
  const emptySpec = (v) => ({ on: Object.hasOwn(SUBJECTS, v.subject) ? v.subject : 'product', ev: 'save', conds: [], eff: '', who: 'all', act: '', kind: '' })
  /** A draft that is not complete yet keeps what was read of it beside its spec. */
  const draftOf = (r) => { if (r.values.status !== 'draft') return {}; try { const d = JSON.parse(r.values.spec); return isPlain(d) && isPlain(d.spec) ? { spec: d.spec, unread: d.unread ?? [], search: d.search === true } : {} } catch (e) { return {} } }

  /** What a page sends back of a card: only what can be read again is kept. */
  function given (b) {
    const s = isPlain(b.spec) ? b.spec : {}
    if (typeof b.phrase !== 'string' || !Object.hasOwn(SUBJECTS, s.on) || !Array.isArray(s.conds) || s.conds.length > 6) return null
    const spec = { on: s.on, ev: s.ev === 'create' ? 'create' : 'save', conds: s.conds.filter(isPlain), eff: ['block', 'ask', 'act', 'guide'].includes(s.eff) ? s.eff : '', who: s.who === 'agents' ? 'agents' : 'all', act: clip(s.act, 200), kind: KINDS.includes(s.kind) ? s.kind : '' }
    // each condition on its own: a page never sends one the reader could not have made
    if (spec.conds.some((c) => checkSpec({ on: spec.on, eff: 'act', act: 'x', conds: [c] }) === null)) return null
    return { phrase: clip(b.phrase, PHRASE_MAX), spec, unread: Array.isArray(b.unread) ? b.unread.filter((w) => typeof w === 'string').slice(0, 20) : [], guessed: b.guessed === true, search: b.search === true }
  }
  /** « 2 000 », « 2,000 » and « 1,5 » as numbers. */
  const amountIn = (w, lang) => parseFloat((lang === 'en' ? w.replace(/,(?=\d{3})/g, '') : w).replace(/[ \u00a0\u202f]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.'))
  /** One line of a card changed by hand; the sentence then says what will really be done. */
  function tweak (db, read, change, lang) {
    // Rebuilding a shortened action could erase the original consent condition. Require a full rewrite.
    if (consentQualifier(read)) return null
    const { spec } = read
    const v = change.value
    const c = spec.conds[change.i]
    let own = null
    switch (change.part) {
      case 'v': {
        if (c?.k === undefined || !Number.isFinite(v) || v < 0) return null
        // the words of the person stay when the number is found in them, once
        const old = [...read.phrase.matchAll(/\d+(?:[ \u00a0\u202f,]\d{3})*(?:[.,]\d{1,2})?(?!\d)/g)].filter((m) => amountIn(m[0], lang) === c.v)
        if (old.length === 1) { own = read.phrase.slice(0, old[0].index) + (amountOf(spec.on, { k: c.k, v }, lang).match(/\d[\d\s.,]*\d|\d/)?.[0] ?? v) + read.phrase.slice(old[0].index + old[0][0].length) }
        c.v = v
        break
      }
      case 'op': if (c?.k === undefined || !['>', '>=', '<'].includes(v)) return null; c.op = v; break
      case 'drop': if (c === undefined) return null; spec.conds.splice(change.i, 1); break
      case 'ev': spec.ev = v === 'create' ? 'create' : 'save'; break
      case 'who': spec.who = v === 'agents' ? 'agents' : 'all'; break
      case 'act': spec.act = clip(v, 200) || inLang('me prévenir', 'tell me', lang); { const said = readRule(inLang('Si cela arrive, ', 'If it happens, ', lang) + spec.act, { app: SUBJECTS[spec.on].app }); spec.kind = said.spec.kind || 'task'; read.search = said.search } break
      case 'eff':
        if (!['block', 'ask', 'act', 'guide'].includes(v)) return null
        spec.eff = v; read.search = false
        if (v === 'act') { spec.act ||= inLang('me prévenir', 'tell me', lang); spec.kind ||= 'task' } else { spec.act = ''; spec.kind = '' }
        spec.who = v === 'ask' || v === 'guide' ? 'agents' : 'all'
        break
      // two cases are two rules: leaving one out is never one press away
      case 'words': if (knotOf(read.unread) === 'or') return null; read.unread = []; break
      default: return null
    }
    read.guessed = false
    if (own !== null) read.phrase = own
    else if (spec.eff !== '' && spec.eff !== 'guide' && (spec.conds.length > 0 || spec.ev === 'create')) read.phrase = sayRule(spec, lang, currencyOf(db))
    return read
  }

  function list (db, app, lang) {
    const mine = APP_SUBJECTS[app]
    const runs = db.list(RUN).reverse()
    const since = now() - 30 * DAY
    const count = new Map()
    for (const r of runs) if (Date.parse(r.values.at ?? '') >= since) count.set(r.values.rule, (count.get(r.values.rule) ?? 0) + 1)
    const rules = db.list(RULE).filter((r) => mine.includes(r.values.subject)).map((r) => ({ ...shape(db, r, lang), runs: count.get(r.id) ?? 0 }))
    const ids = new Set(rules.map((r) => r.id))
    return { ok: true, db: db.info().id, rules, runs: runs.filter((r) => ids.has(r.values.rule)).slice(0, RUNS_SHOWN).map((r) => ({ id: r.id, rule: r.values.rule, title: r.values.title, outcome: r.values.outcome, note: r.values.note ?? '', kind: r.values.kind ?? '', on: r.values.subject, record: r.values.record ?? null, at: r.values.at })) }
  }

  /** What a person does: `{ op, app, lang, … }`. `person` signs what is written. `heard`: the sentence as a model read it (`tell`), else the grammar reads it. */
  function act (body, person, heard = null) {
    const b = isPlain(body) ? body : {}
    const lang = langOf(b.lang)
    if (!Object.hasOwn(APP_SUBJECTS, b.app)) return no('invalid', 'app is ' + Object.keys(APP_SUBJECTS).join(' or '))
    if (!mayWrite(person)) return no('forbidden', 'only an administrator writes the rules')
    if (b.op === 'open') { const e = ensure('kybernos', b.app === 'skills'); if (e !== null && !e.ok) return e }
    const t = on()
    if (t === null) return no('no_rules', 'the rules are not there yet')
    const { db } = t
    const sign = { via: 'page', person }
    const words = { app: b.app, words: wordsOf(db, lang), was: isPlain(b.spec) ? b.spec.on : undefined }
    const find = () => { const r = typeof b.id === 'string' ? db.get(RULE, b.id) : null; return r === null || r.deleted !== null || !APP_SUBJECTS[b.app].includes(r.values.subject) ? null : r }
    const gone = no('missing', 'this rule is not there any more')
    const wrote = (r) => (r.ok ? { ok: true, rule: shape(db, r.record, lang) } : no(r.code, r.message))
    const change = (r, values) => wrote(db.update(RULE, r.id, values, 'person', sign))
    const readOne = (r) => { const s = parseSpec(r.values.spec); return { phrase: r.values.phrase ?? '', spec: s ?? emptySpec(r.values), unread: [], ...draftOf(r) } }
    /** A draft as it is kept: its spec when it is whole, else what was read of it. */
    const kept = (read) => { const s = checkSpec(read.spec); return s !== null && missingOf(read).length === 0 ? JSON.stringify(s) : JSON.stringify({ spec: read.spec, unread: read.unread, search: read.search === true }) }
    const draftRow = (read, title) => ({ title: clip(title ?? nameRule(read.spec, read.phrase, lang, currencyOf(db)), 80) || inLang('Règle', 'Rule', lang), status: 'draft', effect: read.spec.eff || null, subject: read.spec.on, who: read.spec.who, phrase: read.phrase, spec: kept(read) })
    const ready = (read) => missingOf(read).length === 0 && !uselessAsk(read.spec)
    const startNow = () => new Date(now()).toISOString()
    const ops = {
      open: () => list(db, b.app, lang),
      list: () => list(db, b.app, lang),
      /** A sentence, or an answer to what was missing of the one in talk (`b.card`). */
      read () {
        const text = clip(b.text, PHRASE_MAX)
        if (text === '') return no('invalid', 'write a sentence')
        const had = isPlain(b.card) ? given(b.card) : null
        if (b.card != null && had === null) return no('invalid', 'invalid rule card')
        // Only a fresh sentence without a card or an explicit edit can replace this condition.
        if (had !== null && consentQualifier(had)) return { ok: true, card: card(db, had, lang), did: 'held' }
        if (heard !== null) return { ok: true, card: card(db, heard, lang), did: heard.spec.eff === '' && heard.spec.conds.length === 0 ? 'nothing' : 'read' }
        const n = readRule(text, { ...words, was: had?.spec.on })
        const alone = text.split(' ').length < 7
        const number = /(\d[\d \u00a0\u202f]*(?:[.,]\d+)?)/.exec(text)?.[1]
        const at = had === null ? -1 : had.spec.conds.findIndex((c) => c.k !== undefined)
        if (had !== null && alone && number !== undefined && at >= 0 && n.spec.eff === '') { const r = tweak(db, had, { part: 'v', i: at, value: parseFloat(number.replace(/[ \u00a0\u202f]/g, '').replace(',', '.')) }, lang); if (r !== null) return { ok: true, card: card(db, r, lang), did: 'number' } }
        if (had !== null && had.spec.eff === '' && n.spec.eff !== '' && n.spec.conds.length === 0) { had.spec.eff = n.spec.eff; Object.assign(had.spec, { act: n.spec.act, kind: n.spec.kind, who: n.spec.who }); had.phrase = sayRule(had.spec, lang, currencyOf(db)); return { ok: true, card: card(db, had, lang), did: 'effect' } }
        if (had !== null && had.spec.eff !== '' && had.spec.conds.length === 0 && n.spec.conds.length > 0 && n.spec.eff === '') { Object.assign(had.spec, { conds: n.spec.conds, on: n.spec.on, ev: n.spec.ev }); had.unread = n.unread; had.phrase = sayRule(had.spec, lang, currencyOf(db)); return { ok: true, card: card(db, had, lang), did: 'case' } }
        return { ok: true, card: card(db, n, lang), did: n.spec.eff === '' && n.spec.conds.length === 0 ? 'nothing' : 'read' }
      },
      tweak () { const had = given(isPlain(b.card) ? b.card : {}); const r = had === null || !isPlain(b.change) ? null : tweak(db, had, b.change, lang); return r === null ? no('invalid', 'this cannot be changed that way') : { ok: true, card: card(db, r, lang) } },
      /** A new rule, a draft or at once active. */
      create () {
        const read = given(isPlain(b.card) ? b.card : {})
        if (read === null) return no('invalid', 'nothing was understood yet')
        if (b.active === true && !ready(read)) return no('incomplete', 'something is still missing')
        const row = draftRow(read)
        return wrote(db.create(RULE, b.active === true ? { ...row, status: 'active', since: startNow() } : row, 'person', sign))
      },
      /** A sentence written again, or one line changed: at once for a draft, kept aside for a rule that is or was on. */
      edit () {
        const r = find()
        if (r === null) return gone
        const from = r.values.pending ? given(JSON.parse(r.values.pending)) ?? readOne(r) : readOne(r)
        const next = typeof b.text === 'string' ? heard ?? readRule(b.text, { ...words, was: r.values.subject }) : isPlain(b.change) ? tweak(db, structuredClone(from), b.change, lang) : null
        if (next === null || next.phrase.trim() === '') return no('invalid', 'this cannot be changed that way')
        if (r.values.status === 'draft') { const { title, status, ...row } = draftRow(next); return change(r, row) }
        // A model can add or omit a consent condition in the phrase without changing the action.
        const same = sameJson(checkSpec(next.spec), parseSpec(r.values.spec)) && next.unread.length === 0 &&
          (next.phrase === r.values.phrase || (!consentQualifier(next) && !consentQualifier(readOne(r))))
        return change(r, { pending: same ? null : JSON.stringify({ phrase: next.phrase, spec: next.spec, unread: next.unread, guessed: next.guessed === true, search: next.search === true }) })
      },
      discard () { const r = find(); return r === null ? gone : change(r, { pending: null }) },
      activate () {
        const r = find()
        if (r === null) return gone
        const read = r.values.pending ? given(JSON.parse(r.values.pending)) : readOne(r)
        if (read === null || !ready(read)) return no('incomplete', 'something is still missing')
        const { title, status, ...row } = draftRow(read)
        return change(r, { ...row, pending: null, status: 'active', since: startNow() })
      },
      pause () { const r = find(); return r === null ? gone : r.values.status !== 'active' ? no('invalid', 'it is not on') : change(r, { status: 'paused' }) },
      resume () { const r = find(); return r === null ? gone : r.values.status !== 'paused' ? no('invalid', 'it is not paused') : change(r, { status: 'active', since: startNow() }) },
      rename () { const r = find(); const title = clip(b.title, 80); return r === null ? gone : title === '' ? no('invalid', 'write a name') : change(r, { title }) },
      remove () { const r = find(); if (r === null) return gone; const d = db.remove(RULE, r.id, 'person', sign); return d.ok ? { ok: true } : no(d.code, d.message) },
      restore () { const d = typeof b.id === 'string' ? db.restore(RULE, b.id, 'person', sign) : no('missing', ''); return d.ok ? { ok: true } : no(d.code ?? 'missing', d.message) },
      /** A line « to do » is done, or put back. */
      done () { const r = typeof b.id === 'string' ? db.get(RUN, b.id) : null; if (r === null || !['todo', 'done'].includes(r.values.outcome)) return gone; const d = db.update(RUN, r.id, { outcome: b.undo === true ? 'todo' : 'done' }, 'person', sign); return d.ok ? { ok: true } : no(d.code, d.message) },
    }
    return Object.hasOwn(ops, b.op) ? ops[b.op]() : no('invalid', 'unknown op')
  }

  /**
   * `act`, where a new sentence is first read by the person's model, once. `by` says who read it: 'model', or 'grammar' when no model gave an answer that holds. An answer in a few words (« 35 »,
   * « tell me ») to a sentence in talk stays with the grammar, unless it makes nothing of it: the model then reads both together.
   */
  async function tell (body, person) {
    const b = isPlain(body) ? body : {}
    if (b.op === 'actions') return queue.act(b, person)
    if (ask === null || typeof b.text !== 'string' || !['read', 'edit'].includes(b.op) || !Object.hasOwn(APP_SUBJECTS, b.app) || !mayWrite(person)) return act(body, person)
    const t = on()
    let text = clip(b.text, PHRASE_MAX)
    if (t === null || text === '') return act(body, person)
    if (b.op === 'read' && b.card != null) {
      const prior = isPlain(b.card) ? given(b.card) : null
      if (prior === null || consentQualifier(prior)) return act(body, person)
    }
    if (b.op === 'read' && isPlain(b.card) && text.split(' ').length < 7) {
      const r = act(body, person)
      if (!r.ok || (r.did !== 'nothing' && r.card.missing.length === 0)) return r
      text = clip(clip(b.card.phrase, PHRASE_MAX) + ' ' + text, PHRASE_MAX)
    }
    const about = { app: b.app, words: wordsOf(t.db, langOf(b.lang)) }
    let heard = null
    try { heard = readAnswer(await ask(rulePrompt(text, about)), text, about) } catch (e) { log('a rule was read without a model: ' + String(e?.message ?? e).slice(0, 120)) }
    const r = act(body, person, heard)
    return r.ok ? { ...r, by: heard === null ? 'grammar' : 'model' } : r
  }

  /** What an agent may do: a draft, that a person reads and switches on. */
  function draft ({ app, phrase, lang }, sign) {
    if (!Object.hasOwn(APP_SUBJECTS, app)) return no('invalid', 'app is ' + Object.keys(APP_SUBJECTS).join(' or '))
    const t = on()
    if (t === null) return no('no_rules', 'the rules are there once an app that has them is open')
    const l = langOf(lang)
    const read = readRule(phrase, { app, words: wordsOf(t.db, l) })
    const c = card(t.db, read, l)
    if (c.missing.length > 0) return no('not_understood', 'say it again more simply', { missing: c.missing, unread: c.unread })
    const spec = checkSpec(read.spec)
    const r = t.db.create(RULE, rowOf(spec, read.phrase, { title: clip(c.name, 80), status: 'draft' }), 'agent', sign)
    return r.ok ? { ok: true, id: r.record.id, title: r.record.values.title, says: sayRule(spec, l, currencyOf(t.db)), meets: c.trial === null ? null : c.trial.n } : no(r.code, r.message)
  }

  // ── carried out ─────────────────────────────────────────────────────────────────────────────────────────
  let place = null
  /** An app turned on while Kybernos runs gets its rules at once, not when somebody opens the page « Rules ». */
  let apps = ''
  const wake = () => {
    const b = base()
    const mine = b === null ? [] : b.db.modules().filter((x) => RULED.includes(x.id) && x.state === 'active')
    const key = mine.length === 0 ? '' : [b.id, ...mine.map((x) => x.id + x.version)].join()
    if (key === apps) return
    apps = key
    if (key !== '') ensure()
  }
  const load = () => {
    if (place !== null) return place
    try { place = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { place = {} }
    if (!isPlain(place)) place = {}
    return place
  }
  const keep = (next) => { mkdirSync(dirname(file), { recursive: true, mode: 0o700 }); writeFileSync(file + '.tmp', JSON.stringify(next), { mode: 0o600 }); renameSync(file + '.tmp', file); place = next }
  const played = (db, rule, record) => db.list(RUN).some((r) => r.values.rule === rule && r.values.record === record && ['todo', 'done'].includes(r.values.outcome))

  /** One rule carried out for one record: a planned task in the CRM when it is about somebody there, else a line to do. */
  function perform (db, rule, { on: subject, id, title, contactId, companyId, contact }, registrationKey) {
    if (played(db, rule.id, id)) return false
    // Replay matches the original registration, but a welcome task must still be relevant now.
    if (subject === 'attendee' && rule.spec.ev === 'create' && ['call', 'message'].includes(rule.spec.kind)) {
      const current = db.get(subject, id)
      if (current === null || current.deleted !== null) return false
      // Never transfer the original registration text to a different contact.
      if (workContact(subject, current.values) !== contact) return false
      if (!rule.spec.conds.some(c => c.f === 'cancel')) {
        const { status, event } = current.values
        if (status === 'cancelled' || (event && db.get('event', event)?.values.status === 'cancelled')) return false
      }
    }
    // a ticket handed over really changes hands, and the line « to do » tells the person
    if (rule.spec.kind === 'person' && !db.update(TICKET, id, { acting: 'person' }, RULES_BY).ok) return false
    // of a ticket, an order or a sale, only what is said to its customer goes to the CRM
    const linked = subject === TICKET || isWork(subject)
    const door = subject === 'product' || subject === 'skill' || (linked && (!contact || !['call', 'message'].includes(rule.spec.kind))) ? null : crm()
    let outcome = 'todo'
    if (door !== null && typeof door.plan === 'function') {
      let r = null
      try { r = door.plan({ ...(registrationKey ? { registrationKey } : {}), kind: rule.spec.kind, title: clip(rule.spec.act.replace(/^./, (c) => c.toUpperCase()), 200), about: title, contactId, companyId, ...(linked ? { contact } : subject === 'contact' ? { contact: id } : subject === 'company' ? { company: id } : {}) }) } catch (e) { r = null }
      if (r?.ok === true) outcome = 'done'
    }
    const n = note(db, { rule: rule.id, on: subject, record: id, name: title, outcome, text: rule.spec.act, kind: rule.spec.kind })
    return n.ok
  }
  // Older releases could activate unsupported consent conditions. Exclude them on replay too.
  const acting = (db) => db.businessRules().filter((r) => r.spec.eff === 'act' && !consentQualifier(r))

  /** Reads what the journal says since last time and carries out the rules it makes true. Called often; the first call only notes where the journal stands. */
  function tick () {
    try { queue.tick() } catch (e) { log('Module queue unavailable: ' + e.message) }
    wake()
    const t = on()
    if (t === null || t.db.published === true) return 0
    const { db } = t
    listen(db)
    const head = db.journal({ newest: true, limit: 1 })[0]?.seq ?? 0
    const st = load()
    if (st.db !== t.id || !Number.isInteger(st.seq) || st.seq > head) { keep({ db: t.id, seq: head, day: st.day ?? '' }); return 0 }
    let n = 0
    // Only registration plans have a durable CRM identity. Never replay other actions.
    const welcome = r => r.spec.on === 'attendee' && r.spec.ev === 'create' && ['call', 'message'].includes(r.spec.kind)
    const key = (r, v) => 'reg_' + createHash('sha256').update(JSON.stringify([t.id, r.id, v.id])).digest('base64url')
    const matches = (r, op, v) => r.spec.on === v.on && (r.spec.who === 'all' || op.by === 'agent' || op.by === 'kaby') && meets(r.spec, v)
    if (Array.isArray(st.pending) && st.pending.length) {
      const active = acting(db).filter(r => welcome(r) && !isDaily(r.spec))
      const removed = new Set(db.list('activity', { deleted: true }).map(a => a.values.crm_ref || a.id))
      for (const item of st.pending) {
        const r = active.find(x => x.id === item?.rule && x.since === item.since)
        if (!r || !Number.isInteger(item.seq) || item.seq < 1 || item.seq > st.seq) continue
        const op = db.journal({ after: item.seq - 1, limit: 1 })[0]
        if (op?.seq !== item.seq || op.object !== 'attendee' || op.kind !== 'create' || op.record !== item.record || op.at < r.since) continue
        for (const v of viewsAt(db, op)) {
          if (hostWriter(op.by) || op.source === 'sql' || !matches(r, op, v)) continue
          const ref = key(r, v)
          if (removed.has(ref)) continue
          if (perform(db, r, v, ref)) n += 1
        }
      }
      keep({ ...st, pending: [] })
    }
    if (head > st.seq) {
      const rules = acting(db).filter((r) => !isDaily(r.spec))
      const ops = []
      for (let after = st.seq; rules.length > 0;) { const page = db.journal({ after, limit: PAGE }); ops.push(...page); if (page.length < PAGE) break; after = page.at(-1).seq }
      const sizes = new Map()
      for (const op of ops) if (op.sign?.batch !== undefined) sizes.set(op.sign.batch, (sizes.get(op.sign.batch) ?? 0) + 1)
      const eligible = ops.filter(op => !hostWriter(op.by) && op.source !== 'sql' && (sizes.get(op.sign?.batch) ?? 0) <= BULK)
      const pending = []
      const registrations = rules.filter(welcome)
      for (const op of eligible) {
        if (!registrations.length || op.object !== 'attendee' || op.kind !== 'create') continue
        for (const v of viewsAt(db, op)) for (const r of registrations) if (op.at >= r.since && matches(r, op, v)) pending.push({ seq: op.seq, record: op.record, rule: r.id, since: r.since })
      }
      // Checkpoint before effects. Ordinary refusals still produce a todo and are not retried.
      keep({ ...st, seq: head, pending })
      for (const op of eligible) {
        const mine = rules.filter((r) => op.at >= r.since)
        if (mine.length === 0) continue
        for (const v of viewsAt(db, op)) for (const r of mine) if (matches(r, op, v) && perform(db, r, v, welcome(r) ? key(r, v) : undefined)) n += 1
      }
      if (pending.length) keep({ ...st, seq: head, pending: [] })
    }
    return n + daily(db)
  }
  /** Time passes for a sample record too, but nobody waits for it. */
  const sampled = (db, on, id) => { const key = on === 'company' ? 'contact' : on; return findObject(db.objects(), key) !== undefined && isSample(db.get(key, id)?.created.by) }
  /** The rules about time that passes, once an hour at most: they play when the limit is reached AFTER they were switched on. */
  let lastDaily = 0
  function daily (db) {
    if (now() - lastDaily < 3600000) return 0
    lastDaily = now()
    let n = 0
    for (const r of acting(db).filter((x) => isDaily(x.spec))) {
      const c = r.spec.conds.find((x) => isDaily({ on: r.spec.on, conds: [x] }))
      const down = SUBJECTS[r.spec.on].m.find((x) => x.k === c.k).down === true
      for (const d of recordsOf(db, r.spec.on)) {
        // what grows reaches the limit a number of days after its start; what is left before a date goes under it as many days before the end
        const reached = down ? d.since[c.k] - c.v * DAY : d.since[c.k] + (c.op === '>' ? c.v + 1 : c.v) * DAY
        if (holdsNow(r.spec, d.row) && reached >= Date.parse(r.since) && !sampled(db, r.spec.on, d.id) && perform(db, r, { ...d, on: r.spec.on })) n += 1
      }
    }
    return n
  }

  /** What the CRM asks about its deals, which are not rows of the base. */
  const deals = Object.freeze({
    /** The rule that stops this change, as `{ message, rule }`, or null. */
    check (before, after, by) {
      const t = on()
      if (t === null) return null
      const v = dealView(before, after)
      const rule = stopping(t.db.businessRules(), [v], by)
      if (rule === null) return null
      note(t.db, { rule: rule.id, on: 'deal', record: before === null ? null : after.id, name: after.title, outcome: 'blocked', text: by === 'kaby' ? 'Kaby' : '' })
      const s = stopped(rule)
      return { message: s.message, rule: s.extra.rule }
    },
    /** A deal was written: what follows from it. */
    saved (before, after, by) {
      const t = on()
      if (t === null) return 0
      const v = dealView(before, after)
      return acting(t.db).filter((r) => r.spec.on === 'deal' && !isDaily(r.spec) && (r.spec.who === 'all' || by === 'kaby') && meets(r.spec, v)).filter((r) => perform(t.db, r, { on: 'deal', id: after.id, title: after.title, contactId: after.contactId, companyId: after.companyId })).length
    },
  })
  const dealView = (before, after) => ({ on: 'deal', id: after.id, title: after.title, row: viewDeal(after), was: before === null ? null : viewDeal(before), moved: {}, did: [], made: before === null })

  /** What kybernos-skills asks before a skill is installed, and says once it is. */
  const skills = Object.freeze({
    /** The facts the active rules that block look at (`runs`, `audit`, `installs`), or null when no rule blocks a skill: nothing is then fetched. */
    needs () {
      const t = on()
      const l = t === null ? [] : t.db.businessRules().filter((r) => r.spec.on === 'skill' && r.spec.eff === 'block')
      return l.length === 0 ? null : [...new Set(l.flatMap((r) => r.spec.conds).map((c) => ({ runs: 'runs', auditfail: 'audit', auditwarn: 'audit', installs: 'installs' })[c.f ?? c.k]).filter(Boolean))]
    },
    /** The rule that stops this install, as `{ id, title, phrase }`, or null. `facts`: `{ name, origin, github, runs?, audit?, installs? }`. With `look`, nobody is installing: the answer is only shown, and the rule did nothing worth counting. */
    check (facts, by, { look = false } = {}) {
      const t = on()
      if (t === null) return null
      const rule = stopping(t.db.businessRules(), [skillView(facts)], by)
      if (rule === null) return null
      if (!look) note(t.db, { rule: rule.id, on: 'skill', record: facts.name, name: facts.name, outcome: 'blocked', text: by === 'kaby' ? 'Kaby' : '' })
      return stopped(rule).extra.rule
    },
    /** A skill was installed: what follows from it. */
    saved (facts, by) {
      const t = on()
      if (t === null) return 0
      return acting(t.db).filter((r) => r.spec.on === 'skill' && !isDaily(r.spec) && (r.spec.who === 'all' || by === 'kaby') && meets(r.spec, skillView(facts))).filter((r) => perform(t.db, r, { on: 'skill', id: facts.name, title: facts.name })).length
    },
  })
  const skillView = (s) => ({ on: 'skill', id: s.name, title: s.name, row: skillRow(s), was: null, moved: {}, did: ['install'], made: true })

  /** The words the agents read: the active « guide » rules, short. */
  function guide () {
    const t = on()
    if (t === null) return []
    return t.db.businessRules().filter((r) => r.spec.eff === 'guide').map((r) => clip(r.phrase, 240)).slice(0, 20)
  }
  /** The four settings of « To approve », from the rows that stand for them; null while there are none. */
  const fourNow = () => {
    const t = on()
    if (t === null || findObject(t.db.objects(), 'product') === undefined) return null
    const out = { price: null, stock: null, sale: false, remove: false }
    for (const r of t.db.businessRules()) if (r.spec.eff === 'ask' && r.spec.conds.length === 1) {
      const [c] = r.spec.conds
      const key = { drop: 'price', gap: 'stock', sell: 'sale', gone: 'remove' }[c.k ?? c.f]
      if (key !== undefined) out[key] = c.k === undefined ? true : out[key] === null ? c.v : Math.min(out[key], c.v)
    }
    return out
  }
  /** Set from « To approve »: every rule that asks the same thing follows, so that a switch turned off there is really off. */
  function setFour (next, person) {
    const t = on()
    if (t === null) return
    const { db } = t
    const was = fourNow()
    const lang = langOf(languageOfDb(db))
    for (const key of Object.keys(FOUR)) {
      if (was === null || sameJson(was[key], next[key])) continue
      const off = next[key] === null || next[key] === false
      const sign = { via: 'page', person }
      const like = db.businessRules().filter((r) => r.spec.eff === 'ask' && r.spec.conds.length === 1 && { drop: 'price', gap: 'stock', sell: 'sale', gone: 'remove' }[r.spec.conds[0].k ?? r.spec.conds[0].f] === key)
      for (const r of like) if (off || r.origin !== key) db.update(RULE, r.id, { status: 'paused' }, 'person', sign)
      if (off) continue
      const row = db.list(RULE).find((r) => r.values.origin === key)
      const values = { ...fourRow(key, typeof next[key] === 'number' ? next[key] : 0, lang), pending: null }
      if (row === undefined) db.create(RULE, values, 'person', sign); else { const { title, ...rest } = values; db.update(RULE, row.id, rest, 'person', sign) }
    }
  }

  return { ensure, act, tell, draft, tick, guide, deals, skills, waiting, four: fourNow, setFour, base: on }
}
