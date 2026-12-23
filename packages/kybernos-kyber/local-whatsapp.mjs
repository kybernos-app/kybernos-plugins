// The person's own WhatsApp, answered by THIS computer's Kaby: no account, no Kybernos server.
//
// Linking it, in order:
//   1. install   WhatsApp's client (Baileys, unofficial) is not shipped with Kybernos: it is installed on this computer the first time, from npm, at the exact versions of
//                wa-runtime/package-lock.json (`npm ci --ignore-scripts`: no install script of any package runs).
//   2. qr        the child (wa-child.mjs) opens WhatsApp Web and gives a code; the person scans it from WhatsApp › Linked devices, on the phone that has the number to link.
//   3. owner     the page shows a 6-digit code; the person sends it to that number from their usual number. That chat becomes the owner, and the only one ever answered:
//                a contact who writes to the linked number gets no answer at all (it is a person's number, not a bot's).
//   4. ready     each message of the owner is a turn of one local conversation under « ask first » (local-turns.mjs).
// It works while this computer is on and Kybernos open. WhatsApp can ban a number linked this way: the page says to use a second number.
//
// The child is a separate process, so that WhatsApp's client never runs inside DSH and a crash of it never stops Kybernos. Everything is injectable for the tests.
import { spawn as nodeSpawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { encodeQr } from './qr.mjs'
import { compose, createLog, onKabyReaction, withQuote } from './local-react.mjs'
import { conversationOf, runTurn } from './local-turns.mjs'
import { DEFAULT_AGENT, agentOf } from './local-agents.mjs'
import { say } from './local-words.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
/** WhatsApp says nothing of the sender's language: the bot speaks the computer's. */
const LANG = (() => { try { return Intl.DateTimeFormat().resolvedOptions().locale } catch (e) { return 'en' } })()
export const TEXT_MAX = 8000
const INSTALL_MAX_MS = 5 * 60 * 1000

/** npm beside the node that runs DSH (a Kybernos started from its app icon has a short PATH), else the one on the PATH. */
export const npmBin = (execPath = process.execPath) => { const beside = join(dirname(execPath), 'npm'); return existsSync(beside) ? beside : 'npm' }

/** Installs the runtime with `npm ci` at the pinned versions. Resolves `{ ok }` or `{ ok: false, error }`. */
export function installRuntime ({ dir, spawn = nodeSpawn, npm = npmBin(), source = join(HERE, 'wa-runtime') }) {
  return new Promise((resolve) => {
    try {
      mkdirSync(dir, { recursive: true, mode: 0o700 })
      copyFileSync(join(source, 'package.json'), join(dir, 'package.json'))
      copyFileSync(join(source, 'package-lock.json'), join(dir, 'package-lock.json'))
    } catch (e) { resolve({ ok: false, error: 'install_folder' }); return }
    let child = null
    try { child = spawn(npm, ['ci', '--ignore-scripts', '--omit=dev', '--no-audit', '--no-fund'], { cwd: dir, stdio: 'ignore' }) } catch (e) { resolve({ ok: false, error: 'npm_missing' }); return }
    const timer = setTimeout(() => { try { child.kill('SIGTERM') } catch (e) { /* gone */ } }, INSTALL_MAX_MS)
    child.on('error', () => { clearTimeout(timer); resolve({ ok: false, error: 'npm_missing' }) })
    child.on('exit', (code) => { clearTimeout(timer); resolve(code === 0 ? { ok: true } : { ok: false, error: 'install_failed' }) })
  })
}

/** Whether the runtime is there (installed by an earlier link). */
export const runtimeReady = (dir) => existsSync(join(dir, 'node_modules', '@whiskeysockets', 'baileys', 'lib', 'index.js'))

/**
 * `status()` for the page: `{ state, error, qr, code, me }` where state is `off` | `installing` | `starting` | `qr` | `waiting_owner` | `ready` | `error`.
 * `error`: `npm_missing`, `install_failed`, `install_folder`, `runtime_missing`, `logged_out`, `open_failed`, `stopped`.
 * `muted()` true: Kaby's messages are paused here (Kybernos Connect): nothing is sent, typed or reacted, and nothing read becomes a turn; the link stays.
 */
export function createWhatsApp ({ store, facade, spawn = nodeSpawn, install = installRuntime, sleep = (ms) => new Promise((resolve) => { const t = setTimeout(resolve, ms); if (typeof t?.unref === 'function') t.unref() }), now = Date.now, log = () => {}, onTurn = () => {}, muted = () => false, agent = () => agentOf(DEFAULT_AGENT), pollMs = 1000, quietMs = 1500, newCode = () => String(randomInt(0, 1000000)).padStart(6, '0') }) {
  let child = null
  let phase = 'off'
  let error = ''
  let qr = null
  let busy = Promise.resolve()
  let restarts = 0
  const quiet = () => { try { return muted() === true } catch (e) { return false } }

  const tellChild = (m) => { try { if (child !== null && child.connected) child.send(m) } catch (e) { /* the child is gone */ } }
  // What was said in the owner's chat lately, in memory only (local-react.mjs): a reaction names a message by its id, a reply of Kaby points at one of the person's.
  const said = createLog()
  const send = async (to, text, opts) => {
    if (quiet()) return
    const target = opts !== undefined && opts !== null && typeof opts.quote === 'string' && opts.quote !== '' ? said.find(opts.quote) : null
    tellChild(target === null ? { t: 'send', to, text } : { t: 'send', to, text, replyTo: target })
  }
  const isOwner = (m) => {
    const s = store.read()
    return s.owner !== null && (m.chat === s.owner.chat || m.chat === s.owner.alt || (m.alt !== null && (m.alt === s.owner.chat || m.alt === s.owner.alt)))
  }
  const turn = (chat, text) => runTurn({ facade, agent: agent(), session: conversationOf(store), send: (t, o) => send(chat, t, o), typing: async () => { if (!quiet()) tellChild({ t: 'typing', to: chat }) }, say: (k, v) => say(k, LANG, v), text: text.slice(0, TEXT_MAX), app: 'WhatsApp', sleep, now, pollMs, quietMs })
  /** Kaby reacted (the `react` tool) in this number's conversation: the same emoji under the person's message. */
  const kabyReacts = async (e) => {
    const s = store.read()
    const target = said.find(e.quote)
    if (s.owner === null || target === null || quiet()) return
    tellChild({ t: 'react', to: s.owner.chat, id: target, emoji: e.emoji })
  }
  let unlisten = () => {}
  /** A reaction of the owner under one of Kaby's messages: one emoji becomes a turn, read as their answer to that message. Taking a reaction back says nothing. */
  const handleReaction = async (m) => {
    if (quiet()) return
    if (m.fromMe === true || m.emoji === '' || !isOwner(m)) return
    try { onTurn() } catch (e) { /* a count is never worth a lost answer */ }
    await turn(m.chat, compose({ emoji: m.emoji, excerptText: said.text(m.target), messageId: m.target }))
  }

  /** One text that came in. Only the owner is answered; before there is one, only the right code is. Anybody else gets nothing. */
  const handle = async (m) => {
    if (m.fromMe === true) return
    const s = store.read()
    if (s.owner === null) {
      if (s.code !== null && m.text.trim() === s.code) {
        store.patch({ owner: { chat: m.chat, alt: m.alt }, code: null })
        phase = 'ready'
        await send(m.chat, say('waClaimed', LANG, { name: agent().name }))
      }
      return
    }
    if (!isOwner(m) || quiet()) return
    const text = m.text.trim()
    if (/^\/new\b/i.test(text)) { store.patch({ session: null }); await send(m.chat, say('fresh', LANG)); return }
    try { onTurn() } catch (e) { /* a count is never worth a lost answer */ }
    said.add('in', m.id, text)
    await turn(m.chat, withQuote(text, typeof m.quoted === 'string' ? m.quoted : ''))
  }

  const startChild = () => {
    phase = 'starting'
    error = ''
    try {
      child = spawn(process.execPath, [join(HERE, 'wa-child.mjs'), store.runtimeDir(), store.authDir()], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] })
    } catch (e) { phase = 'error'; error = 'open_failed'; child = null; return }
    const me = child
    me.on('message', (m) => {
      if (m === null || typeof m !== 'object') return
      if (m.t === 'qr' && typeof m.qr === 'string') { try { qr = encodeQr(m.qr, { ecc: 'L' }) } catch (e) { qr = null } phase = 'qr'; return }
      if (m.t === 'open') {
        qr = null
        restarts = 0
        const s = store.read()
        if (typeof m.me === 'string' && m.me !== '') store.patch({ me: m.me })
        if (s.owner === null && s.code === null) store.patch({ code: newCode() })
        phase = store.read().owner === null ? 'waiting_owner' : 'ready'
        return
      }
      if (m.t === 'close' && m.loggedOut === true) { phase = 'error'; error = 'logged_out'; return }
      if (m.t === 'fatal') { phase = 'error'; error = typeof m.code === 'string' ? m.code : 'open_failed'; return }
      // One message at a time, in the order they came.
      if (m.t === 'text' && typeof m.text === 'string' && typeof m.chat === 'string') busy = busy.then(() => handle(m)).catch((e) => log('a WhatsApp message could not be handled: ' + String(e?.message ?? e).slice(0, 160)))
      if (m.t === 'reaction' && typeof m.emoji === 'string' && typeof m.chat === 'string' && typeof m.target === 'string') busy = busy.then(() => handleReaction(m)).catch((e) => log('a WhatsApp reaction could not be handled: ' + String(e?.message ?? e).slice(0, 160)))
      if (m.t === 'sent' && typeof m.id === 'string' && typeof m.text === 'string') said.add('out', m.id, m.text)
    })
    me.on('exit', (code) => {
      if (child !== me) return
      child = null
      if (code === 3) { // logged out from the phone: the link is gone, its keys are useless.
        phase = 'error'
        error = 'logged_out'
        try { rmSync(store.authDir(), { recursive: true, force: true }) } catch (e) { /* kept */ }
        store.patch({ on: false, me: null, owner: null, code: null })
        return
      }
      if (phase === 'off' || !store.read().on) return
      // A crash: started again a few times, a little later each time, then left as an error the page shows.
      restarts += 1
      if (restarts > 5) { phase = 'error'; error = error || 'stopped'; return }
      setTimeout(() => { if (child === null && store.read().on) startChild() }, Math.min(2000 * 2 ** restarts, 60000)).unref?.()
    })
  }

  return {
    /** Installs what is missing, then links: called by the page's « on », and at DSH's start when it was on. */
    async start () {
      if (child !== null || phase === 'installing') return
      store.patch({ on: true })
      if (!runtimeReady(store.runtimeDir())) {
        phase = 'installing'
        error = ''
        const r = await install({ dir: store.runtimeDir(), spawn })
        if (!r.ok) { phase = 'error'; error = r.error; return }
      }
      if (store.read().on) { unlisten(); unlisten = onKabyReaction(() => store.read().session, kabyReacts); startChild() }
    },
    /** Stops reading WhatsApp; the link stays (it comes back at the next start). */
    async stop () {
      phase = 'off'
      unlisten()
      unlisten = () => {}
      const c = child
      child = null
      if (c !== null) { try { c.disconnect() } catch (e) { /* gone */ } try { c.kill('SIGTERM') } catch (e) { /* gone */ } }
    },
    /** Unlinks: the device is logged out on WhatsApp's side, its keys erased here, nothing of it kept. */
    async forget () {
      tellChild({ t: 'logout' })
      await sleep(1500)
      await this.stop()
      try { rmSync(store.authDir(), { recursive: true, force: true }) } catch (e) { /* kept */ }
      store.clear()
      error = ''
      qr = null
    },
    status () {
      const s = store.read()
      const state = !s.on && phase !== 'error' ? 'off' : phase
      return { state, error, qr: state === 'qr' ? qr : null, code: state === 'waiting_owner' ? s.code : null, me: s.me === null ? null : '+' + s.me.split('@')[0].split(':')[0] }
    },
  }
}
