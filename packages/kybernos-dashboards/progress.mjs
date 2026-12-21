// Host-local telemetry since load. Never retain prompts, tool bodies, paths or names.
export function progressMonitor (ctx, { now = Date.now, escalate } = {}) {
  const agents = new Map()
  let serial = 0
  let nextReview = 0
  const event = (id, type, data) => {
    if (!id) return
    const time = now()
    if (type === 'start') {
      if (agents.get(id)?.running) return
      agents.delete(id)
      if (agents.size >= 512) agents.delete(agents.keys().next().value)
      agents.set(id, { label: `Agent ${++serial}`, at: time, running: true, steps: 0, errors: 0, reviewed: false })
      return
    }
    const row = agents.get(id)
    if (!row) return
    // The inbox may chain multiple turns before idle. Only lifecycle events stop a run.
    if (type === 'turn/end') {
      row.failed = data?.reason?.kind === 'error'
      if (row.running) row.at = time
      return
    }
    if (!row.running) return
    if (type === 'stop') {
      row.running = false
      row.at = time
    } else if (type === 'tool/result') {
      row.failed = false
      row.at = time
      row.steps++
      row.errors = data?.message?.isError === true ? row.errors + 1 : 0
      if (!row.errors) row.review = false
      if (row.errors >= 3 && !row.reviewed && time >= nextReview && escalate) {
        row.reviewed = true
        nextReview = time + 1800000
        // A separate reviewer can only receive aggregate evidence, never the source session.
        Promise.resolve().then(() => {
          if (agents.get(id) === row && row.running && row.errors >= 3) return escalate({ consecutiveErrors: row.errors, steps: row.steps })
        }).then(verdict => {
          if (row.running && row.errors >= 3 && verdict === 'review') row.review = true
        }).catch(() => {})
      }
    }
  }
  const observe = (session, type, data) => {
    try {
      const id = session?.id
      if (!id || globalThis[Symbol.for('kybernos.temporarySessions')]?.keep?.(id) != null) return
      event(id, type, data)
    } catch { /* never interrupt a turn */ }
  }
  ctx.on('agent/status', ({ agent, status }) => observe(agent?.session, status === 'running' ? 'start' : 'stop'))
  ctx.on('agent/disposed', ({ agent }) => observe(agent?.session, 'stop'))
  ctx.on('session/event', (session, e) => {
    if (e?.type === 'tool/result' || e?.type === 'turn/end') observe(session, e.type, e.data)
  })
  return () => {
    const time = now()
    return [...agents.values()].filter(r => r.running || time - r.at < 3600000).map(r => ({
      label: r.label, at: new Date(r.at).toISOString(), steps: r.steps, running: Number(r.running),
      state: !r.running ? (r.failed ? 'failed' : 'stopped') : r.errors >= 3 ? (r.review ? 'review' : 'warning') : 'running',
      alerts: Number(r.failed || (r.running && r.errors >= 3)),
      quiet: Number(r.running && time - r.at >= 600000)
    }))
  }
}

// Optional, stateless, tool-free review. Only an explicitly configured local model;
// no cloud fallback, chat creation, automatic retry or action based on its answer.
export function localReview (model, request = globalThis.fetch) {
  if (typeof model !== 'string' || !/^[a-z0-9._-]{1,60}(:[a-z0-9._-]{1,40})?$/i.test(model) || /cloud/i.test(model)) return undefined
  return async ({ consecutiveErrors, steps }) => {
    const info = await request('http://127.0.0.1:11434/api/show', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3000),
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model })
    })
    const meta = info.ok && await info.json()
    if (!meta?.model_info?.['general.architecture'] || meta.remote_host || meta.remote_model) return 'watch'
    const response = await request('http://127.0.0.1:11434/api/generate', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, stream: false, options: { num_predict: 5, temperature: 0 },
        prompt: `An agent has ${consecutiveErrors} consecutive tool errors in ${steps} results. Triage: review if the failure streak dominates the run, otherwise watch. Answer only review or watch.` })
    })
    if (response.ok && (await response.json())?.response?.trim() === 'review') return 'review'
    return 'watch'
  }
}
