// ── The `auth` rule of a route that programs of this computer call ─────────────────────────────────────────────────────
//
// DSH 0.2.3-alpha.2 and later ask for DSH's browser session on every plugin route unless the route declares `auth`; older engines ignore
// the field and ask nothing. A program of this computer (a script, the voice worker, the engine's own model gateway, the cloud computer's
// runner) has no session. Such a route declares `auth: localProgram`: the engine then admits a request without a session only when it comes
// over the loopback AND names the loopback as its Host. Everything else (a LAN address, a public name declared with --trusted-host, a
// proxy that keeps the public Host) still needs the session.
//
// It opens a door the handler already guards, so a route only declares it when its handler has a check of its own (a token, the Origin,
// the Host). The engine's own Host and Origin fence runs before this rule, whatever it answers.
//
// Bundles are installed on their own and import nothing from one another: every bundle that needs this carries an identical copy of this
// file, and `node scripts/test-route-auth.mjs` fails when a copy drifts.
const LOOPBACK_PEER = /^(?:127(?:\.\d{1,3}){3}|::1|::ffff:127(?:\.\d{1,3}){3})$/
const LOOPBACK_HOST = /^(?:127(?:\.\d{1,3}){3}|localhost|\[::1\])(?::\d{1,5})?$/i

const hostOf = (headers) => {
  if (headers === null || typeof headers !== 'object') return ''
  const value = typeof headers.get === 'function' ? headers.get('host') : headers.host
  return typeof value === 'string' ? value : ''
}

/** 'anonymous' for a request that comes over the loopback and names it, 'required' (DSH's session) for every other one. */
export function localProgram (request) {
  try {
    const peer = request.socket.remoteAddress
    if (typeof peer === 'string' && LOOPBACK_PEER.test(peer) && LOOPBACK_HOST.test(hostOf(request.headers))) return 'anonymous'
  } catch { /* nothing to judge: ask for the session */ }
  return 'required'
}
