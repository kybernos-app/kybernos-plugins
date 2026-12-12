// kybernos-call: the meeting assistant, host half (lot 8, design 4, option A: listening on this Mac).
//
// During a meeting (Meet, Zoom, Teams, a phone on speaker, people in the room) the owner wants an agent that follows it, answers
// THEM privately (« what did he say about the price? »), and files a summary at the end. Nobody in the meeting sees or hears the agent.
//
//   Kybernos Listen.app (meeting-helper/, Swift)  --WAV pieces, status.json-->  <DSH_HOME>/kybernos/meetings/<id>/audio/
//   this module, every second: each piece --Groq Whisper--> a line of the transcript (« You » from the microphone, « Meeting » from the computer's sound),
//                               the piece is deleted at once: only the text is kept (transcript.jsonl).
//   a private question: a quiet turn of the chat the meeting was started from (call-tool.mjs), with the transcript in that session's system prompt (contextFor).
//   stop: the helper is told to stop, the last pieces are written down, the session writes the summary, and this module files
//         « Meetings/<date> <title>.md » in Documents (the knowledge folder), summary first and the whole transcript under it.
//
// One meeting at a time. Nothing here throws to the caller; every failure is a state the panel can say. The bot that joins a meeting
// (option B, meeting-bot.mjs) leaves its pieces in the same folder with the same status file: the rest is the same.
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { platformOf } from './meeting-bot.mjs'

export const MEETINGS_REL = 'kybernos/meetings'
export const DOCS_REL = 'kybernos/kyby/knowledge'
export const APP_REL = 'kybernos/listen-app'
export const APP_NAME = 'Kybernos Listen.app'
/** The listening model: Groq's Whisper turbo, 0.04 $ per hour of audio (Groq bills at least 10 s per piece). */
export const STT_MODEL = 'whisper-large-v3-turbo'
export const STT_URL = 'https://api.groq.com/openai/v1/audio/transcriptions'
export const QUESTION_MAX = 1000
export const TAIL_CHARS = 12000
export const FULL_CHARS = 60000
const PHASES_LIVE = ['preparing', 'listening', 'stopping', 'summarizing']
const PIECE_RE = /^(mic|sys)-(\d{6})-(\d{10,16})\.wav$/
const LANGS = ['auto', 'fr', 'en', 'es', 'de', 'it', 'pt', 'nl', 'ar', 'zh', 'ja', 'ko', 'ru', 'tr', 'pl', 'hi']
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g

// Whisper writes these on silence or music: they are never what was said.
const HALLUCINATIONS = [
  /sous-titr/i, /amara\.org/i, /merci d['’]avoir regard/i, /thanks? (you )?for watching/i, /subtitles? by/i, /^\W*$/,
  /abonnez-vous/i, /like and subscribe/i, /^(\s*(merci|thank you|thanks)[.!]?\s*)$/i
]
export const isHallucination = (text) => HALLUCINATIONS.some((re) => re.test(String(text).trim()))

const words = (text) => String(text).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[\p{L}\p{N}]+/gu) ?? []
/** How much two lines say the same words (0..1): the microphone hears the loudspeaker, so the same sentence can come twice. */
export const overlap = (a, b) => {
  const A = new Set(words(a))
  const B = new Set(words(b))
  if (A.size === 0 || B.size === 0) return 0
  let common = 0
  for (const w of A) if (B.has(w)) common += 1
  return common / Math.min(A.size, B.size)
}
const ECHO_MS = 20000
const ECHO_MIN = 0.6

/** A piece's file name → { source, seq, at } or null. */
export const parsePiece = (name) => {
  const m = PIECE_RE.exec(String(name))
  return m === null ? null : { source: m[1], seq: Number(m[2]), at: Number(m[3]) }
}

const pad = (n) => String(n).padStart(2, '0')
const clock = (ms) => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()) }
const dayStamp = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + 'h' + pad(d.getMinutes()) }
const cleanTitle = (t) => String(t ?? '').replace(CONTROL, ' ').replace(/[/\\:*?"<>|]/g, ' ').replace(/^\.+/, '').replace(/\s+/g, ' ').trim().slice(0, 80)
const isFr = (language) => language === 'fr'
export const labelsOf = (language) => {
  const say = (fr, en) => (isFr(language) ? fr : en)
  return {
    me: say('Moi', 'Me'), them: say('Réunion', 'Meeting'), folder: say('Réunions', 'Meetings'), title: say('Réunion', 'Meeting'), transcript: say('Transcription', 'Transcript'),
    note: say('_Écrit par l’assistant de réunion de Kybernos. Seul le texte a été gardé, pas le son._', '_Written by the Kybernos meeting assistant. Only the text was kept, not the sound._'),
    nothing: say('_Rien n’a été entendu._', '_Nothing was heard._'),
    noSummary: say('_Le compte rendu n’a pas pu être écrit : la transcription est ci-dessous._', '_The summary could not be written: the transcript is below._')
  }
}

/** The transcript as text, one line per sentence (« [10:02] You: … »), the most recent `maxChars` only (cut at a line). */
export const transcriptText = (lines, language, maxChars = Infinity) => {
  const L = labelsOf(language)
  const all = lines.map((l) => '[' + clock(l.at) + '] ' + (l.who === 'me' ? L.me : (typeof l.name === 'string' && l.name !== '' ? l.name : L.them)) + ': ' + l.text)
  let out = []
  let size = 0
  for (let i = all.length - 1; i >= 0; i -= 1) {
    if (size + all[i].length + 1 > maxChars) break
    out.unshift(all[i])
    size += all[i].length + 1
  }
  const cut = all.length - out.length
  return { text: out.join('\n'), cut }
}

export const MEETING_BRIEF = [
  'MEETING ASSISTANT. The user is in a meeting right now and this session follows it: below is the live transcript (« Me » / « Moi » is the user, the other names are the other participants; it comes from speech recognition, so names and numbers may be misheard).',
  '- The user asks you privately: nobody else in the meeting sees or hears your answers. Never write anything meant to be said or sent to the meeting unless the user asks for a draft.',
  '- Answer in the user\'s language, short and to the point (two to five sentences or a few bullets), quoting what was said when it helps (« at 10:02, Marc said … »). If the transcript does not say it, say so.',
  '- Do not suggest agent teams, skills or menus.'
].join('\n')

/** What the meeting's chat is asked at the end, in the meeting's language. */
export const summaryRequest = (fr, en) => ({ fr, en })
const SUMMARY = summaryRequest('La réunion est terminée. Écris son compte rendu en Markdown à partir de la transcription (dans tes instructions), sans rien d’autre avant ni après : « ## Résumé » (5 lignes au plus), « ## Décisions », « ## Tâches » (qui, quoi, pour quand, quand c’est dit), « ## Questions ouvertes ». Une section vide dit « Aucune ». N’invente rien.',
  'The meeting is over. Write its summary in Markdown from the transcript (in your instructions), with nothing before or after: « ## Summary » (5 lines at most), « ## Decisions », « ## Action items » (who, what, by when, when it was said), « ## Open questions ». An empty section says « None ». Do not make anything up.')
export const SUMMARY_REQUEST_FR = SUMMARY.fr
export const SUMMARY_REQUEST_EN = SUMMARY.en

/** The default Groq call: one WAV piece → its text, without the sentences Whisper makes up on silence. */
export const groqTranscribe = async ({ file, language, key, fetchImpl }) => {
  const f = fetchImpl ?? fetch
  const form = new FormData()
  form.append('model', STT_MODEL)
  form.append('response_format', 'verbose_json')
  form.append('temperature', '0')
  if (typeof language === 'string' && language !== 'auto' && language !== '') form.append('language', language)
  form.append('file', new Blob([readFileSync(file)], { type: 'audio/wav' }), basename(file))
  const res = await f(STT_URL, { method: 'POST', headers: { authorization: 'Bearer ' + key }, body: form, signal: AbortSignal.timeout(45000) })
  const body = await res.text()
  if (res.status === 401 || res.status === 403) return { ok: false, code: 'key-refused', retry: false, error: 'Groq refused the key' }
  if (res.status === 429) return { ok: false, code: 'rate-limited', retry: true, error: 'Groq asks to slow down' }
  if (res.status !== 200) return { ok: false, code: 'http', retry: res.status >= 500, error: 'Groq answered HTTP ' + String(res.status) }
  let data = null
  try { data = JSON.parse(body) } catch (e) { return { ok: false, code: 'bad-answer', retry: true, error: 'Groq answered something that is not JSON' } }
  const segments = Array.isArray(data.segments) ? data.segments : null
  const text = segments === null
    ? String(data.text ?? '')
    : segments.filter((s) => !(Number(s.no_speech_prob) > 0.6 && Number(s.avg_logprob) < -0.5) && Number(s.avg_logprob) > -1.5).map((s) => String(s.text ?? '')).join(' ')
  return { ok: true, text: text.replace(/\s+/g, ' ').trim(), language: typeof data.language === 'string' ? data.language : null }
}

const sourcesHash = (pluginDir) => {
  const h = createHash('sha256')
  for (const rel of ['meeting-helper/Package.swift', 'meeting-helper/build.sh', 'meeting-helper/Sources/KybernosListen/main.swift']) {
    try { h.update(readFileSync(join(pluginDir, rel))) } catch (e) { h.update('missing:' + rel) }
  }
  return h.digest('hex').slice(0, 16)
}
const runCmd = (cmd, args, timeoutMs) => new Promise((resolve) => {
  let out = ''
  let err = ''
  let child = null
  try { child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { resolve({ code: -1, out: '', err: String(e && e.message ? e.message : e) }); return }
  const timer = setTimeout(() => { try { child.kill('SIGKILL') } catch (e) { /* gone */ } }, timeoutMs)
  child.stdout.on('data', (d) => { out += d; if (out.length > 20000) out = out.slice(-20000) })
  child.stderr.on('data', (d) => { err += d; if (err.length > 20000) err = err.slice(-20000) })
  child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, out, err: err + String(e && e.message ? e.message : e) }) })
  child.on('close', (code) => { clearTimeout(timer); resolve({ code: code ?? -1, out, err }) })
})

/**
 * The default way to start the listener: build « Kybernos Listen.app » under <DSH_HOME>/kybernos/listen-app the first time (and again when its
 * sources change), then open it with LaunchServices (`open -n -g`), so that macOS asks for the microphone and the computer's sound in ITS name.
 */
export const macLauncher = ({ pluginDir, dshHome, platform = process.platform }) => async ({ outDir, mic, system }) => {
  if (platform !== 'darwin') return { ok: false, code: 'not-mac', error: 'listening on the computer is only built for a Mac' }
  const home = await dshHome()
  const appDir = join(home, APP_REL)
  const app = join(appDir, APP_NAME)
  const want = sourcesHash(pluginDir)
  const stampFile = join(appDir, 'sources.sha')
  let have = ''
  try { have = readFileSync(stampFile, 'utf8').trim() } catch (e) { have = '' }
  if (!existsSync(join(app, 'Contents', 'MacOS', 'KybernosListen')) || have !== want) {
    mkdirSync(appDir, { recursive: true })
    const built = await runCmd('bash', [join(pluginDir, 'meeting-helper', 'build.sh'), appDir], 10 * 60 * 1000)
    if (built.code !== 0) return { ok: false, code: 'build-failed', error: 'the listener could not be built: ' + (built.err.trim().split('\n').pop() ?? '').slice(0, 200) }
    writeFileSync(stampFile, want + '\n')
  }
  const opened = await runCmd('open', ['-n', '-g', app, '--args', '--out', outDir, '--mic', mic ? '1' : '0', '--system', system ? '1' : '0'], 30000)
  if (opened.code !== 0) return { ok: false, code: 'open-failed', error: 'the listener did not open: ' + opened.err.trim().slice(0, 200) }
  return { ok: true }
}

/** The name the bot shows in the meeting. */
export const BOT_LABEL = 'Kaby – notes'

/** The default way to send the bot: this computer's Chrome, driven by meeting-bot.mjs in a process of its own (it outlives a slow page, not the host: the alive file). */
export const botLauncher = ({ pluginDir, nodePath = process.execPath, chrome }) => async ({ outDir, url, name }) => {
  try {
    const args = [join(pluginDir, 'meeting-bot.mjs'), '--url', url, '--out', outDir, '--name', name]
    if (typeof chrome === 'string' && chrome !== '') args.push('--chrome', chrome)
    const child = spawn(nodePath, args, { stdio: ['ignore', 'ignore', 'ignore'], detached: true })
    child.unref()
    return { ok: true }
  } catch (e) { return { ok: false, code: 'open-failed', error: 'the bot did not start: ' + String(e && e.message ? e.message : e).slice(0, 160) } }
}

/** Opens an address with the Mac's `open` (the privacy panes of System Settings). */
export const macOpenUrl = (platform = process.platform) => async (url) => {
  if (platform !== 'darwin') return { ok: false, code: 'not-mac', error: 'only on a Mac' }
  if (!/^x-apple\.systempreferences:com\.apple\.preference\.security\?Privacy_(Microphone|AudioCapture)$/.test(url)) return { ok: false, error: 'not a privacy pane' }
  const r = await runCmd('open', [url], 15000)
  return r.code === 0 ? { ok: true } : { ok: false, error: r.err.trim().slice(0, 160) }
}

/**
 * deps: `dshHome()` (async), `openUrl(url)` (the privacy panes), `readKey(name)` (async: the Groq key, or null), `ask({ sessionId, request })` (a quiet turn of the session,
 * call-tool.mjs; null: no summary and no questions), `launch({ outDir, mic, system })` (this Mac), `launchBot({ outDir, url, name })` (the bot), `transcribe({ file, language, key })`, `now()`,
 * `timers` ({ setInterval, clearInterval }; null: the caller calls `tick()` itself, the tests), `tickMs`.
 */
export function createMeetings (deps = {}) {
  const dshHome = deps.dshHome
  const readKey = deps.readKey ?? (async () => null)
  const ask = deps.ask ?? null
  const launch = deps.launch ?? (async () => ({ ok: false, code: 'not-mac', error: 'no listener on this computer' }))
  const transcribe = deps.transcribe ?? groqTranscribe
  const launchBot = deps.launchBot ?? (async () => ({ ok: false, code: 'no-bot', error: 'no bot on this computer' }))
  const now = deps.now ?? (() => Date.now())
  const timers = deps.timers === undefined ? { setInterval, clearInterval } : deps.timers
  const tickMs = deps.tickMs ?? 1000
  const say = deps.log ?? ((m) => console.log('[kybernos-call] meeting: ' + m))

  let live = null // the current (or last) meeting
  let timer = null
  let ticking = false

  const file = (name) => join(live.dir, name)
  const saveMeta = () => {
    try {
      const meta = { id: live.id, sessionId: live.sessionId, title: live.title, language: live.language, source: live.source, startedAt: live.startedAt, endedAt: live.endedAt, phase: live.phase, docPath: live.docPath, seconds: Math.round(live.seconds) }
      writeFileSync(file('meeting.json'), JSON.stringify(meta, null, 2) + '\n')
    } catch (e) { /* the transcript still lives in memory */ }
  }
  const startTimer = () => {
    if (timers === null || timer !== null) return
    timer = timers.setInterval(() => { void tick() }, tickMs)
    if (timer !== null && typeof timer === 'object' && typeof timer.unref === 'function') timer.unref()
  }
  const stopTimer = () => { if (timer !== null && timers !== null) timers.clearInterval(timer); timer = null }

  /** A sentence enters the transcript (the listener's pieces, or the bot's captions): the echo of the other side is dropped. */
  const addLine = (line) => {
    if (live === null) return false
    const text = String(line.text ?? '').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim()
    if (text === '' || isHallucination(text)) return false
    const who = line.who === 'me' ? 'me' : 'them'
    const at = Number.isFinite(line.at) ? line.at : now()
    const near = (l) => Math.abs(l.at - at) <= ECHO_MS
    if (who === 'me' && live.lines.some((l) => l.who === 'them' && near(l) && overlap(l.text, text) >= ECHO_MIN)) { live.echoes += 1; return false }
    if (who === 'them') {
      const before = live.lines.length
      live.lines = live.lines.filter((l) => !(l.who === 'me' && near(l) && overlap(l.text, text) >= ECHO_MIN))
      live.echoes += before - live.lines.length
    }
    const entry = { n: live.next++, at, who, text: text.slice(0, 4000) }
    if (typeof line.name === 'string' && line.name.trim() !== '') entry.name = line.name.replace(CONTROL, ' ').trim().slice(0, 60)
    let i = live.lines.length
    while (i > 0 && live.lines[i - 1].at > at) i -= 1
    live.lines.splice(i, 0, entry)
    try { appendFileSync(file('transcript.jsonl'), JSON.stringify(entry) + '\n') } catch (e) { /* kept in memory */ }
    return true
  }

  const readStatus = () => {
    try { return JSON.parse(readFileSync(join(live.dir, 'audio', 'status.json'), 'utf8')) } catch (e) { return null }
  }

  const transcribeOne = async (name, key) => {
    const piece = parsePiece(name)
    const path = join(live.dir, 'audio', 'chunks', name)
    let seconds = 0
    try { seconds = Math.max(0, (statSync(path).size - 44) / 32000) } catch (e) { return }
    let got = null
    try { got = await transcribe({ file: path, language: live.language, key }) } catch (e) { got = { ok: false, retry: true, error: String(e && e.message ? e.message : e) } }
    if (live === null) return
    if (got !== null && got.ok === true) {
      live.seconds += Math.max(10, seconds)
      addLine({ who: piece.source === 'mic' ? 'me' : 'them', text: got.text, at: piece.at })
      try { unlinkSync(path) } catch (e) { /* already gone */ }
      return
    }
    const tries = (live.tries.get(name) ?? 0) + 1
    live.tries.set(name, tries)
    live.lastError = got !== null && typeof got.error === 'string' ? got.error : 'transcription failed'
    if (got !== null && got.code === 'key-refused') live.keyRefused = true
    if (tries >= 3 || (got !== null && got.retry === false)) {
      live.lost += 1
      live.tries.delete(name)
      try { unlinkSync(path) } catch (e) { /* already gone */ }
    }
  }

  /** One pass: keep the listener alive, read its state, write down the pieces it left (three at a time). */
  const tick = async () => {
    if (live === null || ticking) return
    ticking = true
    try {
      if (live.phase === 'listening' || live.phase === 'preparing') {
        try { const t = new Date(now()); utimesSync(join(live.dir, 'audio', 'alive'), t, t) } catch (e) { try { writeFileSync(join(live.dir, 'audio', 'alive'), '') } catch (e2) { /* folder gone */ } }
        const st = readStatus()
        if (st !== null) {
          live.helper = st
          if (live.source === 'bot' && st.bot !== null && typeof st.bot === 'object') live.bot = { platform: String(st.bot.platform ?? ''), step: String(st.bot.step ?? ''), tracks: Number(st.bot.tracks) || 0 }
          if (live.phase === 'preparing' && st.state === 'listening') { live.phase = 'listening'; saveMeta() }
          if (st.state === 'error' && live.phase !== 'stopping') { live.phase = 'error'; live.error = { code: 'listener', error: String(st.error ?? 'the listener could not hear anything') }; saveMeta() }
          if (st.state === 'stopped' && live.phase === 'listening') { live.phase = 'error'; live.error = live.source === 'bot' && live.bot !== null && live.bot.step === 'ended' ? { code: 'meeting-ended', error: 'the meeting ended: the bot left' } : { code: 'listener-stopped', error: 'the listener stopped by itself' }; saveMeta() }
          if (live.source === 'bot' && st.state === 'error' && st.bot !== null && typeof st.bot === 'object') live.error = { code: String(st.bot.step ?? 'bot'), error: String(st.error ?? 'the bot could not join') }
          if (live.phase === 'listening' && Number.isFinite(st.at) && now() - st.at > 20000) { live.phase = 'error'; live.error = { code: 'listener-stopped', error: 'the listener stopped answering' }; saveMeta() }
        } else if (live.phase === 'listening' && now() - live.launchedAt > 20000) {
          live.phase = 'error'; live.error = { code: 'listener-stopped', error: 'the listener never started' }; saveMeta()
        }
      }
      await drain(3)
    } finally { ticking = false }
  }

  const drain = async (width) => {
    if (live === null || live.keyRefused) return
    const dir = join(live.dir, 'audio', 'chunks')
    let names = []
    try { names = readdirSync(dir).filter((n) => parsePiece(n) !== null).sort((a, b) => parsePiece(a).at - parsePiece(b).at) } catch (e) { return }
    if (names.length === 0) return
    const key = await readKey('GROQ_API_KEY')
    if (typeof key !== 'string' || key === '') { live.lastError = 'no Groq key'; return }
    for (let i = 0; i < names.length; i += width) await Promise.all(names.slice(i, i + width).map((n) => transcribeOne(n, key)))
  }

  const status = (after = 0) => {
    if (live === null) return { ok: true, meeting: null }
    const from = Number.isFinite(Number(after)) ? Number(after) : 0
    const h = live.helper ?? {}
    return {
      ok: true,
      meeting: {
        id: live.id, sessionId: live.sessionId, title: live.title, language: live.language, source: live.source, phase: live.phase,
        startedAt: live.startedAt, endedAt: live.endedAt, error: live.error, lastError: live.lastError,
        listener: live.helper !== null || live.source === 'mac' ? { mic: h.mic ?? 'starting', system: h.system ?? 'starting', micLevel: Number(h.micLevel) || 0, sysLevel: Number(h.sysLevel) || 0, micHeard: h.micHeard === true, sysHeard: h.sysHeard === true } : null,
        bot: live.bot ?? null,
        lines: live.lines.filter((l) => l.n > from), lineCount: live.lines.length, lost: live.lost, echoes: live.echoes,
        minutes: Math.round(live.seconds / 6) / 10, cost: Math.round(live.seconds / 3600 * 0.04 * 1000) / 1000,
        questions: live.questions.slice(-20), docPath: live.docPath, summary: live.summary
      }
    }
  }

  /** Starts a meeting for a chat session. `source`: 'mac' (this Mac listens) or 'bot' (meeting-bot.mjs feeds the lines). */
  const start = async (body = {}) => {
    const b = body !== null && typeof body === 'object' ? body : {}
    if (live !== null && PHASES_LIVE.includes(live.phase)) return { ok: false, code: 'busy', error: 'a meeting is already being followed' }
    const sessionId = typeof b.sessionId === 'string' && /^session-[A-Za-z0-9-]{6,80}$/.test(b.sessionId) ? b.sessionId : null
    if (sessionId === null) return { ok: false, code: 'no-session', error: 'open a chat first: the meeting is followed in a chat' }
    const source = b.source === 'bot' ? 'bot' : 'mac'
    const language = LANGS.includes(b.language) ? b.language : 'auto'
    const mic = b.mic !== false
    const system = b.system !== false
    const raw = typeof b.url === 'string' ? b.url.trim() : ''
    const url = raw !== '' && !/^[a-z]+:/i.test(raw) ? 'https://' + raw : raw // « meet.google.com/abc-defg-hij » as pasted
    if (source === 'bot' && platformOf(url) === null) return { ok: false, code: 'bad-url', error: 'paste the meeting\'s link (https://…)' }
    if (source === 'mac' && !mic && !system) return { ok: false, code: 'nothing-to-hear', error: 'choose the microphone, the computer\'s sound, or both' }
    {
      const key = await readKey('GROQ_API_KEY')
      if (typeof key !== 'string' || key === '') return { ok: false, code: 'no-key', error: 'the listening key (Groq) is missing: add it in Settings › AI Providers and Models › Your keys' }
    }
    const home = await dshHome()
    const startedAt = now()
    const id = dayStamp(startedAt).replace(/[ h]/g, '-') + '-' + randomBytes(3).toString('hex')
    const dir = join(home, MEETINGS_REL, id)
    mkdirSync(join(dir, 'audio', 'chunks'), { recursive: true })
    const L = labelsOf(language === 'auto' ? (b.uiLanguage === 'fr' ? 'fr' : 'en') : language)
    live = {
      id, dir, sessionId, language, source, startedAt, endedAt: null, launchedAt: startedAt,
      title: cleanTitle(b.title) || L.title, phase: 'preparing', url: source === 'bot' ? url : null, error: null, lastError: null,
      lines: [], next: 1, questions: [], helper: null, bot: null, tries: new Map(), lost: 0, echoes: 0, seconds: 0, keyRefused: false,
      docPath: null, summary: null, uiLanguage: b.uiLanguage === 'fr' ? 'fr' : 'en'
    }
    saveMeta()
    {
      try { writeFileSync(join(dir, 'audio', 'alive'), '') } catch (e) { /* the listener stops after 30 s without it */ }
      const mine = live
      void (async () => {
        let got = null
        try { got = source === 'bot' ? await launchBot({ outDir: join(dir, 'audio'), url, name: BOT_LABEL }) : await launch({ outDir: join(dir, 'audio'), mic, system }) } catch (e) { got = { ok: false, code: 'open-failed', error: String(e && e.message ? e.message : e) } }
        if (live !== mine) return
        live.launchedAt = now()
        if (got === null || got.ok !== true) { live.phase = 'error'; live.error = { code: got?.code ?? 'open-failed', error: got?.error ?? 'the listener did not start' }; saveMeta(); say('listener not started: ' + live.error.error) }
      })()
    }
    startTimer()
    say('started ' + id + ' (' + source + ')')
    return status(0)
  }

  const writeDoc = async (summaryText) => {
    const home = await dshHome()
    const lang = live.language === 'auto' ? live.uiLanguage : live.language
    const L = labelsOf(lang)
    const folder = join(home, DOCS_REL, L.folder)
    mkdirSync(folder, { recursive: true })
    const base = dayStamp(live.startedAt) + ' ' + (cleanTitle(live.title) || L.title)
    let name = base + '.md'
    for (let i = 2; existsSync(join(folder, name)); i += 1) name = base + ' (' + i + ').md'
    const t = transcriptText(live.lines, lang)
    const body = [
      '# ' + (cleanTitle(live.title) || L.title) + ' — ' + dayStamp(live.startedAt).replace('h', ':'),
      '',
      L.note,
      '',
      summaryText !== null ? summaryText.trim() : (live.lines.length === 0 ? L.nothing : L.noSummary),
      '',
      '## ' + L.transcript,
      '',
      live.lines.length === 0 ? L.nothing : t.text.split('\n').map((l) => l + '  ').join('\n'),
      ''
    ].join('\n')
    writeFileSync(join(folder, name), body)
    return L.folder + '/' + name
  }

  /** The end: the listener stops, its last pieces are written down, the session writes the summary, the document is filed. */
  const finish = async () => {
    const mine = live
    {
      try { writeFileSync(join(mine.dir, 'audio', 'stop'), '') } catch (e) { /* the alive file stops it anyway */ }
      for (let i = 0; i < (mine.source === 'bot' ? 60 : 40); i += 1) {
        const st = readStatus()
        if (st === null || st.state === 'stopped') break
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
    }
    while (ticking) await new Promise((resolve) => setTimeout(resolve, 50))
    ticking = true
    try { await drain(4) } finally { ticking = false }
    if (live !== mine) return
    stopTimer()
    mine.endedAt = now()
    let summaryText = null
    if (mine.lines.length > 0 && ask !== null) {
      mine.phase = 'summarizing'
      saveMeta()
      const lang = mine.language === 'auto' ? mine.uiLanguage : mine.language
      try {
        const got = await ask({ sessionId: mine.sessionId, request: isFr(lang) ? SUMMARY_REQUEST_FR : SUMMARY_REQUEST_EN })
        if (got !== null && got.ok === true && typeof got.text === 'string' && got.text.trim() !== '') summaryText = got.text
        else mine.lastError = 'the summary was not written: ' + String(got?.error ?? 'no answer')
      } catch (e) { mine.lastError = 'the summary was not written' }
    }
    if (live !== mine) return
    mine.summary = summaryText
    try { if (mine.lines.length > 0) mine.docPath = await writeDoc(summaryText) } catch (e) { mine.lastError = 'the document was not filed: ' + String(e && e.message ? e.message : e).slice(0, 120) }
    mine.phase = 'done'
    saveMeta()
    say('ended ' + mine.id + ' (' + mine.lines.length + ' lines' + (mine.docPath !== null ? ', filed' : '') + ')')
  }

  const stop = async () => {
    if (live === null || !['preparing', 'listening', 'error'].includes(live.phase)) return { ok: false, code: 'no-meeting', error: 'no meeting is being followed' }
    live.phase = 'stopping'
    saveMeta()
    void finish().catch((e) => { if (live !== null) { live.phase = 'done'; live.lastError = String(e && e.message ? e.message : e).slice(0, 160); saveMeta() } })
    return status(0)
  }

  /** A private question: a quiet turn of the meeting's chat, with the transcript in its instructions. */
  const askQuestion = async (body = {}) => {
    const question = typeof body?.question === 'string' ? body.question.replace(CONTROL, ' ').trim() : ''
    if (live === null) return { ok: false, code: 'no-meeting', error: 'no meeting is being followed' }
    if (question === '' || question.length > QUESTION_MAX) return { ok: false, code: 'bad-request', error: question === '' ? 'nothing to ask' : 'the question is too long' }
    if (ask === null) return { ok: false, code: 'no-feed', error: 'this computer cannot follow a chat\'s answer' }
    const q = { id: randomBytes(4).toString('hex'), at: now(), question, state: 'waiting', answer: null }
    live.questions.push(q)
    if (live.questions.length > 50) live.questions.shift()
    const mine = live
    let got = null
    try { got = await ask({ sessionId: mine.sessionId, request: question }) } catch (e) { got = { ok: false, error: String(e && e.message ? e.message : e) } }
    q.state = got !== null && got.ok === true ? 'answered' : 'failed'
    q.answer = got !== null && got.ok === true ? got.text : null
    q.error = got !== null && got.ok === true ? null : String(got?.error ?? 'no answer')
    return { ok: got !== null && got.ok === true, question: q, code: got?.code, error: q.error ?? undefined }
  }

  /** What the meeting's session is told at each turn: nothing outside a meeting; the brief and the transcript (its end, or all of it for the summary). */
  const contextFor = (sessionId) => {
    try {
      if (live === null || live.sessionId !== sessionId || !PHASES_LIVE.includes(live.phase)) return ''
      const lang = live.language === 'auto' ? live.uiLanguage : live.language
      const full = live.phase === 'summarizing' || live.phase === 'stopping'
      const t = transcriptText(live.lines, lang, full ? FULL_CHARS : TAIL_CHARS)
      const head = MEETING_BRIEF + '\nMeeting « ' + live.title + ' », started at ' + clock(live.startedAt) + (live.phase === 'listening' ? ', still going on' : ', just ended') + '. The whole transcript is in ' + join(live.dir, 'transcript.jsonl') + '.'
      return head + '\n\nTRANSCRIPT' + (t.cut > 0 ? ' (the last lines; ' + t.cut + ' earlier lines are in the file)' : '') + ':\n' + (t.text === '' ? '(nothing heard yet)' : t.text)
    } catch (e) { return '' }
  }

  const dispose = () => {
    stopTimer()
    if (live !== null && PHASES_LIVE.includes(live.phase)) { try { writeFileSync(join(live.dir, 'audio', 'stop'), '') } catch (e) { /* gone */ } }
  }

  /** Clears a finished meeting from the panel (the files stay). */
  const dismiss = () => {
    if (live !== null && PHASES_LIVE.includes(live.phase)) return { ok: false, code: 'busy', error: 'stop the meeting first' }
    live = null
    return { ok: true, meeting: null }
  }

  /** Opens the Mac's privacy pane for the microphone or the computer's sound (a click in the panel; nothing is changed by it). */
  const privacy = async (body = {}) => {
    const pane = body?.which === 'audio' ? 'Privacy_AudioCapture' : 'Privacy_Microphone'
    if (typeof deps.openUrl !== 'function') return { ok: false, code: 'not-mac', error: 'only on a Mac' }
    try { return await deps.openUrl('x-apple.systempreferences:com.apple.preference.security?' + pane) } catch (e) { return { ok: false, error: String(e && e.message ? e.message : e) } }
  }

  return { start, stop, status, privacy, ask: askQuestion, tick, contextFor, addLine, dispose, dismiss, current: () => live }
}
