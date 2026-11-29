// Signing this computer in with a code sent by e-mail (owner 2026-11-29: nobody copies a code from one screen to another to get in).
//
// The server's own calls (kybernos-server `docs/contract/auth-routes.md` and ADR 0069; the phone app makes the same ones):
//   1. POST /api/auth/email-otp/send-verification-otp {email, type: 'sign-in'}   mails 6 digits (the same answer whether the address has an account or not)
//   2. POST /api/auth/sign-in/email-otp {email, otp, accept_terms?}              a session in the `set-auth-token` header (the account is made when nobody has the address)
//   2b. an account with a second factor gets `twoFactorRedirect` and a `two_factor` cookie, no session:
//       POST /api/auth/two-factor/verify-totp | verify-backup-code {code}, the cookie's value sent back in `X-Kybernos-Two-Factor`
//   3. POST /v1/device/enroll {client, version, device_label} with the session   this computer's own device token, in the shape a claimed pairing answers
//   4. POST /api/auth/sign-out with the session                                  the session ends; only the device token is kept
//
// Node's `fetch` says `Sec-Fetch-Mode`, and the server then refuses a call to `/api/auth/*` that carries no `Origin` of its own
// (`403 MISSING_OR_NULL_ORIGIN`; contract « in-app subscription » § 8): every such call names the API's origin.
//
// The address, the code, the challenge, the session and the token are never logged and never handed back to the page; the challenge lives in
// memory only. Pairing in the browser (`/kybernos-cloud/start`) stays for a server that does not offer this.

export const CODE_LENGTH = 6
/** The wait before « send a new code »: the server answers three code requests a minute. */
export const RESEND_AFTER_S = 30
/** The server keeps the second step's challenge ten minutes. */
export const CHALLENGE_TTL_MS = 10 * 60 * 1000
/** An account made less than this long before the answer is a new one (the page then says what comes with it). */
const NEW_ACCOUNT_MS = 2 * 60 * 1000

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u
const LANG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/u

const isObject = (v) => v !== null && typeof v === 'object' && Array.isArray(v) !== true
const header = (res, name) => (isObject(res.headers) && typeof res.headers[name] === 'string' && res.headers[name] !== '' ? res.headers[name] : null)

/** The server's word for a refusal, from the places it writes it (`code`, `error.code`, `error`). */
const codeOf = (body) => {
  const o = isObject(body) ? body : {}
  const nested = isObject(o.error) ? o.error : {}
  const word = typeof o.code === 'string' ? o.code : (typeof nested.code === 'string' ? nested.code : (typeof o.error === 'string' ? o.error : ''))
  return word.toUpperCase()
}

/** A refused call → `{ error }`, one word per sentence the page can say. Order matters: the narrower word first. */
export const classify = (res) => {
  if (res.status === 0) return { error: 'network' }
  const code = codeOf(res.body)
  if (/ACCOUNT_TEMPORARILY_LOCKED|ACCOUNT_LOCKED/.test(code)) return { error: 'locked' }
  if (res.status === 429 || /RATE_LIMIT|TOO_MANY_REQUESTS|THROTTLED/.test(code)) {
    const wait = Number(header(res, 'retry-after'))
    return { error: 'rate_limited', retry_after: Number.isFinite(wait) && wait > 0 ? Math.ceil(wait) : null }
  }
  if (/INVALID_TWO_FACTOR_COOKIE|TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE/.test(code)) return { error: 'start_again' }
  if (/TOO_MANY_ATTEMPTS/.test(code)) return { error: 'too_many_tries' }
  if (/EXPIRED/.test(code)) return { error: 'expired' }
  if (/INVALID_OTP|INVALID_CODE|INVALID_BACKUP_CODE|OTP_NOT_FOUND/.test(code)) return { error: 'wrong_code' }
  if (/REGISTRATION_CLOSED|SEATS?_/.test(code)) return { error: 'closed' }
  if (/TERMS_REQUIRED/.test(code)) return { error: 'terms_required' }
  if (/INVALID_EMAIL/.test(code)) return { error: 'bad_email' }
  // A server that has no such route: the page offers the browser pairing instead.
  if (res.status === 404) return { error: 'unsupported' }
  return { error: 'failed', status: res.status }
}

/** The value of the `two_factor` cookie, exactly as the server set it (`__Secure-better-auth.two_factor` over https). */
const challengeOf = (cookies) => {
  for (const line of Array.isArray(cookies) ? cookies : []) {
    const m = /^\s*[^=;,\s]*two_factor=([^;]+)/u.exec(String(line))
    if (m !== null) return m[1].trim()
  }
  return null
}

const refused = (res) => ({ ok: false, ...classify(res) })

/**
 * Ports:
 *  · call(path, { method, body, token, headers, wantHeaders }) → { status, body, headers?, cookies?, date? } (never throws; status 0 = network)
 *  · adopt(claimed) → what a claimed pairing answers (keeps the token, reads the account, imports the models)
 *  · connected() → the page's answer when this computer is signed in already, else null
 *  · identity() → { client, version, device_label }
 *  · origin() → the active server's API origin (`https://host[:port]`)
 */
export const createEmailSignIn = ({ call, adopt, connected, identity, origin, now = Date.now }) => {
  let pending = null // { challenge, at, newAccount }
  let flight = null // { key, run }: a code typed once must not enrol twice

  const once = (key, work) => {
    if (flight !== null) return flight.key === key ? flight.run : Promise.resolve({ ok: false, error: 'busy' })
    const run = work().finally(() => { flight = null })
    flight = { key, run }
    return run
  }

  /** A call to the sign-in library (`/api/auth/*`): it names the server's own origin. */
  const auth = (path, options) => call('/api/auth/' + path, { ...options, headers: { ...options.headers, origin: origin() } })

  const isNew = (res) => {
    const made = Date.parse(isObject(res.body) && isObject(res.body.user) ? res.body.user.createdAt : '')
    const at = Date.parse(typeof res.date === 'string' ? res.date : '')
    return Number.isFinite(made) && Math.abs((Number.isFinite(at) ? at : now()) - made) < NEW_ACCOUNT_MS
  }

  /** Steps 3 and 4: the session buys this computer's token, then ends, whatever happened. */
  const finish = async (session, newAccount) => {
    try {
      const got = await call('/v1/device/enroll', { method: 'POST', body: identity(), token: session })
      if (got.status !== 200 || !isObject(got.body) || typeof got.body.token !== 'string' || got.body.token === '') {
        // `reauth_required`: the code was typed too long ago for this step.
        if (got.status === 401 && codeOf(got.body) === 'REAUTH_REQUIRED') return { ok: false, error: 'expired' }
        return refused(got)
      }
      pending = null
      const kept = await adopt(got.body)
      return kept.connected === true && newAccount === true ? { ...kept, new_account: true } : kept
    } finally {
      void Promise.resolve(auth('sign-out', { method: 'POST', body: {}, token: session })).catch(() => {})
    }
  }

  /** An answer of step 2 or 2b that holds a session. */
  const withSession = (res, newAccount) => {
    // The bearer to send is the header's value (signed), not the body's `token`.
    const session = header(res, 'set-auth-token')
    if (session === null) return { ok: false, error: 'failed', status: res.status }
    return finish(session, newAccount)
  }

  return {
    async sendCode (input) {
      const already = connected()
      if (already !== null) return already
      const email = isObject(input) && typeof input.email === 'string' ? input.email.trim() : ''
      if (email.length > 254 || EMAIL.test(email) !== true) return { ok: false, error: 'bad_email' }
      const lang = typeof input.lang === 'string' && LANG.test(input.lang) ? input.lang : null
      pending = null
      const res = await auth('email-otp/send-verification-otp', { method: 'POST', body: { email, type: 'sign-in' }, wantHeaders: ['retry-after'], ...(lang === null ? {} : { headers: { 'accept-language': lang } }) })
      return res.status === 200 ? { ok: true, resend_after: RESEND_AFTER_S } : refused(res)
    },

    async verify (input) {
      const already = connected()
      if (already !== null) return already
      const email = isObject(input) && typeof input.email === 'string' ? input.email.trim() : ''
      const code = isObject(input) && typeof input.code === 'string' ? input.code.replace(/\D/gu, '') : ''
      if (email.length > 254 || EMAIL.test(email) !== true) return { ok: false, error: 'bad_email' }
      if (code.length !== CODE_LENGTH) return { ok: false, error: 'wrong_code' }
      // `accept_terms` only for the person who accepted: the server reads it when it is about to make an account.
      const accept = input.accept_terms === true
      return once('code:' + email + ':' + code + ':' + accept, async () => {
        pending = null
        const res = await auth('sign-in/email-otp', { method: 'POST', body: { email, otp: code, ...(accept ? { accept_terms: true } : {}) }, wantHeaders: ['set-auth-token', 'retry-after', 'set-cookie'] })
        if (res.status !== 200) return refused(res)
        if (isObject(res.body) && res.body.twoFactorRedirect === true) {
          const challenge = challengeOf(res.cookies)
          if (challenge === null) return { ok: false, error: 'second_factor_unavailable' }
          pending = { challenge, at: now() }
          return { ok: true, connected: false, step: 'second_factor' }
        }
        return withSession(res, isNew(res))
      })
    },

    async secondFactor (input) {
      const already = connected()
      if (already !== null) return already
      if (pending === null || now() - pending.at > CHALLENGE_TTL_MS) { pending = null; return { ok: false, error: 'start_again' } }
      const backup = isObject(input) && input.backup === true
      const typed = isObject(input) && typeof input.code === 'string' ? input.code.trim() : ''
      // The app's 6 digits, or a backup code as it was shown (`xxxxx-xxxxx`, case kept).
      const code = backup ? typed : typed.replace(/\D/gu, '')
      if (backup ? (code.length < 8 || code.length > 32) : code.length !== CODE_LENGTH) return { ok: false, error: 'wrong_code' }
      const { challenge } = pending
      return once('second:' + code, async () => {
        const res = await auth('two-factor/' + (backup ? 'verify-backup-code' : 'verify-totp'), { method: 'POST', body: { code }, headers: { 'x-kybernos-two-factor': challenge }, wantHeaders: ['set-auth-token', 'retry-after'] })
        if (res.status !== 200) {
          const why = refused(res)
          if (why.error === 'start_again') pending = null
          return why
        }
        return withSession(res, false)
      })
    },

    cancel () {
      pending = null
      return { ok: true }
    },
  }
}
