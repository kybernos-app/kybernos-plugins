import { mountExecutionTimeout } from './execution-timeout.mjs'
import { mountExecutionJobs } from './execution-jobs.mjs'

// Scheduling hints never override tool availability, user instructions or approvals.
export const policy = '[Kybernos execution] Use only available, authorized tools. Batch safe independent reads/checks in parallel; serialize dependencies, competing writes and heavy suites. Split long work into verifiable steps; use bash run_in_background when supported with job_output. Never shorten kill-on-expiry timeouts. Keep progress visible; report queue/start/finish in the user’s language. On resume or model change reconcile IDs via job_list. Never duplicate pending work or kill/retry on silence. After two identical observations stop polling. Collect job_output and verify exit status before reporting success.'

const fastWait = ' Do independent work until notified. If blocked on a long job use job_output(wait: true, timeout_ms: 60000) unless a shorter deadline applies. Handle user input first.'

export function mountExecutionPolicy (ctx) {
  const fast = process.env.KYBERNOS_FAST_EXECUTION !== '0'
  const guard = (name, fn) => {
    try { fn() } catch { console.warn('[kybernos] execution policy unavailable: ' + name) }
  }
  guard('instructions', () => ctx.inject(['systemPrompt'], scope => {
    guard('context', () => scope.systemPrompt.context({
      name: 'kybernos:execution-policy', order: 139, interpolate: false, text: () => fast ? policy + fastWait : policy
    }))
  }))
  guard('timeout', () => mountExecutionTimeout(ctx, fast))
  guard('jobs', () => mountExecutionJobs(ctx))
}
