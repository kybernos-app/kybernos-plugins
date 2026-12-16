// DSH owns the OAuth callback, refresh and credential storage. Only expose the
// browser handoff to the initiating drawer, never the grant or raw errors.
const key = 'llm-pi-ai/openai-codex'
const failed = { ok: false, error: 'unavailable' }

export function chatGPTAccount(get) {
  let active
  function stop() {
    if (!active) return
    const attempt = active
    active = undefined
    clearTimeout(attempt.timeout)
    attempt.controller.abort()
  }
  async function handle(body) {
    const { action, id } = body || {}
    const credentials = get('credentials')
    const auth = get('authorization')
    if (!credentials || !auth) return failed
    if (action === 'poll' || action === 'cancel') {
      if (!active || active.id !== id) return failed
      if (action === 'cancel') { stop(); return { ok: true, state: 'cancelled' } }
      const { state, url } = active
      if (state !== 'waiting') stop()
      return { ok: true, state, url }
    }
    const record = await credentials.describeRecord(key)
    if (record.configured && record.kind !== 'grant') return failed
    const flow = auth.describe(key)
    if (action === 'status') return { ok: true, connected: record.configured, available: !!flow?.methods.some(m => m.id === 'oauth') }
    if (active || flow?.inFlight) return { ok: false, error: 'busy' }
    if (action === 'disconnect') {
      if (record.configured) await credentials.deleteRecord(key)
      return { ok: true, connected: false }
    }
    if (action !== 'start' || typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) || !flow?.methods.some(m => m.id === 'oauth')) return failed
    const controller = new AbortController()
    const attempt = { id, controller, state: 'waiting', timeout: setTimeout(stop, 180000) }
    active = attempt
    const interaction = {
      notify({ url }) {
        if (!url || active !== attempt) return
        const target = new URL(url)
        if (target.origin === 'https://auth.openai.com' && target.pathname === '/oauth/authorize') attempt.url = target.href
      },
      async prompt(p) {
        if (p.kind === 'select' && p.options.some(o => o.id === 'browser')) return 'browser'
        // The native browser flow races a manual fallback against localhost.
        // Never ask the user to paste a callback or code into Kybernos.
        if (p.kind !== 'text' || !p.signal) throw new Error('Unsupported prompt')
        return new Promise(resolve => {
          const signal = AbortSignal.any([p.signal, controller.signal])
          if (signal.aborted) resolve(undefined)
          else signal.addEventListener('abort', () => resolve(undefined), { once: true })
        })
      },
    }
    Promise.resolve().then(() => auth.begin({ key, method: 'oauth', signal: controller.signal, interaction }))
      .then(result => { attempt.state = result.status === 'authorized' ? 'authorized' : 'cancelled' })
      .catch(() => { attempt.state = 'failed' })
      .finally(() => { delete attempt.url })
    return { ok: true, state: 'waiting' }
  }
  return { handle: body => handle(body).catch(() => failed), stop }
}
