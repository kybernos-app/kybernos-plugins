// The applications installed on a cloud computer, opened from the person's browser.
//
// An application that listens on port 8080 to 8089 of the machine answers at `https://<computer>-<port>.<domain>`: an address of its own, never a path of the computer's, so that its
// scripts are another origin than Kaby's. Nobody reaches it without being signed in to the computer: the computer's address hands a browser that is signed in a pass for one port, good for
// a minute, and the application's address changes it for a session of its own (`__Host-`, under a key of that port: it opens neither the computer nor another application).
import { createHmac } from 'node:crypto'
import { signSession, verifySession } from './session.mjs'

const APP_HOST = /^([a-z0-9][a-z0-9-]{0,56})-(808[0-9])(\..+)$/u
const PASS_MS = 60000

/** @param {string} publicHost the computer's own address; `host` is what the browser asked for. */
export function appOf (publicHost, host) {
  const m = APP_HOST.exec(String(host).toLowerCase())
  return m !== null && `${m[1]}${m[3]}` === publicHost ? Number(m[2]) : null
}
export const appHost = (publicHost, port) => publicHost.replace('.', `-${port}.`)
export const appPort = (text) => (/^808[0-9]$/u.test(text) ? Number(text) : null)

const keyOf = (secret, what, port) => createHmac('sha256', secret).update(`kybernos-app|${what}|${port}`).digest()
export const appSecret = (secret, port) => keyOf(secret, 'session', port)
/** A pass carries who it is for and the session it came from: the application's own session ends with it. */
export const makePass = (secret, port, now, session) => signSession(keyOf(secret, 'pass', port), { now, ttlMs: PASS_MS, person: session.p, from: session.sid })
export const readPass = (secret, port, pass, now) => verifySession(keyOf(secret, 'pass', port), pass, now)
