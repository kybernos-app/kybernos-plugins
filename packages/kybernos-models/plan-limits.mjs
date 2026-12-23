// What is left of the person's own subscriptions (ChatGPT, Claude), for the model picker's « Usage » panel.
//
// Passive: the providers say it themselves with every answer, and this only listens. No request of ours, no token read, nothing written to
// disk: after a restart the panel says « Limits appear after the first answer ».
//   - Claude: Claude Code's `rate_limit_event` (subscription-cli.mjs already reads the stream).
//   - ChatGPT: the engine calls chatgpt.com itself. Node publishes its HTTP and WebSocket responses on public diagnostics channels: the
//     `x-codex-*` headers and the `codex.rate_limits` event are read there, for that host and path only, and nothing else of the answer.
import dc from 'node:diagnostics_channel'

const num = (v) => { const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v; return typeof n === 'number' && Number.isFinite(n) ? n : null }
const obj = (v) => v !== null && typeof v === 'object'
const CODEX_PATH = '/backend-api/codex/'

/** One window: `minutes` long, `leftPct` still there, `resetAt` in ms; null when the provider's figure does not read. */
export function limitWindow (minutes, usedPct, resetAt) {
  const m = num(minutes)
  const used = num(usedPct)
  if (m === null || m <= 0 || used === null || used < 0) return null
  return { minutes: Math.round(m), leftPct: Math.max(0, Math.min(100, Math.round(100 - used))), resetAt: num(resetAt) }
}
const windows = (list) => { const byLength = new Map(); for (const w of list) if (w !== null) byLength.set(w.minutes, w); return [...byLength.values()].sort((a, b) => a.minutes - b.minutes) }

/** `x-codex-primary-*` and `x-codex-secondary-*`. The slot does not say which window it is: its length does. */
export function codexHeaders (headers, now = Date.now()) {
  const get = (k) => (obj(headers) ? headers[k] : undefined)
  return windows(['primary', 'secondary'].map((slot) => {
    const at = num(get(`x-codex-${slot}-reset-at`))
    const after = num(get(`x-codex-${slot}-reset-after-seconds`))
    return limitWindow(get(`x-codex-${slot}-window-minutes`), get(`x-codex-${slot}-used-percent`), at !== null ? at * 1000 : after !== null ? now + after * 1000 : null)
  }))
}

/** The WebSocket's `codex.rate_limits` message; any other message is dropped unread. */
export function codexEvent (text, now = Date.now()) {
  if (typeof text !== 'string' || text.length > 20000 || !text.slice(0, 400).includes('codex.rate_limits')) return []
  let j
  try { j = JSON.parse(text) } catch { return [] }
  if (!obj(j) || j.type !== 'codex.rate_limits' || !obj(j.rate_limits)) return []
  return windows([j.rate_limits.primary, j.rate_limits.secondary].map((w) => {
    if (!obj(w)) return null
    const at = num(w.reset_at)
    const after = num(w.reset_after_seconds)
    return limitWindow(w.window_minutes, w.used_percent, at !== null ? at * 1000 : after !== null ? now + after * 1000 : null)
  }))
}

const CLAUDE_MINUTES = { five_hour: 300, seven_day: 10080 }
/** Claude Code's `rate_limit_info`: both windows on a recent client, else the one it names. A share is given from 0 to 1. */
export function claudeLimits (info) {
  if (!obj(info)) return []
  const one = (kind, w) => {
    if (!CLAUDE_MINUTES[kind] || !obj(w)) return null
    const share = num(w.utilization) ?? (w.status === 'rejected' ? 1 : null)
    const at = num(w.resetsAt) ?? num(w.resets_at)
    return share === null ? null : limitWindow(CLAUDE_MINUTES[kind], share <= 1 ? share * 100 : share, at === null ? null : at * 1000)
  }
  const all = obj(info.unifiedWindows) ? Object.keys(CLAUDE_MINUTES).map((k) => one(k, info.unifiedWindows[k])) : []
  return windows([one(info.rateLimitType, info), ...all])
}

export function planLimits ({ now = Date.now, channels = dc } = {}) {
  const seen = new Map()
  const record = (provider, list) => {
    if (list.length === 0) return
    const kept = new Map((seen.get(provider)?.windows ?? []).map((w) => [w.minutes, w]))
    for (const w of list) kept.set(w.minutes, w)
    seen.set(provider, { at: now(), windows: windows([...kept.values()]) })
  }
  const codex = (url) => { try { const u = new URL(url); return u.hostname === 'chatgpt.com' && u.pathname.startsWith(CODEX_PATH) } catch { return false } }
  const onHeaders = (m) => {
    try {
      const { request, response } = m
      if (!codex(String(request.origin) + request.path)) return
      const headers = {}
      for (let i = 0; i + 1 < response.headers.length; i += 2) { const k = String(response.headers[i]).toLowerCase(); if (k.startsWith('x-codex-')) headers[k] = String(response.headers[i + 1]) }
      record('chatgpt', codexHeaders(headers, now()))
    } catch { /* another shape of the channel: the panel stays without figures */ }
  }
  const onSocket = (m) => {
    try {
      if (!codex(m.websocket.url.replace(/^ws/, 'http'))) return
      m.websocket.addEventListener('message', (e) => { try { record('chatgpt', codexEvent(e.data, now())) } catch { /* never in the way of the answer */ } })
    } catch { /* same */ }
  }
  return {
    claude: (info) => { try { record('claude', claudeLimits(info)) } catch { /* never in the way of the answer */ } },
    /** The windows known now. One whose reset is past says nothing any more: it is left out, never shown as full. */
    read: (provider) => {
      const s = seen.get(provider)
      const list = (s?.windows ?? []).filter((w) => w.resetAt === null || w.resetAt > now())
      return { at: list.length > 0 ? s.at : null, windows: list }
    },
    listen: () => {
      channels.subscribe('undici:request:headers', onHeaders)
      channels.subscribe('undici:websocket:open', onSocket)
      return () => { channels.unsubscribe('undici:request:headers', onHeaders); channels.unsubscribe('undici:websocket:open', onSocket) }
    }
  }
}
