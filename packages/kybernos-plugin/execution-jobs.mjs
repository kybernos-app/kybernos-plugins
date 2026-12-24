// DSH commits changed runtime snapshots as next-step reminders, including
// after compaction. Never wake idle agents or consume their job_output cursor.
const prefix = '[Kybernos execution]'
const limit = 8
const thresholds = [60, 180, 420]
const bucket = ms => thresholds.findLast(seconds => ms >= seconds * 1000) ?? 0
const active = job => job?.owner && !job.attached && ['running', 'stopping'].includes(job.status) &&
  typeof job.id === 'string' && /^[a-z][a-z0-9_-]{0,31}-[0-9a-f]{16}$/.test(job.id)

// Test-runner markers are hints, not authority. Keep only a fixed state and
// bounded counters; never project producer text, commands, labels or paths.
function marker (state, line) {
  if (/^\[tests\] ticket \d{1,12}: queued for local test capacity(?: \(\d{1,9}s\))?$/.test(line)) {
    state.tests = 'queued for local test capacity (reported)'
  } else if (/^\[tests\] ticket \d{1,12}: \d{1,5} worker\(s\), waited \d{1,9}s$/.test(line)) {
    state.tests = 'test workers started'
  } else {
    const m = /^\[tests\] progress (\d{1,7})\/(\d{1,7}) files checked; final verdict pending$/.exec(line)
    if (m && +m[2] > 0 && +m[1] <= +m[2]) state.tests = `tests ${+m[1]}/${+m[2]} checked, verdict pending`
  }
}

function observe (jobs, job, state) {
  const total = job.output?.total
  if (Number.isSafeInteger(total) && total > state.offset && typeof jobs.readAt === 'function') {
    // Re-read a small overlap so a marker split across chunks is recognized.
    const { chunks } = jobs.readAt(job.id, Math.max(0, total - 4096), job.owner)
    let tail = ''
    for (let i = chunks.length - 1; i >= 0 && tail.length < 4096; i--) {
      tail = chunks[i].text.slice(-4096) + tail
      if (chunks[i].gapBefore) break
    }
    // A worker-start marker may already have rolled out of the ring.
    if (state.tests?.startsWith('queued')) state.tests = undefined
    for (const line of tail.slice(-4096).split(/\r?\n/)) marker(state, line)
    state.offset = total
  }
  if (typeof job.progress === 'string' && job.progress.length < 128) marker(state, job.progress)
}

function install (scope) {
  const jobs = scope.jobs
  if (!jobs?.list || !scope.systemPrompt?.context) return
  const tracked = new Map()
  function remember (job, now) {
    let state = tracked.get(job.id)
    if (!state || state.owner !== job.owner) {
      state = { owner: job.owner, last: now, offset: 0, total: job.output?.total, next: 0 }
      tracked.set(job.id, state)
    }
    if (state.total !== job.output?.total) {
      state.last = now
      state.total = job.output?.total
    }
    return state
  }

  // Both registrations are effects owned and disposed by the injected scope.
  jobs.events.subscribe({ owners: 'scope' }, event => {
    if (event.type === 'output') {
      const state = tracked.get(event.id)
      if (state && state.owner === event.owner && event.total > state.total) {
        state.total = event.total
        state.last = Date.now()
      }
      return
    }
    const job = event.job
    if (event.type === 'settled' || event.type === 'removed') tracked.delete(job.id)
    else if (active(job)) {
      const state = remember(job, Date.now())
      if (event.type === 'progress') state.last = Date.now()
    }
  })
  scope.effect(() => () => tracked.clear(), 'kybernos: execution job observations')

  function describe (job, now) {
    const state = remember(job, now)
    if (job.status === 'stopping') return `${job.id} stopping`
    try { observe(jobs, job, state) } catch { /* Optional, non-consuming hints only. */ }
    const age = bucket(now - job.startedAt)
    const quiet = bucket(now - state.last)
    const queued = !!state.tests?.startsWith('queued')
    // Never force a fresh full runtime snapshot for every output chunk.
    const transition = state.queued !== queued && !state.queueChangesExhausted
    if (!state.text || transition || (state.quiet && !quiet) || now >= state.next) {
      const status = queued ? state.tests : [state.tests || 'running', quiet && `silent >=${quiet}s (not proof of a stall)`].filter(Boolean).join(', ')
      state.text = `${job.id} ${status}${age ? `, elapsed >=${age}s` : ''}`
      if (state.queued && !queued) state.queueChangesExhausted = true
      state.queued = queued
      state.quiet = quiet
      state.next = now + 60_000
    }
    return state.text
  }

  scope.systemPrompt.context({
    name: 'kybernos:execution-jobs', order: 20, interpolate: false,
    text: ({ agent } = {}) => {
      try {
        if (!agent?.id) return ''
        const live = jobs.list(agent.id).filter(job => job.owner === agent.id && active(job))
        if (!live.length) return ''
        const now = Date.now()
        const rows = live.slice(0, limit).map(job => describe(job, now))
        if (live.length > limit) rows.push(`${live.length - limit} more (job_list)`)
        return `${prefix} Active in this session: ${rows.join('; ')}. Continue independent work. Do not duplicate or busy-poll. Briefly report transitions and long waits to the user; collect relevant results with job_output before concluding.`
      } catch { return '' }
    }
  })
}

export function mountExecutionJobs (ctx) {
  try {
    ctx.inject(['jobs', 'systemPrompt'], scope => {
      try { install(scope) } catch { /* Older profiles may lack job events. */ }
    })
  } catch { /* Never block startup on optional monitoring. */ }
}
