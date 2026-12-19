// ═══════════════════════════════════════════════════════════════════════════
// @local/kybernos-modeles-locaux — host: the AI models that run on this
// computer. Two engines: Ollama (chat, pictures) and ONNX (small specialised
// models, onnx-engine.mjs); LM Studio is seen when it is there. The other
// plugins ask for a capability (capabilities.mjs), not for a model. The client
// half (Settings › AI Providers and Models › Local) lives in client.js; the DSH
// WIRING (the `ollama-local` route of the `llm-pi-ai` namespace) is written by
// the client through remote.settings.mutate, like the native Models page.
//
// Honesty: this file invents NOTHING. The machine is measured (sysctl,
// hw.memsize, `ollama --version`, `ollama list`); the install runs
// `ollama pull <id>` (Ollama itself first, when it is absent and the person
// agreed) or downloads pinned files, and does nothing else. No configuration
// is written here.
// ═══════════════════════════════════════════════════════════════════════════
import { execFile, spawn } from 'node:child_process'
import { homedir, totalmem } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCapabilities } from './capabilities.mjs'
import { readLmStudio } from './lmstudio.mjs'
import { isCloudId } from './modeles-catalogue.mjs'
import { loadKeys, loadShipped, serveCatalogue } from './modeles-distant.mjs'
import { ensureServer, installCommand, ollamaProgram } from './ollama-setup.mjs'
import { createOnnx } from './onnx-engine.mjs'
import { ONNX_MODELS, onnxModel } from './onnx-models.mjs'
import { pixels } from './picture.mjs'
import { canReadText, coverBoxes, readText } from './read-text.mjs'
import { writeGuard } from './session-guard.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
export const CATALOGUE_FILE = join(HERE, 'catalogue.json')
export const KEYS_FILE = join(HERE, 'models-pubkey.json')

// The DSH home, the way DSH resolves it (DSH_HOME when set, `~` expanded, else <home of the OS user>/.dsh): the catalogue
// the page last verified is cached under it, so an isolated instance never reads or writes the user's own folder.
export function resolveDshHome(env = process.env, osHome = homedir) {
  try {
    const fromEnv = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
    if (fromEnv !== '') {
      if (fromEnv === '~') return osHome()
      return resolve(fromEnv.startsWith('~/') ? join(osHome(), fromEnv.slice(2)) : fromEnv)
    }
    const base = typeof env.HOME === 'string' && env.HOME.length > 0 ? env.HOME : osHome()
    return typeof base === 'string' && base.length > 0 ? join(base, '.dsh') : null
  } catch (e) { return null }
}

// ── small HTTP helpers (same contracts as kybernos-models) ──────────────────
const sendJson = (res, status, body) => {
  try {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(body))
  } catch (e) { try { res.end('{}') } catch (e2) { /* socket closed */ } }
}

const readBody = (req) => new Promise((resolve) => {
  let raw = ''
  try {
    req.on('data', (chunk) => { raw += chunk; if (raw.length > 200_000) raw = raw.slice(0, 200_000) })
    req.on('end', () => { try { resolve(raw.length === 0 ? {} : JSON.parse(raw)) } catch (e) { resolve(null) } })
    req.on('error', () => resolve(null))
  } catch (e) { resolve(null) }
})

// Hosted instance: also accept the authorities declared to DSH with --trusted-host. The core bundle publishes the predicate
// (kybernos-plugin/trusted-authority.mjs); absent or failing, it answers false and the guard stays loopback-only.
const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }
// Host fence (scripts/test-route-hosts.mjs). DSH before 0.2.3 serves plugin routes BEFORE its own authentication, and a page that rebinds its own name to this machine
// (DNS rebinding) reaches them with its own name as Host, no cookie and, on a same-origin GET, no Origin (a browser sends none): a guard that looks at the
// Origin alone lets every read through. Every route of this bundle refuses a Host that is not this listener's (the port the socket is bound to, on
// 127.0.0.1 / localhost / [::1], or an authority declared with --trusted-host) before its own guard runs. A request with no socket (a test) is not judged.
const kbHostOK = (req) => {
  try {
    const host = req.headers !== null && req.headers !== undefined && typeof req.headers.host === 'string' ? req.headers.host : null
    const sock = req.socket !== null && req.socket !== undefined ? req.socket : null
    if (host === null || sock === null || typeof sock.localPort !== 'number') return true
    const port = ':' + sock.localPort
    return ['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].indexOf(host) >= 0 || kbTrusted(host)
  } catch (e) { return false }
}
const kbFenced = (service) => {
  if (service === null || service === undefined || typeof service.register !== 'function') return service
  const fence = (route) => (route !== null && typeof route === 'object' && typeof route.handler === 'function'
    ? Object.assign({}, route, {
      handler: (req, res, ...rest) => {
        if (kbHostOK(req) !== true) {
          try { res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' }); res.end('{"ok":false,"error":"origin refused"}') } catch (e) { /* closed */ }
          return undefined
        }
        return route.handler(req, res, ...rest)
      },
    })
    : route)
  return new Proxy(service, { get: (target, key) => (key === 'register' ? (route) => target.register(fence(route)) : (typeof target[key] === 'function' ? target[key].bind(target) : target[key])) })
}

const sameOrigin = (req) => {
  try {
    const origin = req.headers && typeof req.headers.origin === 'string' ? req.headers.origin : ''
    if (origin === '') return true
    const u = new URL(origin)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
    const sock = req.socket !== null && req.socket !== undefined ? req.socket : null
    // A real connection: the origin is compared with what THIS listener really is (the socket's port), never with the client-supplied Host header
    // alone (a page that rebinds its own name sends the same authority as Host and as Origin). No socket = a synthetic caller (a test).
    if (sock === null || typeof sock.localPort !== 'number') return typeof req.headers.host === 'string' && u.host === req.headers.host
    const port = ':' + sock.localPort
    return (['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].indexOf(u.host) >= 0 || kbTrusted(u.host))
  } catch (e) { return false }
}

// One process, one bounded text output (ollama's progress bars speak in \r:
// only the end is kept).
const exec1 = (cmd, args, timeoutMs = 4000) => new Promise((resolve) => {
  try {
    execFile(cmd, args, { timeout: timeoutMs, encoding: 'utf8', windowsHide: true, maxBuffer: 1024 * 512 },
      (err, stdout) => { resolve(err ? null : String(stdout)) })
  } catch (e) { resolve(null) }
})

const dernierSegment = (txt) => {
  const brut = String(txt === null || txt === undefined ? '' : txt)
  const morceaux = brut.split(/[\r\n]+/).map((s) => s.trim()).filter((s) => s.length > 0)
  return morceaux.length > 0 ? morceaux[morceaux.length - 1] : ''
}

// ── machine detection (30 s cache — sysctl does not change faster) ──────────
let machineCache = null // { at, data }
const MACHINE_TTL_MS = 30_000

// `exec` is a seam for the tests (a command and its arguments in, the text out, or null when it failed).
export const mesurerMachine = async (exec = exec1) => {
  const [chip, memsize] = await Promise.all([
    exec('sysctl', ['-n', 'machdep.cpu.brand_string']),
    exec('sysctl', ['-n', 'hw.memsize']),
  ])
  const ramGo = /^\d+$/.test(String(memsize === null ? '' : memsize).trim())
    ? Math.round(Number(memsize.trim()) / (1024 ** 3)) : (process.platform === 'darwin' ? null : Math.round(totalmem() / (1024 ** 3)))
  const ollama = ollamaProgram()
  const versionBrut = await exec(ollama, ['--version'])
  const present = versionBrut !== null
  const version = present ? dernierSegment(versionBrut).replace(/^.*version is\s*/i, '') : null
  let models = []
  // `serveur`: does the Ollama SERVER answer? The `ollama` program being installed says nothing about it, and `ollama list` is the
  // cheapest call that needs the server. null = no program, so no question; false = installed but not running (an empty `models`
  // then means "unknown", not "none pulled").
  let serveur = null
  if (present === true) {
    const liste = await exec(ollama, ['list'], 8000)
    serveur = liste !== null
    if (liste !== null) {
      models = liste.split(/\r?\n/).slice(1) // 1st line = the « NAME ID SIZE MODIFIED » header
        .map((l) => l.trim()).filter((l) => l.length > 0)
        .map((l) => ({ id: l.split(/\s+/)[0], taille: l.split(/\s+/)[2] || null }))
    }
  }
  return {
    at: new Date().toISOString(),
    platform: process.platform,
    arch: process.arch,
    chip: chip === null ? null : dernierSegment(chip),
    ramGo,
    ollama: { present, version, models, serveur },
  }
}

const lireMachine = async (force) => {
  if (force !== true && machineCache !== null && (Date.now() - machineCache.atMs) < MACHINE_TTL_MS) return machineCache.data
  const [mesure, lmstudio] = await Promise.all([mesurerMachine(), readLmStudio()])
  const data = { ...mesure, onnx: { models: ONNX_MODELS.filter((m) => onnx.installed(m.id)).map((m) => m.id) }, lmstudio }
  machineCache = { atMs: Date.now(), data }
  return data
}

// ── the install job: ONE operation at a time ────────────────────────────────
// target 'ollama' → Ollama itself (explicit consent by the click); an ONNX model →
// its pinned files; any other <id> → `ollama pull <id>`. Nothing else can be executed.
let job = null

const onnx = createOnnx({ home: () => resolveDshHome() })
export const capabilities = createCapabilities()
for (const m of ONNX_MODELS) {
  capabilities.provide({
    capability: m.capability, id: m.id, engine: 'onnx', rank: m.rank, ready: () => onnx.installed(m.id),
    run: async (input, { signal }) => onnx.run(m.id, m.task === 'image' ? await pixels(input, m.side) : String(input), { signal })
  })
}
// The words of a picture, and black boxes painted on it: the system does both, nothing to install (read-text.mjs).
const SYSTEM_READER = process.platform === 'darwin' ? 'Vision' : 'Windows.Media.Ocr'
capabilities.provide({ capability: 'ocr', id: SYSTEM_READER, engine: 'system', ready: () => canReadText(), run: readText })
capabilities.provide({ capability: 'picture.cover', id: SYSTEM_READER, engine: 'system', ready: () => canReadText(), run: coverBoxes })

const pourcentDe = (txt) => {
  const hit = /(\d{1,3})\s*%/.exec(String(txt === null ? '' : txt))
  return hit === null ? null : Math.min(100, Number(hit[1]))
}

const octetsDe = (txt) => {
  const hit = /([\d.]+)\s*(GB|MB|KB)\s*\/\s*([\d.]+)\s*(GB|MB|KB)/i.exec(String(txt === null ? '' : txt))
  return hit === null ? null : { recu: hit[1] + ' ' + hit[2], total: hit[3] + ' ' + hit[4] }
}

const nouveauJob = (cible, cmd) => ({
  cible, cmd, demarreA: new Date().toISOString(),
  running: true, ok: null, code: null, annule: false,
  pct: null, octets: null, ligne: '',
  // What « Cancel » stops: the program in progress, or the download.
  child: null,
})

// Pinned files, no program: the same job, so the page and the other plugins follow it the same way.
const lancerOnnx = (m) => {
  const ctrl = new AbortController()
  const j = nouveauJob(m.id, 'ONNX ' + m.id)
  j.child = { kill: () => ctrl.abort() }
  const mo = (n) => Math.round(n / 1e6) + ' MB'
  onnx.install(m.id, { signal: ctrl.signal, onProgress: ({ got, total }) => { j.pct = total > 0 ? Math.floor(got / total * 100) : 100; j.octets = { recu: mo(got), total: mo(total) } } })
    .then(() => { j.ok = true; j.code = 0 }, (e) => { j.ok = false; j.annule = ctrl.signal.aborted; j.ligne = (e && e.code ? e.code + ' ' : '') + String(e && e.message ? e.message : e).slice(0, 180) })
    .then(() => { machineCache = null; j.running = false })
  return j
}

const lancerJob = (cible, chaineMoteur) => {
  // The steps, in order: Ollama alone; or a model, with Ollama first when it is
  // absent and the person agreed. Each step's progress resets pct/bytes/line.
  const moteur = installCommand()
  const etapes = []
  if (cible === 'ollama' || chaineMoteur === true) etapes.push(moteur)
  // `ollama pull` needs the server: a fresh installation does not start it (measured 27/09).
  if (cible !== 'ollama') etapes.push({ cmd: 'ollama', args: ['serve'], serveur: true }, { cmd: 'ollama', args: ['pull', cible] })
  const j = nouveauJob(cible, etapes.map((x) => x.cmd + ' ' + x.args.join(' ')).join(' && '))
  const absorbe = (txt) => {
    const fin = dernierSegment(txt)
    if (fin.length > 0) j.ligne = fin.slice(0, 200)
    const p = pourcentDe(txt)
    if (p !== null) j.pct = p
    const o = octetsDe(txt)
    if (o !== null) j.octets = o
  }
  const fin = (ok, plus = {}) => { Object.assign(j, { running: false, ok }, plus) }
  const lancer = (index) => {
    if (index >= etapes.length) { fin(true, { code: 0 }); return }
    const etape = etapes[index]
    j.pct = null; j.octets = null; j.ligne = ''
    if (etape.serveur === true) {
      const ctrl = new AbortController()
      j.child = { kill: () => ctrl.abort() }
      ensureServer({ signal: ctrl.signal }).then((pret) => {
        if (ctrl.signal.aborted) fin(false, { annule: true })
        else if (pret) lancer(index + 1)
        else { j.ligne = 'ollama server not running on 11434'; fin(false, { code: 20 }) }
      })
      return
    }
    let enfant = null
    try { enfant = spawn(etape.cmd === 'ollama' ? ollamaProgram() : etape.cmd, etape.args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }) } catch (e) { fin(false, { erreur: 'lancement impossible' }); return }
    j.child = enfant
    enfant.stdout.on('data', absorbe)
    enfant.stderr.on('data', absorbe)
    enfant.on('error', () => fin(false, { erreur: 'lancement impossible', ligne: etape.cmd + ': command not found' }))
    enfant.on('close', (code, signal) => {
      if (j.running !== true) return
      if (signal === 'SIGTERM') fin(false, { annule: true })
      else if (code !== 0) fin(false, { code })
      else lancer(index + 1)
    })
  }
  lancer(0)
  return j
}

// A library id (qwen3.5:9b) or a Hugging Face
// GGUF reference (hf.co/org/repo:Q4_K_M — Ollama can pull hf.co/… since 0.11)
// — « / » allowed, « .. » refused.
const ID_VALIDE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,100}$/

// The cards that come with this bundle's code and not with the catalogue: the ONNX models, and PII-Tracer (a Hugging Face reference Ollama pulls; kybernos-pii reads it).
const smallCards = () => [
  { id: 'PII-Tracer', cible: 'hf.co/perplexity-ai/PII-Tracer-GGUF', engine: 'ollama', use: 'privacy', initiale: 'PT', tailleGo: 1.2, licence: 'MIT', role: { fr: 'Même rôle, modèle plus gros', en: 'Same job, a larger model' } },
  ...ONNX_MODELS.map((m) => ({ id: m.id, engine: 'onnx', use: m.use, initiale: m.initials, tailleGo: Math.round(m.bytes / 1e8) / 10, licence: m.licence, role: m.role, ...(m.reco === true ? { reco: true } : {}) })),
]

// ── one way to start an installation, for the page's route and for the seam below: what may be installed is decided here only ──
// Returns { status, body } as the route answers it.
export const demander = async (cible, veutMoteur) => {
  const non = (status, error, plus = {}) => ({ status, body: { ok: false, error, ...plus } })
  if (typeof cible !== 'string' || cible.length === 0) return non(400, 'cible-absente')
  if (job !== null && job.running === true) return non(409, 'occupe', { cmd: job.cmd })
  if (cible !== 'ollama' && (ID_VALIDE.test(cible) !== true || cible.indexOf('..') >= 0)) return non(400, 'id-invalide')
  // A hosted model (`name:cloud`, `name:120b-cloud`) is not installed here: the prompts would go to Ollama's servers while the page says "local".
  if (cible !== 'ollama' && isCloudId(cible)) return non(400, 'id-cloud')
  const petit = onnxModel(cible)
  if (petit !== null) { job = lancerOnnx(petit); return { status: 200, body: { ok: true, demarre: true, cmd: job.cmd } } }
  let chaine = false
  if (cible === 'ollama') {
    if (installCommand() === null) return non(400, 'brew-indisponible', { astuce: "installe Ollama depuis https://ollama.com/download puis reviens" })
  } else {
    const m = await lireMachine(false)
    // No engine: refused, unless the person agreed to it (the « Install » button says so); then Ollama is installed before the pull (Mac, Windows).
    // An engine already there is never installed again.
    chaine = m.ollama.present !== true
    if (chaine && (veutMoteur !== true || installCommand() === null)) return non(409, 'ollama-absent')
    // Measured above without the wait of a fresh read: a second click during it finds the first one's job.
    if (job !== null && job.running === true) return non(409, 'occupe', { cmd: job.cmd })
  }
  job = lancerJob(cible, chaine)
  return { status: 200, body: { ok: true, demarre: true, cmd: job.cmd } }
}

// ── the seam for the other plugins ──────────────────────────────────────────
// globalThis[Symbol.for('kybernos.localModels')] = { machine(force), job(), install({ model, engine, by }), capabilities }. `capabilities` (capabilities.mjs) answers
// `run('pii.detect', text)`, `best('ocr')`, `provide({ … })`: what this computer can do by itself, whichever model does it. A plugin that needs a small model on
// this computer asks here instead of installing by itself. It downloads gigabytes, so the caller must have the person's click behind it
// (its own route with DSH's signed session); `by` is the caller's name, written in the log. One installation at a time, whoever asks.
export const LOCAL_MODELS_SEAM = Symbol.for('kybernos.localModels')
export const localModels = {
  capabilities,
  machine: (force) => lireMachine(force === true),
  job: () => (job === null ? null : { target: job.cible, running: job.running, ok: job.ok, cancelled: job.annule, percent: job.pct, line: job.ligne }),
  install: async ({ model, engine = false, by = '' } = {}) => {
    const r = await demander(model, engine === true)
    if (r.body.ok === true) console.log('[kybernos-modeles-locaux] ' + String(by).slice(0, 60) + ' asked for ' + model)
    return r.body
  }
}

// ── new-model discovery (Refresh button) ────────────────────────────────────
// The model ids seen by the LAST scan (module state, resets on restart). The
// first scan seeds the set, so it never reports false "new" for models that
// were already there; later scans report what appeared since.
let idsConnus = null

// Ask the Ollama SERVER itself (http://127.0.0.1:11434/api/tags) for the list
// of models it currently serves — a real interrogation, not a local re-read.
const listerTagsOllama = async () => {
  try {
    const r = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(4000) })
    if (!r.ok) return null
    const body = await r.json()
    if (body === null || !Array.isArray(body.models)) return null
    return body.models
      .filter((m) => m && typeof m.name === 'string' && m.name.length > 0)
      .map((m) => ({ id: m.name, taille: typeof m.size === 'number' ? Math.round(m.size / (1024 ** 3) * 10) / 10 + ' Go' : null }))
  } catch (e) { return null }
}

export function apply(ctx) {
  try {
    const publier = () => { globalThis[LOCAL_MODELS_SEAM] = localModels; return () => { if (globalThis[LOCAL_MODELS_SEAM] === localModels) delete globalThis[LOCAL_MODELS_SEAM]; onnx.stop() } }
    if (typeof ctx.effect === 'function') ctx.effect(publier, 'modeles-locaux: seam for the other plugins')
    ctx.inject(['webServer'], (hostCtx) => {
      const webServer = kbFenced(hostCtx.get('webServer'))

      // Measured machine: chip, RAM, whether Ollama is there, models already pulled.
      hostCtx.effect(() => webServer.register({ kind: 'exact', path: '/modeles-locaux/machine', handler: async (req, res) => {
        const force = req.url !== undefined && String(req.url).indexOf('force=1') >= 0
        try { sendJson(res, 200, { ok: true, machine: await lireMachine(force) }) }
        catch (e) { sendJson(res, 200, { ok: false, error: String(e && e.message ? e.message : e) }) }
      }}), 'modeles-locaux: machine')

      // The catalogue of models the page recommends: the one shipped with this bundle, or the signed online one (verified,
      // cached, never believed without its signature). GET reads the disk only; POST { op: 'refresh' } asks the network.
      // A-16: the READ keeps the strict same-origin rule; the WRITE needs DSH's signed session too (a local program can forge an
      // Origin but cannot sign the cookie). Its caller is the Local models page, which fetches same-origin and sends both.
      hostCtx.effect(() => webServer.register({ kind: 'exact', path: '/modeles-locaux/catalogue', handler: (req, res) => {
        if (req.method === 'POST') {
          const refus = writeGuard(req)
          if (refus !== null) { sendJson(res, refus.status, { ok: false, error: refus.error }); return }
        }
        return serveCatalogue(req, res, {
        home: async () => resolveDshHome(),
        sameOriginStrict: sameOrigin,
        sameOriginLax: sameOrigin,
        readJson: async (r) => { const b = await readBody(r); if (b === null) throw new Error('unreadable body'); return b },
        send: sendJson,
        shipped: () => loadShipped(CATALOGUE_FILE),
        small: smallCards,
        keys: () => loadKeys(KEYS_FILE),
        }) } }), 'modeles-locaux: catalogue (signed)')

      // Scan for newly installed compatible models (the "Re-check" button):
      // interrogate /api/tags, diff against the ids seen last time.
      // A-16: it writes the ids seen last time, so it needs the signed session as well as the right Origin; the page sends both.
      hostCtx.effect(() => webServer.register({ kind: 'exact', path: '/modeles-locaux/decouvrir', handler: async (req, res) => {
        if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'method' }); return }
        if (sameOrigin(req) !== true) { sendJson(res, 403, { ok: false, error: 'origin' }); return }
        const refus = writeGuard(req)
        if (refus !== null) { sendJson(res, refus.status, { ok: false, error: refus.error }); return }
        try {
          const modeles = await listerTagsOllama()
          if (modeles === null) { sendJson(res, 200, { ok: false, error: 'serveur-ollama-inaccessible' }); return }
          const ids = modeles.map((m) => m.id)
          let nouveaux = []
          if (idsConnus !== null) nouveaux = modeles.filter((m) => !idsConnus.has(m.id))
          idsConnus = new Set(ids)
          sendJson(res, 200, { ok: true, nouveaux, total: ids.length })
        } catch (e) { sendJson(res, 200, { ok: false, error: String(e && e.message ? e.message : e) }) }
      }}), 'modeles-locaux: discover (new models)')

      // The job's state (the client polls every 600 ms during a pull).
      hostCtx.effect(() => webServer.register({ kind: 'exact', path: '/modeles-locaux/installation', handler: async (req, res) => {
        if (job === null) { sendJson(res, 200, { ok: true, job: null }); return }
        const { child, ...reste } = job
        sendJson(res, 200, { ok: true, job: reste })
      }}), 'modeles-locaux: install (state)')

      // Start: 'ollama' (brew) or a model id (safe charset). One job at a
      // time; a job in progress answers 409 without breaking anything.
      // It installs software and downloads gigabytes, so it needs DSH's signed session as well as the right Origin (session-guard.mjs, the terminal's
      // rule): DSH before 0.2.3 serves plugin routes before its own login and an Origin header is forgeable by any local program. Its callers are pages (this
      // one, and the first-run wizard of the core), both in a browser.
      hostCtx.effect(() => webServer.register({ kind: 'exact', path: '/modeles-locaux/installer', handler: async (req, res) => {
        if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'method' }); return }
        const refus = writeGuard(req)
        if (refus !== null) { sendJson(res, refus.status, { ok: false, error: refus.error }); return }
        const body = await readBody(req)
        const cible = body !== null && typeof body.cible === 'string' ? body.cible : ''
        const r = await demander(cible, body !== null && body.installeMoteur === true)
        sendJson(res, r.status, r.body)
      }}), 'modeles-locaux: install (start)')

      // Cancel: SIGTERM on the pull in progress. Same rule as the start: it ends a process.
      hostCtx.effect(() => webServer.register({ kind: 'exact', path: '/modeles-locaux/annuler', handler: async (req, res) => {
        if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'method' }); return }
        const refus = writeGuard(req)
        if (refus !== null) { sendJson(res, refus.status, { ok: false, error: refus.error }); return }
        if (job === null || job.running !== true) { sendJson(res, 200, { ok: true, annule: false }); return }
        try { job.child.kill('SIGTERM') } catch (e) { /* already dead */ }
        sendJson(res, 200, { ok: true, annule: true })
      }}), 'modeles-locaux: installation (annulation)')

      // Takes an ONNX model's files away. Same rule as the start: it deletes what the person downloaded.
      hostCtx.effect(() => webServer.register({ kind: 'exact', path: '/modeles-locaux/supprimer', handler: async (req, res) => {
        if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'method' }); return }
        const refus = writeGuard(req)
        if (refus !== null) { sendJson(res, refus.status, { ok: false, error: refus.error }); return }
        const body = await readBody(req)
        const m = onnxModel(body !== null ? body.cible : '')
        if (m === null) { sendJson(res, 400, { ok: false, error: 'id-invalide' }); return }
        if (job !== null && job.running === true && job.cible === m.id) { sendJson(res, 409, { ok: false, error: 'occupe' }); return }
        onnx.remove(m.id)
        machineCache = null
        sendJson(res, 200, { ok: true })
      }}), 'modeles-locaux: remove (ONNX)')
    })
  } catch (bootError) {
    try { console.error('[kybernos-modeles-locaux] montage des routes impossible', bootError) } catch (e2) { /* console indisponible */ }
  }
}
