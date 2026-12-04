// kybernos-vault — the tools the model can call, and the approval of each use. Pure host logic over an injected Hands client: no engine import, tested over fakes.
//
//   vault_list   the entries, summaries only (id, kind, name, sites, the fields that can be injected, card brand and last four digits): no value, no note
//   vault_http   one HTTP request to a site the entry is saved for; the secret is injected and hidden INSIDE Hands
//   vault_run    one command (an argv, never a shell line) with secrets of the entry in its environment; its output comes back hidden
//
// The model only ever passes ENTRY IDS and never a value. `tools/pre-execute` cannot rewrite the arguments of someone else's tool, which is why these are our own tools.
//
// The approval. The first use of an entry in a task puts the engine's own card (`{ kind: 'ask' }`, the same card as the guard's) in front of the owner; the gate leaves a
// one-use grant for that exact call (`exec.callId`) and `execute` refuses without it, so a session where the gate is not registered ends in « not approved », never in a
// silent use. An approved `vault_http` covers that entry and that site for the rest of the task; an approved `vault_run` covers that exact command. A new message of the owner
// starts a new task (`tasks.begin`), and everything approved before is forgotten. A refusal or a timeout of the card is the engine's own clean error result.
//
// Every result is `{ ok, status, … }` with status `done`, `refused`, `held`, `not_approved`, `locked`, `uncertain` or `error`: a refusal is never an exception and never holds a value.
import { createHash } from 'node:crypto'
import { check } from './vault-checker.mjs'

export const TOOLS = Object.freeze({ list: 'vault_list', http: 'vault_http', run: 'vault_run' })
export const NAMES = new Set(Object.values(TOOLS))
const GRANT_MS = 60 * 60 * 1000 // an owner may take a while to answer a card
const APPROVAL_MS = 8 * 60 * 60 * 1000 // a task that lasts longer than this asks again
const MAX_CHATS = 200
const SHOWN = 300
const SHOWN_COMMAND = 900
const COMMAND_HEAD = 560
const COMMAND_TAIL = 300
const FIELDS = { login: ['username', 'password'], apikey: ['value'], secret: ['value'], card: [] }

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const clip = (v, n = SHOWN) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)
const sha = (text) => createHash('sha256').update(text).digest('hex').slice(0, 32)

/** What each chat has allowed, until its owner speaks again. `chat` is the top of a parentSession chain (a sub-agent works inside its parent's task). */
export function createTasks ({ now = () => Date.now() } = {}) {
  const chats = new Map()
  const of = (chat) => {
    let c = chats.get(chat)
    if (c === undefined) {
      if (chats.size >= MAX_CHATS) chats.delete(chats.keys().next().value)
      c = { n: 1, approved: new Map() }
      chats.set(chat, c)
    }
    return c
  }
  return {
    /** The owner spoke: a new task. */
    begin (chat) { if (typeof chat === 'string' && chat !== '') { const c = of(chat); c.n += 1; c.approved.clear() } },
    approve (chat, key) { if (chat !== '') of(chat).approved.set(key, now()) },
    approved (chat, key) {
      const c = chats.get(chat)
      const at = c === undefined ? undefined : c.approved.get(key)
      return at !== undefined && now() - at <= APPROVAL_MS
    },
    label (chat) { return chat === '' ? null : chat.slice(0, 12) + '#' + of(chat).n },
    forget (chat) { chats.delete(chat) },
    size: () => chats.size
  }
}

/** Which sessions are in a turn that an automation started (nobody there to answer). The automation's message carries a request id that begins `kb-task-`. */
export function createRuns () {
  const runs = new Map()
  return {
    noteClaim (sid, turn, message) {
      try {
        if (typeof sid !== 'string' || sid === '') return
        const source = isObj(message) ? message.source : null
        const rpc = isObj(source) ? source.rpcId : undefined
        if (typeof rpc === 'string' && rpc.startsWith('kb-task-')) {
          runs.delete(sid)
          runs.set(sid, { turn: Number.isFinite(turn) ? turn : null })
          if (runs.size > MAX_CHATS) runs.delete(runs.keys().next().value)
          return
        }
        const run = runs.get(sid)
        if (run !== undefined && (run.turn === null || (Number.isFinite(turn) && turn > run.turn))) runs.delete(sid)
      } catch (e) { /* a note is never worth a turn */ }
    },
    isRun: (sid) => typeof sid === 'string' && runs.has(sid),
    forget: (sid) => { runs.delete(sid) }
  }
}

// ── the words of the card ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

const quote = (s) => (/^[A-Za-z0-9_\/.:=@%+,-]+$/.test(s) ? s : "'" + s.replace(/'/g, "'\\''") + "'")
/** A command as the card shows it: whole when it fits, else its start, its end and its full length (a harmless start cannot hide what comes last). */
export function showCommand (argv) {
  const flat = argv.map((a) => quote(String(a)).replace(/\r?\n/g, ' ↵ ')).join(' ')
  if (flat.length <= SHOWN_COMMAND) return flat
  return flat.slice(0, COMMAND_HEAD) + ' … ' + flat.slice(-COMMAND_TAIL) + ' [' + flat.length + ' characters]'
}

const where = (i) => {
  if (i.where === 'header') return { en: 'the header ' + clip(i.name, 60), fr: 'l’en-tête ' + clip(i.name, 60) }
  if (i.where === 'query') return { en: 'the address parameter ' + clip(i.name, 60), fr: 'le paramètre d’adresse ' + clip(i.name, 60) }
  return { en: 'the request body', fr: 'le corps de la requête' }
}

/** `{ en, fr }`: what the owner is asked. The same shape as the maquette's cards: the question, the thing, how long it lasts, what the assistant never sees. */
export function approvalText (kind, { entry, origin, args }) {
  const name = clip(entry.name, 80)
  if (kind === 'http') {
    const host = origin.replace(/^https?:\/\//, '')
    const method = String(args.method ?? 'GET').toUpperCase()
    const places = (Array.isArray(args.inject) ? args.inject : [args.inject]).filter(isObj)
    return {
      en: ['Use “' + name + '” to call ' + host + '?',
        '  What: ' + method + ' ' + clip(args.url),
        '  The secret goes in: ' + places.map((i) => where(i).en).join(', '),
        '  Lasts: this task only, this site only',
        'The assistant never sees the value: the vault adds it and hides it in the answer.'].join('\n'),
      fr: ['Utiliser « ' + name + ' » pour appeler ' + host + ' ?',
        '  Quoi : ' + method + ' ' + clip(args.url),
        '  Le secret va dans : ' + places.map((i) => where(i).fr).join(', '),
        '  Durée : cette tâche seulement, ce site seulement',
        'L’assistant ne voit jamais la valeur : le coffre l’ajoute et la masque dans la réponse.'].join('\n')
    }
  }
  const env = Object.entries(isObj(args.env) ? args.env : {}).map(([n, f]) => clip(n, 40) + ' ← ' + clip(f, 40))
  const cwd = typeof args.cwd === 'string' && args.cwd !== '' ? clip(args.cwd, 160) : null
  return {
    en: ['Run this command with “' + name + '”?',
      '  ' + showCommand(Array.isArray(args.argv) ? args.argv : []),
      ...(cwd === null ? [] : ['  In the folder: ' + cwd]),
      '  The secret goes in the environment: ' + (env.length === 0 ? 'nothing' : env.join(', ')),
      '  Lasts: this exact command, this task only',
      'The assistant never sees the value: the output comes back with it hidden.'].join('\n'),
    fr: ['Lancer cette commande avec « ' + name + ' » ?',
      '  ' + showCommand(Array.isArray(args.argv) ? args.argv : []),
      ...(cwd === null ? [] : ['  Dans le dossier : ' + cwd]),
      '  Le secret va dans l’environnement : ' + (env.length === 0 ? 'rien' : env.join(', ')),
      '  Durée : cette commande exacte, cette tâche seulement',
      'L’assistant ne voit jamais la valeur : la sortie revient avec la valeur masquée.'].join('\n')
  }
}

/** What an approval covers: an entry on a site (vault_http), or an exact command with its environment and folder (vault_run). */
export const approvalKey = (kind, entry, origin, args) => (kind === 'http'
  ? 'http|' + entry.id + '|' + origin
  : 'run|' + entry.id + '|' + sha(JSON.stringify([args.argv, isObj(args.env) ? Object.entries(args.env).sort() : [], args.cwd ?? null])))

const NEVER = {
  en: 'This chat is set to never ask, and using the vault needs the owner’s yes for each task. Tell the owner: they can switch the chat to ask, or do this step themselves. Do not try again.',
  fr: 'Cette conversation est réglée sur « ne jamais demander », et utiliser le coffre demande l’accord du propriétaire pour chaque tâche. Dis-le au propriétaire : il peut remettre la conversation sur « demander », ou faire cette étape lui-même. N’essaie pas à nouveau.'
}

// ── the tools ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const DONT_ECHO = 'Never print, echo, encode or log a secret value: it is hidden in what comes back, but anything transformed (reversed, split, hashed) cannot be hidden. '

export const DESCRIPTIONS = Object.freeze({
  vault_list: 'Lists the entries of the owner\'s vault that you may use: id, kind (login, apikey, secret, card), name, the websites each is saved for, and which fields can be injected. '
    + 'Never a value: you do not see passwords, keys or card numbers, and you cannot ask for them. Pass an entry id to vault_http or vault_run; the vault injects the value itself.',
  vault_http: 'Makes ONE HTTP request with a secret of the vault, without you ever seeing the secret. You give the entry id (or leave it out when exactly one entry is saved for the address), the request, '
    + 'and where the secret goes (`inject`: a header, a query parameter, or the body where you write {{secret}}). The vault adds the value, sends the request and hides the value in the answer. '
    + 'The address must be https (http only for an entry saved for an address on this computer) and its site must be one the entry is saved for: any other is refused and nothing is sent. '
    + 'A redirect to a site the entry is not saved for is not followed. The owner is asked the first time an entry is used in a task. The answer is capped. '
    + 'Results: status "done" (the website answered, look at its status code yourself: "sent" is not "worked"), "refused", "held" (a scheduled run: say what needs the owner), "not_approved", "locked", or "uncertain" (it may have reached the website: check before trying again, never repeat blindly).',
  vault_run: 'Runs ONE command (an argv list, never a shell line) with secrets of the vault in its environment, without you ever seeing them. `env` maps a variable name to a field of the entry (for example {"API_TOKEN": "value"}). '
    + DONT_ECHO + 'The secret is never on the command line, the environment holds only what you map, and the output is capped, with a timeout. The owner sees the exact command and is asked each time. '
    + 'Results: status "done" with the exit code and the hidden output, "refused", "held", "not_approved", "locked" or "uncertain" (it may have run: check before trying again).'
})

export const PARAMETERS = Object.freeze({
  vault_list: {
    kind: { type: 'string', enum: ['login', 'apikey', 'secret', 'card'], description: 'Only the entries of this kind.' },
    query: { type: 'string', description: 'Only the entries whose name or website contains this text.' }
  },
  vault_http: {
    entry: { type: 'string', description: 'The id of the entry (from vault_list). Optional when exactly one entry is saved for the address.' },
    method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'], description: 'The HTTP method. Default GET.' },
    url: { type: 'string', required: true, description: 'The full address (https). Its site must be one the entry is saved for.' },
    headers: { type: 'object', additionalProperties: true, description: 'Extra request headers, as an object of text values. Never put the secret here.' },
    body: { type: 'string', description: 'The request body (text). With inject.where "body", it holds {{secret}} where the value goes.' },
    inject: {
      type: 'object',
      required: true,
      additionalProperties: false,
      description: 'Where the vault puts the secret. {where: "header", name: "Authorization", template: "Bearer {{secret}}"} | {where: "query", name: "api_key"} | {where: "body"} with {{secret}} written in `body`. `field` picks the field of the entry (default: password of a login, value of a key); `{{username}}` and any other field name work in a template.',
      properties: {
        where: { type: 'string', enum: ['header', 'query', 'body'] },
        name: { type: 'string', description: 'The header or the query parameter (not used with "body").' },
        template: { type: 'string', description: 'Text around {{secret}}. Default: the value alone.' },
        field: { type: 'string', description: 'The field of the entry to inject.' }
      }
    },
    timeoutMs: { type: 'integer', description: 'Time allowed, in milliseconds (default 30000, at most 600000).' }
  },
  vault_run: {
    entry: { type: 'string', required: true, description: 'The id of the entry (from vault_list).' },
    argv: { type: 'array', required: true, items: { type: 'string' }, description: 'The command and its arguments, one string each. No shell line, no secret.' },
    env: { type: 'object', additionalProperties: true, description: 'Variable name -> field of the entry, for example {"API_TOKEN": "value"}.' },
    cwd: { type: 'string', description: 'The working folder.' },
    timeoutMs: { type: 'integer', description: 'Time allowed, in milliseconds (default 30000, at most 600000).' }
  }
})

const REFUSAL_OTHER = new Set(['already_used', 'uncertain', 'locked', 'hands_gone', 'hands_timeout', 'bad_request', 'not_allowed', 'not_implemented', 'wrong_key', 'damaged'])

/** A Hands failure, as a result the model can read. Never holds a value (Hands' errors are sentences, and the uncertain one is fixed). */
export function failureOf (e) {
  const code = typeof e?.code === 'string' ? e.code : 'error'
  const message = clip(e?.message ?? e, 400)
  if (code === 'locked' || code === 'wrong_key') return { ok: false, status: 'locked', message: 'The vault is locked or its key is not available. Ask the owner to unlock it in Settings › Vault.' }
  if (code === 'hands_gone' || code === 'hands_timeout' || code === 'uncertain') return { ok: false, status: 'uncertain', message: code === 'uncertain' ? message : 'The vault helper stopped before it answered. The request may have been made: check its result before trying again.' }
  if (code === 'already_used') return { ok: false, status: 'refused', code, message }
  if (code === 'bad_request') return { ok: false, status: 'error', code, message }
  if (REFUSAL_OTHER.has(code)) return { ok: false, status: 'error', code, message }
  return { ok: false, status: 'refused', code, message }
}

const summaryOf = (e) => {
  const out = { id: e.id, kind: e.kind, name: clip(e.name, 80), sites: Array.isArray(e.origins) ? e.origins : (typeof e.origin === 'string' && e.origin !== '' ? [e.origin] : []), fields: FIELDS[e.kind] ?? [], status: e.status ?? 'ok' }
  if (e.kind === 'card') {
    const last4 = /(\d{4})\s*$/.exec(String(e.hint ?? ''))
    out.card = { ...(typeof e.brand === 'string' ? { brand: e.brand } : {}), ...(last4 === null ? {} : { last4: last4[1] }) }
    out.note = 'A card is entered by the payment step, never by vault_http or vault_run.'
  }
  return out
}

/**
 * `hands()`: resolves to the client (`call(op, params, options)`); `chatOf(exec)`: the chat of a call ('' when unknown); `isUnattended(exec)`: nobody is there to answer;
 * `neverAsks(exec)`: the chat's approval policy is « never ask ». `log(line)` takes one line and never a value.
 */
export function createVaultTools ({ hands, chatOf = () => '', isUnattended = () => false, neverAsks = () => false, log = () => {}, now = () => Date.now(), tasks = createTasks({ now }) }) {
  const grants = new Map() // callId -> { key, at }: left by the gate for the exact call it asked about
  const say = (line) => { try { log(line) } catch (e) { /* a log line is never worth a call */ } }
  const callHands = async (op, params, options) => (await hands()).call(op, params, options)
  const entriesNow = async () => callHands('list', {}, { timeoutMs: 15_000 })
  const resultOf = (value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }]

  /** What a call of vault_http or vault_run is, once the checker has said yes; or the refusal to hand back. */
  async function prepare (kind, args, exec) {
    let entries
    try { entries = await entriesNow() } catch (e) { return { refusal: failureOf(e) } }
    const unattended = isUnattended(exec) === true
    const v = check({ entries, entryId: args.entry, url: kind === 'http' ? args.url : undefined, unattended })
    if (v.ok !== true) {
      if (v.held === true) say('held: a scheduled run asked for an entry (' + clip(args.entry ?? '', 40) + ')')
      return { refusal: { ok: false, status: v.held === true ? 'held' : 'refused', code: v.code, message: v.reason.en, reason: v.reason } }
    }
    return { entry: v.entry, origin: v.origin, key: approvalKey(kind, v.entry, v.origin, args), chat: chatOf(exec) }
  }

  async function use (kind, args, exec) {
    if (!isObj(args)) return { ok: false, status: 'error', message: 'The arguments are missing.' }
    const p = await prepare(kind, args, exec)
    if (p.refusal !== undefined) return p.refusal
    const callId = typeof exec?.callId === 'string' ? exec.callId : ''
    const grant = callId === '' ? undefined : grants.get(callId)
    if (callId !== '') grants.delete(callId)
    if (grant === undefined || grant.key !== p.key || now() - grant.at > GRANT_MS) {
      return { ok: false, status: 'not_approved', message: 'The owner was not asked, or did not allow this use. Nothing was used. If it matters, tell the owner what you wanted to do and why.' }
    }
    tasks.approve(p.chat, p.key)
    const useId = 'kb-vault-' + callId
    const task = tasks.label(p.chat)
    try {
      if (kind === 'http') {
        const timeoutMs = Number.isFinite(args.timeoutMs) ? args.timeoutMs : undefined
        const r = await callHands('http', {
          entryId: p.entry.id, useId, task, timeoutMs,
          request: { method: args.method ?? 'GET', url: args.url, headers: args.headers, body: args.body },
          inject: args.inject
        }, { timeoutMs: Math.min(timeoutMs ?? 30_000, 600_000) + 15_000 })
        return { ok: true, status: 'done', entry: { id: p.entry.id, name: clip(p.entry.name, 80) }, http: r }
      }
      const timeoutMs = Number.isFinite(args.timeoutMs) ? args.timeoutMs : undefined
      const r = await callHands('run', { entryId: p.entry.id, useId, task, argv: args.argv, env: args.env, cwd: args.cwd, timeoutMs }, { timeoutMs: Math.min(timeoutMs ?? 30_000, 600_000) + 15_000 })
      return { ok: true, status: 'done', entry: { id: p.entry.id, name: clip(p.entry.name, 80) }, run: r }
    } catch (e) {
      return failureOf(e)
    }
  }

  const definitions = {
    [TOOLS.list]: {
      name: TOOLS.list,
      description: DESCRIPTIONS.vault_list,
      parameters: PARAMETERS.vault_list,
      render: (_args, value) => resultOf(value),
      execute: async (args) => {
        try {
          const a = isObj(args) ? args : {}
          const q = typeof a.query === 'string' ? a.query.toLowerCase() : ''
          const rows = (await entriesNow())
            .filter((e) => (typeof a.kind !== 'string' || e.kind === a.kind))
            .map(summaryOf)
            .filter((e) => q === '' || e.name.toLowerCase().includes(q) || e.sites.some((s) => s.toLowerCase().includes(q)))
          return { ok: true, status: 'done', entries: rows }
        } catch (e) { return failureOf(e) }
      }
    },
    [TOOLS.http]: { name: TOOLS.http, description: DESCRIPTIONS.vault_http, parameters: PARAMETERS.vault_http, render: (_args, value) => resultOf(value), execute: async (args, exec) => { try { return await use('http', args, exec) } catch (e) { return failureOf(e) } } },
    [TOOLS.run]: { name: TOOLS.run, description: DESCRIPTIONS.vault_run, parameters: PARAMETERS.vault_run, render: (_args, value) => resultOf(value), execute: async (args, exec) => { try { return await use('run', args, exec) } catch (e) { return failureOf(e) } } }
  }

  return {
    definitions,
    tasks,
    /** The engine's `tools/pre-execute` answer for a call of one of our tools: `{ kind: 'ask', … }`, a `deny`, or null (let it run). Never throws. */
    async gate (exec) {
      try {
        if (!isObj(exec) || (exec.name !== TOOLS.http && exec.name !== TOOLS.run)) return null
        const kind = exec.name === TOOLS.http ? 'http' : 'run'
        const args = isObj(exec.arguments) ? exec.arguments : {}
        const p = await prepare(kind, args, exec)
        if (p.refusal !== undefined) return null // the tool answers with the reason: the owner is not asked about something that cannot happen
        const callId = typeof exec.callId === 'string' ? exec.callId : ''
        if (callId === '') return null // no identity for the grant: the tool answers not_approved
        if (tasks.approved(p.chat, p.key)) { grants.set(callId, { key: p.key, at: now() }); return null }
        if (neverAsks(exec) === true) return { kind: 'deny', reason: NEVER.en, displayReason: NEVER }
        grants.set(callId, { key: p.key, at: now() })
        if (grants.size > 500) grants.delete(grants.keys().next().value)
        const card = approvalText(kind, { entry: p.entry, origin: p.origin, args })
        return { kind: 'ask', reason: card.en, displayReason: card }
      } catch (e) { return null }
    },
    /** For the tests: how many grants wait. */
    pending: () => grants.size
  }
}
