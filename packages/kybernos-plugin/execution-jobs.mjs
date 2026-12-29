// Keep this section strictly constant: DSH re-injects the full runtime context
// (~9.7 KB) whenever any systemPrompt.context section changes. Dynamic job
// listings triggered 33 full snapshots (19.4% of cacheRead) in session d24b7b77.
const executionJobsHint = '[Kybernos execution] Background jobs may be active in this session. Use job_list to see them and job_output to collect results; do not duplicate or busy-poll.'

export function mountExecutionJobs (ctx) {
  try {
    ctx.inject(['systemPrompt'], scope => {
      try {
        scope?.systemPrompt?.context?.({
          name: 'kybernos:execution-jobs',
          order: 20,
          interpolate: false,
          text: () => executionJobsHint
        })
      } catch { /* Never block startup on optional execution hints. */ }
    })
  } catch { /* Never block startup on optional execution hints. */ }
}
