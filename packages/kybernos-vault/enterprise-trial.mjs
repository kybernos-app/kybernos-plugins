// An opt-in native decision, scoped to one owner message. No generic Vault grants are issued or consumed.
import { randomBytes } from 'node:crypto'
import { open, lstat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import { check } from './vault-checker.mjs'
import { lifecycle, origin, uuid } from './enterprise-lifecycle.mjs'

const name = 'vault_enterprise_trial'
const minute = 60_000
const requireValid = condition => { if (!condition) throw new Error('Invalid trial context') }
const denied = { ok: false, status: 'not_approved', message: 'No trial started. Do not retry automatically.' }
const manual = { ok: false, status: 'manual_cleanup_required', message: 'Costs may continue. Check the private Vault enterprise-trial.lock and provider inventory before any further trial. Never retry automatically.' }

function configuration (env, now) {
  const field = key => env['KYBERNOS_ENTERPRISE_TRIAL_' + key]
  const integer = key => /^[1-9]\d{0,8}$/.test(field(key)) ? Number(field(key)) : NaN
  const project = field('PROJECT'), image = field('IMAGE'), entry = field('ENTRY')
  const minutes = integer('MINUTES'), budget = integer('BUDGET_CENTS'), hourly = integer('HOURLY_MICRO_EUR')
  const estimate = Math.ceil(hourly * minutes / 600_000)
  const quote = Date.parse(field('QUOTED_AT'))
  if (![project, image, entry].every(uuid) || !(minutes >= 5 && minutes <= 120 && estimate > 0 && estimate <= budget && budget <= 100) ||
      !Number.isFinite(quote) || new Date(quote).toISOString() !== field('QUOTED_AT') || quote > now || now - quote > 15 * minute) return null
  return { project, image, entry, minutes, budget, estimate, hourly, quote }
}

function card (plan, label) {
  const { project, image, minutes, estimate, budget } = plan
  const using = `api.scaleway.com · X-Auth-Token · ${label.replace(/[^\p{L}\p{N} ._-]/gu, ' ').slice(0, 60)}`
  const price = cents => (cents / 100).toFixed(2) + ' €'
  return {
    en: [
      `One paid Enterprise trial · ${minutes} min including cleanup · estimate ${price(estimate)} / budget ${price(budget)} (not a billing cap).`,
      `Project ${project} · private image ${image}`, using,
      'Check project and image. Create one DEV1-L in Paris fr-par-1, 40 GB local SSD, dedicated firewall, no public IP.',
      'Boot once, install offline and check local HTTPS. Delete only this VM, disk and firewall, even on failure.',
      'Stop, revocation, timeout or failure may leave billable resources. Check and remove them manually.'
    ].join('\n'),
    fr: [
      `Une recette Enterprise payante · ${minutes} min, nettoyage compris · estimation ${price(estimate)} / budget ${price(budget)} (facture non plafonnée).`,
      `Projet ${project} · image privée ${image}`, using,
      'Vérifier le projet et l’image. Créer une DEV1-L à Paris fr-par-1, SSD local 40 Go, pare-feu dédié, sans IP publique.',
      'Démarrer une fois, installer hors ligne et vérifier le HTTPS local. Supprimer uniquement cette VM, son disque et son pare-feu, même en cas d’échec.',
      'Arrêt, révocation, expiration ou panne : des ressources facturables peuvent rester. Vérifie et supprime-les manuellement.'
    ].join('\n')
  }
}

// Exclusive across host processes. This journal is evidence for an operator, never input to a deletion.
async function withJournal (path, initial, work) {
  const file = await open(path, 'wx', 0o600)
  try {
    const record = async row => { await file.writeFile(JSON.stringify(row) + '\n'); await file.sync() }
    await record(initial)
    const result = await work(record)
    if (!result.clean) return manual
    const own = await file.stat(), current = await lstat(path)
    if (own.dev !== current.dev || own.ino !== current.ino) return manual
    await unlink(path)
    return result.verified ? { ok: true, status: 'done', guest: 'ready', cleanup: 'confirmed' }
      : { ok: false, status: 'failed', phase: result.phase, cleanup: result.phase === 'preflight' ? 'not_needed' : 'confirmed', message: 'Do not retry automatically.' }
  } finally { await file.close() }
}

export function createEnterpriseTrialTool ({ env, dir, hands, tasks, chatOf, callerOf, isUnattended, approval, localOwner, now = Date.now, pause = sleep }) {
  const plan = configuration(env, now())
  if (!plan) return null
  const path = join(dir, 'enterprise-trial.lock')
  const dispatched = new WeakSet(), used = new WeakSet()
  let busy = false
  async function trial (args, exec) {
    const { callId, agent, signal, token } = exec
    const session = agent?.session, chat = chatOf(exec)
    requireValid(typeof callId === 'string' && callId.trim() && typeof chat === 'string' && chat && agent && !dispatched.has(exec))
    dispatched.add(exec)
    const caller = structuredClone(callerOf(exec)), epoch = tasks.epoch(chat)
    requireValid(caller?.via === 'direct' && caller.sub === false && isDeepStrictEqual(caller.teams, []) && !used.has(epoch))
    const service = approval()
    function current () {
      requireValid(exec.name === name && agent === exec.agent && session === agent.session && token === exec.token && signal === exec.signal && !signal?.aborted &&
        callId === exec.callId && chat === chatOf(exec) && epoch === tasks.epoch(chat) && localOwner(exec) && isUnattended(exec) === false &&
        service.effectivePolicy(session) === 'ask' && typeof service.request === 'function' && isDeepStrictEqual(caller, callerOf(exec)) &&
        isDeepStrictEqual(args, {}) && (exec.arguments === undefined || isDeepStrictEqual(exec.arguments, {})))
    }
    const fresh = () => requireValid(isDeepStrictEqual(plan, configuration(env, now())))
    current()
    try { await lstat(path); return manual } catch (e) { if (e.code !== 'ENOENT') return manual }
    current(); fresh()
    const client = await hands()
    async function summary () {
      current()
      const entries = await client.call('list', {}, { timeoutMs: 5000 })
      const { entry } = check({ entries, caller, entryId: plan.entry, url: origin, unattended: false })
      requireValid(entry?.kind === 'apikey' && entry.id === plan.entry && entry.status === 'ok' && entry.origins.includes(origin) &&
        Number.isSafeInteger(entry.version) && entry.version > 0 && Number.isFinite(entry.updatedAt))
      return structuredClone(entry)
    }
    const entry = await summary()
    current(); fresh()
    const displayReason = card(plan, entry.name)
    const asked = now()
    used.add(epoch)
    const expiry = AbortSignal.timeout(2 * minute)
    const decision = await service.request({ agent, toolName: name, callId, signal: signal ? AbortSignal.any([signal, expiry]) : expiry, reason: displayReason.en, displayReason })
    requireValid(decision === 'allowed-once' && !expiry.aborted && now() >= asked && now() - asked < 2 * minute)
    current(); fresh()
    const start = now(), end = start + plan.minutes * minute
    const workEnd = end - Math.min(5 * minute, Math.floor((end - start) / 3))
    requireValid(isDeepStrictEqual(entry, await summary()))
    current(); fresh()
    const run = randomBytes(16).toString('hex')
    let counter = 0, last = start
    function remaining (cleaning) {
      current()
      const time = now()
      const left = (cleaning ? end : workEnd) - time
      requireValid(time >= last && left >= 100)
      last = time
      return left
    }
    async function wait (ms, cleaning) {
      await pause(Math.min(ms, remaining(cleaning)), undefined, { signal })
      remaining(cleaning)
    }
    async function send (method, path, body, cleaning) {
      if (!cleaning && method === 'POST' && !path.endsWith('/action')) fresh()
      const timeoutMs = Math.min(15_000, remaining(cleaning))
      const request = { method, url: origin + path }
      if (method === 'PATCH') {
        requireValid(path.endsWith('/user_data/cloud-init') && typeof body === 'string')
        request.headers = { 'Content-Type': 'text/plain' }
        request.body = body
      } else if (method === 'POST') {
        requireValid(body !== null && typeof body === 'object' && !Array.isArray(body))
        request.headers = { 'Content-Type': 'application/json' }
        request.body = JSON.stringify(body)
      } else {
        requireValid((method === 'GET' || method === 'DELETE') && body === undefined)
      }
      const response = await client.call('http', {
        entryId: entry.id, useId: `trial-${run}-${++counter}`, task: tasks.label(chat), caller, timeoutMs,
        request, inject: { where: 'header', name: 'X-Auth-Token' },
        trialPin: { version: entry.version, updatedAt: entry.updatedAt, until: cleaning ? end : workEnd }
      }, { timeoutMs })
      return response
    }
    try {
      return await withJournal(path, { run, project: plan.project, end }, record => lifecycle({ ...plan, run, send, record, wait }))
    } catch { return manual }
  }
  return {
    name, description: 'Only on explicit owner request: one paid, operator-configured Scaleway Enterprise trial. Asks once to create, install, verify and remove its resources. Never retry automatically.',
    parameters: {}, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    async execute (args, exec) {
      if (busy) return denied
      busy = true
      try { return await trial(args, exec) } catch { return denied } finally { busy = false }
    }
  }
}
