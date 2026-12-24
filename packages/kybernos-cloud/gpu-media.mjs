// One creation task on a GPU: a picture, a video, a voice or a music. The server opens the task (`POST /v1/gpu/jobs`) and hands back the gateway's address with a token signed for that one
// task; the prompt goes straight to the GPU and what it makes comes straight back, never through the server and never written down here. The twin of gpu-route.mjs, which does the same for
// a chat. Pure: the server calls, the network and the clock are given, so it is tested without a GPU.
import { WAIT_MAX_MS } from './gpu-route.mjs'

const MB = 1024 * 1024
/** The most one answer may weigh, by what is made. Pictures come back in base64. */
export const MAX_ANSWER = { image: 64 * MB, video: 200 * MB, audio: 100 * MB, music: 200 * MB }
/** Added to the task's own limit: a GPU that wakes from zero downloads and loads its model first. */
const SPARE_MS = 120_000
const MAX_HOPS = 24

const readBytes = async (res, max) => {
  const parts = []
  let size = 0
  if (res.body !== null && res.body !== undefined) {
    for await (const c of res.body) {
      size += c.length
      if (size > max) return null
      parts.push(Buffer.from(c))
    }
  }
  return Buffer.concat(parts)
}
const codeOf = (body) => (body !== null && typeof body === 'object' ? (typeof body.error === 'string' ? body.error : (body.error !== null && typeof body.error === 'object' && typeof body.error.code === 'string' ? body.error.code : '')) : '')

/**
 * @param {object} io
 * @param {(body:object) => Promise<{status:number, body:any}>} io.openJob POST /v1/gpu/jobs
 * @param {(id:string, failed:boolean) => Promise<any>} io.endJob POST /v1/gpu/jobs/<id>/end
 * @param {(waitId:string) => Promise<any>} io.leaveLine DELETE /v1/gpu/waits/<id>
 * @returns {(task: {capability:string, model:string, instance?:string, body:object}, signal?:AbortSignal) => Promise<{ok:true, bytes:Buffer, type:string, seconds:number|null} | {ok:false, code:string, status:number, started:boolean}>}
 */
export function createGpuMedia (io) {
  const doFetch = io.fetch || ((...a) => fetch(...a))
  const now = io.now || (() => Date.now())
  const sleep = io.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  const refused = (code, status, started = false) => ({ ok: false, code: code || 'gpu_refused', status, started })

  async function open (task, signal) {
    const t0 = now()
    let waitId
    const leave = async () => { if (waitId !== undefined) { try { await io.leaveLine(waitId) } catch (e) { /* the line forgets it after a minute */ } } }
    for (;;) {
      if (signal?.aborted) { await leave(); return refused('stopped', 0) }
      const r = await io.openJob({ capability: task.capability, model: task.model, ...(task.instance !== undefined ? { instance_id: task.instance } : {}), ...(waitId !== undefined ? { wait_id: waitId } : {}) })
      const b = r?.body
      if (r?.status === 200 && typeof b?.url === 'string' && typeof b.token === 'string') return { ok: true, job: b }
      if (r?.status !== 202 || typeof b?.wait_id !== 'string') return refused(r?.status ? codeOf(b) : 'server_unreachable', r?.status || 0)
      waitId = b.wait_id
      if (now() - t0 > WAIT_MAX_MS) { await leave(); return refused('gpu_wait_too_long', 504) }
      await sleep(Math.max(1, Math.min(10, Number.isFinite(b.retry_after) ? b.retry_after : 3)) * 1000)
    }
  }

  return async function run (task, signal) {
    const opened = await open(task, signal)
    if (opened.ok !== true) return opened
    const { job } = opened
    const close = async (failed) => { try { await io.endJob(job.job_id, failed) } catch (e) { /* the gateway's own report settles it */ } }
    // Stopped while the task was opening: nothing was sent to the GPU.
    if (signal?.aborted) { await close(true); return refused('stopped', 0) }
    let origin
    try { const u = new URL(job.url); if (u.protocol !== 'https:' && u.hostname !== '127.0.0.1') throw new Error('address'); origin = u.origin } catch (e) { await close(true); return refused('gpu_address', 0) }
    // The gateway is one of the person's machines for « 100 % private »: its origin passes that net (kybernos-auto, garde-prive.mjs), as for a chat.
    try { const key = Symbol.for('kybernos.private.allow'); if (!(globalThis[key] instanceof Set)) globalThis[key] = new Set(); globalThis[key].add(origin) } catch (e) { /* the net, if any, holds it */ }
    const limit = AbortSignal.timeout(((Number(job.max_seconds) || 600) + (Number(job.start_seconds) || 0)) * 1000 + SPARE_MS)
    const both = signal === undefined || signal === null ? limit : AbortSignal.any([signal, limit])
    const auth = { authorization: 'Bearer ' + job.token }
    let failed = false
    try {
      let res = await doFetch(job.url, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ ...task.body, model: task.model }), redirect: 'manual', signal: both })
      // Modal answers 303 while a request still runs after 150 s: the answer is read at the address it gives. Only the gateway's own origin is followed, so the token goes nowhere else.
      for (let hops = 0; hops < MAX_HOPS && res.status === 303; hops += 1) {
        let next = null
        try { next = new URL(String(res.headers.get('location') || ''), job.url) } catch (e) { next = null }
        if (next === null || next.origin !== origin) break
        try { await res.body?.cancel() } catch (e) { /* nothing to read */ }
        res = await doFetch(next.href, { method: 'GET', headers: auth, redirect: 'manual', signal: both })
      }
      if (res.status !== 200) {
        // Refused before any work (a bad request, a model with no runner): the task is given back. After that the GPU may have worked, and its own report says how long.
        failed = (res.status >= 400 && res.status < 500) || res.status === 501
        let body = null
        try { body = JSON.parse((await readBytes(res, MB)).toString('utf8')) } catch (e) { body = null }
        return refused(codeOf(body) || 'gpu_failed', res.status, !failed)
      }
      const bytes = await readBytes(res, MAX_ANSWER[task.capability] || 64 * MB)
      if (bytes === null) return refused('gpu_answer_too_large', 200, true)
      const seconds = Number(res.headers.get('x-kybernos-seconds'))
      return { ok: true, bytes, type: String(res.headers.get('content-type') || ''), seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : null }
    } catch (e) {
      return refused(signal?.aborted ? 'stopped' : (limit.aborted ? 'gpu_too_long' : 'gpu_unreachable'), 0, true)
    } finally { await close(failed) }
  }
}

const SAID = {
  gpu_balance_too_low: 'The GPU balance is too low to start a task. The person tops it up in My account.',
  gpu_activation_credit: 'The first GPU task needs a starting balance. The person tops it up in My account.',
  gpu_credit_exhausted: 'The GPU balance is used up. The person tops it up in My account.',
  gpu_not_allowed: 'The team\'s rules do not allow this GPU.',
  gpu_model_not_allowed: 'The team\'s rules do not allow this model.',
  gpu_kybernos_not_allowed: 'The team does not allow the Kybernos GPU to its members.',
  gpu_off_for_computer: 'This cloud computer may not use the team\'s GPUs.',
  gpu_daily_cap: 'Today\'s GPU limit is reached.',
  gpu_no_card: 'No card is free for this model right now.',
  gpu_wait_too_long: 'The line for this GPU is too long right now.',
  gpu_wait_expired: 'The place in line expired. It can be tried once more.',
  extra_cap_exhausted: 'The person\'s budget in the team is used up.',
  not_configured: 'The Kybernos GPU is not available for now.',
  server_unreachable: 'The Kybernos server did not answer.',
  gpu_unreachable: 'The GPU did not answer.',
  gpu_too_long: 'The GPU took too long.',
  stopped: 'It was stopped.'
}
/** Why a GPU task made nothing, in a sentence for Kaby. Once the GPU has started its time may be billed, and that is said: never « nothing was charged » without knowing. */
export const sayGpuRefusal = (r) => (SAID[r.code] || 'The GPU could not do it (' + String(r.code).replace(/[^a-z0-9_-]/giu, '').slice(0, 60) + (r.status ? ', ' + r.status : '') + ').') +
  (r.started ? ' The time the GPU worked may be billed: check Usage before asking again.' : ' Nothing was charged.') + ' Say so in one line and stop.'
