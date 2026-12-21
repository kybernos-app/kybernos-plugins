// kybernos-call: the bot that joins a meeting (lot 8, design 4, option B), on this computer's own browser.
//
// A participant named « Kaby – notes » joins the meeting from a Chrome that nobody sees, with its microphone and camera off, and
// listens to what the meeting plays to it: every audio track the meeting sends is mixed in the page, cut on pauses like the Mac
// listener does, and left as WAV pieces in the same folder, with the same status.json. The host (meeting.mjs) transcribes them
// exactly like the Mac's pieces, so the transcript, the private questions and the summary are the same. The bot never speaks,
// never writes in the meeting's chat, and leaves when told (the stop file), when the host is gone (the alive file), or when the
// meeting ends.
//
//   node meeting-bot.mjs --url <meeting address> --out <dir> [--name "Kaby – notes"] [--chrome <path>] [--headful]
//
// The same program runs on the Kybernos cloud computer (a Chromium there): only `--chrome` changes. No dependency: Chrome is driven
// over its DevTools socket with the WebSocket Node already has.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const BOT_NAME = 'Kaby – notes'
const MAC_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const LINUX_CHROMES = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/opt/pw-browsers/chromium']

/** Which meeting a link is: 'meet', 'teams', 'zoom', or 'other' (joined as a plain page: audio still captured if it plays). */
export const platformOf = (url) => {
  try {
    const u = new URL(url)
    // http only for a page of this computer (the tests' stand-in meeting)
    if (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) return 'other'
    if (u.protocol !== 'https:') return null
    if (u.hostname === 'meet.google.com') return 'meet'
    if (/(^|\.)teams\.(microsoft|live)\.com$/.test(u.hostname)) return 'teams'
    if (/(^|\.)zoom\.us$/.test(u.hostname)) return 'zoom'
    return 'other'
  } catch (e) { return null }
}

/** Zoom's « join from your browser » address for a meeting link (/j/<id>?pwd=… → /wc/join/<id>?pwd=…). */
export const zoomWebUrl = (url) => {
  try {
    const u = new URL(url)
    const m = /\/(?:j|s|wc\/join)\/(\d{9,12})/.exec(u.pathname)
    if (m === null) return url
    const pwd = u.searchParams.get('pwd')
    return 'https://' + u.hostname + '/wc/join/' + m[1] + (pwd ? '?pwd=' + encodeURIComponent(pwd) : '')
  } catch (e) { return url }
}

// ── the page side: hooks every incoming audio track, mixes them, cuts on pauses and hands each piece to the runner ──
// It runs before the meeting's own scripts (Page.addScriptToEvaluateOnNewDocument). `kbBotPiece(json)` is a DevTools binding.
export const CAPTURE_SCRIPT = `(() => {
  if (window.__kbBot) return
  const S = window.__kbBot = { tracks: new Set(), level: 0, heard: false, pieces: 0, ctx: null, mix: null }
  const RATE = 16000, FRAME = 320, MIN_S = 6, MAX_S = 25
  let rest = [], pre = [], active = false, samples = [], speech = 0, silence = 0, startMs = 0, noise = 0.002, seq = 0
  const flush = () => {
    if (active && speech >= 15) {
      const cut = Math.max(0, silence * FRAME - 15 * FRAME)
      const body = samples.slice(0, samples.length - Math.min(cut, samples.length))
      const pcm = new Int16Array(body.length)
      for (let i = 0; i < body.length; i++) pcm[i] = Math.max(-1, Math.min(1, body[i])) * 32767
      let bin = ''
      const bytes = new Uint8Array(pcm.buffer)
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
      seq += 1
      S.pieces += 1
      try { window.kbBotPiece(JSON.stringify({ seq, at: startMs, pcm: btoa(bin) })) } catch (e) {}
    }
    active = false; samples = []; speech = 0; silence = 0
  }
  const step = (f) => {
    let sum = 0
    for (const v of f) sum += v * v
    const rms = Math.sqrt(sum / f.length)
    S.level = Math.max(rms, S.level * 0.9)
    if (rms < noise) noise = noise * 0.9 + rms * 0.1; else noise = noise * 0.999 + rms * 0.001
    const loud = rms > Math.max(0.006, noise * 3)
    if (loud) S.heard = true
    if (!active) {
      pre.push(f); if (pre.length > 15) pre.shift()
      if (loud) { active = true; samples = [].concat(...pre.map((p) => Array.from(p))); startMs = Date.now() - Math.round(samples.length / RATE * 1000); pre = []; speech = 1; silence = 0 }
      return
    }
    for (const v of f) samples.push(v)
    if (loud) { speech += 1; silence = 0 } else silence += 1
    const dur = samples.length / RATE
    if ((dur >= MIN_S && silence >= 30) || dur >= MAX_S || silence >= 100) flush()
  }
  const start = () => {
    if (S.ctx) return
    const ctx = S.ctx = new AudioContext({ sampleRate: RATE })
    S.mix = ctx.createGain()
    const proc = ctx.createScriptProcessor(4096, 1, 1)
    proc.onaudioprocess = (e) => {
      const x = e.inputBuffer.getChannelData(0)
      for (const v of x) rest.push(v)
      while (rest.length >= FRAME) step(rest.splice(0, FRAME))
    }
    const mute = ctx.createGain(); mute.gain.value = 0
    S.mix.connect(proc); proc.connect(mute); mute.connect(ctx.destination)
  }
  const take = (track) => {
    if (!track || track.kind !== 'audio' || S.tracks.has(track.id)) return
    S.tracks.add(track.id)
    try { start(); S.ctx.createMediaStreamSource(new MediaStream([track])).connect(S.mix); if (S.ctx.state !== 'running') S.ctx.resume() } catch (e) {}
    track.addEventListener('ended', () => S.tracks.delete(track.id))
  }
  const Native = window.RTCPeerConnection
  if (Native) {
    const Hooked = function (...args) {
      const pc = new Native(...args)
      pc.addEventListener('track', (ev) => take(ev.track))
      return pc
    }
    Hooked.prototype = Native.prototype
    Object.setPrototypeOf(Hooked, Native)
    window.RTCPeerConnection = Hooked
  }
  S.flush = flush
})()`

// ── the join steps of each meeting: clicked by their visible words (English and French), never by a class (they change) ──
// Each step is a page expression that returns what it did, or '' when there was nothing to do.
const clickByWords = (words) => `(() => {
  const want = ${JSON.stringify(words)}.map((w) => w.toLowerCase())
  const els = [...document.querySelectorAll('button, [role="button"], a')]
  const hit = els.find((e) => { const t = ((e.innerText || '') + ' ' + (e.getAttribute('aria-label') || '')).trim().toLowerCase(); const r = e.getBoundingClientRect(); return r.width > 0 && want.some((w) => t === w || t.startsWith(w + ' ') || t.endsWith(' ' + w) || t === w + '.') && !e.disabled })
  if (!hit) return ''
  hit.click()
  return 'clicked ' + (hit.innerText || hit.getAttribute('aria-label') || '').trim().slice(0, 40)
})()`
const typeName = (name) => `(() => {
  const input = [...document.querySelectorAll('input[type="text"], input:not([type])')].find((i) => { const r = i.getBoundingClientRect(); const l = ((i.getAttribute('aria-label') || '') + ' ' + (i.placeholder || '')).toLowerCase(); return r.width > 0 && /name|nom/.test(l) })
  if (!input || input.value === ${JSON.stringify(name)}) return ''
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  set.call(input, ${JSON.stringify(name)})
  input.dispatchEvent(new Event('input', { bubbles: true }))
  return 'typed the name'
})()`
const textHas = (words) => `(() => { const t = (document.body ? document.body.innerText : '').toLowerCase(); return ${JSON.stringify(words)}.some((w) => t.includes(w.toLowerCase())) })()`

export const FLOWS = {
  meet: {
    steps: (name) => [
      clickByWords(['Got it', 'OK', 'Dismiss', 'J’ai compris', 'Ok']),
      typeName(name),
      clickByWords(['Turn off microphone', 'Désactiver le micro']),
      clickByWords(['Turn off camera', 'Désactiver la caméra']),
      clickByWords(['Continue without microphone and camera', 'Continuer sans micro ni caméra']),
      clickByWords(['Ask to join', 'Join now', 'Demander à participer', 'Participer']),
    ],
    waiting: textHas(['Asking to be let in', 'Someone will let you in soon', 'Demande de participation', 'va bientôt autoriser']),
    inside: `!![...document.querySelectorAll('button[aria-label]')].find((b) => /leave call|quitter l.appel/i.test(b.getAttribute('aria-label')))`,
    refused: textHas(['You can\'t join this video call', 'Someone in the call denied your request', 'participer à cet appel vidéo', 'demande de participation a été refusée']),
    ended: textHas(['You left the meeting', 'You\'ve been removed from the meeting', 'The call ended', 'quitté la réunion', 'été exclu de la réunion', 'L’appel est terminé']),
    leave: clickByWords(['Leave call', 'Quitter l’appel', 'Quitter l\'appel'])
  },
  teams: {
    steps: (name) => [
      clickByWords(['Continue on this browser', 'Join on the web instead', 'Continuer sur ce navigateur', 'Rejoindre sur le web à la place']),
      clickByWords(['Continue without audio or video', 'Continuer sans audio ni vidéo']),
      typeName(name),
      clickByWords(['Join now', 'Rejoindre maintenant'])
    ],
    waiting: textHas(['Someone in the meeting should let you in soon', 'Quelqu’un dans la réunion devrait bientôt']),
    inside: `!![...document.querySelectorAll('button[aria-label], button[id]')].find((b) => /^(leave|quitter)$/i.test((b.getAttribute('aria-label') || b.innerText || '').trim()) || b.id === 'hangup-button')`,
    refused: textHas(['Sorry, but you were denied access', 'a été refusé']),
    ended: textHas(['You\'ve been removed from this meeting', 'The meeting has ended', 'été supprimé de cette réunion', 'La réunion est terminée']),
    leave: clickByWords(['Leave', 'Quitter'])
  },
  zoom: {
    steps: (name) => [
      clickByWords(['Continue without microphone and camera', 'Continuer sans micro ni caméra']),
      typeName(name),
      clickByWords(['Join', 'Rejoindre'])
    ],
    waiting: textHas(['Please wait, the meeting host will let you in soon', 'Waiting for the host', 'Veuillez patienter', 'En attente de l’hôte']),
    inside: `!![...document.querySelectorAll('button[aria-label]')].find((b) => /^leave|^quitter/i.test(b.getAttribute('aria-label')))`,
    refused: textHas(['You have been removed', 'été retiré de la réunion']),
    ended: textHas(['This meeting has been ended by host', 'La réunion a été terminée par l’hôte']),
    leave: clickByWords(['Leave', 'Quitter'])
  },
  other: { steps: () => [], waiting: 'false', inside: 'true', refused: 'false', ended: 'false', leave: '\'\'' }
}

const wavOf = (pcm16) => {
  const head = Buffer.alloc(44)
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm16.length, 4); head.write('WAVE', 8); head.write('fmt ', 12)
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(16000, 24); head.writeUInt32LE(32000, 28)
  head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm16.length, 40)
  return Buffer.concat([head, pcm16])
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** The runner: Chrome, the join, the pieces, the status file. Resolves when the bot has left. */
export async function runBot ({ url, out, name = BOT_NAME, chrome, headful = false, log = (m) => process.stderr.write('[bot] ' + m + '\n'), joinMs = 10 * 60 * 1000 }) {
  const platform = platformOf(url)
  const chunks = join(out, 'chunks')
  mkdirSync(chunks, { recursive: true })
  const st = { v: 1, pid: process.pid, state: 'starting', mic: 'off', system: 'starting', micLevel: 0, sysLevel: 0, micHeard: false, sysHeard: false, chunks: 0, startedAt: Date.now(), at: Date.now(), bot: { platform, step: 'starting' } }
  const write = () => { st.at = Date.now(); try { writeFileSync(join(out, 'status.json.tmp'), JSON.stringify(st)); renameSync(join(out, 'status.json.tmp'), join(out, 'status.json')) } catch (e) { /* the folder is gone */ } }
  const fail = (code, error) => { st.state = 'error'; st.system = 'error'; st.error = error; st.bot.step = code; write(); log(code + ': ' + error) }
  if (platform === null) { fail('bad-url', 'the meeting address must be an https link'); return }
  const exe = chrome ?? [MAC_CHROME, ...LINUX_CHROMES].find((p) => existsSync(p))
  if (exe === undefined) { fail('no-chrome', 'no Chrome on this computer'); return }
  const profile = mkdtempSync(join(tmpdir(), 'kb-bot-'))
  const port = 9400 + Math.floor(Math.random() * 400)
  const args = [
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', '--password-store=basic',
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--window-size=1280,800',
    // --mute-audio: the meeting is never played out loud on the computer the bot runs on (the capture reads the tracks, not the speakers)
    '--mute-audio', '--disable-blink-features=AutomationControlled', '--lang=en-US', 'about:blank'
  ]
  if (!headful) args.unshift('--headless=new')
  if (process.platform === 'linux') args.unshift('--no-sandbox')
  let proc
  let ws = null
  const pending = new Map()
  let seq = 0
  const send = (method, params = {}) => new Promise((resolve) => { const id = ++seq; pending.set(id, resolve); try { ws.send(JSON.stringify({ id, method, params })) } catch (e) { pending.delete(id); resolve({}) } })
  const evalJs = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); return r?.result?.result?.value }
  let stopping = false
  // The bot's Chrome never outlives the program that drives it (a crash, a kill, a test that failed half-way).
  const onExit = () => { try { proc?.kill('SIGKILL') } catch (e) { /* gone */ } }
  process.once('exit', onExit)
  try {
    try {
      proc = spawn(exe, args, { stdio: 'ignore' })
      await new Promise((resolve, reject) => {
        proc.once('error', reject)
        proc.once('spawn', resolve)
      })
    } catch (error) {
      const denied = error?.code === 'EPERM' || error?.code === 'EACCES'
      fail('no-chrome', denied ? 'Chrome launch denied' : 'Chrome could not be launched')
      return
    }
    let target = null
    for (let i = 0; i < 60 && target === null; i += 1) {
      await sleep(250)
      try { const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); target = list.find((t) => t.type === 'page') ?? null } catch (e) { target = null }
    }
    if (target === null) { fail('no-chrome', 'Chrome did not start'); return }
    ws = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }) })
    ws.addEventListener('message', (ev) => {
      let m = null
      try { m = JSON.parse(ev.data) } catch (e) { return }
      if (m.id !== undefined && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return }
      if (m.method === 'Runtime.bindingCalled' && m.params?.name === 'kbBotPiece') {
        try {
          const p = JSON.parse(m.params.payload)
          const file = join(chunks, 'sys-' + String(p.seq).padStart(6, '0') + '-' + String(p.at) + '.wav')
          writeFileSync(file + '.part', wavOf(Buffer.from(p.pcm, 'base64')))
          renameSync(file + '.part', file)
          st.chunks += 1
        } catch (e) { log('piece lost: ' + e.message) }
      }
    })
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Runtime.addBinding', { name: 'kbBotPiece' })
    await send('Page.addScriptToEvaluateOnNewDocument', { source: CAPTURE_SCRIPT })
    // A real browser's identity: some meetings refuse a « HeadlessChrome » one.
    const ua = String((await send('Browser.getVersion'))?.result?.userAgent ?? '').replace('HeadlessChrome', 'Chrome')
    if (ua !== '') await send('Network.setUserAgentOverride', { userAgent: ua, acceptLanguage: 'en-US,en' })
    try { const origin = new URL(url).origin; await send('Browser.grantPermissions', { origin, permissions: ['audioCapture', 'videoCapture'] }) } catch (e) { /* asked later */ }
    await send('Page.navigate', { url: platform === 'zoom' ? zoomWebUrl(url) : url })
    st.state = 'listening' // the host's « preparing » ends here; the bot's own step says where it is
    st.bot.step = 'joining'
    write()
    const flow = FLOWS[platform]
    const deadline = Date.now() + joinMs
    let inside = false
    for (;;) {
      if (existsSync(join(out, 'stop'))) { stopping = true; break }
      try { if (Date.now() - statSync(join(out, 'alive')).mtimeMs > 30000) { stopping = true; log('host gone'); break } } catch (e) { if (Date.now() - st.startedAt > 30000) { stopping = true; break } }
      if (!inside) {
        if (await evalJs(flow.refused) === true) { fail('refused', 'the meeting refused the bot (nobody let it in, or guests are not allowed)'); break }
        if (await evalJs(flow.inside) === true) { inside = true; st.bot.step = 'inside'; st.system = 'ok'; log('inside the meeting') } else if (await evalJs(flow.waiting) === true) { st.bot.step = 'waiting-admit' } else {
          for (const s of flow.steps(name)) { const did = await evalJs(s); if (typeof did === 'string' && did !== '') { log(did); await sleep(700) } }
        }
        if (!inside && Date.now() > deadline) { fail('not-admitted', 'nobody let the bot in after ten minutes'); break }
      } else {
        if (await evalJs(flow.ended) === true) { st.bot.step = 'ended'; log('the meeting ended'); break }
        const s = await evalJs('JSON.stringify({ level: window.__kbBot ? window.__kbBot.level : 0, heard: window.__kbBot ? window.__kbBot.heard : false, tracks: window.__kbBot ? window.__kbBot.tracks.size : 0 })')
        try { const v = JSON.parse(s); st.sysLevel = v.level; st.sysHeard = v.heard; st.bot.tracks = v.tracks } catch (e) { /* next pass */ }
      }
      write()
      await sleep(1000)
    }
    try { await evalJs('window.__kbBot && window.__kbBot.flush && window.__kbBot.flush()'); await sleep(300) } catch (e) { /* the page is gone */ }
    if (inside && stopping) { try { await evalJs(flow.leave); await sleep(800) } catch (e) { /* closing anyway */ } }
    if (st.state !== 'error') { st.state = 'stopped'; write() }
  } catch (e) {
    fail('crashed', String(e && e.message ? e.message : e).slice(0, 200))
  } finally {
    try { ws?.close() } catch (e) { /* closed */ }
    onExit()
    try { rmSync(profile, { recursive: true, force: true }) } catch (e) { /* left in tmp */ }
    process.removeListener('exit', onExit)
  }
}

// Run as a program: the host starts it (meeting.mjs, source « bot »).
if (process.argv[1] !== undefined && import.meta.url === new URL('file://' + process.argv[1]).href) {
  const a = process.argv.slice(2)
  const get = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined }
  const url = get('--url')
  const out = get('--out')
  if (!url || !out) { process.stderr.write('usage: node meeting-bot.mjs --url <meeting> --out <dir> [--name <name>] [--chrome <path>] [--headful]\n'); process.exit(64) }
  runBot({ url, out, name: get('--name') ?? BOT_NAME, chrome: get('--chrome'), headful: a.includes('--headful') }).then(() => process.exit(0), () => process.exit(1))
}
