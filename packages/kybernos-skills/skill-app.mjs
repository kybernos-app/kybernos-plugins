// The routes of the Skills app (kybernos-db/screens/skills.html), beside those the Skills page already has: the list as the app shows it, the text and its versions, the skills of a repository,
// what Kaby drafts, and what an agent asks to install. index.js hands over what it does already (install, create, delete, audits…) and wraps its installs with `gate`.
//
// The business rules (kybernos-db, modules/rules.mjs) are read through its seam: without that bundle there is no rule and no model, and everything else works.

import { createHash, randomBytes } from 'node:crypto'
import { readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { acceptProposal, appendAudit, discardProposal, isSensitive, kyDir, listLearned, readLedger } from './learned.mjs'
import { scriptFiles } from './team-skills.mjs'
import { backTo, forget, idleSince, noteSource, observe, observeAll, readDesk, readHead, saveText, skillPage, usesOf, withDesk } from './skill-desk.mjs'
import { checksOf, draftEdit, draftNew, readTurns, searchWords, tryOut } from './skill-kaby.mjs'

export const APP_LIMITS = Object.freeze({ repoSkills: 40, atOnce: 6, found: 6, asks: 10, askDays: 30, titleMax: 60 })
const DAY = 86400000
const APPROVALS = Symbol.for('kybernos.approvals')
const SKILLS = Symbol.for('kybernos.skills')
const SOURCE_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\/[A-Za-z0-9._-]+$/
const line = (v, n) => (typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '')
const shaOf = (text) => createHash('sha256').update(text).digest('hex')
const db = () => { try { const s = globalThis[Symbol.for('kybernos.db')]; return s !== null && typeof s === 'object' ? s : null } catch (e) { return null } }

/** `owner/repo`, and the folder when the address names one, from what a person pastes. Null when it is not a repository. */
export function repoOf (text) {
  const t = String(text).trim()
  const m = /(?:^|\s|\/\/|@)(?:www\.)?github\.com[/:]([\w.-]+)\/([\w.-]+)(?:\/(?:tree|blob)\/[^/\s]+\/([^\s?#]+))?/i.exec(t) ?? (/^[\w-]+\/[\w.-]+$/.test(t) ? /^([\w-]+)\/([\w.-]+)$/.exec(t) : null)
  if (m === null) return null
  const source = m[1] + '/' + m[2].replace(/\.git$/, '')
  return SOURCE_RE.test(source) ? { source, folder: (m[3] ?? '').replace(/\/?SKILL\.md$/i, '').replace(/\/+$/, '') } : null
}
/** Does this text lead the assistant to run commands on the computer? A fact of the text: a block of commands, a script it calls, or a program it says it needs. */
export const runsCommands = (text) => /^\s*```\s*(?:bash|sh|shell|zsh|console|powershell|python|py|js|javascript)\b/im.test(text) || /\bscripts\/[\w.-]+\.(?:sh|py|js|mjs|ts|rb|ps1)\b/i.test(text) || /^\s*(?:allowed-tools:.*\bBash\b|bins:)/m.test(text)
const verdictOf = (audits) => (audits.some((a) => a.status === 'fail') ? 'fail' : audits.some((a) => a.status === 'warn') ? 'warn' : audits.length > 0 ? 'pass' : 'none')
/** Runs `fn` over a list, a few at a time, in order. */
async function each (list, n, fn) {
  const out = new Array(list.length)
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const at = i++; out[at] = await fn(list[at], at) } }))
  return out
}

/**
 * `api` is index.js's: `{ dsh(), catalogue(sessionId), entry({ root, name, sessionId }), install, create, toggle, preview, files(source), read(source, path), audit, search, cover(name), invalidate(sessionId) }`.
 */
export function makeSkillApp (api, { now = () => Date.now(), model = () => db()?.ask } = {}) {
  const ask = async (prompt) => { try { const f = model(); return typeof f === 'function' ? await f(prompt) : null } catch (e) { return null } }
  const rules = () => { const r = db()?.rules?.skills; return r !== null && typeof r === 'object' && typeof r.check === 'function' ? r : null }

  // ── the rules, before an install ───────────────────────────────────────────────────────────────────────────
  /** The facts the active rules look at, and no other: an audit or a count that no rule needs is not fetched. `null` when one of them cannot be known. */
  const auditOf = async (source, name) => { const a = await api.audit(source, name); return a.ok === true ? verdictOf(a.audits) : null }
  const installsOf = async (source, name) => { const s = await api.search(name, 50); return s.ok === true ? s.skills.find((x) => x.source === source && x.name === name)?.installs ?? 0 : null }
  const factsFor = async (needs, { name, source = '', kind, text, files }) => {
    const facts = { name, origin: kind === 'github' ? 'public' : kind, github: kind === 'github', source }
    if (needs.includes('runs')) {
      let t = text
      if (t === undefined && Array.isArray(files)) t = files.map((f) => String(f?.content ?? '')).join('\n')
      if (t === undefined && kind === 'github') { const p = await api.preview(source, name, 256 * 1024); if (p.ok !== true) return null; t = p.found === true ? p.text : '' }
      if (t === undefined) return null
      facts.runs = runsCommands(t) || (Array.isArray(files) && scriptFiles(files.filter((f) => typeof f?.path === 'string')).length > 0)
    }
    if (needs.includes('audit')) {
      if (kind !== 'github') facts.audit = 'none'
      else { facts.audit = await auditOf(source, name); if (facts.audit === null) return null }
    }
    if (needs.includes('installs')) {
      if (kind !== 'github') facts.installs = null
      else { facts.installs = await installsOf(source, name); if (facts.installs === null) return null }
    }
    return facts
  }
  /** Null when nothing prevents it, else `{ error, rule }`. A rule whose facts cannot be read stops: letting it through would be a rule that sleeps. */
  const gate = async (what, by = 'you', look = false) => {
    const r = rules()
    if (r === null) return null
    try {
      const needs = r.needs()
      if (needs === null) return null
      const facts = await factsFor(needs, what)
      if (facts === null) return { ok: false, error: 'rule_facts' }
      const stop = r.check(facts, by, { look })
      return stop === null ? null : { ok: false, error: 'rule', rule: stop }
    } catch (e) { return { ok: false, error: 'rule_facts' } }
  }
  const note = (act, skill, more = {}) => { try { appendAudit(api.dsh(), { act, skill, by: 'you', mode: 'manual', ...more }, now()) } catch (e) { /* the skill is there: its line is not worth failing for */ } }
  /** What the rules do once a skill is there: they look at the same facts, those that can still be read. */
  const saved = (what, by, text) => {
    const r = rules()
    if (typeof r?.saved !== 'function') return
    factsFor(['audit', 'installs'], { ...what, text }).then((f) => r.saved({ ...(f ?? { name: what.name, origin: what.kind === 'github' ? 'public' : what.kind, github: what.kind === 'github' }), runs: runsCommands(text) }, by)).catch(() => {})
  }
  /** Every way to install goes through here: the rules, the install itself, then where it came from and its line in the journal. */
  const installed = async (what, by, run) => {
    const stop = await gate(what, by)
    if (stop !== null) return stop
    const done = await run()
    if (done?.ok !== true) return done
    const dsh = api.dsh()
    try {
      const file = done.skill?.file ?? join(done.skill?.root ?? join(dsh, 'skills'), what.name, 'SKILL.md')
      if (what.kind === 'github') {
        noteSource(dsh, what.name, what.source, now())
        // what the rules say of the skills that are there; the install does not wait for it
        Promise.all([auditOf(what.source, what.name), installsOf(what.source, what.name)]).then(([audit, installs]) => noteSource(dsh, what.name, what.source, now(), { ...(audit === null ? {} : { audit }), ...(installs === null ? {} : { installs }) })).catch(() => {})
      }
      const ver = observe(dsh, what.name, readFileSync(file, 'utf8'), { by: 'you', why: what.update === true ? 'updated' : 'installed', now: now() })
      note('installed', what.name, { ver, note: what.kind === 'github' ? what.source : what.kind })
      try { saved(what, by, readFileSync(file, 'utf8')) } catch (e) { /* what a rule does next is its own to tell */ }
    } catch (e) { /* installed all the same */ }
    return done
  }

  // ── what the app lists ─────────────────────────────────────────────────────────────────────────────────────
  /** The skills Kybernos put on this computer itself (seed-skills.mjs of the bundles): they are in a folder the person may write, and they did not write them. */
  const seededNow = () => { try { const s = JSON.parse(readFileSync(join(kyDir(api.dsh()), 'seeded-skills.json'), 'utf8')).skills; return new Set(s !== null && typeof s === 'object' ? Object.keys(s) : []) } catch (e) { return new Set() } }
  const originOf = (e, desk, ledger, seeded) => (ledger.learned[e.name] !== undefined && e.writable ? 'learned' : e.teamVersion !== null && e.teamVersion !== undefined ? 'team' : e.catalogueHash ? 'verified' : desk.skills[e.name]?.from ? 'public' : e.writable && !seeded.has(e.name) ? 'mine' : 'shipped')
  const asksOf = (state) => state.asks.filter((a) => now() - a.at < APP_LIMITS.askDays * DAY)
  /** Does an installed skill lead to commands? Its text is read again only when the file moved. */
  const texts = new Map()
  const runsOf = (e) => {
    try {
      const at = statSync(e.file).mtimeMs
      const had = texts.get(e.file)
      if (had?.at === at) return had.runs
      const runs = runsCommands(readFileSync(e.file, 'utf8'))
      texts.set(e.file, { at, runs })
      return runs
    } catch (err) { return false }
  }
  /** The skills as the rules read them (`kybernos.skills`): the last list made, made again behind. */
  let rows = null
  const rowsNow = () => { if (rows === null || now() - rows.at > 60000) { rows = { at: now(), list: rows?.list ?? [] }; list().catch(() => {}) } return rows.list }
  const list = async (sessionId) => {
    const dsh = api.dsh()
    const cat = await api.catalogue(sessionId)
    const seen = new Set()
    // one line per name: the skill the agents read comes first in the catalogue, the one it hides is on the Skills page
    const entries = cat.skills.slice().sort((a, b) => Number(b.active) - Number(a.active)).filter((e) => !seen.has(e.name) && seen.add(e.name))
    const desk = observeAll(dsh, entries, now())
    const ledger = readLedger(dsh)
    const seeded = seededNow()
    const out = {
      ok: true,
      skills: entries.map((e) => {
        const l = ledger.learned[e.name]
        const s = desk.skills[e.name]
        const used = usesOf(desk, ledger, e.name, now())
        return {
          name: e.name, title: s?.title ?? null, root: e.root, folder: e.folder ?? e.file, description: e.description, whenToUse: e.whenToUse, active: e.active, writable: e.writable, modifiedAt: e.modifiedAt,
          origin: originOf(e, desk, ledger, seeded), source: s?.from?.source ?? null, ver: e.writable ? s?.versions.at(-1)?.n ?? 1 : null, ...used, idle: Math.max(0, Math.floor((now() - idleSince(desk, e.name, used.last)) / DAY)), runs: runsOf(e), cover: api.cover(e.name),
          teamVersion: e.teamVersion ?? null, teamModified: e.teamModified === true, catalogueHash: e.catalogueHash ?? null,
          ...(l === undefined ? {} : { alone: l.by === 'kaby' && l.mode === 'auto' && l.reviewed !== true, score: Number.isFinite(l.score) ? l.score : null, shared: l.sharedAt !== null && l.sharedAt !== undefined, chats: l.uses }),
        }
      }),
      roots: cat.roots.map((r) => ({ path: r.path, writable: r.writable })),
      asks: asksOf(desk).map(({ sha, ...a }) => a),
      model: typeof model() === 'function',
    }
    rows = { at: now(), list: out.skills.map((s) => ({ name: s.name, title: s.title ?? s.name, active: s.active, origin: s.origin, github: s.source !== null, runs: s.runs, audit: desk.skills[s.name]?.from?.audit, installs: desk.skills[s.name]?.from?.installs, since: idleSince(desk, s.name, s.last) })) }
    return out
  }
  const page = async (body) => {
    const found = await api.entry(body)
    return found.ok === true ? skillPage(api.dsh(), found.entry, now()) : found
  }
  const changed = (entry, done, act, sessionId) => {
    if (done.ok === true && done.same !== true) { note(act, entry.name, { ver: done.ver, kind: readLedger(api.dsh()).learned[entry.name]?.kind }); api.invalidate(sessionId) }
    return done
  }
  const setTitle = (name, title) => withDesk(api.dsh(), (_, of) => { const s = of(name); if (title === '') delete s.title; else s.title = title })
  const save = async (body) => {
    const found = await api.entry(body)
    if (found.ok !== true) return found
    if (found.entry.writable === true && typeof body.title === 'string') setTitle(found.entry.name, line(body.title, APP_LIMITS.titleMax))
    const dsh = api.dsh()
    return changed(found.entry, saveText(dsh, found.entry, { description: body.description, whenToUse: body.whenToUse, body: body.body, rev: body.rev, by: body.with === 'kaby' ? 'kaby' : 'you', why: body.with === 'kaby' ? 'with_kaby' : 'edited', sensitive: isSensitive(dsh), now: now() }), 'edited', body.sessionId)
  }
  const back = async (body) => {
    const found = await api.entry(body)
    return found.ok !== true ? found : changed(found.entry, backTo(api.dsh(), found.entry, body.ver, now()), 'reverted', body.sessionId)
  }
  /** A skill written here, by hand or with Kaby: the same create as the Skills page, checked before it is on the disk. */
  const make = async (body) => {
    const dsh = api.dsh()
    const c = checksOf({ name: String(body.name), description: String(body.description ?? ''), body: String(body.body ?? '') }, [], isSensitive(dsh))
    if (c.blocking !== null) return { ok: false, error: c.blocking, hits: c.hits }
    const done = await api.create({ name: body.name, description: body.description, body: body.body, sessionId: body.sessionId })
    if (done.ok !== true) return done
    const withKaby = body.with === 'kaby'
    const title = line(body.title, APP_LIMITS.titleMax)
    if (title !== '') setTitle(done.skill.name, title)
    let ver = 1
    try { ver = observe(dsh, done.skill.name, readFileSync(done.skill.file, 'utf8'), { by: withKaby ? 'kaby' : 'you', why: withKaby ? 'written_kaby' : 'written', now: now() }) } catch (e) { /* its first version is taken at the next look */ }
    note('written', done.skill.name, { ver, note: withKaby ? 'kaby' : 'hand' })
    if (body.active === false) { await api.toggle({ root: done.skill.root, name: done.skill.name, active: false, sessionId: body.sessionId }); done.skill.active = false }
    return done
  }

  // ── a repository, and what is found for a need ─────────────────────────────────────────────────────────────
  const facts = async (source, name, text, extra) => {
    const a = await api.audit(source, name)
    const stop = await gate({ name, source, kind: 'github', text }, 'you', true)
    return { source, name, ...extra, audits: a.ok === true ? a.audits : null, runs: runsCommands(text), stop }
  }
  const repo = async (given) => {
    const at = repoOf(given)
    if (at === null) return { ok: false, error: 'invalid_source' }
    const tree = await api.files(at.source)
    if (tree.ok !== true) return tree
    const all = tree.files.filter((p) => !p.split('/').includes('..') && (at.folder === '' || p === at.folder + '/SKILL.md' || p.startsWith(at.folder + '/')))
    // a repository often ships the same skill again for other tools, in hidden folders: the plain one is read first and kept
    const paths = all.slice().sort((a, b) => Number(/(^|\/)\./.test(a)) - Number(/(^|\/)\./.test(b)) || (a < b ? -1 : 1)).slice(0, APP_LIMITS.repoSkills)
    const seen = new Set()
    const read = await each(paths, APP_LIMITS.atOnce, async (path) => {
      const got = await api.read(at.source, path)
      if (got.ok !== true) return got
      const fm = readHead(got.text)
      const name = line(fm.name, 80)
      if (name === '' || line(fm.description, 1024) === '' || seen.has(name)) return null
      seen.add(name)
      return facts(at.source, name, got.text, { description: line(fm.description, 400), check: got.check })
    })
    const failed = read.find((r) => r !== null && r.ok === false)
    const skills = read.filter((r) => r !== null && r.ok !== false)
    if (skills.length === 0 && failed !== undefined) return failed
    return { ok: true, source: at.source, skills, more: Math.max(0, all.length - paths.length), partial: failed !== undefined }
  }
  const find = async (need) => {
    const t = line(need, 1200)
    if (t.length < 2) return { ok: false, error: 'query_too_short' }
    const words = await searchWords({ ask, need: t })
    const answers = await each(words, 3, (q) => api.search(q, 12))
    const good = answers.filter((a) => a.ok === true)
    if (good.length === 0) return answers[0]
    const seen = new Set()
    const hits = good.flatMap((a) => a.skills.slice(0, 5)).filter((s) => typeof s.source === 'string' && SOURCE_RE.test(s.source) && !seen.has(s.source + '/' + s.name) && seen.add(s.source + '/' + s.name)).slice(0, APP_LIMITS.found * 2)
    const read = await each(hits, APP_LIMITS.atOnce, async (s) => { const p = await api.preview(s.source, s.name, 256 * 1024); return p.ok === true && p.found === true ? facts(s.source, s.name, p.text, { description: line(p.description, 400), check: p.check, installs: s.installs }) : null })
    return { ok: true, words, skills: read.filter((r) => r !== null).slice(0, APP_LIMITS.found) }
  }

  // ── Kaby ───────────────────────────────────────────────────────────────────────────────────────────────────
  const existing = async (sid) => { try { return (await api.catalogue(sid)).skills.map((s) => ({ name: s.name, description: s.description })) } catch (e) { return [] } }
  const kaby = async (body) => {
    const turns = readTurns(body.turns)
    const lang = body.lang === 'fr' ? 'fr' : 'en'
    const sensitive = isSensitive(api.dsh())
    if (body.op === 'try' && typeof body.text === 'string') return tryOut({ ask, text: body.text, lang })
    if (turns.length === 0) return { ok: false, error: 'nothing_asked' }
    if (body.op === 'new') return draftNew({ ask, turns, existing: await existing(body.sessionId), lang, sensitive })
    if (body.op !== 'edit') return { ok: false, error: 'bad_op' }
    const p = await page(body)
    if (p.ok !== true) return p
    if (p.editable !== true) return { ok: false, error: 'not_writable' }
    const done = await draftEdit({ ask, name: p.name, text: p.text, turns, lang, sensitive })
    return done.ok === true && done.draft !== undefined ? { ...done, rev: p.rev, ver: p.versions[0]?.n ?? 1 } : done
  }

  // ── what an agent asks to install ──────────────────────────────────────────────────────────────────────────
  /** The agent's request: read and checked now, installed only once the person has said yes. */
  const request = async ({ source, skill, reason, sessionId }) => {
    const at = repoOf(source)
    if (at === null) return { ok: false, error: 'invalid_source' }
    if ((await existing(sessionId)).some((s) => s.name === skill)) return { ok: false, error: 'already_installed' }
    const p = await api.preview(at.source, skill, 256 * 1024)
    if (p.ok !== true) return p
    if (p.found !== true) return { ok: false, error: 'skill_not_in_repo' }
    const stop = await gate({ name: skill, source: at.source, kind: 'github', text: p.text }, 'kaby')
    if (stop !== null) return stop
    const a = await api.audit(at.source, skill)
    return withDesk(api.dsh(), (state) => {
      state.asks = asksOf(state)
      const same = state.asks.find((x) => x.source === at.source && x.name === skill)
      if (same !== undefined) return { ok: true, state: 'pending', id: same.id, name: skill }
      if (state.asks.length >= APP_LIMITS.asks) return { ok: false, error: 'too_many_pending' }
      const id = 'i_' + randomBytes(5).toString('hex')
      state.asks.unshift({ id, name: skill, source: at.source, reason: line(reason, 300), description: line(p.description, 400), audits: a.ok === true ? a.audits : null, runs: runsCommands(p.text), sha: shaOf(p.text), sessionId: line(sessionId, 80), at: now() })
      return { ok: true, state: 'pending', id, name: skill }
    })
  }
  const answer = async ({ id, yes, by = 'you' }) => {
    const dsh = api.dsh()
    const a = asksOf(readDesk(dsh)).find((x) => x.id === id)
    if (a === undefined) return { ok: false, error: 'late' }
    const drop = () => withDesk(dsh, (state) => { state.asks = state.asks.filter((x) => x.id !== id) })
    if (yes !== true) { drop(); note('discarded', a.name, { note: a.source }); return { ok: true, name: a.name } }
    const done = await installed({ name: a.name, source: a.source, kind: 'github' }, by, async () => {
      const got = await api.install({ source: a.source, name: a.name })
      if (got.ok !== true) return got
      // what is installed is what was read: a repository changed since is not installed on that yes
      let text = ''
      try { text = readFileSync(got.skill.file, 'utf8') } catch (e) { /* not the text that was read */ }
      if (shaOf(text) === a.sha) return got
      rmSync(got.skill.folder ?? join(got.skill.root, a.name), { recursive: true, force: true })
      api.invalidate()
      return { ok: false, error: 'changed_since' }
    })
    if (done.ok === true || ['already_installed', 'changed_since'].includes(done.error)) drop()
    return done
  }

  // ── « To approve », with the other modules ─────────────────────────────────────────────────────────────────
  const MODULE = { en: 'Skills', fr: 'Skills' }
  const both = (en, fr) => ({ en, fr })
  const auditWords = (l) => (l === null ? both('Could not be read', 'N’ont pas pu être lus') : l.length === 0 ? both('None published', 'Aucun publié') : both(l.filter((a) => a.status === 'pass').length + ' passed of ' + l.length, l.filter((a) => a.status === 'pass').length + ' réussis sur ' + l.length))
  const source = {
    name: 'skills',
    async list ({ viewer } = {}) {
      if (viewer !== undefined && !admin(viewer.person)) return { ok: true, items: [] }
      const dsh = api.dsh()
      const learned = await listLearned({ dsh, existing: await existing(undefined), now: now() })
      return { ok: true, items: [
        ...asksOf(readDesk(dsh)).map((a) => ({
          id: a.id, module: MODULE, kind: 'skill_install', title: both('Install the skill ' + a.name, 'Installer le skill ' + a.name), agent: 'Kaby', session: a.sessionId === '' ? undefined : a.sessionId, reason: a.reason, text: a.description,
          facts: [{ label: both('Repository', 'Dépôt'), now: both('github.com/' + a.source, 'github.com/' + a.source) }, { label: both('Security checks', 'Contrôles de sécurité'), now: auditWords(a.audits) }, { label: both('Can run commands', 'Peut lancer des commandes'), now: a.runs ? both('Yes', 'Oui') : both('No', 'Non') }],
          why: both('Kaby never installs a skill on its own.', 'Kaby n’installe jamais un skill seul.'), at: a.at, expiresAt: a.at + APP_LIMITS.askDays * DAY, turn: false,
        })),
        ...learned.proposals.map((p) => ({
          id: p.id, module: MODULE, kind: 'skill_suggestion', agent: 'Kaby', text: p.kind === 'improve' ? p.add : p.description + '\n\n' + p.body,
          title: p.kind === 'improve' ? both('Improve the skill ' + p.target, 'Améliorer le skill ' + p.target) : both('New skill: ' + p.name, 'Nouveau skill : ' + p.name), reason: p.reason,
          facts: Number.isFinite(p.score?.total) ? [{ label: both('Confidence', 'Confiance'), now: both(String(p.score.total), String(p.score.total)) }] : [], at: Date.parse(p.createdAt) || now(), turn: false,
        })),
      ] }
    },
    remembers: ({ person }) => admin(person),
    async decide ({ id, decision, by }) {
      if (!admin(by)) return { ok: false, error: 'forbidden' }
      if (String(id).startsWith('i_')) return answer({ id, yes: decision === 'allowed' })
      const dsh = api.dsh()
      const done = decision === 'allowed' ? await acceptProposal({ dsh, id, existing: await existing(undefined), now: now() }) : await discardProposal({ dsh, id, now: now() })
      if (done.ok === true && decision === 'allowed') api.invalidate()
      return done
    },
  }
  /** Skills act for the whole computer: with rights on, they are an administrator's to answer for. */
  const admin = (person) => { const f = db()?.administrator; return typeof f !== 'function' || f(person) === true }
  /** « To approve » and the rules of kybernos-db find this app through `globalThis`: a bundle never imports another. */
  const join1 = () => {
    const reg = globalThis[APPROVALS] ??= { version: 1, open: false, sources: new Map() }
    reg.sources.set(source.name, source)
    const seam = Object.freeze({ version: 1, rows: rowsNow })
    globalThis[SKILLS] = seam
    return () => { if (reg.sources.get(source.name) === source) reg.sources.delete(source.name); if (globalThis[SKILLS] === seam) delete globalThis[SKILLS] }
  }

  return { list, page, save, back, make, repo, find, kaby, request, answer, gate, installed, source, join: join1, note, forget: (name) => { note('deleted', name); forget(api.dsh(), name) } }
}

/** The tool an agent asks an install with. It always waits for the person. */
export const installTool = (request, sessionOf) => ({
  name: 'skill_install',
  description: 'Asks the person to install a skill from a public GitHub repository. Nothing is installed by this call: the request waits for their yes, with the security checks of the skill. Use it when a skill that skill_scout found, or that the person named, would help with what they asked.',
  parameters: { type: 'object', additionalProperties: false, properties: { source: { type: 'string', description: 'The repository, as owner/repo.' }, skill: { type: 'string', description: 'The name of the skill in that repository.' }, reason: { type: 'string', description: 'One short sentence: what it will help with.' } }, required: ['source', 'skill', 'reason'] },
  output: { schema: { type: 'object' }, render: (args, v) => [{ type: 'text', text: v.ok === true ? 'Asked: “' + v.name + '” waits for the person\'s yes in To approve. It is NOT installed.' : v.error === 'rule' ? 'Not asked: a rule of the person prevents it (“' + String(v.rule?.phrase ?? '') + '”). Tell them, and do not look for a way around it.' : 'Not asked: ' + String(v.error).replace(/_/g, ' ') + '.' }] },
  async execute (args, exec) {
    const s = (k) => (args !== null && typeof args === 'object' && typeof args[k] === 'string' ? args[k] : '')
    return request({ source: s('source'), skill: s('skill'), reason: s('reason'), sessionId: sessionOf(exec) })
  }
})
