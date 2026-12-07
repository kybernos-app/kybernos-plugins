#!/usr/bin/env node
// Makes a test account on the DEV server by e-mail code, with no human in the loop: an address essai-<date>-<case>@kaby.app, the code read by
// kaby-mailbox.mjs on the dev machine, then the sign-in. Promoted from the free-trial thread's trial-live.mjs (2026-12-07).
//
//   node scripts/recette/flydev-account.mjs signup [--case A1] [--lang fr]
//       prints {"email","workspace","welcome","seconds","state"}; the session token goes to a 0600 file under the evidence folder (the
//       printed "state" path), never to the screen
//
// Only the dev server. Every address carries the campaign tag (recette-…) in its name so the final clean-up finds it.
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { waitForCode } from './kaby-mailbox.mjs'

export const DEV_API = 'https://kybernos-dev-server.fly.dev'
export const EVIDENCE = process.env.RECETTE_EVIDENCE ?? join(homedir(), 'kybernos-archive', 'recette-2026-12')

/** essai-<yyyymmdd-hhmm>-<case>-<4 random>@kaby.app, lowercased, safe for kaby-mailbox. */
export function testAddress (caseId = 'x', now = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  const stamp = `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}-${p(now.getUTCHours())}${p(now.getUTCMinutes())}`
  const c = String(caseId).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'x'
  return `essai-${stamp}-${c}-${Math.random().toString(36).slice(2, 6)}@kaby.app`
}

export async function call (method, path, { body, token, lang } = {}) {
  const res = await fetch(DEV_API + path, {
    method,
    headers: {
      origin: DEV_API,
      ...(lang ? { 'accept-language': lang } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch {}
  return { status: res.status, json, headers: res.headers }
}

export async function signUp ({ caseId = 'x', lang } = {}) {
  const email = testAddress(caseId)
  const started = Date.now()
  const since = new Date(started - 5000).toISOString()
  const sent = await call('POST', '/api/auth/email-otp/send-verification-otp', { body: { email, type: 'sign-in' }, lang })
  if (sent.status >= 300) throw new Error(`the code was not sent (${sent.status})`)
  const got = await waitForCode({ to: email, since, waitSeconds: 120 })
  if (got === null) throw new Error('no code arrived within 120 s')
  const signed = await call('POST', '/api/auth/sign-in/email-otp', { body: { email, otp: got.code, accept_terms: true }, lang })
  const token = signed.headers.get('set-auth-token')
  if (!token) throw new Error(`no session after the code (${signed.status})`)
  const me = await call('GET', '/v1/workspaces', { token })
  const ws = me.json?.workspaces?.[0]?.id ?? null
  const budgets = ws ? await call('GET', `/v1/workspaces/${ws}/billing/budgets`, { token }) : { json: null }
  return { email, token, workspace: ws, welcome: budgets.json?.welcome ?? null, seconds: Math.round((Date.now() - started) / 1000), mailSubject: got.subject }
}

/** Keeps the session where only this user can read it; returns the path. */
export function saveState (account) {
  const dir = join(EVIDENCE, 'accounts')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, account.email.replace(/@.*/, '') + '.json')
  writeFileSync(file, JSON.stringify(account), { mode: 0o600 })
  return file
}

async function main () {
  const argv = process.argv.slice(2)
  const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined }
  if (argv[0] !== 'signup') { console.error('usage: flydev-account.mjs signup [--case <id>] [--lang fr|en]'); process.exit(2) }
  try {
    const a = await signUp({ caseId: opt('--case') ?? 'x', lang: opt('--lang') })
    const state = saveState(a)
    const { token, ...shown } = a
    console.log(JSON.stringify({ ...shown, state }))
  } catch (e) {
    console.error(String(e.message ?? e))
    process.exit(1)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main()
