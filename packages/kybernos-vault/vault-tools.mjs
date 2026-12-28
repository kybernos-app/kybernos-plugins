// kybernos-vault — the tools the model can call, and the approval of each use. Pure host logic over an injected Hands client: no engine import, tested over fakes.
//
//   vault_list   the entries, summaries only (id, kind, name, sites, the fields that can be injected, card brand and last four digits): no value, no note
//   vault_http   one HTTP request to a site the entry is saved for; the secret is injected and hidden INSIDE Hands
//   vault_run    one command (an argv, never a shell line) with secrets of the entry in its environment; its output comes back hidden
//   vault_signin       types a saved login into the sign-in form of a page, inside the dedicated browser, without the model seeing the value or what the page then shows (lot 4)
//   vault_owner_signin opens a window of that browser for the OWNER to sign in by hand: the model waits, and never sees what is typed (lot 4)
//   vault_pay_prepare  binds ONE payment request to a card, the checkout page open in that browser, its card fields and the amount (lot 5; types nothing, asks nothing yet)
//   vault_pay          waits for the owner's approval in the payment panel, then types the card and sends the form in one step (lot 5)
//   vault_feed         ONE approval for a live card: one number read at one address, at one rhythm, while the card stays open, 2 h at most (vault-feeds.mjs)
//
// The model only ever passes ENTRY IDS and never a value. `tools/pre-execute` cannot rewrite the arguments of someone else's tool, which is why these are our own tools.
//
// Mounted HTTP, command and browser tools request native approval within dispatch. Other gated uses need a one-use grant from pre-execute.
// Only reviewed read routes may survive a new task in the owner's chat. HTTP writes always need a new card.
//
// Every result is `{ ok, status, … }` with status `done`, `refused`, `held`, `not_approved`, `locked`, `uncertain` or `error`: a refusal is never an exception and never holds a value.
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { check, entryOrigins, originOfUrl } from './vault-checker.mjs'
import { isLocalOrigin } from './vault-origin.mjs'
import { allows, askedBy, callerKey, isOwnChat, lastsText, reuseMs } from './vault-access.mjs'
import { FEED_EVERY, FEED_MAX_MS, parseFeed } from './vault-feeds.mjs'
import { S3_OPERATIONS, S3_ORIGIN, validS3Bucket } from './vault-s3.mjs'
import { INVENTORY, matchesRead, validTask } from './vault-automation.mjs'

export const TOOLS = Object.freeze({ list: 'vault_list', http: 'vault_http', run: 'vault_run', signin: 'vault_signin', ownerSignin: 'vault_owner_signin', payPrepare: 'vault_pay_prepare', pay: 'vault_pay', feed: 'vault_feed', s3: 'vault_s3' })
export const NAMES = new Set(Object.values(TOOLS))
const GRANT_MS = 60 * 60 * 1000 // an owner may take a while to answer a card
const APPROVAL_MS = 8 * 60 * 60 * 1000 // a task that lasts longer than this asks again
const MAX_CHATS = 200
export const PAY_WAIT_MS = 10 * 60 * 1000 // how long vault_pay waits for the owner in the payment panel (a request lives 15 minutes)
const PAY_POLL_MS = 1000
export const RELAY_WAIT_MS = 9 * 60 * 1000 // a relayed request lives 8 minutes on the server (a cloud task is stopped after about 10); a minute more to read its end
const RELAY_POLL_MS = 3000
const SHOWN = 300
const SHOWN_COMMAND = 900
const COMMAND_HEAD = 560
const COMMAND_TAIL = 300
const FIELDS = { login: ['username', 'password'], apikey: ['value'], secret: ['value'], card: [], s3: [] }
const S3_REFUSED = { ok: false, status: 'refused', message: 'Requires an S3 entry, one configuration read and approval in the owner’s local chat.' }
const S3_FAILED = { ok: false, status: 'error', message: 'S3 check failed. Do not retry automatically.' }

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const clip = (v, n = SHOWN) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)
const sha = (text) => createHash('sha256').update(text).digest('hex').slice(0, 32)

/** Chat-local only. Stop, explicit revocation and disposal invalidate even outstanding grants. */
export function createTasks ({ now = () => Date.now() } = {}) {
  const chats = new Map()
  const listeners = []
  const of = (chat) => {
    let c = chats.get(chat)
    if (c === undefined) {
      if (chats.size >= MAX_CHATS) chats.delete(chats.keys().next().value)
      c = { n: 1, approved: new Map(), reads: new Map(), epoch: {} }
      chats.set(chat, c)
    }
    return c
  }
  return {
    /** The owner spoke: a new task. */
    begin (chat) {
      if (typeof chat === 'string' && chat !== '') {
        const c = of(chat); c.n += 1; c.approved.clear(); c.epoch = {}
        for (const fn of listeners) { try { fn(chat) } catch (e) { /* a listener never holds up the owner's message */ } }
      }
    },
    /** Called with the chat each time its owner speaks (a payment request of that chat ends then). */
    onBegin (fn) { if (typeof fn === 'function') listeners.push(fn) },
    /** The number of the chat's current task (a new message of the owner is a new one). */
    current (chat) { return chats.get(chat)?.n ?? 1 },
    epoch (chat) { return of(chat).epoch },
    revoke (chat) { const c = chats.get(chat); if (c) { c.reads.clear(); c.approved.clear(); c.epoch = {} } },
    approve (chat, key, session = false) {
      if (!chat) return
      const store = session ? of(chat).reads : of(chat).approved
      if (store.size >= 128) store.delete(store.keys().next().value)
      store.set(key, now())
    },
    approved (chat, key, maxMs = APPROVAL_MS, session = false) {
      const c = chats.get(chat)
      const at = c === undefined ? undefined : (session ? c.reads : c.approved).get(key)
      const age = now() - at
      return age >= 0 && age < Math.min(maxMs, APPROVAL_MS)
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
          runs.set(sid, { turn: Number.isFinite(turn) ? turn : null, rpc })
          if (runs.size > MAX_CHATS) runs.delete(runs.keys().next().value)
          return
        }
        const run = runs.get(sid)
        if (run) run.rpc = null // never reuse a scheduled permission after another inbox claim
        if (run !== undefined && (run.turn === null || (Number.isFinite(turn) && turn > run.turn))) runs.delete(sid)
      } catch (e) { /* a note is never worth a turn */ }
    },
    isRun: (sid) => typeof sid === 'string' && runs.has(sid),
    rpc: sid => runs.get(sid)?.rpc ?? null,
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

const every = (s) => s < 60 ? { en: 'every ' + s + ' s', fr: 'toutes les ' + s + ' s' } : s === 60 ? { en: 'every minute', fr: 'toutes les minutes' } : { en: 'every ' + s / 60 + ' min', fr: 'toutes les ' + s / 60 + ' min' }

const FEED_OPEN = {
  tool_not_read_only: 'This tool of the connector does not say it only reads, so it cannot feed a live card. Nothing is live. Show a snapshot instead.',
  no_such_tool: 'The connector has no tool of that name. Nothing is live.',
  revoked: 'The owner stopped it. Do not retry automatically.'
}

/** `{ en, fr }`: the card of a live feed. Says what is read, how often, where the secret goes, how long, and that only the number reaches the card. */
export function feedApprovalText ({ entry, feed }) {
  const name = clip(entry.name, 80)
  const host = feed.origin.replace(/^https?:\/\//, '')
  const h = Math.round(FEED_MAX_MS / 3_600_000)
  const sent = feed.mcp === undefined ? '' : ' “' + feed.mcp.tool + '” ' + JSON.stringify(feed.mcp.args).replace(/[\u0080-\u009f\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) // shown whole, hidden marks spelled out: the owner approves exactly this call
  const what = feed.mcp === undefined
    ? { en: 'GET ' + clip(feed.url), fr: 'GET ' + clip(feed.url) }
    : { en: 'use the connector\'s read-only tool' + sent + ' at ' + clip(feed.url), fr: 'utiliser l’outil de lecture' + sent + ' du connecteur ' + clip(feed.url) }
  return {
    en: ['Show a live feed from ' + host + ' with “' + name + '”?',
      '  What: ' + what.en + ' ' + every(feed.every).en + ', only the number at “' + clip(feed.path, 80) + '” (' + clip(feed.label, 80) + ')',
      '  The secret goes in: ' + where(feed.inject).en,
      '  Lasts: while the card stays open in this chat, ' + h + ' h at most. Stop or type “Revoke vault” to end it.',
      'The assistant never sees the value, nor the site\'s answer: the card only gets the number.'].join('\n'),
    fr: ['Afficher un flux en direct de ' + host + ' avec « ' + name + ' » ?',
      '  Quoi : ' + what.fr + ' ' + every(feed.every).fr + ', seulement le nombre « ' + clip(feed.path, 80) + ' » (' + clip(feed.label, 80) + ')',
      '  Le secret va dans : ' + where(feed.inject).fr,
      '  Durée : tant que la carte reste ouverte dans ce chat, ' + h + ' h maximum. Stop ou « Révoquer le coffre » pour l’arrêter.',
      'L’assistant ne voit jamais la valeur, ni la réponse du site : la carte reçoit seulement le nombre.'].join('\n')
  }
}

/** `{ en, fr }`: what the owner is asked. The same shape as the maquette's cards: the question, the thing, how long it lasts, what the assistant never sees. */
export function approvalText (kind, { entry, origin, args, browserOff = false, scope = 'once' }) {
  const name = clip(entry.name, 80)
  if (kind === 'http') {
    const host = origin.replace(/^https?:\/\//, '')
    const method = String(args.method ?? 'GET').toUpperCase()
    const places = (Array.isArray(args.inject) ? args.inject : [args.inject]).filter(isObj)
    return {
      en: ['Use “' + name + '” to call ' + host + '?',
        '  What: ' + method + ' ' + clip(args.url),
        '  The secret goes in: ' + places.map((i) => where(i).en).join(', '),
        scope === 'session' ? '  Lasts: inventory reads on this site in this chat for up to 8 hours. Stop or type “Revoke vault” to revoke.' : scope === 'task' ? '  Lasts: GET/HEAD on this site for this task only. Stop to revoke.' : '  Lasts: this request only',
        'The assistant never sees the value: the vault adds it and hides it in the answer.'].join('\n'),
      fr: ['Utiliser « ' + name + ' » pour appeler ' + host + ' ?',
        '  Quoi : ' + method + ' ' + clip(args.url),
        '  Le secret va dans : ' + places.map((i) => where(i).fr).join(', '),
        scope === 'session' ? '  Durée : lectures d’inventaire sur ce site dans ce chat, 8 h maximum. Stop ou « Révoquer le coffre » pour révoquer.' : scope === 'task' ? '  Durée : GET/HEAD sur ce site pour cette tâche seulement. Stop pour révoquer.' : '  Durée : cette requête seulement',
        'L’assistant ne voit jamais la valeur : le coffre l’ajoute et la masque dans la réponse.'].join('\n')
    }
  }
  if (kind === 'signin') {
    const host = origin.replace(/^https?:\/\//, '')
    const on = browserOff ? { en: ['  Also: this switches on the assistant\'s browser tools. They reach the chats you start afterwards, not this one'], fr: ['  Aussi : cela active les outils navigateur de l’assistant. Ils arrivent dans les conversations que tu ouvres ensuite, pas dans celle-ci'] } : { en: [], fr: [] }
    return {
      en: ['Sign in to ' + host + ' with “' + name + '”?',
        '  What: the vault types the saved user name and password into the sign-in form of the page open on that site, and sends it',
        ...on.en,
        '  Lasts: this task only, this site only',
        'The assistant never sees the password, and never sees what the page shows while it is typed.'].join('\n'),
      fr: ['Se connecter à ' + host + ' avec « ' + name + ' » ?',
        '  Quoi : le coffre saisit l’identifiant et le mot de passe enregistrés dans le formulaire de connexion de la page ouverte sur ce site, et l’envoie',
        ...on.fr,
        '  Durée : cette tâche seulement, ce site seulement',
        'L’assistant ne voit jamais le mot de passe, ni ce que la page affiche pendant la saisie.'].join('\n')
    }
  }
  if (kind === 'owner') {
    const host = origin.replace(/^https?:\/\//, '')
    return {
      en: ['Open a window so you can sign in yourself at ' + host + '?',
        '  What: the assistant\'s own browser shows that site in a window, and the assistant waits',
        '  You type your user name and password there, then press “I\'m done” in Settings › Vault (or it ends by itself after 15 minutes)',
        '  Lasts: this site and task only. You stay signed in in that browser afterwards, until you forget its sessions',
        'The assistant never sees what you type.'].join('\n'),
      fr: ['Ouvrir une fenêtre pour te connecter toi-même à ' + host + ' ?',
        '  Quoi : le navigateur propre à l’assistant affiche ce site dans une fenêtre, et l’assistant attend',
        '  Tu y saisis ton identifiant et ton mot de passe, puis tu appuies sur « J’ai terminé » dans Réglages › Coffre (sinon cela s’arrête seul après 15 minutes)',
        '  Durée : ce site et cette tâche seulement. Tu restes connecté dans ce navigateur ensuite, jusqu’à ce que tu oublies ses sessions',
        'L’assistant ne voit jamais ce que tu saisis.'].join('\n')
    }
  }
  const env = Object.entries(isObj(args.env) ? args.env : {}).map(([n, f]) => clip(n, 40) + ' ← ' + clip(f, 40))
  const cwd = typeof args.cwd === 'string' && args.cwd !== '' ? clip(args.cwd, 160) : null
  return {
    en: ['Run this command with “' + name + '”?',
      '  ' + showCommand(Array.isArray(args.argv) ? args.argv : []),
      ...(cwd === null ? [] : ['  In the folder: ' + cwd]),
      '  The secret goes in the environment: ' + (env.length === 0 ? 'nothing' : env.join(', ')),
      scope === 'once' ? '  Lasts: this execution only' : '  Lasts: this exact command, this task only',
      'The assistant never sees the value: the output comes back with it hidden.'].join('\n'),
    fr: ['Lancer cette commande avec « ' + name + ' » ?',
      '  ' + showCommand(Array.isArray(args.argv) ? args.argv : []),
      ...(cwd === null ? [] : ['  Dans le dossier : ' + cwd]),
      '  Le secret va dans l’environnement : ' + (env.length === 0 ? 'rien' : env.join(', ')),
      scope === 'once' ? '  Durée : cette exécution seulement' : '  Durée : cette commande exacte, cette tâche seulement',
      'L’assistant ne voit jamais la valeur : la sortie revient avec la valeur masquée.'].join('\n')
  }
}

/**
 * The card for a caller that is not the owner's own chat (vault-access.mjs): the same card, with who asks under the question and how long the yes lasts for them.
 * The owner's own chat gets the card it always had.
 */
const LASTS_PREFIX = { en: '  Lasts:', fr: '  Durée' }

export function cardFor (kind, opts, caller, teamName) {
  const card = approvalText(kind, opts)
  const by = askedBy(caller, teamName)
  if (by === null) return card
  const out = {}
  for (const lang of ['en', 'fr']) {
    const lines = card[lang].split('\n')
    const i = lines.findIndex((l) => l.startsWith(LASTS_PREFIX[lang]))
    if (i >= 0 && opts.scope !== 'once') lines[i] = lastsText(caller, { en: lines[i], fr: lines[i] })[lang]
    lines.splice(1, 0, by[lang])
    out[lang] = lines.join('\n')
  }
  return out
}

// An HTTP verb alone does not prove that a route is safe across messages. Keep the
// registry closed: no action URLs, method overrides, credential exports or redirects to another service.
function httpScope (entry, args, caller) {
  if (!['GET', 'HEAD'].includes(args.method ?? 'GET') || args.body !== undefined ||
      (args.headers !== undefined && (!isObj(args.headers) || Object.keys(args.headers).length)) ||
      !isObj(args.inject) || args.inject.where !== 'header' || !/^(authorization|x-auth-token|x-api-key|apikey)$/i.test(args.inject.name)) return 'once'
  const u = new URL(args.url)
  if ([...u.searchParams.keys()].some(k => /method|override|action|delete|revoke|execute/i.test(k))) return 'once'
  if (u.origin === 'https://api.scaleway.com') {
    const inventory = /^\/(?:baremetal\/v1\/zones\/[a-z]{2}-[a-z]{3}-\d+\/(?:servers|offers|os)|account\/v3\/projects|iam\/v1alpha1\/ssh-keys)(?:\/[a-f0-9-]{36})?$/.test(u.pathname)
    if (!inventory || [...u.searchParams.keys()].some(k => !['organization_id','project_id','page','page_size','name','subscription_period','order_by','offer_id'].includes(k))) return 'once'
    if (entry.kind === 'apikey' && isOwnChat(caller) && caller?.via === 'direct' && args.inject.name.toLowerCase() === 'x-auth-token') return 'session'
  }
  return 'task'
}

/** Separate one-call fingerprints from reusable read scopes. */
export const approvalKey = (kind, entry, origin, args) => (kind === 'http'
  ? 'http|' + entry.id + '|' + origin + '|' + sha(JSON.stringify([args.method ?? 'GET', args.url, args.inject, args.headers, args.body]))
  : kind === 'signin'
    ? 'signin|' + entry.id + '|' + origin
    : kind === 'owner'
      ? 'owner|' + origin
      : 'run|' + entry.id + '|' + sha(JSON.stringify([args.argv, isObj(args.env) ? Object.entries(args.env).sort() : [], args.cwd ?? null])))

const OWN_CHAT_ONLY = { ok: false, status: 'refused', code: 'own_chat_only', message: 'vault_run is only for the owner\'s own chat, not for a team, a sub-agent, an outside assistant, Telegram/WhatsApp or a cloud computer. Nothing was run. Use vault_http (it only reaches the entry\'s own sites), or tell the owner what is needed.' }
const LOCAL_SITE = { ok: false, status: 'refused', code: 'local_site', message: 'This site is on your own computer or network; the vault never signs in there. Nothing was opened, nothing was typed. Tell the owner, who can sign in by hand if the site is theirs.' }

/**
 * The model may name an entry by its id (exact) or by its NAME (exact, any case, spaces around ignored) when that name is unique. Several entries with that name: the short list
 * to choose from (names, ids, sites: never a value). Nothing found: left alone, the checker says « no such entry ». Returns `{ id }`, `{ refusal }` or `{}`.
 */
export function resolveName (entries, wanted, kind) {
  if (typeof wanted !== 'string' || wanted.trim() === '' || entries.some((e) => e.id === wanted)) return {}
  const name = wanted.trim().toLowerCase()
  const same = entries.filter((e) => e.kind !== 's3' && typeof e.name === 'string' && e.name.trim().toLowerCase() === name)
  const logins = same.filter((e) => e.kind === 'login')
  const hits = kind === 'signin' && logins.length > 0 ? logins : same // a login is preferred to sign in; a name that is only a key still says « not a login »
  if (hits.length === 1) return { id: hits[0].id }
  if (hits.length === 0) return {}
  const list = hits.slice(0, 8).map((e) => '“' + clip(e.name, 60) + '” (id ' + clip(e.id, 60) + (entryOrigins(e).length > 0 ? ', ' + entryOrigins(e).slice(0, 2).map((o) => clip(o, 60)).join(' / ') : '') + ')').join('; ')
  return { refusal: { ok: false, status: 'refused', code: 'ambiguous', message: 'Several entries are named “' + clip(wanted, 60) + '”: pass the id of one. ' + list + '.' } }
}

const NO_BROWSER = { en: 'The dedicated browser is not available in this session. Tell the owner.', fr: 'Le navigateur dédié n’est pas disponible dans cette session. Dis-le au propriétaire.' }
const NEVER = {
  en: 'This chat is set to never ask, and using the vault needs the owner’s yes for each task. Tell the owner: they can switch the chat to ask, or do this step themselves. Do not try again.',
  fr: 'Cette conversation est réglée sur « ne jamais demander », et utiliser le coffre demande l’accord du propriétaire pour chaque tâche. Dis-le au propriétaire : il peut remettre la conversation sur « demander », ou faire cette étape lui-même. N’essaie pas à nouveau.'
}

// ── the tools ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const DONT_ECHO = 'Never print, echo, encode or log a secret value: it is hidden in what comes back, but anything transformed (reversed, split, hashed) cannot be hidden. '

const NEXT_CHAT = 'The browser tools were just switched on and appear only in chats opened from now on, not in this one. The sign-in is done and the browser stays signed in, but you cannot look at the page from here: tell the owner to open a new chat to carry on in the page. Do not try another way into the site (no plain fetch, no driving the owner\'s own browser or computer).'

export const DESCRIPTIONS = Object.freeze({
  vault_list: 'Lists usable entry IDs, kinds, names, websites and injectable fields. Never a value: you cannot see or ask for passwords, keys or card numbers. S3 entries work only with vault_s3.',
  vault_s3: 'Read one Scaleway Paris bucket setting with a saved S3 pair. Owner’s local chat, one approval per GET. Summary only; no objects, raw policies or writes. Never request keys in chat.',
  vault_http: 'Makes ONE HTTP request with a secret of the vault, without you ever seeing the secret. You give the entry id (or leave it out when exactly one entry is saved for the address), the request, '
    + 'and where the secret goes (`inject`: a header, a query parameter, or the body where you write {{secret}}). The vault adds the value, sends the request and hides the value in the answer. '
    + 'The address must be https (http only for an entry saved for an address on this computer) and its site must be one the entry is saved for: any other is refused and nothing is sent. '
    + 'Wait for the first read to finish before sending parallel reads. Reviewed inventory reads share approval in the owner’s chat for up to 8 hours; other eligible reads only within the task. Stop or “Revoke vault” clears grants. Writes always ask. The answer is capped. '
    + 'A scheduled run can only use its preapproved inventory read from vault_list: exact entry id, GET, listed URL and header only, once per run. It receives a count only. Never retry a held or uncertain run. '
    + 'Results: status "done" (the website answered, look at its status code yourself: "sent" is not "worked"), "refused", "held" (a scheduled run: say what needs the owner), "not_approved", "locked", or "uncertain" (it may have reached the website: check before trying again, never repeat blindly).',
  vault_run: 'Runs ONE command (an argv list, never a shell line) with secrets of the vault in its environment, without you ever seeing them. `env` maps a variable name to a field of the entry (for example {"API_TOKEN": "value"}). '
    + DONT_ECHO + 'The secret is never on the command line, the environment holds only what you map, and the output is capped, with a timeout. The owner sees the exact command and is asked each time. '
    + 'Only in the owner\'s own chat: a team, a sub-agent, an outside assistant, Telegram/WhatsApp and a cloud computer are refused (use vault_http). '
    + 'Results: status "done" with the exit code and the hidden output, "refused", "held", "not_approved", "locked" or "uncertain" (it may have run: check before trying again).',
  vault_signin: 'Signs in to a website with a saved login of the vault, in the dedicated browser, without you ever seeing the password. Open the sign-in page first (with the browser tools, or pass its address as `url`), '
    + 'then call this with the entry id: the vault types the user name and password into the page\'s sign-in form and sends it. Only a plain form that posts to the same site works: a login that needs the page\'s own scripts is refused (say so to the owner, who can sign in by hand with vault_owner_signin). '
    + 'The page is opened in the browser\'s blank tab when there is one; if your current tab shows another page, list the tabs and select the one on that site. A site that asks for the user name first and the password after is done in two calls. The page is not shown to you while the values are typed. The sign-in being sent is not proof that it worked: look at the page afterwards. '
    + 'The owner is asked the first time in a task. The browser keeps the session afterwards (a session cookie is lost when the browser restarts). '
    + 'Look at `browserTools` in the result: "next_chat" means the browser tools were just switched on and this chat does not have them (they exist only in chats opened afterwards): say so and ask the owner to open a new chat to carry on in the page. '
    + 'Results: status "done" (look at `signin`), "refused" (with a reason: nothing was typed), "held", "not_approved", "locked", or "uncertain" (it may have been sent: look at the page, never repeat blindly).',
  vault_owner_signin: 'Asks the owner to sign in themselves, in a window of the dedicated browser: use it for a login you cannot do (a code, a check by the site, a form that needs the page\'s scripts) or when no login is saved. '
    + 'Give the address (`url`) and say why (`reason`). The owner types in that window, and you wait: STOP your work and tell the owner you are waiting; you may carry on once they say they are done. You never see what they type. '
    + 'Results: status "done" with `ownerIsSigningIn: true`, "refused", "held" (a scheduled run), "not_approved".',
  vault_pay_prepare: 'Prepares ONE payment with a card of the vault, without you ever seeing the card. Open the checkout page first with the browser tools (a plain card form that the page itself sends; a card that lives in a payment provider\'s frame, or a button that needs the page\'s scripts, is refused). '
    + 'Give the card (its id from vault_list, or its exact name), the TOTAL the page shows as `amount` (a number) and its `currency` (three letters, as the page shows it), and `url` if more than one page is open. '
    + 'The vault reads the page itself: the amount must be shown on it; the request is bound to the card, the shop, the exact page, where each card field really is, the one submit button and the amount. Nothing is typed and the owner is not asked yet. '
    + 'Then call vault_pay with the `requestId`. A new request, a new message from the owner, Stop, editing the card, or 15 minutes ends it. Never ask the owner for the card number or the security code in the chat: the code is typed in the payment panel. '
    + 'Results: status "prepared" (requires approval), "refused" (nothing typed), "held" (scheduled run), "locked".',
  vault_pay: 'Pays with a request prepared by vault_pay_prepare. The owner always approves in the payment panel next to the chat (and types the security code there when none is saved): STOP and wait, this call waits for them, never ask for the card or the code in the chat. '
    + 'Then the vault types the card into the page\'s form and sends it in one step; you never see the number, the code or the page while it is typed. status "done" means the form was SENT, not that the shop took the payment: read the shop\'s page afterwards (browser tools) and tell the owner what it says. '
    + 'A new or repeated amount on the page, a changed page or card, an expired or replaced request is refused and nothing is typed: read the page, tell the owner, and prepare a new request only if they still want it. '
    + 'If the owner talks to you from Telegram or WhatsApp, tell them payments are approved in the Kybernos app, where the panel waits; never take a card number or a code in a chat. '
    + 'Results: status "done" (look at `payment`), "refused", "not_approved" (the owner said no or did not answer: do not try again unless they ask), "held", "locked", or "uncertain" (it may have been sent: check the shop\'s page and the owner\'s orders, never repeat blindly).',
  vault_feed: 'Lets a Kaby card show a LIVE number read with a secret of the vault (a price, a stock level, a counter of the owner\'s own account), refreshed by itself. '
    + 'Only when the owner asks for a live or auto-refreshing view of a service whose key is in the vault, and only in the owner\'s own chat. The owner approves ONCE: '
    + 'one entry, one exact GET address (no extra header, no body), the secret in an authorization header or a key parameter of the address, one rhythm (every: 15, 30, 60 or 300 seconds), '
    + 'while the card stays open, 2 hours at most. You never see the value nor the site\'s answer: test the address once with vault_http first to learn where the number is, then pass that place as `path` (keys and indexes joined by dots). '
    + 'For a custom MCP connector whose key is in the vault, pass its https address as url and mcp: {tool, arguments}: only a tool the connector marks read-only, the same call at each refresh; path then looks in the structured answer or the JSON text of the tool. '
    + 'On status "done", write a card with source {"kind":"vault","label":"<the service name>"} and a node {"type":"Live","id":"…","feed":"vault","grant":"<feed.id>","label":"<feed.label>","unit":"<feed.unit>","every":<feed.every>,"view":"line"} (card version 0.9). '
    + 'Never put the address, the entry or a value in the card. If the owner says no, show a snapshot instead.'
})

export const PARAMETERS = Object.freeze({
  vault_list: {
    kind: { type: 'string', enum: ['login', 'apikey', 'secret', 'card', 's3'], description: 'Only the entries of this kind.' },
    query: { type: 'string', description: 'Only the entries whose name or website contains this text.' }
  },
  vault_s3: {
    entry: { type: 'string', required: true, description: 'The exact S3 entry ID from vault_list.' },
    operation: { type: 'string', required: true, enum: [...S3_OPERATIONS], description: 'One bucket setting. Lifecycle reports possible overlap with kim/v1/; policy reports presence only.' }
  },
  vault_http: {
    entry: { type: 'string', description: 'The id of the entry (from vault_list). Optional when exactly one entry is saved for the address.' },
    purpose: { type: 'string', description: 'Why, in one line. Shown to the owner when they are asked on their own computer (on a cloud computer).' },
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
  },
  vault_signin: {
    entry: { type: 'string', description: 'The id of the login (from vault_list), or its exact name when no other entry has it. Optional when exactly one login is saved for the address.' },
    url: { type: 'string', description: 'The address of the sign-in page. Needed when the login is saved for several sites, or when the page is not open yet.' }
  },
  vault_owner_signin: {
    url: { type: 'string', required: true, description: 'The address of the sign-in page the owner will use.' },
    reason: { type: 'string', description: 'One short sentence for the owner: why they are asked to sign in.' }
  },
  vault_pay_prepare: {
    card: { type: 'string', required: true, description: 'The id of the card (from vault_list), or its exact name when no other entry has it.' },
    amount: { type: 'number', required: true, description: 'The total the checkout page shows, as a number (49.9 for « 49,90 € »).' },
    currency: { type: 'string', required: true, description: 'The currency of that total, three capital letters (EUR, USD, GBP…).' },
    url: { type: 'string', description: 'The address of the checkout page, when more than one page is open.' }
  },
  vault_pay: {
    request: { type: 'string', required: true, description: 'The `requestId` returned by vault_pay_prepare.' }
  },
  vault_feed: {
    entry: { type: 'string', description: 'The id of the entry (from vault_list). Optional when exactly one entry is saved for the address.' },
    url: { type: 'string', required: true, description: 'The full https address read at each refresh. Its site must be one the entry is saved for. No method, header or body: it is a GET.' },
    inject: {
      type: 'object',
      required: true,
      additionalProperties: false,
      description: 'Where the vault puts the secret: {where: "header", name: "Authorization", template: "Bearer {{secret}}"} (Authorization, X-API-Key, X-Auth-Token, apikey, Api-Key, X-Access-Token) or {where: "query", name: "api_key"} (api_key, apikey, key, token, access_key, access_token, appid).',
      properties: {
        where: { type: 'string', enum: ['header', 'query'] },
        name: { type: 'string' },
        template: { type: 'string', description: 'Text around {{secret}}. Default: the value alone.' },
        field: { type: 'string', description: 'The field of the entry to inject.' }
      }
    },
    mcp: {
      type: 'object',
      additionalProperties: false,
      description: 'Only for a custom MCP connector (streamable HTTP): the read-only tool to call at each refresh.',
      properties: {
        tool: { type: 'string', required: true, description: 'The exact name of the tool.' },
        arguments: { type: 'object', additionalProperties: true, description: 'Its arguments, at most 1000 characters of JSON. The owner sees them.' }
      }
    },
    path: { type: 'string', required: true, description: 'Where the number is in the JSON answer: keys and indexes joined by dots, e.g. "data.price" or "rates.0.value". A numeric text counts.' },
    every: { type: 'integer', enum: [...FEED_EVERY], required: true, description: 'Seconds between two reads.' },
    label: { type: 'string', required: true, description: 'What the number is, in a few words, shown on the card and to the owner (e.g. "Warehouse stock").' },
    unit: { type: 'string', description: 'Its unit, at most 12 characters (€, USD, units…).' }
  }
})

const REFUSAL_OTHER = new Set(['no_browser', 'no_chrome', 'profile_in_use', 'crash_loop', 'browser_unavailable', 'chrome_failed', 'already_used', 'uncertain', 'locked', 'hands_gone', 'hands_timeout', 'bad_request', 'not_allowed', 'not_implemented', 'wrong_key', 'damaged'])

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
  if (e.kind === 's3') out.note = 'Configuration only, via vault_s3.'
  if (e.kind === 'card') {
    const last4 = /(\d{4})\s*$/.exec(String(e.hint ?? ''))
    out.card = { ...(typeof e.brand === 'string' ? { brand: e.brand } : {}), ...(last4 === null ? {} : { last4: last4[1] }) }
    out.note = 'A card is entered by the payment step, never by vault_http or vault_run.'
  }
  return out
}

/**
 * `hands()`: resolves to the client (`call(op, params, options)`); `chatOf(exec)`: the chat of a call ('' when unknown); `isUnattended(exec)`: nobody is there to answer;
 * `neverAsks(exec)`: the chat's approval policy is « never ask ». `log(line)` takes one line and never a value. `browser`: the host's side of the dedicated browser (host-browser.mjs),
 * absent when the seam has none (the two sign-in tools then say so).
 */
export function createVaultTools ({ hands, requestHttpApproval = null, requestRunApproval = null, requestBrowserApproval = null, browser = null, chatOf = () => '', callerOf = () => null, teamName = (id) => id, isUnattended = () => false, neverAsks = () => false, log = () => {}, now = () => Date.now(), tasks = createTasks({ now }), payWaitMs = PAY_WAIT_MS, payPollMs = PAY_POLL_MS, relay = null, relayPollMs = RELAY_POLL_MS, relayWaitMs = RELAY_WAIT_MS, feeds = null, automation = null }) {
  // Provider call IDs can repeat across batches and chats. DSH creates a fresh
  // symbol per execution. Never fall back to another grant on a token miss.
  const grants = new Map()
  const grantId = (exec, chat) => typeof exec.token === 'symbol' ? exec.token : JSON.stringify([chat, exec.callId])
  const say = (line) => { try { log(line) } catch (e) { /* a log line is never worth a call */ } }
  const callHands = async (op, params, options) => (await hands()).call(op, params, options)
  const entriesNow = async () => callHands('list', {}, { timeoutMs: 15_000 })
  const resultOf = (value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }]

  async function scheduled (args, exec, listing = false) {
    const held = { ok: false, status: 'held', code: 'held', message: 'Automated access is missing, changed or revoked. Stop this step and its dependents. Do not retry.' }
    let proof
    const stop = async result => { try { await proof?.stop() } catch { /* the read remains denied */ } return result }
    try {
      const client = await hands()
      proof = await automation.verify(exec, client, listing)
      const caller = callerOf(exec), task = proof?.task
      if (!validTask(task) || !proof.runId || !isUnattended(exec) || neverAsks(exec) || exec.signal?.aborted || caller?.via !== 'automation' || caller.sub !== false ||
          !Array.isArray(caller.teams) || caller.teams.length || caller.workspace !== task.workspace) return stop(held)
      if (listing) {
        const { grants } = await client.call('automationView', { taskId: task.id, tasks: [task] })
        const entries = grants.filter(g => g.state === 'active' && (!args.kind || args.kind === 'apikey') && g.item.toLowerCase().includes(String(args.query || '').toLowerCase()))
          .map(g => ({ id: g.entryId, name: g.item, kind: 'apikey', action: g.action, url: INVENTORY.origin + INVENTORY.path, inject: { where: 'header', name: 'X-Auth-Token' } }))
        return { ok: true, status: 'done', entries }
      }
      if (!matchesRead(args) || exec.name !== TOOLS.http || !exec.callId) return stop(held)
      const result = await client.call('automationRead', { task, runId: proof.runId, token: proof.token, sessionId: proof.sessionId, caller, entryId: args.entry, action: INVENTORY.action }, { timeoutMs: 20000 })
      if (result?.ok !== true || !Number.isSafeInteger(result.count) || result.count < 0) return stop({ ...held, code: 'inventory_failed' })
      return { ok: true, status: 'done', count: result.count }
    } catch (e) {
      if (['uncertain', 'hands_gone', 'hands_timeout', 'already_used'].includes(e?.code)) return stop({ ok: false, status: 'uncertain', code: 'uncertain', message: 'The result is unknown. Do not repeat this operation.' })
      return stop(held)
    }
  }

  /** What a call of vault_http or vault_run is, once the checker has said yes; or the refusal to hand back. */
  async function prepare (kind, args, exec) {
    if (kind === 'owner') return prepareOwner(args, exec)
    let entries
    try { entries = await entriesNow() } catch (e) { return { refusal: kind === 's3' ? S3_FAILED : failureOf(e) } }
    const unattended = isUnattended(exec) === true
    const caller = callerOf(exec)
    if (kind === 's3') {
      const entry = entries.find(e => e.id === args.entry && e.kind === 's3')
      if (unattended || !S3_OPERATIONS.includes(args.operation) || Object.keys(args).some(k => k !== 'operation' && k !== 'entry') ||
          entry?.status !== 'ok' || !validS3Bucket(entry.bucket) || !Number.isSafeInteger(entry.version) || !allows(entry, caller).ok) return { refusal: S3_REFUSED }
      const key = JSON.stringify([entry.id, entry.version, entry.updatedAt, entry.name, entry.bucket, args.operation, callerKey(caller), caller.workspace])
      return { entry, origin: S3_ORIGIN, caller: structuredClone(caller), key, chat: chatOf(exec), scope: 'once', cacheKey: key }
    }
    if (kind === 'run' && !unattended && !isOwnChat(caller)) return { refusal: OWN_CHAT_ONLY }
    if (kind === 'signin' && typeof args.url === 'string' && args.url.trim() !== '') { // a local address is refused first: nothing else is worth checking, and no card
      const o = originOfUrl(args.url)
      if (o.ok === true && isLocalOrigin(o.origin)) return { refusal: LOCAL_SITE }
    }
    const named = resolveName(entries, args.entry, kind)
    if (named.refusal !== undefined) return { refusal: named.refusal }
    if (named.id !== undefined) args = { ...args, entry: named.id }
    if (kind === 'signin' && (typeof args.entry !== 'string' || args.entry === '')) entries = entries.filter((e) => e.kind === 'login') // an address alone: only a login can sign in
    const v = check({ entries, entryId: args.entry, url: kind === 'run' ? undefined : (kind === 'signin' && (typeof args.url !== 'string' || args.url.trim() === '') ? undefined : args.url), unattended, caller, teamName })
    if (v.ok !== true) {
      if (v.held === true) say('held: a scheduled run asked for an entry (' + clip(args.entry ?? '', 40) + ')')
      return { refusal: { ok: false, status: v.held === true ? 'held' : 'refused', code: v.code, message: v.reason.en, reason: v.reason } }
    }
    let origin = v.origin
    if (kind === 'signin') {
      if (v.entry.kind !== 'login') return { refusal: { ok: false, status: 'refused', code: 'not_a_login', message: 'Only a login can be used to sign in. Call vault_list to see the entries.' } }
      if (origin === null) {
        const sites = entryOrigins(v.entry)
        if (sites.length === 0) return { refusal: { ok: false, status: 'refused', code: 'no_origin', message: '“' + clip(v.entry.name, 80) + '” is not tied to any website, so it cannot sign in to one. The owner can add the website to the entry in the Vault.' } }
        if (sites.length > 1) return { refusal: { ok: false, status: 'refused', code: 'need_address', message: '“' + clip(v.entry.name, 80) + '” is saved for several sites (' + sites.map((o) => clip(o, 60)).join(', ') + '): pass the address of the sign-in page as `url`.' } }
        origin = sites[0]
      }
      if (isLocalOrigin(origin)) return { refusal: LOCAL_SITE }
    }
    const chat = chatOf(exec)
    const prefix = JSON.stringify([callerKey(caller), caller?.workspace, v.entry.updatedAt, v.entry.id, origin])
    const key = prefix + '|' + approvalKey(kind, v.entry, origin, args)
    const scope = kind === 'http' ? httpScope(v.entry, args, caller) : kind === 'run' && requestRunApproval !== null ? 'once' : 'task'
    const cacheKey = kind === 'http' ? prefix + '|' + scope + '|' + sha(JSON.stringify(args.inject)) : key
    return { entry: v.entry, origin, caller, key, chat, scope, cacheKey }
  }

  /** vault_owner_signin has no entry: the address is the whole subject. */
  function prepareOwner (args, exec) {
    const o = originOfUrl(args.url)
    if (o.ok !== true) return { refusal: { ok: false, status: 'refused', code: o.code, message: o.reason.en, reason: o.reason } }
    if (isUnattended(exec) === true) {
      say('held: a scheduled run asked the owner to sign in by hand')
      return { refusal: { ok: false, status: 'held', code: 'held', message: 'Held: this is a scheduled or unattended run and nobody is there to sign in. Nothing was opened. Say in your last message what needs the owner.' } }
    }
    if (isLocalOrigin(o.origin)) return { refusal: LOCAL_SITE }
    const caller = callerOf(exec)
    const key = callerKey(caller) + '|' + approvalKey('owner', null, o.origin, args)
    return { entry: { id: '', name: '' }, scope: 'task', cacheKey: key, origin: o.origin, url: o.url, caller, key, chat: chatOf(exec) }
  }

  /** The grant the gate left for this exact call, or the « not approved » result. Null when the call may go on. */
  function claim (p, exec) {
    const callId = typeof exec?.callId === 'string' ? exec.callId : ''
    const reject = code => ({ ok: false, status: 'not_approved', code, message: 'The vault could not validate the approval for this execution. Nothing was sent. Do not retry automatically.' })
    if (!callId) return reject('grant_no_call_id')
    const id = grantId(exec, p.chat)
    const grant = grants.get(id)
    if (!grant) return reject('grant_missing')
    grants.delete(id)
    if (grant.callId !== callId || grant.chat !== p.chat) return reject('grant_context_changed')
    if (exec.signal?.aborted || grant.epoch !== tasks.epoch(p.chat)) return reject('grant_invalidated')
    if (grant.key !== p.key) return reject('grant_request_changed')
    const age = now() - grant.at
    if (!(age >= 0 && age <= GRANT_MS)) return reject('grant_expired')
    if (grant.reused && !tasks.approved(p.chat, p.cacheKey ?? p.key, reuseMs(p.caller), p.scope === 'session')) return reject('grant_scope_expired')
    if (!grant.reused && p.scope !== 'once' && reuseMs(p.caller) > 0) tasks.approve(p.chat, p.cacheKey ?? p.key, p.scope === 'session')
    return null
  }

  /**
   * What the assistant is told about its browser tools. They are mounted by the engine when a chat starts, so a chat that was open
   * when Browser Use was switched on (or pointed at a new browser) does not have them: the sign-in is done in the browser, but this chat
   * cannot look at the page. Said plainly, so that it asks the owner for a new chat instead of reaching for another way in.
   */
  function browserToolsOf (use) {
    if (use.browserUse !== 'on') return { browserUseNote: clip(use.message, 200) }
    if (use.changed === true) return { browserTools: 'next_chat', browserUseNote: NEXT_CHAT }
    return { browserTools: 'ready', browserUseNote: 'The browser tools were already on. If this chat has no browser_* tools, it was opened before they were: ' + NEXT_CHAT }
  }

  async function signin (args, exec, p) {
    if (browser === null) return { ok: false, status: 'error', code: 'browser_unavailable', message: NO_BROWSER.en }
    let use = { browserUse: 'unavailable' }
    try { use = await browser.connect() } catch (e) { say('the dedicated browser did not start: ' + clip(e?.code ?? e?.message, 120)); return failureOf(e) }
    try {
      const r = await callHands('browserSignin', { entryId: p.entry.id, useId: 'kb-vault-' + exec.callId, task: tasks.label(p.chat), url: typeof args.url === 'string' ? args.url : undefined, ...(p.caller ? { caller: p.caller } : {}) }, { timeoutMs: 180_000 })
      return { ok: true, status: 'done', entry: { id: p.entry.id, name: clip(p.entry.name, 80) }, signin: r, browserUse: use.browserUse, ...browserToolsOf(use) }
    } catch (e) { return failureOf(e) }
  }

  async function ownerSignin (args, exec, p) {
    if (browser === null) return { ok: false, status: 'error', code: 'browser_unavailable', message: NO_BROWSER.en }
    try {
      const r = await browser.ownerOpen({ url: p.url, task: tasks.label(p.chat), reason: typeof args.reason === 'string' ? clip(args.reason, 200) : undefined })
      return { ok: true, status: 'done', ownerIsSigningIn: true, origin: r.origin ?? p.origin, message: 'A window is open on ' + (r.origin ?? p.origin) + ' and the owner is signing in. STOP and tell the owner you are waiting. Do not use the browser until they say they are done. You will not see what they type.' }
    } catch (e) { return failureOf(e) }
  }

  // Keep the native decision local to this invocation. No cross-hook grant lookup,
  // no fallback on refusal. Recheck access and task state after the panel closes.
  const dispatched = new WeakSet()
  const approvalFor = kind => kind === 'http' || kind === 's3' ? requestHttpApproval : kind === 'run' ? requestRunApproval : requestBrowserApproval
  const toolFor = kind => kind === 'owner' ? TOOLS.ownerSignin : TOOLS[kind]
  async function approvalCard (kind, p, args) {
    if (kind === 's3') {
      const get = `GET ${S3_ORIGIN}/${p.entry.bucket}?${args.operation}=`
      const name = clip(p.entry.name, 80)
      return {
        fr: `${get}\nScaleway Paris · ${name} : une seule lecture de configuration. Aucun fichier lu, aucune modification.`,
        en: `${get}\nScaleway Paris · ${name}: one configuration read. No object access or changes.`
      }
    }
    let browserOff = false
    if (kind === 'signin' && browser !== null) { try { const u = (await browser.status()).browserUse; browserOff = !(u?.ok === true && u.mounted === true && u.attached === true && u.disabled === false) } catch (e) { browserOff = false } }
    return cardFor(kind, { entry: p.entry, origin: p.origin, args, browserOff, scope: p.scope }, p.caller, teamName)
  }
  async function use (kind, args, exec) {
    if (!isObj(args)) return { ok: false, status: 'error', message: 'The arguments are missing.' }
    if (kind === 'http' && automation && isUnattended(exec)) return scheduled(structuredClone(args), exec)
    const requestApproval = approvalFor(kind)
    const native = requestApproval !== null
    const original = args
    const deny = code => ({ ok: false, status: 'not_approved', code, message: (kind === 'run' ? 'No command run.' : kind === 'http' || kind === 's3' ? 'No HTTP request sent.' : 'No sign-in started.') + ' Do not retry automatically.' })
    if (kind === 's3' && !native) return deny('approval_unavailable')
    const callId = typeof exec?.callId === 'string' ? exec.callId : ''
    let epoch, chat, approvalStarted
    if (native) {
      if (!callId || !exec.agent || exec.name !== toolFor(kind) || dispatched.has(exec)) return deny('invalid_execution')
      dispatched.add(exec)
      chat = chatOf(exec)
      if (!chat || exec.signal?.aborted || neverAsks(exec)) return deny('approval_disabled')
      epoch = tasks.epoch(chat)
      args = structuredClone(args)
    }
    let p = await prepare(kind, args, exec)
    if (p.refusal !== undefined) return p.refusal
    if (native) {
      const current = () => !exec.signal?.aborted && callId === exec.callId && chat === chatOf(exec) && epoch === tasks.epoch(chat) && !neverAsks(exec) &&
        exec.name === toolFor(kind) && (kind === 'http' || isDeepStrictEqual(args, original))
      if (!current() || p.chat !== chat) return deny('grant_invalidated')
      const session = p.scope === 'session'
      if (p.scope === 'once' || !tasks.approved(chat, p.cacheKey, reuseMs(p.caller), session)) {
        const card = await approvalCard(kind, p, args)
        if (!current()) return deny('grant_invalidated')
        approvalStarted = now()
        let decision
        try {
          decision = await requestApproval({ agent: exec.agent, toolName: toolFor(kind), callId, signal: exec.signal, reason: card.en, displayReason: card })
        } catch { return deny('approval_unavailable') }
        if (decision !== 'allowed-once') return deny(['rejected', 'cancelled'].includes(decision) ? 'approval_' + decision : 'approval_unavailable')
        const fresh = await prepare(kind, args, exec)
        if (fresh.refusal) return fresh.refusal
        if (!current() || fresh.chat !== chat || fresh.key !== p.key || fresh.cacheKey !== p.cacheKey) return deny('grant_invalidated')
        if (now() < approvalStarted || now() - approvalStarted > GRANT_MS) return deny('grant_expired')
        p = fresh
        if (p.scope !== 'once' && reuseMs(p.caller) > 0) tasks.approve(chat, p.cacheKey, session)
      }
    } else {
      const denied = claim(p, exec)
      if (denied !== null) return denied
    }
    if (kind === 'owner') return ownerSignin(args, exec, p)
    if (kind === 'signin') return signin(args, exec, p)
    const useId = 'kb-vault-' + callId
    const task = tasks.label(p.chat)
    try {
      if (kind === 's3') {
        const client = await hands()
        if (exec.signal?.aborted || tasks.epoch(chat) !== epoch || neverAsks(exec) || isUnattended(exec) ||
            callId !== exec.callId || exec.name !== TOOLS.s3 || chatOf(exec) !== chat || !isDeepStrictEqual(callerOf(exec), p.caller) ||
            !isDeepStrictEqual(args, original) || !Number.isFinite(approvalStarted) || now() < approvalStarted || now() - approvalStarted > GRANT_MS) return deny('grant_invalidated')
        const s3 = await client.call('s3', { entryId: p.entry.id, bucket: p.entry.bucket, version: p.entry.version, operation: args.operation, useId, task, caller: p.caller }, { timeoutMs: 45_000 })
        return { ok: s3.ok === true, status: s3.ok === true ? 'done' : 'error', s3 }
      }
      if (kind === 'http') {
        const timeoutMs = Number.isFinite(args.timeoutMs) ? args.timeoutMs : undefined
        const r = await callHands('http', {
          entryId: p.entry.id, useId, task, timeoutMs, ...(p.caller ? { caller: p.caller } : {}),
          request: { method: args.method ?? 'GET', url: args.url, headers: args.headers, body: args.body },
          inject: args.inject
        }, { timeoutMs: Math.min(timeoutMs ?? 30_000, 600_000) + 15_000 })
        return { ok: true, status: 'done', entry: { id: p.entry.id, name: clip(p.entry.name, 80) }, http: r }
      }
      const timeoutMs = Number.isFinite(args.timeoutMs) ? args.timeoutMs : undefined
      const r = await callHands('run', { entryId: p.entry.id, useId, task, argv: args.argv, env: args.env, cwd: args.cwd, timeoutMs, ...(p.caller ? { caller: p.caller } : {}) }, { timeoutMs: Math.min(timeoutMs ?? 30_000, 600_000) + 15_000 })
      return { ok: true, status: 'done', entry: { id: p.entry.id, name: clip(p.entry.name, 80) }, run: r }
    } catch (e) {
      if (kind === 's3') return S3_FAILED
      return failureOf(e)
    }
  }

  // ── live feeds (Adaptive UI 1.2) ───────────────────────────────────────────────────────────────────────────────────────────────────────────
  // One native card, asked inside dispatch like vault_http. Own chat only, never unattended, never on a cloud computer. The grant lives in `feeds`
  // (vault-feeds.mjs), shared with the route the card reads; nothing here sends a request.
  async function feed (args, exec) {
    const no = (code, message, status = 'refused') => ({ ok: false, status, code, message })
    if (feeds === null || requestHttpApproval === null) return no('feeds_unavailable', 'Live feeds are not available here. Show a snapshot instead.', 'error')
    if (!isObj(args)) return no('bad_request', 'The arguments are missing.', 'error')
    const callId = typeof exec?.callId === 'string' ? exec.callId : ''
    const deny = code => no(code, 'No live feed was started. Do not retry automatically.', 'not_approved')
    if (!callId || !exec.agent || exec.name !== TOOLS.feed || dispatched.has(exec)) return deny('invalid_execution')
    dispatched.add(exec)
    const chat = chatOf(exec)
    if (!chat || exec.signal?.aborted || neverAsks(exec)) return deny('approval_disabled')
    if (isUnattended(exec) === true) return no('held', 'Held: a live feed needs the owner, and this is a scheduled or unattended run. Nothing was started.', 'held')
    const caller = callerOf(exec)
    if (!isOwnChat(caller)) return no('own_chat_only', 'A live feed is only for the owner\'s own chat, not for a team, a sub-agent, an outside assistant, Telegram/WhatsApp or a cloud computer. Show a snapshot instead.')
    const parsed = parseFeed(args)
    if (parsed.ok !== true) return no(parsed.code, parsed.message)
    const verdict = async () => {
      const entries = await entriesNow()
      const named = resolveName(entries, args.entry, 'http')
      if (named.refusal !== undefined) return { refusal: named.refusal }
      const v = check({ entries, entryId: named.id ?? args.entry, url: parsed.feed.url, unattended: false, caller, teamName })
      if (v.ok !== true) return { refusal: no(v.code, v.reason.en) }
      if (!['apikey', 'secret', 'login'].includes(v.entry.kind)) return { refusal: no('not_a_key', 'A live feed uses an API key, a secret or a login, not a card.') }
      return { entry: v.entry }
    }
    let first
    try { first = await verdict() } catch (e) { return failureOf(e) }
    if (first.refusal !== undefined) return first.refusal
    const epoch = tasks.epoch(chat)
    const card = feedApprovalText({ entry: first.entry, feed: parsed.feed })
    let decision
    try {
      decision = await requestHttpApproval({ agent: exec.agent, toolName: TOOLS.feed, callId, signal: exec.signal, reason: card.en, displayReason: card })
    } catch { return deny('approval_unavailable') }
    if (decision !== 'allowed-once') return deny(['rejected', 'cancelled'].includes(decision) ? 'approval_' + decision : 'approval_unavailable')
    // What was approved must still be what is kept: same chat, no Stop or revocation since, the same entry, unchanged.
    if (exec.signal?.aborted || chatOf(exec) !== chat || tasks.epoch(chat) !== epoch || neverAsks(exec)) return deny('grant_invalidated')
    let again
    try { again = await verdict() } catch (e) { return failureOf(e) }
    if (again.refusal !== undefined || again.entry.id !== first.entry.id || again.entry.updatedAt !== first.entry.updatedAt) return deny('grant_invalidated')
    const g = feeds.grant({ chat, entry: again.entry, caller, feed: parsed.feed })
    const opened = await feeds.open(g.id)
    if (opened.ok !== true) return no(opened.code, FEED_OPEN[opened.code] ?? 'The connector did not answer as expected. Nothing is live. Show a snapshot instead.')
    say('live feed approved: ' + clip(parsed.feed.label, 40) + ' on ' + parsed.feed.origin + ' every ' + parsed.feed.every + ' s')
    return {
      ok: true,
      status: 'done',
      entry: { id: again.entry.id, name: clip(again.entry.name, 80) },
      feed: g,
      card: { source: { kind: 'vault', label: '<the service name>' }, node: { type: 'Live', id: 'live', feed: 'vault', grant: g.id, label: g.label, unit: g.unit, every: g.every, view: 'line' }, version: '0.9' }
    }
  }

  // ── payments (lot 5) ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  // The state of a payment request lives in Hands. The host remembers only which chat and which task each one was prepared in, so that a new message of the owner, Stop or another chat's
  // call ends it even if Hands is not reached. Approval is the owner's click in the payment panel (the route of the panel, writeGuard): never an engine card, so that a card in a chat set to
  // « never ask », or one answered from Telegram, can never pay.
  const payments = new Map() // requestId -> { chat, n }
  const HELD = { ok: false, status: 'held', code: 'held', message: 'Held: this is a scheduled or unattended run and nobody is there to approve a payment. Nothing was typed. Say in your last message what needs the owner.' }
  const DEAD = {
    cancelled: 'The owner did not approve this payment (or it was stopped). Nothing was typed. Do not try again unless the owner asks.',
    replaced: 'A newer payment request replaced this one. Nothing was typed.',
    expired: 'This payment request expired. Nothing was typed. Prepare the payment again if the owner still wants it.',
    refused: 'This payment request was already used. Nothing was typed again. Look at the shop\'s page and the owner\'s orders before preparing another.',
    running: 'This payment is being made.', done: 'This payment request was already used. Nothing was typed again. Look at the shop\'s page before preparing another.',
    unknown: 'This payment request does not exist any more (it expired, or the vault helper restarted). Nothing was typed. Prepare the payment again.'
  }
  /** The result for a request that is no longer usable; « cancelled » says by whom: the owner (not approved), or a new message or Stop (superseded: ask the owner again). */
  const endedBecause = (st) => {
    if (st.state === 'cancelled' && (st.why === 'new_message' || st.why === 'stopped' || st.why === 'superseded')) return { ok: false, status: 'refused', code: 'superseded', message: 'The owner wrote again or pressed Stop since the payment was prepared, so it is not valid any more. Nothing was typed. Ask the owner whether to go on, then prepare it again.' }
    if (st.state === 'cancelled' && st.why === 'owner') return { ok: false, status: 'not_approved', code: 'declined', message: 'The owner declined this payment. Nothing was typed. Do not try again unless the owner asks.' }
    return { ok: false, status: st.state === 'cancelled' ? 'not_approved' : 'refused', code: st.state, message: DEAD[st.state] ?? DEAD.unknown }
  }
  const forgetPayments = (chat) => { for (const [id, p] of payments) if (p.chat === chat) payments.delete(id) }
  /** A request of this chat ends (the owner spoke, Stop). Reaches Hands only when this chat has a request. Never throws. */
  const cancelPayments = (chat, why) => {
    try {
      if (typeof chat !== 'string' || chat === '' || ![...payments.values()].some((p) => p.chat === chat)) return Promise.resolve(0)
      forgetPayments(chat)
      return callHands('payCancel', { chat, reason: why }, { timeoutMs: 10_000 }).then((r) => r?.cancelled ?? 0, () => 0)
    } catch (e) { return Promise.resolve(0) }
  }
  tasks.onBegin((chat) => { cancelPayments(chat, 'new_message') })

  async function payPrepare (args, exec) {
    if (!isObj(args)) return { ok: false, status: 'error', message: 'The arguments are missing.' }
    if (isUnattended(exec) === true) { say('held: a scheduled run asked to prepare a payment'); return HELD }
    let entries
    try { entries = await entriesNow() } catch (e) { return failureOf(e) }
    const named = resolveName(entries, args.card, 'card')
    if (named.refusal !== undefined) return named.refusal
    const id = named.id ?? args.card
    const entry = typeof id === 'string' ? entries.find((e) => e.id === id) : undefined
    if (entry === undefined) return { ok: false, status: 'refused', code: 'no_entry', message: 'No such card. Call vault_list to see the entries.' }
    if (entry.kind !== 'card') return { ok: false, status: 'refused', code: 'not_a_card', message: 'Only a card can pay. Call vault_list to see the entries.' }
    if (entry.status !== 'ok') return { ok: false, status: 'refused', code: 'cannot_be_opened', message: '“' + clip(entry.name, 80) + '” cannot be opened with the current key. Tell the owner.' }
    const caller = callerOf(exec)
    const who = allows(entry, caller, teamName)
    if (who.ok !== true) return { ok: false, status: 'refused', code: who.code, message: who.reason.en, reason: who.reason }
    const chat = chatOf(exec)
    try {
      const r = await callHands('payPrepare', {
        cardId: entry.id, amount: { value: args.amount, currency: typeof args.currency === 'string' ? args.currency.trim().toUpperCase() : args.currency },
        ...(typeof args.url === 'string' && args.url.trim() !== '' ? { url: args.url.trim() } : {}), chat, task: tasks.label(chat),
        ...(caller ? { caller } : {}), forceAsk: true
      }, { timeoutMs: 90_000 })
      if (r.mode?.auto === true) {
        await callHands('payCancel', { requestId: r.requestId, reason: 'stopped' }).catch(() => {})
        return { ok: false, status: 'refused', code: 'approval_needed', message: 'A chat payment requires explicit approval.' }
      }
      payments.set(r.requestId, { chat, n: tasks.current(chat) })
      if (payments.size > 200) payments.delete(payments.keys().next().value)
      return {
        ok: true, status: 'prepared', requestId: r.requestId, expiresAt: r.expiresAt,
        card: { name: clip(r.card?.name, 80), ...(r.card?.last4 ? { last4: r.card.last4 } : {}), ...(r.card?.brand ? { brand: r.card.brand } : {}) },
        shop: r.shop?.origin, page: clip(r.shop?.url, 300), amount: r.amount, submit: r.submit?.label ?? '',
        fields: (r.fields ?? []).map((f) => ({ role: f.role, origin: f.origin })), foreign: r.foreign === true,
        mode: 'ask',
        next: 'Call vault_pay with this requestId: the owner is asked in the payment panel next to the chat' + (r.needsCvv ? ' (they type the security code there)' : '') + '. Tell them a payment is waiting for them, then wait. Never ask for the card number or the code in the chat.'
      }
    } catch (e) { return failureOf(e) }
  }

  /** Waits (polling Hands, which holds the state) until the owner approves or the request dies. `{ state }`, or the result to hand back. */
  async function awaitApproval (requestId, exec) {
    const until = now() + payWaitMs
    for (;;) {
      if (exec?.signal?.aborted === true) { await callHands('payCancel', { requestId, reason: 'stopped' }).catch(() => {}); return { done: { ok: false, status: 'not_approved', code: 'stopped', message: 'Stopped before the owner approved. Nothing was typed.' } } }
      const st = await callHands('payState', { requestId }, { timeoutMs: 10_000 })
      if (st.state === 'approved') return { state: st }
      if (st.state !== 'prepared') return { done: endedBecause(st) }
      if (now() >= until) { await callHands('payCancel', { requestId, reason: 'timeout' }).catch(() => {}); return { done: { ok: false, status: 'not_approved', code: 'timeout', message: 'The owner did not answer in time. Nothing was typed. Tell them a payment was waiting; prepare it again if they still want it.' } } }
      await new Promise((r) => setTimeout(r, payPollMs))
    }
  }

  async function pay (args, exec) {
    if (!isObj(args)) return { ok: false, status: 'error', message: 'The arguments are missing.' }
    if (isUnattended(exec) === true) { say('held: a scheduled run asked to pay'); return HELD }
    const requestId = typeof args.request === 'string' ? args.request : ''
    if (requestId === '') return { ok: false, status: 'error', code: 'bad_request', message: 'The `request` of vault_pay_prepare is needed.' }
    const chat = chatOf(exec)
    const rec = payments.get(requestId)
    if (rec !== undefined && chat !== '' && (rec.chat !== chat || tasks.current(chat) !== rec.n)) {
      payments.delete(requestId)
      callHands('payCancel', { requestId, reason: 'superseded' }).catch(() => {})
      return { ok: false, status: 'refused', code: 'superseded', message: 'The owner wrote again (or this is another chat) since the payment was prepared, so it is not valid any more. Nothing was typed. Ask the owner whether to go on, then prepare it again.' }
    }
    try {
      const st = await callHands('payState', { requestId }, { timeoutMs: 10_000 })
      if (st.state === 'unknown') { payments.delete(requestId); return { ok: false, status: 'refused', code: 'unknown_request', message: DEAD.unknown } }
      if (st.state !== 'prepared' && st.state !== 'approved') return endedBecause(st)
      if (st.mode?.auto === true) return { ok: false, status: 'refused', code: 'approval_needed', message: 'A chat payment requires explicit approval.' }
      if (st.state === 'prepared') {
        const w = await awaitApproval(requestId, exec)
        if (w.done !== undefined) { payments.delete(requestId); return w.done }
      }
      // The owner may have written, or pressed Stop, while the call waited.
      if (chat !== '' && rec !== undefined && tasks.current(chat) !== rec.n) { callHands('payCancel', { requestId, reason: 'superseded' }).catch(() => {}); payments.delete(requestId); return { ok: false, status: 'refused', code: 'superseded', message: 'The owner wrote again since the payment was prepared, so it is not valid any more. Nothing was typed.' } }
      const r = await callHands('payExecute', { requestId, task: tasks.label(chat) }, { timeoutMs: 180_000 })
      payments.delete(requestId)
      return {
        ok: true, status: 'done', sent: true, paid: 'unknown',
        payment: { how: r.how, amount: r.amount, navigated: r.navigated === true, finalOrigin: r.finalOrigin ?? null, note: r.note },
        message: 'The card form was SENT. That is not proof the shop took the payment: read the shop\'s page now and tell the owner what it says.'
      }
    } catch (e) { payments.delete(requestId); return failureOf(e) }
  }

  // ── the relay (vault lot 2): on a cloud computer, the vault is the one of the owner's OWN computer ──────────────────────────────
  // `relay`: `{ items(team), ask(body), state(id) }`, each answering `{ status, body }` from the server (kybernos-cloud adds the computer's token). The cloud computer holds
  // no secret: it names the item and the request, the owner's computer asks the owner on its own card, makes the call and sends back the answer with the value hidden.
  const RELAY_ONLY = { ok: false, status: 'refused', code: 'not_on_cloud_computer', message: 'On a cloud computer only vault_list and vault_http are available: the vault is on the owner\'s own computer, which makes the call. Signing in, running a command and paying are done from the owner\'s computer.' }
  const teamOfCaller = (exec) => { const c = callerOf(exec); return c !== null && Array.isArray(c.teams) && c.teams.length > 0 ? c.teams[0] : null }
  const serverRefusal = (r, fallback) => {
    const code = isObj(r?.body) && typeof r.body.error === 'string' ? r.body.error : (r?.status === 0 ? 'server_unreachable' : fallback)
    const message = isObj(r?.body) && typeof r.body.message === 'string' ? r.body.message : (r?.status === 0 ? 'The Kybernos server could not be reached. Nothing was used.' : 'The request was refused. Nothing was used.')
    return { ok: false, status: 'refused', code, message }
  }
  async function relayList (args, exec) {
    const team = teamOfCaller(exec)
    const r = await relay.items(team)
    if (r?.status !== 200 || !isObj(r.body)) return serverRefusal(r, 'list_failed')
    const q = typeof args.query === 'string' ? args.query.toLowerCase() : ''
    const entries = (Array.isArray(r.body.items) ? r.body.items : [])
      .filter((e) => isObj(e) && (typeof args.kind !== 'string' || e.kind === args.kind))
      .map((e) => ({ id: e.id, kind: e.kind, name: clip(e.name, 80), sites: Array.isArray(e.origins) ? e.origins : [], fields: FIELDS[e.kind] ?? [] }))
      .filter((e) => q === '' || e.name.toLowerCase().includes(q) || e.sites.some((x) => x.toLowerCase().includes(q)))
    return {
      ok: true, status: 'done', entries,
      note: 'These are kept on the owner\'s own computer. Each vault_http waits for the owner\'s yes on that computer (at most 8 minutes)' + (r.body.owner_computer_online === false ? '; it looks off or asleep right now.' : '.')
    }
  }
  async function relayHttp (args, exec) {
    if (!isObj(args)) return { ok: false, status: 'error', message: 'The arguments are missing.' }
    if (isUnattended(exec) === true) { say('held: a scheduled run on a cloud computer asked the owner\'s vault'); return { ok: false, status: 'held', code: 'held', message: 'Held: a scheduled run cannot wait for the owner. Nothing was used. Say in your last message what you needed.' } }
    const team = teamOfCaller(exec)
    let entry = typeof args.entry === 'string' ? args.entry : ''
    if (entry === '') { // the only item saved for the address, as on the owner's computer
      const o = originOfUrl(args.url)
      if (o.ok !== true) return { ok: false, status: 'refused', code: o.code, message: o.reason.en }
      const l = await relay.items(team)
      const fit = (Array.isArray(l?.body?.items) ? l.body.items : []).filter((e) => isObj(e) && Array.isArray(e.origins) && e.origins.includes(o.origin))
      if (fit.length !== 1) return { ok: false, status: 'refused', code: fit.length === 0 ? 'no_entry' : 'ambiguous', message: fit.length === 0 ? 'No item of the owner\'s vault open to this work is saved for ' + o.origin + '. Call vault_list.' : 'Several items fit ' + o.origin + ': name one by its id (vault_list).' }
      entry = fit[0].id
    }
    const made = await relay.ask({
      item_id: entry,
      ...(team === null ? {} : { team }),
      request: { method: String(args.method ?? 'GET').toUpperCase(), url: args.url, ...(isObj(args.headers) ? { headers: args.headers } : {}), ...(typeof args.body === 'string' ? { body: args.body } : {}), inject: args.inject },
      ...(typeof args.purpose === 'string' && args.purpose.trim() !== '' ? { purpose: clip(args.purpose, 200) } : {})
    })
    if (made?.status !== 200 || !isObj(made.body) || typeof made.body.id !== 'string') return serverRefusal(made, 'ask_failed')
    const id = made.body.id
    say('relayed to the owner\'s computer: ' + clip(entry, 40))
    const until = now() + relayWaitMs
    for (;;) {
      if (exec?.signal?.aborted === true) return { ok: false, status: 'not_approved', code: 'stopped', message: 'Stopped while the owner\'s computer was asked. If it answers later, nothing comes back here.' }
      await new Promise((r) => setTimeout(r, relayPollMs))
      const st = await relay.state(id)
      const b = isObj(st?.body) ? st.body : {}
      if (b.state === 'done') {
        const res = isObj(b.result) ? b.result : {}
        return { ok: true, status: 'done', entry: { id: entry }, madeBy: 'the owner\'s computer', http: { status: res.status, headers: res.headers, body: res.body, truncated: res.truncated === true } }
      }
      if (b.state === 'refused') return { ok: false, status: 'not_approved', code: b.code ?? 'declined', message: 'The owner did not allow this use on their computer. Nothing was used. Do not ask again in this task unless the owner says so.' }
      if (b.state === 'failed') return { ok: false, status: 'error', code: b.code ?? 'failed', message: clip(b.reason ?? 'The owner\'s computer could not make the call.', 300) }
      if (b.state === 'expired') return { ok: false, status: 'not_approved', code: 'expired', message: 'The owner did not answer on their computer within 8 minutes (it may be off or asleep). Nothing was used. Tell the owner what you wanted to do; they can ask you again.' }
      if (now() >= until) return { ok: false, status: 'not_approved', code: 'expired', message: 'No answer from the owner\'s computer in time. Nothing was used.' }
    }
  }

  const definitions = {
    [TOOLS.list]: {
      name: TOOLS.list,
      description: DESCRIPTIONS.vault_list,
      parameters: PARAMETERS.vault_list,
      render: (_args, value) => resultOf(value),
      execute: async (args, exec) => {
        try {
          const a = isObj(args) ? args : {}
          if (relay !== null) return await relayList(a, exec)
          if (automation && isUnattended(exec)) return scheduled(a, exec, true)
          const caller = callerOf(exec)
          const q = typeof a.query === 'string' ? a.query.toLowerCase() : ''
          const rows = (await entriesNow())
            .filter((e) => (typeof a.kind !== 'string' || e.kind === a.kind) && (e.kind !== 's3' || !isUnattended(exec)) && allows(e, caller).ok === true)
            .map(summaryOf)
            .filter((e) => q === '' || e.name.toLowerCase().includes(q) || e.sites.some((s) => s.toLowerCase().includes(q)))
          return { ok: true, status: 'done', entries: rows }
        } catch (e) { return failureOf(e) }
      }
    },
    [TOOLS.http]: { name: TOOLS.http, description: DESCRIPTIONS.vault_http, parameters: PARAMETERS.vault_http, render: (_args, value) => resultOf(value), execute: async (args, exec) => { try { return relay !== null ? await relayHttp(args, exec) : await use('http', args, exec) } catch (e) { return failureOf(e) } } },
    [TOOLS.run]: { name: TOOLS.run, description: DESCRIPTIONS.vault_run, parameters: PARAMETERS.vault_run, render: (_args, value) => resultOf(value), execute: async (args, exec) => { try { return relay !== null ? RELAY_ONLY : await use('run', args, exec) } catch (e) { return failureOf(e) } } },
    [TOOLS.signin]: { name: TOOLS.signin, description: DESCRIPTIONS.vault_signin, parameters: PARAMETERS.vault_signin, render: (_args, value) => resultOf(value), execute: async (args, exec) => { try { return relay !== null ? RELAY_ONLY : await use('signin', args, exec) } catch (e) { return failureOf(e) } } },
    [TOOLS.ownerSignin]: { name: TOOLS.ownerSignin, description: DESCRIPTIONS.vault_owner_signin, parameters: PARAMETERS.vault_owner_signin, render: (_args, value) => resultOf(value), execute: async (args, exec) => { try { return relay !== null ? RELAY_ONLY : await use('owner', args, exec) } catch (e) { return failureOf(e) } } },
    [TOOLS.payPrepare]: { name: TOOLS.payPrepare, description: DESCRIPTIONS.vault_pay_prepare, parameters: PARAMETERS.vault_pay_prepare, render: (_args, value) => resultOf(value), execute: async (args, exec) => { try { return relay !== null ? RELAY_ONLY : await payPrepare(args, exec) } catch (e) { return failureOf(e) } } },
    [TOOLS.feed]: { name: TOOLS.feed, description: DESCRIPTIONS.vault_feed, parameters: PARAMETERS.vault_feed, render: (_args, value) => resultOf(value), execute: async (args, exec) => { try { return relay !== null ? RELAY_ONLY : await feed(args, exec) } catch (e) { return failureOf(e) } } },
    [TOOLS.pay]: { name: TOOLS.pay, description: DESCRIPTIONS.vault_pay, parameters: PARAMETERS.vault_pay, render: (_args, value) => resultOf(value), execute: async (args, exec) => { try { return relay !== null ? RELAY_ONLY : await pay(args, exec) } catch (e) { return failureOf(e) } } },
    [TOOLS.s3]: { name: TOOLS.s3, description: DESCRIPTIONS.vault_s3, parameters: PARAMETERS.vault_s3, render: (_args, value) => resultOf(value), execute: async (args, exec) => { try { return relay !== null ? S3_REFUSED : await use('s3', args, exec) } catch { return S3_FAILED } } }
  }

  return {
    definitions,
    tasks,
    /** Ends the payment requests of a chat (the owner pressed Stop); `why` goes to the journal. Reaches Hands only when the chat has a request. Never throws. */
    cancelPayments,
    /** The engine's `tools/pre-execute` answer for a call of one of our tools: `{ kind: 'ask', … }`, a `deny`, or null (let it run). Never throws. */
    async gate (exec) {
      try {
        if (relay !== null) return null // the owner's computer asks, on its own card
        if (isObj(exec) && (exec.name === TOOLS.feed || exec.name === TOOLS.s3)) return neverAsks(exec) ? { kind: 'deny', reason: NEVER.en, displayReason: NEVER } : null // asked inside dispatch
        if (!isObj(exec) || (exec.name !== TOOLS.http && exec.name !== TOOLS.run && exec.name !== TOOLS.signin && exec.name !== TOOLS.ownerSignin)) return null
        const kind = exec.name === TOOLS.http ? 'http' : exec.name === TOOLS.run ? 'run' : exec.name === TOOLS.signin ? 'signin' : 'owner'
        if (approvalFor(kind) !== null) return neverAsks(exec) ? { kind: 'deny', reason: NEVER.en, displayReason: NEVER } : null
        const args = isObj(exec.arguments) ? exec.arguments : {}
        const p = await prepare(kind, args, exec)
        if (p.refusal !== undefined) return null // the tool answers with the reason: the owner is not asked about something that cannot happen
        const callId = typeof exec.callId === 'string' ? exec.callId : ''
        if (callId === '') return null // no identity for the grant: the tool answers not_approved
        if (neverAsks(exec) === true) return { kind: 'deny', reason: NEVER.en, displayReason: NEVER }
        const reused = p.scope !== 'once' && tasks.approved(p.chat, p.cacheKey ?? p.key, reuseMs(p.caller), p.scope === 'session')
        const id = grantId(exec, p.chat)
        const grant = { callId, key: p.key, chat: p.chat, epoch: tasks.epoch(p.chat), at: now(), reused }
        const remember = () => {
          grants.set(id, grant)
          if (grants.size > 500) grants.delete(grants.keys().next().value)
        }
        if (reused) { remember(); return null }
        const card = await approvalCard(kind, p, args)
        remember()
        return { kind: 'ask', reason: card.en, displayReason: card }
      } catch (e) { return null }
    },
    /** For the tests: how many grants wait. */
    pending: () => grants.size
  }
}
