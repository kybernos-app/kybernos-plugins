// ── Handing a task to a cloud computer, from a chat on this machine ──────────────────────────────────────────────
//
// The composer's « Cloud Computer » choice works like « E2B » (kybernos-computers): it moves no message, it steers the agent. The choice is kept by the host, a prompt section
// tells the agent where the person wants this work done, and ONE tool, `cloud_computer_task`, hands a mission to that computer: its own DSH runs it with its own tools, through the
// server's hosted-turn route (`POST /v1/kybers/{id}/threads/dispatch` with a `computer_id`, kybernos-server ADR 0052 / 0053), and the answer is read back from the thread.
// The engine gives a plugin no way to take over what is typed in the composer (docs/dev/cloud-computer-run-on.md), so nothing here pretends to.
//
// The server decides everything that is a decision: whether the person may run a turn on that computer, wake it, and pay for it (the plan, the budget, the member's extra budget).
// This file only carries the request, bounds the wait and puts each refusal in words the model can pass on. Pure: the network, the clock and the token are handed in.

import { leftLine } from './mission-files.mjs'
import { taskTitle } from './cloud-tasks.mjs'
import { TEAM_ID, installedTeamOf, installLine, missingTeamOf, packName, teamLine } from './team-pack.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KYBER_ID = /^[A-Za-z0-9_-]{4,64}$/

export const MISSION_MAX = 20000
export const ANSWER_MAX = 20000
/** What the agent may add about the chat the mission comes from (step 2): the computer does not see that chat. */
export const CONTEXT_MAX = 2000
/** How work is split between this machine and the chosen cloud computer. */
export const COMPUTER_MODES = Object.freeze(['local', 'hybrid', 'cloud'])
/** Upper bound of the fixed autopilot instruction block (no model, path or user text is interpolated). */
export const AUTOPILOT_PROMPT_MAX = 2200
const NAMED_FILES_MAX = 40
export const POLL_MS = 3000
export const MAX_WAIT_MS = 120000
const IDENTITY_TTL_MS = 5 * 60 * 1000

/** The bounded autopilot block: fixed text, no extra privilege and no invented work. */
export const AUTOPILOT_PROMPT = [
  '## Autopilot (this task comes from a session with an active, armed native Goal)',
  'Carry the user\'s task through to a finished, usable deliverable, not only a plan or a progress note. Make the deliverable concrete, do the work, and keep the final answer specific.',
  'Use AI Agent Teams or agents already available to you when delegating a useful, self-contained part makes the result better or faster: hand over real work with clear inputs and expected outputs, then use their actual results. Do not delegate only for show and never claim a delegation or contribution that did not happen.',
  'Verify the result before reporting it: open, read, run or test what was produced where possible, check the facts and files, and say what was verified and what remains uncertain.',
  'You have no extra privileges. Use only the tools, files, accounts and permissions this session already has. Never bypass approvals, security checks, budgets, paid-plan limits or other guards: if a guard refuses, report it plainly and stop that path.',
  'Never invent progress, outcomes, file paths, tool results or team updates. Report failures and blockers as they are.',
  'Only if real team members contributed to the final result, you may end with one optional team status as its own final paragraph, a fenced markdown block:',
  '```kaby-team',
  'Name: short friendly status',
  '```',
  'Use only contributions actually reported by real team members, never private reasoning, planned work or invented contributions. Use real names, one "Name: short friendly status" line per contributor, keep each status short and friendly, and omit the whole block when nobody contributed.',
].join('\n')

/** What a refusal of the server means for the person, in words the model passes on. The code is the server's; an unknown one is said as it came. */
const REFUSALS = {
  extra_cap_exhausted: 'The member\'s extra budget of this workspace is used up for this month: an owner or an admin can allow more.',
  insufficient_quota: 'The budget of this workspace is used up and its credit is empty: top up, or wait for the next period.',
  budget_not_configured: 'This workspace has no plan that pays for hosted turns.',
  payment_past_due: 'The last payment of this workspace failed: hosted turns are paused until it is settled.',
  feature_not_in_plan: 'The plan of this workspace does not include running a task on a cloud computer.',
  model_not_in_plan: 'The plan of this workspace does not include the model this computer would answer with.',
  model_required: 'The server has no model to run this task with: none of the account\'s models could be picked.',
  computer_unavailable: 'That cloud computer cannot take a task right now (it is not yours, or it is being set up or paused).',
  turn_pending: 'The person\'s Kaby conversation already has a task waiting for its answer (sent from here or from a messenger): try again when it has been answered.',
  no_runner: 'No cloud computer is ready to run this.',
  personal_workspace: 'Hosted turns are not offered in a personal workspace.',
  rate_limited: 'Too many tasks were sent in a minute: wait a moment.',
  hosted_busy: 'Too many tasks are already waiting on the cloud: wait for one to finish.',
  team_unknown: 'There is no AI Agent Team by that id on this machine: name one of the person\'s own teams, or send the mission without a team.',
  team_unpackable: 'The team could not be packed to go with the mission (a file is too large, or it could not be read).',
  computer_busy: 'This cloud computer already runs as many tasks at once as it may (three): wait for one to finish; the « Cloud tasks » card above the message box shows them.',
  queue_full: 'The queue of this workspace is full: wait for some tasks to finish.',
}

/**
 * Whether a plan pays for handing tasks to a cloud computer (owner, 2026-12-08: a beta for paid accounts only). `plan` is the host's reading of `GET /v1/workspaces/{id}/plan`
 * (`{ key, status }`): `free` (the trial included) and `none` (no plan) are not paid, nor a subscription still in its trial (`trialing`). Null when there is no reading.
 */
export const isPaidPlan = (plan) => {
  if (plan === null || plan === undefined || typeof plan !== 'object' || typeof plan.key !== 'string') return null
  if (plan.key === '' || plan.key === 'free' || plan.key === 'none') return false
  return plan.status !== 'trialing'
}

/** What the person is told when the plan does not open the beta, or could not be read. */
export const PAID_ONLY = {
  abonnement_requis: 'Running a task on a cloud computer is a beta for paid plans: this account has no paid plan. Say so; the person can take a plan, or do the work on this machine.',
  offre_inconnue: 'The plan of this account could not be checked just now, so the task was not sent: try again in a moment.',
}

/** `{ ok:false, error, hint }` from an answer of the server that is not a success. */
const refusal = (res) => {
  const code = res !== null && res !== undefined && res.body !== null && typeof res.body === 'object' && typeof res.body.error === 'string' && /^[a-z_]{3,60}$/.test(res.body.error) ? res.body.error : 'http_' + String(res === null || res === undefined ? 0 : res.status)
  return { ok: false, error: code, hint: REFUSALS[code] !== undefined ? REFUSALS[code] : 'The server refused this task (' + code + ').' }
}

/**
 * deps: `apiCall(path, { method, token, body, timeoutMs })` → `{ status, body }` (never throws), `token()` → string | null, `target()` → the computer id the person chose (or null),
 * `sleep(ms)`, `now()` → ms, `turnId()` → a fresh id matching `[A-Za-z0-9_-]{8,64}`, `model(exec)` → the model route the task runs with (the server asks for one when Kaby's crew names none), or null,
 * `asksWaiting()` → (a promise of) how many questions the chosen computer has put to the person (said in the « still working » hint), optional,
 * `autopilot(exec)` → whether this exact agent has an active and armed native Goal; its bounded instructions then travel inside the same mission, optional,
 * `environment(exec)` → `{ id, name, text, own }` or null: the workspace's environment this chat works in; its text goes with the mission, `own` (what the person wrote in it) passes the
 * same rule as the mission before anything leaves this machine, optional,
 * `paid()` → (a promise of) true / false / null, whether the account's plan opens this beta (isPaidPlan). The server does not refuse a free plan by itself (its feature `hosted_runs`
 * is in every plan until an owner publishes one without it), so this check is the gate, and anything but `true` sends nothing. Absent: no check (the unit tests of the dispatch).
 */
export function createComputerTurn(deps) {
  let identity = { at: 0, token: '', value: null }

  /** `{ kyber, thread }` of the person's Kaby on the server, the conversation a hosted turn is kept in; null when there is none (signed out, an older server). */
  const thread = async (token) => {
    if (identity.value !== null && identity.token === token && deps.now() - identity.at < IDENTITY_TTL_MS) return identity.value
    const res = await deps.apiCall('/v1/me/kyby', { method: 'GET', token, timeoutMs: 15000 })
    const b = res !== null && res !== undefined && res.status === 200 && res.body !== null && typeof res.body === 'object' ? res.body : null
    if (b === null || typeof b.kyber_id !== 'string' || !KYBER_ID.test(b.kyber_id) || typeof b.thread_id !== 'string' || !UUID.test(b.thread_id)) return null
    identity = { at: deps.now(), token, value: { kyber: b.kyber_id, thread: b.thread_id } }
    return identity.value
  }

  /**
   * A thread of its own for one task (step 3, 2026-12-08), so that several run at once: the server keeps one turn per thread. Its title is the mission's first words, marked as a cloud
   * task. Null when the server would not make one: the task then goes into the Kaby conversation, as before.
   */
  const taskThread = async (token, th, mission) => {
    const res = await deps.apiCall('/v1/threads', { method: 'POST', token, timeoutMs: 15000, body: { kyber_id: th.kyber, title: '☁ ' + taskTitle(mission) } })
    const id = res !== null && res !== undefined && res.status === 201 && res.body !== null && typeof res.body === 'object' ? res.body.id : null
    return typeof id === 'string' && UUID.test(id) ? { kyber: th.kyber, thread: id, own: true } : null
  }

  const selectedModel = (exec) => {
    const picked = typeof deps.model === 'function' ? deps.model(exec) : null
    return typeof picked === 'string' && /^[A-Za-z0-9._:/-]{1,100}$/.test(picked) ? picked : null
  }
  // Desktop origin keeps external actions subject to approval. Callers own cleanup and cancellation.
  const dispatch = (token, th, computer, message, ids, model, turn = deps.turnId()) => deps.apiCall('/v1/kybers/' + encodeURIComponent(th.kyber) + '/threads/dispatch', {
    method: 'POST', token, timeoutMs: 30000,
    body: { thread_id: th.thread, message, client_turn_id: turn, computer_id: computer, origin: 'desktop',
      ...(ids.length ? { file_ids: ids } : {}), ...(model !== null ? { model } : {}) },
  })
  const accepted = (sent) => sent?.status === 202 || sent?.status === 200
  const dispatchPosition = ({ body }) => {
    const message = typeof body === 'object' ? body?.message : null
    return typeof message === 'object' && Number.isInteger(message?.position) ? message.position : null
  }

  /** Reads what the thread holds after the person's message: the first answer, or null while there is none. */
  const answerAfter = async (token, th, position) => {
    const res = await deps.apiCall('/v1/threads/' + encodeURIComponent(th.thread) + '/messages?after=' + String(position) + '&limit=5', { method: 'GET', token, timeoutMs: 15000 })
    if (res === null || res === undefined || res.status !== 200 || res.body === null || typeof res.body !== 'object' || !Array.isArray(res.body.messages)) return null
    const m = res.body.messages.find((x) => x !== null && typeof x === 'object' && x.role === 'assistant' && typeof x.content === 'string')
    return m === undefined ? null : m.content
  }

  return {
    /** Hands `mission` to the chosen cloud computer and waits, bounded, for its answer. Never throws; every outcome is a plain object the model can read. */
    async run(input, exec) {
      let sentIds = []
      let token = null
      const signal = exec?.signal
      let onAbort = null
      let dispatched = false
      const changed = new Error('Cloud selection changed')
      const cancelled = () => ({ ok: false, error: 'cancelled', hint: 'Stopped before dispatch. Do not retry.' })
      try {
        if (signal?.aborted) return cancelled()
        token = deps.token()
        if (token === null) return { ok: false, error: 'compte_kybernos_non_connecte', hint: 'The Kybernos account is not connected on this machine.' }
        const mission = input !== null && input !== undefined && typeof input.mission === 'string' ? input.mission.trim() : ''
        if (mission === '') return { ok: false, error: 'mission_vide', hint: 'The mission is empty.' }
        if (mission.length > MISSION_MAX) return { ok: false, error: 'mission_trop_longue', hint: 'The mission is too long: send the essentials, under ' + String(MISSION_MAX) + ' characters.' }
        // The lines the plugin itself sends a computer (a team to install, a setup to copy) are never a model's to write.
        if (/^\[kybernos-/u.test(mission)) return { ok: false, error: 'mission_reserved', hint: 'A mission is said in plain words: it cannot start with a Kybernos marker.' }
        const targetExec = exec !== null && exec !== undefined ? exec : (input !== null && input !== undefined && typeof input.sessionId === 'string' && input.sessionId !== '' ? { agent: { session: { id: input.sessionId } } } : null)
        const computer = deps.target(targetExec)
        const mode = () => typeof deps.mode === 'function' ? deps.mode(targetExec) : 'cloud'
        const initialMode = mode()
        if (typeof computer !== 'string' || !UUID.test(computer)) return { ok: false, error: 'aucun_ordinateur_choisi', hint: 'No cloud computer is chosen: the person picks one in the composer\'s menu.' }
        if (!['hybrid', 'cloud'].includes(initialMode)) throw changed
        let extras = !!(input.context || input.files?.length || input.team)
        // Read once for the mission snapshot; guard() re-reads it before every outbound boundary below,
        // never stores it outside this run and never logs it.
        const readEnvironment = () => {
          const value = typeof deps.environment === 'function' ? deps.environment(targetExec) : null
          return value !== null && typeof value === 'object' ? value : null
        }
        const env = readEnvironment()
        const sameEnvironment = (a, b) => a.workspaceId === b.workspaceId && a.id === b.id && a.name === b.name && a.text === b.text && a.own === b.own
        const environmentChanged = () => {
          if (env === null) return false
          let fresh = null
          try { fresh = readEnvironment() } catch (e) { return true }
          return fresh === null || !sameEnvironment(env, fresh)
        }
        const allowed = (own = env === null ? '' : env.own) => !deps.allowed || deps.allowed(exec, initialMode, mission, extras, own) === true
        const local = { ok: false, error: 'home_required', hint: 'Keep this request on Home. Do not retry remotely or strip context to bypass the restriction.' }
        if (!allowed()) return env !== null && env.own !== '' && allowed('') ? { ...local, hint: 'Keep this request on Home. Something written in the environment “' + env.name + '” (its variables, script, or the instructions and notes that go with it) matches the user\'s privacy rules, which keep it on this computer. Say so, and that it is changed in the Environment tab of the workspace.' } : local
        // Freeze the route before the first await: plan lookup may outlive a model change.
        const model = selectedModel(exec)
        if (typeof deps.paid === 'function') {
          const paid = await deps.paid()
          if (paid !== true) {
            const code = paid === false ? 'abonnement_requis' : 'offre_inconnue'
            return { ok: false, error: code, hint: PAID_ONLY[code] }
          }
        }
        // Synchronous at every outbound boundary: no await between checking and sending.
        const guard = () => {
          if (signal?.aborted || mode() !== initialMode || deps.target(targetExec) !== computer || deps.token() !== token || selectedModel(exec) !== model || environmentChanged() || !allowed()) throw changed
        }
        guard()
        const kaby = await thread(token)
        if (signal?.aborted) return cancelled()
        if (kaby === null) return { ok: false, error: 'assistant_indisponible', hint: 'This server has no assistant conversation to run the task in (an older server, or none made yet).' }
        // An AI Agent Team (step 4): the one the tool names, else the one this chat has turned on. Its folder goes with the mission, unless this computer already has the same pack.
        const asked = input !== null && input !== undefined && typeof input.team === 'string' && input.team.trim() !== '' ? input.team.trim() : null
        const teams = deps.teams
        let team = null
        if (asked !== null && (teams === undefined || teams === null || !TEAM_ID.test(asked))) return { ok: false, error: 'team_unknown', hint: REFUSALS.team_unknown }
        const teamId = asked !== null ? asked : (teams !== undefined && teams !== null && typeof teams.active === 'function' ? await teams.active(exec) : null)
        if (typeof teamId === 'string' && teams !== undefined && teams !== null) {
          extras = true
          if (!allowed()) return local
          const pack = await teams.pack(teamId)
          if (pack.ok !== true) {
            if (asked !== null) return { ok: false, error: pack.error === 'team_unknown' ? 'team_unknown' : 'team_unpackable', hint: REFUSALS[pack.error === 'team_unknown' ? 'team_unknown' : 'team_unpackable'] }
          } else team = pack
        }
        guard() // The thread title itself contains mission text.
        const th = (await taskThread(token, kaby, team !== null ? team.name + ' · ' + mission : mission)) || kaby
        guard()
        // The package (step 2): what the chat already settled, and the files named, read from the chat's own folder. A secret, a file outside the folder or past the limits stays.
        const context = input !== null && input !== undefined && typeof input.context === 'string' ? input.context.trim().slice(0, CONTEXT_MAX) : ''
        const named = input !== null && input !== undefined && Array.isArray(input.files) ? input.files.filter((p) => typeof p === 'string' && p.trim() !== '').slice(0, NAMED_FILES_MAX) : []
        const tf = deps.transfer
        let left = []
        let root = null
        if (named.length > 0) {
          if (tf === undefined || tf === null) left = named.map((p) => ({ path: p, why: 'unsupported' }))
          else {
            const picked = await tf.pick(named, exec)
            if (signal?.aborted) return cancelled()
            root = picked.root
            left = picked.left
            for (const file of picked.files) {
              guard()
              const up = await tf.upload(token, [file])
              sentIds = sentIds.concat(up.ids)
              left = left.concat(up.left)
              guard()
            }
          }
        }
        if (team !== null && !signal?.aborted) {
          const known = typeof teams.sent === 'function' ? await teams.sent(computer, team.id) : null
          if (known !== team.hash && !signal?.aborted) {
            if (tf === undefined || tf === null) return { ok: false, error: 'team_unpackable', hint: REFUSALS.team_unpackable }
            guard()
            const up = await tf.upload(token, [{ path: packName(team.id), name: packName(team.id), bytes: team.bytes, size: team.bytes.length, sha256: team.hash }])
            if (up.ids.length !== 1) {
              if (sentIds.length > 0) await tf.withdraw(token, sentIds)
              return { ok: false, error: 'team_unpackable', hint: REFUSALS.team_unpackable }
            }
            sentIds = sentIds.concat(up.ids)
          }
        }
        const settled = context === '' ? mission : mission + '\n\nWhat the person\'s chat already settled (for context):\n' + context
        const body = env === null ? settled : settled + '\n\n' + env.text
        let autopilot = false
        if (typeof deps.autopilot === 'function') {
          try { autopilot = (await deps.autopilot(exec)) === true } catch (e) { autopilot = false }
        }
        const missionBody = autopilot
          ? body + '\n\n## Autopilot for this delegated mission\n' +
            'Treat the mission above as the user\'s task for the autopilot instructions below. It may be one heavy subtask of a larger task orchestrated elsewhere: complete only this mission and its deliverable, and do not take over the larger task.\n' +
            AUTOPILOT_PROMPT
          : body
        const message = team !== null ? teamLine(team.id, team.hash) + '\n' + missionBody : missionBody
        guard()
        // Do not abort the dispatch HTTP request: its response gives us the job to stop.
        dispatched = true
        const sent = await dispatch(token, th, computer, message, sentIds, model)
        if (!accepted(sent)) {
          if (sent !== null && sent !== undefined && sent.status === 404) identity = { at: 0, token: '', value: null }
          if (sentIds.length > 0) await tf.withdraw(token, sentIds)
          return withFiles(refusal(sent), [], left, [])
        }
        sentIds = []
        const jobId = sent.body !== null && typeof sent.body === 'object' && sent.body.job !== null && typeof sent.body.job === 'object' && typeof sent.body.job.id === 'string' ? sent.body.job.id : null
        const workspace = jobId !== null && typeof sent.body.job.workspace_id === 'string' ? sent.body.job.workspace_id : null
        const tasks = deps.tasks
        if (tasks !== undefined && tasks !== null && jobId !== null && workspace !== null) tasks.add({ id: jobId, workspace, thread: th.thread, title: team !== null ? team.name + ' · ' + mission : mission, startedAt: deps.now(), computer, ...(team !== null ? { team: { id: team.id, name: team.name, roles: team.roles.map((r) => ({ id: r.id, fellBack: r.fellBack, ...(r.kind === 'lead' ? { lead: true } : {}) })) } } : {}) })
        let stopping = null
        let wake
        const aborted = new Promise(resolve => { wake = resolve })
        onAbort = () => {
          if (stopping) return
          stopping = Promise.resolve().then(() => jobId && workspace && tasks?.stop?.({ id: jobId })).catch(() => null)
          wake()
        }
        signal?.addEventListener?.('abort', onAbort, { once: true })
        if (signal?.aborted) onAbort()
        const interrupted = () => stopping || (jobId && ['stopping', 'stopped'].includes(tasks?.state?.(jobId)))
        const stopResult = async () => {
          const result = await stopping
          const state = result?.state || tasks?.state?.(jobId)
          if (state === 'stopped') return { ok: false, error: 'cancelled', hint: 'The cloud task stopped. Do not retry.' }
          if (state === 'stopping') return { ok: false, error: 'stopping', hint: 'Stop requested. Await confirmation in Cloud tasks. Do not retry.' }
          return { ok: false, error: 'stop_unconfirmed', hint: 'Cloud stop not confirmed. Check Cloud tasks. Do not send the mission again.' }
        }
        if (interrupted()) return await stopResult()
        if (team !== null && typeof teams.remember === 'function') await teams.remember(computer, team.id, team.hash)
        const gone = named.length === 0 ? [] : named.filter((p) => !left.some((l) => l.path === p.slice(0, 300)))
        if (tf !== undefined && tf !== null && jobId !== null) {
          if (root === null) { const r = await tf.pick([], exec); root = r.root }
          // Launched from a page and not from a chat (the team's sheet, step 4): the host says where its files come back (`<Documents>/Kybernos/Cloud`); the model never does.
          if (root === null && typeof input.root === 'string' && input.root !== '') root = input.root
          if (root !== null) tf.remember(jobId, root, mission)
        }
        if (interrupted()) return await stopResult()
        const fell = team !== null ? team.roles.filter((r) => r.fellBack).map((r) => r.id) : []
        const teamNote = team !== null ? { team: team.name, roles: team.roles.map((r) => r.id), ...(fell.length > 0 ? { roles_on_default_model: fell } : {}) } : {}
        if (input !== null && input !== undefined && input.wait === false) return { ok: true, pending: true, task_id: jobId, ...teamNote }
        const position = dispatchPosition(sent)
        if (position === null) return { ok: false, error: 'reponse_inattendue', hint: 'The server accepted the task but did not say where its answer will be.' }
        const deadline = deps.now() + MAX_WAIT_MS
        for (;;) {
          await Promise.race([deps.sleep(POLL_MS), aborted])
          if (interrupted()) return await stopResult()
          const answer = await Promise.race([answerAfter(token, th, position), aborted])
          if (interrupted()) return await stopResult()
          if (answer !== null) {
            const back = tf !== undefined && tf !== null && jobId !== null ? await tf.finish(token, jobId) : { saved: [], failed: 0 }
            if (tasks !== undefined && tasks !== null && jobId !== null) tasks.filesBack(jobId, back.saved)
            const lost = missingTeamOf(answer)
            if (lost !== null && teams !== undefined && teams !== null && typeof teams.remember === 'function') await teams.remember(computer, lost, null)
            return withFiles({ ok: true, answer: answer.slice(0, ANSWER_MAX), ...teamNote }, gone, left, back.saved, back.failed)
          }
          if (deps.now() >= deadline) break
        }
        const waiting = typeof deps.asksWaiting === 'function' ? await deps.asksWaiting(exec).catch(() => 0) : 0
        if (interrupted()) return await stopResult()
        const asking = waiting > 0 ? ' It is waiting for the person\'s OK on an action that leaves the computer: they answer it in Kybernos, in the card above the message box. Tell them so.' : ''
        const later = tf !== undefined && tf !== null && jobId !== null ? ' Files it makes will be put in the chat\'s folder, under cloud/, when it is done.' : ''
        const where = th.own === true
          ? 'its progress and its answer show in the « Cloud tasks » card above the message box, where the person can also stop it, and they are told when it ends.'
          : 'its answer will arrive in the person\'s Kaby conversation when it is done.'
        return withFiles({ ok: false, error: 'toujours_en_cours', pending: true, ...teamNote, hint: 'The cloud computer is still working on it: ' + where + ' Say so, and do not send the task again. Another task may be sent meanwhile: up to three run at once.' + asking + later }, gone, left, [])
      } catch (e) {
        if (sentIds.length > 0 && token !== null) { try { await deps.transfer.withdraw(token, sentIds) } catch (e2) { /* they expire anyway */ } }
        if (signal?.aborted) return dispatched ? { ok: false, error: 'stop_unconfirmed', hint: 'Check Cloud tasks. Do not resend.' } : cancelled()
        if (e === changed) return { ok: false, error: 'cloud_selection_changed', hint: 'Cloud settings changed during preparation. The task was not dispatched. Do not retry automatically.' }
        return { ok: false, error: 'erreur_interne', hint: 'The task could not be sent.' }
      } finally {
        if (onAbort) signal?.removeEventListener?.('abort', onAbort)
      }
    },
    /**
     * Puts an AI Agent Team on a cloud computer for its automations (2026-12-09): `{ computer, team }` (the team's id). Its pack goes as a job of its own that runs no model turn
     * (runner.mjs `installJobOf`), unless that computer already has the same pack. `{ ok: true, team: { id, hash } }`, or `{ ok: false, error }`: `team_installing` when the computer
     * has not answered yet (it may be waking up: try again in a moment).
     */
    async installTeam(input) {
      let sentIds = []
      let token = null
      try {
        token = deps.token()
        if (token === null) return { ok: false, error: 'not_connected' }
        const computer = input !== null && input !== undefined && typeof input.computer === 'string' ? input.computer : ''
        const id = input !== null && input !== undefined && typeof input.team === 'string' ? input.team.trim().toLowerCase() : ''
        const teams = deps.teams
        const tf = deps.transfer
        if (!UUID.test(computer) || !TEAM_ID.test(id) || teams === undefined || teams === null || tf === undefined || tf === null) return { ok: false, error: 'invalid_request' }
        const team = await teams.pack(id)
        if (team.ok !== true) return { ok: false, error: team.error === 'team_unknown' ? 'team_unknown' : 'team_unpackable' }
        if (typeof teams.sent === 'function' && (await teams.sent(computer, team.id)) === team.hash) return { ok: true, team: { id: team.id, hash: team.hash } }
        const kaby = await thread(token)
        if (kaby === null) return { ok: false, error: 'assistant_indisponible' }
        const th = (await taskThread(token, kaby, team.name + ' · on this computer for its automations')) || kaby
        const up = await tf.upload(token, [{ path: packName(team.id), name: packName(team.id), bytes: team.bytes, size: team.bytes.length, sha256: team.hash }])
        if (up.ids.length !== 1) return { ok: false, error: 'team_unpackable' }
        sentIds = up.ids
        const model = selectedModel()
        const sent = await dispatch(token, th, computer, installLine(team.id, team.hash), sentIds, model)
        if (!accepted(sent)) {
          await tf.withdraw(token, sentIds)
          return { ok: false, error: refusal(sent).error }
        }
        sentIds = []
        const position = dispatchPosition(sent)
        if (position === null) return { ok: false, error: 'team_installing' }
        const deadline = deps.now() + MAX_WAIT_MS
        for (;;) {
          await deps.sleep(POLL_MS)
          const answer = await answerAfter(token, th, position)
          if (answer !== null) {
            if (installedTeamOf(answer) === team.id) {
              if (typeof teams.remember === 'function') await teams.remember(computer, team.id, team.hash)
              return { ok: true, team: { id: team.id, hash: team.hash } }
            }
            return { ok: false, error: 'team_unpackable' }
          }
          if (deps.now() >= deadline) return { ok: false, error: 'team_installing' }
        }
      } catch (e) {
        if (sentIds.length > 0 && token !== null) { try { await deps.transfer.withdraw(token, sentIds) } catch (e2) { /* they expire anyway */ } }
        return { ok: false, error: 'team_unpackable' }
      }
    },
    /**
     * One job for the computer itself, with no model turn (« Your setup », setup-host.mjs): `line` is the whole message, `files` go with it (`{ name, size, sha256, read() }`, read one at a
     * time). Unlike a mission it is waited for until `waitMs`, through a network that comes and goes: a step that got no answer is tried again, under the same turn id.
     * `{ ok: true, answer, jobId }` or `{ ok: false, error }`. `stopped()` is asked at every pause. Never throws.
     */
    async runJob ({ computer, title, line, files = [], waitMs, stopped = () => false, onSent = () => {} }) {
      const deadline = deps.now() + waitMs
      let ids = []
      let token = null
      const over = () => (stopped() ? 'stopped' : deps.now() >= deadline ? 'not_answering' : null)
      const giveUp = async (error) => {
        if (ids.length > 0) { try { await deps.transfer.withdraw(token, ids) } catch (e) { /* they expire anyway */ } }
        return { ok: false, error }
      }
      try {
        token = deps.token()
        if (token === null) return { ok: false, error: 'not_connected' }
        if (!UUID.test(String(computer))) return { ok: false, error: 'no_computer' }
        let kaby = null
        for (;;) {
          kaby = await thread(token)
          if (kaby !== null) break
          if (over() !== null) return { ok: false, error: over() === 'stopped' ? 'stopped' : 'unreachable' }
          await deps.sleep(POLL_MS)
        }
        for (const f of files) {
          for (;;) {
            if (over() !== null) return await giveUp(over())
            const up = await deps.transfer.upload(token, [{ path: f.name, name: f.name, bytes: await f.read(), size: f.size, sha256: f.sha256 }])
            if (up.ids.length === 1) { ids.push(up.ids[0]); onSent(f); break }
            if (up.left.some((l) => l.why === 'unsupported')) return await giveUp('update_server')
            await deps.sleep(POLL_MS)
          }
        }
        const th = (await taskThread(token, kaby, title)) || kaby
        const turn = deps.turnId()
        const model = selectedModel()
        let sent = null
        for (;;) {
          if (over() !== null) return await giveUp(over())
          sent = await dispatch(token, th, computer, line, ids, model, turn)
          if (accepted(sent)) break
          const why = refusal(sent).error
          // The computer is busy, or nothing came back: the same request again, a little later. Any other refusal is an answer.
          if (!['computer_busy', 'turn_pending', 'hosted_busy', 'queue_full', 'rate_limited', 'http_0', 'http_429', 'http_502', 'http_503'].includes(why)) return await giveUp(why)
          await deps.sleep(POLL_MS * 2)
        }
        ids = []
        const jobId = typeof sent.body?.job?.id === 'string' ? sent.body.job.id : null
        const position = dispatchPosition(sent)
        if (position === null) return { ok: false, error: 'unexpected_answer' }
        for (;;) {
          await deps.sleep(POLL_MS)
          const answer = await answerAfter(token, th, position)
          if (answer !== null) return { ok: true, answer, jobId }
          if (over() !== null) return { ok: false, error: over(), jobId }
        }
      } catch (e) { return await giveUp('failed') }
    },
    /** The files of missions that answered after the tool stopped waiting: brought into their chat's folder (index.js calls it now and then). */
    async collect() {
      try {
        const token = deps.token()
        if (token === null || deps.transfer === undefined || deps.transfer === null || deps.transfer.waiting() === 0) return []
        const got = await deps.transfer.collect(token)
        if (deps.tasks !== undefined && deps.tasks !== null) for (const g of got) deps.tasks.filesBack(g.jobId, g.saved)
        return got
      } catch (e) { return [] }
    },
  }
}

const ASK_KINDS = ['shell', 'write', 'edit', 'connector', 'other']
const ASK_DECISIONS = ['allowed', 'allowed_turn', 'denied']

/**
 * What the chosen cloud computer asks the person before an action that leaves it (a mission from Kybernos runs on the « mixed » rule, 2026-12-08): the server keeps each question
 * (`GET /v1/me/approvals`, the person's own, every computer's), this keeps those of the chosen computer and carries the answer (`POST /v1/me/approvals/{id}/decision`). The summary is
 * what the computer wrote, shown as plain text. deps: `apiCall`, `token()`, `target()` (as above). Never throws.
 */
export function createComputerAsks (deps) {
  /** Every question of the person's computers: `{ ok, approvals: [{ id, kind, summary, expiresAt, computerId }] }`. */
  const read = async (token) => {
    const res = await deps.apiCall('/v1/me/approvals', { method: 'GET', token, timeoutMs: 10000 })
    if (res !== null && res !== undefined && res.status === 404) return { ok: true, approvals: [] }
    if (res === null || res === undefined || res.status !== 200 || res.body === null || typeof res.body !== 'object' || !Array.isArray(res.body.approvals)) return { ok: false, error: 'unreachable' }
    const approvals = res.body.approvals
      .filter((a) => a !== null && typeof a === 'object' && typeof a.id === 'string' && UUID.test(a.id) && typeof a.computer_id === 'string')
      .map((a) => ({ id: a.id, kind: ASK_KINDS.indexOf(a.kind) >= 0 ? a.kind : 'other', summary: typeof a.summary === 'string' ? a.summary.slice(0, 400) : '', expiresAt: typeof a.expires_at === 'string' ? a.expires_at.slice(0, 40) : null, computerId: a.computer_id }))
    return { ok: true, approvals }
  }
  /** Those of the computer this chat chose, for its card. */
  const list = async (sessionId) => {
    try {
      const token = deps.token()
      const computer = deps.target(sessionId)
      if (token === null || typeof computer !== 'string' || !UUID.test(computer)) return { ok: true, approvals: [] }
      const r = await read(token)
      if (r.ok !== true) return r
      return { ok: true, approvals: r.approvals.filter((a) => a.computerId.toLowerCase() === computer.toLowerCase()).slice(0, 5).map(({ computerId, ...a }) => a) }
    } catch (e) { return { ok: false, error: 'unreachable' } }
  }
  /** Those of every computer, for the common thread (approvals-thread.mjs). */
  const listAll = async () => {
    try {
      const token = deps.token()
      if (token === null) return { ok: true, approvals: [] }
      const r = await read(token)
      return r.ok === true ? { ok: true, approvals: r.approvals.slice(0, 50) } : r
    } catch (e) { return { ok: false, error: 'unreachable' } }
  }
  const decide = async (body) => {
    try {
      const token = deps.token()
      if (token === null) return { ok: false, error: 'not_connected' }
      if (body === null || typeof body !== 'object' || typeof body.id !== 'string' || !UUID.test(body.id) || ASK_DECISIONS.indexOf(body.decision) < 0) return { ok: false, error: 'invalid_request' }
      const res = await deps.apiCall('/v1/me/approvals/' + encodeURIComponent(body.id) + '/decision', { method: 'POST', token, body: { decision: body.decision }, timeoutMs: 15000 })
      if (res !== null && res !== undefined && res.status === 200) return { ok: true, state: body.decision }
      if (res !== null && res !== undefined && res.status === 409) return { ok: false, error: 'late' }
      if (res !== null && res !== undefined && res.status === 404) return { ok: false, error: 'unknown' }
      return { ok: false, error: 'refused' }
    } catch (e) { return { ok: false, error: 'refused' } }
  }
  return { list, listAll, decide }
}

/** The tool's answer with what travelled: the files sent, the ones that stayed here and why (the person is told), the ones that came back. */
const withFiles = (out, sent, left, back, failed = 0) => {
  const r = Object.assign({}, out)
  if (sent.length > 0) r.files_sent = sent
  if (left.length > 0) {
    r.files_left_here = left.map((l) => ({ path: l.path, why: l.why }))
    r.hint = (typeof r.hint === 'string' ? r.hint + ' ' : '') + 'Some files were not sent and stayed on this machine: ' + leftLine(left) + '. Tell the person which ones and why.'
  }
  if (back.length > 0) r.files_back = back
  if (failed > 0) r.files_back_failed = failed
  return r
}

/** The cloud computer the person chose, as the file keeps it: `{ computer_id, name }` or null. Anything else on disk reads as no choice. */
const ENVIRONMENT_ID = /^env_[a-z0-9]{12}$/
export const targetOf = (raw) => {
  if (raw === null || raw === undefined || typeof raw !== 'object' || typeof raw.computer_id !== 'string' || !UUID.test(raw.computer_id)) return null
  const name = typeof raw.name === 'string' ? Array.from(raw.name).map((c) => { const n = c.charCodeAt(0); return n < 32 || n === 0x2028 || n === 0x2029 ? ' ' : c }).join('').replace(/ +/g, ' ').trim().slice(0, 60) : ''
  return { computer_id: raw.computer_id.toLowerCase(), name }
}

/**
 * One chat's computer settings, read safely from a stored entry or from a normalised choice: `{ target, mode }`.
 * A legacy entry (`{ computer_id, name }`) is cloud mode; no entry is local. Stale autopilot fields are ignored.
 */
export const computerChoiceOf = (raw) => {
  const empty = { target: null, mode: 'local' }
  if (raw === null || raw === undefined || typeof raw !== 'object' || Array.isArray(raw)) return empty
  if (raw.mode !== undefined && raw.mode !== 'hybrid' && raw.mode !== 'cloud') return empty
  const direct = targetOf(raw)
  const environment = typeof raw.environment === 'string' && ENVIRONMENT_ID.test(raw.environment) ? { environment: raw.environment } : {}
  const nested = direct === null && raw.target !== null && typeof raw.target === 'object' && !Array.isArray(raw.target) ? targetOf(raw.target) : null
  const target = direct !== null ? direct : nested
  if (target === null) return { target: null, mode: 'local' }
  return { target, mode: raw.mode === 'hybrid' ? 'hybrid' : 'cloud', ...environment }
}

/** What goes on disk for a choice: the legacy shape for plain cloud mode / local, plus only what differs. */
export const storedComputerChoice = (choice) => {
  const c = computerChoiceOf(choice)
  const out = {}
  if (c.mode !== 'local' && c.target !== null) {
    out.computer_id = c.target.computer_id
    out.name = c.target.name
    if (c.mode === 'hybrid') out.mode = 'hybrid'
    if (c.environment !== undefined) out.environment = c.environment
  }
  return out
}

/**
 * Applies one `computer/target/set` body to the current choice. Pure: the caller checks the plan when `requiresPaid` is true and writes `choice`.
 * Legacy bodies keep their old meaning: a computer id without `mode` chooses cloud delegation, `{ computer_id: null }` goes back to local.
 * Any stale autopilot field is ignored: autopilot comes only from the agent's live native Goal.
 */
export const nextComputerChoice = (current, raw) => {
  const now = computerChoiceOf(current)
  if (raw === null || raw === undefined || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'ordinateur_invalide' }
  const hasMode = raw.mode !== undefined
  const hasComputer = raw.computer_id !== undefined
  if (hasMode && COMPUTER_MODES.indexOf(raw.mode) < 0) return { ok: false, error: 'mode_invalide' }
  if (!hasMode && !hasComputer) return { ok: false, error: 'ordinateur_invalide' }
  const modeGiven = hasMode ? raw.mode : null
  let target = now.target
  let mode = now.mode
  let environment = now.environment
  let choosesRemote = false
  if (hasComputer) {
    if (raw.computer_id === null) {
      if (hasMode && modeGiven !== 'local') return { ok: false, error: 'ordinateur_requis' }
      target = null
      mode = 'local'
    } else {
      const picked = targetOf(raw)
      if (picked === null) return { ok: false, error: 'ordinateur_invalide' }
      if (hasMode && modeGiven === 'local') {
        target = null
        mode = 'local'
      } else {
        target = picked
        mode = hasMode ? modeGiven : 'cloud'
        // Another computer named without an environment leaves the one the chat had.
        environment = computerChoiceOf({ ...picked, environment: raw.environment }).environment
        choosesRemote = true
      }
    }
  } else if (hasMode) {
    if (modeGiven === 'local') {
      target = null
      mode = 'local'
    } else {
      if (target === null) return { ok: false, error: 'ordinateur_requis' }
      mode = modeGiven
      choosesRemote = true
    }
  }
  if (mode === 'local') target = null
  else if (target === null) return { ok: false, error: 'ordinateur_requis' }
  return { ok: true, choice: { target, mode, ...(mode !== 'local' && environment !== undefined ? { environment } : {}) }, requiresPaid: choosesRemote }
}

/**
 * The choice a chat works with, once its workspace's environments are read (`space`: what `forSession` of the seam answers, or null; `stored`: the chat's own entry, or undefined).
 * An environment names its computer: the chat follows it when the person changes it. One that is gone leaves the computer the chat had, without an environment. A chat that chose
 * nothing takes the workspace's default when the person turned it on; one that chose this machine keeps it. Pure.
 */
export const choiceInWorkspace = (stored, space) => {
  const list = space !== null && space !== undefined && Array.isArray(space.environments) ? space.environments : []
  const by = (id) => list.find((e) => e.id === id)
  const of = (env, mode) => computerChoiceOf({ computer_id: env.computer.id, name: env.computer.name, environment: env.id, ...(mode === 'hybrid' ? { mode } : {}) })
  if (stored === undefined || stored === null) {
    const first = space !== null && space !== undefined && space.cloud === true ? by(space.default) : undefined
    return first === undefined ? computerChoiceOf(null) : of(first, 'cloud')
  }
  const own = computerChoiceOf(stored)
  if (own.environment === undefined) return own
  const env = by(own.environment)
  return env === undefined ? { target: own.target, mode: own.mode } : of(env, own.mode)
}

/** What the agent is told of the environment: the computer gets it with every mission, so the mission does not repeat it. */
const environmentLines = (env) => {
  if (env === null || env === undefined) return []
  const plain = (s) => String(s).replace(/\s+/g, ' ').replace(/\{\{/g, '{').slice(0, 200)
  const code = env.repos.length > 0 ? ' It gets the code itself: ' + env.repos.map((r) => plain(r.repo) + (r.branch !== '' ? ' from ' + plain(r.branch) : '')).join(', ') + '.' : ''
  return ['It works in the environment “' + plain(env.name) + '” of this workspace.' + code + ' The environment (code, variables, setup, instructions of the workspace) goes with every mission by itself:',
    'do not repeat it, and do not send files the code already holds. Report the branch it worked on. The merge is the user\'s decision.']
}

/** The prompt section: where and how the person wants their work done. Empty while no cloud computer is chosen and autopilot is off. */
export const renderTargetPrompt = (target, mode = 'cloud', env = null) => {
  if (target === null || target === undefined) return ''
  if (mode === 'local') return ''
  const label = target.name !== '' ? '“' + target.name + '”' : 'their cloud computer'
  if (mode === 'hybrid') {
    return [
      '## How this work runs: hybrid — this machine orchestrates, the cloud computer ' + label + ' takes the heavy subtasks',
      'The user chose hybrid mode in the composer. A per-request Home restriction takes priority. Plan, coordinate and assemble the deliverable on this machine with your local tools.',
      'Hand only a self-contained heavy subtask that truly benefits from the cloud computer to it with the cloud_computer_task tool',
      '(one complete, self-contained mission: the goal, the context it needs, what to return). Keep light work local and check its answer before using it.',
      'If the tool says the computer is still working, tell the user where its answer will show (the tool says it) and do not send that task again; another task may be sent meanwhile.',
      'If it says a budget is used up, say so and stop: do not retry or work around it.',
      ...environmentLines(env),
    ].join('\n')
  }
  return [
    '## Where this work runs: the cloud computer ' + label,
    'The user chose their Kybernos cloud computer in the composer. Hand the work to it with the cloud_computer_task tool',
    '(one complete, self-contained mission: the goal, the context it needs, what to return) instead of doing it on this machine,',
    'unless the user says otherwise, a per-request Home restriction applies or the work only touches files on this machine. Report its answer faithfully.',
    'Do not tell the user they can close this Mac until the cloud task is confirmed accepted; if acceptance is not confirmed, say to keep it awake.',
    'If the tool says the computer is still working, tell the user where its answer will show (the tool says it) and do not send that task again; another task may be sent meanwhile.',
    'If it says a budget is used up, say so and stop: do not retry or work around it.',
    ...environmentLines(env),
  ].join('\n')
}

/** The complete prompt block for one chat's choice: mode instructions, then the bounded autopilot block only for an active, armed native Goal. */
export const renderComputerPrompt = (choice, autopilot = false, env = null) => {
  const c = computerChoiceOf(choice)
  const where = c.mode === 'local' ? '' : renderTargetPrompt(c.target, c.mode, env)
  return [where, autopilot === true ? AUTOPILOT_PROMPT : ''].filter((part) => part !== '').join('\n\n')
}

/** The tool the model sees. `computer_id` is deliberately not a parameter: the person chose the computer, a model must not pick another (the rule of `kyber_id` for the memory tools). */
/** What the model reads: the answer or the reason, then what travelled. */
export const renderAnswer = (value) => {
  const lines = [value.ok === true ? String(value.answer) : 'The cloud computer did not answer: ' + String(value.hint !== undefined ? value.hint : value.error)]
  if (Array.isArray(value.files_sent) && value.files_sent.length > 0) lines.push('Files sent: ' + value.files_sent.join(', ') + '.')
  if (Array.isArray(value.files_left_here) && value.files_left_here.length > 0 && value.ok === true) lines.push('Stayed on this machine: ' + leftLine(value.files_left_here) + '.')
  if (Array.isArray(value.files_back) && value.files_back.length > 0) lines.push('Files it made, now in this chat\'s folder: ' + value.files_back.join(', ') + '.')
  if (typeof value.team === 'string') lines.push('Team: ' + value.team + (Array.isArray(value.roles) ? ' (' + value.roles.join(', ') + ')' : '') + '.')
  if (Array.isArray(value.roles_on_default_model) && value.roles_on_default_model.length > 0) lines.push('These roles use a model that is only on this machine, so they run on the computer\'s default Kybernos model: ' + value.roles_on_default_model.join(', ') + '. Say so.')
  if (Number(value.files_back_failed) > 0) lines.push(String(value.files_back_failed) + ' file(s) it made could not be brought back.')
  return lines.join('\n')
}

export const cloudComputerTaskTool = (turn, textResult) => ({
  name: 'cloud_computer_task',
  description: 'Hands a MISSION to the user\'s Kybernos cloud computer (the one they chose in the composer): its own DSH agent runs it with its own tools and answers. It may wake a sleeping computer and spends the workspace\'s budget like any cloud run. Waits up to about two minutes for the answer; the mission must be complete and self-contained, the computer does not see this chat.',
  parameters: {
    type: 'object', additionalProperties: false,
    properties: {
      mission: { type: 'string', description: 'The complete mission: the goal, the context the computer needs, and what it must return.' },
      context: { type: 'string', description: 'Optional, at most 2,000 characters: what this chat already settled that the mission needs (decisions, names, constraints). The computer does not see this chat.' },
      team: { type: 'string', description: 'Optional: the id of one of the person\'s own AI Agent Teams to run this mission with, its roles side by side on the computer. Without it, the team this chat has turned on goes, if any.' },
      files: { type: 'array', items: { type: 'string' }, description: 'Optional: files of this chat\'s working folder the computer needs (paths relative to it), at most 20 and 100 MB in all. Secret-looking files (.env, keys, credentials) and anything outside the folder are never sent: the answer says which stayed. Files the computer makes come back into this folder, under cloud/.' },
    },
    required: ['mission'],
  },
  output: {
    schema: { type: 'object', additionalProperties: false, properties: {
      ok: { type: 'boolean' }, answer: { type: 'string' }, pending: { type: 'boolean' }, error: { type: 'string' }, hint: { type: 'string' },
      files_sent: { type: 'array', items: { type: 'string' } },
      files_left_here: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { path: { type: 'string' }, why: { type: 'string' } }, required: ['path', 'why'] } },
      files_back: { type: 'array', items: { type: 'string' } },
      files_back_failed: { type: 'number' },
      task_id: { type: 'string' }, team: { type: 'string' }, roles: { type: 'array', items: { type: 'string' } }, roles_on_default_model: { type: 'array', items: { type: 'string' } },
    }, required: ['ok'] },
    render: (args, value) => textResult(renderAnswer(value)),
  },
  async execute(args, exec) {
    const a = args !== null && args !== undefined ? args : {}
    return await turn.run({ mission: a.mission, context: a.context, files: a.files, team: a.team }, exec)
  },
})

/**
 * The folder a mission started from a team's sheet brings its files back to (2026-12-09): the one Creations reads for the chat the person was in (`creationsFolder`, published by
 * kybernos-plugin), so they are listed there; else `fallback()` (<Documents>/Kybernos/Cloud). Only an absolute path with no `..` is taken. Never throws.
 */
export async function sheetFilesFolder (sessionId, { creationsFolder, fallback }) {
  try {
    const sid = typeof sessionId === 'string' && /^[A-Za-z0-9_-]{1,80}$/u.test(sessionId) ? sessionId : null
    const dir = typeof creationsFolder === 'function' ? await creationsFolder(sid) : null
    if (typeof dir === 'string' && dir.startsWith('/') && !dir.split('/').includes('..')) return dir
  } catch (e) { /* the fallback below */ }
  return fallback()
}
