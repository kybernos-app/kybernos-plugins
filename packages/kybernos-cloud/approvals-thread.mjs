// The one « To approve » thread: everything that waits for the person, whichever part of Kybernos asks, in one list, answered from one place.
//
// It decides nothing and keeps no copy of what is asked: each SOURCE keeps its own requests and carries out its own answers, as before (the cards above the message box still work on the
// same requests). The thread reads them together, once each, and adds what they lacked:
//   - an answer is tied to what was READ: the page is handed a one-time value per request and content (approval-guard.mjs), and « Approve » must carry it back;
//   - « Approve » starts DELAY_MS during which « Do not send » stops it for real: nothing has left yet. Then the request is read again, and carried out only if it is still there, still in
//     time and says the same thing. A host that stops in between sends nothing;
//   - a request past its deadline is never carried out, whatever its source says;
//   - what was answered is remembered (who, when, what, the reason of a refusal), without the texts and values that were in it.
//
// A source is `{ name, list(for?) → { ok, items }, decide({ id, decision, by, item }) → { ok, error? }, rules? }`. An item is
//   { id, module: { en, fr }, kind, title: { en, fr }, agent?, person?, session?, reason?, text?, facts: [{ label, was?, now }], files?, why?, at?, expiresAt?, turn? }
// `list` is given `{ viewer: { person } }` when it is for somebody's eyes: a source that knows rights then leaves out what this person may not answer (kybernos-db/access), and its `remembers(viewer)` says false to
// whom what was answered is not told; what they answered themselves they always see.
// with times in ms and every value exactly as it will be used. Two items with one `id` are one request seen through two doors: the first source keeps it. Another bundle joins through
// the register `Symbol.for('kybernos.approvals')` ({ version, open, sources }), made by whichever comes first.
//
// Only the person answers: the routes are strict about the origin and need the signed session, and an agent's call that names them is refused before it runs (approval-guard.mjs).

import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { createApprovalNonces } from './approval-guard.mjs'

export const SEAM = Symbol.for('kybernos.approvals')
export const DELAY_MS = 6000
export const DONE_MAX = 500
const DONE_SHOWN = 100
/** After this a line of what was answered only says who, when, which kind and what was decided. */
const DONE_DAYS = 365
const REASON_MAX = 300
const DECISIONS = ['allowed', 'allowed_turn', 'denied']
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const text = (v, max) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, max) : '')
const same = (s) => ({ en: s, fr: s })

/** The register, made if it is not there yet. */
export const register = () => (globalThis[SEAM] ??= { version: 1, open: false, sources: new Map() })

/** What the person read, in one word: an answer given to one content is worth nothing for another. */
const printOf = (item) => createHash('sha256').update(JSON.stringify([item.kind, item.title, item.text ?? null, item.facts, item.files ?? null, item.turn === true])).digest('base64url').slice(0, 22)

/**
 * `{ sources() → source[], file, now?, delayMs?, schedule?, nonces? }`; `file()` is where what was answered is kept. The operations are the routes' (index.js): `list`, `answer`, `stop`, `setRules`.
 */
export function createApprovalsThread ({ sources, file, now = () => Date.now(), delayMs = DELAY_MS, schedule = setTimeout, unschedule = clearTimeout, nonces = createApprovalNonces() }) {
  /** What was approved and has not left yet: key → { item, decision, by, at, timer }. */
  const leaving = new Map()
  /** What the page last saw waiting: a request that is gone at its deadline without an answer is told in « Done ». */
  const seen = new Map()
  let done = null

  const readDone = () => {
    if (done !== null) return done
    try { const v = JSON.parse(readFileSync(file(), 'utf8')); done = Array.isArray(v?.done) ? v.done.filter((d) => plain(d) && Number.isFinite(d.at)) : [] } catch (e) { done = [] }
    return done
  }
  const note = (item, outcome, extra = {}) => {
    const aged = now() - DONE_DAYS * 86400000
    done = [{ key: item.key, at: now(), source: item.source, module: item.module, kind: item.kind, title: item.title, agent: item.agent ?? null, ...(item.person === undefined ? {} : { person: item.person }), outcome, ...extra }, ...readDone()]
      .slice(0, DONE_MAX).map((d) => (d.at < aged ? { key: d.key, at: d.at, source: d.source, module: d.module, kind: d.kind, agent: d.agent, ...(d.person === undefined ? {} : { person: d.person }), outcome: d.outcome, by: d.by } : d))
    try {
      const to = file()
      mkdirSync(dirname(to), { recursive: true, mode: 0o700 })
      writeFileSync(to + '.tmp', JSON.stringify({ version: 1, done }), { mode: 0o600 })
      renameSync(to + '.tmp', to)
    } catch (e) { /* kept until this host stops: an answer is never refused for its record */ }
  }

  /** Every request of every source, once each: `{ items, unreachable: [source name] }`. A source that fails hides nobody else's. */
  const gather = async (viewer) => {
    const list = sources()
    const answers = await Promise.all(list.map(async (s) => { try { return await s.list(viewer === undefined ? undefined : { viewer }) } catch (e) { return { ok: false } } }))
    const items = []
    const ids = new Set()
    const unreachable = []
    for (const [i, a] of answers.entries()) {
      if (!plain(a) || a.ok !== true || !Array.isArray(a.items)) { unreachable.push(list[i].name); continue }
      for (const given of a.items) {
        if (!plain(given) || typeof given.id !== 'string' || ids.has(given.id.toLowerCase())) continue
        ids.add(given.id.toLowerCase())
        items.push({ ...given, source: list[i].name, key: list[i].name + ':' + given.id })
      }
    }
    return { items, unreachable }
  }
  const late = (item) => Number.isFinite(item.expiresAt) && item.expiresAt <= now()

  const list = async (viewer) => {
    const { items, unreachable } = await gather(viewer)
    const there = new Set(items.filter((i) => !late(i)).map((i) => i.key))
    for (const [key, item] of seen) {
      if (there.has(key) || unreachable.includes(item.source)) continue
      seen.delete(key)
      if (!leaving.has(key) && late(item)) note(item, 'expired')
    }
    const waiting = items.filter((i) => there.has(i.key))
    for (const i of waiting) seen.set(i.key, i)
    return {
      ok: true,
      now: now(),
      items: waiting.map((i) => {
        const go = leaving.get(i.key)
        return { ...i, nonce: nonces.issue(i.key + '#' + printOf(i)), ...(go === undefined ? {} : { leavesAt: go.at, decision: go.decision }) }
      }),
      unreachable,
      done: readDone().filter((d) => viewer === undefined || (typeof d.by?.id === 'string' && d.by.id === viewer.person?.id) || sources().find((s) => s.name === d.source)?.remembers?.(viewer) !== false).slice(0, DONE_SHOWN),
      rules: rules(),
    }
  }

  const carry = async (item, decision, by, reason) => {
    const source = sources().find((s) => s.name === item.source)
    let r
    try { r = source === undefined ? { ok: false, error: 'unknown' } : await source.decide({ id: item.id, decision, by, item }) } catch (e) { r = { ok: false, error: 'failed' } }
    const ok = plain(r) && r.ok === true
    const error = ok ? undefined : (plain(r) && typeof r.error === 'string' ? r.error.slice(0, 64) : 'failed')
    seen.delete(item.key)
    note(item, ok ? (decision === 'denied' ? 'denied' : 'approved') : 'failed', { ...(by === undefined ? {} : { by }), ...(reason === '' ? {} : { reason }), ...(error === undefined ? {} : { error }) })
    return ok ? { ok: true, state: decision } : { ok: false, error }
  }

  /** The delay is over: is it still the request the person read? */
  const leave = async (key) => {
    const go = leaving.get(key)
    if (go === undefined) return
    try {
      const { items, unreachable } = await gather()
      if (leaving.get(key) !== go) return // stopped while the sources were read
      const fresh = items.find((i) => i.key === key)
      const error = unreachable.includes(go.item.source) ? 'unreachable' : fresh === undefined || late(fresh) ? 'late' : printOf(fresh) !== printOf(go.item) ? 'changed' : null
      if (error !== null) { if (error === 'late') seen.delete(key); note(go.item, 'failed', { by: go.by, error }); return }
      await carry(fresh, go.decision, go.by, '')
    } finally { if (leaving.get(key) === go) leaving.delete(key) }
  }

  /** `{ key, decision, nonce, reason? }`: `{ ok, state: leaving, leavesAt }` for an approval, `{ ok, state: denied }` for a refusal, or `{ ok: false, error }`. */
  const answer = async (body, by) => {
    if (!plain(body) || typeof body.key !== 'string' || !DECISIONS.includes(body.decision)) return { ok: false, error: 'invalid_request' }
    if (leaving.has(body.key)) return { ok: false, error: 'leaving' }
    const { items, unreachable } = await gather()
    const item = items.find((i) => i.key === body.key)
    if (item === undefined) return { ok: false, error: unreachable.some((n) => body.key.startsWith(n + ':')) ? 'unreachable' : 'late' }
    if (late(item)) return { ok: false, error: 'late' }
    if (leaving.has(item.key)) return { ok: false, error: 'leaving' }
    if (body.decision === 'denied') return carry(item, 'denied', by, text(body.reason, REASON_MAX))
    if (body.decision === 'allowed_turn' && item.turn !== true) return { ok: false, error: 'invalid_request' }
    if (nonces.take(item.key + '#' + printOf(item), body.nonce) !== true) return { ok: false, error: 'not_from_page' }
    const at = now() + delayMs
    const timer = schedule(() => { leave(item.key).catch(() => {}) }, delayMs)
    leaving.set(item.key, { item, decision: body.decision, by, at, timer })
    return { ok: true, state: 'leaving', leavesAt: at, now: now() }
  }

  /** « Do not send », during the delay. */
  const stop = (body) => {
    const go = plain(body) && typeof body.key === 'string' ? leaving.get(body.key) : undefined
    if (go === undefined || go.at <= now()) return { ok: false, error: 'late' }
    unschedule(go.timer)
    leaving.delete(body.key)
    return { ok: true, state: 'waiting' }
  }

  /** The simple rules of the sources that have some: `{ products: { price, stock, sale, remove } }`. */
  const rules = () => Object.fromEntries(sources().filter((s) => plain(s.rules)).map((s) => { try { return [s.name, s.rules.view()] } catch (e) { return [s.name, null] } }))
  const setRules = (body, by) => {
    const s = plain(body) ? sources().find((x) => x.name === body.source && plain(x.rules)) : undefined
    if (s === undefined || !plain(body.rules)) return { ok: false, error: 'invalid_request' }
    try { s.rules.set(body.rules, by) } catch (e) { return { ok: false, error: 'failed' } }
    return { ok: true, rules: rules() }
  }

  /** The host is going: what has not left stays unanswered. */
  const close = () => { for (const go of leaving.values()) unschedule(go.timer); leaving.clear() }

  return { list, answer, stop, setRules, close }
}

// ── the three circuits that were there, as sources ───────────────────────────────────────────────────────────

const ms = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? t : undefined }
const fact = (en, fr, now) => (now === null || now === undefined || now === '' ? [] : [{ label: { en, fr }, now: same(String(now)) }])

const SENDS = {
  email: [{ en: 'E-mail', fr: 'E-mail' }, { en: 'Send an e-mail to ', fr: 'Envoyer un e-mail à ' }, { en: 'Subject', fr: 'Objet' }],
  reply: [{ en: 'E-mail', fr: 'E-mail' }, { en: 'Reply to ', fr: 'Répondre à ' }, { en: 'Subject', fr: 'Objet' }],
  call: [{ en: 'Phone', fr: 'Téléphone' }, { en: 'Call ', fr: 'Appeler ' }, { en: 'Keys to press', fr: 'Touches à composer' }],
  voice_capture: [{ en: 'Phone', fr: 'Téléphone' }, { en: 'Record your voice by calling ', fr: 'Enregistrer ta voix en appelant le ' }, null],
  spokesperson: [{ en: 'Phone', fr: 'Téléphone' }, { en: 'Change what your number says: ', fr: 'Changer ce que dit ton numéro : ' }, { en: 'Greeting', fr: 'Accueil' }],
}
/** The e-mails, replies and calls the server holds (outbound-approvals.mjs). Its own one-time value goes with the item read just before the answer. */
export const sendsSource = (outbound) => ({
  name: 'sends',
  async list () {
    const r = await outbound.list()
    if (r.ok !== true) return r
    return {
      ok: true,
      items: r.approvals.map((a) => {
        const [module, verb, subject] = SENDS[a.kind]
        return {
          id: a.id, module, kind: a.kind, title: { en: verb.en + a.to, fr: verb.fr + a.to },
          facts: [...fact('From', 'De', a.from), ...fact('To', 'À', a.to), ...(subject === null ? [] : fact(subject.en, subject.fr, a.subject)), ...fact('Price', 'Prix', a.priceText)],
          ...(a.text === null ? {} : { text: a.text }), files: a.attachments, expiresAt: ms(a.expiresAt), door: a.nonce,
          why: a.kind === 'spokesperson' ? { en: 'it speaks in your name.', fr: 'cela parle en ton nom.' } : { en: 'it leaves in your name.', fr: 'cela part en ton nom.' },
        }
      }),
    }
  },
  decide: ({ id, decision, item }) => outbound.decide({ id, decision, ...(decision === 'denied' ? {} : { nonce: item.door }) }),
})

const ACTS = {
  shell: { en: 'Run a command', fr: 'Lancer une commande' }, write: { en: 'Write a file', fr: 'Écrire un fichier' }, edit: { en: 'Change a file', fr: 'Modifier un fichier' },
  connector: { en: 'Use a connected app', fr: 'Utiliser une app connectée' }, other: { en: 'Do an action', fr: 'Faire une action' },
}
const COMPUTER = { en: 'Cloud computer', fr: 'Ordinateur cloud' }
const AUTOMATION = { en: 'Automations', fr: 'Automatisations' }
/**
 * What the person's cloud computers ask, their automations and the missions handed to them. The platform tells it by two doors (every computer at once, and each computer's own list): one
 * request keeps one id. `computers()` → `[{ id, name }]`; `publish` is computers-publish.mjs, `missions` createComputerAsks (computer-turn.mjs).
 */
export const computersSource = ({ computers, publish, missions }) => ({
  name: 'computers',
  async list () {
    const known = await computers()
    if (known === null) return { ok: false }
    const nameOf = (id) => known.find((c) => c.id.toLowerCase() === String(id).toLowerCase())?.name ?? ''
    const [all, ...each] = await Promise.all([missions.listAll(), ...known.map((c) => publish.approvals(new Map([['computerId', c.id]])))])
    if (all.ok !== true && each.every((r) => r.ok !== true)) return { ok: false }
    const item = (a, module, computer, door) => ({
      id: a.id, module, kind: a.kind, title: ACTS[a.kind] ?? ACTS.other, text: a.summary, facts: fact('Computer', 'Ordinateur', nameOf(computer)), at: ms(a.createdAt), expiresAt: ms(a.expiresAt),
      why: { en: 'the action leaves the computer.', fr: 'l’action sort de l’ordinateur.' }, door,
    })
    return {
      ok: true,
      items: [
        ...each.flatMap((r, i) => (r.ok === true ? r.approvals.filter((a) => a.state === 'pending').map((a) => item(a, AUTOMATION, known[i].id, known[i].id)) : [])),
        ...(all.ok === true ? all.approvals.map((a) => ({ ...item(a, COMPUTER, a.computerId, null), turn: true })) : []),
      ],
    }
  },
  decide: ({ id, decision, item }) => (item.door === null ? missions.decide({ id, decision }) : publish.decide({ computerId: item.door, id, decision })),
})

/** The connected apps a chat set to « never ask » wants to use (connector-ask.mjs). The question's own words say what would happen. */
export const connectorsSource = (asks) => ({
  name: 'connectors',
  list: () => ({
    ok: true,
    items: asks.all().map((p) => ({
      id: p.id, ...(p.agent === undefined ? { module: { en: 'Connected apps', fr: 'Apps connectées' }, kind: 'connector', title: ACTS.connector } : { module: { en: 'AI agents', fr: 'Agents IA' }, kind: 'rule', title: ACTS.other, agent: p.agent }), text: p.text, facts: [], session: p.sessionId === '' ? null : p.sessionId, at: p.at, expiresAt: p.until, turn: p.turn === true,
      why: p.agent === undefined ? { en: 'the app acts for real.', fr: 'l’app agit pour de vrai.' } : { en: 'a rule or the budget of this agent asks for your yes.', fr: 'une règle ou le budget de cet agent demande ton accord.' },
    })),
  }),
  decide: ({ id, decision }) => { const r = asks.answer(id, decision === 'denied' ? 'reject' : decision === 'allowed_turn' ? 'allow_turn' : 'allow'); return r.ok ? r : { ok: false, error: r.error === 'unknown' ? 'late' : r.error } },
})
