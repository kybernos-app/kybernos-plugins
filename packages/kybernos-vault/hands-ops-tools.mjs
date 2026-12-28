// kybernos-vault — Hands operations behind the tools the model can call (`vault_http`, `vault_run`). The secret is read, used and masked INSIDE Hands: the host and the
// model only ever receive the masked result. Owned by the « tools » lot-3 work.
//
//   http { entryId, useId, task?, request: { method, url, headers?, body? }, inject: Inject | [Inject], timeoutMs? }
//        Inject = { where: 'header'|'query'|'body', name?, template?, field? }
//        -> { status, headers (an allow-list, masked), body (masked, capped), truncated, bytes, redirect?: { refused: true, toOrigin } }
//   run  { entryId, useId, task?, argv: [string], env: { NAME: 'field of the entry' }, cwd?, timeoutMs? }
//        -> { exitCode, signal, stdout (masked, capped), stderr (masked, capped), timedOut, truncated: { stdout, stderr } }
//
// Refinements of the first header (2026-12-04): `task` goes to the one-use ledger and the activity log; `inject.field` says which field of the entry is injected (default:
// `password` of a login, `value` of an API key or a secret); `inject.template` may use `{{secret}}` (that field) and `{{<field>}}` (any text field of the entry, for
// instance `{{username}}:{{password}}`); `inject.name` is the header or the query parameter (not used for `body`, where the model writes the placeholders in its body).
//
// Both claim `useId` in the one-use ledger first (`ctx.uses()`): a second claim of the same id is `already_used`, an interrupted use is `uncertain` and nothing here replays it.
// They run the checker of the host again with the real entries (the last word: an address the entry is not saved for, a card, an entry that cannot be opened). Before anything
// is sent the use ends as `not_entered`; once the request or the process has started, it is `submitted` (or `uncertain` if it did not finish).
//
// Limits: `http` is https only (http only for an entry saved for an address on this computer), follows at most 3 redirects and only to a site the entry is saved for (the
// secret is never sent anywhere else), and reads at most READ_CAP bytes; `run` takes an argv (no shell string), a scrubbed environment plus the mapped secrets, a timeout
// and the same caps. What comes back is masked (plain, URL-encoded, base64 and JSON-escaped, for EVERY value of the vault) BEFORE it is cut, with a margin so that a value
// split by the cut never leaves its beginning.
import { spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { createMasker } from './vault-mask.mjs'
import { check, entryOrigins } from './vault-checker.mjs'
import { originMatches } from './vault-origin.mjs'
import { UseError } from './vault-uses.mjs'
import { allows, callerLabel, callerOf, isOwnChat } from './vault-access.mjs'
import { S3_OPERATIONS, S3_ORIGIN, readS3Config } from './vault-s3.mjs'
import { INVENTORY, inventoryURL, validTask } from './vault-automation.mjs'

export const TOOL_OPS = ['http', 'run', 's3', 'automationRead']
/** The operations that wait for a website or a process: Hands serves them beside the others (hands-server.mjs `serveStream`), never in front of them. */
export const LONG_OPS = TOOL_OPS

export const READ_CAP = 512 * 1024 // what is read from a response or a process before it is masked
export const RETURN_CAP = 64 * 1024 // what the model receives, after the mask
export const BODY_CAP = 256 * 1024
const DEFAULT_TIMEOUT = 30_000
const MAX_TIMEOUT = 10 * 60_000
const MAX_REDIRECTS = 3
const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])
const KEPT_HEADERS = new Set(['content-type', 'content-length', 'content-language', 'location', 'retry-after', 'date', 'etag', 'last-modified', 'cache-control', 'www-authenticate', 'x-request-id', 'request-id', 'ratelimit-remaining', 'ratelimit-reset', 'x-ratelimit-remaining', 'x-ratelimit-reset'])
const FORBIDDEN_REQUEST_HEADERS = new Set(['host', 'content-length', 'connection', 'transfer-encoding', 'upgrade', 'te', 'trailer', 'proxy-authorization', 'proxy-connection', 'keep-alive', 'expect'])
const FORBIDDEN_ENV = /^(PATH|HOME|IFS|ENV|BASH_ENV|SHELL|NODE_OPTIONS|NODE_PATH|LD_.*|DYLD_.*|PYTHONPATH|PYTHONSTARTUP|PERL5LIB|RUBYLIB|CLASSPATH)$/i
const KEPT_ENV = ['PATH', 'HOME', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TMPDIR', 'TZ', 'USER', 'LOGNAME', 'SystemRoot', 'COMSPEC', 'PATHEXT', 'TEMP', 'TMP', 'USERPROFILE']
const DEFAULT_FIELD = { login: 'password', apikey: 'value', secret: 'value' }

const bad = (message, code = 'bad_request') => { const e = new Error(message); e.code = code; return e }
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const notEntered = (message, code) => new UseError(message, code, true)

// ── what is asked ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const checkIds = (p) => {
  if (typeof p.useId !== 'string' || p.useId.length < 8 || p.useId.length > 200) throw bad('A use id of 8 to 200 characters is required.')
  if (typeof p.entryId !== 'string' || p.entryId === '') throw bad('An entry id is required.')
  if (p.task !== undefined && (typeof p.task !== 'string' || p.task.length > 200)) throw bad('The task must be text of at most 200 characters.')
}

const timeoutOf = (p) => {
  if (p.timeoutMs === undefined) return DEFAULT_TIMEOUT
  if (!Number.isFinite(p.timeoutMs) || p.timeoutMs < 100) throw bad('timeoutMs must be a number of at least 100.')
  return Math.min(p.timeoutMs, MAX_TIMEOUT)
}

function parseHttp (p) {
  checkIds(p)
  const r = p.request
  if (!isObj(r)) throw bad('A request is required.')
  const method = String(r.method ?? 'GET').toUpperCase()
  if (!METHODS.has(method)) throw bad('The method must be one of ' + [...METHODS].join(', ') + '.')
  if (typeof r.url !== 'string') throw bad('The request needs a url.')
  const headers = {}
  if (r.headers !== undefined) {
    if (!isObj(r.headers)) throw bad('Headers must be an object of text values.')
    for (const [k, v] of Object.entries(r.headers)) {
      if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(k) || typeof v !== 'string' || /[\r\n\u0000]/.test(v)) throw bad('A header is not valid: ' + String(k).slice(0, 40) + '.')
      if (FORBIDDEN_REQUEST_HEADERS.has(k.toLowerCase())) throw bad('The header "' + k + '" is set by the vault, not by the caller.')
      headers[k] = v
    }
  }
  let body
  if (r.body !== undefined && r.body !== null) {
    body = typeof r.body === 'string' ? r.body : JSON.stringify(r.body)
    if (Buffer.byteLength(body) > BODY_CAP) throw bad('The body is too large (at most ' + BODY_CAP + ' bytes).')
    if (method === 'GET' || method === 'HEAD') throw bad(method + ' has no body.')
  }
  const list = Array.isArray(p.inject) ? p.inject : [p.inject]
  if (list.length === 0 || list.length > 4) throw bad('Give 1 to 4 places to inject the secret.')
  const inject = list.map((i) => {
    if (!isObj(i) || !['header', 'query', 'body'].includes(i.where)) throw bad('inject.where must be header, query or body.')
    if (i.where !== 'body' && (typeof i.name !== 'string' || i.name === '' || i.name.length > 100)) throw bad('inject.name is the header or the query parameter.')
    if (i.where === 'header' && (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(i.name) || FORBIDDEN_REQUEST_HEADERS.has(i.name.toLowerCase()))) throw bad('inject.name is not a usable header name.')
    if (i.template !== undefined && (typeof i.template !== 'string' || i.template.length > 500)) throw bad('inject.template must be text of at most 500 characters.')
    if (i.field !== undefined && (typeof i.field !== 'string' || !/^[a-z][A-Za-z0-9_]{0,40}$/.test(i.field))) throw bad('inject.field is a field name of the entry.')
    return { where: i.where, name: i.name, template: i.template, field: i.field }
  })
  return { useId: p.useId, entryId: p.entryId, task: p.task ?? null, caller: callerOf(p.caller), method, url: r.url, headers, body, inject, timeoutMs: timeoutOf(p), mcp: p.mcp === true }
}

function parseRun (p) {
  checkIds(p)
  if (!Array.isArray(p.argv) || p.argv.length === 0 || p.argv.length > 64) throw bad('argv is a list of 1 to 64 strings (the command and its arguments, never a shell line).')
  for (const a of p.argv) if (typeof a !== 'string' || a.length > 8192 || a.includes('\u0000')) throw bad('Each argv element is text of at most 8192 characters.')
  if (p.argv[0] === '') throw bad('argv[0] is the command to run.')
  const env = {}
  if (p.env !== undefined) {
    if (!isObj(p.env)) throw bad('env maps a variable name to a field of the entry.')
    for (const [name, field] of Object.entries(p.env)) {
      if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(name) || FORBIDDEN_ENV.test(name)) throw bad('The variable name "' + String(name).slice(0, 40) + '" cannot be used.')
      if (typeof field !== 'string' || !/^[a-z][A-Za-z0-9_]{0,40}$/.test(field)) throw bad('env.' + name + ' must name a field of the entry.')
      env[name] = field
    }
  }
  if (p.cwd !== undefined && (typeof p.cwd !== 'string' || p.cwd === '' || p.cwd.includes('\u0000'))) throw bad('cwd must be a folder path.')
  return { useId: p.useId, entryId: p.entryId, task: p.task ?? null, caller: callerOf(p.caller), argv: p.argv, env, cwd: p.cwd, timeoutMs: timeoutOf(p) }
}

// ── the secret, used and hidden ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A text field of the entry's secret, or a refusal that says nothing of the value. */
const fieldOf = (secret, field) => {
  const v = Object.prototype.hasOwnProperty.call(secret, field) ? secret[field] : undefined
  if (typeof v !== 'string' || v === '') throw notEntered('This entry has no field called "' + field + '".', 'bad_field')
  return v
}

/** `{{secret}}` is the chosen field, `{{name}}` any text field of the entry. Returns the text and the values that went in (to be hidden too). */
function render (template, secret, field, encode = (v) => v) {
  const used = []
  const text = template.replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g, (m, key) => {
    const v = fieldOf(secret, key === 'secret' ? field : key)
    used.push(v)
    return encode(v)
  })
  return { text, used }
}

/** Hide every value of the vault, then cut. The cut leaves a margin the length of the longest value (times three, for the encodings) so a value split by it is not left half. */
function hider (vault, extra) {
  const values = vault.maskSecrets()
  // A service that answers in JSON and quotes what it received gives the escaped form escaped again: the masker also searches the escape of each escaped form.
  const escaped = [...values, ...extra].map((v) => JSON.stringify(v).slice(1, -1)).filter((v, i) => v !== [...values, ...extra][i])
  const mask = createMasker([...values, ...extra, ...escaped])
  const margin = 3 * Math.max(0, ...values.map((v) => v.length), ...extra.map((v) => v.length)) + 8
  return (raw, rawWasCut, cap = RETURN_CAP) => {
    const safe = rawWasCut && raw.length > margin ? raw.slice(0, raw.length - margin) : raw
    const masked = mask(safe)
    if (masked.length <= cap) return { text: masked, truncated: rawWasCut || safe.length < raw.length }
    return { text: masked.slice(0, cap), truncated: true }
  }
}

const decodeUtf8 = (chunks) => Buffer.concat(chunks).toString('utf8')

async function readCapped (response) {
  const chunks = []
  let size = 0
  let cut = false
  if (response.body === null || response.body === undefined) return { text: '', cut, bytes: 0 }
  const reader = response.body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      const room = READ_CAP - size
      if (value.length > room) { chunks.push(value.subarray(0, room)); size += room; cut = true; break }
      chunks.push(value)
      size += value.length
    }
  } finally {
    try { await reader.cancel() } catch (e) { /* already closed */ }
  }
  return { text: decodeUtf8(chunks), cut, bytes: size }
}

export function makeToolOps (ctx, { readS3 = readS3Config, inventoryFetch = (...args) => fetch(...args) } = {}) {
  const allowedFor = (entry, origin) => entryOrigins(entry).some((o) => originMatches(o, origin))

  async function s3 (p) {
    checkIds(p)
    const { entryId, useId, task, operation, bucket, version } = p
    const caller = callerOf(p.caller)
    if (!S3_OPERATIONS.includes(operation) || Object.keys(p).some(k => !['entryId', 'useId', 'task', 'operation', 'bucket', 'version', 'caller'].includes(k))) throw bad('Invalid S3 operation.')
    if (caller?.via !== 'direct' || !Array.isArray(p.caller.teams) || p.caller.teams.length !== 0 || p.caller.sub !== false) throw bad('S3 is for your own chat only.', 'own_chat_only')
    const vault = await ctx.vault()
    const uses = await ctx.uses()
    return uses.run({ id: useId, kind: 's3', origin: S3_ORIGIN, itemId: entryId, task }, async () => {
      const e = vault.list().find(row => row.id === entryId)
      if (e?.kind !== 's3' || e.status !== 'ok' || e.bucket !== bucket || e.version !== version || !allows(e, caller).ok) {
        throw notEntered('S3 approval no longer applies.', 's3_changed')
      }
      return vault.withS3(entryId, { operation, version, bucket, task, by: callerLabel(caller) }, pair => readS3(pair, operation))
    })
  }

  async function http (params) {
    const a = parseHttp(params)
    if (a.caller?.via === 'automation') throw notEntered('Scheduled calls require a dedicated read permission.', 'held')
    const vault = await ctx.vault()
    const uses = await ctx.uses()
    let origin = null
    try { origin = new URL(a.url).origin } catch (e) { /* the checker says so below */ }
    return uses.run({ id: a.useId, kind: 'http', origin, itemId: a.entryId, task: a.task }, async () => {
      const entries = vault.list()
      const verdict = check({ entries, entryId: a.entryId, url: a.url, caller: a.caller })
      if (verdict.ok !== true) throw notEntered(verdict.reason.en, verdict.code)
      const entry = verdict.entry
      // An internal pin can only narrow an HTTP use. Validate in the same synchronous turn as withSecret.
      const pin = params.trialPin
      if (pin !== undefined) {
        if (!pin || a.caller?.via !== 'direct' || params.caller.sub !== false || !Array.isArray(params.caller.teams) || params.caller.teams.length ||
            origin !== 'https://api.scaleway.com' || !entry.origins?.includes(origin) || entry.kind !== 'apikey' || entry.status !== 'ok' ||
            !Number.isSafeInteger(pin.version) || pin.version !== entry.version || pin.updatedAt !== entry.updatedAt ||
            !Number.isSafeInteger(pin.until) || pin.until <= Date.now()) throw notEntered('Trial authorization changed.', 'trial_changed')
      }
      let sent = false
      try {
        return await vault.withSecret(entry.id, { purpose: 'http ' + a.method + ' ' + verdict.origin, task: a.task, by: callerLabel(a.caller) }, async (secret) => {
          let url = new URL(a.url)
          const headers = { 'user-agent': 'kybernos-vault', ...a.headers }
          let body = a.body
          const contentType = Object.entries(headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1] ?? ''
          const encodeBody = /json/i.test(contentType) ? (v) => JSON.stringify(v).slice(1, -1) : /x-www-form-urlencoded/i.test(contentType) ? encodeURIComponent : (v) => v
          const hidden = []
          for (const i of a.inject) {
            const field = i.field ?? DEFAULT_FIELD[entry.kind] ?? 'value'
            if (i.where === 'body') {
              if (body === undefined) throw notEntered('inject.where "body" needs a request body that holds {{secret}}.', 'bad_template')
              const r = render(body, secret, field, encodeBody)
              if (r.used.length === 0) throw notEntered('The body does not hold {{secret}}, so nothing would be injected.', 'bad_template')
              body = r.text
              hidden.push(...r.used)
            } else {
              const r = render(i.template ?? '{{secret}}', secret, field)
              if (/[\r\n\u0000]/.test(r.text)) throw notEntered('The secret cannot be placed in a header: it holds a line break.', 'bad_field')
              hidden.push(...r.used, r.text)
              if (i.where === 'header') headers[i.name] = r.text
              else url.searchParams.set(i.name, r.text)
            }
          }
          const hide = hider(vault, hidden)
          let method = a.method
          let redirect
          let response
          sent = true // from here on the website may have the secret
          for (let hop = 0; ; hop += 1) {
            const timeout = pin === undefined ? a.timeoutMs : Math.min(a.timeoutMs, pin.until - Date.now())
            if (timeout <= 0) throw notEntered('Trial expired.', 'trial_changed')
            response = await fetch(url, { method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(timeout) })
            if (pin !== undefined) break // Not even a same-origin redirect may change a trial operation.
            if (![301, 302, 303, 307, 308].includes(response.status)) break
            const location = response.headers.get('location')
            let next = null
            try { next = location === null ? null : new URL(location, url) } catch (e) { next = null }
            if (next === null) break
            // The secret goes only where the entry is saved for: any other site stops here, and the model is told where it was sent.
            if (hop >= MAX_REDIRECTS || (next.origin !== url.origin && (next.protocol !== url.protocol || !allowedFor(entry, next.origin)))) {
              redirect = { refused: true, toOrigin: hide(next.origin, false).text }
              break
            }
            try { await response.body?.cancel() } catch (e) { /* closed */ }
            if (response.status !== 307 && response.status !== 308) { method = 'GET'; body = undefined }
            url = next
          }
          const read = await readCapped(response)
          // A connector's answer is read by the host (a live feed), never by the model: a long list of tools comes whole, with its session.
          const shown = hide(read.text, read.cut, a.mcp ? READ_CAP : RETURN_CAP)
          const outHeaders = {}
          if (a.mcp && response.headers.has('mcp-session-id')) outHeaders['mcp-session-id'] = response.headers.get('mcp-session-id')
          for (const [k, v] of response.headers) if (KEPT_HEADERS.has(k)) outHeaders[k] = hide(v, false).text
          return { status: response.status, headers: outHeaders, body: shown.text, truncated: shown.truncated, bytes: read.bytes, ...(redirect === undefined ? {} : { redirect }) }
        })
      } catch (e) {
        if (e instanceof UseError) throw e
        if (!sent) throw notEntered(e?.code === 'cannot_be_opened' ? e.message : 'The request could not be prepared: ' + String(e?.message ?? e).slice(0, 160), e?.code ?? 'not_sent')
        throw e // sent, and the answer is not known: the ledger says `uncertain`
      }
    })
  }

  async function run (params) {
    const a = parseRun(params)
    const vault = await ctx.vault()
    const uses = await ctx.uses()
    return uses.run({ id: a.useId, kind: 'run', origin: null, itemId: a.entryId, task: a.task }, async () => {
      const verdict = check({ entries: vault.list(), entryId: a.entryId, caller: a.caller })
      // vault_run is for the owner's own chat only (2026-12-10): a command can send a value anywhere, so nobody else gets it, whatever a host says before.
      if (!isOwnChat(a.caller)) throw notEntered('vault_run is only for the owner\'s own chat, not for a team, a sub-agent, an outside assistant, Telegram/WhatsApp or a cloud computer. Nothing was run.', 'own_chat_only')
      if (verdict.ok !== true) throw notEntered(verdict.reason.en, verdict.code)
      let cwd = a.cwd === undefined ? tmpdir() : resolve(a.cwd)
      const vaultDir = resolve(ctx.dir)
      if (cwd === vaultDir || cwd.startsWith(vaultDir + sep)) throw notEntered('The command cannot run inside the vault folder.', 'bad_cwd')
      if (!existsSync(cwd) || !statSync(cwd).isDirectory()) throw notEntered('The working folder does not exist.', 'bad_cwd')
      let started = false
      try {
        return await vault.withSecret(verdict.entry.id, { purpose: 'run ' + a.argv[0].split(/[\\/]/).pop().slice(0, 60), task: a.task, by: callerLabel(a.caller) }, async (secret) => {
          const env = {}
          for (const k of KEPT_ENV) if (typeof process.env[k] === 'string') env[k] = process.env[k]
          const hidden = []
          for (const [name, field] of Object.entries(a.env)) { env[name] = fieldOf(secret, field); hidden.push(env[name]) }
          const hide = hider(vault, hidden)
          return await new Promise((resolveRun, rejectRun) => {
            const out = []
            const err = []
            let outSize = 0
            let errSize = 0
            let timedOut = false
            let settled = false
            const child = spawn(a.argv[0], a.argv.slice(1), { shell: false, cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' })
            const kill = (signal) => { try { if (process.platform !== 'win32' && child.pid !== undefined) process.kill(-child.pid, signal); else child.kill(signal) } catch (e) { try { child.kill(signal) } catch (e2) { /* gone */ } } }
            const finish = (exitCode, signal) => {
              if (settled) return
              settled = true
              clearTimeout(timer)
              const o = hide(decodeUtf8(out), outSize >= READ_CAP)
              const e = hide(decodeUtf8(err), errSize >= READ_CAP)
              resolveRun({ exitCode, signal: signal ?? null, stdout: o.text, stderr: e.text, timedOut, truncated: { stdout: o.truncated, stderr: e.truncated } })
            }
            const timer = setTimeout(() => { timedOut = true; kill('SIGTERM'); setTimeout(() => { kill('SIGKILL'); setTimeout(() => finish(null, 'SIGKILL'), 1500).unref() }, 2000).unref() }, a.timeoutMs)
            child.stdout.on('data', (d) => { if (outSize < READ_CAP) out.push(d.subarray(0, READ_CAP - outSize)); outSize += d.length })
            child.stderr.on('data', (d) => { if (errSize < READ_CAP) err.push(d.subarray(0, READ_CAP - errSize)); errSize += d.length })
            child.once('spawn', () => { started = true })
            child.once('error', (e) => { if (!settled) { settled = true; clearTimeout(timer); rejectRun(started ? e : notEntered(e.code === 'ENOENT' ? 'The command was not found.' : 'The command could not be started.', 'not_started')) } })
            child.once('close', (code, signal) => finish(code, signal))
          })
        })
      } catch (e) {
        if (e instanceof UseError) throw e
        if (!started) throw notEntered(e?.code === 'cannot_be_opened' ? e.message : 'The command could not be prepared: ' + String(e?.message ?? e).slice(0, 160), e?.code ?? 'not_started')
        throw e
      }
    })
  }

  // No arbitrary request fields or redirects. Only the aggregate is returned to the scheduled task.
  async function automationRead (params) {
    const { entryId, task, caller, runId, action } = params
    if (!validTask(task) || typeof runId !== 'string' || !/^kb-task-[a-zA-Z0-9._:-]{1,155}$/.test(runId) || !runId.startsWith('kb-task-' + task.id + '-') ||
        Object.keys(params).some(k => !['entryId', 'task', 'caller', 'runId', 'action', 'sessionId', 'token'].includes(k))) throw notEntered('Unknown scheduled read.', 'held')
    const vault = await ctx.vault(), uses = await ctx.uses()
    if (!ctx.claimRead(params)) throw notEntered('Missing or expired run permission.', 'held')
    return uses.run({ id: 'inventory:' + runId, kind: 'http', origin: INVENTORY.origin, itemId: entryId, task: task.id }, async () => {
      let until
      try { until = vault.automationCheck({ entryId, caller, task, action, url: inventoryURL }) } catch { throw notEntered('This scheduled read is not allowed.', 'held') }
      return vault.withSecret(entryId, { purpose: INVENTORY.action, task: task.id, by: 'automation ws:' + task.workspace }, async secret => {
        const remaining = until - ctx.now()
        if (remaining <= 0) throw notEntered('Permission expired.', 'held')
        const response = await inventoryFetch(inventoryURL, { method: 'GET', headers: { 'X-Auth-Token': secret.value }, redirect: 'manual', signal: AbortSignal.timeout(Math.min(remaining, 15000)) })
        if (response.status !== 200) { await response.body?.cancel(); return { ok: false, code: 'inventory_failed' } }
        const { text, cut } = await readCapped(response)
        let count
        try { count = !cut && JSON.parse(text).total_count } catch { /* malformed response */ }
        if (!Number.isSafeInteger(count) || count < 0 || vault.masker()(String(count)) !== String(count)) return { ok: false, code: 'inventory_failed' }
        return { ok: true, count }
      })
    })
  }
  return { http, run, s3, automationRead }
}
