// Who may still use this computer, asked again while they use it.
//
// A ticket is checked once, at « Open ». The session it gives lasts for days, so a person removed from the team kept the computer
// (acceptance pass of 2026-12-22, SEC-15). The gate now asks the platform again, with the computer's own token, at most once a
// minute per person who is actually there; an answer is kept for that minute so that no page waits for it.
const FRESH_MS = 30000
const STALE_MS = 60000
// A platform that cannot be reached does not throw out someone it said yes to a moment ago.
const GRACE_MS = 15 * 60000
const MAX_PEOPLE = 1000

/** @param {{ url: string, token: string }} service @param {{ now: () => number, log: (line: string) => void, strict?: boolean }} deps */
export function createPeople (service, { now, log, strict = false }) {
  const checkUrl = new URL('/v1/computer/people/check', service.url).toString()
  const known = new Map()
  const asking = new Map()

  async function ask (person, fresh = false) {
    const before = known.get(person)
    let allowed = null
    try {
      const r = await fetch(checkUrl, {
        method: 'POST',
        ...(strict ? { redirect: 'error' } : {}),
        headers: { authorization: `Bearer ${service.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ person }),
        signal: AbortSignal.timeout(8000)
      })
      const body = await r.json().catch(() => null)
      if (r.status === 200 && typeof body?.allowed === 'boolean') allowed = body.allowed
    } catch (e) { /* unreachable: judged below */ }
    // Independent checks must not overwrite a newer cache entry when replies race.
    if (fresh) return allowed === true
    const t = now()
    if (allowed === null) {
      allowed = !strict && before?.allowed === true && t - before.saidAt <= GRACE_MS
      known.set(person, { allowed, saidAt: before?.saidAt ?? 0, at: allowed ? t : 0 })
      log('[gate] the platform did not say who may use this computer')
    } else {
      if (!allowed && before?.allowed !== false) log('[gate] a person may no longer use this computer')
      known.set(person, { allowed, saidAt: t, at: t })
    }
    while (known.size > MAX_PEOPLE) known.delete(known.keys().next().value)
    return allowed
  }
  const askOnce = (person) => {
    if (!asking.has(person)) asking.set(person, ask(person).finally(() => asking.delete(person)))
    return asking.get(person)
  }

  return {
    /** The platform just redeemed this person's ticket. */
    welcome: (person) => { known.set(person, { allowed: true, saidAt: now(), at: now() }) },
    async allowed (person, fresh = false) {
      if (fresh) return ask(person, true)
      const k = known.get(person)
      const age = k === undefined ? Infinity : now() - k.at
      if (age <= FRESH_MS) return k.allowed
      // An old yes serves this request while the next answer is fetched; an old no is asked again before anything is refused.
      if (!strict && age <= STALE_MS && k.allowed) { askOnce(person); return true }
      return askOnce(person)
    }
  }
}
