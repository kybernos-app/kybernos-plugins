// What its person set for this computer on the platform, read with the computer's own token each time it starts (server: GET /v1/computer/variables): the variables they gave it, for
// DSH and what runs in it, and the way in with a login and a password, if they chose one. Printed as `export` lines that post-claim.sh evaluates just before the image's entrypoint.
//
// The values are the person's, any text: each is written between single quotes, and a name that is not a plain variable name, or that would change the machine itself, is left out here
// too (the platform refuses it already). Nothing of a value is ever logged. Never fatal: without an answer the computer starts without them and says so.
//
// The gate's session key is made here as well, from the computer's token and the moment the platform says its doors last changed: a new owner (a new token), a new password or a
// narrower access signs every browser out at the next start. The platform's answer missing, the key is another one: browsers sign in again, they are not let in on an old say.
import { createHmac } from 'node:crypto'
import { pathToFileURL } from 'node:url'

const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/u
const RESERVED = /^(KYBERNOS_|KBH_|DSH_|LD_|DYLD_|NODE_|BASH_|npm_)|^(PATH|HOME|USER|LOGNAME|SHELL|PWD|OLDPWD|IFS|ENV|TERM|DISPLAY|DBUS_SESSION_BUS_ADDRESS|TMPDIR|PYTHONPATH|PYTHONHOME|PYTHONSTARTUP|PERL5LIB|RUBYLIB)$/iu
const VERIFIER = /^scrypt\$[0-9]{1,7}\$[0-9]{1,2}\$[0-9]\$[A-Za-z0-9_-]{11,64}\$[A-Za-z0-9_-]{43}$/u
const LOGIN = /^[A-Za-z0-9._@+-]{1,64}$/u

const quoted = (value) => "'" + value.replaceAll("'", "'\\''") + "'"
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** The `export` lines of an answer (or of none: `null`), for the computer that holds `token`. */
export function settingsLines (answer, token) {
  const a = isObject(answer) ? answer : {}
  const lines = []
  for (const [name, value] of Object.entries(isObject(a.variables) ? a.variables : {})) {
    if (NAME.test(name) && !RESERVED.test(name) && typeof value === 'string' && !value.includes('\0')) lines.push(`export ${name}=${quoted(value)}`)
  }
  const s = isObject(a.sign_in) ? a.sign_in : {}
  if (typeof s.password_hash === 'string' && VERIFIER.test(s.password_hash) && typeof s.login === 'string' && LOGIN.test(s.login)) {
    lines.push(`export KYBERNOS_GATE_USER=${quoted(s.login)}`, `export KYBERNOS_GATE_PASSWORD_HASH=${quoted(s.password_hash)}`)
  }
  const since = typeof a.doors_at === 'string' ? a.doors_at : answer === null ? 'unknown' : ''
  lines.push(`export KYBERNOS_GATE_SECRET=${createHmac('sha256', token).update('kybernos:gate-session:v1:' + since).digest('hex')}`)
  return lines
}

/** The platform's answer, or null after a few tries. `get` is fetch, or a test's. */
export async function readSettings (api, token, { get = fetch, tries = 5, waitMs = 1500, say = () => {} } = {}) {
  for (let i = 0; i < tries; i++) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, waitMs))
    try {
      const r = await get(api + '/v1/computer/variables', { headers: { authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(5000) })
      if (r.status === 200) return await r.json()
      // An older server has no such route, and a refused token is refused again: no use asking more.
      if (r.status === 404 || r.status === 401 || r.status === 403) { say('the platform gave no settings (' + r.status + ')'); return null }
    } catch (e) { /* asked again */ }
  }
  say('the platform did not answer: the computer starts without its variables')
  return null
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const api = String(process.env.KYBERNOS_API || '').replace(/\/+$/u, '')
  const token = String(process.env.KYBERNOS_COMPUTER_TOKEN || '')
  if (/^https:\/\/[^/]+$/u.test(api) && token !== '') {
    const answer = await readSettings(api, token, { say: (line) => console.error('[computer] ' + line) })
    if (answer !== null && Array.isArray(answer.unreadable) && answer.unreadable.length > 0) console.error('[computer] ' + answer.unreadable.length + ' variable(s) could not be read: type them again')
    console.log(settingsLines(answer, token).join('\n'))
  }
}
