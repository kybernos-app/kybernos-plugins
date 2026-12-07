// The person's own WhatsApp on this computer: a child process of DSH, so that WhatsApp's client can never take Kybernos down with it.
//
//   node wa-child.mjs <runtime folder> <auth folder>
//
// Baileys (an unofficial WhatsApp Web client) is NOT shipped with Kybernos: it is installed on this computer, in <runtime folder>, when the person links WhatsApp
// (local-whatsapp.mjs). This file only talks to it. The link is that of a « linked device », like WhatsApp Web: its keys stay in <auth folder> (0700).
//
// Messages with the parent (IPC), never logged with their content:
//   to the parent    { t: 'qr', qr } | { t: 'open', me } | { t: 'close', loggedOut, code } | { t: 'text', id, chat, alt, text, fromMe } | { t: 'fatal', code }
//   from the parent  { t: 'send', to, text } | { t: 'typing', to } | { t: 'logout' }
import { chmodSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mapReaction, mapText } from './wa-map.mjs'

const [runtime, authDir] = process.argv.slice(2)
const tell = (m) => { try { if (typeof process.send === 'function') process.send(m) } catch (e) { /* the parent is gone */ } }
const silent = { level: 'silent', trace () {}, debug () {}, info () {}, warn () {}, error () {}, fatal () {}, child () { return silent } }

let B = null
try {
  B = await import(pathToFileURL(join(runtime, 'node_modules', '@whiskeysockets', 'baileys', 'lib', 'index.js')).href)
} catch (e) {
  tell({ t: 'fatal', code: 'runtime_missing' })
  process.exit(2)
}
const makeSocket = typeof B.makeWASocket === 'function' ? B.makeWASocket : B.default
mkdirSync(authDir, { recursive: true, mode: 0o700 })
try { chmodSync(authDir, 0o700) } catch (e) { /* not fatal */ }

let sock = null
// The person's last messages, in memory only: a reply or a reaction of Kaby points at one of them (WhatsApp needs the message itself, not only its id).
const recent = new Map()
const keep = (m) => { recent.set(m.key.id, m); if (recent.size > 40) recent.delete(recent.keys().next().value) }
let stopping = false
let retry = 2000

async function open () {
  const { state, saveCreds } = await B.useMultiFileAuthState(authDir)
  // WhatsApp refuses (405) a client that says an old WhatsApp Web version: ask for the current one, keep the library's own when that cannot be read.
  let version
  try { const v = await B.fetchLatestWaWebVersion?.({}) ?? await B.fetchLatestBaileysVersion(); if (Array.isArray(v?.version)) version = v.version } catch (e) { version = undefined }
  sock = makeSocket({
    ...(version !== undefined ? { version } : {}),
    auth: { creds: state.creds, keys: B.makeCacheableSignalKeyStore(state.keys, silent) },
    logger: silent,
    browser: B.Browsers.ubuntu('Kybernos'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
  })
  sock.ev.on('creds.update', saveCreds)
  sock.ev.on('connection.update', (u) => {
    if (typeof u.qr === 'string' && u.qr !== '') tell({ t: 'qr', qr: u.qr })
    if (u.connection === 'open') {
      retry = 2000
      const me = typeof sock?.user?.id === 'string' ? B.jidNormalizedUser(sock.user.id) : ''
      tell({ t: 'open', me })
    }
    if (u.connection === 'close') {
      const code = u.lastDisconnect?.error?.output?.statusCode ?? 0
      const loggedOut = code === B.DisconnectReason.loggedOut
      tell({ t: 'close', loggedOut, code })
      if (stopping || loggedOut) { process.exit(loggedOut ? 3 : 0); return }
      // Anything else (a restart WhatsApp asks for after the scan, a network cut): open again, a little later each time.
      setTimeout(() => { open().catch(() => { tell({ t: 'fatal', code: 'open_failed' }); process.exit(1) }) }, code === B.DisconnectReason.restartRequired ? 0 : retry)
      retry = Math.min(retry * 2, 60000)
    }
  })
  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return
    for (const m of Array.isArray(messages) ? messages : []) {
      const kept = mapText(m, B.normalizeMessageContent)
      if (kept !== null) { keep(m); tell({ t: 'text', ...kept }); continue }
      const reaction = mapReaction(m, B.normalizeMessageContent)
      if (reaction !== null) tell({ t: 'reaction', ...reaction })
    }
  })
}

process.on('message', async (m) => {
  if (m === null || typeof m !== 'object' || sock === null) return
  try {
    if (m.t === 'send' && typeof m.to === 'string' && typeof m.text === 'string') {
      const quoted = typeof m.replyTo === 'string' ? recent.get(m.replyTo) : undefined
      const sent = await sock.sendMessage(m.to, { text: m.text }, quoted !== undefined ? { quoted } : undefined)
      if (typeof sent?.key?.id === 'string') tell({ t: 'sent', id: sent.key.id, text: m.text })
    } else if (m.t === 'react' && typeof m.to === 'string' && typeof m.id === 'string' && typeof m.emoji === 'string' && recent.has(m.id)) {
      await sock.sendMessage(m.to, { react: { text: m.emoji, key: recent.get(m.id).key } })
    }
    if (m.t === 'typing' && typeof m.to === 'string') await sock.sendPresenceUpdate('composing', m.to)
    else if (m.t === 'logout') { stopping = true; await sock.logout() }
  } catch (e) { /* a refused send is not fatal; the parent does not wait for it */ }
})
process.on('disconnect', () => { stopping = true; try { sock?.end?.(undefined) } catch (e) { /* closing */ } process.exit(0) })

open().catch(() => { tell({ t: 'fatal', code: 'open_failed' }); process.exit(1) })
