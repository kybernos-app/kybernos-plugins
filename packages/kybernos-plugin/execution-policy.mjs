import { mountExecutionTimeout } from './execution-timeout.mjs'
import { mountExecutionJobs } from './execution-jobs.mjs'

// Scheduling hints never override tool availability, user instructions or approvals.
export const policy = '[Kybernos execution] Use only available, authorized tools. Split long commands into independently verifiable steps. When bash supports run_in_background and job_output is available, start long work in the background. Never shorten a kill-on-expiry timeout. Keep progress output visible. Run independent reads and checks in parallel when safe; serialize dependencies, competing writes and heavy suites. On resume or model change, reconcile job IDs via job_list before starting work. Never relaunch a pending job. Report queued, running, or finished at meaningful changes in the user’s language. Silence is not failure: after two identical observations stop polling, do independent work or wait for notification. Never kill or retry on silence. Collect job_output and verify exit status before reporting success.'

export function mountExecutionPolicy (ctx) {
  const guard = (name, fn) => {
    try { fn() } catch { console.warn('[kybernos] execution policy unavailable: ' + name) }
  }
  guard('instructions', () => ctx.inject(['systemPrompt'], scope => {
    guard('context', () => scope.systemPrompt.context({
      name: 'kybernos:execution-policy', order: 139, interpolate: false, text: () => policy
    }))
  }))
  guard('timeout', () => mountExecutionTimeout(ctx))
  guard('jobs', () => mountExecutionJobs(ctx))
}
