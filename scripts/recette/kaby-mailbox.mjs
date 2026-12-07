#!/usr/bin/env node
// The recette's mailbox: reads the mail that reached one TEST address of kaby.app, so that a recette never asks anybody for a code (owner's rule, 2026-12-07).
//
// How: the dev server's machine holds INBOUND_READ_KEY (Resend's receiving API). This script sends a small reader to that machine through
// `fly ssh console` and runs it there, so the key never leaves the machine and is never printed. Promoted from the free-trial thread's
// scratchpad reader (readcode.mjs, 2026-12-07).
//
//   node scripts/recette/kaby-mailbox.mjs code essai-xyz@kaby.app [--since 2026-12-07T19:00:00Z] [--wait 90]
//       prints {"code":"123456","subject":…,"at":…} or exits 1 when no code came within --wait seconds
//   node scripts/recette/kaby-mailbox.mjs read essai-xyz@kaby.app [--since …] [--limit 5]
//       prints a JSON list, newest first: subject, from, to, at, language guess, links (host + path), the text (cut at 6,000 characters),
//       html present or not, and the authentication Resend saw (SPF, DKIM, DMARC) when it says so
//   node scripts/recette/kaby-mailbox.mjs ping
//       checks that the reader runs on the machine and the key answers (prints the status only)
//
// Refusals (exit 2): an address that is not <local>@kaby.app, an app that is not the dev server. Production is not reachable from here:
// a production pass needs the owner's go and its own reader.
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export const DEV_APP = 'kybernos-dev-server'
export const ALLOWED_APPS = new Set([DEV_APP])
const ADDRESS = /^[a-z0-9][a-z0-9._+-]{0,63}@kaby\.app$/

/** A test address of kaby.app, lowercased, or null. The pattern also keeps the address safe inside the remote shell line. */
export function checkAddress (raw) {
  const a = String(raw ?? '').trim().toLowerCase()
  return ADDRESS.test(a) ? a : null
}

/** The reader that runs ON the machine. Plain JavaScript, no dependency; it prints one JSON line. */
export const REMOTE_READER = String.raw`
const [mode, to, since, limitRaw] = process.argv.slice(2)
const key = process.env.INBOUND_READ_KEY
const out = (o) => { console.log('KMB ' + JSON.stringify(o)); process.exit(0) }
if (!key) out({ error: 'no_read_key' })
const h = { authorization: 'Bearer ' + key, accept: 'application/json' }
const r = await fetch('https://api.resend.com/emails/receiving?limit=100', { headers: h })
if (mode === 'ping') out({ status: r.status })
if (!r.ok) out({ error: 'list_failed', status: r.status })
const j = await r.json().catch(() => ({}))
const list = (Array.isArray(j.data) ? j.data : [])
  .filter((m) => JSON.stringify(m.to ?? '').toLowerCase().includes(to))
  .filter((m) => !since || !m.created_at || Date.parse(m.created_at) >= Date.parse(since))
  .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
const limit = Math.max(1, Math.min(20, Number(limitRaw) || 5))
const verdict = (v) => (v && typeof v === 'object' ? String(v.result ?? v.status ?? JSON.stringify(v)) : String(v ?? 'unknown'))
const mails = []
for (const m of list.slice(0, mode === 'code' ? 1 : limit)) {
  const d = await (await fetch('https://api.resend.com/emails/receiving/' + encodeURIComponent(m.id), { headers: h })).json().catch(() => ({}))
  const text = String(d.text ?? '')
  const html = String(d.html ?? '')
  const body = text || html.replace(/<[^>]+>/g, ' ')
  const links = [...new Set((text + ' ' + html).match(/https?:\/\/[^\s"'<>)]+/g) ?? [])].slice(0, 30).map((u) => {
    try { const x = new URL(u); return x.host + x.pathname } catch { return '' }
  }).filter(Boolean)
  const fr = (body.match(/\b(votre|vous|code|valable|expire|bonjour|merci)\b/gi) ?? []).length
  const en = (body.match(/\b(your|you|valid|expires|hello|thanks|the)\b/gi) ?? []).length
  const a = d.authentication ?? null
  mails.push({
    at: m.created_at ?? d.created_at ?? null,
    from: String(d.from ?? m.from ?? '').slice(0, 200),
    to: d.to ?? m.to ?? null,
    subject: String(d.subject ?? m.subject ?? '').slice(0, 300),
    code: (body.match(/\b\d{6}\b/) ?? [null])[0],
    language: fr > en ? 'fr' : en > fr ? 'en' : 'unknown',
    links,
    html: html.length > 0,
    text: body.slice(0, 6000),
    cut: body.length > 6000,
    authentication: a ? { spf: verdict(a.spf), dkim: verdict(a.dkim), dmarc: verdict(a.dmarc) } : null,
  })
}
out({ count: list.length, mails })
`

function argValue (argv, name) {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : undefined
}

/** Runs the reader on the machine; returns its parsed answer. */
export function runRemote ({ app = DEV_APP, mode, to = '-', since = '', limit = 5, exec = execFileSync }) {
  if (!ALLOWED_APPS.has(app)) throw Object.assign(new Error('refused: only the dev server (' + DEV_APP + ') is reachable from here'), { refusal: true })
  if (mode !== 'ping' && checkAddress(to) === null) throw Object.assign(new Error('refused: a test address <name>@kaby.app is required'), { refusal: true })
  if (since && Number.isNaN(Date.parse(since))) throw Object.assign(new Error('refused: --since must be an ISO date'), { refusal: true })
  const b64 = Buffer.from(REMOTE_READER).toString('base64')
  const sinceArg = since ? `'${new Date(since).toISOString()}'` : "''"
  const line = `sh -c 'echo ${b64} | base64 -d > /tmp/kmb.mjs && node /tmp/kmb.mjs ${mode} ${mode === 'ping' ? '-' : checkAddress(to)} ${sinceArg} ${Number(limit) || 5}; rm -f /tmp/kmb.mjs'`
  const out = exec('fly', ['ssh', 'console', '-a', app, '-C', line], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 90_000 })
  const hit = String(out).split('\n').find((l) => l.startsWith('KMB '))
  if (!hit) throw new Error('the reader printed nothing on the machine')
  return JSON.parse(hit.slice(4))
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Waits for a code mailed to `to` after `since`. Returns { code, subject, at } or null. */
export async function waitForCode ({ to, since = '', waitSeconds = 90, app = DEV_APP, exec } = {}) {
  const until = Date.now() + waitSeconds * 1000
  for (;;) {
    const got = runRemote({ app, mode: 'code', to, since, exec })
    const m = got.mails?.[0]
    if (m && m.code) return { code: m.code, subject: m.subject, at: m.at }
    if (Date.now() + 6000 > until) return null
    await sleep(6000)
  }
}

async function main () {
  const argv = process.argv.slice(2)
  const [mode, to] = argv
  const app = argValue(argv, '--app') ?? DEV_APP
  const since = argValue(argv, '--since') ?? ''
  try {
    if (mode === 'ping') {
      console.log(JSON.stringify(runRemote({ app, mode: 'ping' })))
    } else if (mode === 'code') {
      if (checkAddress(to) === null) throw Object.assign(new Error('refused: a test address <name>@kaby.app is required'), { refusal: true })
      const got = await waitForCode({ to, since, app, waitSeconds: Number(argValue(argv, '--wait') ?? 90) })
      if (got === null) { console.error('no code arrived'); process.exit(1) }
      console.log(JSON.stringify(got))
    } else if (mode === 'read') {
      console.log(JSON.stringify(runRemote({ app, mode: 'read', to, since, limit: argValue(argv, '--limit') ?? 5 }), null, 2))
    } else {
      console.error('usage: kaby-mailbox.mjs code|read <name>@kaby.app [--since ISO] [--wait s] [--limit n] | ping')
      process.exit(2)
    }
  } catch (e) {
    console.error(String(e.message ?? e))
    process.exit(e.refusal ? 2 : 1)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main()
